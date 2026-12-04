// Paste an image into a note, drop two more: each is kept in the vault and embedded.
import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'

export default async ({ page, run, expect, shot, step, openNote, caretAtEnd }) => {
  await openNote('Work/Welcome.md')
  const file = join(run.vaults, 'Work', 'Welcome.md')
  const before = await readFile(file, 'utf8')
  const editor = page.locator('.desk.current .ProseMirror[contenteditable="true"]').first()
  await caretAtEnd(editor.locator('p').first())
  // The user's own gestures arrive as paste and drop events carrying files.
  const send = (type, name) =>
    editor.evaluate(async (el, [type, name]) => {
      // A real 16×16 PNG, drawn on the spot.
      const c = new OffscreenCanvas(16, 16)
      c.getContext('2d').fillRect(0, 0, 16, 16)
      const dt = new DataTransfer()
      dt.items.add(new File([await c.convertToBlob({ type: 'image/png' })], name, { type: 'image/png' }))
      const p = el.querySelector('p').getBoundingClientRect() // dropped on the first letters of the paragraph
      el.dispatchEvent(type === 'paste'
        ? new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })
        : new DragEvent('drop', { dataTransfer: dt, clientX: p.left + 5, clientY: p.top + 5, bubbles: true, cancelable: true }))
    }, [type, name])
  await send('paste', 'image.png')
  await expect.poll(() => readFile(file, 'utf8'), { timeout: 10_000 }).toMatch(/!\[\[Pasted image \d{14}\.png\]\]/)
  step('paste a clipboard image', 'note gains ![[Pasted image <stamp>.png]]')
  await send('drop', 'chart.png')
  await send('drop', 'chart.png')
  await expect.poll(() => readFile(file, 'utf8'), { timeout: 10_000 }).toContain('![[chart 1.png]]')
  step('drop chart.png twice onto the first letters of a paragraph', 'note gains ![[chart.png]] and ![[chart 1.png]]')
  const files = await readdir(join(run.vaults, 'Work'))
  expect(files).toEqual(expect.arrayContaining(['chart.png', 'chart 1.png']))
  step('vault folder', files.filter(f => f.endsWith('.png')).join(', '))
  await expect(editor.locator('img[src*="chart"]')).toHaveCount(2)
  await expect.poll(() => editor.locator('img[src*="chart.png"]').first().evaluate(i => i.naturalWidth)).toBe(16)
  step('images on the page', 'two chart images load (16 px wide)')
  const after = await readFile(file, 'utf8')
  const untouched = before.split('\n').filter(l => !after.includes(l))
  expect(untouched).toEqual([])
  step('rest of the note', 'every original line still present, no paragraph split')
  await shot('images-in-note')
}
