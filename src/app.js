import { Crepe } from '@milkdown/crepe'
import { remarkStringifyOptionsCtx, editorViewCtx, parserCtx, commandsCtx } from '@milkdown/kit/core'
import { clearTextInCurrentBlockCommand } from '@milkdown/kit/preset/commonmark'
import { undo, redo, undoDepth, redoDepth, closeHistory } from '@milkdown/kit/prose/history'
import { uploadConfig } from '@milkdown/kit/plugin/upload'
import { $prose } from '@milkdown/kit/utils'
import { Plugin, PluginKey, Selection } from '@milkdown/kit/prose/state'
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view'
import '@milkdown/crepe/theme/common/style.css'
import '@milkdown/crepe/theme/frame.css'
import { showPdf } from './pdf.js'
import { noteHtml } from './export.js'
import { showBase } from './base.js'
import { parse as parseCsv, showCsv } from './csv.js'
import { propsForm } from './props.js'
import { entries, headings, listEntries, markdown as tocMarkdown, same, target as headingTarget } from './toc.js'

const $ = id => document.getElementById(id)
const state = { path: null, crepe: null, saved: '', mtimeMs: 0, front: '', timer: null, byName: new Map() }

// --- Obsidian syntax <-> plain Markdown ------------------------------------

const FRONT = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/

// [[Target#h|Alias]] -> [Alias](/__wiki/<encoded inner>); ![[X]] -> [X](/__embed/<encoded>)
// A note is a .md file; images, PDFs and HTML pages open in a viewer instead.
const isNote = p => /\.md$/i.test(p)
const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg)$/i
// Over BIG characters a note opens in parts of about PART characters, each its
// own editor drawn as it nears the screen. In the editor, 500 000 characters block the page about 0.7 s on
// open and a keystroke takes about 90 ms; 1 MB takes 1.4 s and 180 ms, past
// what feels instant (measured on M-series Chromium, 2026-12-05).
const BIG = 500_000
const PART = 50_000
// The name shown for a path: a note without .md, a file with its extension.
const title = p => p.split('/').pop().replace(/\.md$/i, '')

// Apply fn to the text outside code (fenced blocks and `inline code`), so a
// [[link]] written inside code stays text.
const CODE = /^[ \t>]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n[ \t>]*\1[ \t]*(?=\n|$)|$(?![\s\S]))|(`+)(?!`)[^\n]*?\2(?!`)/gm
function outsideCode(md, fn) {
  let out = ''
  let last = 0
  for (const m of md.matchAll(CODE)) {
    out += fn(md.slice(last, m.index)) + m[0]
    last = m.index + m[0].length
  }
  return out + fn(md.slice(last))
}

function toEditor(md) {
  return outsideCode(md, t => t
    // An Obsidian callout's marker ([!note]) becomes inline code, so the editor
    // keeps it as it is and the page can draw the callout around it.
    .replace(/^((?:[ \t]*>)+[ \t]*)\[!([\w-]+)\]([+-]?)/gm, (_, q, type, fold) => `${q}\`[!${type}]${fold}\``)
    .replace(/!\[\[([^\]\n]+)\]\]/g, (_, inner) =>
      IMAGE.test(inner.split('|')[0].split('#')[0].trim())
        ? `![${label(inner)}](/__embed/${linkEnc(inner)})`
        : `[${label(inner)}](/__embed/${linkEnc(inner)})`)
    .replace(/\[\[([^\]\n]+)\]\]/g, (_, inner) => `[${label(inner)}](/__wiki/${linkEnc(inner)})`))
}
function label(inner) {
  const [target, alias] = inner.split('|')
  // [[#Heading]] shows as the heading's text; Markdown signs in it stay text.
  const text = alias ?? (target.replace(/^#/, '') || target)
  return text.replace(/[[\]]/g, '').replace(/([\\*_`<>~])/g, '\\$1')
}
// Brackets are encoded too: the Markdown link around it would end at a raw `)`.
const linkEnc = s => encodeURIComponent(s).replace(/[()]/g, c => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

// Tables of contents follow the headings. When a change renames, adds or
// removes a heading, every list that matched the old headings exactly is
// rewritten in the same step (so one undo takes back both). A list edited by
// hand no longer matches and is left alone; nothing is rewritten on open.
const tocList = (ctx, hs) => ctx.get(parserCtx)(toEditor(tocMarkdown(entries(hs)))).content
const toc = $prose(ctx => {
  let view = null
  return new Plugin({
    key: new PluginKey('naveta-toc'),
    view: v => ((view = v), {}),
    appendTransaction(trs, before, after) {
      if (!view?.editable || !trs.some(t => t.docChanged)) return null
      const was = headings(before.doc)
      const now = headings(after.doc)
      if (!was.length || !now.length) return null
      const old = entries(was)
      if (same(old, entries(now))) return null
      const stale = []
      after.doc.forEach((node, pos) => {
        const list = listEntries(node)
        if (list && same(list, old)) stale.push([pos, node.nodeSize])
      })
      if (!stale.length) return null
      const tr = after.tr
      for (const [pos, size] of stale.reverse()) tr.replaceWith(pos, pos + size, tocList(ctx, now))
      return tr
    },
  })
})
// The `/` menu item: the list goes where the slash was, or below the block
// that holds it (a list item, a quote).
function insertToc(ctx) {
  const view = ctx.get(editorViewCtx)
  const hs = headings(view.state.doc)
  if (!hs.length) return
  ctx.get(commandsCtx).call(clearTextInCurrentBlockCommand.key)
  const { state } = view
  const $from = state.selection.$from
  const top = $from.node(1)
  const list = tocList(ctx, hs)
  const tr = $from.depth === 1 && top.type.name === 'paragraph' && top.content.size === 0
    ? state.tr.replaceWith($from.before(1), $from.after(1), list)
    : state.tr.insert($from.after(1), list)
  view.dispatch(tr.scrollIntoView())
}
const TOC_ICON = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M5 7h14M8 12h11M8 17h11"/></svg>'
// Obsidian things the editor draws on top of plain Markdown, without changing
// the text: callouts (> [!note] Title) as coloured boxes, and ![[embeds]] of
// notes, PDFs and HTML pages shown below their link. Done with decorations,
// which the editor keeps when it redraws.
const CALLOUT = { note: 'note', info: 'note', todo: 'note', abstract: 'abstract', summary: 'abstract', tldr: 'abstract',
  tip: 'tip', hint: 'tip', important: 'tip', success: 'ok', check: 'ok', done: 'ok', question: 'question', help: 'question',
  faq: 'question', warning: 'warn', caution: 'warn', attention: 'warn', failure: 'bad', fail: 'bad', missing: 'bad',
  danger: 'bad', error: 'bad', bug: 'bad', example: 'example', quote: 'quote', cite: 'quote' }
const obsidian = $prose(() => new Plugin({
  key: new PluginKey('naveta-obsidian'),
  props: {
    decorations(state) {
      const decos = []
      const seen = {}
      state.doc.descendants((node, pos) => {
        if (node.type.name === 'blockquote') {
          const first = node.firstChild
          const mark = first?.type.name === 'paragraph' ? first.firstChild : null
          const m = mark?.isText && mark.marks.some(k => k.type.name === 'inlineCode') && mark.text.match(/^\[!([\w-]+)\][+-]?$/)
          if (m) {
            const type = m[1].toLowerCase()
            decos.push(Decoration.node(pos, pos + node.nodeSize, { class: 'callout', 'data-tone': CALLOUT[type] ?? 'note' }))
            decos.push(Decoration.inline(pos + 2, pos + 2 + mark.nodeSize, { class: 'callout-mark', 'data-label': type }))
            // The title is the rest of the first line; the line break after it shows.
            let br = null
            first.forEach((child, offset) => {
              if (br === null && child.type.name === 'hardbreak') br = offset
            })
            const end = pos + 2 + (br ?? first.content.size)
            if (end > pos + 2 + mark.nodeSize) decos.push(Decoration.inline(pos + 2 + mark.nodeSize, end, { class: 'callout-title' }))
            if (br !== null) decos.push(Decoration.node(pos + 2 + br, pos + 3 + br, { class: 'callout-break' }))
          }
        }
        if (node.isText) {
          const link = node.marks.find(k => k.type.name === 'link' && k.attrs.href?.startsWith('/__embed/'))
          if (link) {
            const href = link.attrs.href
            const n = (seen[href] = (seen[href] ?? 0) + 1)
            decos.push(Decoration.widget(pos + node.nodeSize, () => embedView(href), { key: `${href}#${n}`, side: 1, stopEvent: () => true, ignoreSelection: true }))
          }
        }
      })
      return DecorationSet.create(state.doc, decos)
    },
  },
}))

// An image goes between blocks, never inside a sentence: at the start of a
// paragraph it goes before it, anywhere else in it right after it.
function besideBlock(doc, pos) {
  const at = doc.resolve(Math.min(pos, doc.content.size))
  if (!at.parent.isTextblock || at.parent.content.size === 0) return pos
  return at.parentOffset === 0 ? at.before() : at.after()
}

// Images pasted or dropped into a note go through the editor's own upload:
// each is saved in the vault's attachments folder and shows as an ![[embed]].
async function keepImage(pane, f) {
  const name = f.name || `image.${f.type.split('/')[1].replace('jpeg', 'jpg').replace('svg+xml', 'svg')}`
  const r = await fetch(`/api/attach?note=${encodeURIComponent(pane.path)}&name=${encodeURIComponent(name)}`, { method: 'POST', body: f })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) {
    pane.banner(`Could not keep the image: ${j.error ?? r.status}`)
    throw new Error(j.error ?? 'could not keep the image')
  }
  return `/__embed/${linkEnc(j.name)}`
}

// What ![[name]] shows below its link: the note itself (read-only, or the
// part under #heading), or the PDF or HTML page in a frame.
function embedView(href) {
  const box = document.createElement('span')
  box.className = 'embed'
  box.contentEditable = 'false'
  const inner = decodeURIComponent(href.slice('/__embed/'.length))
  const path = resolve(inner, null)
  if (!path) return box
  if (!isNote(path)) {
    const frame = document.createElement('iframe')
    frame.src = `/api/file?path=${encodeURIComponent(path)}`
    if (!/\.pdf$/i.test(path)) frame.setAttribute('sandbox', 'allow-scripts allow-popups allow-forms')
    box.classList.add('embed-frame')
    box.append(frame)
    return box
  }
  box.classList.add('embed-note')
  ;(async () => {
    const r = await fetch(`/api/note?path=${encodeURIComponent(path)}`)
    if (!r.ok) return
    let text = (await r.json()).text.replace(FRONT, '')
    const head = inner.split('|')[0].split('#')[1]?.trim()
    if (head) {
      const lines = text.split('\n')
      const at = lines.findIndex(l => /^#{1,6}\s/.test(l) && l.replace(/^#+\s*/, '').trim().toLowerCase() === head.toLowerCase())
      if (at !== -1) {
        const level = lines[at].match(/^#+/)[0].length
        const end = lines.findIndex((l, k) => k > at && new RegExp(`^#{1,${level}}\\s`).test(l))
        text = lines.slice(at, end === -1 ? undefined : end).join('\n')
      }
    }
    const c = new Crepe({ root: box, defaultValue: toEditor(text.trim()),
      features: { [Crepe.Feature.AI]: false, [Crepe.Feature.TopBar]: false, [Crepe.Feature.Latex]: false, [Crepe.Feature.BlockEdit]: false } })
    await c.create()
    c.setReadonly(true)
  })()
  return box
}

function fromEditor(md) {
  const restored = md.replace(/^((?:[ \t]*>)+[ \t]*)`\[!([\w-]+)\]([+-]?)`/gm, (_, q, type, fold) => `${q}[!${type}]${fold}`)
  return outsideCode(restored, t => t
    .replace(/!\[[^\]\n]*\]\(\/__embed\/([^)\s]+)(?:\s+"[^"]*")?\)/g, (_, enc) => `![[${decodeURIComponent(enc)}]]`)
    .replace(/\[[^\]\n]*\]\(\/__embed\/([^)\s]+)\)/g, (_, enc) => `![[${decodeURIComponent(enc)}]]`)
    .replace(/\[[^\]\n]*\]\(\/__wiki\/([^)\s]+)\)/g, (_, enc) => `[[${decodeURIComponent(enc)}]]`))
}
const norm = s => s.replace(/\r\n/g, '\n').replace(/[ \t]+$/gm, '').replace(/\n+$/, '')

// --- block-preserving save -------------------------------------------------
// A note is split into top-level blocks (blank-line separated, fenced code kept
// whole). The editor's re-serialisation of the untouched note (base) is aligned
// block by block with the original; on save, every block the editor still
// serialises the same as in base is written back as the original bytes, so
// only the blocks José edits change on disk.

function split(md) {
  const blocks = []
  const seps = []
  let cur = []
  let sep = ''
  let fence = null
  const lines = md.replace(/\r\n/g, '\n').split('\n')
  // A list (or a quoted list) is one block even when the editor spaces its items
  // with blank lines, so tight and loose versions of a list still line up.
  const LIST = /^(\s*>)*\s*([-*+]|\d+[.)])\s/
  const nextLine = k => lines.slice(k + 1).find(l => l.trim() !== '') ?? ''
  for (const [k, line] of lines.entries()) {
    const f = line.match(/^\s*(```+|~~~+)/)
    if (fence === null && line.trim() === '') {
      const n = nextLine(k)
      if (cur.length > 0 && LIST.test(cur[0]) && (LIST.test(n) || /^(\s{2,}|\t|>)/.test(n))) {
        cur.push(line)
        continue
      }
      if (cur.length > 0) {
        blocks.push(cur.join('\n'))
        cur = []
        sep = ''
      }
      sep += '\n'
      continue
    }
    // A new kind of block starts here without a blank line before it (a
    // heading, a list after a paragraph, a table, a fence, a quote): cut.
    if (fence === null && cur.length > 0) {
      const kind = l =>
        /^#{1,6}\s/.test(l) ? 'h' : LIST.test(l) ? 'list' : /^\s*\|/.test(l) ? 'table'
          : /^\s*(```|~~~)/.test(l) ? 'fence' : /^\s*>/.test(l) ? 'quote' : 'p'
      const was = kind(cur[0])
      const is = kind(line)
      const cont = was === 'list' && /^(\s{2,}|\t)/.test(line)
      if (!cont && (was === 'h' || (is !== 'p' && is !== was) || (is === 'p' && was !== 'p' && was !== 'list' && was !== 'quote'))) {
        blocks.push(cur.join('\n'))
        cur = []
        sep = '\n' // single line break: written back as it was
        seps.push('\n')
      }
    }
    if (cur.length === 0 && seps.length === blocks.length) seps.push(sep === '' ? '\n\n' : `\n${sep}`)
    cur.push(line)
    if (f) fence = fence === null ? f[1][0] : f[1][0] === fence ? null : fence
  }
  if (cur.length > 0) blocks.push(cur.join('\n'))
  return { blocks, seps }
}

// Longest common subsequence of two block lists: pairs [i, j] of equal blocks.
function lcs(a, b) {
  const n = a.length
  const m = b.length
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1))
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const pairs = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (a[i] === b[j]) pairs.push([i++, j++])
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++
    else j++
  }
  return pairs
}

// orig: the note body on disk; base: the editor's serialisation of it unedited;
// now: the editor's serialisation after edits. Returns the body to write.
function merge(orig, base, now) {
  const o = split(orig)
  const s = split(base).blocks
  const nb = split(now).blocks
  if (o.blocks.length !== s.length) return now // cannot align: whole rewrite
  const keep = new Map(lcs(s, nb).map(([i, j]) => [j, i]))
  let out = ''
  let prev = -2
  nb.forEach((block, j) => {
    const i = keep.get(j)
    const text = i === undefined ? block : o.blocks[i]
    if (out !== '') out += i !== undefined && i === prev + 1 ? o.seps[i] : '\n\n'
    out += text
    prev = i === undefined ? -2 : i
  })
  return out
}
const aligned = (orig, base) => split(orig).blocks.length === split(base).blocks.length

// --- four desks ------------------------------------------------------------
// One desk per vault, side by side like macOS Spaces. Each desk keeps its own
// sidebar, open note, editor and back/forward history; a two-finger
// horizontal swipe (or the dots at the top) slides to the next desk.

const desks = []
let active = 0
const remembered = JSON.parse(localStorage.getItem('desks') ?? '{}')
const remember = () =>
  localStorage.setItem(
    'desks',
    JSON.stringify({
      active,
      paths: Object.fromEntries(desks.map(d => [d.vault, d.path ?? d.pending?.path ?? d.wakingPath])),
      tabs: Object.fromEntries(desks.map(d => [d.vault, { list: d.tabs, cur: d.cur, right: d.right?.path ?? d.pending?.right ?? null }])),
    }),
  )

const DESK = `
<div class="edge"></div>
<aside class="side">
  <input class="search" type="search" placeholder="Search    ⌘⌥K: all vaults" autocomplete="off">
  <div class="side-actions"><button class="new-note" title="New note: ⌘⌥N">+ Note</button><button class="new-folder" title="New folder: ⌘⌥F">+ Folder</button></div>
  <nav class="tree"></nav>
</aside>
<main class="main">
  <div class="banner" hidden></div>
  <div class="props" hidden></div>
  <div class="editor"></div>
  <div class="empty">Move the pointer to the left edge to pick a note.<br>Swipe sideways with two fingers to change vault.</div>
  <div class="status label"></div>
</main>
<section class="right" hidden>
  <div class="rp-head"><span class="rp-name"></span><button class="rp-close" title="Close the right side">×</button></div>
  <div class="banner" hidden></div>
  <div class="props" hidden></div>
  <div class="editor"></div>
  <div class="empty" hidden></div>
  <div class="status label"></div>
</section>`

// Theme presets. Desks take them in order (1st serif, 2nd mono, ...) unless the
// config names a preset or overrides a value for that vault. A vault added
// after setup, not listed in the config, gets `plain`: no colour, no texture.
//   "vaults": [{ "name": "Notes", "preset": "mono", "tone": "#7CC48A" }]
const PRESETS = {
  serif: { bg: '#0B0C10', side: '#101218', ink: '#ECEAE4', sub: '#8A8C94', line: '#262833', tone: '#8FA6D6',
    font: "'New York', 'Iowan Old Style', Georgia, ui-serif, serif", size: '17px', leading: '1.65', radius: '0', texture: 'none' },
  mono: { bg: '#0A0C0A', side: '#0F120F', ink: '#E3E8E1', sub: '#7F8A7E', line: '#232A23', tone: '#7CC48A',
    font: "'JetBrains Mono', 'IBM Plex Mono', Menlo, monospace", size: '14px', leading: '1.6', radius: '2px',
    texture: 'radial-gradient(circle, rgba(255,255,255,.05) 1px, transparent 1.2px) 0 0 / 18px 18px' },
  rounded: { bg: '#13110F', side: '#191613', ink: '#F1ECE4', sub: '#9A9187', line: '#2E2924', tone: '#E0A75E',
    font: "ui-rounded, 'SF Pro Rounded', Nunito, Inter, sans-serif", size: '16px', leading: '1.75', radius: '10px', texture: 'none' },
  sans: { bg: '#0A0A0A', side: '#0F0F0F', ink: '#FAFAF8', sub: '#8C8C8C', line: '#2A2A2A', tone: '#D06A5A',
    font: "Inter, 'Helvetica Neue', Arial, sans-serif", size: '15px', leading: '1.55', radius: '0',
    texture: 'linear-gradient(90deg, rgba(255,255,255,.035) 1px, transparent 1px) 0 0 / 120px 100%' },
  plain: { bg: '#0A0A0A', side: '#0F0F0F', ink: '#FAFAF8', sub: '#8C8C8C', line: '#2A2A2A', tone: '#FAFAF8',
    font: "Inter, 'Helvetica Neue', Arial, sans-serif", size: '15px', leading: '1.6', radius: '0', texture: 'none' },
}
// The visor (the rolling sign at the top left) takes the tone as its fill by
// default; each preset has its own sign shape.
Object.assign(PRESETS.serif, { shape: 'ticket' })
Object.assign(PRESETS.mono, { shape: 'square' })
Object.assign(PRESETS.rounded, { shape: 'pill' })
Object.assign(PRESETS.sans, { shape: 'rounded' })
Object.assign(PRESETS.plain, { shape: 'square' })
for (const t of Object.values(PRESETS)) Object.assign(t, { visor: t.tone, visorInk: t.bg })
const ORDER = ['serif', 'mono', 'rounded', 'sans']
function themeFor(index, settings) {
  const preset = PRESETS[settings.preset] ? settings.preset : ORDER[index % ORDER.length]
  return { preset, ...PRESETS[preset], ...Object.fromEntries(Object.entries(settings).filter(([k]) => k in PRESETS.serif)) }
}

// A cell's text, one line per paragraph or line break. Not innerText: that is
// empty while the desk is hidden (visibility: hidden), so a desk fitted in the
// background measured every column as empty.
function cellText(cell) {
  let out = ''
  const walk = n => {
    for (const c of n.childNodes) {
      if (c.nodeType === 3) out += c.data
      else if (c.nodeName === 'BR') out += '\n'
      else if (c.nodeType === 1) {
        const block = /^(P|DIV|LI|UL|OL|H[1-6])$/.test(c.nodeName)
        if (block && out && !out.endsWith('\n')) out += '\n'
        walk(c)
      }
    }
  }
  walk(cell)
  return out.trim()
}

class Desk {
  constructor(index, vault, settings = {}) {
    Object.assign(this, { index, vault: vault.name, node: vault, path: null, crepe: null, timer: null, back: [], fwd: [], tabs: [], cur: 0, scrolls: {} })
    const el = document.createElement('section')
    el.className = 'desk'
    el.dataset.vault = vault.name
    el.innerHTML = DESK
    this.el = el
    this.q = sel => el.querySelector(sel)
    this.obsidian = !!settings.obsidian
    this.applyTheme(settings)
    this.q('.new-note').onclick = () => this.newItem('note')
    this.q('.new-folder').onclick = () => this.newItem('folder')
    this.q('.side').addEventListener('contextmenu', ev => this.contextMenu(ev))
    // Drag a note or folder onto a folder, onto a note (its folder) or onto the
    // empty list (the top of the vault) to move it there. Only Naveta's own drag
    // counts, so files and images dropped into notes are left to the editor.
    const tree = this.q('.tree')
    let hover = null
    let opener = null
    const target = ev => {
      const s = ev.target.closest('summary')
      if (s) return { el: s, folder: s.parentElement.dataset.path }
      const p = ev.target.closest('a[data-path]')?.dataset.path
      if (p) return { el: ev.target.closest('details')?.querySelector(':scope > summary') ?? tree, folder: p.slice(0, p.lastIndexOf('/')) }
      return { el: tree, folder: this.vault }
    }
    const unmark = () => (hover?.classList.remove('drop-into'), (hover = null), clearTimeout(opener))
    const ours = ev => ev.dataTransfer.types.includes(DRAG) && drag.path?.startsWith(`${this.vault}/`)
    tree.addEventListener('dragstart', ev => {
      const s = ev.target.closest?.('summary')
      const path = s ? s.parentElement.dataset.path : ev.target.closest?.('a[data-path]')?.dataset.path
      if (!path) return
      drag.path = path
      ev.dataTransfer.clearData() // a link's own address would otherwise drop into a note as text
      ev.dataTransfer.setData(DRAG, path)
      ev.dataTransfer.effectAllowed = 'move'
    })
    tree.addEventListener('dragover', ev => {
      if (!ours(ev)) return
      ev.preventDefault()
      ev.dataTransfer.dropEffect = 'move'
      const t = target(ev)
      if (t.el === hover) return
      unmark()
      hover = t.el
      hover.classList.add('drop-into')
      const d = hover.parentElement
      if (hover.tagName === 'SUMMARY' && !d.open) opener = setTimeout(() => (d.fill(), (d.open = true)), 600)
    })
    tree.addEventListener('dragleave', ev => tree.contains(ev.relatedTarget) || unmark())
    tree.addEventListener('dragend', () => (unmark(), (drag.at = -Infinity)))
    tree.addEventListener('drop', ev => {
      if (!ours(ev)) return
      ev.preventDefault()
      const { folder } = target(ev)
      const from = drag.path
      unmark()
      drag.path = null
      drag.at = -Infinity // the drag is over: the sidebar may close again
      this.moveItem(from, folder)
    })
    this.q('.search').addEventListener('input', () => this.search())
    this.q('.editor').addEventListener('click', ev => this.click(ev))
    // Sidebar: opens when the pointer reaches the left edge, closes when it leaves.
    // A pointer that leaves the window (past the edge, into the app beside it) gets a
    // moment to come back before the sidebar closes: overshooting the edge keeps it.
    let grace
    const keepSide = () => clearTimeout(grace)
    const openSide = () => (keepSide(), el.classList.add('side-open'), document.body.classList.add('side-shown'))
    const closeSide = () => (keepSide(), el.classList.remove('side-open'), document.body.classList.remove('side-shown'))
    this.closeSide = closeSide
    // A real move, not mouseenter: the browser can report a pointer over the edge
    // on load without any movement, and the sidebar would open on its own.
    this.q('.edge').addEventListener('pointermove', openSide)
    this.q('.side').addEventListener('mouseleave', ev => {
      // A right-click menu or a dialog opened from the sidebar (new note, move,
      // rename, delete) keeps it open; it closes after them if the pointer left.
      if (sideBusy()) return
      if (ev.relatedTarget) return closeSide()
      if (!this.q('.search').matches(':focus')) (keepSide(), (grace = setTimeout(closeSide, 800)))
    })
    // A pointer that left before the sidebar slid under it never leaves it: a move
    // past its full width closes it too.
    window.addEventListener(
      'pointermove',
      ev => {
        keepSide()
        if (!el.classList.contains('side-open') || sideBusy() || this.q('.search').matches(':focus')) return
        if (ev.clientX > this.q('.side').offsetWidth) closeSide()
      },
      { passive: true },
    )
    this.drawTree()
  }

  // --- look
  applyTheme(settings) {
    const { name, obsidian, ...own } = settings
    this.settings = own
    this.theme = themeFor(this.index, own)
    this.label = own.label || this.vault
    const el = this.el
    el.dataset.style = this.theme.preset
    for (const k of ['bg', 'side', 'ink', 'sub', 'line', 'tone', 'size', 'leading', 'radius', 'texture']) {
      el.style.setProperty(`--${k}`, this.theme[k])
    }
    el.style.setProperty('--body', this.theme.font)
    el.style.setProperty('--title', this.theme.font)
    styleVisor(this)
  }

  // --- files: create, rename, trash (the server only moves, never deletes)
  folderOfCurrent() {
    return this.path ? this.path.split('/').slice(0, -1).join('/') : this.vault
  }
  async newItem(kind, parent = this.folderOfCurrent()) {
    const name = await ask(kind === 'note' ? 'New note' : 'New folder', '', `in ${parent}`)
    if (!name) return
    try {
      const { path } = await api('/api/create', { parent, name, kind })
      await refreshTree()
      if (kind === 'note') {
        await this.go(path)
        this.crepe?.editor && this.q('.ProseMirror')?.focus()
      } else {
        this.reveal(`${path}/x`)
      }
    } catch (err) {
      toast(err.message)
    }
  }
  async renameItem(path) {
    const note = isNote(path)
    const parts = path.split('/')
    const old = parts.pop().replace(/\.md$/, '')
    const name = await ask('Rename', old)
    if (!name || name === old) return
    const to = `${parts.join('/')}/${name}${note ? '.md' : ''}`
    try {
      await this.flush()
      const { relinked } = await api('/api/rename', { from: path, to })
      await this.followMove(path, to)
      if (relinked) toast(`Links updated in ${relinked} note${relinked === 1 ? '' : 's'}`)
    } catch (err) {
      toast(err.message)
    }
  }
  async trashItem(path) {
    const name = path.split('/').pop().replace(/\.md$/, '')
    if (!(await confirmBox(`Move “${name}” to the trash?`))) return
    try {
      await this.flush()
      await api('/api/trash', { path })
      const gone = p => p === path || p?.startsWith(`${path}/`)
      this.back = this.back.filter(p => !gone(p))
      this.fwd = this.fwd.filter(p => !gone(p))
      const wasOpen = gone(this.path)
      const keep = this.tabs.filter(p => !gone(p))
      this.cur = Math.max(0, Math.min(this.cur - this.tabs.slice(0, this.cur).filter(gone).length, keep.length - 1))
      this.tabs = keep
      if (gone(this.right?.path)) await this.closeRight()
      if (wasOpen) {
        if (this.tabs.length) await this.open(this.tabs[this.cur])
        else await this.close()
      }
      renderTabs()
      await refreshTree()
    } catch (err) {
      toast(err.message)
    }
  }
  // After a rename or a move: every place that knew the old path gets the new one.
  async followMove(from, to) {
    const moved = p => (p === from ? to : p?.startsWith(`${from}/`) ? to + p.slice(from.length) : p)
    this.back = this.back.map(moved)
    this.fwd = this.fwd.map(moved)
    this.tabs = this.tabs.map(moved)
    await refreshTree()
    if (this.path && moved(this.path) !== this.path) await this.open(moved(this.path))
    if (this.right?.path && moved(this.right.path) !== this.right.path) await this.right.go(moved(this.right.path))
    renderTabs()
  }
  // To a folder picked in a list ("Move to…"), or to the one it was dragged onto.
  async moveItem(path, folder) {
    folder ??= await pickFolder(this, path)
    if (folder === null) return
    if (folder === path || folder.startsWith(`${path}/`)) return void toast('A folder cannot go inside itself')
    const to = `${folder}/${path.split('/').pop()}`
    if (to === path) return
    try {
      await this.flush()
      await this.right?.flush()
      const { relinked } = await api('/api/rename', { from: path, to })
      await this.followMove(path, to)
      if (relinked) toast(`Links updated in ${relinked} note${relinked === 1 ? '' : 's'}`)
    } catch (err) {
      toast(err.message)
    }
  }
  async duplicateItem(path) {
    try {
      const { path: copy } = await api('/api/duplicate', { path })
      await refreshTree()
      await this.openInNewTab(copy)
    } catch (err) {
      toast(err.message)
    }
  }
  // The note as one self-contained HTML file, built from what is on disk once
  // any pending save has landed.
  async downloadHtml(path) {
    try {
      await Promise.all(desks.flatMap(d => [d.flush(), d.right?.flush()]))
      const r = await fetch(`/api/note?path=${encodeURIComponent(path)}`)
      if (!r.ok) throw new Error('Could not read the note')
      const md = toEditor((await r.json()).text.replace(FRONT, ''))
      const html = await noteHtml(md, path, title(path))
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
      a.download = `${title(path)}.html`
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 1000)
    } catch (err) {
      toast(err.message)
    }
  }
  async copyPath(path, how) {
    let text = path.slice(this.vault.length + 1)
    if (how === 'full') text = (await (await fetch(`/api/abs?path=${encodeURIComponent(path)}`)).json()).abs
    if (how === 'link') text = `[[${path.split('/').pop().replace(/\.md$/, '')}]]`
    // The modern clipboard can be blocked inside an embedded browser; fall back
    // to a hidden text field and the copy command.
    const fallback = () => {
      const t = document.createElement('textarea')
      t.value = text
      t.style.cssText = 'position:fixed;opacity:0;left:-9999px'
      document.body.append(t)
      t.select()
      const ok = document.execCommand('copy')
      t.remove()
      return ok
    }
    let ok = false
    try {
      await navigator.clipboard.writeText(text)
      ok = true
    } catch {
      ok = fallback()
    }
    toast(ok ? 'Copied' : 'Could not copy')
  }
  async close() {
    this.dropBig()
    if (this.crepe) await this.crepe.destroy()
    this.crepe = null
    this.csv = null
    this.path = null
    this.tabs = []
    this.cur = 0
    renderTabs()
    this.q('.editor').replaceChildren()
    this.showProps(false)
    this.q('.empty').hidden = false
    this.banner(null)
    if (this.index === active) syncUrl()
    remember()
  }
  contextMenu(ev) {
    const a = ev.target.closest('.tree a')
    const s = ev.target.closest('.tree summary')
    if (!ev.target.closest('.tree') && !ev.target.closest('.side-actions')) return
    ev.preventDefault()
    const reveal = /Mac/.test(navigator.platform) ? 'Reveal in Finder' : 'Show in folder'
    const copy = path => ['Copy path', [
      ['Path in the vault', () => this.copyPath(path, 'vault')],
      ['Full path', () => this.copyPath(path, 'full')],
      ['Link [[...]]', () => this.copyPath(path, 'link')],
    ]]
    let items
    if (a) {
      // A note: what you do with a note, nothing about creating new ones.
      const path = a.dataset.path
      items = [
        ['Open in new tab', () => this.openInNewTab(path)],
        ['Open to the right', () => this.openRight(path)],
        null,
        ...(isNote(path) ? [['Duplicate', () => this.duplicateItem(path)]] : []),
        ['Move to…', () => this.moveItem(path)],
        null,
        copy(path),
        ...(isNote(path) ? [['Download as HTML', () => this.downloadHtml(path)]] : []),
        null,
        ['Open in default app', () => api('/api/reveal', { path, open: true }).catch(e => toast(e.message))],
        [reveal, () => api('/api/reveal', { path }).catch(e => toast(e.message))],
        null,
        ['Rename…', () => this.renameItem(path)],
        ['Delete', () => this.trashItem(path)],
      ]
    } else if (s) {
      const path = s.parentElement.dataset.path
      items = [
        ['New note', () => this.newItem('note', path)],
        ['New folder', () => this.newItem('folder', path)],
        null,
        ['Move to…', () => this.moveItem(path)],
        copy(path),
        [reveal, () => api('/api/reveal', { path }).catch(e => toast(e.message))],
        null,
        ['Rename…', () => this.renameItem(path)],
        ['Delete', () => this.trashItem(path)],
      ]
    } else {
      items = [
        ['New note', () => this.newItem('note', this.vault)],
        ['New folder', () => this.newItem('folder', this.vault)],
      ]
    }
    menu(ev.clientX, ev.clientY, items)
  }

  // --- sidebar
  drawTree() {
    const nav = this.q('.tree')
    const wasOpen = [...nav.querySelectorAll('details[open]')].map(d => d.dataset.path).sort()
    const top = nav.scrollTop
    nav.replaceChildren()
    this.node.children.forEach(c => nav.append(this.build(c)))
    for (const p of wasOpen) {
      const d = this.q(`.tree details[data-path="${CSS.escape(p)}"]`)
      if (d) {
        d.fill()
        d.open = true
      }
    }
    if (this.path) this.reveal(this.path)
    nav.scrollTop = top
  }

  // --- live sync
  isDirty() {
    if (this.timer !== null || this.saving || this.pdfUnsaved?.() > 0) return true
    const cur = this.current()
    return cur !== null && cur.text !== this.saved
  }
  async onDiskChange(mtimeMs) {
    if (this.saving || mtimeMs === this.mtimeMs) return
    if (mtimeMs === null) {
      return void this.banner('This note was moved or deleted outside this page.')
    }
    if (this.isDirty()) {
      return void this.banner('This note changed on disk while you were editing it.', [
        ['Reload from disk', () => this.open(this.path)],
        ['Keep mine', async () => {
          this.mtimeMs = mtimeMs
          this.banner(null)
          await this.save()
        }],
      ])
    }
    const main = this.q('.main')
    const top = main.scrollTop
    await this.open(this.path)
    main.scrollTop = top
  }
  build(n) {
    if (!n.children) {
      const a = document.createElement('a')
      a.href = `/?p=${encodeURIComponent(n.path)}`
      a.textContent = n.name
      a.dataset.path = n.path
      if (n.file) a.className = 'file'
      a.onclick = ev => {
        ev.preventDefault()
        ev.metaKey ? this.openInNewTab(n.path) : this.go(n.path)
      }
      return a
    }
    const d = document.createElement('details')
    const s = document.createElement('summary')
    s.textContent = n.name
    s.draggable = true
    const box = document.createElement('div')
    d.append(s, box)
    d.fill = () => {
      if (box.childElementCount === 0) n.children.forEach(c => box.append(this.build(c)))
    }
    d.addEventListener('toggle', () => d.open && d.fill())
    d.dataset.path = n.path
    return d
  }
  reveal(path) {
    this.el.querySelectorAll('.tree a.on').forEach(a => a.classList.remove('on'))
    const parts = path.split('/')
    for (let i = 2; i < parts.length; i++) {
      const d = this.q(`.tree details[data-path="${CSS.escape(parts.slice(0, i).join('/'))}"]`)
      if (d) {
        d.fill()
        d.open = true
      }
    }
    const a = this.q(`.tree a[data-path="${CSS.escape(path)}"]`)
    if (a) {
      a.classList.add('on')
      // Scroll only the sidebar list: scrollIntoView would also slide the desks.
      const nav = this.q('.tree')
      const top = a.offsetTop - nav.offsetTop
      if (top < nav.scrollTop || top > nav.scrollTop + nav.clientHeight - 24) nav.scrollTop = top - nav.clientHeight / 3
    }
  }
  search() {
    const q = this.q('.search').value.trim().toLowerCase()
    if (q === '') return this.drawTree()
    const nav = this.q('.tree')
    nav.replaceChildren()
    for (const [name, path] of state.byName) {
      if (!path.startsWith(`${this.vault}/`)) continue
      if (!name.includes(q) && !path.toLowerCase().includes(q)) continue
      const a = document.createElement('a')
      a.textContent = path.slice(this.vault.length + 1).replace(/\.md$/i, '')
      if (!isNote(path)) a.className = 'file'
      a.dataset.path = path
      a.href = `/?p=${encodeURIComponent(path)}`
      a.onclick = e => {
        e.preventDefault()
        e.metaKey ? this.openInNewTab(path) : this.go(path)
      }
      nav.append(a)
      if (nav.childElementCount >= 200) break
    }
  }

  // A desk not yet seen opens the note it had (and its right side) when it first
  // comes into view; until then nothing is read for it. Returns the opening, so
  // a link that sends you here waits for it instead of racing it.
  wake() {
    const p = this.pending
    if (!p) return this.waking
    this.pending = null
    this.wakingPath = p.path // remembered while it opens
    this.waking = (p.path ? this.open(p.path).catch(() => {}) : Promise.resolve())
      .then(() => p.right && !this.right && this.openRight(p.right).catch(() => {}))
    return this.waking
  }

  // --- navigation
  async go(path) {
    const owner = desks.find(d => path.startsWith(`${d.vault}/`))
    if (owner && owner !== this) {
      show(owner.index, owner.index > this.index ? 1 : -1)
      return owner.go(path)
    }
    await this.wake()
    if (path === this.path) return
    const open = this.tabs.indexOf(path)
    if (open !== -1) return this.switchTab(open) // already in a tab: go there
    await this.flush()
    if (this.path) this.back.push(this.path)
    this.fwd.length = 0
    await this.open(path)
  }

  // --- the right side: a second note next to the first, with its own editor.
  // It reuses the desk's own note machinery (open, save, live sync) on the
  // right-hand DOM, so both sides behave exactly alike.
  makeRight() {
    const desk = this
    const host = this.q('.right')
    const r = Object.create(Desk.prototype)
    Object.assign(r, { index: -1, vault: this.vault, node: this.node, el: this.el, path: null, crepe: null, timer: null,
      back: [], fwd: [], tabs: [], cur: 0, scrolls: {}, theme: this.theme, label: this.label, settings: this.settings })
    r.q = sel => (sel === '.main' ? host : host.querySelector(sel))
    r.reveal = () => {}
    r.go = async path => {
      if (!path.startsWith(`${desk.vault}/`)) return desk.go(path)
      await r.flush()
      await r.open(path)
      host.querySelector('.rp-name').textContent = title(path)
    }
    host.querySelector('.editor').addEventListener('click', ev => r.click(ev))
    host.querySelector('.rp-close').onclick = () => desk.closeRight()
    return r
  }
  async openRight(path) {
    const owner = desks.find(d => path.startsWith(`${d.vault}/`))
    if (owner && owner !== this) {
      show(owner.index, owner.index > this.index ? 1 : -1)
      return owner.openRight(path)
    }
    if (!this.right) this.right = this.makeRight()
    this.q('.right').hidden = false
    this.el.classList.add('split')
    if (this.index === active) document.body.classList.add('split-shown')
    await this.right.go(path)
    this.fitTablesSoon()
    remember()
  }
  async closeRight() {
    if (!this.right) return
    await this.right.flush()
    this.right.dropBig()
    if (this.right.crepe) await this.right.crepe.destroy()
    this.right = null
    this.q('.right').hidden = true
    this.q('.right .editor').replaceChildren()
    this.q('.right .props').hidden = true
    this.q('.right .props').replaceChildren()
    this.el.classList.remove('split')
    if (this.index === active) document.body.classList.remove('split-shown')
    this.fitTablesSoon()
    remember()
  }

  // --- tabs: each desk keeps its own; one tab shows no strip
  async openInNewTab(path) {
    const owner = desks.find(d => path.startsWith(`${d.vault}/`))
    if (owner && owner !== this) {
      show(owner.index, owner.index > this.index ? 1 : -1)
      return owner.openInNewTab(path)
    }
    await this.wake()
    const open = this.tabs.indexOf(path)
    if (open !== -1) return this.switchTab(open)
    await this.flush()
    if (this.path) this.scrolls[this.path] = this.q('.main').scrollTop
    if (this.tabs.length === 0) this.tabs = [path]
    else this.tabs.splice(this.cur + 1, 0, path)
    this.cur = this.tabs.indexOf(path)
    await this.open(path)
  }
  async switchTab(i) {
    if (i < 0 || i >= this.tabs.length || (i === this.cur && this.tabs[i] === this.path)) return
    await this.flush()
    if (this.path) this.scrolls[this.path] = this.q('.main').scrollTop
    this.cur = i
    await this.open(this.tabs[i])
    this.q('.main').scrollTop = this.scrolls[this.tabs[i]] ?? 0
  }
  async closeTab(i) {
    if (i < 0 || i >= this.tabs.length) return
    if (i === this.cur) await this.flush()
    this.tabs.splice(i, 1)
    if (this.tabs.length === 0) return this.close()
    if (i < this.cur || this.cur >= this.tabs.length) this.cur = Math.max(0, this.cur - 1)
    if (this.tabs[this.cur] !== this.path) {
      await this.open(this.tabs[this.cur])
      this.q('.main').scrollTop = this.scrolls[this.tabs[this.cur]] ?? 0
    } else {
      renderTabs()
      remember()
    }
  }
  async step(from, to) {
    const path = from.pop()
    if (!path) return
    await this.flush()
    if (this.path) to.push(this.path)
    await this.open(path)
  }
  click(ev) {
    const a = ev.target.closest('a')
    if (!a) return
    const href = a.getAttribute('href') ?? ''
    const m = href.match(/^\/__(wiki|embed)\/(.+)$/)
    if (m) {
      ev.preventDefault()
      const inner = decodeURIComponent(m[2]).split('|')[0]
      // [[#Heading]] (or this note's own name with #Heading): scroll to it here.
      const [name, head] = inner.split('#')
      if (m[1] === 'wiki' && head !== undefined && (name.trim() === '' || resolve(name, this.path) === this.path)) {
        const want = headingTarget(head)
        const find = root => [...(root?.querySelectorAll('.ProseMirror :is(h1, h2, h3, h4, h5, h6)') ?? [])].find(e => headingTarget(e.textContent) === want)
        const jump = h => (h ? h.scrollIntoView({ block: 'start', behavior: 'instant' }) : this.status('heading not found'))
        if (!this.big) return jump(find(this.q('.editor')))
        // In a large note: the first part with that heading, drawn first (it may not be yet).
        const big = this.big
        const isHeading = l => /^#{1,6}\s/.test(l) && headingTarget(l.replace(/^#+\s*/, '').trim()) === want
        Promise.resolve(big.find(md => md.split('\n').some(isHeading))).then(el => this.big === big && jump(find(el)))
        return
      }
      const path = resolve(decodeURIComponent(m[2]), this.path)
      if (path) ev.metaKey ? this.openInNewTab(path) : this.go(path)
      else this.status('note not found')
    } else if (ev.metaKey && /^https?:/.test(href)) {
      ev.preventDefault()
      window.open(href, '_blank')
    }
  }

  // --- notes
  banner(html, buttons = []) {
    const b = this.q('.banner')
    if (html === null) return void (b.hidden = true)
    b.hidden = false
    b.innerHTML = `<span>${html}</span>`
    for (const [text, fn] of buttons) {
      const btn = document.createElement('button')
      btn.textContent = text
      btn.onclick = fn
      b.append(btn)
    }
  }
  // A short word in the corner. "saved" stays a moment, then goes.
  status(t) {
    const el = this.q('.status')
    el.textContent = t
    clearTimeout(this.statusTimer)
    if (t === 'saved') this.statusTimer = setTimeout(() => el.textContent === 'saved' && (el.textContent = ''), 1500)
  }
  // A PDF on screen keeps its document open until something else replaces it.
  // A large note: each part is its own editor, drawn when it nears the screen,
  // so opening and typing stay fast. A save writes only the parts edited since
  // the last one, each through the same block-keeping merge as a whole note.
  showBig(md) {
    // Parts end on whole blocks (a fence is never cut), before a heading when
    // they can, and keep their exact bytes: the separator before each part too.
    const { blocks, seps } = split(md)
    const parts = []
    let start = 0
    let len = 0
    const close = end => parts.push({
      sep: start ? seps[start] : '',
      orig: blocks.slice(start, end).map((b, k) => (k ? seps[start + k] : '') + b).join(''),
      count: end - start, dirty: false, ver: 0,
    })
    blocks.forEach((b, k) => {
      if (k > start && (len >= PART * 2 || (len >= PART && /^#{1,6}\s/.test(b)))) ((close(k)), (start = k), (len = 0))
      len += b.length + 2
    })
    if (blocks.length) close(blocks.length)
    // Only a note the parts give back byte for byte can be saved from here.
    const exact = parts.map(p => p.sep + p.orig).join('') === md && parts.every(p => split(p.orig).blocks.length === p.count)
    const big = { parts, els: [], ratio: 0.35, undo: [], redo: [], undoing: false, locked: !exact, keys: new AbortController() }
    if (!exact) this.banner('Read-only: saving from here could change parts of this note you did not edit.')
    const desk = this
    // The end of a part for the caret: the editor adds an empty line after a last
    // list or table; that line is hidden between parts (see style.css) and skipped.
    const tail = doc => doc.childCount > 1 && doc.lastChild.type.name === 'paragraph' && doc.lastChild.content.size === 0
    const endOf = doc => (tail(doc) ? Selection.near(doc.resolve(doc.content.size - doc.lastChild.nodeSize), -1) : Selection.atEnd(doc))
    // Crossing to the next or previous part with the keyboard, before the part's
    // own keys (a table moves the caret itself) see the key.
    const cross = (i, view, ev) => {
      if (ev.shiftKey || ev.altKey || ev.metaKey || ev.ctrlKey || view.composing) return false
      const { selection: sel, doc } = view.state
      if (!sel.empty) return false
      const first = Selection.atStart(doc)
      const last = endOf(doc)
      const top = sel.$from.depth === 1
      // In the last block (a table's last row too), or on the hidden empty line.
      const lastTop = doc.childCount - (tail(doc) ? 2 : 1)
      const inTail = tail(doc) && sel.from > doc.content.size - doc.lastChild.nodeSize
      // No other text below (or above) the caret's own block: not an earlier list item or table row.
      const tailStart = tail(doc) ? doc.content.size - doc.lastChild.nodeSize : doc.content.size
      const below = () => { const n = Selection.findFrom(doc.resolve(sel.$head.after()), 1, true); return !n || n.from >= tailStart }
      const above = () => !Selection.findFrom(doc.resolve(sel.$head.before()), -1, true)
      let dir = 0
      if (ev.key === 'ArrowDown' && (inTail || (sel.$head.index(0) === lastTop && view.endOfTextblock('down') && below()))) dir = 1
      else if (ev.key === 'ArrowUp' && sel.$head.index(0) === 0 && view.endOfTextblock('up') && above()) dir = -1
      else if (ev.key === 'ArrowRight' && (inTail || sel.to === last.to)) dir = 1
      else if (ev.key === 'ArrowLeft' && sel.from === first.from) dir = -1
      else if (ev.key === 'Delete' && top && (inTail || sel.to === last.to)) dir = 1
      else if (ev.key === 'Backspace' && top && sel.from === first.from) dir = -1
      if (!dir || !parts[i + dir]) return false
      big.go(i, dir)
      return true
    }
    // Per part: a new undo step when the caret comes in, and edits noted the moment they happen.
    const partKeys = i => $prose(() => new Plugin({
      props: {
        handleDOMEvents: {
          focus: view => (view.dispatch(closeHistory(view.state.tr)), false),
        },
      },
      view: () => ({
        update(view, prev) {
          const p = parts[i]
          const { doc, selection } = view.state
          big.els[i].classList.toggle('tail', tail(doc) && selection.from < doc.content.size - doc.lastChild.nodeSize)
          if (!p.ready || doc === prev.doc) return
          p.dirty = true
          p.ver++
          desk.schedule()
          // A new history step here (or, at the editor's 100-step cap, an edit after another part's).
          if (!big.undoing && (undoDepth(view.state) > undoDepth(prev) || (undoDepth(prev) >= 100 && big.undo.at(-1) !== i))) ((big.undo.push(i)), (big.redo.length = 0))
        },
      }),
    }))
    big.observer = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && big.mount(big.els.indexOf(e.target))), { rootMargin: '2000px 0px' })
    // Draws part i once; resolves to its element. A part that finishes after
    // another note has opened throws itself away.
    big.mount = i => (big.drawn[i] ??= (async () => {
      const el = big.els[i]
      const p = parts[i]
      big.observer.unobserve(el)
      const c = new Crepe({ root: el, defaultValue: toEditor(p.orig),
        features: { [Crepe.Feature.AI]: false, [Crepe.Feature.TopBar]: false, [Crepe.Feature.Latex]: false },
        featureConfigs: { [Crepe.Feature.ImageBlock]: { onUpload: f => keepImage(this, f) } } })
      c.editor.config(ctx => {
        ctx.update(remarkStringifyOptionsCtx, prev => ({ ...prev, bullet: '-', rule: '-' }))
        ctx.update(uploadConfig.key, prev => ({ ...prev, getInsertPos: (_ev, x, pos) => besideBlock(x.get(editorViewCtx).state.doc, pos) }))
      })
      c.editor.use(obsidian).use(partKeys(i))
      try {
        await c.create()
      } catch {
        // Not drawn: a link or a search to it tries again (not the scroll, which
        // would retry without end if it keeps failing).
        big.drawn[i] = null
        return null
      }
      if (this.big !== big) return void c.destroy()
      p.crepe = c
      p.view = c.editor.ctx.get(editorViewCtx)
      p.base = fromEditor(c.getMarkdown())
      // A part the editor cannot line up block by block with the file stays
      // read-only, like a whole note would; the other parts still edit.
      if (big.locked || !aligned(p.orig, p.base)) {
        p.locked = true
        c.setReadonly(true)
        el.classList.add('locked')
        el.title = big.locked ? '' : 'Read-only: saving this part from here could change text you did not edit.'
      }
      p.view.dispatch(p.view.state.tr) // marks the hidden last line before the height is read
      p.ready = true
      el.style.minHeight = ''
      const h = el.offsetHeight
      el.style.containIntrinsicSize = `auto ${h}px`
      el.classList.add('drawn')
      if (i === 0 && p.orig.length) {
        // The first part gives the height of a character; the waiting parts follow it.
        big.ratio = h / p.orig.length
        big.els.forEach((e, k) => !big.drawn[k] && (e.style.minHeight = `${Math.round(parts[k].orig.length * big.ratio)}px`))
      }
      return el
    })())
    big.drawn = []
    // The first part (from the start) whose Markdown passes the test, drawn; null when none does.
    big.find = test => {
      const i = parts.findIndex(p => test(p.orig))
      return i === -1 ? null : big.mount(i)
    }
    // The caret goes on to the next part that can be edited (drawn first).
    big.go = async (i, dir) => {
      for (let j = i + dir; j >= 0 && j < parts.length && this.big === big; j += dir) {
        await big.mount(j)
        if (this.big !== big) return
        const p = parts[j]
        if (!p.view || p.locked) continue
        const at = dir > 0 ? Selection.atStart(p.view.state.doc) : endOf(p.view.state.doc)
        p.view.focus()
        p.view.dispatch(p.view.state.tr.setSelection(at).scrollIntoView())
        return
      }
    }
    // Undo and redo across parts in the order of the edits: each part keeps its
    // own history; the list says which part made each step.
    big.step = redoing => {
      const from = redoing ? big.redo : big.undo
      const to = redoing ? big.undo : big.redo
      while (from.length) {
        const p = parts[from.pop()]
        const i = parts.indexOf(p)
        if (!p.view || (redoing ? redoDepth : undoDepth)(p.view.state) === 0) continue
        big.undoing = true
        try {
          ;(redoing ? redo : undo)(p.view.state, p.view.dispatch)
        } finally {
          big.undoing = false
        }
        to.push(i)
        p.view.focus()
        p.view.dispatch(p.view.state.tr.scrollIntoView())
        return
      }
    }
    // Before the parts' own keymaps see it: Cmd/Ctrl+Z, Shift+Z and Y go in edit order.
    const host = this.q('.editor')
    host.addEventListener('keydown', ev => {
      if (!(ev.metaKey || ev.ctrlKey) || ev.altKey || !(ev.code === 'KeyZ' || ev.code === 'KeyY')) return
      if (ev.target.closest?.('.cm-editor')) return // a code block keeps its own undo
      ev.preventDefault()
      ev.stopPropagation()
      big.step(ev.code === 'KeyY' || ev.shiftKey)
    }, { capture: true, signal: big.keys.signal })
    host.addEventListener('keydown', ev => {
      const i = big.els.indexOf(ev.target.closest?.('.big-part'))
      const p = parts[i]
      if (p?.view && !p.locked && cross(i, p.view, ev)) (ev.preventDefault(), ev.stopPropagation())
    }, { capture: true, signal: big.keys.signal })
    for (const p of parts) {
      const el = document.createElement('div')
      el.className = 'big-part'
      el.style.minHeight = `${Math.round(p.orig.length * big.ratio)}px`
      host.append(el)
      big.els.push(el)
    }
    this.big = big
    this.props?.setDisabled(big.locked)
    big.mount(0)
    big.els.forEach(el => big.observer.observe(el))
    this.status('')
  }
  // The note's body as it would be saved: each part's text (merged where edited
  // since the last save), with the separators of the file between them.
  bigCurrent() {
    const big = this.big
    if (big.locked) return null
    const edited = []
    let body = ''
    for (const p of big.parts) {
      let text = p.orig
      if (p.dirty && p.view) {
        const now = fromEditor(p.crepe.getMarkdown())
        text = aligned(p.orig, p.base) ? merge(p.orig, p.base, now) : now
        edited.push([p, text, now, p.ver])
      }
      if (text !== '') body += (body === '' ? '' : p.sep) + text
    }
    return { text: `${this.front}${body}\n`, body, now: null, parts: edited }
  }
  dropBig() {
    const big = this.big
    if (!big) return
    this.big = null
    big.observer.disconnect()
    big.keys.abort()
    big.parts.forEach(p => p.crepe?.destroy())
  }
  dropPdf() {
    this.pdf?.then(d => d?.destroy())
    this.pdf = null
    this.pdfUnsaved = null
    this.csv = null // a CSV table is dropped with the other viewers
  }

  async open(path) {
    if (!isNote(path)) return this.view(path)
    const r = await fetch(`/api/note?path=${encodeURIComponent(path)}`)
    if (!r.ok) return void this.banner(`Cannot open ${path}: ${(await r.json()).error}`)
    const { text, mtimeMs } = await r.json()
    if (this.crepe) await this.crepe.destroy()
    this.crepe = null
    this.dropPdf()
    this.dropBig()
    const host = this.q('.editor')
    host.replaceChildren()
    this.q('.empty').hidden = true
    this.banner(null)
    const m = text.match(FRONT)
    const rest = m ? text.slice(m[0].length) : text
    const lead = rest.match(/^\s*/)[0] // blank lines after the frontmatter stay as they are
    const bodyMd = rest.slice(lead.length).replace(/\s+$/, '')
    Object.assign(this, { path, saved: text, mtimeMs, front: (m ? m[0] : '') + lead, body: bodyMd })
    // The fences must close their own line, or the block is not frontmatter to edit.
    this.showProps(Boolean(m), !m || /\n$/.test(m[0]) || rest === '')
    if (this.tabs.length === 0) ((this.tabs = [path]), (this.cur = 0))
    else this.tabs[this.cur] = path
    if (this.index === active) renderTabs()
    this.reveal(path)
    emit('open', { desk: this, path })
    if (this.index === active) syncUrl()
    remember()
    if (text.length > BIG) return this.showBig(bodyMd)

    const crepe = new Crepe({
      root: host,
      defaultValue: toEditor(bodyMd),
      features: { [Crepe.Feature.AI]: false, [Crepe.Feature.TopBar]: false, [Crepe.Feature.Latex]: false },
      featureConfigs: {
        [Crepe.Feature.ImageBlock]: { onUpload: f => keepImage(this, f) },
        [Crepe.Feature.BlockEdit]: { buildMenu: b => b.getGroup('advanced').addItem('toc', { label: 'Table of contents', icon: TOC_ICON, onRun: insertToc }) },
      },
    })
    crepe.editor.config(ctx => {
      ctx.update(remarkStringifyOptionsCtx, prev => ({ ...prev, bullet: '-', rule: '-' }))
      ctx.update(uploadConfig.key, prev => ({ ...prev, getInsertPos: (_ev, c, pos) => besideBlock(c.get(editorViewCtx).state.doc, pos) }))
    })
    crepe.editor.use(obsidian).use(toc)
    await crepe.create()
    this.crepe = crepe
    this.props?.setDisabled(false)
    this.base = fromEditor(crepe.getMarkdown())
    // Saving keeps every untouched block byte for byte; that needs the editor's
    // view to line up block by block with the file, else open read-only.
    if (!aligned(bodyMd, this.base)) {
      crepe.setReadonly(true)
      this.props?.setDisabled(true)
      this.banner('Read-only: saving from here could change parts of this note you did not edit.', [
        ['Edit anyway', () => {
          crepe.setReadonly(false)
          this.props?.setDisabled(false)
          this.banner(null)
        }],
      ])
    }
    crepe.on(api => api.markdownUpdated(() => (this.schedule(), this.fitTablesSoon())))
    requestAnimationFrame(() => this.fitTables())
    this.status('')
  }

  // Images, PDFs and HTML pages: shown, not edited. They reload when they
  // change on disk, like notes. HTML runs sandboxed (see the server).
  async view(path) {
    const { notes } = await (await fetch(`/api/changes?p=${encodeURIComponent(path)}`)).json()
    if (notes[path] === null) return void this.banner(`Cannot open ${path}: it is not there.`)
    if (this.crepe) await this.crepe.destroy()
    this.crepe = null
    this.dropPdf()
    this.dropBig()
    const host = this.q('.editor')
    this.q('.empty').hidden = true
    this.banner(null)
    Object.assign(this, { path, saved: '', mtimeMs: notes[path], front: '', body: '', base: '' })
    this.showProps(false)
    const src = `/api/file?path=${encodeURIComponent(path)}&v=${notes[path]}`
    const box = document.createElement('div')
    box.className = 'viewer'
    if (IMAGE.test(path)) {
      const img = document.createElement('img')
      img.src = src
      img.alt = title(path)
      box.append(img)
    } else if (/\.pdf$/i.test(path)) {
      this.pdf = showPdf(box, src, this)
    } else if (/\.csv$/i.test(path)) {
      // The file's own bytes: a byte order mark is kept and anything not UTF-8 is refused.
      const bytes = await (await fetch(src)).arrayBuffer()
      let text = null
      try { text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes) } catch {}
      const doc = parseCsv(text ?? '')
      const why = bytes.byteLength > 2e6 ? 'This file is over 2 MB: shown read-only.' : text === null ? 'This file is not UTF-8 text: shown read-only, so it is not rewritten.' : doc.broken ? 'A quote in this file is never closed: shown read-only, so it is not rewritten.' : ''
      if (this.path !== path) return
      this.saved = text ?? ''
      this.csv = why ? null : showCsv(box, doc, { save: () => this.schedule() })
      if (why) showCsv(box, doc, { readOnly: true, notice: why })
    } else if (/\.base$/i.test(path)) {
      showBase(box, src, path, (p, tab) => (tab ? this.openInNewTab(p) : this.go(p))).catch(e => this.status(e.message))
    } else {
      const frame = document.createElement('iframe')
      frame.src = src
      frame.title = title(path)
      frame.setAttribute('sandbox', 'allow-scripts allow-popups allow-forms')
      box.classList.add('frame')
      box.append(frame)
    }
    host.replaceChildren(box)
    if (this.tabs.length === 0) ((this.tabs = [path]), (this.cur = 0))
    else this.tabs[this.cur] = path
    if (this.index === active) renderTabs()
    this.reveal(path)
    emit('open', { desk: this, path })
    if (this.index === active) syncUrl()
    remember()
    this.fitTables()
    this.status('')
  }

  // The note's properties as fields above it. Reopening the same note with the
  // same block (a save elsewhere, a change on disk) keeps the form and its focus.
  showProps(on, ended = true) {
    const box = this.q('.props')
    if (!on) return void ((box.hidden = true), box.replaceChildren(), (box.dataset.for = ''), (this.props = null))
    const key = `${this.path}\n${this.front}`
    if (box.dataset.for === key && this.props) return
    box.hidden = false
    // Disabled until the editor is up: a save needs it.
    this.props = propsForm(box, {
      get: () => this.front,
      set: front => ((this.front = front), (box.dataset.for = `${this.path}\n${front}`), this.schedule()),
      ended,
    })
    box.dataset.for = key
    if (!this.crepe && !(this.big && !this.big.locked)) this.props.setDisabled(true)
  }

  current() {
    if (this.csv) return { text: this.csv.text(), body: '', now: '' }
    if (this.big) return this.bigCurrent()
    if (!this.crepe) return null
    const now = fromEditor(this.crepe.getMarkdown())
    const body = aligned(this.body, this.base) ? merge(this.body, this.base, now) : now
    return { text: `${this.front}${body}\n`, body, now }
  }
  // Tables fit the page width. Left alone, a table with one long column
  // squeezes the short ones to a letter per line; so each column gets a
  // minimum width from its own content (its longest word, up to its natural
  // width, never more than a third of the table) and the long columns share
  // the rest. Done with a style rule per table: the editor redraws its own
  // DOM, so nothing is set on the table itself.
  fitTablesSoon() {
    clearTimeout(this.fitTimer)
    this.fitTimer = setTimeout(() => this.fitTables(), 400)
  }
  fitTables() {
    const root = this.q('.editor .ProseMirror')
    if (!this.tableStyle) {
      this.tableStyle = document.createElement('style')
      document.head.append(this.tableStyle)
    }
    // Measure without the previous rules: a cell tightened by the last fit
    // would otherwise report the tight padding, and the new widths come out short.
    this.tableStyle.textContent = ''
    if (!root || this.big) return // the rules below assume one editor
    const side = this.index === -1 ? '.right' : '.main'
    const scope = `.desk[data-vault="${CSS.escape(this.vault)}"] > ${side} .ProseMirror`
    const ctx = (Desk.measure ??= document.createElement('canvas').getContext('2d'))
    const rules = []
    ;[...root.children].forEach((block, i) => {
      const table = block.querySelector?.('table:not(.drag-preview table)')
      if (!table) return
      const rows = [...table.rows]
      const cols = Math.max(0, ...rows.map(r => r.cells.length))
      const avail = (table.parentElement?.clientWidth || root.clientWidth) - 2
      if (!cols || avail <= 0) return
      const want = []
      const words = []
      const plains = []
      const ink = []
      let pad = 0
      for (let j = 0; j < cols; j++) {
        let natural = 0
        let word = 0
        let plainMax = 0
        let total = 0
        for (const r of rows) {
          const cell = r.cells[j]
          if (!cell) continue
          const cs = getComputedStyle(cell)
          // cs.font can be empty (a font-variant the shorthand cannot express): build it.
          ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`
          pad = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + 2
          const text = cellText(cell)
          for (const line of text.split('\n')) natural = Math.max(natural, ctx.measureText(line).width + pad)
          total += ctx.measureText(text).width
          // Words, dates and figures stay whole; long links, paths and code wrap.
          for (const w of text.split(/\s+/)) {
            const plain = /^[\p{L}'’]+[.,;:!?)]*$/u.test(w)
            const x = ctx.measureText(w).width
            word = Math.max(word, (plain || x <= 100 ? x : 70) + pad)
            if (plain) plainMax = Math.max(plainMax, x)
          }
        }
        words.push(Math.min(Math.ceil(word) + 4, 160))
        plains.push(Math.ceil(plainMax))
        want.push(Math.min(natural, avail * 0.7))
        ink.push(total)
      }
      // Too narrow for one word per column: first try tighter cells; if that is
      // still too wide (a split side, a phone), stack the table, one card per
      // row, each value under its column's name.
      const T = `${scope} > :nth-child(${i + 1}) table`
      const sum = a => a.reduce((x, y) => x + y, 0)
      const TIGHT = 14 // 6 px each side, plus the border
      if (sum(words) > avail && pad > TIGHT && sum(words) - cols * (pad - TIGHT) <= avail) {
        for (let j = 0; j < cols; j++) {
          words[j] -= pad - TIGHT
          want[j] -= pad - TIGHT
        }
        rules.push(`${T} td, ${T} th { padding-left: 6px !important; padding-right: 6px !important; }`)
      }
      if (sum(words) > avail) {
        const head = [...(rows[0]?.cells ?? [])].map(c => cellText(c).trim())
        rules.push(`${T}, ${T} tbody, ${T} tr, ${T} td { display: block !important; width: 100% !important; min-width: 0 !important; }`)
        rules.push(`${T} tr:has(> th) { display: none !important; }`)
        rules.push(`${T} tr { border-top: 1px solid var(--line); padding: 6px 0 8px; }`)
        rules.push(`${T} td { border: 0 !important; padding: 2px 10px !important; }`)
        head.forEach((h, j) => {
          if (h) rules.push(`${T} td:nth-child(${j + 1})::before { content: ${JSON.stringify(h)}; display: block; margin-top: 4px; font-size: 10px; letter-spacing: .1em; text-transform: uppercase; color: var(--sub); }`)
        })
        return
      }
      // The column with most text keeps at least 45% of the width (or what it
      // needs): the others give up room, first with tighter cells, then down
      // to their longest plain word (links, paths and code wrap; words never).
      const main = ink.indexOf(Math.max(...ink))
      const target = Math.min(want[main], avail * 0.45)
      const others = () => sum(words) - words[main]
      if (cols > 1 && avail - others() < target) {
        if (pad > TIGHT && !rules.some(r => r.startsWith(`${T} td, ${T} th { padding`))) {
          for (let j = 0; j < cols; j++) (words[j] -= pad - TIGHT), (want[j] -= pad - TIGHT)
          rules.push(`${T} td, ${T} th { padding-left: 6px !important; padding-right: 6px !important; }`)
        }
        const room = avail - Math.max(words[main], target)
        if (others() > room) {
          const f = room / others()
          for (let j = 0; j < cols; j++) if (j !== main) words[j] = Math.max(plains[j] + Math.min(pad, TIGHT) + 4, 40, Math.floor(words[j] * f))
        }
      }
      // Each column starts at its longest word; the room left goes to the columns
      // with more text, never past what their longest line needs.
      const width = [...words]
      let extra = avail - words.reduce((a, b) => a + b, 0)
      for (let round = 0; round < 4 && extra > 1; round++) {
        const open = width.map((w, j) => (want[j] - w > 1 ? j : -1)).filter(j => j >= 0)
        const weight = open.reduce((a, j) => a + ink[j], 0)
        if (!open.length || !weight) break
        let given = 0
        for (const j of open) {
          const add = Math.min(want[j] - width[j], (extra * ink[j]) / weight)
          width[j] += add
          given += add
        }
        extra -= given
      }
      width.forEach((w, j) => {
        const px = Math.floor(w)
        rules.push(`${scope} > :nth-child(${i + 1}) tr > :nth-child(${j + 1}) { min-width: ${px}px !important; }`)
      })
    })
    this.tableStyle.textContent = rules.join('\n')
  }
  schedule() {
    clearTimeout(this.timer)
    this.status('') // typing shows nothing: the save follows on its own
    this.timer = setTimeout(() => this.save(), 900)
  }
  // Before leaving a file: its pending save is sent, and one already on the
  // way is waited for, so it cannot land after the next file is open.
  async flush() {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
      await this.save()
    }
    await this.inflight?.catch(() => {}) // its own failure was already shown
  }
  async save() {
    this.timer = null
    // One save at a time: a second one waits for the first, so it carries the
    // file's new date (a large note can take longer than the pause to save).
    if (this.inflight) await this.inflight.catch(() => {})
    if (this.timer) return // a newer edit scheduled its own save meanwhile
    const run = this.write()
    this.inflight = run
    try {
      await run
    } finally {
      if (this.inflight === run) this.inflight = null
    }
  }
  async write() {
    const path = this.path
    const cur = this.current()
    if (cur === null || cur.text === this.saved) return this.status('')
    const { text, body, now, parts } = cur
    this.status('saving')
    this.saving = true
    let r
    let j
    try {
      r = await fetch('/api/note', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ path: this.path, text, mtimeMs: this.mtimeMs }),
      })
      j = await r.json()
    } catch (err) {
      // No answer (the server stopped, or refused a body too large): say so, and
      // the edits stay in the page for the next save.
      if (this.path === path) ((this.status('not saved')), this.banner(`Save failed: ${err.message}`))
      return
    } finally {
      this.saving = false
    }
    if (this.path !== path) return // another file is open now: nothing here is about it
    if (r.status === 409) {
      this.status('not saved')
      this.banner('This note changed on disk since you opened it. Your edits are not saved.', [
        ['Reload from disk', () => this.open(this.path)],
        ['Overwrite', async () => {
          this.mtimeMs = j.mtimeMs
          this.banner(null)
          await this.save()
        }],
      ])
      return
    }
    if (!r.ok) return void this.banner(`Save failed: ${j.error}`)
    Object.assign(this, { saved: text, mtimeMs: j.mtimeMs, body, base: now })
    // A large note: each part saved is the new start for its next merge; one
    // edited again while this save was on the way stays to be saved.
    for (const [p, ptext, pnow, ver] of parts ?? []) {
      p.orig = ptext
      p.base = pnow
      if (p.ver === ver) p.dirty = false
    }
    this.status('saved')
    emit('save', { desk: this, path: this.path })
  }
}

function resolve(inner, from) {
  const target = inner.split('|')[0].split('#')[0].trim()
  if (target === '') return from
  const t = target.toLowerCase().replace(/\.md$/, '')
  if (t.includes('/')) {
    for (const p of state.byName.values()) if (p.toLowerCase().replace(/\.md$/, '').endsWith(t)) return p
  }
  return state.byName.get(t.split('/').pop()) ?? null
}

function syncUrl() {
  const d = desks[active]
  updatePath(0)
  const url = d.path ? `/?p=${encodeURIComponent(d.path)}` : `/?d=${encodeURIComponent(d.vault)}`
  history.replaceState(null, '', url)
  // The tab always carries the root folder's name, so several Navetas open
  // side by side are told apart at a glance.
  document.title = rootName
}

// The desks form a circle: past the last comes the first. Only the desk that
// leaves and the one that arrives move, each by one screen width.
function show(i, dir = 0, animate = true) {
  const n = desks.length
  const next = ((i % n) + n) % n
  const prev = active
  active = next
  desks[next].wake()
  if (dir === 0) dir = next === prev ? 0 : ((next - prev + n) % n) <= n / 2 ? 1 : -1
  document.body.classList.remove('side-shown')
  desks.forEach((d, k) => {
    d.el.classList.remove('side-open')
    d.el.classList.toggle('current', k === next)
    if (k !== next && k !== prev) d.el.style.transform = ''
  })
  const inEl = desks[next].el
  const outEl = desks[prev].el
  if (animate && dir !== 0 && prev !== next) {
    inEl.style.transition = 'none'
    inEl.style.transform = `translateX(${dir * 100}%)`
    void inEl.offsetWidth
    inEl.style.transition = ''
    inEl.style.transform = 'translateX(0)'
    outEl.style.transform = `translateX(${-dir * 100}%)`
    outEl.classList.add('leaving')
    setTimeout(() => {
      outEl.classList.remove('leaving')
      if (desks[active].el !== outEl) outEl.style.transform = ''
    }, 300)
  } else {
    // In place at once: a desk sliding in on load sweeps its edge under a still
    // pointer, and that opens the sidebar.
    inEl.style.transition = 'none'
    inEl.style.transform = 'translateX(0)'
    void inEl.offsetWidth
    inEl.style.transition = ''
  }
  document.body.dataset.desk = desks[next].vault // lets custom.css style the top bar per desk
  document.body.classList.toggle('split-shown', !!desks[next].right)
  rollVisor(desks[next], animate ? dir : 0)
  renderTabs()
  syncUrl()
  remember()
  emit('desk', { desk: desks[next], index: next })
}

// --- the path bar: centred at the top, always above the page. It reads
// VAULT / folder / note. The vault part slides in from the side you moved to.
// It only shows where you are; the sidebar opens from the left edge. The look of each desk is
// set in naveta.config.json: ask Claude to change it (see CUSTOMIZE.md).
function buildVisor() {
  const v = $('visor')
  v.innerHTML = '<span class="vw"></span><span class="sep s1">/</span><span class="f"></span><span class="sep s2">/</span><span class="n"></span>'
  updatePath(0)
}
function styleVisor(d) {
  if (desks[active] === d && $('visor').firstChild) updatePath(0, true)
}
function updatePath(dir, relabel = false) {
  const d = desks[active]
  const v = $('visor')
  if (!d || !v.firstChild) return
  v.style.setProperty('--t', d.theme.visor)
  v.style.setProperty('--vf', d.theme.font)
  v.dataset.shape = d.theme.shape
  const vw = v.querySelector('.vw')
  const old = vw.querySelector('.v:last-child')
  if (dir || !old || old.textContent !== d.label || relabel) {
    const nu = document.createElement('span')
    nu.className = 'v'
    nu.textContent = d.label
    vw.append(nu)
    if (dir && old) {
      nu.style.transition = 'none'
      nu.style.transform = `translateX(${dir * 8}px)`
      nu.style.opacity = '0'
      void nu.offsetWidth
      nu.style.transition = ''
      nu.style.transform = 'none'
      nu.style.opacity = '1'
      old.style.transition = 'transform .35s, opacity .12s'
      old.style.transform = `translateX(${-dir * 8}px)`
      old.style.opacity = '0'
      setTimeout(() => old.remove(), 360)
    } else if (old) {
      old.remove()
    }
    // The box takes the new name's width at once, as the desk changes: the new
    // name is never cut and nothing resizes later. The old name fades out
    // in a blink. Fixed only while the names slide; then back to auto, so
    // a late font or a desk's own font never leaves the name cut.
    const cs = getComputedStyle(nu)
    vw.style.width = `${Math.ceil(nu.getBoundingClientRect().width + parseFloat(cs.marginRight || 0))}px`
    clearTimeout(vw.free)
    vw.free = setTimeout(() => (vw.style.width = ''), 400)
  }
  const parts = d.path ? d.path.replace(/\.md$/i, '').split('/') : [d.vault]
  const folder = parts.length > 2 ? parts[parts.length - 2] : ''
  const note = d.path ? parts[parts.length - 1] : ''
  v.querySelector('.f').textContent = folder
  v.querySelector('.n').textContent = note
  v.querySelector('.f').hidden = !folder
  v.querySelector('.n').hidden = !note
  v.querySelector('.s1').hidden = !folder && !note
  v.querySelector('.s2').hidden = !folder || !note
}
function rollVisor(_d, dir) {
  updatePath(dir)
}

// Two-finger horizontal swipe anywhere switches desk, unless the pointer is over
// something that itself scrolls sideways (a wide table or code block).
function scrollsSideways(el, dx) {
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 1) {
      const ov = getComputedStyle(n).overflowX
      if (ov === 'auto' || ov === 'scroll') {
        if (dx > 0 && n.scrollLeft + n.clientWidth < n.scrollWidth - 1) return true
        if (dx < 0 && n.scrollLeft > 0) return true
      }
    }
  }
  return false
}
{
  // One gesture moves one desk, and a light swipe is enough. After a move the
  // trackpad's momentum (sideways events that keep shrinking) is swallowed; the
  // lock lifts as soon as those events pause, change direction, or grow again,
  // which is a new swipe starting. Vertical scrolling never touches the lock.
  const THRESHOLD = 30
  let acc = 0
  let locked = false
  let last = 0
  let lockedDir = 0
  let quiet = null
  const unlock = () => {
    locked = false
    acc = 0
  }
  window.addEventListener(
    'wheel',
    ev => {
      // Pinch on a trackpad arrives as a wheel event with Ctrl held: no zoom.
      if (ev.ctrlKey) return void ev.preventDefault()
      if (Math.abs(ev.deltaX) <= Math.abs(ev.deltaY)) return
      const mag = Math.abs(ev.deltaX)
      const dir = Math.sign(ev.deltaX)
      // A new swipe: the other way, or rising again after the momentum has
      // almost died out (a swipe that is still speeding up is the same swipe).
      if (locked && (dir !== lockedDir || (last < 4 && mag >= 4 && mag > last * 1.5))) unlock()
      last = mag
      if (locked) {
        ev.preventDefault()
        clearTimeout(quiet)
        quiet = setTimeout(unlock, 90)
        return
      }
      if (scrollsSideways(ev.target, ev.deltaX)) return
      ev.preventDefault() // also keeps the browser from going back/forward
      clearTimeout(quiet)
      quiet = setTimeout(() => (acc = 0), 150) // a pause starts a fresh swipe
      if (Math.sign(acc) !== dir) acc = 0
      acc += ev.deltaX
      if (Math.abs(acc) > THRESHOLD) {
        show(active + dir, dir) // a circle: from the first, back goes to the last
        acc = 0
        locked = true
        lockedDir = dir
        clearTimeout(quiet)
        quiet = setTimeout(unlock, 90)
      }
    },
    { passive: false },
  )
}

// No zoom: keyboard shortcuts and Safari-style gestures are ignored too.
window.addEventListener('keydown', ev => {
  if ((ev.metaKey || ev.ctrlKey) && ['+', '=', '-', '_', '0'].includes(ev.key)) ev.preventDefault()
})
for (const g of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(g, ev => ev.preventDefault())
// Nothing but show() may move the desks: undo any sideways scroll (focus, find,
// a drag that nears the window's edge and scrolls the desks' own frame).
document.addEventListener(
  'scroll',
  ev => {
    if (document.scrollingElement.scrollLeft !== 0) document.scrollingElement.scrollLeft = 0
    if (document.body.scrollLeft !== 0) document.body.scrollLeft = 0
    if (ev.target.id === 'track' && ev.target.scrollLeft !== 0) ev.target.scrollLeft = 0
  },
  true,
)

// Quick search over every note of every desk (Cmd+Option+K): type, arrows, Enter.
function openSwitcher() {
  if (document.querySelector('.switcher')) return
  const o = overlay(`<input type="text" placeholder="Find a note in any vault"><div class="results"></div>
    <div class="hint">↑↓ to choose · Enter to open · Esc to close</div>`)
  o.querySelector('.modal').classList.add('switcher')
  const input = o.querySelector('input')
  const list = o.querySelector('.results')
  let hits = []
  let sel = 0
  const close = () => o.remove()
  const draw = () => {
    const q = input.value.trim().toLowerCase()
    const all = [...state.byName.entries()]
    const score = ([name, path]) =>
      q === '' ? (path.startsWith(`${desks[active].vault}/`) ? 0 : 1)
        : name.startsWith(q) ? 0 : name.includes(q) ? 1 : path.toLowerCase().includes(q) ? 2 : 9
    hits = all.map(e => [score(e), e]).filter(([sc]) => sc < 9).sort((a, b) => a[0] - b[0] || a[1][0].localeCompare(b[1][0])).slice(0, 12).map(x => x[1])
    sel = Math.min(sel, Math.max(0, hits.length - 1))
    list.replaceChildren(...hits.map(([, path], k) => {
      const row = document.createElement('button')
      row.className = k === sel ? 'hit on' : 'hit'
      const vault = path.split('/')[0]
      const desk = desks.find(x => x.vault === vault)
      row.innerHTML = '<span class="n"></span><span class="v"></span>'
      row.querySelector('.n').textContent = title(path)
      row.querySelector('.v').textContent = desk?.label ?? vault
      row.querySelector('.v').style.color = desk?.theme.tone ?? ''
      row.onclick = () => pick(k)
      return row
    }))
  }
  const pick = k => {
    const path = hits[k]?.[1]
    if (!path) return
    close()
    desks[active].go(path) // moves to the note's own desk when it lives elsewhere
  }
  input.oninput = () => ((sel = 0), draw())
  input.onkeydown = ev => {
    if (ev.key === 'ArrowDown') ((sel = Math.min(sel + 1, hits.length - 1)), draw(), ev.preventDefault())
    if (ev.key === 'ArrowUp') ((sel = Math.max(sel - 1, 0)), draw(), ev.preventDefault())
    if (ev.key === 'Enter') pick(sel)
    if (ev.key === 'Escape') close()
  }
  o.onclick = ev => ev.target === o && close()
  draw()
  input.focus()
}

// Search inside notes (Cmd+Option+S): every vault, case and accents ignored.
// Each note found shows up to three lines with the words marked; choosing one
// opens the note, scrolls to that line and marks the words for a moment.
const fold = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
// Where the words are in a text, as [start, end] in the text as written.
function wordRanges(text, words) {
  let folded = ''
  const at = []
  for (let i = 0; i < text.length; i++) {
    const f = fold(text[i])
    for (const ch of f) (folded += ch), at.push(i)
  }
  at.push(text.length)
  const out = []
  for (const w of words) {
    for (let k = folded.indexOf(w); k !== -1; k = folded.indexOf(w, k + w.length)) out.push([at[k], at[k + w.length - 1] + 1])
  }
  return out.sort((a, b) => a[0] - b[0])
}
const searchWords = q => [...new Set(fold(q).split(/\s+/).filter(Boolean))]

function openSearch() {
  if (document.querySelector('.switcher')) return
  const o = overlay(`<input type="text" placeholder="Search inside the notes of every vault"><div class="results"></div>
    <div class="hint">↑↓ to choose · Enter to open · Esc to close</div>`)
  o.querySelector('.modal').classList.add('switcher', 'finder')
  const input = o.querySelector('input')
  const list = o.querySelector('.results')
  let rows = [] // { path, line, text }
  let sel = 0
  let asked = 0
  const close = () => o.remove()
  const mark = (el, text, words) => {
    let from = 0
    for (const [a, b] of wordRanges(text, words)) {
      if (a < from) continue
      el.append(text.slice(from, a), Object.assign(document.createElement('mark'), { textContent: text.slice(a, b) }))
      from = b
    }
    el.append(text.slice(from))
  }
  const draw = (hits, words) => {
    rows = []
    sel = 0
    const parts = []
    for (const h of hits) {
      const vault = h.path.split('/')[0]
      const desk = desks.find(x => x.vault === vault)
      const head = document.createElement('div')
      head.className = 'found'
      head.innerHTML = '<span class="n"></span><span class="v"></span>'
      head.querySelector('.n').textContent = title(h.path)
      head.querySelector('.v').textContent = desk?.label ?? vault
      head.querySelector('.v').style.color = desk?.theme.tone ?? ''
      parts.push(head)
      for (const l of h.lines.length ? h.lines : [{ line: 0, text: '' }]) {
        const k = rows.push({ path: h.path, line: l.line, text: l.text }) - 1
        const row = document.createElement('button')
        row.className = 'hit line'
        // Long lines: start a little before the first word.
        let text = l.text
          .replace(/^\s*(#{1,6}\s|[-*+]\s(\[.\]\s)?|>\s?|\d+\.\s)/, '')
          .replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1')
          .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
          .replace(/\*\*|__|`/g, '')
        const first = wordRanges(text, words)[0]?.[0] ?? 0
        if (first > 60) text = `…${text.slice(first - 40)}`
        mark(row, text || title(h.path), words)
        row.onclick = () => pick(k)
        parts.push(row)
      }
    }
    if (!hits.length && input.value.trim()) parts.push(Object.assign(document.createElement('div'), { className: 'none', textContent: 'Not found in any note' }))
    list.replaceChildren(...parts)
    choose(0)
  }
  const choose = k => {
    const all = list.querySelectorAll('.hit')
    sel = Math.max(0, Math.min(k, all.length - 1))
    all.forEach((r, i) => r.classList.toggle('on', i === sel))
    all[sel]?.scrollIntoView({ block: 'nearest' })
  }
  const pick = async k => {
    const r = rows[k]
    if (!r) return
    close()
    await desks[active].go(r.path)
    showFound(r, searchWords(input.value))
  }
  let timer = 0
  input.oninput = () => {
    clearTimeout(timer)
    timer = setTimeout(async () => {
      const q = input.value.trim()
      const n = ++asked
      const hits = q ? await (await fetch(`/api/search?q=${encodeURIComponent(q)}`)).json() : []
      if (n === asked) draw(hits, searchWords(q))
    }, 120)
  }
  input.onkeydown = ev => {
    if (ev.key === 'ArrowDown') (choose(sel + 1), ev.preventDefault())
    if (ev.key === 'ArrowUp') (choose(sel - 1), ev.preventDefault())
    if (ev.key === 'Enter') pick(sel)
    if (ev.key === 'Escape') close()
  }
  o.onclick = ev => ev.target === o && close()
  input.focus()
}

// After a search: bring the found line into view and mark the words in it.
async function showFound({ path, text }, words) {
  const desk = desks.find(d => path.startsWith(`${d.vault}/`))
  let dom = null
  for (let i = 0; i < 40 && !dom; i++) {
    if (desk?.path === path && desk.crepe) dom = desk.crepe.editor.ctx.get(editorViewCtx).dom
    // A large note: the part with that line, drawn first.
    else if (desk?.path === path && desk.big) dom = (await desk.big.find(md => md.includes(text.trim()))) ?? desk.q('.editor')
    else await new Promise(r => setTimeout(r, 50))
  }
  if (!dom) return
  // The block that best matches the line found (the file has Markdown marks, the page does not).
  const tokens = fold(text).split(/[^\p{L}\p{N}]+/u).filter(t => t.length > 2)
  let best = null
  let top = 0
  for (const b of dom.querySelectorAll('p, h1, h2, h3, h4, h5, h6, td, th, pre')) {
    const t = fold(b.textContent)
    const n = tokens.filter(x => t.includes(x)).length + (words.every(w => t.includes(w)) ? 0.5 : 0)
    if (n > top) ((top = n), (best = b))
  }
  if (!best) return
  best.scrollIntoView({ block: 'center' })
  if (!window.Highlight || !CSS.highlights) return
  const found = []
  const walker = document.createTreeWalker(best, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    for (const [a, b] of wordRanges(n.data, words)) {
      const r = new Range()
      r.setStart(n, a)
      r.setEnd(n, b)
      found.push(r)
    }
  }
  CSS.highlights.set('naveta-found', new Highlight(...found))
  setTimeout(() => CSS.highlights.delete('naveta-found'), 4000)
}

// Shortcuts. Claude's own menus already use Cmd+K (command palette) and Cmd+\
// (close pane), so ours live under Cmd+Option, which Claude leaves free:
// Ctrl+1..9 open the tabs of the desk in view, left to right (Ctrl+9 the last).
// Ctrl, because the Claude app keeps Cmd+number for itself; Cmd+number still
// works in a plain browser. Cmd+Option+Left/Right previous/next tab; Cmd+Option+W close
// the tab; Cmd+Option+K find a note; Cmd+Option+S search inside notes; Cmd+Option+N new note and Cmd+Option+F new
// folder, in the folder of the note you are on. Desks change with the swipe.
// Undo and redo: Ctrl+Z, and Ctrl+Shift+Z or Ctrl+Y, in the note you are typing
// in (else the one in view). The Claude app may keep Cmd+Z for itself; where
// Cmd+Z reaches the editor it works as usual and this stays out of the way.
function editorInUse() {
  const panes = desks.flatMap(d => [d, d.right]).filter(p => p?.crepe)
  const typing = panes.find(p => p.crepe.editor.ctx.get(editorViewCtx).dom.contains(document.activeElement))
  return typing ?? (desks[active].crepe ? desks[active] : null)
}
window.addEventListener('keydown', ev => {
  if (!(ev.metaKey || ev.ctrlKey)) return
  if (!ev.altKey && !ev.defaultPrevented && (ev.code === 'KeyZ' || ev.code === 'KeyY')) {
    if (document.activeElement?.closest?.('.props')) return // a field's own undo
    const pane = editorInUse()
    // A large note in view, focus elsewhere: undo goes through its parts in edit order.
    if (!pane && desks[active].big) return void (ev.preventDefault(), desks[active].big.step(ev.code === 'KeyY' || ev.shiftKey))
    if (!pane) return
    ev.preventDefault()
    const view = pane.crepe.editor.ctx.get(editorViewCtx)
    ;(ev.code === 'KeyY' || ev.shiftKey ? redo : undo)(view.state, view.dispatch)
    return
  }
  if (!ev.altKey && !ev.shiftKey && /^[1-9]$/.test(ev.key)) {
    const d = desks[active]
    if (d.tabs.length === 0) return
    ev.preventDefault()
    const n = Number(ev.key)
    d.switchTab(n === 9 ? d.tabs.length - 1 : Math.min(n, d.tabs.length) - 1) // instant: used many times a day
  } else if (ev.altKey && (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft')) {
    const d = desks[active]
    if (d.tabs.length < 2) return
    ev.preventDefault()
    const n = d.tabs.length
    d.switchTab((d.cur + (ev.key === 'ArrowRight' ? 1 : -1) + n) % n)
  } else if (ev.altKey && ev.code === 'KeyW') {
    ev.preventDefault()
    desks[active].closeTab(desks[active].cur)
  } else if (ev.altKey && ev.code === 'KeyK') {
    ev.preventDefault()
    openSwitcher()
  } else if (ev.altKey && ev.code === 'KeyS') {
    ev.preventDefault()
    openSearch()
  } else if (ev.altKey && ev.code === 'KeyN') {
    ev.preventDefault()
    desks[active].newItem('note')
  } else if (ev.altKey && ev.code === 'KeyF') {
    ev.preventDefault()
    desks[active].newItem('folder')
  }
})

localStorage.removeItem('pinned') // the sidebar is no longer pinned by a shortcut
window.addEventListener('beforeunload', () => desks.forEach(d => (void d.flush(), void d.right?.flush())))
window.addEventListener('resize', () => desks.forEach(d => (d.fitTablesSoon(), d.right?.fitTablesSoon())))

// Diagnostic: which notes survive a round trip through the editor unchanged.
window.navetaCheck = async () => {
  const out = { ok: 0, changed: [] }
  const host = document.createElement('div')
  host.style.display = 'none'
  document.body.append(host)
  for (const path of [...state.byName.values()].filter(isNote)) {
    const { text } = await (await fetch(`/api/note?path=${encodeURIComponent(path)}`)).json()
    const m = text.match(FRONT)
    const rest = m ? text.slice(m[0].length) : text
    const bodyMd = rest.slice(rest.match(/^\s*/)[0].length).replace(/\s+$/, '')
    const c = new Crepe({ root: host, defaultValue: toEditor(bodyMd) })
    c.editor.config(ctx => ctx.update(remarkStringifyOptionsCtx, prev => ({ ...prev, bullet: '-', rule: '-' })))
    await c.create()
    const base = fromEditor(c.getMarkdown())
    await c.destroy()
    host.replaceChildren()
    if (aligned(bodyMd, base) && merge(bodyMd, base, base) === bodyMd) out.ok++
    else out.changed.push(path)
  }
  return out
}


// --- small UI helpers --------------------------------------------------------

// The sidebar stays open while a menu or a dialog is up; when the last one
// goes, it closes only if the pointer is no longer over it.
const sideBusy = () => !!document.querySelector('.ctx, .modal-back') || performance.now() - drag.at < 1000
// A note or folder dragged in the sidebar: its path, and when a drag last moved
// (a drag going on keeps the sidebar open; nothing to clear if its end is lost).
const DRAG = 'application/x-naveta-path'
const drag = { path: null, at: -Infinity }
document.addEventListener('dragover', () => (drag.at = performance.now()))
const pointer = { x: -1, y: -1 }
window.addEventListener('pointermove', ev => ((pointer.x = ev.clientX), (pointer.y = ev.clientY)), { passive: true })
new MutationObserver(() => {
  if (sideBusy()) return
  for (const d of desks) {
    if (!d.el.classList.contains('side-open') || document.body.classList.contains('pinned')) continue
    const at = document.elementFromPoint(pointer.x, pointer.y)
    if (!at || !d.q('.side').contains(at)) d.closeSide()
  }
}).observe(document.body, { childList: true })

async function api(url, payload) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
  const j = await r.json()
  if (!r.ok) throw new Error(j.error ?? 'failed')
  return j
}

function toast(text) {
  const t = document.createElement('div')
  t.className = 'toast'
  t.textContent = text
  document.body.append(t)
  setTimeout(() => t.remove(), 3200)
}

function overlay(html) {
  const o = document.createElement('div')
  o.className = 'modal-back'
  o.innerHTML = `<div class="modal">${html}</div>`
  document.body.append(o)
  return o
}

// A one-line text prompt; resolves with the text, or null when cancelled.
function ask(title, value = '', hint = '') {
  return new Promise(done => {
    const o = overlay(`<div class="label">${title}</div><input type="text"><div class="hint"></div>
      <div class="row"><button class="cancel">Cancel</button><button class="ok">OK</button></div>`)
    const input = o.querySelector('input')
    o.querySelector('.hint').textContent = hint
    input.value = value
    const end = v => {
      o.remove()
      done(v)
    }
    o.querySelector('.ok').onclick = () => end(input.value.trim() || null)
    o.querySelector('.cancel').onclick = () => end(null)
    o.onclick = ev => ev.target === o && end(null)
    input.onkeydown = ev => {
      if (ev.key === 'Enter') end(input.value.trim() || null)
      if (ev.key === 'Escape') end(null)
    }
    input.focus()
    input.select()
  })
}

function confirmBox(text) {
  return new Promise(done => {
    const o = overlay(`<div class="text"></div><div class="row"><button class="cancel">Cancel</button><button class="ok">Move to trash</button></div>`)
    o.querySelector('.text').textContent = text
    const end = v => {
      o.remove()
      done(v)
    }
    o.querySelector('.ok').onclick = () => end(true)
    o.querySelector('.cancel').onclick = () => end(false)
    o.onclick = ev => ev.target === o && end(false)
    o.querySelector('.ok').focus()
  })
}

// Right-click menu. items: [label, fn] or null for a divider.
// Right-click menu. items: [label, fn], [label, subItems] for a submenu, or null for a divider.
function menu(x, y, items, parent = null) {
  if (!parent) document.querySelectorAll('.ctx').forEach(m => m.remove())
  const m = document.createElement('div')
  m.className = parent ? 'ctx sub' : 'ctx'
  const closeAll = () => document.querySelectorAll('.ctx').forEach(c => c.remove())
  for (const it of items) {
    if (it === null) {
      m.append(document.createElement('hr'))
      continue
    }
    const b = document.createElement('button')
    b.textContent = it[0]
    if (Array.isArray(it[1])) {
      b.classList.add('has-sub')
      const open = () => {
        m.querySelectorAll('.ctx.sub').forEach(c => c.remove())
        document.querySelectorAll('.ctx.sub').forEach(c => c.remove())
        const r = b.getBoundingClientRect()
        menu(r.right - 4, r.top - 4, it[1], m)
      }
      b.onmouseenter = open
      b.onclick = open
    } else {
      b.onmouseenter = () => !parent && document.querySelectorAll('.ctx.sub').forEach(c => c.remove())
      b.onclick = () => {
        closeAll()
        it[1]()
      }
    }
    m.append(b)
  }
  document.body.append(m)
  const left = x + m.offsetWidth > innerWidth - 8 && parent ? parent.getBoundingClientRect().left - m.offsetWidth + 4 : Math.min(x, innerWidth - m.offsetWidth - 8)
  m.style.left = `${Math.max(8, left)}px`
  m.style.top = `${Math.max(8, Math.min(y, innerHeight - m.offsetHeight - 8))}px`
  if (!parent) setTimeout(() => window.addEventListener('pointerdown', function away(ev) {
    if ([...document.querySelectorAll('.ctx')].some(c => c.contains(ev.target))) return
    closeAll()
    window.removeEventListener('pointerdown', away)
  }))
}

// "Move to...": pick a folder of the same vault (type to filter, arrows, Enter).
function pickFolder(desk, path) {
  return new Promise(done => {
    const folders = [desk.vault]
    const walk = n => n.children?.forEach(c => c.children && (folders.push(c.path), walk(c)))
    walk(desk.node)
    const here = path.split('/').slice(0, -1).join('/')
    const o = overlay(`<div class="label">Move “${path.split('/').pop().replace(/\.md$/, '')}” to</div>
      <input type="text" placeholder="Type a folder"><div class="results"></div>
      <div class="hint">↑↓ to choose · Enter to move · Esc to cancel</div>`)
    o.querySelector('.modal').classList.add('switcher')
    const input = o.querySelector('input')
    const list = o.querySelector('.results')
    let hits = []
    let sel = 0
    const end = v => ((o.remove()), done(v))
    const draw = () => {
      const q = input.value.trim().toLowerCase()
      hits = folders.filter(f => f !== here && f !== path && !f.startsWith(`${path}/`) && f.toLowerCase().includes(q)).slice(0, 12)
      sel = Math.min(sel, Math.max(0, hits.length - 1))
      list.replaceChildren(...hits.map((f, k) => {
        const row = document.createElement('button')
        row.className = k === sel ? 'hit on' : 'hit'
        row.innerHTML = '<span class="n"></span>'
        row.querySelector('.n').textContent = f === desk.vault ? `${desk.label} (top)` : f.slice(desk.vault.length + 1)
        row.onclick = () => end(f)
        return row
      }))
    }
    input.oninput = () => ((sel = 0), draw())
    input.onkeydown = ev => {
      if (ev.key === 'ArrowDown') ((sel = Math.min(sel + 1, hits.length - 1)), draw(), ev.preventDefault())
      if (ev.key === 'ArrowUp') ((sel = Math.max(sel - 1, 0)), draw(), ev.preventDefault())
      if (ev.key === 'Enter' && hits[sel]) end(hits[sel])
      if (ev.key === 'Escape') end(null)
    }
    o.onclick = ev => ev.target === o && end(null)
    draw()
    input.focus()
  })
}

// --- the tab strip: the open notes of the desk in view, under the top bar.
// Shown only with two or more tabs. Click to switch, the cross or a middle
// click to close; Cmd+Option+Left/Right to move, Cmd+Option+W to close.
function renderTabs() {
  const strip = $('tabs')
  const d = desks[active]
  if (!strip || !d) return
  const show = d.tabs.length > 1
  strip.hidden = !show
  document.body.classList.toggle('has-tabs', show)
  if (!show) return strip.replaceChildren()
  strip.style.setProperty('--t', d.theme.tone)
  strip.replaceChildren(...d.tabs.map((path, i) => {
    const t = document.createElement('div')
    t.className = i === d.cur ? 'tab on' : 'tab'
    t.title = path.slice(d.vault.length + 1).replace(/\.md$/i, '')
    const name = document.createElement('button')
    name.className = 'nm'
    name.textContent = title(path)
    name.onclick = () => d.switchTab(i)
    const x = document.createElement('button')
    x.className = 'x'
    x.textContent = '×'
    x.title = 'Close tab: ⌘⌥W'
    x.onclick = () => d.closeTab(i)
    t.onauxclick = ev => ev.button === 1 && d.closeTab(i)
    t.append(name, x)
    return t
  }))
}

// --- extension hook: custom/custom.js gets window.naveta ------------------
// Events: 'desk' (a desk came into view), 'open' (a note opened), 'save'.
const listeners = {}
function emit(event, detail) {
  for (const fn of listeners[event] ?? []) {
    try {
      fn(detail)
    } catch (err) {
      console.error('naveta extension:', err)
    }
  }
}
window.naveta = {
  on: (event, fn) => ((listeners[event] ??= []).push(fn), window.naveta),
  get desks() {
    return desks
  },
  get active() {
    return desks[active]
  },
  show: i => show(i),
  toast,
}

// --- start -----------------------------------------------------------------

const [tree, cfg] = await Promise.all([
  fetch('/api/tree').then(r => r.json()),
  fetch('/api/config').then(r => r.json()),
])
const rootName = cfg.name || 'Naveta'
document.title = rootName
const index = n => (n.children ? n.children.forEach(index) : state.byName.set(n.name.toLowerCase(), n.path))
tree.forEach(index)
tree.forEach((v, i) => {
  const d = new Desk(i, v, cfg.vaults.find(c => c.name === v.name) ?? {})
  desks.push(d)
  $('track').append(d.el)
})
buildVisor()
const params = new URLSearchParams(location.search)
const startPath = params.get('p')
const startDesk = desks.findIndex(d => d.vault === (startPath?.split('/')[0] ?? params.get('d')))
active = startDesk !== -1 ? startDesk : Math.min(remembered.active ?? 0, desks.length - 1)
show(active, 0, false)
// A remembered note may have moved or gone since the last visit: follow it to
// the one file of that name left in its vault, or forget it.
const files = []
const collect = n => (n.children ? n.children.forEach(collect) : files.push(n.path))
tree.forEach(collect)
const current = p => {
  if (!p || files.includes(p)) return p ?? null
  const [vault] = p.split('/')
  const name = p.split('/').pop()
  const same = files.filter(f => f.startsWith(`${vault}/`) && f.split('/').pop() === name)
  return same.length === 1 ? same[0] : null
}
await Promise.all(
  desks.map(d => {
    const saved = remembered.tabs?.[d.vault]
    if (saved?.list?.length) {
      d.tabs = [...new Set(saved.list.map(current).filter(Boolean))]
      d.cur = Math.min(saved.cur ?? 0, Math.max(0, d.tabs.length - 1))
    }
    let p = startPath?.startsWith(`${d.vault}/`) ? startPath : (d.tabs[d.cur] ?? current(remembered.paths?.[d.vault]))
    if (p && d.tabs.length && !d.tabs.includes(p)) d.tabs[d.cur] = p
    else if (p && d.tabs.includes(p)) d.cur = d.tabs.indexOf(p)
    const right = current(saved?.right)
    // Only the desk in view opens now; the others wait until you go to them.
    if (d.index !== active) return void ((p || right) && (d.pending = { path: p, right }))
    return (p ? d.open(p).catch(() => {}) : Promise.resolve()).then(() => right && d.openRight(right).catch(() => {}))
  }),
)
syncUrl()
renderTabs()

// Live sync with the vaults on disk (Obsidian, Google Drive, the iPad, Claude):
// the server watches the folders and sends a message when something changed;
// then the page checks the folder tree and the open notes, redraws the tree when
// it changed and reloads a note that changed on disk unless you are editing it
// (then a banner asks). It also checks when the window comes back, and every 10 s
// walks the folders afresh in case a watcher missed something (network drives).
// The open notes are still checked every 1.5 s, as before the live channel.
let treeSig = null
let syncing = false
let again = false
async function refreshTree() {
  const fresh = await (await fetch('/api/tree')).json()
  state.byName.clear()
  fresh.forEach(index)
  for (const d of desks) {
    d.node = fresh.find(v => v.name === d.vault) ?? d.node
    if (d.q('.search').value.trim() === '') d.drawTree()
    else d.search()
  }
}
async function sync(fresh = false) {
  if (syncing) return void (again = true)
  syncing = true
  try {
    const open = desks.flatMap(d => [d.path, d.right?.path]).filter(Boolean)
    const qs = open.map(p => `p=${encodeURIComponent(p)}`).join('&')
    const { tree: sig, notes, desks: names } = await (await fetch(`/api/changes?${qs}${fresh ? '&fresh' : ''}`)).json()
    // A vault was added to the folder (or removed): save, then load the page
    // again with the new set of desks. Tabs and places are remembered.
    if (names && names.join('\n') !== desks.map(d => d.vault).join('\n')) {
      await Promise.all(desks.flatMap(d => [d.flush(), d.right?.flush()]))
      return void location.reload()
    }
    if (treeSig !== null && sig !== treeSig) await refreshTree()
    treeSig = sig
    for (const d of desks) {
      if (d.path && d.path in notes) await d.onDiskChange(notes[d.path])
      if (d.right?.path && d.right.path in notes) await d.right.onDiskChange(notes[d.right.path])
    }
  } catch {
    // server briefly unavailable: try again on the next tick
  } finally {
    syncing = false
    if (again) {
      again = false
      sync()
    }
  }
}
const events = new EventSource('/api/events') // reconnects by itself
events.onopen = () => sync()
events.onmessage = () => sync()
setInterval(sync, 1500) // cheap now: the server answers from memory and a few stats
setInterval(() => document.visibilityState === 'visible' && sync(true), 10000)
window.addEventListener('focus', () => sync(true))
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && sync(true))
sync()

// Your own additions, if any (custom/custom.js); missing is fine.
import('/custom/custom.js').catch(() => {})
