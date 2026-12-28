// The file API: a save is all or nothing, conflicts are refused, and the
// server says which Naveta it is.
import { existsSync } from 'node:fs'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from '@playwright/test'
import { startNaveta } from './naveta.js'

let n
test.beforeEach(async () => (n = await startNaveta()))
test.afterEach(async () => n.stop())

const put = (body, url = n.url) =>
  fetch(`${url}/api/note`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
const note = async path => (await fetch(`${n.url}/api/note?path=${encodeURIComponent(path)}`)).json()

test('a crash during a save leaves the old note or the new one, never a piece', async () => {
  const path = 'Work/Welcome.md'
  const file = join(n.vaults, path)
  const tmp = join(n.vaults, 'Work', '.Welcome.md.naveta-tmp')
  const before = await readFile(file, 'utf8')
  const text = `${'A long line of text to write. '.repeat(250_000)}\n`
  const { mtimeMs } = await note(path)
  put({ path, text, mtimeMs }).catch(() => {})
  // Kill the server the moment the write has started.
  for (let i = 0; i < 5000; i++) {
    if (existsSync(tmp) || (await stat(file)).size !== before.length) break
    await new Promise(r => setImmediate(r))
  }
  n.server.kill('SIGKILL')
  await new Promise(r => n.server.once('exit', r))
  expect([before, text]).toContain(await readFile(file, 'utf8'))
})

test('a save over a note changed on disk is refused', async () => {
  const path = 'Ideas/Coffee Robot.md'
  const { text, mtimeMs } = await note(path)
  const r = await put({ path, text: `${text}more\n`, mtimeMs: mtimeMs - 1000 })
  expect(r.status).toBe(409)
  expect(await readFile(join(n.vaults, path), 'utf8')).toBe(text)
})

test('a save leaves no hidden file behind and keeps the note visible', async () => {
  const path = 'Ideas/Coffee Robot.md'
  const { text, mtimeMs } = await note(path)
  expect((await put({ path, text: `${text}more\n`, mtimeMs })).status).toBe(200)
  expect(existsSync(join(n.vaults, 'Ideas', '.Coffee Robot.md.naveta-tmp'))).toBe(false)
  const tree = JSON.stringify(await (await fetch(`${n.url}/api/tree`)).json())
  expect(tree).toContain('Coffee Robot.md')
  expect(tree).not.toContain('naveta-tmp')
})

test('the server says which Naveta it is', async () => {
  const c = await (await fetch(`${n.url}/api/config`)).json()
  expect(c.folder).toBe(fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, ''))
  expect(c.config).toBe(n.config)
})

test('a second Naveta on a busy port stops with a clear message', async () => {
  const { spawn } = await import('node:child_process')
  const port = new URL(n.url).port
  const other = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: port, VAULT_ROOT: n.vaults } })
  let err = ''
  other.stderr.on('data', d => (err += d))
  const code = await new Promise(r => other.once('exit', r))
  expect(code).toBe(1)
  expect(err).toContain('already in use')
})

test('two saves of one note at once: one lands whole, the other is refused', async () => {
  const path = 'Ideas/Coffee Robot.md'
  for (let i = 0; i < 20; i++) {
    const { mtimeMs } = await note(path)
    const texts = [`${'a'.repeat(6000)}${i}\n`, `${'b'.repeat(5000)}${i}\n`]
    const status = await Promise.all(texts.map(text => put({ path, text, mtimeMs }).then(r => r.status)))
    expect([...status].sort()).toEqual([200, 409])
    expect(await readFile(join(n.vaults, path), 'utf8')).toBe(texts[status.indexOf(200)])
  }
})

test('a move rewrites links, but not the ones written inside code', async () => {
  const text = [
    'See [[Coffee Robot]] and [[Coffee Robot#The `brew` step|brew]].',
    'Inline `[[Coffee Robot]]` stays.',
    '```', '[[Coffee Robot]]', '```',
    '> ~~~', '> ![[Coffee Robot]]', '> ~~~',
    'After [[Coffee Robot]].', '',
  ].join('\r\n')
  await writeFile(join(n.vaults, 'Ideas', 'Links.md'), text)
  const r = await fetch(`${n.url}/api/rename`, { method: 'POST', body: JSON.stringify({ from: 'Ideas/Coffee Robot.md', to: 'Ideas/Tea Robot.md' }) })
  expect(r.status).toBe(200)
  expect(await readFile(join(n.vaults, 'Ideas', 'Links.md'), 'utf8')).toBe(
    text
      .replace('See [[Coffee Robot]] and [[Coffee Robot#', 'See [[Tea Robot]] and [[Tea Robot#')
      .replace('After [[Coffee Robot]]', 'After [[Tea Robot]]'),
  )
})
