// A note over 500 000 characters opens in parts, each its own editor drawn as it
// nears the screen, so the page stays fast. It edits and saves like any note:
// what you did not touch keeps its bytes. Smaller notes open in one editor.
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

const part = (page, i) => page.locator('.desk.current .main .big-part').nth(i)
const heading = (page, id) => page.locator('.desk.current .main h3', { hasText: new RegExp(`^${id}$`) })
const saved = async page => {
  await page.waitForFunction(() => { const d = window.naveta.active; return d.timer === null && !d.saving })
}
// Caret at the start of a heading (drawn first), then type.
const typeAt = async (page, id, text) => {
  await page.evaluate(id => window.naveta.active.big.find(md => md.includes(`### ${id}\n`)), id)
  await heading(page, id).scrollIntoViewIfNeeded()
  await heading(page, id).click({ position: { x: 1, y: 4 } }) // its first letter's left edge
  await page.keyboard.type(text)
}

test('a large note opens in parts and edits: only what you typed changes in the file', async ({ page }) => {
  test.setTimeout(120_000)
  const file = join(n.vaults, 'Work', 'Big.md')
  const text = big()
  expect(text.length).toBeGreaterThan(1_000_000)
  await writeFile(file, text)
  await open(page, 'Work/Big.md')
  const desk = page.locator('.desk.current .main')
  await expect(desk.locator('.ProseMirror').first()).toContainText('Big note')
  await expect(desk.locator('.banner')).toBeHidden()
  await expect(part(page, 0).locator('.ProseMirror[contenteditable="true"]')).toHaveCount(1)
  // Drawn in parts: far fewer elements than the whole note (about 80 000 drawn at once).
  expect(await page.evaluate(() => document.querySelectorAll('.desk.current .main *').length)).toBeLessThan(20_000)

  // An edit near the top and one near the end, in parts far apart.
  await typeAt(page, 'Section 0001', 'AA')
  await typeAt(page, 'Section 0990', 'BB')
  await saved(page)
  await expect.poll(() => readFile(file, 'utf8')).toBe(text.replace('### Section 0001\n', '### AASection 0001\n').replace('### Section 0990\n', '### BBSection 0990\n'))

  // The link on top jumps to a heading near the end, drawing its part first.
  await desk.evaluate(m => (m.scrollTop = 0))
  await desk.locator('a', { hasText: 'Section 0999' }).first().click()
  await expect(heading(page, 'Section 0999')).toBeInViewport()

  // Search inside notes opens the note at the line, in a part not drawn yet.
  await open(page, 'Work/Welcome.md')
  await open(page, 'Work/Big.md')
  await page.keyboard.press('ControlOrMeta+Alt+s')
  await page.locator('.finder input').fill('zebracadabra')
  await expect(page.locator('.finder .found .n')).toHaveText(['Big'])
  await page.keyboard.press('Enter')
  await expect(desk.locator('p', { hasText: 'zebracadabra' })).toBeInViewport()

  // A change on disk, nothing unsaved: the view is drawn again from the new file.
  await writeFile(file, big('Rewritten elsewhere'))
  await expect(desk.locator('.ProseMirror').first()).toContainText('Rewritten elsewhere', { timeout: 10_000 })
})

test('the keyboard crosses from one part to the next and back, deleting nothing', async ({ page }) => {
  const file = join(n.vaults, 'Work', 'Big.md')
  const text = big()
  await writeFile(file, text)
  await open(page, 'Work/Big.md')
  const at = () => page.evaluate(() => [...document.querySelectorAll('.desk.current .big-part')].indexOf(document.activeElement?.closest('.big-part')))
  // The last heading of the first part, then down to its end.
  const last = await page.evaluate(() => window.naveta.active.big.parts[0].orig.match(/### (Section \d+)\n/g).at(-1).slice(4, -1))
  const next = await page.evaluate(() => window.naveta.active.big.parts[1].orig.match(/### (Section \d+)/)[1])
  await heading(page, last).click()
  for (let i = 0; i < 60 && (await at()) === 0; i++) await page.keyboard.press('ArrowDown')
  expect(await at()).toBe(1)
  await page.keyboard.type('N')
  await expect(heading(page, `N${next}`)).toBeVisible()
  await page.keyboard.press('Backspace') // the N
  await page.keyboard.press('Backspace') // at the start: back to the first part, nothing joined
  await expect.poll(at).toBe(0)
  await page.keyboard.press('ArrowRight') // at its very end: on to the next part
  await expect.poll(at).toBe(1)
  await page.keyboard.press('ArrowLeft')
  await expect.poll(at).toBe(0)
  await page.keyboard.type('Q')
  await saved(page)
  // The first part ends with a table: Q goes in its last cell, and that table
  // alone is written again (its columns padded), as in any note.
  const id = text.match(new RegExp(`\\| (\\d+) \\| x \\|\\n\\n### ${next}\\n`))[1]
  const pad = id.length
  expect(await readFile(file, 'utf8')).toBe(text.replace(`| a | b |\n| --- | --- |\n| ${id} | x |\n`, `| a${' '.repeat(pad - 1)} | b  |\n| ${'-'.repeat(pad)} | -- |\n| ${id} | xQ |\n`))
})

test('undo and redo go through the parts in the order of the edits', async ({ page }) => {
  const file = join(n.vaults, 'Work', 'Big.md')
  const text = big()
  await writeFile(file, text)
  await open(page, 'Work/Big.md')
  const far = await page.evaluate(() => window.naveta.active.big.parts[2].orig.match(/### (Section \d+)/)[1])
  const with_ = (...edits) => edits.reduce((t, [id, s]) => t.replace(`### ${id}\n`, `### ${s}${id}\n`), text)
  await typeAt(page, 'Section 0001', 'A')
  await typeAt(page, far, 'B')
  await typeAt(page, 'Section 0002', 'C')
  await saved(page)
  await expect.poll(() => readFile(file, 'utf8')).toBe(with_(['Section 0001', 'A'], [far, 'B'], ['Section 0002', 'C']))
  const step = async (key, want) => {
    await page.keyboard.press(key)
    await page.waitForTimeout(100)
    await saved(page)
    await expect.poll(() => readFile(file, 'utf8')).toBe(want)
  }
  await step('ControlOrMeta+z', with_(['Section 0001', 'A'], [far, 'B']))
  await step('ControlOrMeta+z', with_(['Section 0001', 'A']))
  await step('ControlOrMeta+z', text)
  await step('ControlOrMeta+Shift+z', with_(['Section 0001', 'A']))
  await step('ControlOrMeta+Shift+z', with_(['Section 0001', 'A'], [far, 'B']))
})

test('a large note: properties edit, and a note over 8 MB saves', async ({ page }) => {
  test.setTimeout(120_000)
  const file = join(n.vaults, 'Work', 'Huge.md')
  const body = Array.from({ length: 7 }, (_, k) => big(`Copy ${k}`)).join('\n')
  const text = `---\nstatus: draft\n---\n${body}`
  expect(text.length).toBeGreaterThan(8_000_000)
  await writeFile(file, text)
  await open(page, 'Work/Huge.md')
  await typeAt(page, 'Section 0001', 'H')
  await saved(page)
  await expect.poll(() => readFile(file, 'utf8')).toBe(text.replace('### Section 0001\n', '### HSection 0001\n'))
  const field = page.locator('.desk.current .props input:not([disabled])').first()
  await expect(field).toBeVisible()
  await field.fill('final')
  await field.press('Enter')
  await page.waitForTimeout(100)
  await saved(page)
  await expect.poll(() => readFile(file, 'utf8')).toBe(text.replace('status: draft', 'status: final').replace('### Section 0001\n', '### HSection 0001\n'))
})

test('a large note with accents and emoji saves with every other character intact', async ({ page }) => {
  const file = join(n.vaults, 'Work', 'Big.md')
  const text = big().replace(/Lorem ipsum/g, 'Lóreñ ípsüm ç€ 🙂')
  await writeFile(file, text)
  await open(page, 'Work/Big.md')
  await typeAt(page, 'Section 0001', 'Ñ')
  await saved(page)
  await expect.poll(() => readFile(file, 'utf8')).toBe(text.replace('### Section 0001\n', '### ÑSection 0001\n'))
})

test('ArrowDown in a list that ends a part goes item by item, then on to the next part', async ({ page }) => {
  const file = join(n.vaults, 'Work', 'List.md')
  const filler = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(20)
  const parts = ['# List\n']
  for (let i = 0; i < 1200; i++) parts.push(`### Part ${String(i).padStart(4, '0')}\n\n${filler}\n\n- one ${i}\n- two ${i}\n- three ${i}\n`)
  await writeFile(file, parts.join('\n'))
  await open(page, 'Work/List.md')
  const at = () => page.evaluate(() => [...document.querySelectorAll('.desk.current .big-part')].indexOf(document.activeElement?.closest('.big-part')))
  const k = await page.evaluate(() => window.naveta.active.big.parts[0].orig.match(/- one (\d+)\n/g).at(-1).match(/\d+/)[0])
  await page.locator('.desk.current .main .ProseMirror li p', { hasText: new RegExp(`^one ${k}$`) }).click()
  const line = () => page.evaluate(() => window.naveta.active.big.parts[0].view.state.selection.$head.parent.textContent)
  const seen = []
  for (let i = 0; i < 4 && (await line()) !== `three ${k}`; i++) (await page.keyboard.press('ArrowDown'), seen.push(await line()))
  expect(seen.at(-1)).toBe(`three ${k}`) // item by item, still in the first part
  expect(await at()).toBe(0)
  await page.keyboard.press('ArrowDown')
  await expect.poll(at).toBe(1)
})

test('a large note the parts cannot give back byte for byte stays read-only', async ({ page }) => {
  const file = join(n.vaults, 'Work', 'Big.md')
  const text = big().replace(/\n/g, '\r\n')
  await writeFile(file, text)
  await open(page, 'Work/Big.md')
  await expect(page.locator('.desk.current .main .banner')).toContainText('Read-only')
  await expect(part(page, 0).locator('.ProseMirror')).toHaveAttribute('contenteditable', 'false')
  await page.waitForTimeout(1500)
  expect(await readFile(file, 'utf8')).toBe(text)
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
