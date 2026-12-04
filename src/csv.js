// A .csv file as a table that keeps its bytes: every row and cell remembers
// the text it was read from and is written back from it until it is edited.
// Quotes follow RFC 4180 ("" inside quotes is one "; line breaks may sit in
// quotes). Delimiter, line endings, a byte order mark and the presence of a
// last line break all come back as they were.

export function parse(text) {
  const bom = text.startsWith('﻿') ? '﻿' : ''
  const src = text.slice(bom.length)
  const delim = detect(src)
  const rows = []
  let i = 0
  while (i < src.length) {
    const start = i
    const cells = []
    for (;;) {
      const c0 = i
      if (src[i] === '"') {
        i++
        for (;;) {
          if (i >= src.length) break
          if (src[i] === '"') {
            if (src[i + 1] === '"') i += 2
            else { i++; break }
          } else i++
        }
      }
      while (i < src.length && src[i] !== delim && src[i] !== '\n' && src[i] !== '\r') i++ // text after a closing quote stays as it is
      cells.push(cell(src.slice(c0, i)))
      if (src[i] === delim) { i++; continue }
      break
    }
    const raw = src.slice(start, i)
    const eol = src.startsWith('\r\n', i) ? '\r\n' : src[i] === '\n' || src[i] === '\r' ? src[i] : ''
    i += eol.length
    rows.push({ raw, eol, cells, changed: false })
  }
  const eol = rows.find(r => r.eol)?.eol ?? '\n'
  // A quote never closed runs to the end of the file: what was meant is unclear.
  const broken = rows.some(r => r.cells.some(c => c.quoted && closing(c.raw) === -1))
  return { bom, delim, eol, rows, broken }
}

// The delimiter: the most frequent of , ; and tab in the first line, outside
// quotes. Quotes open only at the start of a cell, as the parser reads them.
function detect(src) {
  const n = { ',': 0, ';': 0, '\t': 0 }
  let q = false
  let start = true
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (q) {
      if (ch === '"' && src[i + 1] === '"') i++
      else if (ch === '"') q = false
      continue
    }
    if (ch === '"' && start) { q = true; start = false; continue }
    if (ch === '\n' || ch === '\r') break
    start = ch in n
    if (start) n[ch]++
  }
  const best = Object.entries(n).sort((a, b) => b[1] - a[1])[0]
  return best[1] ? best[0] : ','
}

function cell(raw) {
  if (!raw.startsWith('"')) return { raw, value: raw, quoted: false, changed: false }
  const close = closing(raw)
  const inner = raw.slice(1, close === -1 ? raw.length : close).replace(/""/g, '"')
  return { raw, value: inner + (close === -1 ? '' : raw.slice(close + 1)), quoted: true, changed: false }
}
function closing(raw) {
  for (let i = 1; i < raw.length; i++) {
    if (raw[i] !== '"') continue
    if (raw[i + 1] === '"') i++
    else return i
  }
  return -1
}

const encode = (c, delim) => {
  const v = c.value
  // Any of the three delimiters is quoted, so the first line still tells which one the file uses.
  return c.quoted || /[",;\t\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v
}

export function serialize(doc) {
  return doc.bom + doc.rows.map(r => (r.changed ? r.cells.map(c => (c.changed ? encode(c, doc.delim) : c.raw)).join(doc.delim) : r.raw) + r.eol).join('')
}

const blankCell = () => ({ raw: '', value: '', quoted: false, changed: true })

export function setCell(doc, r, c, value) {
  const row = doc.rows[r]
  while (row.cells.length <= c) row.cells.push(blankCell())
  Object.assign(row.cells[c], { value, changed: true })
  row.changed = true
}

// A new row goes last; the row that was last gets the file's line ending, and
// the new one takes over whatever the old last row ended with.
export function addRow(doc, width) {
  const last = doc.rows.at(-1)
  // The first row of an empty file ends with a line break, or it would be no row at all.
  const row = { raw: '', eol: last ? last.eol : doc.eol, cells: Array.from({ length: Math.max(width, 1) }, blankCell), changed: true }
  if (last) last.eol = doc.eol
  doc.rows.push(row)
}
export function removeRow(doc, r) {
  const [gone] = doc.rows.splice(r, 1)
  if (r === doc.rows.length && doc.rows.length) doc.rows.at(-1).eol = gone.eol
}
// A new column goes after the widest row; shorter rows are filled up to it.
export function addColumn(doc) {
  if (!doc.rows.length) return addRow(doc, 1)
  const width = Math.max(...doc.rows.map(r => r.cells.length)) + 1
  for (const row of doc.rows) {
    while (row.cells.length < width) row.cells.push(blankCell())
    row.changed = true
  }
}
export function removeColumn(doc, c) {
  for (const row of doc.rows) {
    if (c < row.cells.length) {
      row.cells.splice(c, 1)
      if (!row.cells.length) row.cells.push(blankCell())
      row.changed = true
    }
  }
}

// The table in the pane. Edits change the model at once and ask the desk to save.
export function showCsv(box, doc, { save, readOnly, notice }) {
  box.classList.add('csv')
  const width = () => Math.max(1, ...doc.rows.map(r => r.cells.length))
  const draw = () => {
    const focus = document.activeElement?.closest?.('[data-r]')
    const at = focus && box.contains(focus) ? [focus.dataset.r, focus.dataset.c] : null
    const parts = []
    if (notice) parts.push(Object.assign(document.createElement('p'), { className: 'base-note', textContent: notice }))
    const table = document.createElement('table')
    const w = width()
    if (!readOnly && doc.rows.length) {
      const tools = table.createTHead().insertRow()
      tools.className = 'csv-tools'
      for (let c = 0; c < w; c++) tools.insertCell().append(button('×', 'Remove this column', () => { removeColumn(doc, c); draw(); save() }, 'csv-del'))
      tools.insertCell()
    }
    doc.rows.forEach((row, r) => {
      const tr = (r === 0 ? table.createTHead() : table.tBodies[0] ?? table.createTBody()).insertRow()
      for (let c = 0; c < w; c++) {
        const td = document.createElement(r === 0 ? 'th' : 'td')
        Object.assign(td.dataset, { r, c })
        td.textContent = row.cells[c]?.value ?? ''
        if (!readOnly) td.contentEditable = 'plaintext-only'
        tr.append(td)
      }
      if (r > 0 && !readOnly) tr.insertCell().append(button('×', 'Remove this row', () => { removeRow(doc, r); draw(); save() }, 'csv-del'))
      else if (r === 0 && !readOnly) tr.append(document.createElement('th'))
    })
    if (!readOnly) {
      table.addEventListener('input', ev => {
        const td = ev.target.closest('[data-r]')
        if (!td) return
        setCell(doc, Number(td.dataset.r), Number(td.dataset.c), td.textContent)
        save()
      })
      table.addEventListener('keydown', ev => {
        const td = ev.target.closest?.('[data-r]')
        if (!td || ev.key !== 'Enter' || ev.shiftKey || ev.isComposing) return
        ev.preventDefault() // Enter moves down; Shift+Enter breaks the line in the cell
        box.querySelector(`[data-r="${Number(td.dataset.r) + 1}"][data-c="${td.dataset.c}"]`)?.focus()
      })
    }
    parts.push(table)
    if (!readOnly) {
      const bar = document.createElement('div')
      bar.className = 'csv-bar'
      bar.append(
        button('+ Row', 'Add a row at the end', () => { addRow(doc, width()); draw(); save() }),
        button('+ Column', 'Add a column at the end', () => { addColumn(doc); draw(); save() }),
      )
      parts.push(bar)
    }
    box.replaceChildren(...parts)
    if (at) box.querySelector(`[data-r="${at[0]}"][data-c="${at[1]}"]`)?.focus()
  }
  draw()
  return { text: () => serialize(doc) }
}
function button(label, title, onclick, className = '') {
  const b = Object.assign(document.createElement('button'), { textContent: label, title, className, contentEditable: 'false' })
  b.onclick = ev => { ev.stopPropagation(); onclick() }
  return b
}
