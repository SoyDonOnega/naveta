#!/usr/bin/env node
// naveta setup: finds your vaults, writes naveta.config.json, builds the
// editor and installs the /naveta skill in the folder you open in your
// coding agent (Claude Code, Codex, GitHub Copilot, Cursor...). It also adds
// a `naveta: <folder>` entry to .claude/launch.json for Claude Code's browser pane.
//
//   npm run setup                                   asks for the paths
//   npm run setup -- --root <folder> --project <folder> [--port 4321] [--user] [--yes]
//
// --root     the folder that holds your vault(s): a folder with several vaults
//            in it, or a single vault (a folder with .obsidian/ inside)
// --project  the folder you open in your coding agent; the skill goes there
//            (defaults to --root)
// --user     also installs the skill in your home folder, for every session
import { fileURLToPath } from 'node:url'
import { readFile, writeFile, readdir, stat, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, dirname, basename, resolve } from 'node:path'
import { homedir } from 'node:os'
import { createInterface } from 'node:readline/promises'
import { execSync } from 'node:child_process'
import { createServer as createNetServer } from 'node:net'
import { installSkill } from './skill.js'

const HERE = resolve(dirname(fileURLToPath(import.meta.url)), '..')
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
let root = args.root ? expand(args.root) : expand(await ask('Folder with your notes (one or more vaults, or plain folders of .md files)', ''))
if (!root || !existsSync(root)) {
  console.error(`Not found: ${root || '(empty)'}`)
  process.exit(1)
}
let vaults
if (await isVault(root)) {
  // A single vault: the vault itself is the root and the only desk; the
  // folders next to it never show.
  vaults = [basename(root)]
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
    } else {
      vaults = dirs
    }
    console.log('No vault found: using plain folders of Markdown files.')
  }
}
console.log(`\nVaults found (one desk each, in this order): ${vaults.join(', ')}`)
const order = await ask('Order of the desks, comma separated', vaults.join(', '))
vaults = String(order).split(',').map(v => v.trim()).filter(v => vaults.includes(v))

// 2. Config.
// A port is free when nothing listens on it on this machine.
const portFree = port => new Promise(ok => {
  const s = createNetServer().once('error', () => ok(false)).once('listening', () => s.close(() => ok(true)))
  s.listen(port, '127.0.0.1')
})
let firstFree = 4321
while (!(await portFree(firstFree))) firstFree++
const port = Number(args.port ?? (await ask('Port', String(firstFree))))
if (!(await portFree(port))) console.log(`Port ${port} is in use now: Naveta will not start there until it is free.`)
const configPath = join(HERE, 'naveta.config.json')
const previous = JSON.parse(await readFile(configPath, 'utf8').catch(() => '{}'))
const keep = Object.fromEntries((previous.vaults ?? []).filter(v => typeof v === 'object').map(v => [v.name, v]))
const config = { root, port, vaults: vaults.map(v => keep[v] ?? v) }
await writeFile(configPath, `${JSON.stringify(config, null, 2)}\n`)
console.log(`Wrote ${configPath}`)

// 3. Build the editor.
console.log('Building the editor...')
execSync('npm run build --silent', { cwd: HERE, stdio: 'inherit' })

// 4. .claude/launch.json in the project, for Claude Code's browser pane.
const project = expand(args.project ?? (await ask('Folder you open in your coding agent (the /naveta skill goes there)', join(root))))
const launchPath = join(project, '.claude', 'launch.json')
const launch = JSON.parse(await readFile(launchPath, 'utf8').catch(() => '{"version":"0.0.1","configurations":[]}'))
// Named after the folder (`naveta: Notes`), so several Navetas tell apart in the list
// of servers. Replaces the main entry, whatever it was called before.
const icloud = join(homedir(), 'Library', 'Mobile Documents', 'com~apple~CloudDocs')
const entry = `naveta: ${resolve(root) === icloud ? 'iCloud' : basename(root)}`
const server = join(HERE, 'server.js')
launch.configurations = (launch.configurations ?? []).filter(c => c.name !== entry && !(c.name?.startsWith('naveta') && c.runtimeArgs?.length === 1 && c.runtimeArgs[0] === server))
launch.configurations.push({
  name: entry,
  runtimeExecutable: 'node',
  runtimeArgs: [join(HERE, 'server.js')],
  port,
})
await mkdir(dirname(launchPath), { recursive: true })
await writeFile(launchPath, `${JSON.stringify(launch, null, 2)}\n`)
console.log(`Wrote ${launchPath}`)

// 5. The /naveta skill: .agents/skills for agents that follow the Agent
// Skills format, .claude/skills for Claude Code. install.json tells the
// skill where Naveta is. With --user (or a yes), also in your home folder,
// so /naveta shows up in every session, whatever folder it is open on.
for (const to of await installSkill(project, port)) console.log(`Installed the /naveta skill in ${to}`)
const user = args.user || /^y/i.test(await ask('Also install /naveta for every session, in any folder? (y/n)', 'n'))
if (user) for (const to of await installSkill(homedir(), port)) console.log(`Installed the /naveta skill in ${to}`)

rl.close()
console.log(`
Done. In your coding agent, opened on ${user ? 'any folder' : project}, type:
  /naveta              open it beside the chat
  /naveta Notes        use the folder called Notes (its vaults become desks)
  /naveta open league  open the note that matches "league"
  /naveta make Home warmer   change how a desk looks
Or run it yourself:  npm start   then open http://127.0.0.1:${port}
`)
