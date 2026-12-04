// Shapes, signatures and form fields on a PDF: they float until Save, then
// live in the file; the original is backed up first.
import { readdir, readFile, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { PDFDocument, PDFName } from '@cantoo/pdf-lib'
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

// A fillable PDF: text, checkbox, radio group with 'a' preselected, dropdown.
async function formPdf(file) {
  const pdf = await PDFDocument.create()
  const p = pdf.addPage([595, 842])
  const form = pdf.getForm()
  form.createTextField('name').addToPage(p, { x: 60, y: 740, width: 300, height: 24 })
  form.createCheckBox('agree').addToPage(p, { x: 60, y: 690, width: 18, height: 18 })
  const plan = form.createRadioGroup('plan')
  plan.addOptionToPage('a', p, { x: 60, y: 640, width: 18, height: 18 })
  plan.addOptionToPage('b', p, { x: 120, y: 640, width: 18, height: 18 })
  plan.select('a')
  const city = form.createDropdown('city')
  city.addOptions(['x', 'y'])
  city.addToPage(p, { x: 60, y: 580, width: 160, height: 24 })
  await writeFile(file, await pdf.save())
}
async function openForm(page) {
  await page.goto(`${n.url}/?p=${encodeURIComponent('Work/Form.pdf')}`)
  const desk = page.locator('.desk.current')
  const layer = desk.locator('.pdf-page').first().locator('.annotationLayer')
  await expect(layer.locator('.textWidgetAnnotation input')).toBeVisible()
  await settled(page)
  return { desk, layer }
}

test('typed form fields and a shape are written into the PDF on one Save; the fields stay fields', async ({ page }) => {
  const file = join(n.vaults, 'Work', 'Form.pdf')
  await formPdf(file)
  const { desk, layer } = await openForm(page)
  // A preselected radio is not a change.
  await expect(desk.locator('.pdf-save')).toBeHidden()

  const name = layer.locator('.textWidgetAnnotation input')
  await name.fill('Ónega ñ €')
  await layer.locator('.checkBox input').check()
  await layer.locator('.radioButton input').nth(1).check()
  await layer.locator('.choiceWidgetAnnotation select').selectOption('y')
  await expect(desk.locator('.pdf-save')).toHaveText('Save (4)')
  // A pinch while typing redraws the page: the values and the focus stay.
  await name.focus()
  await name.evaluate(e => (e.dataset.before = 'zoom'))
  const at = await desk.locator('.pdf-page').first().boundingBox()
  await page.mouse.move(at.x + 500, at.y + 300)
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, -40)
  await page.keyboard.up('Control')
  await expect(desk.locator('.pdf-zoom')).not.toHaveText('100%')
  const redrawn = layer.locator('.textWidgetAnnotation input:not([data-before])')
  await expect(redrawn).toHaveValue('Ónega ñ €')
  await expect(redrawn).toBeFocused()
  await desk.getByTitle('Zoom out').click()
  await expect(desk.locator('.pdf-save')).toHaveText('Save (4)')
  // Print shows the typed values before Save: the printed page differs from the empty form's.
  await page.evaluate(() => {
    URL.revokeObjectURL = () => {}
    window.print = () => (window.printed = document.querySelector('.pdf-printout img').src)
  })
  const printed = async () => {
    await page.evaluate(() => (window.printed = null))
    await desk.getByTitle('Print').click()
    const src = await expect.poll(() => page.evaluate(() => window.printed)).not.toBeNull().then(() => page.evaluate(() => window.printed))
    return page.evaluate(async u => [...new Uint8Array(await (await fetch(u)).arrayBuffer())].join(), src)
  }
  const filledPrint = await printed()
  await name.fill('')
  const emptyPrint = await printed()
  expect(filledPrint).not.toBe(emptyPrint)
  await name.fill('Ónega ñ €')

  // A shape in the same Save.
  const box = await desk.locator('.pdf-page').first().boundingBox()
  await desk.getByTitle('Shape: drag on the page').click()
  await page.mouse.move(box.x + 400, box.y + 500)
  await page.mouse.down()
  await page.mouse.move(box.x + 600, box.y + 600, { steps: 5 })
  await page.mouse.up()
  await expect(desk.locator('.pdf-save')).toHaveText('Save (5)')

  await desk.locator('.pdf-save').click()
  await expect(desk.locator('.pdf-save')).toBeHidden({ timeout: 15_000 })
  await expect(layer.locator('.textWidgetAnnotation input')).toHaveValue('Ónega ñ €')

  const saved = await PDFDocument.load(await readFile(file))
  const form = saved.getForm()
  expect(form.getTextField('name').getText()).toBe('Ónega ñ €')
  expect(form.getCheckBox('agree').isChecked()).toBe(true)
  expect(form.getRadioGroup('plan').getSelected()).toBe('b')
  expect(form.getDropdown('city').getSelected()).toEqual(['y'])
  // The typed text has its own appearance, so other viewers show it.
  expect(form.getTextField('name').acroField.getWidgets()[0].dict.get(PDFName.of('AP'))).toBeTruthy()
  // The shape is drawn into the page.
  expect(saved.getPage(0).node.Contents()).toBeTruthy()
  const backups = (await readdir(join(tmpdir(), 'naveta-backups'))).filter(b => b.endsWith('-Form.pdf'))
  expect(backups.length).toBeGreaterThan(0)
})

test('a slow Save is not taken for a change on disk', async ({ page }) => {
  const file = join(n.vaults, 'Work', 'Form.pdf')
  await formPdf(file)
  const { desk, layer } = await openForm(page)
  // The file is written at once; the answer comes back after two checks of the open files.
  await page.route('**/api/pdf**', async route => {
    const res = await route.fetch()
    await new Promise(r => setTimeout(r, 3500))
    await route.fulfill({ response: res })
  })
  await layer.locator('.textWidgetAnnotation input').fill('slow')
  // Any banner shown while the answer is held back counts, even one gone by the end.
  await page.evaluate(() => {
    window.bannerSeen = false
    new MutationObserver(() => {
      if (document.querySelector('.banner:not([hidden])')) window.bannerSeen = true
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['hidden'], childList: true })
  })
  await desk.locator('.pdf-save').click()
  await page.waitForTimeout(3300)
  await expect(desk.locator('.pdf-save')).toBeHidden({ timeout: 15_000 })
  expect((await PDFDocument.load(await readFile(file))).getForm().getTextField('name').getText()).toBe('slow')
  expect(await page.evaluate(() => window.bannerSeen)).toBe(false)
})

test('typed fields are not thrown away when the PDF changes on disk', async ({ page }) => {
  const file = join(n.vaults, 'Work', 'Form.pdf')
  await formPdf(file)
  const { desk, layer } = await openForm(page)
  await layer.locator('.textWidgetAnnotation input').fill('kept')
  await expect(desk.locator('.pdf-save')).toHaveText('Save (1)')
  const later = new Date(Date.now() + 5000)
  await utimes(file, later, later)
  // The page checks open files every 1.5 s: it asks instead of reloading.
  await expect(desk.locator('.banner:not([hidden])')).toContainText('changed on disk', { timeout: 5000 })
  await expect(desk.locator('.pdf-save')).toHaveText('Save (1)')
  await expect(layer.locator('.textWidgetAnnotation input')).toHaveValue('kept')
})

test('a form that changed on disk is not saved, and Save stays to try again', async ({ page }) => {
  const file = join(n.vaults, 'Work', 'Form.pdf')
  await formPdf(file)
  const { desk, layer } = await openForm(page)
  await layer.locator('.textWidgetAnnotation input').fill('late')
  await expect(desk.locator('.pdf-save')).toHaveText('Save (1)')
  const later = new Date(Date.now() + 5000)
  await utimes(file, later, later)
  const before = await readFile(file)

  await desk.locator('.pdf-save').click()
  await expect(desk.locator('.banner:not([hidden])')).toContainText('changed on disk')
  await expect(desk.locator('.pdf-save')).toHaveText('Save (1)')
  await expect(desk.locator('.pdf-save')).toBeEnabled()
  expect((await readFile(file)).equals(before)).toBe(true)

  // After reopening the newer file, Save works again.
  await page.reload()
  const again = await openForm(page)
  await again.layer.locator('.textWidgetAnnotation input').fill('late')
  await again.desk.locator('.pdf-save').click()
  await expect(again.desk.locator('.pdf-save')).toBeHidden({ timeout: 15_000 })
  expect((await PDFDocument.load(await readFile(file))).getForm().getTextField('name').getText()).toBe('late')
})
