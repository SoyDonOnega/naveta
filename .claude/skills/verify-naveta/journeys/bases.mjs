// An Obsidian .base as a read-only table: views as tabs, a row opens its note.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export default async ({ page, run, expect, openNote, settle, shot, step }) => {
  const dir = join(run.vaults, 'Work', 'Books')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'Dune.md'), '---\nstatus: read\nyear: 1965\ntags: [fav]\n---\nSand.\n')
  await writeFile(join(dir, 'Neuromancer.md'), '---\nstatus: reading\nyear: 1984\n---\nNeon.\n')
  await writeFile(join(dir, 'Foundation.md'), '---\nstatus: read\nyear: 1951\n---\nPsychohistory.\n')
  const file = join(run.vaults, 'Work', 'Books.base')
  const source = `filters:
  and:
    - file.inFolder("Books")
    - file.ext == "md"
    - file.hasLink("Shelf")
properties:
  status:
    displayName: Status
  year:
    displayName: Year
views:
  - type: table
    name: All
    order: [file.name, status, year]
    sort:
      - property: year
        direction: ASC
  - type: table
    name: Fav
    filters: file.hasTag("fav")
`
  await writeFile(file, source)

  await openNote('Work/Welcome.md')
  await settle()
  await expect(page.locator('nav a', { hasText: 'Books.base' })).toBeVisible()
  step('open the sidebar', 'Books.base is listed under Work')

  await page.keyboard.press('ControlOrMeta+Alt+k')
  await page.keyboard.type('Books.base')
  await page.keyboard.press('Enter')
  const base = page.locator('.desk.current .main .viewer.base')
  await expect(base.locator('th')).toHaveText(['Name', 'Status', 'Year'])
  await expect(base.locator('tbody tr td:first-child')).toHaveText(['Foundation', 'Dune', 'Neuromancer'])
  await expect(base.locator('.base-note').first()).toContainText('file.hasLink("Shelf")')
  await shot('base-all')
  step('Cmd+Option+K, Books.base', 'three books by year; columns Name, Status, Year; the unread hasLink filter is named')

  await base.locator('.base-tabs button', { hasText: 'Fav' }).click()
  await expect(base.locator('tbody tr')).toHaveCount(1)
  await shot('base-fav')
  step('click the Fav tab', 'one row: Dune')

  await base.locator('tbody tr').click()
  await expect.poll(() => page.evaluate(() => window.naveta.active.path)).toBe('Work/Books/Dune.md')
  if ((await readFile(file, 'utf8')) !== source) throw new Error('the .base file changed')
  step('click the row', 'Dune opens; Books.base is byte for byte as written')
}
