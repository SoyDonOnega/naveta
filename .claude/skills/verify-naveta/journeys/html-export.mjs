// Right-click a note, Download as HTML: one self-contained file, images inside,
// links reduced to text, an edit made just before included.
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

// A 16×16 black PNG.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAAAAAA6mKC9AAAAEUlEQVR4nGNgGAWjYBSAAQAEEAABn0dwSAAAAABJRU5ErkJggg==', 'base64')
const NOTE = `---
title: Export test
---
# Export

| Tax | Rate |
| --- | ---: |
| VAT | 21 % |

![[dot.png]]

See [[Welcome|the welcome note]] and below:

![[Formatting]]

> [!tip] Remember
> Keep it short.

- [x] done
- [ ] open
`

export default async ({ page, browser, run, expect, shot, step, openNote, caretAtEnd, evidence }) => {
  const work = join(run.vaults, 'Work')
  await writeFile(join(work, 'dot.png'), PNG)
  await writeFile(join(work, 'Export.md'), NOTE)
  const files = (await readdir(work)).sort()
  await openNote('Work/Export.md')
  step('write Work/Export.md and Work/dot.png, open the note', 'note open')

  // Type a line, then download at once: the pending save must land first.
  const editor = page.locator('.desk.current .ProseMirror[contenteditable="true"]').first()
  await caretAtEnd(editor.locator('li').last())
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.keyboard.type('Fresh line')

  // A new right-click replaces the open menu, so the sidebar stays open throughout.
  await page.mouse.move(6, 400, { steps: 4 })
  await page.mouse.move(100, 400, { steps: 4 })
  await expect(page.locator('body')).toHaveClass(/side-shown/)
  const tree = page.locator('.desk.current .tree')
  await tree.locator('summary', { hasText: /^Projects$/ }).click({ button: 'right' })
  await expect(page.locator('.ctx button', { hasText: 'Rename…' })).toBeVisible()
  await expect(page.locator('.ctx button', { hasText: 'Download as HTML' })).toHaveCount(0)
  step('right-click the folder Projects', 'no Download as HTML')

  // At the link's left edge: the folder's menu covers the rest of it.
  await tree.locator('a[data-path="Work/Export.md"]').click({ button: 'right', position: { x: 30, y: 8 } })
  const item = page.locator('.ctx button', { hasText: 'Download as HTML' })
  await expect(item).toBeVisible()
  await shot('menu')
  const [download] = await Promise.all([page.waitForEvent('download'), item.click()])
  expect(download.suggestedFilename()).toBe('Export.html')
  const saved = join(evidence, 'Export.html')
  await download.saveAs(saved)
  const html = await readFile(saved, 'utf8')
  step('right-click Export, Download as HTML', `got ${download.suggestedFilename()} (${html.length} bytes)`)

  for (const has of ['<!DOCTYPE html>', '<title>Export</title>', '<table>', '<img src="data:image/png;base64,', 'the welcome note', 'class="callout"', 'class="callout-label">tip<', '<strong class="callout-title">Remember</strong><br>', '<td align="right">21 %</td>','Fresh line', 'checked=""', 'Formatting']) {
    expect(html, has).toContain(has)
  }
  for (const not of ['/__wiki/', '/__embed/', '/api/', 'title: Export test', '<script']) expect(html, not).not.toContain(not)
  step('file contents', 'table, inlined image, link text, callout, typed line, task; no vault addresses, no frontmatter')

  const note = await readFile(join(work, 'Export.md'), 'utf8')
  expect(note).toContain('Fresh line')
  expect((await readdir(work)).sort()).toEqual(files)
  step('vault', 'the note holds the typed line; no new file in Work/')

  const alone = await browser.newPage()
  await alone.goto(pathToFileURL(saved).href)
  await expect(alone.locator('table td', { hasText: 'VAT' })).toBeVisible()
  await expect.poll(() => alone.locator('img').first().evaluate(i => i.naturalWidth)).toBe(16)
  await alone.screenshot({ path: join(evidence, 'export-opened.png'), fullPage: true })
  await alone.close()
  step('open Export.html as file://', 'table shown, image 16 px wide')
}
