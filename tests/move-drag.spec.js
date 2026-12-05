// Dragging a note or a folder in the sidebar moves it, and links to it follow.
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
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

const there = p => stat(join(n.vaults, p)).then(() => true, () => false)
const open = async (page, path) => {
  await page.goto(`${n.url}/?p=${encodeURIComponent(path)}`)
  await page.waitForFunction(p => window.naveta?.active?.path === p, path)
  await settled(page)
  // Show the sidebar: a real move over the left edge.
  await page.mouse.move(6, 400, { steps: 4 })
  await page.mouse.move(100, 400, { steps: 4 })
  await expect(page.locator('body')).toHaveClass(/side-shown/)
}
const side = page => page.locator('.desk.current .tree')
const folder = (page, name) => side(page).locator('summary', { hasText: new RegExp(`^${name}$`) })
const note = (page, name) => side(page).locator('a', { hasText: new RegExp(`^${name}$`) })

test('a note dragged onto a folder moves there; links by path follow; the open note follows', async ({ page }) => {
  await writeFile(join(n.vaults, 'Work', 'Index.md'), '# Index\n\nSee [[Projects/Launch Plan]].\n')
  await open(page, 'Work/Projects/Launch Plan.md')
  await note(page, 'Launch Plan').dragTo(folder(page, 'Meetings'))
  await expect.poll(() => there('Work/Meetings/Launch Plan.md')).toBe(true)
  expect(await there('Work/Projects/Launch Plan.md')).toBe(false)
  await expect.poll(() => readFile(join(n.vaults, 'Work', 'Index.md'), 'utf8')).toContain('[[Meetings/Launch Plan]]')
  await expect.poll(() => page.evaluate(() => window.naveta.active.path)).toBe('Work/Meetings/Launch Plan.md')
  await expect(page.locator('.toast').last()).toContainText('Links updated in 1 note')
})

test('dropped on a note, it lands in that note’s folder; on the empty list, at the top of the vault', async ({ page }) => {
  await open(page, 'Work/Welcome.md')
  await folder(page, 'Projects').click()
  await note(page, 'Formatting').dragTo(note(page, 'Launch Plan'))
  await expect.poll(() => there('Work/Projects/Formatting.md')).toBe(true)
  await expect(side(page).locator('a[data-path="Work/Projects/Formatting.md"]')).toBeVisible() // the tree drawn again
  // The server's own notice of the move draws the tree once more within a sync
  // (1.5 s); a drag started across that redraw can be lost (nothing moves).
  await page.waitForTimeout(1600)
  await note(page, 'Formatting').dragTo(side(page), { targetPosition: { x: 60, y: 600 } })
  await expect.poll(() => there('Work/Formatting.md')).toBe(true)
  expect(await there('Work/Projects/Formatting.md')).toBe(false)
})

test('a folder dragged into itself, or onto a name already there, moves nothing', async ({ page }) => {
  await mkdir(join(n.vaults, 'Work', 'Projects', 'Sub'))
  await writeFile(join(n.vaults, 'Work', 'Projects', 'Sub', 'Inner.md'), '# Inner\n')
  await writeFile(join(n.vaults, 'Work', 'Meetings', 'Welcome.md'), '# Another welcome\n')
  await open(page, 'Work/Projects/Sub/Inner.md')
  await folder(page, 'Projects').dragTo(folder(page, 'Sub'))
  await expect(page.locator('.toast').last()).toContainText('cannot go inside itself')
  expect(await there('Work/Projects/Sub/Inner.md')).toBe(true)
  const welcome = await readFile(join(n.vaults, 'Work', 'Welcome.md'), 'utf8')
  await note(page, 'Welcome').first().dragTo(folder(page, 'Meetings'))
  await expect(page.locator('.toast').last()).toContainText('already there')
  expect(await readFile(join(n.vaults, 'Work', 'Welcome.md'), 'utf8')).toBe(welcome)
  expect(await readFile(join(n.vaults, 'Work', 'Meetings', 'Welcome.md'), 'utf8')).toBe('# Another welcome\n')
  // The server's refusal (400) is the expected answer here, not a page error.
  errors.splice(0, errors.length, ...errors.filter(e => !e.includes('status of 400')))
})

test('a note dragged from the sidebar into a note changes nothing; a click still opens', async ({ page }) => {
  await open(page, 'Work/Welcome.md')
  const before = await readFile(join(n.vaults, 'Work', 'Welcome.md'), 'utf8')
  await note(page, 'Formatting').dragTo(page.locator('.desk.current .main .ProseMirror p').first())
  await page.waitForTimeout(1500) // longer than the save delay
  expect(await readFile(join(n.vaults, 'Work', 'Welcome.md'), 'utf8')).toBe(before)
  expect(await there('Work/Formatting.md')).toBe(true)
  await page.mouse.move(6, 400, { steps: 4 })
  await page.mouse.move(100, 400, { steps: 4 })
  await note(page, 'Formatting').click()
  await expect.poll(() => page.evaluate(() => window.naveta.active.path)).toBe('Work/Formatting.md')
  await folder(page, 'Meetings').click()
  await expect(note(page, 'Monday')).toBeVisible()
})
