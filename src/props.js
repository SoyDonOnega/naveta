// A note's properties (its frontmatter) as fields. The file keeps its text:
// an edit rewrites only the lines of the property it touches, and every other
// byte, fences and line endings included, stays as it was. Only a plain
// subset of YAML becomes fields; anything else is edited as text.

// The block as lines, each with its own line ending.
const split = text => text.match(/[^\n]*\n|[^\n]+$/g) ?? []
const bare = line => line.replace(/\r?\n$/, '')
const eol = line => line.match(/\r?\n$/)?.[0] ?? '\n'

const DATE = /^\d{4}-\d{2}-\d{2}$/
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/
const realDate = s => !Number.isNaN(Date.parse(`${s.slice(0, 10)}T00:00:00Z`)) && new Date(`${s.slice(0, 10)}T00:00:00Z`).toISOString().startsWith(s.slice(0, 10))
const NUMBER = /^-?\d+(\.\d+)?$/
const RESERVED = /^(true|false|null|yes|no|on|off|y|n|~)$/i

// One scalar: plain, 'single' or "double" quoted. Returns null when the form
// cannot be sure what YAML would read.
function scalar(raw) {
  if (raw.startsWith("'")) {
    if (!/^'(?:[^']|'')*'$/.test(raw)) return null
    return { text: raw.slice(1, -1).replace(/''/g, "'"), quote: "'" }
  }
  if (raw.startsWith('"')) {
    if (!/^"(?:[^"\\]|\\["\\n])*"$/.test(raw)) return null
    return { text: raw.slice(1, -1).replace(/\\(["\\n])/g, (_, c) => (c === 'n' ? '\n' : c)), quote: '"' }
  }
  if (/^[[\]{}&*!|>%@`]/.test(raw) || / #/.test(raw) || /:(\s|$)/.test(raw)) return null
  return { text: raw, quote: '' }
}
function kindOf({ text, quote }) {
  if (quote) return 'text'
  if (/^(true|false)$/.test(text)) return 'bool'
  if (NUMBER.test(text)) return 'number'
  if (DATE.test(text) && realDate(text)) return 'date'
  if (DATETIME.test(text) && realDate(text)) return 'datetime'
  return 'text'
}
// Items of a flow list `[a, "b, c"]`, or null.
function flowItems(raw) {
  const inner = raw.slice(1, -1).trim()
  if (inner === '') return []
  const parts = inner.match(/\s*('(?:[^']|'')*'|"(?:[^"\\]|\\.)*"|[^,'"]*)\s*(,|$)/g)?.filter(p => p !== '')
  if (!parts || parts.join('') !== inner) return null
  const items = parts.map(p => scalar(p.replace(/,$/, '').trim()))
  return items.some(i => i === null || i.text === '') ? null : items
}

// `front` is the whole block: opening fence, lines, closing fence and any
// blank lines after it. `ended` says the closing fence ends its line (or the
// file). Returns { ok, props, lines, close }.
export function parse(front, ended = true) {
  const lines = split(front)
  const close = lines.findIndex((l, i) => i > 0 && bare(l) === '---')
  if (bare(lines[0] ?? '') !== '---' || close < 0 || !ended) return { ok: false, props: [], lines, close }
  const props = []
  const seen = new Set()
  for (let i = 1; i < close; i++) {
    const line = bare(lines[i])
    if (line.trim() === '') continue
    const m = line.match(/^([^\s:#'"\-[{][^:#]*?):(?: (.*))?$/)
    if (!m || seen.has(m[1])) return { ok: false, props: [], lines, close }
    seen.add(m[1])
    const key = m[1]
    const raw = (m[2] ?? '').trim()
    const prop = { key, from: i, to: i, eol: eol(lines[i]) }
    if (raw === '') {
      // A block list: `- item` lines right below, indented or not.
      let j = i + 1
      const indent = bare(lines[j] ?? '').match(/^(\s*)- /)?.[1]
      const items = []
      if (indent !== undefined && j < close) {
        for (; j < close; j++) {
          const it = bare(lines[j]).match(/^(\s*)- (.*)$/)
          if (!it || it[1] !== indent) break
          const s = /^-( |$)/.test(it[2].trim()) ? null : scalar(it[2].trim())
          if (!s) return { ok: false, props: [], lines, close }
          items.push(s)
        }
        // Anything indented after the list belongs to it and is not understood.
        if (j < close && /^\s/.test(lines[j]) && bare(lines[j]).trim() !== '') return { ok: false, props: [], lines, close }
        Object.assign(prop, { kind: 'list', style: 'block', indent, to: j - 1, items })
        i = j - 1
      } else {
        if (i + 1 < close && /^\s+\S/.test(bare(lines[i + 1]))) return { ok: false, props: [], lines, close }
        Object.assign(prop, { kind: 'text', value: '', quote: '' })
      }
    } else if (raw.startsWith('[')) {
      const items = raw.endsWith(']') ? flowItems(raw) : null
      if (!items) return { ok: false, props: [], lines, close }
      Object.assign(prop, { kind: 'list', style: 'flow', items })
    } else {
      const s = scalar(raw)
      if (!s) return { ok: false, props: [], lines, close }
      Object.assign(prop, { kind: kindOf(s), value: s.text, quote: s.quote })
    }
    props.push(prop)
  }
  return { ok: true, props, lines, close }
}

// How a text value is written back: its old quotes if it had them, double
// quotes when YAML would read the plain text as something else.
function encode(text, quote, flow = false) {
  if (quote === "'") return `'${text.replace(/'/g, "''")}'`
  const plain =
    !quote &&
    text !== '' &&
    !/\n/.test(text) &&
    !/^[\s[\]{}&*!|>'"%@`#,?-]/.test(text) &&
    !/\s$/.test(text) &&
    !/:(\s|$)/.test(text) &&
    !/ #/.test(text) &&
    !(flow && /,/.test(text))
  if (plain) return text
  return `"${text.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n')}"`
}
// A text field whose new text YAML would read as a number, date or boolean is quoted.
const textValue = (text, quote) => encode(text, quote || (RESERVED.test(text) || NUMBER.test(text) || DATE.test(text) || DATETIME.test(text) ? '"' : ''))

// A list value is its items: `{ text, quote }` as read keep their own quoting,
// a plain string (a new item) is quoted when YAML would read it as non-text.
function lineFor(prop, value) {
  if (prop.kind === 'list') {
    const flow = prop.style === 'flow'
    const items = value.map(t => (typeof t === 'string' ? encode(t, RESERVED.test(t) || NUMBER.test(t) ? '"' : '', flow) : encode(t.text, t.quote, flow)))
    if (prop.style === 'flow') return `${prop.key}: [${items.join(', ')}]${prop.eol}`
    return `${prop.key}:${prop.eol}${items.map(t => `${prop.indent}- ${t}${prop.eol}`).join('')}`
  }
  if (prop.kind === 'bool') return `${prop.key}: ${value ? 'true' : 'false'}${prop.eol}`
  if (value === '') return `${prop.key}:${prop.eol}`
  if (prop.kind === 'number') return `${prop.key}: ${NUMBER.test(value) ? value : textValue(value, '')}${prop.eol}`
  if (prop.kind === 'date' || prop.kind === 'datetime') return `${prop.key}: ${value}${prop.eol}`
  return `${prop.key}: ${textValue(value, prop.quote)}${prop.eol}`
}
const replace = (front, from, to, text) => {
  const lines = split(front)
  lines.splice(from, to - from + 1, ...(text === '' ? [] : [text]))
  return lines.join('')
}
export const setValue = (front, prop, value) => replace(front, prop.from, prop.to, lineFor(prop, value))
export const remove = (front, prop) => replace(front, prop.from, prop.to, '')
export function add(front, key) {
  const { lines, close } = parse(front)
  lines.splice(close, 0, `${key}:${eol(lines[0])}`)
  return lines.join('')
}
export const validKey = (front, key) => /^[^\s:#'"\-[{][^:#]*$/.test(key) && !/\s$/.test(key) && !parse(front).props.some(p => p.key === key)

// The form. `get()` and `set(front)` read and write the note's block; the
// form re-reads it on every change, so line numbers never go stale.
export function propsForm(box, { get, set, ended }) {
  const el = (tag, cls, text) => {
    const e = document.createElement(tag)
    if (cls) e.className = cls
    if (text !== undefined) e.textContent = text
    return e
  }
  const find = key => parse(get(), ended).props.find(p => p.key === key)
  // A field keeps the kind and quoting it was drawn with: while typing, a value
  // passes through states (`1.`, `John `, empty) that would read as another kind.
  const change = (p, value) => set(setValue(get(), { ...find(p.key), kind: p.kind, quote: p.quote, style: p.style, indent: p.indent }, value))
  let disabled = false

  function field(p) {
    if (p.kind === 'bool') {
      const c = el('input')
      c.type = 'checkbox'
      c.checked = p.value === 'true'
      c.onchange = () => change(p, c.checked)
      return c
    }
    if (p.kind === 'list') {
      const wrap = el('span', 'props-list')
      const draw = items => {
        wrap.replaceChildren()
        items.map(s => (typeof s === 'string' ? s : s.text)).forEach((t, i) => {
          const chip = el('span', 'props-chip', t)
          const x = el('button', 'props-x', '×')
          x.title = `Remove ${t}`
          x.onclick = () => {
            const next = find(p.key).items.filter((_, j) => j !== i)
            change(p, next)
            draw(next)
          }
          chip.append(x)
          wrap.append(chip)
        })
        const input = el('input', 'props-new')
        input.placeholder = 'Add'
        input.onkeydown = ev => {
          if (ev.key !== 'Enter' && ev.key !== ',') return
          ev.preventDefault()
          const t = input.value.trim()
          if (!t) return
          const next = [...find(p.key).items, t]
          change(p, next)
          draw(next)
          wrap.querySelector('.props-new').focus()
        }
        wrap.append(input)
      }
      draw(p.items)
      return wrap
    }
    const input = el('input')
    input.type = p.kind === 'date' ? 'date' : p.kind === 'datetime' ? 'datetime-local' : 'text'
    if (p.kind === 'number') input.inputMode = 'decimal'
    input.value = p.value
    input.oninput = () => change(p, input.value)
    input.onkeydown = ev => {
      if (ev.key === 'Enter') ev.preventDefault()
    }
    return input
  }

  function draw() {
    box.replaceChildren()
    const { ok, props } = parse(get(), ended)
    if (!ok) {
      // Not plain properties: the block's own text, edited as text.
      const lines = split(get())
      const close = lines.findIndex((l, i) => i > 0 && bare(l) === '---')
      const head = lines[0]
      const tail = close > 0 ? lines.slice(close).join('') : ''
      const inner = close > 0 ? lines.slice(1, close).join('') : lines.slice(1).join('')
      const area = el('textarea', 'props-raw')
      area.value = inner
      area.rows = Math.min(12, split(inner).length + 1)
      area.spellcheck = false
      area.oninput = () => set(head + area.value.replace(/([^\n])$/, `$1${eol(head)}`) + tail)
      box.append(area)
      return
    }
    for (const p of props) {
      const row = el('div', 'props-row')
      row.dataset.key = p.key
      const x = el('button', 'props-x props-del', '×')
      x.title = `Remove ${p.key}`
      x.onclick = () => (set(remove(get(), find(p.key))), draw())
      row.append(el('span', 'props-key', p.key), field(p), x)
      box.append(row)
    }
    const plus = el('button', 'props-add', '+ Property')
    plus.onclick = () => {
      const name = el('input', 'props-name')
      name.placeholder = 'Name'
      name.onkeydown = ev => {
        if (ev.key === 'Escape') return void draw()
        if (ev.key !== 'Enter') return
        ev.preventDefault()
        const key = name.value.trim()
        if (!validKey(get(), key)) return void name.classList.add('bad')
        set(add(get(), key))
        draw()
        box.querySelector(`.props-row[data-key="${CSS.escape(key)}"] input`)?.focus()
      }
      plus.replaceWith(name)
      name.focus()
    }
    box.append(plus)
    setDisabled(disabled)
  }
  function setDisabled(on) {
    disabled = on
    box.classList.toggle('off', on)
    box.querySelectorAll('input, button, textarea').forEach(e => (e.disabled = on))
  }
  draw()
  return { setDisabled }
}
