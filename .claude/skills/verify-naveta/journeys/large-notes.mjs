// A note over 500 000 characters opens read-only, drawn in parts; links to its headings still jump.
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
  await expect(desk.locator('.banner')).toContainText('large')
  expect(await desk.locator('.ProseMirror[contenteditable="true"]').count()).toBe(0)
  const nodes = await page.evaluate(() => document.querySelectorAll('.desk.current .main *').length)
  expect(nodes).toBeLessThan(20_000)
  step(`open Work/Big.md (${(text.length / 1e6).toFixed(1)} MB)`, `read-only banner, ${nodes} elements in the desk`)
  await shot('big-top')
  await desk.locator('a', { hasText: 'Section 0999' }).first().click()
  await expect(desk.locator('h3', { hasText: 'Section 0999' })).toBeInViewport()
  step('click [[#Section 0999]]', 'jumps to the heading, its part drawn')
  await shot('big-jump')
  await expect.poll(async () => {
    await desk.evaluate(m => (m.scrollTop = m.scrollHeight))
    return desk.locator('h3', { hasText: 'Section 1000' }).count()
  }, { timeout: 20_000 }).toBe(1)
  step('scroll to the end', 'the last part is drawn')
  expect(readFileSync(file, 'utf8')).toBe(text)
  step('read the file', 'bytes unchanged')
}
