// Text, a shape and a signature on a PDF: they float until Save, then live in
// the file; the original is backed up first.
import { readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { settled, startNaveta } from './naveta.js'

let n
test.beforeEach(async () => (n = await startNaveta()))
test.afterEach(async () => n.stop())

test('text, a shape and a signature are written into the PDF on Save', async ({ page, browser }) => {
  const maker = await browser.newPage()
  await maker.setContent('<h1>Contract</h1><p>Sign below.</p>')
  const file = join(n.vaults, 'Work', 'Contract.pdf')
  await maker.pdf({ path: file })
  await maker.close()
  const before = await readFile(file)

  await page.goto(`${n.url}/?p=${encodeURIComponent('Work/Contract.pdf')}`)
  await page.evaluate(() =>
    localStorage.setItem('naveta-signature', JSON.stringify({ w: 100, h: 40, strokes: [[[4, 30], [30, 6], [50, 34], [96, 10]]] })),
  )
  const desk = page.locator('.desk.current')
  const sheet = desk.locator('.pdf-page').first()
  await expect(sheet.locator('canvas')).toBeVisible()
  await settled(page)
  const box = await sheet.boundingBox()

  // Text
  await desk.getByTitle('Text: click where it goes').click()
  await page.mouse.click(box.x + 80, box.y + 200)
  await page.keyboard.type('Hello Naveta')
  await page.mouse.click(box.x + 400, box.y + 500)
  // Shape: a rectangle by dragging
  await desk.getByTitle('Shape: drag on the page').click()
  await page.mouse.move(box.x + 60, box.y + 260)
  await page.mouse.down()
  await page.mouse.move(box.x + 300, box.y + 340, { steps: 5 })
  await page.mouse.up()
  // Signature
  await desk.getByTitle('Signature: click where it goes').click()
  await page.mouse.click(box.x + 200, box.y + 420)
  await expect(desk.locator('.pdf-save')).toHaveText('Save (3)')

  // Cmd+Z takes back the last mark; it comes back by placing it again.
  await page.keyboard.press('ControlOrMeta+z')
  await expect(desk.locator('.pdf-save')).toHaveText('Save (2)')
  await desk.getByTitle('Signature: click where it goes').click()
  await page.mouse.click(box.x + 200, box.y + 420)
  await page.screenshot({ path: test.info().outputPath('before-save.png') })

  await desk.locator('.pdf-save').click()
  await expect(desk.locator('.textLayer').first()).toContainText('Hello Naveta', { timeout: 15_000 })
  await expect(desk.locator('.pdf-save')).toBeHidden()
  const after = await readFile(file)
  expect(after.equals(before)).toBe(false)
  const backups = await readdir(join(tmpdir(), 'naveta-backups'))
  const saved = backups.filter(b => b.endsWith('-Contract.pdf'))
  expect(saved.length).toBeGreaterThan(0)
  await page.screenshot({ path: test.info().outputPath('after-save.png') })
})

test('the first signature is drawn in a pad and kept for next time', async ({ page, browser }) => {
  const maker = await browser.newPage()
  await maker.setContent('<h1>Form</h1>')
  await maker.pdf({ path: join(n.vaults, 'Work', 'Form.pdf') })
  await maker.close()
  await page.goto(`${n.url}/?p=${encodeURIComponent('Work/Form.pdf')}`)
  const desk = page.locator('.desk.current')
  const first = desk.locator('.pdf-page').first()
  await expect(first.locator('canvas')).toBeVisible()
  await settled(page)
  await page.evaluate(() => localStorage.removeItem('naveta-signature'))
  await desk.getByTitle('Signature: click where it goes').click()
  const pad = desk.locator('.pdf-pad canvas')
  await expect(pad).toBeVisible()
  const b = await pad.boundingBox()
  await page.mouse.move(b.x + 40, b.y + 120)
  await page.mouse.down()
  for (const [x, y] of [[120, 40], [200, 130], [300, 60], [420, 110]]) await page.mouse.move(b.x + (x * b.width) / 480, b.y + (y * b.height) / 180, { steps: 4 })
  await page.mouse.up()
  await page.screenshot({ path: test.info().outputPath('pad.png') })
  await desk.getByRole('button', { name: 'Use' }).click()
  await expect(desk.locator('.pdf-pad')).toHaveCount(0)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('naveta-signature')).strokes.length)).toBe(1)
  const sheet = await desk.locator('.pdf-page').first().boundingBox()
  await page.mouse.click(sheet.x + 300, sheet.y + 300)
  await expect(desk.locator('.pdf-save')).toHaveText('Save (1)')
})
