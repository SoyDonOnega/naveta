#!/usr/bin/env node
// naveta root: the folder Naveta opens (the highest layer you choose). It is a
// folder of vaults (one desk each) or one vault on its own. Each such folder
// runs as its own Naveta, on its own port, in its own browser tab, titled with
// the folder's name.
//
//   node scripts/root.js <name> [--from <folder>]          lists folders with that name
//   node scripts/root.js --open <folder> [--project <dir>]  the Naveta for that folder:
//        reuses the one that already opens it, or makes a new one (its own
//        config in instances/, the next free port, and a `naveta: <Name>` entry
//        in <dir>/.claude/launch.json for Claude Code's browser pane)
//   node scripts/root.js --desks all|vaults <folder>        which subfolders are desks:
//        every one, or only the Obsidian vaults when there are any (default)
//
// The search looks at the folder the agent is in (--from), your home folder
// and cloud folders (Google Drive, OneDrive, Dropbox, iCloud), a few levels
// deep. It reads folder names only, never notes.
import { fileURLToPath } from 'node:url'
import { readFile, writeFile, readdir, stat, mkdir } from 'node:fs/promises'
import { join, resolve, dirname, basename } from 'node:path'
import { homedir } from 'node:os'
import { createServer as createNetServer } from 'node:net'

const HERE = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MAIN = join(HERE, 'naveta.config.json')
const INSTANCES = join(HERE, 'instances')
const SKIP = new Set(['node_modules', 'Library', 'Applications', '.Trash'])
const argv = process.argv.slice(2)
const flag = n => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : undefined)
const expand = p => resolve(String(p).replace(/^~(?=$|\/)/, homedir()))
const isDir = p => stat(p).then(s => s.isDirectory(), () => false)
// Folders whose name on disk is not the one people use.
const ICLOUD = join(homedir(), 'Library', 'Mobile Documents', 'com~apple~CloudDocs')
const nameOf = p => (resolve(p) === ICLOUD ? 'iCloud' : basename(p))
const readJson = p => readFile(p, 'utf8').then(JSON.parse, () => null)
// A port is free when nothing listens on it on this machine.
const portFree = port => new Promise(ok => {
  const s = createNetServer().once('error', () => ok(false)).once('listening', () => s.close(() => ok(true)))
  s.listen(port, '127.0.0.1')
})

// What a folder would show: its vaults, or itself when it is one vault.
async function desksIn(root, all = false) {
  if (await isDir(join(root, '.obsidian'))) return [basename(root)]
  const entries = await readdir(root, { withFileTypes: true }).catch(() => [])
  const dirs = entries.filter(e => e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name)).map(e => e.name)
  const vaults = []
  for (const d of dirs) if (await isDir(join(root, d, '.obsidian'))) vaults.push(d)
  if (vaults.length && !all) return vaults
  if (vaults.length) return dirs
  if (entries.some(e => e.isFile() && e.name.toLowerCase().endsWith('.md')) || !dirs.length) return [basename(root)]
  return dirs
}

// Which subfolders of an open folder are desks, saved in its Naveta's config.
if (flag('--desks')) {
  const mode = flag('--desks')
  const root = expand(argv[argv.indexOf('--desks') + 2] ?? '')
  if (!['all', 'vaults'].includes(mode)) {
    console.error('Use --desks all or --desks vaults')
    process.exit(1)
  }
  const files = [MAIN, ...(await readdir(INSTANCES).catch(() => [])).filter(f => f.endsWith('.json')).map(f => join(INSTANCES, f))]
  for (const file of files) {
    const c = await readJson(file)
    if (!c?.root || expand(c.root) !== root) continue
    if (mode === 'all') c.desks = 'all'
    else delete c.desks
    await writeFile(file, `${JSON.stringify(c, null, 2)}\n`)
    console.log(JSON.stringify({ config: file, desks: await desksIn(root, mode === 'all') }, null, 2))
    process.exit(0)
  }
  console.error(`No Naveta opens ${root}: open it first with --open`)
  process.exit(1)
}

if (flag('--open')) {
  const root = expand(flag('--open'))
  if (!(await isDir(root))) {
    console.error(`Not a folder: ${root}`)
    process.exit(1)
  }
  // Every Naveta there is: the main one, then the extra ones.
  const all = []
  const main = await readJson(MAIN)
  if (main) all.push({ file: MAIN, config: main })
  for (const f of await readdir(INSTANCES).catch(() => [])) {
    const c = f.endsWith('.json') ? await readJson(join(INSTANCES, f)) : null
    if (c) all.push({ file: join(INSTANCES, f), config: c })
  }
  const name = nameOf(root)
  let hit = all.find(i => i.config.root && expand(i.config.root) === root)
  let created = false
  if (!hit) {
    created = true
    let port = Math.max(4320, ...all.map(i => Number(i.config.port) || 4321)) + 1
    while (!(await portFree(port))) port++
    const config = { root, port, ...(name !== basename(root) ? { name } : {}) }
    // The first Naveta is the main one; the others live in instances/.
    const file = main ? join(INSTANCES, `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'notes'}.json`) : MAIN
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, `${JSON.stringify(config, null, 2)}\n`)
    hit = { file, config }
  }
  // Named after the folder (`naveta: Notes`), so several Navetas tell apart in the list of servers.
  const entry = `naveta: ${name}`
  if (argv.includes('--project')) {
    const launchPath = join(expand(flag('--project')), '.claude', 'launch.json')
    const launch = (await readJson(launchPath)) ?? { version: '0.0.1', configurations: [] }
    // Also drops the entry this Naveta had under an older name (`naveta`, `naveta Notes`).
    const old = hit.file === MAIN ? ['naveta'] : [`naveta ${name}`]
    launch.configurations = (launch.configurations ?? []).filter(c => c.name !== entry && !old.includes(c.name))
    launch.configurations.push({
      name: entry,
      runtimeExecutable: 'node',
      runtimeArgs: hit.file === MAIN ? [join(HERE, 'server.js')] : [join(HERE, 'server.js'), '--config', hit.file],
      port: Number(hit.config.port),
    })
    await mkdir(dirname(launchPath), { recursive: true })
    await writeFile(launchPath, `${JSON.stringify(launch, null, 2)}\n`)
  }
  const start = hit.file === MAIN ? `node ${join(HERE, 'server.js')}` : `node ${join(HERE, 'server.js')} --config ${hit.file}`
  console.log(JSON.stringify({ name, root, port: Number(hit.config.port), created, entry, start, config: hit.file, desks: await desksIn(root, hit.config.desks === 'all') }, null, 2))
  process.exit(0)
}

const want = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--from')?.toLowerCase()
if (!want) {
  console.error('Usage: node scripts/root.js <name> [--from <folder>] | --open <folder> [--project <dir>]')
  process.exit(1)
}
const home = homedir()
const starts = [flag('--from'), home, join(home, 'Library', 'Mobile Documents', 'com~apple~CloudDocs')]
const cloud = join(home, 'Library', 'CloudStorage')
for (const e of await readdir(cloud, { withFileTypes: true }).catch(() => [])) if (e.isDirectory()) starts.push(join(cloud, e.name))

// Breadth first, three levels under each place, folder names only.
const found = new Set()
if (['icloud', 'icloud drive'].includes(want)) found.add(ICLOUD)
let seen = 0
for (const start of starts.filter(Boolean)) {
  const from = resolve(start)
  if (basename(from).toLowerCase() === want) found.add(from)
  let level = [from]
  for (let depth = 0; depth < 3 && level.length && seen < 20000; depth++) {
    const next = []
    for (const dir of level) {
      for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
        if (!e.isDirectory() || e.name.startsWith('.') || SKIP.has(e.name)) continue
        const p = join(dir, e.name)
        seen++
        if (e.name.toLowerCase() === want) found.add(p)
        next.push(p)
      }
    }
    level = next
  }
}
const out = []
for (const p of found) out.push({ path: p, desks: await desksIn(p) })
console.log(JSON.stringify(out, null, 2))
