// Type in a note: only the typed text changes in the file; undo brings the file back.
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

export default async ({ page, run, expect, shot, step, openNote, caretAtEnd }) => {
  await openNote('Work/Formatting.md')
  const file = join(run.vaults, 'Work', 'Formatting.md')
  const before = await readFile(file, 'utf8')
  const editor = page.locator('.desk.current .ProseMirror[contenteditable="true"]').first()
  await caretAtEnd(editor.locator('p').first())
  await page.keyboard.type(' zq')
  await expect.poll(() => readFile(file, 'utf8'), { timeout: 10_000 }).not.toBe(before)
  const after = await readFile(file, 'utf8')
  const changed = after.split('\n').filter((l, i) => l !== before.split('\n')[i])
  expect(changed).toHaveLength(1)
  expect(changed[0]).toMatch(/ zq$/)
  step('type " zq" at the end of the first paragraph', `one line changed: ${JSON.stringify(changed[0].slice(-40))}`)
  await shot('typed')
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => readFile(file, 'utf8'), { timeout: 10_000 }).toBe(before)
  step('undo', 'file is byte for byte as before')
}
