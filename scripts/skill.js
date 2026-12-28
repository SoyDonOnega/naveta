#!/usr/bin/env node
// naveta skill: installs the /naveta skill, with an install.json that says
// where this Naveta is. Only the skill: your config, vaults and launch.json
// stay as they are.
//
//   npm run skill -- --user              for every session: ~/.agents/skills and ~/.claude/skills
//   npm run skill -- --project <folder>  for one folder: <folder>/.agents/skills and .claude/skills
//
// .agents/skills is read by agents that follow the Agent Skills format,
// .claude/skills by Claude Code. Run it again after an update to refresh the copies.
import { fileURLToPath } from 'node:url'
import { readFile, writeFile, readdir, mkdir, copyFile } from 'node:fs/promises'
import { join, dirname, resolve } from 'node:path'
import { homedir } from 'node:os'

const HERE = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// Copies skills/naveta into <base>/.agents/skills/naveta and <base>/.claude/skills/naveta.
export async function installSkill(base, port) {
  const from = join(HERE, 'skills', 'naveta')
  const done = []
  for (const dir of ['.agents', '.claude']) {
    const to = join(base, dir, 'skills', 'naveta')
    await mkdir(to, { recursive: true })
    for (const f of await readdir(from)) await copyFile(join(from, f), join(to, f))
    await writeFile(join(to, 'install.json'), `${JSON.stringify({ folder: HERE, port }, null, 2)}\n`)
    done.push(to)
  }
  return done
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2)
  const project = argv.includes('--project') ? argv[argv.indexOf('--project') + 1] : undefined
  if (!argv.includes('--user') && !project) {
    console.error('Usage: npm run skill -- --user | --project <folder>')
    process.exit(1)
  }
  const config = JSON.parse(await readFile(join(HERE, 'naveta.config.json'), 'utf8').catch(() => '{}'))
  const port = Number(config.port ?? 4321)
  const base = project ? resolve(project.replace(/^~(?=$|\/)/, homedir())) : homedir()
  for (const to of await installSkill(base, port)) console.log(`Installed the /naveta skill in ${to}`)
  console.log('It shows up in a new session.')
}
