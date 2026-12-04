// Leaving a note while its save is on the way: the save lands in that note,
// and the next note starts clean (no false "changed on disk").
import { readFile } from 'node:fs/promises'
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

test('a save still on the way when you open another note does not spoil that note', async ({ page }) => {
  const welcome = join(n.vaults, 'Work', 'Welcome.md')
  const formatting = join(n.vaults, 'Work', 'Formatting.md')
  const [w0, f0] = await Promise.all([readFile(welcome, 'utf8'), readFile(formatting, 'utf8')])
  // The first save takes a while to come back.
  let slow = true
  await page.route('**/api/note', async route => {
    if (route.request().method() === 'PUT' && slow) {
      slow = false
      await new Promise(r => setTimeout(r, 1500))
    }
    await route.continue()
  })
  await page.goto(`${n.url}/?p=${encodeURIComponent('Work/Welcome.md')}`)
  await page.waitForFunction(() => window.naveta?.active?.path === 'Work/Welcome.md')
  await settled(page)
  const editor = page.locator('.desk.current .main .ProseMirror[contenteditable="true"]')
  await editor.locator('h1').click()
  await page.keyboard.press('End')
  await page.keyboard.type('!')
  await page.waitForRequest(r => r.url().includes('/api/note') && r.method() === 'PUT')

  await page.keyboard.press('ControlOrMeta+Alt+k')
  await page.keyboard.type('Formatting')
  await page.keyboard.press('Enter')
  await page.waitForFunction(() => window.naveta.active.path === 'Work/Formatting.md')
  await settled(page)
  await page.waitForTimeout(1800) // the slow save comes back meanwhile
  await editor.locator('h1').first().click()
  await page.keyboard.press('End')
  await page.keyboard.type('?')

  await expect.poll(() => readFile(formatting, 'utf8'), { timeout: 5000 }).not.toBe(f0)
  await expect(page.locator('.desk.current .banner:not([hidden])')).toHaveCount(0)
  expect(await readFile(welcome, 'utf8')).not.toBe(w0)
  expect((await readFile(welcome, 'utf8')).match(/^# .*$/m)[0]).toMatch(/!$/)
  expect((await readFile(formatting, 'utf8')).match(/^# .*$/m)[0]).toMatch(/\?$/)
})
