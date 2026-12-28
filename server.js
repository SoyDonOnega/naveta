// naveta server: serves the editor and a small file API over your vaults.
// It reads and writes only inside the configured vaults, never deletes: a file
// or folder sent to the trash is moved to the trash folder.
import { createServer } from 'node:http'
import { readFile, writeFile, stat, readdir, realpath, mkdir, copyFile, rename, chmod } from 'node:fs/promises'
import { watch, createReadStream } from 'node:fs'
import { brotliCompressSync, constants as Z } from 'node:zlib'
import { join, extname, basename, dirname, sep, isAbsolute, resolve } from 'node:path'
import { tmpdir, platform } from 'node:os'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { CODE } from './src/code.js'

const HERE = dirname(fileURLToPath(import.meta.url))
const PUBLIC = join(HERE, 'public')
const CUSTOM = join(HERE, 'custom')
const BACKUPS = join(tmpdir(), 'naveta-backups')
const SKIP = new Set(['.obsidian', '.trash', '.git', 'node_modules', '_sources'])

// Configuration: naveta.config.json next to this file (written by
// `npm run setup`), or the file named by --config or NAVETA_CONFIG. VAULT_ROOT and
// PORT in the environment override it.
// `node server.js --config <file>` runs one more Naveta on another folder.
const argConfig = process.argv.includes('--config') ? process.argv[process.argv.indexOf('--config') + 1] : undefined
const CONFIG_FILE = argConfig ?? process.env.NAVETA_CONFIG ?? join(HERE, 'naveta.config.json')
const config = JSON.parse(await readFile(CONFIG_FILE, 'utf8').catch(() => '{}'))
// A relative root is read from the config file's own folder (the demo uses ".").
const rawRoot = process.env.VAULT_ROOT ?? config.root ?? ''
const CHOSEN = (rawRoot && !isAbsolute(rawRoot) ? resolve(dirname(CONFIG_FILE), rawRoot) : rawRoot).replace(/\/+$/, '')
const PORT = Number(process.env.PORT ?? config.port ?? 4321)
if (!CHOSEN) {
  console.error('naveta: no vault folder configured. Run `npm run setup` first.')
  process.exit(1)
}
// The root is the highest folder the person chose; its name is the page title.
// It is either a folder of vaults (one desk per vault) or one vault on its own
// (it has .obsidian/, or notes right in it and no vaults below, or nothing yet): then it is the
// only desk and its neighbours never show. Paths stay `vault/note` either way.
const NAME = config.name || basename(CHOSEN)
const isDir = p => stat(p).then(s => s.isDirectory(), () => false)
async function singleVault(dir) {
  if (await isDir(join(dir, '.obsidian'))) return true
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => [])
  for (const e of entries) if (e.isDirectory() && !e.name.startsWith('.') && (await isDir(join(dir, e.name, '.obsidian')))) return false
  // Notes right in it, or no folders at all (a new, empty folder): one vault.
  return entries.some(e => e.isFile() && e.name.toLowerCase().endsWith('.md')) || !entries.some(e => e.isDirectory() && !e.name.startsWith('.'))
}
const SINGLE = (await singleVault(CHOSEN)) ? NAME : null
const ROOT = SINGLE ? dirname(CHOSEN) : CHOSEN

// The desks: the subfolders of ROOT that are Obsidian vaults (have .obsidian/),
// or every subfolder if none is. Vaults listed in the config come first, in
// that order and with their looks; a vault added to the folder later becomes a
// new desk at the end, without a restart. Any folder of Markdown files works:
// Obsidian is optional.
async function vaultNames() {
  if (SINGLE) return [SINGLE]
  const listed = (Array.isArray(config.vaults) ? config.vaults : []).map(v => (typeof v === 'string' ? v : v.name))
  const dirs = (await readdir(ROOT, { withFileTypes: true }).catch(() => []))
    .filter(e => e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name))
    .map(e => e.name)
    .sort((a, b) => a.localeCompare(b))
  // "desks": "all" makes every subfolder a desk, vault or not; the default
  // ("vaults") shows only the Obsidian vaults when there are any.
  const vaults = []
  if (config.desks !== 'all') for (const d of dirs) if (await isObsidian(d)) vaults.push(d)
  const found = vaults.length > 0 ? vaults : dirs
  return [...listed.filter(v => dirs.includes(v)), ...found.filter(v => !listed.includes(v))]
}
const isObsidian = async v => !!(await stat(join(ROOT, v, '.obsidian')).catch(() => null))
let VAULTS = await vaultNames()
// A vault the config does not list (one added later, or any vault of a Naveta
// opened with /naveta <folder>) opens with the plain look until it is styled.
const settingsOf = name => {
  const list = Array.isArray(config.vaults) ? config.vaults : []
  const v = list.find(x => typeof x === 'object' && x.name === name)
  if (v) return v
  return list.includes(name) ? {} : { preset: 'plain' }
}

const backedUp = new Set()

// Files Naveta shows besides notes: images, PDFs and HTML pages.
const VIEW = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.avif': 'image/avif', '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.html': 'text/html', '.htm': 'text/html', '.base': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8',
}
const kindOf = p => (extname(p).toLowerCase() === '.md' ? 'note' : VIEW[extname(p).toLowerCase()] ? 'file' : 'dir')

// Resolve a vault-relative path inside a configured vault, or throw. `kind`:
// 'note' (.md), 'file' (one of VIEW), 'dir', or 'any'. With `mustExist: false` the last part may be new.
async function inside(rel, { kind = 'note', mustExist = true } = {}) {
  if (typeof rel !== 'string' || rel === '' || rel.includes('\0')) throw new Error('bad path')
  const parts = rel.split('/')
  if (parts.some(p => p === '' || p === '.' || p === '..')) throw new Error('bad path')
  if (kind === 'note' && extname(rel).toLowerCase() !== '.md') throw new Error('not a .md file')
  if (kind === 'file' && !VIEW[extname(rel).toLowerCase()]) throw new Error('not a file Naveta shows')
  if (!VAULTS.includes(parts[0])) throw new Error('not in a configured vault')
  const rootReal = await realpath(ROOT)
  if (mustExist) {
    const real = await realpath(join(ROOT, rel))
    if (!real.startsWith(rootReal + sep)) throw new Error('outside the vaults')
    return real
  }
  const parent = await realpath(join(ROOT, dirname(rel)))
  if (parent !== rootReal && !parent.startsWith(rootReal + sep)) throw new Error('outside the vaults')
  return join(parent, basename(rel))
}
const exists = p => stat(p).then(() => true, () => false)
const validName = n => typeof n === 'string' && n.trim() !== '' && !/[/\\:\0]/.test(n) && !n.startsWith('.')

async function walk(dir, rel) {
  const out = []
  let entries = []
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return out
  }
  entries.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
  for (const e of entries) {
    if (e.name.startsWith('.') || SKIP.has(e.name)) continue
    const r = `${rel}/${e.name}`
    if (e.isDirectory()) out.push({ name: e.name, path: r, children: await walk(join(dir, e.name), r) })
    else if (extname(e.name).toLowerCase() === '.md') out.push({ name: e.name.slice(0, -3), path: r })
    else if (VIEW[extname(e.name).toLowerCase()]) out.push({ name: e.name, path: r, file: true })
  }
  // Folders first, then notes, as in Obsidian.
  return [...out.filter(n => n.children), ...out.filter(n => !n.children)]
}

async function tree() {
  const out = []
  for (const v of VAULTS) out.push({ name: v, path: v, children: await walk(join(ROOT, v), v) })
  return out
}

// Search inside notes. Each note's text is kept in memory and read again only
// when its file changed. Case and accents do not matter, and every word asked
// for must be somewhere in the note. Up to three lines per note come back.
const texts = new Map() // path -> { mtimeMs, lines, folded }

// What an Obsidian .base needs from every file of a vault: a note's raw
// frontmatter and #tags, and each file's dates and size. Read only.
const fronts = new Map() // path -> { mtimeMs, front, tags }
const FRONT = /^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/
function inlineTags(body) {
  const out = new Set()
  const prose = body.replace(/^(```|~~~)[\s\S]*?^\1/gm, '').replace(/`[^`\n]*`/g, '')
  for (const m of prose.matchAll(/(?:^|[\s(])#([\p{L}\p{N}_\-/]*[\p{L}_\-/][\p{L}\p{N}_\-/]*)/gu)) out.add(m[1])
  return [...out]
}
async function vaultFiles(vault) {
  const list = []
  const collect = nodes => nodes.forEach(n => (n.children ? collect(n.children) : list.push(n)))
  collect(((await cachedTree()).tree.find(n => n.path === vault)?.children) ?? [])
  const here = new Set(list.map(n => n.path))
  for (const p of fronts.keys()) if (p.startsWith(`${vault}/`) && !here.has(p)) fronts.delete(p)
  // A few files at a time: quick on a large vault, without running out of file handles.
  const out = []
  for (let i = 0; i < list.length; i += 32) out.push(...(await Promise.all(list.slice(i, i + 32).map(oneFile))))
  return out.filter(Boolean)
}
async function oneFile(n) {
  const real = await inside(n.path, n.file ? { kind: 'file' } : undefined).catch(() => null)
  const s = real && (await stat(real).catch(() => null))
  if (!s) return null
  const row = { path: n.path, ctime: s.birthtimeMs || s.ctimeMs, mtime: s.mtimeMs, size: s.size }
  if (!n.file) {
    let f = fronts.get(n.path)
    if (f?.mtimeMs !== s.mtimeMs) {
      const raw = await readFile(real, 'utf8').catch(() => '')
      const front = raw.match(FRONT)?.[0] ?? ''
      f = { mtimeMs: s.mtimeMs, front, tags: inlineTags(raw.slice(front.length)) }
      fronts.set(n.path, f)
    }
    Object.assign(row, { front: f.front, tags: f.tags })
  }
  return row
}
const fold = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
async function searchNotes(query) {
  const words = [...new Set(fold(query).split(/\s+/).filter(Boolean))]
  if (!words.length) return []
  const notes = []
  const collect = list => list.forEach(n => (n.children ? collect(n.children) : n.file || notes.push(n.path)))
  collect((await cachedTree()).tree)
  const hits = []
  for (const path of notes) {
    const file = join(ROOT, path)
    const s = await stat(file).catch(() => null)
    if (!s) continue
    let t = texts.get(path)
    if (t?.mtimeMs !== s.mtimeMs) {
      const raw = await readFile(file, 'utf8').catch(() => '')
      const lines = raw.split(/\r?\n/)
      t = { mtimeMs: s.mtimeMs, lines, folded: lines.map(fold) }
      texts.set(path, t)
    }
    const name = fold(basename(path, '.md'))
    if (!words.every(w => name.includes(w) || t.folded.some(l => l.includes(w)))) continue
    const lines = t.folded
      .map((l, i) => ({ i, n: words.filter(w => l.includes(w)).length }))
      .filter(x => x.n)
      .sort((a, b) => b.n - a.n || a.i - b.i)
      .slice(0, 3)
      .sort((a, b) => a.i - b.i)
      .map(x => ({ line: x.i + 1, text: t.lines[x.i].slice(0, 400) }))
    const count = t.folded.reduce((c, l) => c + words.filter(w => l.includes(w)).length, 0)
    hits.push({ path, lines, score: (words.some(w => name.includes(w)) ? 1000 : 0) + count })
  }
  return hits.sort((a, b) => b.score - a.score || a.path.localeCompare(b.path)).slice(0, 30).map(({ score, ...h }) => h)
}

// The folder tree, kept in memory with a short hash of it, and walked again only
// after the watcher below saw something change (or a page asks for a fresh look).
let treeCache = null
function cachedTree(fresh = false) {
  if (fresh || !treeCache) {
    treeCache = tree().then(t => {
      const sig = JSON.stringify(t)
      let h = 0
      for (let i = 0; i < sig.length; i++) h = (h * 31 + sig.charCodeAt(i)) | 0
      return { tree: t, hash: h }
    })
  }
  return treeCache
}

// Watch the vaults and tell open pages at once (server-sent events) when a note
// or folder changed, so they need not ask every second. Bursts are grouped.
const listeners = new Set()
let burst = null
function changed(treeToo) {
  if (treeToo) treeCache = null
  burst ??= setTimeout(() => {
    burst = null
    for (const res of listeners) res.write('data: changed\n\n')
  }, 100)
}
const watched = new Map()
function watchVault(v) {
  if (watched.has(v)) return
  try {
    const w = watch(join(ROOT, v), { recursive: true }, (type, file) => {
      const parts = file ? String(file).split(sep) : []
      if (parts.some(p => p.startsWith('.') || SKIP.has(p))) return
      const md = extname(parts.at(-1) ?? '').toLowerCase() === '.md'
      changed(!file || type === 'rename' || !md)
    })
    w.on('error', () => {})
    watched.set(v, w)
  } catch {
    // No recursive watching on this system: pages fall back to asking.
  }
}
// The list of desks itself: read again when a folder appears, goes or gets
// its .obsidian (watched at the top level, and on every fresh look).
async function refreshVaults() {
  const next = await vaultNames()
  if (next.join('\n') === VAULTS.join('\n')) return
  VAULTS = next
  for (const [v, w] of watched) if (!VAULTS.includes(v)) (w.close(), watched.delete(v))
  VAULTS.forEach(watchVault)
  changed(true)
}
VAULTS.forEach(watchVault)
try {
  if (!SINGLE) watch(ROOT, () => setTimeout(refreshVaults, 300)).on('error', () => {})
} catch {
  // checked again on every fresh look instead
}

// One write at a time per file: each job (look at the file, then write it)
// runs after the one before it has finished. Without this, two saves of one
// note share the hidden file below and leave a mix of both.
const queues = new Map()
function oneAtATime(file, job) {
  const run = (queues.get(file) ?? Promise.resolve()).then(job)
  const tail = run.catch(() => {}).then(() => queues.get(file) === tail && queues.delete(file))
  queues.set(file, tail)
  return run
}

// One copy of the original per note per server run, before its first write.
async function backupOnce(real) {
  if (backedUp.has(real)) return
  await mkdir(BACKUPS, { recursive: true })
  await copyFile(real, join(BACKUPS, `${Date.now()}-${basename(real)}`))
  backedUp.add(real)
}

// Writes a note so it is never left half written: the text goes to a hidden
// file next to it, then takes the note's place in one step. A crash leaves the
// old note or the new one, never a piece. The hidden file never shows (names
// starting with "." are skipped) and the next save reuses it.
async function writeNote(real, text) {
  const tmp = join(dirname(real), `.${basename(real)}.naveta-tmp`)
  await writeFile(tmp, text, typeof text === 'string' ? 'utf8' : undefined)
  await chmod(tmp, (await stat(real)).mode).catch(() => {})
  await rename(tmp, real)
}

// After a rename or move, point the [[links]] and ![[embeds]] in the vault's
// notes at the new place, as Obsidian does: links by path follow the new path,
// links by name follow the new name when that name was not used twice. The
// heading (#...) and the alias (|...) stay as they were. Returns how many notes
// changed; each is backed up first.
async function relink(from, to) {
  const [vault, ...a] = from.split('/')
  const [vault2, ...b] = to.split('/')
  if (vault !== vault2) return 0
  const strip = p => p.replace(/\.md$/i, '')
  const low = p => strip(p).toLowerCase()
  const isDir = kindOf(from) === 'dir'
  const oldRel = a.join('/')
  const newRel = b.join('/')
  const oldBase = low(a.at(-1))
  const items = []
  const notes = []
  const collect = nodes => {
    for (const n of nodes) {
      if (n.children) collect(n.children)
      else {
        items.push(n.path)
        if (!n.file) notes.push(n.path)
      }
    }
  }
  collect((await cachedTree(true)).tree.find(v => v.name === vault)?.children ?? [])
  const byName = !isDir && !items.some(p => p !== to && low(p.split('/').pop()) === oldBase)
  // Code and links in one pass, so whichever starts first wins: a link inside
  // code stays text, and a link to a heading that has `code` in it is still a link.
  const codeOrLink = new RegExp(`${CODE.source}|(!?)\\[\\[([^\\]\\n]+?)\\]\\]`, CODE.flags)
  const moved = (whole, _fence, _tick, bang, inner) => {
    if (inner === undefined) return whole // code
    const m = inner.match(/^([^#|]*?)(#[^|]*?)?(\\?\|[\s\S]*)?$/)
    if (!m) return whole
    const [, raw, hash = '', alias = ''] = m
    const t = raw.trim()
    if (!t) return whole
    const md = /\.md$/i.test(t) ? '.md' : ''
    let out = null
    if (isDir) {
      if (t.toLowerCase().startsWith(`${oldRel.toLowerCase()}/`)) out = newRel + t.slice(oldRel.length)
    } else if (low(t) === low(oldRel)) {
      out = strip(newRel) + md
    } else if (!t.includes('/') && low(t) === oldBase && byName) {
      out = strip(b.at(-1)) + md
    }
    return out === null || out === t ? whole : `${bang}[[${out}${hash}${alias}]]`
  }
  let count = 0
  for (const rel of notes) {
    const real = join(ROOT, rel)
    await oneAtATime(await realpath(real).catch(() => real), async () => {
      const text = await readFile(real, 'utf8').catch(() => null)
      if (text === null) return
      const next = text.replace(codeOrLink, moved)
      if (next === text) return
      await backupOnce(real)
      await writeNote(real, next)
      count++
    })
  }
  return count
}

// The first file whose path ends with the name asked for (an Obsidian embed).
function findFile(nodes, want) {
  for (const n of nodes) {
    if (n.children) {
      const hit = findFile(n.children, want)
      if (hit) return hit
    } else if (n.file && (n.path.toLowerCase() === want || n.path.toLowerCase().endsWith(`/${want}`))) {
      return n.path
    }
  }
  return null
}

// Where a vault keeps pasted and dropped images: Obsidian's own setting
// (attachmentFolderPath in .obsidian/app.json), else the top of the vault, as
// Obsidian does. "./" is the note's folder, "./x" a folder x inside it.
async function attachFolder(note) {
  const vault = note.split('/')[0]
  const app = JSON.parse(await readFile(join(ROOT, vault, '.obsidian', 'app.json'), 'utf8').catch(() => '{}'))
  const want = String(app.attachmentFolderPath ?? '/').trim()
  const noteDir = dirname(note)
  const rel = want === '' || want === '/' ? vault
    : want === '.' || want === './' ? noteDir
    : want.startsWith('./') ? `${noteDir}/${want.slice(2)}`
    : `${vault}/${want}`
  return rel.replace(/\/+$/, '').replace(/\/{2,}/g, '/')
}
const ATTACH = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.svg'])

// Static files: compressed once with Brotli and kept in memory until they change.
const packed = new Map()
async function staticFile(req, res, path, type) {
  const s = await stat(path).catch(() => null)
  if (!s?.isFile()) return false
  const tag = `"${s.size}-${s.mtimeMs}"`
  if (req.headers['if-none-match'] === tag) {
    res.writeHead(304, { etag: tag })
    res.end()
    return true
  }
  let hit = packed.get(path)
  if (hit?.tag !== tag) {
    const raw = await readFile(path)
    const small = /^(text|image\/svg)/.test(type) && raw.length > 1024
    hit = { tag, raw, br: small ? brotliCompressSync(raw, { params: { [Z.BROTLI_PARAM_QUALITY]: 9 } }) : null }
    packed.set(path, hit)
  }
  const br = hit.br && /\bbr\b/.test(req.headers['accept-encoding'] ?? '')
  // Chunk files carry a hash in their name, so they never change: cache forever.
  const cache = path.includes(`${sep}chunks${sep}`) ? 'public, max-age=31536000, immutable' : 'no-cache'
  res.writeHead(200, { 'content-type': type, 'cache-control': cache, etag: tag, ...(br ? { 'content-encoding': 'br' } : {}) })
  res.end(br ? hit.br : hit.raw)
  return true
}

// Where "move to trash" puts things: config.trash (absolute; `{date}` becomes
// today's date), else the vault's own .trash folder, as Obsidian does.
function trashDir(vault) {
  if (config.trash) return config.trash.replace('{date}', new Date().toISOString().slice(0, 10))
  return join(ROOT, vault, '.trash')
}

// Hand a file to the operating system: reveal it in the file manager, or open
// it in its default app. Local only; nothing is sent anywhere.
function osOpen(target, reveal) {
  const os = platform()
  if (os === 'darwin') execFile('open', reveal ? ['-R', target] : [target], () => {})
  else if (os === 'win32') execFile('explorer', reveal ? [`/select,${target}`] : [target], () => {})
  else execFile('xdg-open', [reveal ? dirname(target) : target], () => {})
}

const send = (res, code, body, type = 'application/json') => {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' })
  res.end(type === 'application/json' ? JSON.stringify(body) : body)
}

const body = req =>
  new Promise((ok, fail) => {
    let s = ''
    // Decoded as one stream: a character split across two chunks stays whole.
    req.setEncoding('utf8')
    req.on('data', c => {
      s += c
      // Large notes are saved whole (a 7 MB note is about 8 MB as JSON); past
      // this, refuse rather than hang: the page sees the failed save.
      if (s.length > 64e6) (fail(new Error('the request is too large')), req.destroy())
    })
    req.on('end', () => ok(s))
    req.on('error', fail)
  })

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp' }

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  const json = async () => JSON.parse(await body(req))
  // Only this page may change files. A web page open elsewhere (or an HTML file
  // shown here, which runs sandboxed) could otherwise send requests to this
  // local server; browsers tell where a request comes from in Origin.
  const host = req.headers.host ?? ''
  const local = /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host)
  const origin = req.headers.origin
  if (!local || (req.method !== 'GET' && req.method !== 'HEAD' && origin !== undefined && origin !== `http://${host}`)) {
    return send(res, 403, { error: 'not allowed from there' })
  }
  try {
    // A file to show (image, PDF, HTML), by its path; /__embed/<name> finds it
    // by name, as Obsidian's ![[name]] does.
    if (url.pathname === '/api/file' || url.pathname.startsWith('/__embed/')) {
      let rel = url.searchParams.get('path')
      if (url.pathname.startsWith('/__embed/')) {
        const want = decodeURIComponent(url.pathname.slice(9)).split('|')[0].split('#')[0].trim().toLowerCase()
        rel = findFile((await cachedTree()).tree, want)
        if (!rel) return send(res, 404, 'not found', 'text/plain')
      }
      const real = await inside(rel, { kind: 'file' })
      const s = await stat(real)
      const tag = `"${s.size}-${s.mtimeMs}"`
      if (req.headers['if-none-match'] === tag) return void res.writeHead(304, { etag: tag }).end()
      const type = VIEW[extname(real).toLowerCase()]
      const head = { 'content-type': type, 'content-length': s.size, 'cache-control': 'no-cache', etag: tag }
      // HTML runs in a sandbox: its scripts work but it cannot reach Naveta or your files.
      if (type === 'text/html' || type === 'image/svg+xml') head['content-security-policy'] = 'sandbox allow-scripts allow-popups allow-forms'
      else head['x-content-type-options'] = 'nosniff'
      res.writeHead(200, head)
      return void createReadStream(real).pipe(res)
    }

    if (url.pathname === '/api/fronts') {
      const vault = url.searchParams.get('vault')
      if (!VAULTS.includes(vault)) return send(res, 400, { error: 'no such vault' })
      return send(res, 200, await vaultFiles(vault))
    }
    if (url.pathname === '/api/tree') return send(res, 200, (await cachedTree()).tree)
    if (url.pathname === '/api/search') return send(res, 200, await searchNotes((url.searchParams.get('q') ?? '').slice(0, 200)))

    // Live updates: one message each time something in the vaults changed.
    if (url.pathname === '/api/events') {
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' })
      res.write('retry: 2000\n\n')
      listeners.add(res)
      const beat = setInterval(() => res.write(': \n\n'), 25000)
      req.on('close', () => {
        clearInterval(beat)
        listeners.delete(res)
      })
      return
    }

    // Desk names, their look settings and whether each is an Obsidian vault.
    if (url.pathname === '/api/config' && req.method === 'GET') {
      const vaults = []
      for (const name of VAULTS) vaults.push({ ...settingsOf(name), name, obsidian: await isObsidian(name) })
      // folder and config say which Naveta this is, so an agent never reuses another one.
      return send(res, 200, { name: NAME, vaults, folder: HERE, config: resolve(CONFIG_FILE) })
    }

    // What changed: the tree's hash, and the mtime of each open note. `fresh`
    // walks the folders again instead of trusting the watcher.
    if (url.pathname === '/api/changes') {
      if (url.searchParams.has('fresh')) await refreshVaults()
      const { hash: h } = await cachedTree(url.searchParams.has('fresh'))
      const notes = {}
      for (const p of url.searchParams.getAll('p')) {
        notes[p] = await inside(p, { kind: kindOf(p) }).then(r => stat(r)).then(s => s.mtimeMs).catch(() => null)
      }
      return send(res, 200, { tree: h, notes, desks: VAULTS })
    }

    if (url.pathname === '/api/note' && req.method === 'GET') {
      const real = await inside(url.searchParams.get('path'))
      const [text, s] = await Promise.all([readFile(real, 'utf8'), stat(real)])
      return send(res, 200, { text, mtimeMs: s.mtimeMs })
    }

    // A PDF with text, shapes or a signature written into it by the page. Only
    // a .pdf in a vault, backed up first, written all or nothing like notes.
    if (url.pathname === '/api/pdf' && req.method === 'PUT') {
      const path = url.searchParams.get('path')
      if (extname(path ?? '').toLowerCase() !== '.pdf') throw new Error('not a .pdf file')
      const real = await inside(path, { kind: 'file' })
      const chunks = []
      let size = 0
      for await (const c of req) {
        size += c.length
        if (size > 300e6) throw new Error('too big')
        chunks.push(c)
      }
      const pdf = Buffer.concat(chunks)
      if (pdf.subarray(0, 5).toString() !== '%PDF-') throw new Error('not a PDF')
      return await oneAtATime(real, async () => {
        const s = await stat(real)
        if (s.mtimeMs !== Number(url.searchParams.get('mtimeMs'))) return send(res, 409, { error: 'changed on disk', mtimeMs: s.mtimeMs })
        await backupOnce(real)
        await writeNote(real, pdf)
        return send(res, 200, { mtimeMs: (await stat(real)).mtimeMs })
      })
    }

    if (url.pathname === '/api/note' && req.method === 'PUT') {
      const { path, text, mtimeMs } = await json()
      // Notes, and CSV files edited as tables: nothing else is written here.
      const csv = typeof path === 'string' && extname(path).toLowerCase() === '.csv'
      const real = await inside(path, { kind: csv ? 'file' : 'note' })
      if (typeof text !== 'string') throw new Error('bad text')
      return await oneAtATime(real, async () => {
        const s = await stat(real)
        if (s.mtimeMs !== mtimeMs) return send(res, 409, { error: 'changed on disk', mtimeMs: s.mtimeMs })
        await backupOnce(real)
        await writeNote(real, text)
        return send(res, 200, { mtimeMs: (await stat(real)).mtimeMs })
      })
    }

    // An image pasted or dropped into a note: saved in the vault's attachments
    // folder under a name no other file has (embeds find files by name).
    if (url.pathname === '/api/attach' && req.method === 'POST') {
      const note = url.searchParams.get('note')
      await inside(note)
      const given = basename(url.searchParams.get('name') ?? '')
      const ext = extname(given).toLowerCase()
      if (!ATTACH.has(ext)) throw new Error('not an image Naveta keeps')
      const chunks = []
      let size = 0
      for await (const c of req) {
        size += c.length
        if (size > 50e6) throw new Error('too big')
        chunks.push(c)
      }
      if (!size) throw new Error('empty image')
      const folder = await attachFolder(note)
      if (folder.split('/').some(p => p === '' || p === '.' || p === '..')) throw new Error('bad attachments folder')
      await mkdir(join(ROOT, folder), { recursive: true })
      await inside(folder, { kind: 'dir' })
      const d = new Date()
      const two = n => String(n).padStart(2, '0')
      const stamp = `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`
      const stem = /^image\.\w+$/i.test(given) || !validName(given) ? `Pasted image ${stamp}` : basename(given, extname(given))
      const tree = (await cachedTree(true)).tree
      let name = `${stem}${ext}`
      for (let i = 1; findFile(tree, name.toLowerCase()) || (await exists(join(ROOT, folder, name))); i++) name = `${stem} ${i}${ext}`
      const rel = `${folder}/${name}`
      await writeFile(await inside(rel, { kind: 'file', mustExist: false }), Buffer.concat(chunks), { flag: 'wx' })
      treeCache = null
      return send(res, 200, { path: rel, name })
    }

    // New note or folder. `parent` is a folder path ("Vault" or "Vault/Sub").
    if (url.pathname === '/api/create' && req.method === 'POST') {
      const { parent, name, kind } = await json()
      if (!validName(name)) throw new Error('that name is not allowed')
      await inside(parent, { kind: 'dir' })
      const rel = `${parent}/${kind === 'folder' ? name : name.replace(/\.md$/i, '') + '.md'}`
      const target = await inside(rel, { kind: kind === 'folder' ? 'dir' : 'note', mustExist: false })
      if (await exists(target)) throw new Error('something with that name is already there')
      if (kind === 'folder') await mkdir(target)
      else await writeFile(target, `# ${name.replace(/\.md$/i, '')}\n`, { flag: 'wx' })
      treeCache = null
      return send(res, 200, { path: rel })
    }

    // Rename or move a note or folder within the vaults.
    if (url.pathname === '/api/rename' && req.method === 'POST') {
      const { from, to } = await json()
      const kind = kindOf(from)
      const src = await inside(from, { kind })
      if (from.split('/').length === 1) throw new Error('a vault itself cannot be renamed here')
      if (!validName(basename(to).replace(/\.md$/i, ''))) throw new Error('that name is not allowed')
      if (kindOf(to) !== kind) throw new Error('keep the same kind of file')
      const dst = await inside(to, { kind, mustExist: false })
      if (await exists(dst)) throw new Error('something with that name is already there')
      await rename(src, dst)
      treeCache = null
      return send(res, 200, { path: to, relinked: await relink(from, to) })
    }

    // Duplicate a note next to itself: "Name 1.md", "Name 2.md"...
    if (url.pathname === '/api/duplicate' && req.method === 'POST') {
      const { path } = await json()
      const src = await inside(path)
      const base = path.slice(0, -3)
      let n = 1
      let rel = `${base} ${n}.md`
      while (await exists(await inside(rel, { mustExist: false }))) rel = `${base} ${++n}.md`
      await copyFile(src, await inside(rel, { mustExist: false }))
      treeCache = null
      return send(res, 200, { path: rel })
    }

    // Reveal a note or folder in the file manager, or open a note in its default app.
    if (url.pathname === '/api/reveal' && req.method === 'POST') {
      const { path, open } = await json()
      const real = await inside(path, { kind: kindOf(path) })
      osOpen(real, !open)
      return send(res, 200, { ok: true })
    }

    // The absolute path on disk, for "Copy path".
    if (url.pathname === '/api/abs' && req.method === 'GET') {
      const path = url.searchParams.get('path')
      return send(res, 200, { abs: await inside(path, { kind: kindOf(path) }) })
    }

    // Move to trash: never deleted, only moved (see trashDir).
    if (url.pathname === '/api/trash' && req.method === 'POST') {
      const { path } = await json()
      if (path.split('/').length === 1) throw new Error('a vault itself cannot be trashed here')
      const src = await inside(path, { kind: kindOf(path) })
      // In the vault's own .trash the vault name is left out; a shared trash keeps it.
      const [vault, ...rest] = path.split('/')
      const dir = join(trashDir(vault), dirname(config.trash ? path : rest.join('/')))
      await mkdir(dir, { recursive: true })
      let dst = join(dir, basename(path))
      if (await exists(dst)) dst = join(dir, `${Date.now()}-${basename(path)}`)
      await rename(src, dst)
      treeCache = null
      return send(res, 200, { ok: true })
    }

    // Your own additions: custom/custom.css and custom/custom.js, if present.
    if (url.pathname.startsWith('/custom/')) {
      const file = url.pathname.slice('/custom/'.length)
      if (file.includes('..')) return send(res, 404, 'not found', 'text/plain')
      if (await staticFile(req, res, join(CUSTOM, file), TYPES[extname(file)] ?? 'application/octet-stream')) return
      if (!['.js', '.css'].includes(extname(file))) return send(res, 404, 'not found', 'text/plain')
      return send(res, 200, '', TYPES[extname(file)])
    }

    // Static files: the editor.
    // Browsers and agent panels ask for /favicon.ico whatever the page links.
    const file = url.pathname === '/' ? 'index.html' : url.pathname === '/favicon.ico' ? 'icon.png' : url.pathname.slice(1)
    if (file.includes('..')) return send(res, 404, 'not found', 'text/plain')
    if (await staticFile(req, res, join(PUBLIC, file), TYPES[extname(file)] ?? 'application/octet-stream')) return
    return staticFile(req, res, join(PUBLIC, 'index.html'), 'text/html')
  } catch (err) {
    return send(res, 400, { error: String(err.message ?? err) })
  }
})
  .on('error', err => {
    if (err.code !== 'EADDRINUSE') throw err
    console.error(`naveta: port ${PORT} is already in use (another Naveta or app). Set another "port" in ${resolve(CONFIG_FILE)}.`)
    process.exit(1)
  })
  .listen(PORT, '127.0.0.1', () => {
    console.log(`naveta on http://127.0.0.1:${PORT}  (${VAULTS.length} vaults)`)
  })
