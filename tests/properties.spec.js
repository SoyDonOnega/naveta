// A note's properties as fields: edits change only their own lines.
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { add, parse, remove, setValue } from '../src/props.js'
import { settled, startNaveta } from './naveta.js'

const block = lines => `---\n${lines.join('\n')}\n---\n\n`
const prop = (front, key) => parse(front).props.find(p => p.key === key)

test.describe('the properties block, as text', () => {
  test('reads each kind and writes back only the edited lines', () => {
    const front = block(['title: Draft', "quote: 'it''s'", 'count: 3', 'done: false', 'due: 2026-12-04', 'at: 2026-12-04T10:30', 'tags:', '  - a', '  - b', 'flat: [x, "y, z"]', 'empty:'])
    const { ok, props } = parse(front)
    expect(ok).toBe(true)
    expect(props.map(p => [p.key, p.kind])).toEqual([
      ['title', 'text'], ['quote', 'text'], ['count', 'number'], ['done', 'bool'], ['due', 'date'], ['at', 'datetime'], ['tags', 'list'], ['flat', 'list'], ['empty', 'text'],
    ])
    expect(prop(front, 'quote').value).toBe("it's")
    expect(prop(front, 'flat').items.map(i => i.text)).toEqual(['x', 'y, z'])
    const lines = front.split('\n')
    const only = (next, changed) => {
      const after = next.split('\n')
      const kept = lines.filter(l => !changed.includes(l))
      expect(after.filter(l => kept.includes(l))).toEqual(kept)
      return after
    }
    expect(only(setValue(front, prop(front, 'title'), 'Final: v2'), ['title: Draft'])).toContain('title: "Final: v2"')
    expect(setValue(front, prop(front, 'quote'), "a'b")).toContain("quote: 'a''b'")
    expect(setValue(front, prop(front, 'done'), true)).toContain('done: true')
    expect(setValue(front, prop(front, 'tags'), ['a', 'b', 'c'])).toContain('tags:\n  - a\n  - b\n  - c\n')
    expect(setValue(front, prop(front, 'flat'), ['x', 'y, z', 'w'])).toContain('flat: [x, "y, z", w]')
    expect(setValue(front, prop(front, 'empty'), 'yes')).toContain('empty: "yes"')
    expect(setValue(front, prop(front, 'title'), '10:30')).toContain('title: 10:30\n')
    expect(setValue(front, prop(front, 'title'), '2024')).toContain('title: "2024"')
    expect(setValue(front, prop(front, 'title'), '#tag')).toContain('title: "#tag"')
    expect(setValue(front, prop(front, 'title'), 'say "hi"')).toContain('title: say "hi"\n')
    expect(setValue(front, prop(front, 'title'), '"hi" there')).toContain('title: "\\"hi\\" there"')
    // Add and remove touch one place each.
    expect(add(front, 'owner')).toBe(front.replace('empty:\n---', 'empty:\nowner:\n---'))
    expect(remove(front, prop(front, 'tags'))).toBe(front.replace('tags:\n  - a\n  - b\n', ''))
  })

  test('keeps line endings, unindented lists and a block at the end of the file', () => {
    const crlf = '---\r\nstatus: active\r\ntags:\r\n- a\r\n---\r\n'
    const p = prop(crlf, 'tags')
    expect(p.indent).toBe('')
    expect(setValue(crlf, prop(crlf, 'status'), 'done')).toBe('---\r\nstatus: done\r\ntags:\r\n- a\r\n---\r\n')
    expect(setValue(crlf, p, ['a', 'b'])).toBe('---\r\nstatus: active\r\ntags:\r\n- a\r\n- b\r\n---\r\n')
    expect(parse('---\nk: v\n---').ok).toBe(true)
  })

  test('anything else is not read as fields', () => {
    for (const lines of [['key:value'], ['a:', '  b: c'], ['text: |', '  line'], ['# note', 'k: v'], ['k: v', 'k: w'], ['k: "\\u00e9"'], ['k: v # comment'], ['k: {a: 1}'], ['k: &x v']]) {
      expect(parse(block(lines)).ok, lines.join(' / ')).toBe(false)
    }
    expect(parse('---\nk: v\n---', false).ok).toBe(false) // closing fence runs into the text (`----`)
    expect(prop(block(['d: 2024-13-45']), 'd').kind).toBe('text')
    expect(prop(block(['list:', '  - "a: b"']), 'list').items[0].text).toBe('a: b')
    expect(parse(block(['list:', '  - - n'])).ok).toBe(false) // a nested list
  })
})

test.describe('the properties form', () => {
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
  const open = async (page, path) => {
    await page.goto(`${n.url}/?p=${encodeURIComponent(path)}`)
    await page.waitForFunction(p => window.naveta?.active?.path === p, path)
    await settled(page)
  }
  const saved = async (file, check) => expect.poll(async () => check(await readFile(file, 'utf8')), { timeout: 5000 }).toBe(true)

  test('editing, adding and removing properties changes only their lines', async ({ page }) => {
    const file = join(n.vaults, 'Work', 'Props.md')
    const before = '---\ntitle: Draft\ncount: 3\ndone: false\ndue: 2026-12-04\ntags:\n  - a\n  - b\n---\n\nThe body stays.\n'
    await writeFile(file, before)
    await open(page, 'Work/Props.md')
    const props = page.locator('.desk.current .main .props')
    await expect(props.locator('.props-row')).toHaveCount(5)
    const row = key => props.locator(`.props-row[data-key="${key}"]`)

    await row('title').locator('input').fill('Final: v2')
    await row('done').locator('input').check()
    await row('tags').locator('.props-new').fill('c')
    await row('tags').locator('.props-new').press('Enter')
    await saved(file, t => t === before.replace('title: Draft', 'title: "Final: v2"').replace('done: false', 'done: true').replace('  - b\n', '  - b\n  - c\n'))

    // Cmd+Z in a field is the field's own; the note's text stays.
    await row('title').locator('input').press('ControlOrMeta+z')
    await expect(page.locator('.desk.current .main .ProseMirror')).toContainText('The body stays.')

    await props.locator('.props-add').click()
    await props.locator('.props-name').fill('owner')
    await props.locator('.props-name').press('Enter')
    await row('count').hover()
    await row('count').locator('.props-del').click()
    await saved(file, t => t.includes('owner:\n---') && !t.includes('count:') && t.endsWith('\n\nThe body stays.\n'))
  })

  test('typing keeps each value its kind: text stays plain, numbers stay numbers, list items keep their quotes', async ({ page }) => {
    const file = join(n.vaults, 'Work', 'Kinds.md')
    await writeFile(file, "---\nowner: you\ncount: 3\ndue: 2026-12-04\ntags: ['2024', \"yes\", x]\n---\nText.\n")
    await open(page, 'Work/Kinds.md')
    const row = key => page.locator(`.desk.current .main .props-row[data-key="${key}"]`)
    await expect(row('owner').locator('input')).toBeEnabled() // once the editor is up
    await row('owner').locator('input').selectText()
    await row('owner').locator('input').pressSequentially('John Smith')
    await row('count').locator('input').selectText()
    await row('count').locator('input').pressSequentially('-1.5')
    await row('due').locator('input').fill('')
    await row('due').locator('input').fill('2027-01-02')
    await row('tags').locator('.props-new').fill('z')
    await row('tags').locator('.props-new').press('Enter')
    await saved(file, t => t === "---\nowner: John Smith\ncount: -1.5\ndue: 2027-01-02\ntags: ['2024', \"yes\", x, z]\n---\nText.\n")
  })

  test('a block the form cannot read is edited as text; a note without one shows no form', async ({ page }) => {
    const file = join(n.vaults, 'Work', 'Nested.md')
    await writeFile(file, '---\nmeta:\n  a: 1\n---\nText.\n')
    await open(page, 'Work/Nested.md')
    const raw = page.locator('.desk.current .main .props-raw')
    await expect(raw).toHaveValue('meta:\n  a: 1\n')
    await raw.fill('meta:\n  a: 2\n')
    await saved(file, t => t === '---\nmeta:\n  a: 2\n---\nText.\n')

    await open(page, 'Work/Welcome.md')
    await expect(page.locator('.desk.current .main .props')).toBeHidden()
  })
})
