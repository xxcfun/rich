import { test, expect } from 'vitest'
import { archive } from '../../src/data/archive'
import { defaults, models, propose, ranks, type Model, type Spec } from '../../src/engine/models'
import { binomial, holm, frequencyTest } from '../../src/engine/diagnostics'
import { simulate } from '../../src/engine/backtest'
const rows = archive.slice(-30)
const spec: Spec = { strategy: 'M08', window: 30, count: 4, seed: 'x', options: defaults() }
test('ties and neutral scores', () => {
  expect(ranks([null, 2, 2, 3])).toEqual([50, 25, 25, 100])
  expect(ranks([5, 4, 3], true)).toEqual([0, 50, 100])
})
test.each(Object.keys(models) as Model[])(
  '%s exact top-k matches pruned search and scoring is stable',
  (strategy) => {
    const input = {
      ...spec,
      strategy,
      options: {
        ...defaults(),
        include: '01 21',
        exclude: '02 04',
        blues: '03 11',
        odd: 3,
        zones: '2:2:2',
      },
    }
    const full = propose(rows, input)
    expect(propose(rows, input, false).top).toEqual(full.top)
    expect(full.counts?.available).toBe(23751)
    expect(full.top).toHaveLength(4)
    for (const t of full.top) {
      expect(t.redBalls).toEqual(expect.arrayContaining([1, 21]))
      expect(t.redBalls.filter((n) => n % 2)).toHaveLength(3)
      expect([3, 11]).toContain(t.blueBall)
    }
  },
)
test('model formulas, bounds and missing data', () => {
  const a = propose(rows, { ...spec, options: { ...defaults(), include: '1 2 3 4 5' } })
  expect(a.matrix[1][2]).toBe(
    rows.filter((d) => d.redBalls.includes(1) && d.redBalls.includes(2)).length,
  )
  expect(a.red[0].M01).toBe(rows.filter((d) => d.redBalls.includes(1)).length / 30)
  for (const v of a.blue) expect(v.score).toBeGreaterThanOrEqual(0)
  expect(() =>
    propose(rows, { ...spec, options: { ...defaults(), include: '3', exclude: '03' } }),
  ).toThrow('冲突')
  expect(() =>
    propose(rows, { ...spec, options: { ...defaults(), include: '1 2 3 4 5 6', blues: '1' } }),
  ).toThrow('不足')
  expect(() => propose(rows, { ...spec, window: 31 })).toThrow('不足')
  expect(() => propose(rows, { ...spec, options: { ...defaults(), pair: NaN } })).toThrow('权重')
})
test('all models ignore future draws', () => {
  const changed = structuredClone(rows)
  changed[29].blueBall = 1
  for (const strategy of Object.keys(models) as Model[]) {
    const c = {
      ...spec,
      strategy,
      window: 25,
      start: rows[25].issue,
      end: rows[29].issue,
      mode: 'rolling' as const,
      split: '开发' as const,
      repeats: 3,
    }
    const picks = (data: typeof rows) =>
      simulate(data, c).details.map((d) => d.tickets.map((t) => [t.redBalls, t.blueBall]))
    expect(picks(changed)).toEqual(picks(rows))
  }
})
test('binomial and Holm adjusted p-values', () => {
  expect([...binomial(2, 0.5)]).toEqual([0.25, 0.5, 0.25])
  expect(frequencyTest([0], 2, 0.5)[0].raw).toBe(0.5)
  expect(holm([0.2, 0.01, 0.03])).toEqual([0.2, 0.03, 0.06])
  expect(binomial(50000, 6 / 33).reduce((a, b) => a + b)).toBeCloseTo(1, 10)
})
