// A note over 500 000 characters opens read-only and drawn in parts, so the page
// stays fast; Naveta never writes it. Smaller notes open in the editor as always.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { settled, startNaveta } from './naveta.js'

let n
const errors = []
test.beforeEach(async ({ page }) => {
  n = await startNaveta()
  errors.length = 0
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => m.type() === 'error' && errors.push(m.text()))
})
test.afterEach(async () => {
  const seen = [...errors]
  await n.stop()
  expect(seen).toEqual([])
})

const open = async (page, path) => {
  await page.goto(`${n.url}/?p=${encodeURIComponent(path)}`)
  await page.waitForFunction(p => window.naveta?.active?.path === p, path)
  await settled(page)
}

// About 1.2 MB: a link to the last-but-one heading on top, then 1000 sections,
// each a heading, a paragraph and a small table. One word only in the last one.
const big = (top = 'Big note') => {
  const words = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. '
  const parts = [`# ${top}\n\nJump: [[#Section 0999]]\n`]
  for (let i = 1; i <= 1000; i++) {
    const id = String(i).padStart(4, '0')
    const last = i === 1000 ? ' zebracadabra' : ''
    parts.push(`### Section ${id}\n\nSection ${id}.${last} ${words.repeat(9)}\n\n| a | b |\n| --- | --- |\n| ${id} | x |\n`)
  }
  return parts.join('\n')
}

test('a large note opens read-only, in parts, and its file is never written', async ({ page }) => {
  test.setTimeout(120_000)
  const file = join(n.vaults, 'Work', 'Big.md')
  const text = big()
  expect(text.length).toBeGreaterThan(1_000_000)
  await writeFile(file, text)
  await open(page, 'Work/Big.md')
  const desk = page.locator('.desk.current .main')
  await expect(desk.locator('.banner')).toContainText('large')
  await expect(desk.locator('.ProseMirror').first()).toContainText('Big note')
  expect(await desk.locator('.ProseMirror[contenteditable="true"]').count()).toBe(0)
  // Drawn in parts: far fewer elements than the whole note (about 80 000 drawn at once).
  expect(await page.evaluate(() => document.querySelectorAll('.desk.current .main *').length)).toBeLessThan(20_000)

  // The link on top jumps to a heading near the end, drawing its part first.
  await desk.locator('a', { hasText: 'Section 0999' }).first().click()
  await expect(desk.locator('h3', { hasText: 'Section 0999' })).toBeInViewport()

  // Scrolling to the bottom draws the last part.
  await expect.poll(async () => {
    await desk.evaluate(m => (m.scrollTop = m.scrollHeight))
    return desk.locator('h3', { hasText: 'Section 1000' }).count()
  }, { timeout: 20_000 }).toBe(1)

  // Search inside notes opens the note at the line, in a part not drawn yet.
  await open(page, 'Work/Welcome.md')
  await open(page, 'Work/Big.md')
  await page.keyboard.press('ControlOrMeta+Alt+s')
  await page.locator('.finder input').fill('zebracadabra')
  await expect(page.locator('.finder .found .n')).toHaveText(['Big'])
  await page.keyboard.press('Enter')
  await expect(desk.locator('p', { hasText: 'zebracadabra' })).toBeInViewport()

  await page.waitForTimeout(1500) // longer than the save delay
  expect(await readFile(file, 'utf8')).toBe(text)

  // A change on disk shows: the view is drawn again from the new file.
  await writeFile(file, big('Rewritten elsewhere'))
  await expect(desk.locator('.ProseMirror').first()).toContainText('Rewritten elsewhere', { timeout: 10_000 })
})

test('a note under the limit still opens in the editor', async ({ page }) => {
  const text = big().slice(0, 400_000)
  await writeFile(join(n.vaults, 'Work', 'Medium.md'), text)
  await open(page, 'Work/Medium.md')
  await expect(page.locator('.desk.current .main .ProseMirror[contenteditable="true"]')).toHaveCount(1)
  await expect(page.locator('.desk.current .main .banner')).toBeHidden()
})

test('leaving a large note while its parts draw leaves nothing behind', async ({ page }) => {
  await writeFile(join(n.vaults, 'Work', 'Big.md'), big())
  await page.goto(`${n.url}/?p=${encodeURIComponent('Work/Big.md')}`)
  await page.waitForFunction(() => window.naveta?.active?.big)
  await page.evaluate(() => window.naveta.active.go('Work/Welcome.md'))
  await page.waitForTimeout(1500)
  expect(await page.locator('.big-part').count()).toBe(0)
  expect(await page.evaluate(() => window.naveta.active.big)).toBeNull()
  await expect(page.locator('.desk.current .main .ProseMirror[contenteditable="true"]')).toHaveCount(1)
})

test('the parts of a large note join as one page', async ({ page }) => {
  await writeFile(join(n.vaults, 'Work', 'Big.md'), big())
  await open(page, 'Work/Big.md')
  const pad = i => page.locator('.big-part').nth(i).locator('.ProseMirror').first().evaluate(e => getComputedStyle(e).paddingTop)
  await page.locator('.big-part').nth(1).evaluate(e => e.scrollIntoView())
  await expect.poll(() => page.locator('.big-part.drawn').count()).toBeGreaterThan(1)
  expect(parseInt(await pad(0))).toBeGreaterThan(0)
  expect(await pad(1)).toBe('0px')
})

test('a large note on the right side leaves nothing behind when the right side closes', async ({ page }) => {
  await writeFile(join(n.vaults, 'Work', 'Big.md'), big())
  await open(page, 'Work/Welcome.md')
  await page.evaluate(() => window.naveta.active.openRight('Work/Big.md'))
  await expect(page.locator('.desk.current .right .big-part').first()).toBeAttached()
  await expect(page.locator('.desk.current .right .banner')).toContainText('large')
  await page.evaluate(() => window.naveta.active.closeRight())
  expect(await page.locator('.big-part').count()).toBe(0)
  expect(await page.evaluate(() => window.naveta.active.right)).toBeNull()
})

test('a heading name used twice: the link goes to the first, even when its part is not drawn', async ({ page }) => {
  const filler = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(20)
  const parts = ['# Twice\n\n[[#Notes]]\n']
  for (let i = 0; i < 500; i++) parts.push(`### Part ${i}\n\n${filler}\n`)
  parts.splice(250, 0, '### Notes\n\nFirst notes.\n')
  parts.push('### Notes\n\nSecond notes.\n')
  await writeFile(join(n.vaults, 'Work', 'Twice.md'), parts.join('\n'))
  await open(page, 'Work/Twice.md')
  await page.locator('.desk.current .main').evaluate(m => (m.scrollTop = m.scrollHeight)) // draw the last part first
  await expect(page.locator('.desk.current .main p', { hasText: 'Second notes.' })).toBeAttached({ timeout: 10_000 })
  await page.locator('.desk.current .main').evaluate(m => (m.scrollTop = 0))
  await page.locator('.desk.current .main a', { hasText: 'Notes' }).first().click()
  await expect(page.locator('.desk.current .main p', { hasText: 'First notes.' })).toBeInViewport()
})
