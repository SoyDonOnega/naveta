// Shapes and signatures on a PDF: they float until Save, then live in
// the file; the original is backed up first.
import { readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { settled, startNaveta } from './naveta.js'

let n
const errors = []
test.beforeEach(async ({ page }) => {
  n = await startNaveta()
  errors.length = 0
  page.on('pageerror', e => errors.push(e.message))
})
test.afterEach(async () => {
  const seen = [...errors]
  await n.stop()
  expect(seen).toEqual([])
})

test('a shape in the chosen colour and a saved signature are written into the PDF on Save', async ({ page, browser }) => {
  const maker = await browser.newPage()
  await maker.setContent('<h1>Contract</h1><p>Sign below.</p>')
  const file = join(n.vaults, 'Work', 'Contract.pdf')
  await maker.pdf({ path: file })
  await maker.close()
  const before = await readFile(file)

  await page.goto(`${n.url}/?p=${encodeURIComponent('Work/Contract.pdf')}`)
  await page.evaluate(() =>
    localStorage.setItem('naveta-signatures', JSON.stringify([{ w: 100, h: 40, strokes: [[[4, 30], [30, 6], [50, 34], [96, 10]]] }])),
  )
  const desk = page.locator('.desk.current')
  const sheet = desk.locator('.pdf-page').first()
  await expect(sheet.locator('canvas')).toBeVisible()
  await settled(page)
  const box = await sheet.boundingBox()

  // Colour from its drop-down, then a rectangle by dragging
  await desk.getByTitle('Colour').click()
  await desk.locator('.pdf-menu').getByTitle('red').click()
  await expect(desk.locator('.pdf-menu')).toBeHidden()
  await desk.getByTitle('Shape: drag on the page').click()
  await page.mouse.move(box.x + 60, box.y + 260)
  await page.mouse.down()
  await page.mouse.move(box.x + 300, box.y + 340, { steps: 5 })
  await page.mouse.up()
  await expect(desk.locator('.pdf-marks g').first()).toHaveAttribute('stroke', 'rgb(199,41,41)')
  await expect(desk.locator('.pdf-hint')).toBeEmpty()
  // Signature: the saved one, from the drop-down
  await desk.getByTitle('Signature', { exact: true }).click()
  await desk.locator('.pdf-sig').first().click()
  await page.mouse.click(box.x + 200, box.y + 420)
  await expect(desk.locator('.pdf-save')).toHaveText('Save (2)')

  // Cmd+Z takes back the last mark.
  await page.keyboard.press('ControlOrMeta+z')
  await expect(desk.locator('.pdf-save')).toHaveText('Save (1)')
  await desk.getByTitle('Signature', { exact: true }).click()
  await desk.locator('.pdf-sig').first().click()
  await page.mouse.click(box.x + 200, box.y + 420)
  await page.screenshot({ path: test.info().outputPath('before-save.png') })

  await desk.locator('.pdf-save').click()
  await expect(desk.locator('.pdf-save')).toBeHidden({ timeout: 15_000 })
  await expect(desk.locator('.textLayer').first()).toContainText('Contract')
  const after = await readFile(file)
  expect(after.equals(before)).toBe(false)
  const backups = await readdir(join(tmpdir(), 'naveta-backups'))
  const saved = backups.filter(b => b.endsWith('-Contract.pdf'))
  expect(saved.length).toBeGreaterThan(0)
  await page.screenshot({ path: test.info().outputPath('after-save.png') })
})

const drawSignature = async (page, desk) => {
  const pad = desk.locator('.pdf-pad canvas')
  await expect(pad).toBeVisible()
  const b = await pad.boundingBox()
  await page.mouse.move(b.x + 40, b.y + 120)
  await page.mouse.down()
  for (const [x, y] of [[120, 40], [200, 130], [300, 60], [420, 110]]) await page.mouse.move(b.x + (x * b.width) / 480, b.y + (y * b.height) / 180, { steps: 4 })
  await page.mouse.up()
  await desk.getByRole('button', { name: 'Use' }).click()
  await expect(desk.locator('.pdf-pad')).toHaveCount(0)
}

test('every signature drawn is kept to pick from, and can be forgotten', async ({ page, browser }) => {
  const maker = await browser.newPage()
  await maker.setContent('<h1>Form</h1>')
  await maker.pdf({ path: join(n.vaults, 'Work', 'Form.pdf') })
  await maker.close()
  await page.goto(`${n.url}/?p=${encodeURIComponent('Work/Form.pdf')}`)
  const desk = page.locator('.desk.current')
  const first = desk.locator('.pdf-page').first()
  await expect(first.locator('canvas')).toBeVisible()
  await settled(page)
  const kept = () => page.evaluate(() => JSON.parse(localStorage.getItem('naveta-signatures') ?? '[]').length)
  await page.evaluate(() => localStorage.removeItem('naveta-signatures'))
  // None kept yet: the button opens the pad straight away.
  await desk.getByTitle('Signature', { exact: true }).click()
  await drawSignature(page, desk)
  expect(await kept()).toBe(1)
  const sheet = await first.boundingBox()
  await page.mouse.click(sheet.x + 300, sheet.y + 300)
  await expect(desk.locator('.pdf-save')).toHaveText('Save (1)')
  // A second one from "+ New": both stay in the drop-down.
  await desk.getByTitle('Signature', { exact: true }).click()
  await desk.getByTitle('Draw a new signature').click()
  await drawSignature(page, desk)
  expect(await kept()).toBe(2)
  await page.keyboard.press('Escape')
  await desk.getByTitle('Signature', { exact: true }).click()
  await expect(desk.locator('.pdf-sig')).toHaveCount(2)
  // Forgetting one takes it off the list only.
  await desk.locator('.pdf-sig-x').first().click()
  expect(await kept()).toBe(1)
  await expect(desk.locator('.pdf-save')).toHaveText('Save (1)')
})
