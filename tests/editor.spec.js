// What a person does in the page: open notes, write, undo, switch desks, search.
import { writeFileSync } from 'node:fs'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { PDFDocument } from '@cantoo/pdf-lib'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { notesIn, settled, startNaveta } from './naveta.js'

let n
const errors = []
test.beforeEach(async ({ page }) => {
  n = await startNaveta()
  errors.length = 0
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => m.type() === 'error' && errors.push(m.text()))
})
test.afterEach(async () => {
  // Read the errors before stopping: stopping cuts the live-update stream.
  const seen = [...errors]
  await n.stop()
  expect(seen).toEqual([])
})

const open = async (page, path) => {
  await page.goto(`${n.url}/?p=${encodeURIComponent(path)}`)
  await page.waitForFunction(p => window.naveta?.active?.path === p, path)
  await settled(page)
}

test('every demo note opens and would save back byte for byte', async ({ page }) => {
  await open(page, 'Work/Welcome.md')
  const result = await page.evaluate(() => window.navetaCheck())
  expect(result.changed).toEqual([])
  expect(result.ok).toBe((await notesIn(n.vaults)).length)
})

// Naveta rewrites only the block you touched; every other byte stays as it was.
test('in every demo note, typing changes only the typed text', async ({ page }) => {
  test.setTimeout(180_000)
  let edited = 0
  for (const path of await notesIn(n.vaults)) {
    const file = join(n.vaults, path)
    const before = await readFile(file, 'utf8')
    await open(page, path)
    const para = page.locator('.desk.current .ProseMirror > p').filter({ hasText: /\w/ }).first()
    if (!(await para.count())) continue
    await para.click()
    await page.keyboard.press('End')
    await page.keyboard.type(' zq')
    await expect.poll(() => readFile(file, 'utf8'), { timeout: 10_000, message: path }).not.toBe(before)
    expect((await readFile(file, 'utf8')).replace(' zq', ''), path).toBe(before)
    edited++
  }
  expect(edited).toBeGreaterThanOrEqual(8)
})

test('typing saves only what was typed, and undo restores the file', async ({ page }) => {
  const file = join(n.vaults, 'Work', 'Welcome.md')
  const before = await readFile(file, 'utf8')
  await open(page, 'Work/Welcome.md')
  await page.locator('.desk.current .ProseMirror p').first().click()
  await page.keyboard.press('End')
  await page.keyboard.type(' smoke')
  await expect.poll(() => readFile(file, 'utf8'), { timeout: 10_000 }).not.toBe(before)
  const after = await readFile(file, 'utf8')
  expect(after.replace(' smoke', '')).toBe(before)
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(() => readFile(file, 'utf8'), { timeout: 10_000 }).toBe(before)
})

test('the title is the root folder and there is one desk per vault', async ({ page }) => {
  await open(page, 'Work/Welcome.md')
  await expect(page).toHaveTitle('vaults')
  const desks = await page.locator('.desk').evaluateAll(d => d.map(x => x.dataset.vault))
  expect(desks).toEqual(['Work', 'Ideas', 'Code', 'Home'])
})

test('a sideways swipe opens the next desk', async ({ page }) => {
  await open(page, 'Work/Welcome.md')
  await page.mouse.move(640, 400)
  for (let i = 0; i < 4; i++) await page.mouse.wheel(60, 0)
  await expect.poll(() => page.evaluate(() => window.naveta.active.vault)).toBe('Ideas')
})

test('search across desks opens the note', async ({ page }) => {
  await open(page, 'Work/Welcome.md')
  await page.keyboard.press('Meta+Alt+KeyK')
  await page.keyboard.type('coffee')
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => window.naveta.active.path)).toBe('Ideas/Coffee Robot.md')
})

test('a PDF shows its pages, page number, zoom and selectable text, and a swipe still moves desks', async ({ page, browser }) => {
  // A three-page PDF made on the spot, in the temporary copy of the demo.
  const maker = await browser.newPage()
  await maker.setContent(['One', 'Two', 'Three'].map(w => `<h1 style="page-break-after:always">Page ${w}</h1>`).join(''))
  await maker.pdf({ path: join(n.vaults, 'Work', 'Sample.pdf') })
  await maker.close()
  await open(page, 'Work/Sample.pdf')
  const desk = page.locator('.desk.current')
  await expect(desk.locator('.pdf-at')).toHaveText('1 / 3')
  await expect(desk.locator('.textLayer').first()).toContainText('Page One')
  await desk.getByTitle('Zoom in').click()
  await expect(desk.locator('.pdf-zoom')).toHaveText('120%')
  await expect(desk.locator('.pdf-tools a')).toHaveAttribute('download', 'Sample.pdf')
  // Print: catch what would go to the printer and print it to a PDF instead.
  await page.evaluate(() => {
    URL.revokeObjectURL = () => {}
    window.print = () => (window.printed = [document.querySelector('.pdf-printout').cloneNode(true), document.head.lastElementChild.cloneNode(true)])
  })
  await desk.getByTitle('Print').click()
  await page.waitForFunction(() => window.printed)
  await expect(desk.getByTitle('Print')).toBeEnabled()
  expect(await page.locator('.pdf-printout').count()).toBe(0)
  await page.evaluate(() => (document.body.append(window.printed[0]), document.head.append(window.printed[1])))
  const printed = await page.pdf({ preferCSSPageSize: true })
  await page.evaluate(() => window.printed.forEach(e => e.remove()))
  writeFileSync(test.info().outputPath('printed.pdf'), printed)
  expect((await PDFDocument.load(printed)).getPageCount()).toBe(3)
  // Zoomed wider than the card, a sideways swipe first pans the page; at 100% it moves desks.
  await desk.getByTitle('Zoom out').click()
  await expect(desk.locator('.pdf-zoom')).toHaveText('100%')
  await page.mouse.move(640, 500)
  for (let i = 0; i < 4; i++) await page.mouse.wheel(60, 0)
  await expect.poll(() => page.evaluate(() => window.naveta.active.vault)).toBe('Ideas')
})

test('Cmd+Option+S finds words inside notes, ignoring case and accents, and opens the note at that line', async ({ page }) => {
  const long = Array.from({ length: 60 }, (_, i) => `Line ${i} of filler text.`).join('\n\n')
  await writeFile(join(n.vaults, 'Work', 'Tax Note.md'), `# Tax note\n\n${long}\n\nLa tributación de los dividendos.\n`)
  await open(page, 'Work/Welcome.md')
  await page.keyboard.press('ControlOrMeta+Alt+s')
  const finder = page.locator('.finder')
  await finder.locator('input').fill('TRIBUTACION dividendos')
  await expect(finder.locator('.found')).toHaveCount(1)
  await expect(finder.locator('.found .n')).toHaveText('Tax Note')
  await expect(finder.locator('.hit mark')).toHaveText(['tributación', 'dividendos'])
  await page.keyboard.press('Enter')
  await expect.poll(() => page.evaluate(() => window.naveta.active.path)).toBe('Work/Tax Note.md')
  const line = page.locator('.desk.current .ProseMirror p', { hasText: 'La tributación de los dividendos.' })
  await expect(line).toBeInViewport()
  await expect.poll(() => page.evaluate(() => CSS.highlights.get('naveta-found')?.size ?? 0)).toBe(2)
  // A word in another vault, then nothing found.
  await page.keyboard.press('ControlOrMeta+Alt+s')
  await finder.locator('input').fill('espresso tuesdays')
  await expect(finder.locator('.found .n')).toHaveText('Coffee Robot')
  await finder.locator('input').fill('zzqqxx')
  await expect(finder.locator('.none')).toHaveText('Not found in any note')
  await page.keyboard.press('Escape')
  await expect(finder).toHaveCount(0)
})

test('an image pasted or dropped into a note is kept in the vault and embedded where it went', async ({ page }) => {
  await open(page, 'Work/Welcome.md')
  const file = join(n.vaults, 'Work', 'Welcome.md')
  const editor = page.locator('.desk.current .ProseMirror[contenteditable="true"]').first()
  await editor.locator('p').first().click()
  await page.keyboard.press('End')
  // A 1×1 PNG: pasted from the clipboard (named image.png), then dropped twice as chart.png.
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg=='
  const send = (type, name) =>
    editor.evaluate((el, [type, name, png]) => {
      const bytes = Uint8Array.from(atob(png), c => c.charCodeAt(0))
      const dt = new DataTransfer()
      dt.items.add(new File([bytes], name, { type: 'image/png' }))
      const p = el.querySelector('p').getBoundingClientRect()
      const ev = type === 'paste'
        ? new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })
        : new DragEvent('drop', { dataTransfer: dt, clientX: p.left + 5, clientY: p.bottom - 5, bubbles: true, cancelable: true })
      el.dispatchEvent(ev)
    }, [type, name, png])
  await send('paste', 'image.png')
  await expect.poll(() => readFile(file, 'utf8'), { timeout: 10_000 }).toMatch(/!\[\[Pasted image \d{14}\.png\]\]/)
  await send('drop', 'chart.png')
  await send('drop', 'chart.png')
  await expect.poll(() => readFile(file, 'utf8'), { timeout: 10_000 }).toContain('![[chart 1.png]]')
  const text = await readFile(file, 'utf8')
  expect(text).toContain('![[chart.png]]')
  const kept = await readdir(join(n.vaults, 'Work'))
  expect(kept).toEqual(expect.arrayContaining(['chart.png', 'chart 1.png']))
  expect(kept.some(f => /^Pasted image \d{14}\.png$/.test(f))).toBe(true)
  await expect(editor.locator('img[src*="chart"]')).toHaveCount(2)
  await expect.poll(() => editor.locator('img[src*="chart.png"]').first().evaluate(i => i.naturalWidth)).toBe(1)
})

test('on load the desk is in place and the sidebar stays shut; moving to the left edge opens it', async ({ page }) => {
  // Every frame from the start: the desk never slides in under the pointer.
  await page.addInitScript(() => {
    window.deskXs = []
    const tick = () => {
      const x = document.querySelector('.desk.current')?.getBoundingClientRect().x
      if (x !== undefined) window.deskXs.push(x)
      if (window.deskXs.length < 30) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  await page.goto(`${n.url}/?p=${encodeURIComponent('Work/Welcome.md')}`)
  await page.mouse.move(640, 400)
  await expect.poll(() => page.evaluate(() => window.deskXs.length)).toBe(30)
  expect(new Set(await page.evaluate(() => window.deskXs))).toEqual(new Set([0]))
  await expect(page.locator('body')).not.toHaveClass(/side-shown/)
  // A real move to the left edge still opens it, and leaving closes it.
  await page.mouse.move(6, 400, { steps: 4 })
  await expect(page.locator('body')).toHaveClass(/side-shown/)
  await page.mouse.move(900, 400, { steps: 4 })
  await expect(page.locator('body')).not.toHaveClass(/side-shown/)
})

test('the sidebar waits a moment when the pointer leaves the window, so overshooting the edge keeps it', async ({ page }) => {
  await page.goto(`${n.url}/?p=${encodeURIComponent('Work/Welcome.md')}`)
  await settled(page)
  const shown = () => page.evaluate(() => document.body.classList.contains('side-shown'))
  await page.mouse.move(6, 400, { steps: 4 })
  await page.mouse.move(100, 400, { steps: 4 })
  expect(await shown()).toBe(true)
  // Past the left edge of the window and back: still open.
  await page.mouse.move(-20, 400, { steps: 4 })
  await page.waitForTimeout(400)
  expect(await shown()).toBe(true)
  await page.mouse.move(100, 400, { steps: 4 })
  await page.waitForTimeout(900)
  expect(await shown()).toBe(true)
  // Out of the window for good: it closes after the wait.
  await page.mouse.move(-20, 400, { steps: 4 })
  await expect.poll(shown, { timeout: 2000 }).toBe(false)
})
