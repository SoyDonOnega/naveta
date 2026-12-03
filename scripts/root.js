#!/usr/bin/env node
// naveta root: the folder whose subfolders are the desks (your vaults).
//
//   node scripts/root.js <name> [--from <folder>]   lists folders with that name
//   node scripts/root.js --set <folder>             makes it the root in naveta.config.json
//
// The search looks, in this order, at the folder Claude Code is in (--from),
// your home folder, cloud folders (Google Drive, OneDrive, Dropbox, iCloud),
// a few levels deep. It reads folder names only, never notes.
import { readFile, writeFile, readdir, stat } from 'node:fs/promises'
import { join, resolve, dirname } from 'node:path'
import { homedir } from 'node:os'

const HERE = resolve(dirname(new URL(import.meta.url).pathname), '..')
const CONFIG = process.env.NAVETA_CONFIG ?? join(HERE, 'naveta.config.json')
const SKIP = new Set(['node_modules', 'Library', 'Applications', '.Trash'])
const argv = process.argv.slice(2)
const flag = n => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : undefined)

const isDir = p => stat(p).then(s => s.isDirectory(), () => false)
const isVault = p => isDir(join(p, '.obsidian'))

async function vaultsIn(root) {
  const dirs = (await readdir(root, { withFileTypes: true }).catch(() => []))
    .filter(e => e.isDirectory() && !e.name.startsWith('.') && !SKIP.has(e.name))
    .map(e => e.name)
  const vaults = []
  for (const d of dirs) if (await isVault(join(root, d))) vaults.push(d)
  return vaults.length ? vaults : dirs
}

if (flag('--set')) {
  const root = resolve(flag('--set').replace(/^~(?=$|\/)/, homedir()))
  if (!(await isDir(root))) {
    console.error(`Not a folder: ${root}`)
    process.exit(1)
  }
  const config = JSON.parse(await readFile(CONFIG, 'utf8').catch(() => '{}'))
  config.root = root
  await writeFile(CONFIG, `${JSON.stringify(config, null, 2)}\n`)
  console.log(JSON.stringify({ root, desks: await vaultsIn(root) }))
  process.exit(0)
}

const name = argv.find((a, i) => !a.startsWith('--') && argv[i - 1] !== '--from')
if (!name) {
  console.error('Usage: node scripts/root.js <name> [--from <folder>] | --set <folder>')
  process.exit(1)
}
const want = name.toLowerCase()
const home = homedir()
const starts = [flag('--from'), home]
for (const base of [join(home, 'Library', 'CloudStorage'), join(home, 'Library', 'Mobile Documents', 'com~apple~CloudDocs')]) {
  if (base.endsWith('CloudDocs')) starts.push(base)
  else for (const e of await readdir(base, { withFileTypes: true }).catch(() => [])) if (e.isDirectory()) starts.push(join(base, e.name))
}

// Breadth first, three levels under each place, folder names only.
const found = new Set()
let seen = 0
for (const start of starts.filter(Boolean)) {
  const from = resolve(start)
  if (from.split('/').pop().toLowerCase() === want) found.add(from)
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
for (const p of found) out.push({ path: p, desks: await vaultsIn(p) })
console.log(JSON.stringify(out, null, 2))
