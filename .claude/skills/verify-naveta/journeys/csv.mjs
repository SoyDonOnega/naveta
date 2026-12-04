// A .csv as an editable table: only typed cells change; ; CRLF, quotes and the
// missing last line break are kept.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export default async ({ page, run, expect, openNote, shot, step }) => {
  const file = join(run.vaults, 'Work', 'People.csv')
  const before = 'Name;City;Note\r\nAna;Madrid;"one; two"\r\nBo;Lyon;\r\nCy;Rome;x'
  await writeFile(file, before)
  await openNote('Work/Welcome.md')
  await page.keyboard.press('ControlOrMeta+Alt+k')
  await page.keyboard.type('People.csv')
  await page.keyboard.press('Enter')
  const table = page.locator('.desk.current .main .viewer.csv')
  await expect(table.locator('th[data-r]')).toHaveText(['Name', 'City', 'Note'])
  await expect(table.locator('tbody tr')).toHaveCount(3)
  await shot('csv-before')
  step('Cmd+Option+K, People.csv', 'header Name, City, Note and three rows')

  const cell = (r, c) => table.locator(`[data-r="${r}"][data-c="${c}"]`)
  const saved = want => expect.poll(() => readFile(file, 'utf8'), { timeout: 5000 }).toBe(want)
  await cell(2, 1).click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('Paris')
  await saved(before.replace('Bo;Lyon;', 'Bo;Paris;'))
  step('type Paris over Lyon', 'the file differs only in that cell')

  await table.getByRole('button', { name: '+ Row' }).click()
  await cell(4, 0).click()
  await page.keyboard.type('Di')
  await table.getByRole('button', { name: '+ Column' }).click()
  await cell(0, 3).click()
  await page.keyboard.type('Age')
  await table.locator('tbody tr').nth(1).hover()
  await table.locator('tbody tr').nth(1).getByTitle('Remove this row').click()
  await saved('Name;City;Note;Age\r\nAna;Madrid;"one; two";\r\nCy;Rome;x;\r\nDi;;;')
  await shot('csv-after')
  step('+ Row Di, + Column Age, remove the Bo row', '; and CRLF kept, the quoted cell as it was, no last line break')
}
