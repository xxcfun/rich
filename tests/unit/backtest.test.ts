import { expect, test } from 'vitest'
import rows from '../../docs/examples/ssq-demo.json'
import { archive } from '../../src/data/archive'
import {
  baseline,
  exportCsv,
  preflight,
  randomIndex,
  simulate,
  snapshot,
  type Config,
} from '../../src/engine/backtest'
import { quality } from '../../src/domain'
const config: Config = {
  strategy: 'F00',
  mode: 'rolling',
  window: 3,
  start: '2000004',
  end: '2000006',
  count: 1,
  repeats: 20,
  seed: 'test',
  split: '开发',
}
test('real archive known anchors and continuity', () => {
  expect(archive.length).toBeGreaterThanOrEqual(3540)
  expect(archive[0].issue).toBe('2003001')
  expect(archive[3539]).toEqual({
    issue: '2026143',
    date: '2026-12-13',
    redBalls: [7, 15, 17, 21, 27, 30],
    blueBall: 14,
  })
  expect(quality(archive)).toEqual({ dates: [], gaps: [] })
})
test('six issue fixture and replay', () => {
  const result = simulate(rows, config)
  expect(result.strategy.red).toBe(7 / 3)
  expect(result.strategy.blue).toBe(1 / 3)
  expect(result.details.map((r) => r.start)).toEqual(['2000001', '2000002', '2000003'])
  expect(result.details.map((r) => r.end)).toEqual(['2000003', '2000004', '2000005'])
  expect(result).toEqual(simulate(rows, config))
  expect(result.control.joint.flat().reduce((a, b) => a + b)).toBe(60)
  expect(exportCsv(config, result).split('\r\n')).toHaveLength(4)
})
test('future mutation cannot affect any prior candidates', () => {
  const modified = structuredClone(rows)
  modified[5].redBalls = [1, 2, 3, 4, 5, 6]
  modified[5].blueBall = 1
  expect(snapshot(rows)).not.toBe(snapshot(modified))
  for (const mode of ['rolling', 'expanding'] as const) {
    const cfg = { ...config, mode, strategy: 'M01' as const, count: 4 }
    const a = simulate(rows, cfg),
      b = simulate(modified, cfg)
    expect(a.details.slice(0, 2)).toEqual(b.details.slice(0, 2))
    for (const i of [0, 1, 2])
      expect(a.details[i].tickets.map((t) => [t.redBalls, t.blueBall])).toEqual(
        b.details[i].tickets.map((t) => [t.redBalls, t.blueBall]),
      )
    expect(a.details[2].start).toBe(mode === 'rolling' ? '2000003' : '2000001')
  }
})
test('SHA-256 counter stream, no duplicate tickets, no repeated reds', () => {
  const random = randomIndex('test', '2000004', 0)
  expect(random(2 ** 32)).toBe(0x4383328b)
  expect(random(2 ** 32)).toBe(0x3c36549b)
  const values = baseline('test', '2000004', 0, 16)
  expect(new Set(values.map((v) => JSON.stringify(v))).size).toBe(16)
  for (const t of values) {
    expect(new Set(t.redBalls).size).toBe(6)
    expect(t.blueBall).toBeLessThanOrEqual(16)
  }
})
test('blocks gaps, date inversions and invalid configs', () => {
  for (const change of [{ window: 4 }, { count: 2 }, { repeats: 0 }, { seed: '' }, { start: '2000007' }])
    expect(() => preflight(rows, { ...config, ...change })).toThrow()
  expect(() =>
    preflight(
      rows.filter((_, i) => i !== 4),
      config,
    ),
  ).toThrow('缺期')
  expect(() =>
    preflight(
      rows.map((r, i) => (i === 1 ? { ...r, date: rows[0].date } : r)),
      config,
    ),
  ).toThrow('日期')
})
