// naveta server: serves the editor and a small file API over your vaults.
// It reads and writes only inside the configured vaults, never deletes: a file
// or folder sent to the trash is moved to the trash folder.
import { createServer } from 'node:http'
import { readFile, writeFile, stat, readdir, realpath, mkdir, copyFile, rename } from 'node:fs/promises'
import { watch } from 'node:fs'
import { brotliCompressSync, constants as Z } from 'node:zlib'
import { join, extname, basename, dirname, sep, isAbsolute, resolve } from 'node:path'
import { tmpdir, platform } from 'node:os'
import { execFile } from 'node:child_process'

const HERE = dirname(new URL(import.meta.url).pathname)
const PUBLIC = join(HERE, 'public')
const CUSTOM = join(HERE, 'custom')
const BACKUPS = join(tmpdir(), 'naveta-backups')
const SKIP = new Set(['.obsidian', '.trash', '.git', 'node_modules', '_sources'])

// Configuration: naveta.config.json next to this file (written by
// `npm run setup`), or the file named by NAVETA_CONFIG. VAULT_ROOT and
// PORT in the environment override it.
const CONFIG_FILE = process.env.NAVETA_CONFIG ?? join(HERE, 'naveta.config.json')
const config = JSON.parse(await readFile(CONFIG_FILE, 'utf8').catch(() => '{}'))
// A relative root is read from the config file's own folder (the demo uses ".").
const rawRoot = process.env.VAULT_ROOT ?? config.root ?? ''
const ROOT = (rawRoot && !isAbsolute(rawRoot) ? resolve(dirname(CONFIG_FILE), rawRoot) : rawRoot).replace(/\/+$/, '')
const PORT = Number(process.env.PORT ?? config.port ?? 4321)
if (!ROOT) {
  console.error('naveta: no vault folder configured. Run `npm run setup` first.')
  process.exit(1)
}

// The desks: the vaults listed in the config, in that order; else every
// subfolder of ROOT that is an Obsidian vault (has .obsidian/); else every
// subfolder. Any folder of Markdown files works: Obsidian is optional. A single
// folder is configured as its parent plus its name.
async function vaultNames() {
  if (Array.isArray(config.vaults) && config.vaults.length > 0) {
    return config.vaults.map(v => (typeof v === 'string' ? v : v.name))
  }
  const dirs = (await readdir(ROOT, { withFileTypes: true }))
    .filter(e => e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name))
    .map(e => e.name)
    .sort((a, b) => a.localeCompare(b))
  const vaults = []
  for (const d of dirs) if (await isObsidian(d)) vaults.push(d)
  return vaults.length > 0 ? vaults : dirs
}
const isObsidian = async v => !!(await stat(join(ROOT, v, '.obsidian')).catch(() => null))
const VAULTS = await vaultNames()
const settingsOf = name => {
  const v = (config.vaults ?? []).find(x => typeof x === 'object' && x.name === name)
  return v ?? {}
}

const backedUp = new Set()

// Resolve a vault-relative path inside a configured vault, or throw. `kind`:
// 'note' (.md), 'dir', or 'any'. With `mustExist: false` the last part may be new.
async function inside(rel, { kind = 'note', mustExist = true } = {}) {
  if (typeof rel !== 'string' || rel === '' || rel.includes('\0')) throw new Error('bad path')
  const parts = rel.split('/')
  if (parts.some(p => p === '' || p === '.' || p === '..')) throw new Error('bad path')
  if (kind === 'note' && extname(rel).toLowerCase() !== '.md') throw new Error('not a .md file')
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
  }
  // Folders first, then notes, as in Obsidian.
  return [...out.filter(n => n.children), ...out.filter(n => !n.children)]
}

async function tree() {
  const out = []
  for (const v of VAULTS) out.push({ name: v, path: v, children: await walk(join(ROOT, v), v) })
  return out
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
for (const v of VAULTS) {
  try {
    watch(join(ROOT, v), { recursive: true }, (type, file) => {
      const parts = file ? String(file).split(sep) : []
      if (parts.some(p => p.startsWith('.') || SKIP.has(p))) return
      const md = extname(parts.at(-1) ?? '').toLowerCase() === '.md'
      changed(!file || type === 'rename' || !md)
    }).on('error', () => {})
  } catch {
    // No recursive watching on this system: pages fall back to asking.
  }
}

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
    req.on('data', c => {
      s += c
      if (s.length > 8e6) req.destroy()
    })
    req.on('end', () => ok(s))
    req.on('error', fail)
  })

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.gif': 'image/gif', '.webp': 'image/webp' }

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  const json = async () => JSON.parse(await body(req))
  try {
    if (url.pathname === '/api/tree') return send(res, 200, (await cachedTree()).tree)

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
      return send(res, 200, { vaults })
    }

    // What changed: the tree's hash, and the mtime of each open note. `fresh`
    // walks the folders again instead of trusting the watcher.
    if (url.pathname === '/api/changes') {
      const { hash: h } = await cachedTree(url.searchParams.has('fresh'))
      const notes = {}
      for (const p of url.searchParams.getAll('p')) {
        notes[p] = await inside(p).then(r => stat(r)).then(s => s.mtimeMs).catch(() => null)
      }
      return send(res, 200, { tree: h, notes })
    }

    if (url.pathname === '/api/note' && req.method === 'GET') {
      const real = await inside(url.searchParams.get('path'))
      const [text, s] = await Promise.all([readFile(real, 'utf8'), stat(real)])
      return send(res, 200, { text, mtimeMs: s.mtimeMs })
    }

    if (url.pathname === '/api/note' && req.method === 'PUT') {
      const { path, text, mtimeMs } = await json()
      const real = await inside(path)
      const s = await stat(real)
      if (s.mtimeMs !== mtimeMs) return send(res, 409, { error: 'changed on disk', mtimeMs: s.mtimeMs })
      if (typeof text !== 'string') throw new Error('bad text')
      if (!backedUp.has(real)) {
        // One copy of the original per note per server run, before its first write.
        const to = join(BACKUPS, `${Date.now()}-${basename(real)}`)
        await mkdir(BACKUPS, { recursive: true })
        await copyFile(real, to)
        backedUp.add(real)
      }
      await writeFile(real, text, 'utf8')
      return send(res, 200, { mtimeMs: (await stat(real)).mtimeMs })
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
      const isNote = extname(from).toLowerCase() === '.md'
      const src = await inside(from, { kind: isNote ? 'note' : 'dir' })
      if (from.split('/').length === 1) throw new Error('a vault itself cannot be renamed here')
      if (!validName(basename(to).replace(/\.md$/i, ''))) throw new Error('that name is not allowed')
      const dst = await inside(to, { kind: isNote ? 'note' : 'dir', mustExist: false })
      if (await exists(dst)) throw new Error('something with that name is already there')
      await rename(src, dst)
      treeCache = null
      return send(res, 200, { path: to })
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
      const isNote = extname(path).toLowerCase() === '.md'
      const real = await inside(path, { kind: isNote ? 'note' : 'dir' })
      osOpen(real, !open)
      return send(res, 200, { ok: true })
    }

    // The absolute path on disk, for "Copy path".
    if (url.pathname === '/api/abs' && req.method === 'GET') {
      const path = url.searchParams.get('path')
      const isNote = extname(path).toLowerCase() === '.md'
      return send(res, 200, { abs: await inside(path, { kind: isNote ? 'note' : 'dir' }) })
    }

    // Move to trash: never deleted, only moved (see trashDir).
    if (url.pathname === '/api/trash' && req.method === 'POST') {
      const { path } = await json()
      const isNote = extname(path).toLowerCase() === '.md'
      if (path.split('/').length === 1) throw new Error('a vault itself cannot be trashed here')
      const src = await inside(path, { kind: isNote ? 'note' : 'dir' })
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
    const file = url.pathname === '/' ? 'index.html' : url.pathname.slice(1)
    if (file.includes('..')) return send(res, 404, 'not found', 'text/plain')
    if (await staticFile(req, res, join(PUBLIC, file), TYPES[extname(file)] ?? 'application/octet-stream')) return
    return staticFile(req, res, join(PUBLIC, 'index.html'), 'text/html')
  } catch (err) {
    return send(res, 400, { error: String(err.message ?? err) })
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`naveta on http://127.0.0.1:${PORT}  (${VAULTS.length} vaults)`)
})
