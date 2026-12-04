// `/` Table of contents: a list of [[#Heading]] links that follows the headings.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export default async ({ page, run, expect, openNote, shot, step }) => {
  const file = join(run.vaults, 'Work', 'Guide.md')
  const fill = Array.from({ length: 30 }, (_, i) => `Line ${i}.`).join('\n\n')
  const before = `# Guide\n\nIntro.\n\n## Setup\n\nText.\n\n### Mac\n\nText.\n\n## Use\n\n${fill}\n`
  await writeFile(file, before)
  await openNote('Work/Guide.md')
  const editor = page.locator('.desk.current .main .ProseMirror[contenteditable="true"]')
  const saved = want => expect.poll(() => readFile(file, 'utf8'), { timeout: 5000 }).toBe(want)

  await editor.getByText('Intro.').click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/')
  await page.locator('.milkdown-slash-menu').getByText('Table of contents').click()
  const toc = '- [[#Guide]]\n  - [[#Setup]]\n    - [[#Mac]]\n  - [[#Use]]'
  const inserted = before.replace('Intro.\n\n', `Intro.\n\n${toc}\n\n`)
  await saved(inserted)
  await shot('toc-inserted')
  step('after Intro., `/` → Table of contents', 'the file holds the nested [[#…]] list, nothing else changed')

  await editor.locator('h2', { hasText: /^Use$/ }).click({ clickCount: 3 })
  await page.keyboard.type('Daily use')
  await saved(inserted.replace('## Use\n', '## Daily use\n').replace('[[#Use]]', '[[#Daily use]]'))
  step('rename Use to Daily use', 'the list reads [[#Daily use]]')

  await editor.getByText('Line 29.').scrollIntoViewIfNeeded()
  await editor.locator('a', { hasText: /^Mac$/ }).click()
  await expect.poll(() => editor.locator('h3', { hasText: /^Mac$/ }).evaluate(h => Math.round(h.getBoundingClientRect().top))).toBeLessThan(200)
  await shot('toc-clicked')
  step('scroll down, click Mac in the list', 'the Mac heading is at the top')
}
