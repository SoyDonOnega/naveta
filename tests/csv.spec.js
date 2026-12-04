// A .csv as an editable table: only what is typed changes; delimiter, quotes,
// line endings and the missing last line break are kept.
import { readFile, stat, writeFile } from 'node:fs/promises'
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

const CSV = '﻿Name;City;Note\r\nAna;Madrid;"says ""hi""; twice"\r\nBo;Lyon;\r\nCy;"Rome";x'
async function openCsv(page, name = 'People.csv', text = CSV) {
  const file = join(n.vaults, 'Work', name)
  await writeFile(file, text)
  await page.goto(`${n.url}/?p=${encodeURIComponent(`Work/${name}`)}`)
  await page.waitForFunction(p => window.naveta?.active?.path === p, `Work/${name}`)
  await settled(page)
  return { file, table: page.locator('.desk.current .main .viewer.csv') }
}
const saved = (file, want) => expect.poll(() => readFile(file, 'utf8'), { timeout: 5000 }).toBe(want)
const cellAt = (table, r, c) => table.locator(`[data-r="${r}"][data-c="${c}"]`)
async function retype(page, cell, text) {
  await cell.click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type(text)
}

test('typing in a cell changes only that cell; the rest keeps its bytes', async ({ page }) => {
  const { file, table } = await openCsv(page)
  await expect(table.locator('th[data-r]')).toHaveText(['Name', 'City', 'Note'])
  await expect(cellAt(table, 1, 2)).toHaveText('says "hi"; twice')
  await retype(page, cellAt(table, 2, 1), 'Paris')
  await saved(file, CSV.replace('Bo;Lyon;', 'Bo;Paris;'))
  // A value with the delimiter or a quote is quoted; a header is a cell like any other.
  await retype(page, cellAt(table, 0, 0), 'Full; name')
  await saved(file, CSV.replace('Bo;Lyon;', 'Bo;Paris;').replace('﻿Name;', '﻿"Full; name";'))
})

test('rows and columns are added and removed; line endings and the missing last break stay', async ({ page }) => {
  const { file, table } = await openCsv(page)
  await table.getByRole('button', { name: '+ Row' }).click()
  await cellAt(table, 4, 0).click()
  await page.keyboard.type('Di')
  await saved(file, `${CSV}\r\nDi;;`)
  await table.getByRole('button', { name: '+ Column' }).click()
  await cellAt(table, 0, 3).click()
  await page.keyboard.type('Age')
  await saved(file, '﻿Name;City;Note;Age\r\nAna;Madrid;"says ""hi""; twice";\r\nBo;Lyon;;\r\nCy;"Rome";x;\r\nDi;;;')
  // Remove the last row (the line break before it goes too) and the Note column.
  await table.locator('tbody tr').last().hover()
  await table.locator('tbody tr').last().getByTitle('Remove this row').click()
  await table.locator('.csv-tools td').nth(2).getByTitle('Remove this column').click()
  await saved(file, '﻿Name;City;Age\r\nAna;Madrid;\r\nBo;Lyon;\r\nCy;"Rome";')
})

test('Enter moves down, Shift+Enter breaks the line inside the cell', async ({ page }) => {
  const { file, table } = await openCsv(page, 'Plain.csv', 'a,b\n1,2\n3,4\n')
  await cellAt(table, 1, 0).click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await expect(cellAt(table, 2, 0)).toBeFocused()
  await page.keyboard.press('End')
  await page.keyboard.press('Shift+Enter')
  await page.keyboard.type('x')
  await saved(file, 'a,b\n1,2\n"3\nx",4\n')
})

test('a file that is not UTF-8, or has a quote never closed, opens read-only and is not written', async ({ page }) => {
  const bytes = Buffer.from('name,city\nJos\xe9,M\xe1laga\n', 'latin1')
  const latin = join(n.vaults, 'Work', 'Latin.csv')
  await writeFile(latin, bytes)
  await page.goto(`${n.url}/?p=${encodeURIComponent('Work/Latin.csv')}`)
  await page.waitForFunction(() => window.naveta?.active?.path === 'Work/Latin.csv')
  await settled(page)
  const table = page.locator('.desk.current .main .viewer.csv')
  await expect(table.locator('.base-note')).toContainText('not UTF-8')
  await expect(table.locator('[contenteditable]')).toHaveCount(0)
  const { table: t2 } = await openCsv(page, 'Open.csv', 'a,b\n"never,closed\n')
  await expect(t2.locator('.base-note')).toContainText('never closed')
  expect(Buffer.compare(await readFile(latin), bytes)).toBe(0)
})

test('the note save route writes notes and CSV files only', async ({ page }) => {
  await writeFile(join(n.vaults, 'Work', 'B.base'), 'views: []\n')
  await page.goto(n.url)
  for (const path of ['Work/Projects/Burndown.svg', 'Work/Projects/Status Report.html', 'Work/Meetings/Agenda.pdf', 'Work/B.base']) {
    const before = await readFile(join(n.vaults, path))
    // The right mtime: only the kind of file can refuse it.
    const { mtimeMs } = await stat(join(n.vaults, path))
    const r = await page.request.put(`${n.url}/api/note`, { data: { path, text: 'x', mtimeMs }, headers: { origin: n.url } })
    expect(r.ok(), path).toBe(false)
    expect(Buffer.compare(await readFile(join(n.vaults, path)), before), path).toBe(0)
  }
})

test('an empty file grows by + Row and + Column', async ({ page }) => {
  const { file, table } = await openCsv(page, 'Empty.csv', '')
  await table.getByRole('button', { name: '+ Row' }).click()
  await cellAt(table, 0, 0).click()
  await page.keyboard.type('a')
  await table.getByRole('button', { name: '+ Column' }).click()
  await cellAt(table, 0, 1).click()
  await page.keyboard.type('b')
  await saved(file, 'a,b\n')
})
