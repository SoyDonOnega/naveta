// Naveta cloned into a folder with a space and an accent in its path
// (as in "My Drive") serves its page and installs its skill.
import { execFile, spawn } from 'node:child_process'
import { cp, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { expect, test } from '@playwright/test'

const REPO = fileURLToPath(new URL('..', import.meta.url))
let dir, here
test.beforeAll(async () => {
  dir = await realpath(await mkdtemp(join(tmpdir(), 'naveta-install-'))) // macOS's temp folder is a link
  here = join(dir, 'My Drive é', 'naveta')
  for (const p of ['server.js', 'package.json', 'src', 'public', 'scripts', 'skills']) await cp(join(REPO, p), join(here, p), { recursive: true })
  await symlink(join(REPO, 'node_modules'), join(here, 'node_modules'))
})
test.afterAll(async () => rm(dir, { recursive: true, force: true }))

test('the page loads from such a folder', async () => {
  const port = await new Promise(ok => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address()
      s.close(() => ok(port))
    })
  })
  const vault = join(dir, 'vault')
  await cp(join(REPO, 'demo', 'Ideas'), vault, { recursive: true })
  const server = spawn(process.execPath, [join(here, 'server.js')], { env: { ...process.env, VAULT_ROOT: vault, PORT: String(port), NAVETA_CONFIG: join(dir, 'none.json') } })
  try {
    await expect.poll(() => fetch(`http://127.0.0.1:${port}/api/config`).then(r => r.ok, () => false), { timeout: 20_000 }).toBe(true)
    const r = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(20_000) })
    expect(await r.text()).toContain('<html')
  } finally {
    server.kill()
  }
})

test('the skill installs from such a folder and records where it is', async () => {
  const project = join(dir, 'project')
  await promisify(execFile)(process.execPath, [join(here, 'scripts', 'skill.js'), '--project', project])
  const install = JSON.parse(await readFile(join(project, '.claude', 'skills', 'naveta', 'install.json'), 'utf8'))
  expect(await readFile(join(install.folder, 'server.js'), 'utf8')).toContain('naveta server')
})
