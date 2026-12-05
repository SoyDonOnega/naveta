// The save word: nothing while you type, "saved" on its own card for a moment, then gone.
import { expect, test } from '@playwright/test'
import { settled, startNaveta } from './naveta.js'

let n
test.beforeEach(async () => (n = await startNaveta()))
test.afterEach(async () => n.stop())

test('typing shows no word; "saved" shows on a card, then goes', async ({ page }) => {
  await page.goto(`${n.url}/?p=${encodeURIComponent('Work/Welcome.md')}`)
  await page.waitForFunction(() => window.naveta?.active?.crepe)
  await settled(page)
  const status = page.locator('.desk.current .main ~ .status, .desk.current .main .status').first()
  await page.locator('.desk.current .main .ProseMirror p').first().click()
  await page.keyboard.press('End')
  await page.keyboard.type(' more', { delay: 50 })
  await expect(status).toBeHidden()
  await expect(status).toHaveText('saved', { timeout: 5000 })
  expect(await status.evaluate(e => getComputedStyle(e).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)')
  await expect(status).toBeHidden({ timeout: 2500 })
})
