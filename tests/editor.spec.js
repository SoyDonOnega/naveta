// What a person does in the page: open notes, write, undo, switch desks, search.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { notesIn, startNaveta } from './naveta.js'

let n
const errors = []
test.beforeEach(async ({ page }) => {
  n = await startNaveta()
  errors.length = 0
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => m.type() === 'error' && errors.push(m.text()))
})
test.afterEach(async () => {
  // Read the errors before stopping: stopping cuts the live-update stream.
  const seen = [...errors]
  await n.stop()
  expect(seen).toEqual([])
})

const open = async (page, path) => {
  await page.goto(`${n.url}/?p=${encodeURIComponent(path)}`)
  await page.waitForFunction(p => window.naveta?.active?.path === p, path)
}

test('every demo note opens and would save back byte for byte', async ({ page }) => {
  await open(page, 'Work/Welcome.md')
  const result = await page.evaluate(() => window.navetaCheck())
  expect(result.changed).toEqual([])
  expect(result.ok).toBe((await notesIn(n.vaults)).length)
})

// Naveta rewrites only the block you touched; every other byte stays as it was.
test('in every demo note, typing changes only the typed text', async ({ page }) => {
  test.setTimeout(180_000)
  let edited = 0
  for (const path of await notesIn(n.vaults)) {
    const file = join(n.vaults, path)
    const before = await readFile(file, 'utf8')
    await open(page, path)
    const para = page.locator('.desk.current .ProseMirror > p').filter({ hasText: /\w/ }).first()
    if (!(await para.count())) continue
    await para.click()
    await page.keyboard.press('End')
    await page.keyboard.type(' zq')
    await expect.poll(() => readFile(file, 'utf8'), { timeout: 10_000, message: path }).not.toBe(before)
    expect((await readFile(file, 'utf8')).replace(' zq', ''), path).toBe(before)
    edited++
  }
  expect(edited).toBeGreaterThanOrEqual(8)
})

test('typing saves only what was typed, and undo restores the file', async ({ page }) => {
  const file = join(n.vaults, 'Work', 'Welcome.md')
  const before = await readFile(file, 'utf8')
  await open(page, 'Work/Welcome.md')
  await page.locator('.desk.current .ProseMirror p').first().click()
  await page.keyboard.press('End')
  await page.keyboard.type(' smoke')
  await expect.poll(() => readFile(file, 'utf8'), { timeout: 10_000 }).not.toBe(before)
  const after = await readFile(file, 'utf8')
  expect(after.replace(' smoke', '')).toBe(before)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => readFile(file, 'utf8'), { timeout: 10_000 }).toBe(before)
})

test('the title is the root folder and there is one desk per vault', async ({ page }) => {
  await open(page, 'Work/Welcome.md')
  await expect(page).toHaveTitle('vaults')
  const desks = await page.locator('.desk').evaluateAll(d => d.map(x => x.dataset.vault))
  expect(desks).toEqual(['Work', 'Ideas', 'Code', 'Home'])
})

test('a sideways swipe opens the next desk', async ({ page }) => {
  await open(page, 'Work/Welcome.md')
  await page.mouse.move(640, 400)
  for (let i = 0; i < 4; i++) await page.mouse.wheel(60, 0)
  await expect.poll(() => page.evaluate(() => window.naveta.active.vault)).toBe('Ideas')
})

test('search across desks opens the note', async ({ page }) => {
  await open(page, 'Work/Welcome.md')
  await page.keyboard.press('Meta+Alt+KeyK')
  await page.keyboard.type('coffee')
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => window.naveta.active.path)).toBe('Ideas/Coffee Robot.md')
})
