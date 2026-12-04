// Obsidian .base files, read only: which notes a view keeps, its columns and
// its order. Only the part of the Bases language listed in
// .claude/skills/verify-naveta/features/bases.md is understood; anything else
// is reported, never guessed.
import { parse as parseYaml } from 'yaml'

class Unknown extends Error {}

// Expressions: a small Pratt parser over Bases' JavaScript-like syntax.
function tokens(src) {
  const out = []
  const re = /\s*(?:("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|(\d+(?:\.\d+)?)|([A-Za-z_][\w]*)|(==|!=|<=|>=|&&|\|\||[!<>+\-*/%().,\[\]]))/y
  let m
  re.lastIndex = 0
  while (re.lastIndex < src.length) {
    const at = re.lastIndex
    if (!(m = re.exec(src))) {
      if (/^\s*$/.test(src.slice(at))) break
      throw new Unknown(src)
    }
    if (m[1]) out.push({ t: 'str', v: m[1].slice(1, -1).replace(/\\(.)/g, '$1') })
    else if (m[2]) out.push({ t: 'num', v: Number(m[2]) })
    else if (m[3]) out.push({ t: 'name', v: m[3] })
    else out.push({ t: 'op', v: m[4] })
  }
  return out
}

const BIN = { '||': 1, '&&': 2, '==': 3, '!=': 3, '<': 4, '<=': 4, '>': 4, '>=': 4, '+': 5, '-': 5, '*': 6, '/': 6, '%': 6 }

export function compile(src) {
  const ts = tokens(String(src))
  let i = 0
  const peek = () => ts[i]
  const take = v => {
    const t = ts[i]
    if (!t || (v && t.v !== v)) throw new Unknown(src)
    i++
    return t
  }
  function primary() {
    const t = take()
    let node
    if (t.t === 'str' || t.t === 'num') node = { k: 'lit', v: t.v }
    else if (t.t === 'op' && t.v === '(') { node = expr(0); take(')') }
    else if (t.t === 'op' && t.v === '!') return { k: 'not', a: postfix(primary()) }
    else if (t.t === 'op' && t.v === '-') return { k: 'neg', a: postfix(primary()) }
    else if (t.t === 'op' && t.v === '[') {
      const items = []
      while (peek()?.v !== ']') { items.push(expr(0)); if (peek()?.v === ',') take(',') }
      take(']')
      node = { k: 'list', items }
    } else if (t.t === 'name') {
      if (t.v === 'true' || t.v === 'false') node = { k: 'lit', v: t.v === 'true' }
      else if (t.v === 'null') node = { k: 'lit', v: null }
      else node = { k: 'name', path: [t.v] }
    } else throw new Unknown(src)
    return postfix(node)
  }
  function args() {
    take('(')
    const out = []
    while (peek()?.v !== ')') { out.push(expr(0)); if (peek()?.v === ',') take(',') }
    take(')')
    return out
  }
  function postfix(node) {
    for (;;) {
      if (peek()?.v === '.') {
        take('.')
        const name = take().v
        if (peek()?.v === '(') node = { k: 'call', on: node, name, args: args() }
        else if (node.k === 'name') node = { k: 'name', path: [...node.path, name] }
        else node = { k: 'field', on: node, name }
      } else if (peek()?.v === '(' && node.k === 'name' && node.path.length === 1) {
        node = { k: 'fn', name: node.path[0], args: args() }
      } else return node
    }
  }
  function expr(min) {
    let left = primary()
    for (;;) {
      const t = peek()
      const p = t?.t === 'op' && BIN[t.v]
      if (!p || p <= min) return left
      i++
      left = { k: 'bin', op: t.v, a: left, b: expr(p) }
    }
  }
  const tree = expr(0)
  if (i !== ts.length) throw new Unknown(src)
  return tree
}

const blank = v => v === null || v === undefined || v === '' || (Array.isArray(v) && v.length === 0)
const text = v => (blank(v) ? '' : Array.isArray(v) ? v.map(text).join(', ') : String(v))
const lower = v => text(v).toLowerCase()
const tagOf = t => String(t).replace(/^#/, '').toLowerCase()
// Text compares as written (Obsidian's expressions are JavaScript); tags are
// already lower case.
const has = (list, x) => {
  if (Array.isArray(list)) return list.some(v => text(v) === text(x))
  if (list !== null && typeof list === 'object') throw new Unknown('contains')
  return text(list).includes(text(x))
}
// A date with a time zone cannot be compared as text; one with a T can.
const DATE = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)?(Z|[+-]\d{2}:?\d{2})?$/
const when = v => {
  const m = typeof v === 'string' && v.match(DATE)
  if (!m) return v
  if (m[1]) throw new Unknown(v)
  return v.replace('T', ' ')
}

function compare(op, a, b) {
  // A list against one value: what Obsidian answers is not known here.
  if (!blank(a) && !blank(b) && Array.isArray(a) !== Array.isArray(b)) throw new Unknown(op)
  if (op === '==' || op === '!=') {
    const eq = blank(a) && blank(b) ? true : typeof a === 'number' || typeof b === 'number' ? a === b : text(when(a)) === text(when(b))
    return op === '==' ? eq : !eq
  }
  if (blank(a) || blank(b)) return false
  const n = typeof a === 'number' && typeof b === 'number'
  if (!n && (typeof a === 'number' || typeof b === 'number')) throw new Unknown(op)
  const [x, y] = n ? [a, b] : [text(when(a)), text(when(b))]
  return op === '<' ? x < y : op === '<=' ? x <= y : op === '>' ? x > y : x >= y
}

function arith(op, a, b) {
  if (blank(a) || blank(b)) return null
  // Dates and durations ("1 week") are not worked out here: unknown, not a guess.
  if (typeof a !== 'number' || typeof b !== 'number') throw new Unknown(op)
  return op === '+' ? a + b : op === '-' ? a - b : op === '*' ? a * b : op === '/' ? (b === 0 ? null : a / b) : a % b
}

// A value from a row: note.x (or bare x), file.x, formula.x.
function lookup(row, path, ctx) {
  const [head, ...rest] = path
  let v
  if (head === 'file') {
    if (rest.length !== 1 || !Object.hasOwn(row.file, rest[0])) throw new Unknown(path.join('.'))
    v = row.file[rest[0]]
  } else if (head === 'formula') {
    if (rest.length !== 1) throw new Unknown(path.join('.'))
    v = ctx.formula(rest[0], row)
  } else if (head === 'note') {
    if (rest.length !== 1) throw new Unknown(path.join('.'))
    v = Object.hasOwn(row.note, rest[0]) ? row.note[rest[0]] : null
  } else {
    if (rest.length) throw new Unknown(path.join('.'))
    v = Object.hasOwn(row.note, head) ? row.note[head] : null
  }
  return v
}

function run(node, row, ctx) {
  switch (node.k) {
    case 'lit': return node.v
    case 'list': return node.items.map(n => run(n, row, ctx))
    case 'name': return lookup(row, node.path, ctx)
    case 'not': return !truthy(run(node.a, row, ctx))
    case 'fn': {
      if (node.name === 'if') return truthy(run(node.args[0], row, ctx)) ? run(node.args[1], row, ctx) : node.args[2] ? run(node.args[2], row, ctx) : null
      const as = node.args.map(n => run(n, row, ctx))
      // Dates compare as ISO text: 2026-12-04 < 2026-12-31.
      if (node.name === 'date' && as.length === 1 && typeof as[0] === 'string' && DATE.test(as[0])) return when(as[0])
      if (node.name === 'today' && !as.length) return local(new Date()).slice(0, 10)
      if (node.name === 'now' && !as.length) return local(new Date())
      throw new Unknown(node.name)
    }
    case 'neg': { const v = run(node.a, row, ctx); return typeof v === 'number' ? -v : null }
    case 'bin': {
      if (node.op === '&&') return truthy(run(node.a, row, ctx)) && truthy(run(node.b, row, ctx))
      if (node.op === '||') return truthy(run(node.a, row, ctx)) || truthy(run(node.b, row, ctx))
      const a = run(node.a, row, ctx)
      const b = run(node.b, row, ctx)
      return BIN[node.op] >= 5 ? arith(node.op, a, b) : compare(node.op, a, b)
    }
    case 'call': {
      // file.inFolder("x"), file.hasTag("a", "b")
      if (node.on.k === 'name' && node.on.path.length === 1 && node.on.path[0] === 'file') {
        const as = node.args.map(n => run(n, row, ctx))
        if (node.name === 'inFolder') {
          const f = text(as[0]).replace(/^\/+|\/+$/g, '')
          const mine = row.file.folder
          return f === '' || mine === f || mine.startsWith(`${f}/`)
        }
        if (node.name === 'hasTag') return as.some(t => row.file.tags.some(x => x === tagOf(t) || x.startsWith(`${tagOf(t)}/`)))
        throw new Unknown(node.name)
      }
      const v = run(node.on, row, ctx)
      const as = node.args.map(n => run(n, row, ctx))
      switch (node.name) {
        case 'contains': return has(v, as[0])
        case 'containsAny': return as.some(x => has(v, x))
        case 'containsAll': return as.every(x => has(v, x))
        case 'startsWith': return text(v).startsWith(text(as[0]))
        case 'endsWith': return text(v).endsWith(text(as[0]))
        case 'isEmpty': return blank(v)
        case 'lower': return lower(v)
        case 'toString': return text(v)
        default: throw new Unknown(node.name)
      }
    }
    case 'field':
      if (node.name === 'length') { const v = run(node.on, row, ctx); return Array.isArray(v) || typeof v === 'string' ? v.length : null }
      throw new Unknown(node.name)
    default: throw new Unknown(node.k)
  }
}
const truthy = v => !blank(v) && v !== false && v !== 0

// What every row knows about its file.
export function rowOf({ path, front, tags: inline = [], ctime, mtime, size }) {
  const name = path.split('/').pop()
  const dot = name.lastIndexOf('.')
  const ext = dot > 0 ? name.slice(dot + 1) : ''
  let note = {}
  if (front) {
    try {
      const v = parseYaml(front.replace(/^---\r?\n/, '').replace(/\r?\n---\r?\n?$/, ''))
      if (v && typeof v === 'object' && !Array.isArray(v)) note = v
    } catch { /* properties the YAML reader cannot read: none */ }
  }
  const raw = note.tags ?? note.tag ?? []
  const tags = [...new Set([...(Array.isArray(raw) ? raw : String(raw).split(/[\s,]+/)), ...inline].filter(Boolean).map(tagOf))]
  const folder = path.split('/').slice(1, -1).join('/') // inside the vault
  return {
    path,
    note,
    file: { name, basename: dot > 0 ? name.slice(0, dot) : name, path: path.split('/').slice(1).join('/'), folder, ext, tags, ctime: iso(ctime), mtime: iso(mtime), size },
  }
}
// Local time, as the person sees it: 2026-12-04 13:05.
const local = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16).replace('T', ' ')
const iso = ms => (ms ? local(new Date(ms)) : '')

// A parsed .base and the rows of its vault → per view: columns, rows, notes.
export function readBase(source, files) {
  let base
  try {
    base = parseYaml(source) ?? {}
  } catch (e) {
    return { error: `This base could not be read: ${e.message.split('\n')[0]}` }
  }
  if (typeof base !== 'object' || Array.isArray(base)) return { error: 'This base could not be read.' }
  const rows = files.map(rowOf)
  const formulas = base.formulas && typeof base.formulas === 'object' ? base.formulas : {}
  const props = base.properties && typeof base.properties === 'object' ? base.properties : {}
  const views = Array.isArray(base.views) && base.views.length ? base.views : [{ type: 'table', name: 'Table' }]
  return { views: views.map((v, n) => view(v ?? {}, n, base.filters, formulas, props, rows)) }
}

function view(v, n, baseFilters, formulas, props, rows) {
  const unread = new Set()
  const name = String(v.name ?? `View ${n + 1}`)
  if ((v.type ?? 'table') !== 'table') return { name, columns: [], rows: [], notes: [`${name} is a ${v.type} view; Naveta shows table views only.`] }

  const compiled = new Map()
  const tree = src => {
    if (!compiled.has(src)) {
      try { compiled.set(src, compile(src)) } catch { compiled.set(src, null) }
    }
    return compiled.get(src)
  }
  const busy = new Set()
  const ctx = {
    formula(key, row) {
      if (!Object.hasOwn(formulas, key)) throw new Unknown(key)
      if (busy.has(key)) throw new Unknown(key)
      const t = tree(formulas[key])
      if (!t) throw new Unknown(key)
      busy.add(key)
      try { return run(t, row, ctx) } finally { busy.delete(key) }
    },
  }
  // A filter: true keeps the row, false drops it, null when Naveta cannot read
  // it. Unknown keeps the row and the view says so: more rows, never fewer.
  const test = (f, row) => {
    if (f === undefined || f === null) return true
    if (typeof f === 'string') {
      const t = tree(f)
      if (!t) { unread.add(f); return null }
      try { return truthy(run(t, row, ctx)) } catch { unread.add(f); return null }
    }
    if (typeof f !== 'object') { unread.add(String(f)); return null }
    const [[op, list] = []] = Object.entries(f)
    if (!['and', 'or', 'not'].includes(op) || !Array.isArray(list) || Object.keys(f).length !== 1) { unread.add(JSON.stringify(f)); return null }
    // Three values: a filter Naveta cannot read is unknown (null). A known
    // answer still decides where it can: false in an and, true in an or.
    const rs = list.map(x => test(x, row))
    const any = rs.includes(true) ? true : rs.includes(null) ? null : false
    if (op === 'and') return rs.includes(false) ? false : rs.includes(null) ? null : true
    if (op === 'or') return any
    return any === null ? null : !any
  }
  const keep = row => {
    const a = test(baseFilters, row)
    const b = test(v.filters, row)
    return [a, b].every(r => r !== false)
  }
  let kept = rows.filter(keep)

  const columns = (Array.isArray(v.order) && v.order.length ? v.order : ['file.name']).map(String)
  const value = (key, row) => {
    try {
      return lookup(row, key.split('.').length > 1 && ['note', 'file', 'formula'].includes(key.split('.')[0]) ? key.split('.') : [key], ctx)
    } catch {
      unread.add(key)
      return null
    }
  }
  const sort = Array.isArray(v.sort) ? v.sort.filter(s => s && s.property) : []
  if (sort.length) {
    const keyed = kept.map(row => ({ row, ks: sort.map(s => value(String(s.property), row)) }))
    keyed.sort((x, y) => {
      for (let i = 0; i < sort.length; i++) {
        const a = x.ks[i]
        const b = y.ks[i]
        if (blank(a) !== blank(b)) return blank(a) ? 1 : -1
        if (blank(a)) continue
        const c = typeof a === 'number' && typeof b === 'number' ? a - b : text(a).localeCompare(text(b), undefined, { numeric: true })
        if (c) return String(sort[i].direction ?? 'ASC').toUpperCase() === 'DESC' ? -c : c
      }
      return 0
    })
    kept = keyed.map(k => k.row)
  }
  if (Number.isInteger(v.limit) && v.limit > 0) kept = kept.slice(0, v.limit)

  const head = key => {
    const d = props[key]?.displayName ?? props[key.replace(/^note\./, '')]?.displayName
    if (d) return String(d)
    if (key === 'file.name') return 'Name'
    return key.replace(/^(note|formula)\./, '')
  }
  const out = kept.map(row => ({ path: row.path, cells: columns.map(c => (c === 'file.name' ? (row.file.ext === 'md' ? row.file.basename : row.file.name) : cell(value(c, row)))) }))
  const notes = []
  if (unread.size) notes.push(`Naveta cannot read ${[...unread].join('; ')}. A filter it cannot read is not applied, so this table may list files Obsidian leaves out; a column it cannot read stays blank.`)
  return { name, columns: columns.map(head), rows: out, notes }
}

function cell(v) {
  if (v === true) return '✓'
  if (blank(v) || v === false) return ''
  if (typeof v === 'number') return String(Math.round(v * 1000) / 1000)
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  if (typeof v === 'object' && !Array.isArray(v)) return ''
  return text(Array.isArray(v) ? v.map(cell) : v).replace(/\[\[([^\]|]*\|)?([^\]]*)\]\]/g, '$2')
}

// The base in the pane: one tab per view, notices, a table; a row opens its file.
export async function showBase(box, src, path, open) {
  box.classList.add('base')
  const vault = path.split('/')[0]
  const [source, files] = await Promise.all([
    fetch(src).then(r => r.text()),
    fetch(`/api/fronts?vault=${encodeURIComponent(vault)}`).then(r => r.json()),
  ])
  const read = readBase(source, files)
  const say = text => Object.assign(document.createElement('p'), { className: 'base-note', textContent: text })
  if (read.error) return void box.replaceChildren(say(read.error))
  const tabs = document.createElement('div')
  tabs.className = 'base-tabs'
  const body = document.createElement('div')
  const show = i => {
    tabs.querySelectorAll('button').forEach((b, j) => b.classList.toggle('on', i === j))
    const v = read.views[i]
    const parts = v.notes.map(say)
    if (v.columns.length) {
      const table = document.createElement('table')
      const head = table.createTHead().insertRow()
      v.columns.forEach(c => (head.appendChild(document.createElement('th')).textContent = c))
      const tb = table.createTBody()
      for (const r of v.rows) {
        const tr = tb.insertRow()
        tr.dataset.path = r.path
        tr.tabIndex = 0
        r.cells.forEach(c => (tr.insertCell().textContent = c))
      }
      table.onclick = ev => {
        const tr = ev.target.closest('tbody tr')
        if (tr) open(tr.dataset.path, ev.metaKey)
      }
      table.onkeydown = ev => {
        if (ev.key === 'Enter' && ev.target.matches('tbody tr')) open(ev.target.dataset.path, ev.metaKey)
      }
      parts.push(table, say(`${v.rows.length} ${v.rows.length === 1 ? 'file' : 'files'}`))
    }
    body.replaceChildren(...parts)
  }
  read.views.forEach((v, i) => {
    const b = tabs.appendChild(document.createElement('button'))
    b.textContent = v.name
    b.onclick = () => show(i)
  })
  box.replaceChildren(tabs, body)
  show(0)
}
