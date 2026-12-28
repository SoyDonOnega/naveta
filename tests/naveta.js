// Starts a Naveta on a fresh copy of demo/ and a free port; stop() ends it.
// Each test gets its own copy, so nothing a test writes reaches demo/.
import { spawn } from 'node:child_process'
import { cp, mkdtemp, readFile, readdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = join(dirname(fileURLToPath(import.meta.url)), '..')

const freePort = () =>
  new Promise(ok => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => ok(port))
    })
  })

export async function startNaveta() {
  const dir = await mkdtemp(join(tmpdir(), 'naveta-test-'))
  const vaults = join(dir, 'vaults')
  await cp(join(HERE, 'demo'), vaults, { recursive: true, filter: src => !src.endsWith('naveta.demo.json') })
  const demo = JSON.parse(await readFile(join(HERE, 'demo', 'naveta.demo.json'), 'utf8'))
  const port = await freePort()
  const config = join(dir, 'naveta.json')
  await writeFile(config, JSON.stringify({ ...demo, root: vaults, port }))
  const server = spawn(process.execPath, [join(HERE, 'server.js'), '--config', config], { stdio: 'pipe' })
  const url = `http://127.0.0.1:${port}`
  for (let i = 0; ; i++) {
    if (await fetch(`${url}/api/config`).then(r => r.ok, () => false)) break
    if (i > 100) throw new Error('naveta did not start')
    await new Promise(r => setTimeout(r, 50))
  }
  const stop = () => new Promise(ok => (server.exitCode !== null || server.signalCode !== null ? ok() : (server.once('exit', ok), server.kill())))
  return { url, dir, vaults, config, server, stop }
}

// Every Markdown note in a folder, as paths relative to it.
export async function notesIn(root) {
  const out = []
  for (const e of await readdir(root, { withFileTypes: true, recursive: true })) {
    if (e.isFile() && e.name.endsWith('.md')) out.push(join(e.parentPath, e.name).slice(root.length + 1))
  }
  return out
}

// Moves the mouse off the left edge (which shows the sidebar) and waits until the
// current desk has finished sliding in, so clicks land where they aim.
export async function settled(page) {
  await page.mouse.move(640, 400)
  await page.waitForFunction(
    () => new Promise(ok => {
      const at = () => document.querySelector('.desk.current')?.getBoundingClientRect().x
      const a = at()
      setTimeout(() => ok(a === 0 && at() === 0 && !document.body.classList.contains('side-shown')), 150)
    }),
  )
}
