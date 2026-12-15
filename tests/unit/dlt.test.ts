import { expect, test } from 'vitest'
import { dltArchive as rows, archive } from '../../src/data/archive'
import { preview, encode } from '../../src/data/codec'
import { backs, quality } from '../../src/domain'
import { baseline, simulate, generate, snapshot, type Config } from '../../src/engine/backtest'
import { compute, structure } from '../../src/engine/stats'
import { defaults, propose } from '../../src/engine/models'
import { inspectProject } from '../../src/data/projectPlan'
import { expectation, nullLaw, standard, type Lock } from '../../src/engine/evaluation'
import project from '../../docs/reports/dlt-forward-lock.json?raw'

const c: Config = {
  strategy: 'M01',
  game: 'dlt',
  mode: 'rolling',
  window: 30,
  seed: 'test',
  count: 1,
  repeats: 5,
  start: rows[30].issue,
  end: rows[32].issue,
  split: '验证',
}
test('official DLT archive is contiguous, with five digit issue numbers and two back balls', () => {
  expect(rows[0]).toEqual({
    issue: '07001',
    date: '2007-05-30',
    redBalls: [22, 24, 29, 31, 35],
    blueBall: 4,
    blueBall2: 11,
  })
  expect(rows[2960]).toMatchObject({ issue: '26143', date: '2026-12-14', blueBall: 6, blueBall2: 10 })
  expect(quality(rows)).toEqual({ dates: [], gaps: [] })
  const plan: Lock = JSON.parse(project)
  expect(inspectProject(plan, rows.slice(0, plan.selection.cut)).collected).toBe(0)
  expect(() => inspectProject(plan, archive)).toThrow()
  expect(snapshot(rows)).not.toBe(snapshot([{ ...rows[0], blueBall2: 12 }, ...rows.slice(1)]))
})
test('DLT CSV and JSON roundtrip, cross game and duplicate rejection', () => {
  for (const format of ['csv', 'json'] as const) {
    const file = encode(rows.slice(0, 4), format)
    expect(preview(file, format, [], 'test', 0, 'dlt').added).toEqual(rows.slice(0, 4))
    if (format === 'csv') expect(() => preview(file, format, [], 'test', 0)).toThrow()
    else expect(preview(file, format, [], 'test', 0).errors.length).toBeGreaterThan(0)
  }
  const decode = (frontBalls: number[], backBalls: number[]) =>
    preview(
      JSON.stringify([{ issue: '07001', date: '2007-05-30', frontBalls, backBalls }]),
      'json',
      [],
      'test',
      0,
      'dlt',
    )
  const valid = [35, 34, 2, 1, 5]
  expect(decode(valid, [12, 1]).added[0]).toMatchObject({
    redBalls: [1, 2, 5, 34, 35],
    blueBall: 1,
    blueBall2: 12,
  })
  for (const back of [[1, 1], [12], [0, 13]]) expect(decode(valid, back).errors).toHaveLength(1)
  for (const front of [
    [1, 2, 3, 4, 36],
    [1, 2, 3, 4, 4],
    [1, 2, 3, 4],
  ])
    expect(decode(front, [1, 2]).errors).toHaveLength(1)
})
test('DLT statistics and exact front hit law', () => {
  const data = rows.slice(0, 100)
  for (const color of ['red', 'blue'] as const) {
    const stats = compute(data, 0, color).stats
    expect(stats.length).toBe(color === 'red' ? 35 : 12)
    expect(stats.reduce((sum, a) => sum + a.c, 0)).toBe(color === 'red' ? 500 : 200)
  }
  expect(structure({ ...data[0], redBalls: [1, 12, 18, 24, 35] })).toMatchObject({
    odd: 2,
    even: 3,
    big: 3,
    small: 2,
    span: 34,
    zones: [2, 2, 1],
  })
  const law = nullLaw(1, 'dlt')
  expect(law.tail[5]).toBeCloseTo(1 / 324632, 14)
  expect(law.tail.slice(1).reduce((s, n) => s + n, 0)).toBeCloseTo(expectation('dlt'), 12)
})
test('DLT joint counts include zero, one or two hits regardless of back positions', () => {
  const sample = structuredClone(rows.slice(0, 33))
  const pairs = [
    [1, 2],
    [2, 3],
    [3, 4],
  ]
  pairs.forEach(([blueBall, blueBall2], i) =>
    Object.assign(sample[30 + i], { redBalls: [1, 2, 3, 4, 5], blueBall, blueBall2 }),
  )
  const result = simulate(sample, { ...c, strategy: 'F00' })
  expect(result.strategy.joint).toHaveLength(6)
  expect(result.strategy.joint[5]).toEqual([1, 1, 1])
  expect(result.strategy.blue).toBe(1)
  expect(result.control.joint.flat().reduce((a, b) => a + b)).toBe(15)
  expect(() => simulate(archive, c)).toThrow('彩种')
})
test('all DLT methods and random control produce legal distinct tickets', () => {
  for (const strategy of standard('dlt').methods) {
    const tickets = generate(rows.slice(0, 30), strategy, 16, { ...c, strategy })
    expect(new Set(tickets.map((t) => [...t.redBalls, ...backs(t)].join(','))).size).toBe(16)
    for (const t of [...tickets, ...baseline(c.seed, c.start, 1, 16, 'dlt')]) {
      expect(new Set(t.redBalls).size).toBe(5)
      expect(t.redBalls.every((n) => n >= 1 && n <= 35)).toBe(true)
      expect(t.blueBall >= 1 && t.blueBall < t.blueBall2! && t.blueBall2! <= 12).toBe(true)
    }
  }
  const spec = {
    ...c,
    strategy: 'M08' as const,
    options: { ...defaults('dlt'), include: '1 2 13 24 35', zones: '2:2:1', blues: '01 12' },
  }
  expect(propose(rows.slice(0, 30), spec).available).toBe(1)
  expect(() =>
    propose(rows.slice(0, 30), { ...spec, options: { ...spec.options, blues: '1' } }),
  ).toThrow('后区')
})
