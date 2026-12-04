// PDFs in Naveta: drawn by pdf.js inside the page (not by the browser's PDF
// viewer), so a sideways swipe still moves the desks. The card's header is the
// path bar: the page, shape, signature and colour on the left; zoom,
// download and print on the right. A pinch zooms. Pages are drawn as they come
// near the screen; their text can be selected and copied.
//
// Shapes and signatures first float over the page: they can be moved,
// deleted (Delete) or undone (Cmd+Z). The fields of a fillable PDF are drawn by
// pdf.js as real inputs. Nothing touches the file until Save: pdf.js writes the
// field values (the fields stay fields), then pdf-lib draws the marks in (fixed,
// as in Preview), after the server keeps a copy of the original.

const INK = { black: [0.04, 0.04, 0.04], blue: [0.12, 0.3, 0.78], red: [0.78, 0.16, 0.16] }
const css = c => `rgb(${INK[c].map(v => Math.round(v * 255)).join(',')})`
const SIGN_KEY = 'naveta-signatures'
const keepView = new Map() // path -> { zoom, ratio }, to come back to the same place after a save
// Every signature drawn is kept in this browser, newest first.
const signatures = () => {
  const old = localStorage.getItem('naveta-signature')
  if (old) (localStorage.setItem(SIGN_KEY, JSON.stringify([JSON.parse(old)])), localStorage.removeItem('naveta-signature'))
  return JSON.parse(localStorage.getItem(SIGN_KEY) ?? '[]')
}
const keepSignatures = list => localStorage.setItem(SIGN_KEY, JSON.stringify(list))
// pdf.js asks a link service for links and actions; form fields only need it to exist.
const noLinks = { addLinkAttributes() {}, getAnchorUrl: () => '#', getDestinationHash: () => '#', executeNamedAction() {}, executeSetOCGState() {}, goToDestination() {}, goToPage() {}, navigateTo() {}, eventBus: null }
const sigPath = sig => sig.strokes.map(st => `M${st.map(p => p.join(' ')).join(' L')}`).join(' ')

// Returns pdf.js's loading task; destroying it frees the document.
export async function showPdf(box, src, desk) {
  const path = desk.path
  const name = path.split('/').pop()
  box.classList.add('frame', 'pdf')
  box.tabIndex = -1
  const el = (tag, cls, html) => {
    const e = document.createElement(tag)
    if (cls) e.className = cls
    if (html !== undefined) e.innerHTML = html
    return e
  }
  const icon = d => `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`
  const button = (label, tip, run) => {
    const b = el('button', '', label)
    b.title = tip
    b.addEventListener('click', run)
    return b
  }
  const SHAPES = {
    rect: icon('<rect x="2.5" y="3.5" width="11" height="9" rx="0.5"/>'),
    oval: icon('<ellipse cx="8" cy="8" rx="5.5" ry="4.5"/>'),
    line: icon('<path d="M3 13 13 3"/>'),
    arrow: icon('<path d="M3 13 13 3M7.5 3H13v5.5"/>'),
  }
  const bar = el('div', 'pdf-bar')
  const pages = el('div', 'pdf-pages')
  const at = el('span', 'pdf-at')
  const hint = el('span', 'pdf-hint')
  const tools = el('span', 'pdf-tools')
  const pct = el('span', 'pdf-zoom')
  const download = el('a', '', icon('<path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M3 13h10"/>'))
  download.href = src
  download.download = name
  download.title = 'Download'
  // One drop-down under the bar, filled by the button that opens it.
  const menu = el('span', 'pdf-menu')
  menu.hidden = true
  const openMenu = (anchor, fill) => {
    if (!menu.hidden && menu.dataset.for === anchor.title) return void (menu.hidden = true)
    menu.replaceChildren()
    fill()
    menu.dataset.for = anchor.title
    menu.style.left = `${anchor.offsetLeft - 4}px`
    menu.hidden = false
  }
  let shape = 'rect'
  const tShape = button(SHAPES.rect, 'Shape: drag on the page', () => {
    if (tool !== 'shape') pick('shape')
    openMenu(tShape, () => {
      for (const [k, svg] of Object.entries(SHAPES)) {
        menu.append(button(svg, k, () => ((shape = k), (tShape.innerHTML = svg), (menu.hidden = true))))
      }
    })
  })
  let sig = null // the signature being placed
  const tSign = button(icon('<path d="M2 11.5c2-3 3-6.5 4.5-6.5S6 11 8 11s2.5-3 4-3 1 2.5 2 2.5M2 14h12"/>'), 'Signature', () => {
    const list = signatures()
    if (!list.length) return void signPad()
    openMenu(tSign, () => {
      list.forEach((s, i) => {
        const b = button(`<svg viewBox="0 0 ${s.w} ${s.h}" width="84" height="30" preserveAspectRatio="xMidYMid meet" fill="none" stroke="currentColor" stroke-width="${Math.max(2.2, s.w / 60)}" stroke-linecap="round" stroke-linejoin="round"><path d="${sigPath(s)}"/></svg>`, 'Place this signature', () => ((sig = s), pick('sign')))
        b.className = 'pdf-sig'
        const x = el('span', 'pdf-sig-x', '&times;')
        x.title = 'Forget this signature (the PDFs keep it)'
        x.addEventListener('click', ev => {
          ev.stopPropagation()
          keepSignatures(signatures().filter((_, j) => j !== i))
          menu.hidden = true
        })
        b.append(x)
        menu.append(b)
      })
      menu.append(button('+ New', 'Draw a new signature', () => ((menu.hidden = true), signPad())))
    })
  })
  let color = 'black'
  const tColor = button('<span class="pdf-dot"></span>', 'Colour', () =>
    openMenu(tColor, () => {
      for (const c of Object.keys(INK)) {
        const b = button('<span class="pdf-dot"></span>', c, () => {
          color = c
          tColor.firstChild.style.background = css(c)
          menu.hidden = true
          if (selected) ((selected.color = c), paint(selected.page))
        })
        b.firstChild.style.background = css(c)
        b.classList.toggle('on', c === color)
        menu.append(b)
      }
    }),
  )
  tColor.firstChild.style.background = css(color)
  const tSave = button('Save', 'Write the fields, shapes and signatures into the PDF', () => saveAll())
  tSave.className = 'pdf-save'
  tSave.hidden = true
  const sep = () => el('span', 'pdf-sep')
  const edit = el('span', 'pdf-tools pdf-edit')
  edit.append(tShape, tSign, tColor, tSave)
  tools.append(button('&minus;', 'Zoom out', () => zoomTo(zoom / 1.2)), pct, button('+', 'Zoom in', () => zoomTo(zoom * 1.2)), download,
    button(icon('<path d="M4.5 6V2.5h7V6M4.5 11.5H3V6h10v5.5h-1.5M4.5 9.5h7V14h-7z"/>'), 'Print', ev => printAll(ev.currentTarget)))
  const left = el('span', 'pdf-left')
  left.append(at, sep(), edit)
  bar.append(left, tools, menu)
  box.append(bar, hint, pages)

  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.mjs'
  const task = pdfjs.getDocument({ url: src })
  const doc = await task.promise
  const first = (await doc.getPage(1)).getViewport({ scale: 1 })
  let zoom = 1 // 1 = the width of the card
  const fit = () => (pages.clientWidth - 32) / first.width
  const slots = []
  const drawn = new Map()
  const dims = new Map() // page -> [width, height] in points
  for (let i = 1; i <= doc.numPages; i++) {
    const slot = el('div', 'pdf-page')
    slot.dataset.page = i
    const marks = el('div', 'pdf-marks')
    marks.innerHTML = `<svg viewBox="0 0 ${first.width} ${first.height}" preserveAspectRatio="none"></svg>`
    slot.append(marks)
    slot.marks = marks
    pages.append(slot)
    slots.push(slot)
  }
  const size = () => {
    const k = fit() * zoom
    for (const slot of slots) {
      const r = Number(slot.dataset.ratio || first.height / first.width)
      slot.style.width = `${first.width * k}px`
      slot.style.height = `${first.width * k * r}px`
      slot.style.setProperty('--scale-factor', k)
    }
    pct.textContent = `${Math.round(zoom * 100)}%`
  }
  const draw = async slot => {
    const n = Number(slot.dataset.page)
    const k = fit() * zoom
    if (drawn.get(n) === k) return
    drawn.set(n, k)
    const page = await doc.getPage(n)
    const one = page.getViewport({ scale: 1 })
    dims.set(n, [one.width, one.height])
    slot.marks.firstChild.setAttribute('viewBox', `0 0 ${one.width} ${one.height}`)
    const vp = page.getViewport({ scale: k })
    slot.dataset.ratio = vp.height / vp.width
    slot.style.width = `${vp.width}px`
    slot.style.height = `${vp.height}px`
    const canvas = document.createElement('canvas')
    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.floor(vp.width * dpr)
    canvas.height = Math.floor(vp.height * dpr)
    // Fields are drawn as inputs on their own layer, not painted into the canvas.
    await page.render({ canvas, viewport: vp, transform: dpr === 1 ? null : [dpr, 0, 0, dpr, 0, 0], annotationMode: pdfjs.AnnotationMode.ENABLE_FORMS }).promise
    const widgets = (await page.getAnnotations({ intent: 'display' })).filter(a => a.subtype === 'Widget')
    if (drawn.get(n) !== k) return // zoomed again meanwhile
    const text = el('div', 'textLayer')
    const fields = el('div', 'annotationLayer')
    const focused = slot.contains(document.activeElement) ? document.activeElement.dataset.elementId : null
    slot.replaceChildren(canvas, text, fields, slot.marks)
    slot.style.setProperty('--scale-factor', k)
    paint(n)
    if (widgets.length) {
      // Values live in the document's storage, so a redraw at another zoom keeps them.
      await new pdfjs.AnnotationLayer({ div: fields, page, viewport: vp.clone({ dontFlip: true }), linkService: noLinks, annotationStorage: doc.annotationStorage })
        .render({ annotations: widgets, renderForms: true, enableAnnotationEditing: false })
      if (focused) fields.querySelector(`[data-element-id="${focused}"]`)?.focus({ preventScroll: true })
    }
    await new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: text, viewport: vp }).render()
  }
  const near = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && draw(e.target)), { root: pages, rootMargin: '800px 0px' })
  slots.forEach(s => near.observe(s))
  const where = () => {
    const top = pages.scrollTop + pages.clientHeight / 3
    let n = 1
    for (const slot of slots) if (slot.offsetTop <= top) n = Number(slot.dataset.page)
    at.textContent = `${n} / ${doc.numPages}`
  }
  pages.addEventListener('scroll', where, { passive: true })
  let redraw = null
  const zoomTo = z => {
    const keep = pages.scrollTop / Math.max(1, pages.scrollHeight)
    zoom = Math.min(5, Math.max(0.3, z))
    size()
    pages.scrollTop = keep * pages.scrollHeight
    clearTimeout(redraw)
    redraw = setTimeout(() => {
      near.disconnect()
      slots.forEach(s => near.observe(s))
    }, 150)
  }
  // A pinch on the trackpad arrives as a wheel event with Ctrl held.
  pages.addEventListener('wheel', ev => ev.ctrlKey && zoomTo(zoom * Math.exp(-ev.deltaY / 100)), { passive: true })
  new ResizeObserver(() => zoomTo(zoom)).observe(pages)
  // The path sign sits centred over the bar: keep it clear of the tools on the right.
  const clear = new ResizeObserver(() => left.offsetWidth && document.body.style.setProperty('--pdf-tools-w', `${Math.max(left.offsetWidth, tools.offsetWidth) + 40}px`))
  clear.observe(left)
  clear.observe(tools)
  size()
  const back = keepView.get(path)
  keepView.delete(path)
  if (back) {
    zoomTo(back.zoom)
    pages.scrollTop = back.ratio * pages.scrollHeight
  }
  where()

  // --- marks: shapes and signatures ------------------------------------------
  const items = []
  const filled = new Set() // ids of the fields the user changed
  let tool = null
  let selected = null
  const HINTS = { shape: 'Drag on the page · Esc to stop', sign: 'Click where the signature goes · Esc to stop' }
  const pick = t => {
    tool = t
    for (const [k, b] of [['shape', tShape], ['sign', tSign]]) b.classList.toggle('on', tool === k)
    menu.hidden = true
    hint.textContent = tool ? HINTS[tool] : ''
    box.classList.toggle('placing', Boolean(tool))
    box.dataset.tool = tool ?? ''
  }
  // Marks and typed fields not yet saved are unsaved work: a change on disk
  // asks before it reloads the PDF (see the desk's isDirty).
  desk.pdfUnsaved = () => (desk.path === path ? items.length + filled.size : 0)
  const changed = () => {
    const n = items.length + filled.size
    tSave.hidden = n === 0
    tSave.textContent = n ? `Save (${n})` : 'Save'
  }
  // Only what the user does counts: pdf.js also writes to the storage while it draws.
  const onField = ev => {
    const id = ev.target.closest?.('.annotationLayer [data-element-id]')?.dataset.elementId
    if (id) (filled.add(id), changed())
  }
  pages.addEventListener('input', onField)
  pages.addEventListener('change', onField)
  const select = it => {
    selected = it
    for (const s of slots) s.marks.querySelectorAll('.sel').forEach(e => e.classList.remove('sel'))
    if (it) pageOf(it).marks.querySelectorAll(`[data-id="${it.id}"]`).forEach(e => e.classList.add('sel'))
  }
  const pageOf = it => slots[it.page - 1]
  // Where a pointer is on a page, in points from its top left.
  const point = (slot, ev) => {
    const r = slot.getBoundingClientRect()
    const [w, h] = dims.get(Number(slot.dataset.page)) ?? [first.width, first.height]
    return [((ev.clientX - r.left) / r.width) * w, ((ev.clientY - r.top) / r.height) * h]
  }
  let nextId = 1
  const add = it => {
    it.id = nextId++
    items.push(it)
    paint(it.page)
    changed()
    return it
  }
  const remove = it => {
    const i = items.indexOf(it)
    if (i < 0) return
    items.splice(i, 1)
    if (selected === it) selected = null
    paint(it.page)
    changed()
  }

  // Draw one page's marks in an SVG measured in points.
  function paint(n) {
    const slot = slots[n - 1]
    if (!slot) return
    const svg = slot.marks.firstChild
    svg.replaceChildren()
    for (const it of items.filter(i => i.page === n)) {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g')
      g.dataset.id = it.id
      g.setAttribute('stroke', css(it.color))
      g.setAttribute('fill', 'none')
      g.setAttribute('stroke-linecap', 'round')
      g.setAttribute('stroke-linejoin', 'round')
      g.innerHTML = shapeSvg(it)
      svg.append(g)
    }
    if (selected?.page === n) select(selected)
  }
  function shapeSvg(it) {
    if (it.type === 'sign') {
      const s = it.w / it.sig.w
      const d = sigPath(it.sig)
      return `<path transform="translate(${it.x} ${it.y}) scale(${s})" d="${d}" stroke-width="${2.2}"/><rect class="hit" x="${it.x}" y="${it.y}" width="${it.w}" height="${it.h}" fill="transparent" stroke="none"/>`
    }
    const [x1, y1, x2, y2] = [it.x1, it.y1, it.x2, it.y2]
    const sw = 'stroke-width="1.5"'
    if (it.type === 'rect') return `<rect x="${Math.min(x1, x2)}" y="${Math.min(y1, y2)}" width="${Math.abs(x2 - x1)}" height="${Math.abs(y2 - y1)}" ${sw}/>`
    if (it.type === 'oval') return `<ellipse cx="${(x1 + x2) / 2}" cy="${(y1 + y2) / 2}" rx="${Math.abs(x2 - x1) / 2}" ry="${Math.abs(y2 - y1) / 2}" ${sw}/>`
    const head = it.type === 'arrow' ? arrowHead(it).map(([a, b]) => `<line x1="${x2}" y1="${y2}" x2="${a}" y2="${b}" ${sw}/>`).join('') : ''
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${sw}/>${head}<line class="hit" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="transparent" stroke-width="8"/>`
  }
  function arrowHead({ x1, y1, x2, y2 }) {
    const a = Math.atan2(y2 - y1, x2 - x1)
    return [a + 2.7, a - 2.7].map(b => [x2 + 10 * Math.cos(b), y2 + 10 * Math.sin(b)])
  }

  // Pointer on the page: place a signature, draw a shape, or select and move
  // what is already there.
  pages.addEventListener('pointerdown', ev => {
    const slot = ev.target.closest('.pdf-page')
    menu.hidden = true
    if (!slot || ev.button !== 0) return
    const n = Number(slot.dataset.page)
    const [x, y] = point(slot, ev)
    if (tool === 'sign') {
      ev.preventDefault()
      const w = 150
      const h = (w * sig.h) / sig.w
      select(add({ type: 'sign', page: n, x: x - w / 2, y: y - h / 2, w, h, sig, color }))
      pick(null)
      return
    }
    if (tool === 'shape') {
      ev.preventDefault()
      const it = add({ type: shape, page: n, x1: x, y1: y, x2: x, y2: y, color })
      drag(slot, ev, (dx, dy) => ((it.x2 = x + dx), (it.y2 = y + dy), paint(n)), () => {
        if (Math.hypot(it.x2 - it.x1, it.y2 - it.y1) < 3) remove(it)
        else (select(it), pick(null))
      })
      return
    }
    // No tool: select and move a mark.
    const hit = ev.target.closest('[data-id]')
    const it = hit && items.find(i => i.id === Number(hit.dataset.id))
    select(it ?? null)
    if (!it) return
    ev.preventDefault()
    box.focus({ preventScroll: true })
    const start = it.type === 'sign' ? [it.x, it.y] : [it.x1, it.y1, it.x2, it.y2]
    drag(slot, ev, (dx, dy) => {
      if (start.length === 2) ((it.x = start[0] + dx), (it.y = start[1] + dy))
      else ((it.x1 = start[0] + dx), (it.y1 = start[1] + dy), (it.x2 = start[2] + dx), (it.y2 = start[3] + dy))
      paint(n)
    })
  })
  function drag(slot, down, move, end) {
    const [x0, y0] = point(slot, down)
    const onMove = ev => {
      const [x, y] = point(slot, ev)
      move(x - x0, y - y0)
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      end?.()
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  // Keys while this PDF is on screen: Esc stops a tool, Delete removes the
  // selected mark, Cmd+Z takes back the last one. Typing in a field is left alone.
  const onKey = ev => {
    if (!box.isConnected) return void document.removeEventListener('keydown', onKey, true)
    if (!box.closest('.desk')?.classList.contains('current')) return
    if (ev.target.closest?.('input, textarea, select, [contenteditable="true"], [contenteditable="plaintext-only"]')) return
    if (ev.key === 'Escape' && (tool || selected || !menu.hidden)) return void (pick(null), select(null))
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && selected) return void (ev.preventDefault(), remove(selected))
    if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'z' && !ev.shiftKey && items.length) {
      ev.preventDefault()
      ev.stopPropagation()
      remove(items.at(-1))
    }
  }
  document.addEventListener('keydown', onKey, true)

  // A new signature, drawn with the trackpad or mouse and kept in this browser.
  function signPad() {
    const pad = el('div', 'pdf-pad')
    pad.innerHTML = '<div class="pdf-pad-box"><div class="pdf-pad-title">Draw your signature</div><canvas width="480" height="180"></canvas><div class="pdf-pad-row"><button data-clear>Clear</button><span></span><button data-cancel>Cancel</button><button data-use class="pdf-save">Use</button></div></div>'
    box.append(pad)
    const c = pad.querySelector('canvas')
    const g = c.getContext('2d')
    g.lineWidth = 2.2
    g.lineCap = g.lineJoin = 'round'
    g.strokeStyle = '#0A0A0A'
    const strokes = []
    c.addEventListener('pointerdown', ev => {
      ev.preventDefault() // a drag here must not start a text selection, which would scroll the desks
      c.setPointerCapture(ev.pointerId)
      const r = c.getBoundingClientRect()
      const at = e => [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height].map(v => Math.round(v * 10) / 10)
      const st = [at(ev)]
      strokes.push(st)
      const mv = e => {
        const p = at(e)
        g.beginPath()
        g.moveTo(...st.at(-1))
        g.lineTo(...p)
        g.stroke()
        st.push(p)
      }
      c.addEventListener('pointermove', mv)
      c.addEventListener('pointerup', () => c.removeEventListener('pointermove', mv), { once: true })
    })
    pad.querySelector('[data-clear]').onclick = () => (strokes.splice(0), g.clearRect(0, 0, c.width, c.height))
    pad.querySelector('[data-cancel]').onclick = () => (pad.remove(), pick(null))
    pad.querySelector('[data-use]').onclick = () => {
      const pts = strokes.flat()
      if (!pts.length) return
      const pad4 = 4
      const xs = pts.map(p => p[0])
      const ys = pts.map(p => p[1])
      const [x0, y0] = [Math.min(...xs) - pad4, Math.min(...ys) - pad4]
      sig = { w: Math.max(...xs) + pad4 - x0, h: Math.max(...ys) + pad4 - y0, strokes: strokes.map(s => s.map(([x, y]) => [x - x0, y - y0])) }
      keepSignatures([sig, ...signatures()])
      pad.remove()
      pick('sign')
    }
  }

  // Save: pdf.js writes the fields, pdf-lib draws every mark in, fixed; then
  // show the saved file.
  async function saveAll() {
    if (!items.length && !filled.size) return
    tSave.disabled = true
    tSave.textContent = 'Saving…'
    pages.inert = true // what is typed now would not be in the saved file
    desk.saving = true // our own write is not a change on disk
    try {
      let bytes = filled.size ? await doc.saveDocument() : await (await fetch(src)).arrayBuffer()
      if (items.length) bytes = await drawMarks(bytes)
      const r = await fetch(`/api/pdf?path=${encodeURIComponent(path)}&mtimeMs=${desk.mtimeMs}`, { method: 'PUT', headers: { 'content-type': 'application/pdf' }, body: bytes })
      const j = await r.json().finally(() => (desk.saving = false))
      if (r.status === 409) throw new Error('This PDF changed on disk since you opened it. Nothing was saved.')
      if (!r.ok) throw new Error(j.error ?? 'could not save')
      items.splice(0)
      filled.clear()
      desk.mtimeMs = j.mtimeMs
      keepView.set(path, { zoom, ratio: pages.scrollTop / Math.max(1, pages.scrollHeight) })
      desk.view(path)
    } catch (err) {
      desk.saving = false
      desk.banner(`Could not save the PDF: ${err.message}`)
      tSave.disabled = false
      pages.inert = false
      changed()
    }
  }
  async function drawMarks(bytes) {
    const { PDFDocument, rgb } = await import('@cantoo/pdf-lib')
    const pdf = await PDFDocument.load(bytes)
    for (const it of items) {
      const page = pdf.getPage(it.page - 1)
      const crop = page.getCropBox()
      const X = x => crop.x + x
      const Y = y => crop.y + crop.height - y
      const ink = rgb(...INK[it.color])
      if (it.type === 'sign') {
        page.drawSvgPath(sigPath(it.sig), { x: X(it.x), y: Y(it.y), scale: it.w / it.sig.w, borderColor: ink, borderWidth: 2.2, borderLineCap: 1 })
      } else if (it.type === 'rect') {
        page.drawRectangle({ x: X(Math.min(it.x1, it.x2)), y: Y(Math.max(it.y1, it.y2)), width: Math.abs(it.x2 - it.x1), height: Math.abs(it.y2 - it.y1), borderColor: ink, borderWidth: 1.5 })
      } else if (it.type === 'oval') {
        page.drawEllipse({ x: X((it.x1 + it.x2) / 2), y: Y((it.y1 + it.y2) / 2), xScale: Math.abs(it.x2 - it.x1) / 2, yScale: Math.abs(it.y2 - it.y1) / 2, borderColor: ink, borderWidth: 1.5 })
      } else {
        const lines = [[it.x1, it.y1, it.x2, it.y2]]
        if (it.type === 'arrow') for (const [a, b] of arrowHead(it)) lines.push([it.x2, it.y2, a, b])
        for (const [a, b, c, e] of lines) page.drawLine({ start: { x: X(a), y: Y(b) }, end: { x: X(c), y: Y(e) }, thickness: 1.5, color: ink, lineCap: 1 })
      }
    }
    return pdf.save()
  }
  // Print: every page drawn sharp as an image, one per sheet at the page's own
  // size; the rest of Naveta is hidden while the print dialog is open.
  async function printAll(btn) {
    if (btn.disabled) return
    btn.disabled = true
    const out = el('div', 'pdf-printout')
    const size = el('style')
    const urls = []
    try {
      for (let n = 1; n <= doc.numPages; n++) {
        const page = await doc.getPage(n)
        const vp = page.getViewport({ scale: 150 / 72 })
        const c = document.createElement('canvas')
        c.width = Math.ceil(vp.width)
        c.height = Math.ceil(vp.height)
        const g = c.getContext('2d')
        g.fillStyle = '#fff'
        g.fillRect(0, 0, c.width, c.height)
        await page.render({ canvas: c, viewport: vp, annotationMode: pdfjs.AnnotationMode.ENABLE_STORAGE }).promise
        const url = URL.createObjectURL(await new Promise(ok => c.toBlob(ok, 'image/png')))
        urls.push(url)
        const img = new Image()
        img.src = url
        await img.decode()
        out.append(img)
      }
      size.textContent = `@page { size: ${first.width}pt ${first.height}pt; margin: 0; }`
      document.head.append(size)
      document.body.append(out)
      window.print()
    } catch (err) {
      desk.banner(`Could not print the PDF: ${err.message}`)
    } finally {
      out.remove()
      size.remove()
      urls.forEach(u => URL.revokeObjectURL(u))
      btn.disabled = false
    }
  }
  return task
}
