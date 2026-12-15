import { test, expect } from 'vitest'
import rows from '../../docs/examples/ssq-demo.json'
import csv from '../../docs/examples/ssq-demo.csv?raw'
import { preview, encode } from '../../src/data/codec'
const read = (v: unknown) => preview(JSON.stringify(v), 'json', [], 'x', 0)
test('formats are equivalent and idempotent', () => {
  const plan = preview('\uFEFF' + csv.replace('2000001', '"2000001"'), 'csv', [], 'x', 0)
  expect(plan.added).toEqual(rows)
  for (const format of ['csv', 'json'] as const) {
    const result = preview(encode(rows, format), format, plan.added, 'x', 1)
    expect(result).toMatchObject({ skipped: 6, added: [], warnings: [], errors: [] })
  }
  expect(read([rows[0], { ...rows[0], redBalls: [...rows[0].redBalls].reverse() }]).skipped).toBe(1)
})
test.each([
  { issue: 2000001 },
  { issue: '2000000' },
  { date: '2000-02-30' },
  { blueBall: 17 },
  { blueBall: true },
  { blueBall: '08' },
  { redBalls: [1, 2, 3, 4, 5, 34] },
  { redBalls: [1, 2, 3, 4, 5, 5] },
  { redBalls: [1.5, 2, 3, 4, 5, 6] },
  { extra: 0 },
])('rejects malformed fields %j', (bad) => {
  expect(read([{ ...rows[0], ...bad }]).errors[0]).toContain('第 1 项')
})
test('header, file shape, conflicts and warnings', () => {
  expect(() => preview('issue,date', 'csv', [], 'x', 0)).toThrow()
  expect(() => read([])).toThrow()
  expect(() => read({})).toThrow()
  expect(read([rows[0], { ...rows[0], blueBall: 3 }]).errors[0]).toContain('ISSUE_CONFLICT')
  expect(read([rows[0], { ...rows[2], date: rows[0].date }]).warnings).toHaveLength(2)
  expect(preview(csv.replace('01,03', '03,03'), 'csv', [], 'x', 0).errors[0]).toContain('第 2 行')
})
