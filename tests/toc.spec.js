// A table of contents from the `/` menu: a list of [[#Heading]] links that
// follows the headings while it matches them.
import { readFile, writeFile } from 'node:fs/promises'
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

// Long enough to scroll: a link far below its heading must bring the heading up.
const FILL = Array.from({ length: 40 }, (_, i) => `Line ${i}.`).join('\n\n')
const NOTE = `# Guide\n\nIntro.\n\n## Setup (Mac)\n\nText.\n\n### Mac\n\nText.\n\n## Use\n\n${FILL}\n\n- [[#Use]]\n- [[#Guide]]\n`
const TOC = '- [[#Guide]]\n  - [[#Setup (Mac)]]\n    - [[#Mac]]\n  - [[#Use]]'

async function openGuide(page) {
  const file = join(n.vaults, 'Work', 'Guide.md')
  await writeFile(file, NOTE)
  await page.goto(`${n.url}/?p=${encodeURIComponent('Work/Guide.md')}`)
  await page.waitForFunction(() => window.naveta?.active?.path === 'Work/Guide.md')
  await settled(page)
  const editor = page.locator('.desk.current .main .ProseMirror[contenteditable="true"]')
  return { file, editor }
}
const saved = (file, want) => expect.poll(() => readFile(file, 'utf8'), { timeout: 5000 }).toBe(want)

test('`/` Table of contents writes the list; it follows the headings, one undo takes back both', async ({ page }) => {
  const { file, editor } = await openGuide(page)
  await editor.getByText('Intro.').click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/')
  await page.locator('.milkdown-slash-menu').getByText('Table of contents').click()
  const inserted = NOTE.replace('Intro.\n\n', `Intro.\n\n${TOC}\n\n`)
  await saved(file, inserted)
  // The hand-written list at the end is not a full table of contents: never touched.
  await expect(editor.locator('a', { hasText: /^Setup \(Mac\)$/ })).toHaveCount(1)

  // Rename a heading: the list follows.
  await editor.locator('h2', { hasText: 'Use' }).click()
  await page.keyboard.press('End')
  await page.keyboard.type(' daily')
  const renamed = inserted.replace('## Use\n', '## Use daily\n').replace('  - [[#Use]]', '  - [[#Use daily]]')
  await saved(file, renamed)
  // Undo the typing: heading and list go back together.
  await page.keyboard.press('ControlOrMeta+z')
  await saved(file, inserted)

  // A link scrolls to its heading: from the bottom of the note, Use is in view again.
  await editor.locator('a', { hasText: /^Guide$/ }).last().scrollIntoViewIfNeeded()
  await editor.locator('a', { hasText: /^Use$/ }).last().click()
  await expect.poll(() => editor.locator('h2', { hasText: /^Use$/ }).evaluate(h => Math.round(h.getBoundingClientRect().top))).toBeLessThan(200)
})

test('links to headings with brackets survive a save', async ({ page }) => {
  const file = join(n.vaults, 'Work', 'Links.md')
  await writeFile(file, 'See [[Guide#Setup (Mac)]], [[Tax (VAT)]] and [[#]].\n\nEdit here.\n')
  await page.goto(`${n.url}/?p=${encodeURIComponent('Work/Links.md')}`)
  await page.waitForFunction(() => window.naveta?.active?.path === 'Work/Links.md')
  await settled(page)
  await page.locator('.desk.current .main .ProseMirror').getByText('Edit here.').click()
  await page.keyboard.press('End')
  await page.keyboard.type('!')
  await saved(file, 'See [[Guide#Setup (Mac)]], [[Tax (VAT)]] and [[#]].\n\nEdit here.!\n')
  // The same paragraph edited: every link comes back as written.
  await page.locator('.desk.current .main .ProseMirror').getByText('See').click()
  await page.keyboard.press('Home')
  await page.keyboard.type('> ')
  await saved(file, '> See [[Guide#Setup (Mac)]], [[Tax (VAT)]] and [[#]].\n\nEdit here.!\n')
})

test('a new heading joins the list; a list edited by hand stops following', async ({ page }) => {
  const { file, editor } = await openGuide(page)
  const toc = NOTE.replace('Intro.\n\n', `Intro.\n\n${TOC}\n\n`)
  await writeFile(file, toc)
  await page.reload()
  await page.waitForFunction(() => window.naveta?.active?.path === 'Work/Guide.md')
  await settled(page)
  await editor.getByText('Line 39.').click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('## Notes')
  const added = toc.replace('Line 39.\n', 'Line 39.\n\n## Notes\n').replace('  - [[#Use]]', '  - [[#Use]]\n  - [[#Notes]]')
  await saved(file, added)

  // Break the match by hand (drop the last entry); later heading changes leave it alone.
  await writeFile(file, toc.replace('  - [[#Use]]\n', ''))
  await page.reload()
  await page.waitForFunction(() => window.naveta?.active?.path === 'Work/Guide.md')
  await settled(page)
  await editor.locator('h2', { hasText: /^Use$/ }).click()
  await page.keyboard.press('End')
  await page.keyboard.type('!')
  await saved(file, toc.replace('  - [[#Use]]\n', '').replace('## Use\n', '## Use!\n'))
})

test('headings with Markdown signs keep their list in step', async ({ page }) => {
  const file = join(n.vaults, 'Work', 'Code.md')
  await writeFile(file, '# Use *args and **kw\n\nIntro.\n\n## a_b_c > d\n\nText.\n')
  await page.goto(`${n.url}/?p=${encodeURIComponent('Work/Code.md')}`)
  await page.waitForFunction(() => window.naveta?.active?.path === 'Work/Code.md')
  await settled(page)
  const editor = page.locator('.desk.current .main .ProseMirror[contenteditable="true"]')
  await editor.getByText('Intro.').click()
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/')
  await page.locator('.milkdown-slash-menu').getByText('Table of contents').click()
  await expect.poll(() => readFile(file, 'utf8'), { timeout: 5000 }).toContain('- [[#Use *args and **kw]]\n  - [[#a_b_c > d]]\n')
  await expect(editor.locator('a', { hasText: 'Use *args and **kw' })).toHaveCount(1)
  await editor.locator('h2').click()
  await page.keyboard.press('End')
  await page.keyboard.type('!')
  await expect.poll(() => readFile(file, 'utf8'), { timeout: 5000 }).toContain('  - [[#a_b_c > d!]]\n')
})
