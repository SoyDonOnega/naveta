// The .base reader without a browser: a filter Naveta cannot be sure of is
// unknown (named, keeps the row), never a silent wrong answer.
import { expect, test } from '@playwright/test'
import { readBase } from '../src/base.js'

const files = [
  { path: 'V/A.md', front: '---\nstatus: Done\ntags: [x, y]\nd: 2026-12-04T10:00\nz: 2026-12-04T10:00:00Z\n---\n' },
  { path: 'V/B.md', front: '---\nstatus: done\nd: 2026-12-05\n---\n' },
  { path: 'V/C.md', front: '' },
]
const names = (filter, extra = '') => {
  const v = readBase(`filters: ${JSON.stringify(filter)}\n${extra}`, files).views[0]
  return { rows: v.rows.map(r => r.cells[0]), notes: v.notes.join(' ') }
}

test('text compares as written', () => {
  expect(names('status == "done"').rows).toEqual(['B'])
  expect(names('status.startsWith("D")').rows).toEqual(['A'])
})

test('a list against one value, a zoned date or an unknown formula: unknown, named, the row kept', () => {
  // Only A has tags and a zoned date: only A is in doubt; B and C are decided.
  for (const [f, rows] of [['tags == "x"', ['A']], ['z < "2026-12-05"', ['A']], ['formula.nope == 1', ['A', 'B', 'C']]]) {
    const r = names(f)
    expect(r.rows, f).toEqual(rows)
    expect(r.notes, f).toContain(f)
  }
  // A property named like an object's built-ins is just a missing property.
  expect(names('constructor == 1')).toEqual({ rows: [], notes: '' })
  expect(names('tags.contains("x")').rows).toEqual(['A'])
})

test('dates with or without T compare in order; unknown inside and/or/not', () => {
  expect(names('d < "2026-12-04 12:00"').rows).toEqual(['A'])
  expect(names({ and: ['status == "done"', 'mystery()'] }).rows).toEqual(['B'])
  expect(names({ or: ['status == "done"', 'mystery()'] }).rows).toEqual(['A', 'B', 'C'])
  expect(names({ not: ['mystery()'] }).rows).toEqual(['A', 'B', 'C'])
  expect(names({ not: ['status == "done"'] }).rows).toEqual(['A', 'C'])
})
