// A note's properties as fields: edit, add, remove; only those lines change.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export default async ({ page, run, expect, openNote, shot, step }) => {
  await openNote('Work/Projects/Launch Plan.md')
  const props = page.locator('.desk.current .main .props')
  await expect(props.locator('.props-row[data-key="status"] input')).toHaveValue('active')
  await expect(props.locator('.props-row[data-key="owner"] input')).toHaveValue('you')
  step('open Work/Projects/Launch Plan.md', 'status = active, owner = you')

  const file = join(run.vaults, 'Work', 'Props.md')
  const before = '---\ntitle: Draft\ncount: 3\ndone: false\ndue: 2026-12-04\ntags:\n  - a\n  - b\n---\n\nThe body stays.\n'
  await writeFile(file, before)
  await openNote('Work/Props.md')
  const row = key => props.locator(`.props-row[data-key="${key}"]`)
  await expect(props.locator('.props-row')).toHaveCount(5)
  await expect(row('due').locator('input')).toHaveAttribute('type', 'date')
  await expect(row('done').locator('input')).toHaveAttribute('type', 'checkbox')
  await shot('props-before')
  step('open Work/Props.md', 'five fields: text, number, checkbox, date, list')

  // Typed key by key, as a person does (a filled value would skip the key handlers).
  await row('title').locator('input').selectText()
  await row('title').locator('input').pressSequentially('Final: v2')
  await row('done').locator('input').check()
  await row('tags').locator('.props-new').fill('c')
  await row('tags').locator('.props-new').press('Enter')
  const want = before.replace('title: Draft', 'title: "Final: v2"').replace('done: false', 'done: true').replace('  - b\n', '  - b\n  - c\n')
  await expect.poll(() => readFile(file, 'utf8'), { timeout: 5000 }).toBe(want)
  step('edit title, tick done, add tag c', 'file differs only in those lines')

  await row('title').locator('input').press('ControlOrMeta+z')
  await expect(page.locator('.desk.current .main .ProseMirror')).toContainText('The body stays.')
  step('Cmd+Z in a field', 'the body is unchanged')

  await props.locator('.props-add').click()
  await props.locator('.props-name').fill('owner')
  await props.locator('.props-name').press('Enter')
  await row('count').hover()
  await row('count').locator('.props-del').click()
  await expect.poll(async () => {
    const t = await readFile(file, 'utf8')
    return t.includes('owner:\n---') && !t.includes('count:') && t.endsWith('\n\nThe body stays.\n')
  }, { timeout: 5000 }).toBe(true)
  await shot('props-after')
  step('+ Property owner, remove count', 'owner: added before the fence, count: gone, body intact')

  // Open a PDF from the finder, without reloading the page.
  await page.keyboard.press('ControlOrMeta+Alt+k')
  await page.keyboard.type('Agenda.pdf')
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => window.naveta.active.path)).toBe('Work/Meetings/Agenda.pdf')
  await expect(props).toBeHidden()
  step('open Agenda.pdf from the finder', 'no form')
}
