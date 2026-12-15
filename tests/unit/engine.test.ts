import { test, expect } from 'vitest'
import rows from '../../docs/examples/ssq-demo.json'
import { compute, heat, statistics, structure, omission } from '../../src/engine/stats'
import { consecutive, quality } from '../../src/domain'
const red = statistics(rows, 0, 'red'),
  blue = statistics(rows, 0, 'blue')
test('counts and interval statistics', () => {
  expect(red.reduce((s, v) => s + v.c, 0)).toBe(36)
  expect(blue.reduce((s, v) => s + v.c, 0)).toBe(6)
  expect(red[7]).toMatchObject({
    hits: ['2000001', '2000003', '2000006'],
    f: 0.5,
    intervals: [1, 2],
    mean: 1.5,
    median: 1.5,
    max: 2,
    current: 0,
    ratio: 0,
    percentile: 0,
    heat: '样本不足',
  })
  expect(red[7].sd).toBeCloseTo(Math.SQRT1_2)
  expect(blue[7].hits).toEqual(['2000001', '2000006'])
  expect(red[2].hits.filter((v) => red[7].hits.includes(v))).toHaveLength(3)
})
test('window excludes previous intervals but reads prefix for current omission', () => {
  const through = rows.slice(0, 5)
  expect(statistics(through, 2, 'red')[7]).toMatchObject({
    c: 1,
    f: 1 / 3,
    current: 2,
    mean: null,
    intervals: [],
  })
  expect(statistics(through, 3, 'red')[7]).toMatchObject({ c: 0, current: 2 })
  expect(statistics(through.slice(3), 0, 'red')[7].current).toBe(-2)
  expect(statistics(through.slice(3), 0, 'blue')[2].current).toBe(1)
  expect(omission(-2)).toBe('≥2')
})
test('no carry through missing issues', () => {
  const data = rows.filter((_, i) => i !== 3)
  expect(quality(data).gaps).toHaveLength(1)
  expect(statistics(data.slice(0, -1), 0, 'red')[7].current).toBe(-1)
  const r = compute(data, 0, 'red')
  expect(r.stats[7].intervals).toEqual([1])
  expect(r.structures[3]).toMatchObject({ gap: true, repeat: null, neighbor: null })
  expect(consecutive(rows[5], { ...rows[0], issue: '2001001' })).toBe(true)
})
test('structures and edge cases', () => {
  expect(structure(rows[5], rows[4])).toMatchObject({
    sum: 85,
    span: 31,
    odd: 3,
    even: 3,
    big: 3,
    small: 3,
    zones: [3, 2, 1],
    ac: 8,
    repeat: 0,
  })
  expect(structure(rows[3])).toMatchObject({ pairs: 2, runs: 1, repeat: null })
  expect(statistics([], 0, 'red')).toEqual([])
  expect(statistics(rows.slice(0, 1), 0, 'red')[6]).toMatchObject({
    current: -1,
    sd: null,
    ratio: null,
    mean: null,
  })
  expect(statistics(rows.slice(2, 4), 0, 'red')[2]).toMatchObject({
    current: 0,
    intervals: [0],
    ratio: null,
  })
  expect([1.5, 0, -1.5].map((z) => heat(z, 100, 6 / 33))).toEqual(['热', '温', '冷'])
})
