// An Obsidian .base as a read-only table: filters, columns, sort, views, and
// a notice for what Naveta does not read. The .base file is never written.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { settled, startNaveta } from './naveta.js'

let n
const errors = []
test.beforeEach(async ({ page }) => {
  n = await startNaveta()
  errors.length = 0
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => m.type() === 'error' && errors.push(m.text()))
})
test.afterEach(async () => {
  const seen = [...errors]
  await n.stop()
  expect(seen).toEqual([])
})

const BASE = `filters:
  and:
    - file.inFolder("Books")
    - file.ext == "md"
    - file.hasLink("Shelf")
properties:
  status:
    displayName: Status
formulas:
  age: "2026 - year"
  odd: "year.whatever()"
views:
  - type: table
    name: All
    order: [file.name, status, year, formula.age, formula.odd]
    sort:
      - property: year
        direction: asc
  - type: table
    name: Fav
    filters:
      or:
        - file.hasTag("fav")
    order: [file.name]
  - type: table
    name: Odd
    filters:
      not:
        - mystery(1)
  - type: cards
    name: Cards
`

async function books() {
  const dir = join(n.vaults, 'Work', 'Books')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'Dune.md'), '---\nstatus: read\nyear: 1965\ntags: [fav]\n---\nSand.\n')
  await writeFile(join(dir, 'Neuromancer.md'), '---\nstatus: reading\nyear: 1984\n---\nNeon.\n')
  await writeFile(join(dir, 'Foundation.md'), '---\nstatus: read\nyear: 1951\n---\nPsychohistory. #fav/sci\n\n```\n#notatag\n```\n')
  await writeFile(join(n.vaults, 'Work', 'Elsewhere.md'), '---\nstatus: read\n---\nNot a book.\n')
  const file = join(n.vaults, 'Work', 'Books.base')
  await writeFile(file, BASE)
  return file
}
async function openBase(page, path) {
  await page.goto(`${n.url}/?p=${encodeURIComponent(path)}`)
  await page.waitForFunction(p => window.naveta?.active?.path === p, path)
  await settled(page)
  return page.locator('.desk.current .main .viewer.base')
}
const rows = base => base.locator('tbody tr').evaluateAll(trs => trs.map(tr => [...tr.cells].map(c => c.textContent)))

test('a .base shows its views: filters, columns, sort, and what it cannot read', async ({ page }) => {
  const file = await books()
  const base = await openBase(page, 'Work/Books.base')
  await expect(base.locator('.base-tabs button')).toHaveText(['All', 'Fav', 'Odd', 'Cards'])
  await expect(base.locator('th')).toHaveText(['Name', 'Status', 'year', 'age', 'odd'])
  expect(await rows(base)).toEqual([
    ['Foundation', 'read', '1951', '75', ''],
    ['Dune', 'read', '1965', '61', ''],
    ['Neuromancer', 'reading', '1984', '42', ''],
  ])
  await expect(base.locator('.base-note').first()).toContainText('formula.odd')
  await expect(base.locator('.base-note').first()).toContainText('file.hasLink("Shelf")')

  // Tags from the properties and from the text (nested #fav/sci counts as fav; code does not).
  await base.locator('.base-tabs button', { hasText: 'Fav' }).click()
  expect((await rows(base)).map(r => r[0]).sort()).toEqual(['Dune', 'Foundation'])

  // A filter it cannot read is not applied, and named.
  await base.locator('.base-tabs button', { hasText: 'Odd' }).click()
  expect(await rows(base)).toHaveLength(3)
  await expect(base.locator('.base-note').first()).toContainText('mystery(1)')

  await base.locator('.base-tabs button', { hasText: 'Cards' }).click()
  await expect(base.locator('table')).toHaveCount(0)
  await expect(base.locator('.base-note')).toContainText('cards view')

  // A row opens its note; the .base was never written.
  await base.locator('.base-tabs button', { hasText: 'All' }).click()
  await base.locator('tbody tr', { hasText: 'Dune' }).click()
  await page.waitForFunction(() => window.naveta.active.path === 'Work/Books/Dune.md')
  expect(await readFile(file, 'utf8')).toBe(BASE)
})

test('a .base that is not YAML says so; a vault outside the configured ones is refused', async ({ page }) => {
  await writeFile(join(n.vaults, 'Work', 'Broken.base'), 'views: [\n')
  const base = await openBase(page, 'Work/Broken.base')
  await expect(base.locator('.base-note')).toContainText('could not be read')
  await expect(base.locator('table')).toHaveCount(0)
  for (const v of ['../x', 'Nope', '']) expect((await page.request.get(`${n.url}/api/fronts?vault=${encodeURIComponent(v)}`)).status()).toBe(400)
})
