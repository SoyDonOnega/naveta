#!/usr/bin/env node
// Drives a real Naveta for verification: its own copy of demo/, its own port,
// its own folder of evidence that outlives the run.
//
//   control.mjs launch                 start one; prints {run, url, ...}
//   control.mjs doctor <run>           is this instance ours, up and built?
//   control.mjs drive  <run> <journey> run journeys/<journey>.mjs in Chromium
//   control.mjs stop   <run>           kill what launch started, keep evidence
import { spawn } from 'node:child_process'
import { cp, mkdir, readFile, readdir, rm, stat, writeFile, appendFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SKILL = dirname(fileURLToPath(import.meta.url))
const REPO = resolve(SKILL, '../../..')
const BASE = join(tmpdir(), 'naveta-verify')
const [cmd, runId, journey] = process.argv.slice(2)
const out = o => console.log(JSON.stringify(o, null, 2))
const fail = m => (console.error(`verify-naveta: ${m}`), process.exit(1))
const runDir = id => join(BASE, id)
const readRun = async id => JSON.parse(await readFile(join(runDir(id), 'run.json'), 'utf8').catch(() => fail(`no run ${id} in ${BASE}`)))
const alive = pid => { try { return process.kill(pid, 0) } catch { return false } }
const freePort = () => new Promise(ok => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => ok(port)) }) })

async function launch() {
  const id = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
  const dir = runDir(id)
  const vaults = join(dir, 'vaults')
  const evidence = join(dir, 'evidence')
  await mkdir(evidence, { recursive: true })
  await cp(join(REPO, 'demo'), vaults, { recursive: true, filter: s => !s.endsWith('naveta.demo.json') })
  const demo = JSON.parse(await readFile(join(REPO, 'demo', 'naveta.demo.json'), 'utf8'))
  const port = await freePort()
  const config = join(dir, 'naveta.json')
  await writeFile(config, JSON.stringify({ ...demo, root: vaults, port }))
  const server = spawn(process.execPath, [join(REPO, 'server.js'), '--config', config], { detached: true, stdio: ['ignore', 'ignore', 'ignore'] })
  server.unref()
  const url = `http://127.0.0.1:${port}`
  for (let i = 0; ; i++) {
    const ok = await fetch(`${url}/`).then(r => r.ok && r.text().then(t => t.includes('app.js')), () => false)
    if (ok) break
    if (i > 100) fail('server did not become usable')
    await new Promise(r => setTimeout(r, 100))
  }
  const run = { run: id, url, port, pid: server.pid, dir, vaults, config, evidence }
  await writeFile(join(dir, 'run.json'), JSON.stringify(run, null, 2))
  out(run)
}

async function doctor(id) {
  const run = await readRun(id)
  const problems = []
  if (!alive(run.pid)) problems.push(`server pid ${run.pid} is not running`)
  const cfg = await fetch(`${run.url}/api/config`).then(r => r.json(), () => null)
  if (!cfg) problems.push(`${run.url} does not answer`)
  else {
    if (resolve(cfg.folder) !== REPO) problems.push(`port answered by another Naveta (${cfg.folder})`)
    if (resolve(cfg.config) !== run.config) problems.push(`port answered with another config (${cfg.config})`)
  }
  const built = await stat(join(REPO, 'public', 'app.js')).catch(() => null)
  const newest = Math.max(...(await Promise.all((await readdir(join(REPO, 'src'))).map(f => stat(join(REPO, 'src', f)).then(s => s.mtimeMs)))))
  if (!built) problems.push('public/app.js missing: run npm run build')
  else if (built.mtimeMs < newest) problems.push('public/app.js is older than src/: run npm run build')
  if (!(await stat(join(REPO, 'public', 'pdf.worker.mjs')).catch(() => null))) problems.push('public/pdf.worker.mjs missing: run npm run build')
  out({ run: id, url: run.url, ok: problems.length === 0, problems })
  if (problems.length) process.exit(1)
}

async function drive(id, name) {
  const run = await readRun(id)
  const file = join(SKILL, 'journeys', `${name}.mjs`)
  const { default: journey } = await import(file).catch(e => fail(`cannot load ${file}: ${e.message}`))
  const { chromium, expect } = await import(join(REPO, 'node_modules', '@playwright', 'test', 'index.mjs'))
  const evidence = join(run.evidence, name)
  await mkdir(evidence, { recursive: true })
  const browser = await chromium.launch()
  const page = await browser.newPage({ viewport: { width: 1280, height: 811 } })
  const errors = []
  page.on('pageerror', e => errors.push(`pageerror: ${e.message}`))
  page.on('console', m => m.type() === 'error' && errors.push(`console: ${m.text()}`))
  const steps = []
  const shot = async label => {
    const path = join(evidence, `${String(steps.length + 1).padStart(2, '0')}-${label}.png`)
    await page.screenshot({ path })
    return path
  }
  const step = (what, result) => steps.push({ what, result })
  // Off the left edge (which shows the sidebar), and wait until the desk has slid in.
  const settle = async () => {
    await page.mouse.move(640, 400)
    await page.waitForFunction(() => new Promise(ok => {
      const at = () => document.querySelector('.desk.current')?.getBoundingClientRect().x
      const a = at()
      setTimeout(() => ok(a === 0 && at() === 0 && !document.body.classList.contains('side-shown')), 150)
    }))
  }
  const openNote = async path => {
    await page.goto(`${run.url}/?p=${encodeURIComponent(path)}`)
    await page.waitForFunction(p => window.naveta?.active?.path === p, path)
    await settle()
  }
  // Put the caret at the end of a block, as a click after its last word does.
  // (The End key only reaches the end of the visual line.)
  const caretAtEnd = async block => {
    await block.click()
    await block.evaluate(el => {
      const r = document.createRange()
      r.selectNodeContents(el)
      r.collapse(false)
      getSelection().removeAllRanges()
      getSelection().addRange(r)
    })
    await page.waitForTimeout(100)
  }
  let verdict = 'pass'
  let reason = ''
  try {
    await journey({ page, browser, run, expect, shot, step, settle, openNote, caretAtEnd, evidence })
    if (errors.length) ((verdict = 'fail'), (reason = 'page errors'))
  } catch (e) {
    verdict = 'fail'
    reason = e.message.split('\n')[0]
    await shot('failure').catch(() => {})
  }
  await browser.close()
  const report = { journey: name, verdict, reason, steps, errors, evidence }
  await writeFile(join(evidence, 'report.json'), JSON.stringify(report, null, 2))
  await appendFile(join(run.evidence, 'runs.tsv'), `${new Date().toISOString()}\t${name}\t${verdict}\t${reason}\n`)
  out(report)
  if (verdict !== 'pass') process.exit(1)
}

async function stopRun(id) {
  const run = await readRun(id)
  if (alive(run.pid)) process.kill(run.pid)
  for (let i = 0; i < 50 && alive(run.pid); i++) await new Promise(r => setTimeout(r, 100))
  await rm(run.vaults, { recursive: true, force: true })
  await rm(run.config, { force: true })
  const kept = await readdir(run.evidence)
  out({ run: id, stopped: !alive(run.pid), evidence: run.evidence, kept })
}

if (cmd === 'launch') await launch()
else if (cmd === 'doctor' && runId) await doctor(runId)
else if (cmd === 'drive' && runId && journey) await drive(runId, journey)
else if (cmd === 'stop' && runId) await stopRun(runId)
else fail('usage: control.mjs launch | doctor <run> | drive <run> <journey> | stop <run>')
