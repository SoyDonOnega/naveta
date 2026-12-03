#!/usr/bin/env node
// naveta setup: finds your vaults, writes naveta.config.json, builds
// the editor and adds a `naveta` entry to .claude/launch.json so Claude
// Code can start it and open it in its browser pane.
//
//   npm run setup                                   asks for the paths
//   npm run setup -- --root <folder> --project <folder> [--port 4321] [--yes]
//
// --root     the folder that holds your vault(s): a folder with several vaults
//            in it, or a single vault (a folder with .obsidian/ inside)
// --project  the folder you open in Claude Code; .claude/launch.json goes there
//            (defaults to --root)
import { readFile, writeFile, readdir, stat, mkdir, copyFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, dirname, basename, resolve } from 'node:path'
import { homedir } from 'node:os'
import { createInterface } from 'node:readline/promises'
import { execSync } from 'node:child_process'

const HERE = resolve(dirname(new URL(import.meta.url).pathname), '..')
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => {
    if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1]?.startsWith('--') || all[i + 1] === undefined ? true : all[i + 1]])
    return acc
  }, []),
)
const expand = p => resolve(String(p).replace(/^~(?=$|\/)/, homedir()))
const rl = createInterface({ input: process.stdin, output: process.stdout })
const ask = async (q, def) => {
  if (args.yes) return def
  const a = (await rl.question(def ? `${q} [${def}]: ` : `${q}: `)).trim()
  return a || def
}
const isVault = async dir => !!(await stat(join(dir, '.obsidian')).catch(() => null))

// 1. Where the vaults are.
let root = args.root ? expand(args.root) : expand(await ask('Folder with your notes (one or more Obsidian vaults, or plain folders of .md files)', ''))
if (!root || !existsSync(root)) {
  console.error(`Not found: ${root || '(empty)'}`)
  process.exit(1)
}
let vaults
if (await isVault(root)) {
  // A single vault: the desk is the vault itself; paths are served from its parent.
  vaults = [basename(root)]
  root = dirname(root)
} else {
  const dirs = (await readdir(root, { withFileTypes: true }))
    .filter(e => e.isDirectory() && !e.name.startsWith('.'))
    .map(e => e.name)
    .sort((a, b) => a.localeCompare(b))
  vaults = []
  for (const d of dirs) if (await isVault(join(root, d))) vaults.push(d)
  if (vaults.length === 0) {
    // No Obsidian here: plain folders of Markdown work too (local, iCloud,
    // OneDrive, Google Drive...). Notes right in the folder: one desk for the
    // folder; otherwise one desk per subfolder.
    const hasNotes = (await readdir(root)).some(f => f.toLowerCase().endsWith('.md'))
    if (hasNotes || dirs.length === 0) {
      vaults = [basename(root)]
      root = dirname(root)
    } else {
      vaults = dirs
    }
    console.log('No Obsidian vault found: using plain folders of Markdown files.')
  }
}
console.log(`\nVaults found (one desk each, in this order): ${vaults.join(', ')}`)
const order = await ask('Order of the desks, comma separated', vaults.join(', '))
vaults = String(order).split(',').map(v => v.trim()).filter(v => vaults.includes(v))

// 2. Config.
const port = Number(args.port ?? (await ask('Port', '4321')))
const configPath = join(HERE, 'naveta.config.json')
const previous = JSON.parse(await readFile(configPath, 'utf8').catch(() => '{}'))
const keep = Object.fromEntries((previous.vaults ?? []).filter(v => typeof v === 'object').map(v => [v.name, v]))
const config = { root, port, vaults: vaults.map(v => keep[v] ?? v) }
await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`)
console.log(`Wrote ${configPath}`)

// 3. Build the editor.
console.log('Building the editor...')
execSync('npm run build --silent', { cwd: HERE, stdio: 'inherit' })

// 4. .claude/launch.json in the Claude Code project.
const project = expand(args.project ?? (await ask('Folder you open in Claude Code (for .claude/launch.json)', join(root))))
const launchPath = join(project, '.claude', 'launch.json')
const launch = JSON.parse(await readFile(launchPath, 'utf8').catch(() => '{"version":"0.0.1","configurations":[]}'))
launch.configurations = (launch.configurations ?? []).filter(c => c.name !== 'naveta')
launch.configurations.push({
  name: 'naveta',
  runtimeExecutable: 'node',
  runtimeArgs: [join(HERE, 'server.js')],
  port,
})
await mkdir(dirname(launchPath), { recursive: true })
await writeFile(launchPath, `${JSON.stringify(launch, null, 2)}\n`)
console.log(`Wrote ${launchPath}`)

// 5. The /naveta skill, next to the launch entry it reads.
const skillFrom = join(HERE, 'skills', 'naveta')
const skillTo = join(project, '.claude', 'skills', 'naveta')
await mkdir(skillTo, { recursive: true })
for (const f of await readdir(skillFrom)) await copyFile(join(skillFrom, f), join(skillTo, f))
console.log(`Installed the /naveta skill in ${skillTo}`)

rl.close()
console.log(`
Done. In Claude Code (desktop app), opened on ${project}, type:
  /naveta              open it in the browser pane
  /naveta tortilla     open the note that matches "tortilla"
  /naveta make Home warmer   change how a desk looks
Or run it yourself:  npm start   then open http://127.0.0.1:${port}
`)
