// A note over 500 000 characters opens in parts and edits as one page: a far edit changes only those bytes.
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
export default async ({ page, expect, shot, step, openNote, run }) => {
  const words = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. '
  const parts = ['# Big note\n\nJump: [[#Section 0999]]\n']
  for (let i = 1; i <= 1000; i++) {
    const id = String(i).padStart(4, '0')
    parts.push(`### Section ${id}\n\nSection ${id}. ${words.repeat(9)}\n\n| a | b |\n| --- | --- |\n| ${id} | x |\n`)
  }
  const text = parts.join('\n')
  const file = join(run.vaults, 'Work', 'Big.md')
  writeFileSync(file, text)
  await page.waitForTimeout(1500) // the tree learns of the new file
  await openNote('Work/Big.md')
  const desk = page.locator('.desk.current .main')
  await expect(desk.locator('.banner')).toBeHidden()
  await expect(desk.locator('.big-part').first().locator('.ProseMirror[contenteditable="true"]')).toHaveCount(1)
  const nodes = await page.evaluate(() => document.querySelectorAll('.desk.current .main *').length)
  expect(nodes).toBeLessThan(20_000)
  step(`open Work/Big.md (${(text.length / 1e6).toFixed(1)} MB)`, `no banner, editable, ${nodes} elements in the desk`)
  await shot('big-top')
  await desk.locator('a', { hasText: 'Section 0999' }).first().click()
  const h = desk.locator('h3', { hasText: /^Section 0999$/ })
  await expect(h).toBeInViewport()
  step('click [[#Section 0999]]', 'jumps to the heading, its part drawn')
  await h.click({ position: { x: 1, y: 4 } })
  await page.keyboard.type('Edited ')
  await page.waitForFunction(() => { const d = window.naveta.active; return d.timer === null && !d.saving })
  await expect.poll(() => readFileSync(file, 'utf8')).toBe(text.replace('### Section 0999\n', '### Edited Section 0999\n'))
  step('type at the start of that heading', 'after the save the file differs only by the typed text')
  await shot('big-edit')
  await expect.poll(async () => {
    await desk.evaluate(m => (m.scrollTop = m.scrollHeight))
    return desk.locator('h3', { hasText: 'Section 1000' }).count()
  }, { timeout: 20_000 }).toBe(1)
  step('scroll to the end', 'the last part is drawn')
}
