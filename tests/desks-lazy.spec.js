// Only the desk in view opens its note on load; the others open theirs when you go there.
import { expect, test } from '@playwright/test'
import { settled, startNaveta } from './naveta.js'

let n
test.beforeEach(async () => (n = await startNaveta()))
test.afterEach(async () => n.stop())

const open = async (page, path) => {
  await page.goto(`${n.url}/?p=${encodeURIComponent(path)}`)
  await page.waitForFunction(p => window.naveta?.active?.path === p, path)
  await settled(page)
}

test('a desk not in view reads nothing until shown, and keeps its note remembered', async ({ page }) => {
  await open(page, 'Ideas/Coffee Robot.md')
  await open(page, 'Work/Welcome.md')
  const asked = []
  page.on('request', r => r.url().includes('/api/note') && asked.push(decodeURIComponent(r.url())))
  await page.reload()
  await page.waitForFunction(() => window.naveta?.active?.path === 'Work/Welcome.md')
  await page.waitForTimeout(800)
  expect(asked.filter(u => u.includes('Ideas/'))).toEqual([])
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('desks')).paths.Ideas)).toBe('Ideas/Coffee Robot.md')
  await page.evaluate(() => window.naveta.show(1))
  await page.waitForFunction(() => window.naveta.active.path === 'Ideas/Coffee Robot.md')
})

test('a link to a desk not opened yet shows the note asked for, not the one it had waiting', async ({ page }) => {
  await open(page, 'Ideas/Coffee Robot.md')
  await open(page, 'Work/Welcome.md')
  await page.reload()
  await page.waitForFunction(() => window.naveta?.active?.path === 'Work/Welcome.md')
  await page.evaluate(() => window.naveta.active.go('Ideas/Books To Write.md'))
  await page.waitForTimeout(1000)
  expect(await page.evaluate(() => window.naveta.active.path)).toBe('Ideas/Books To Write.md')
  expect(await page.evaluate(() => window.naveta.active.back)).toContain('Ideas/Coffee Robot.md')
})
