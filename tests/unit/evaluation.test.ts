import { expect, test } from 'vitest'
import { archive } from '../../src/data/archive'
import { inspectProject } from '../../src/data/projectPlan'
import registration from '../../docs/reports/forward-lock.json?raw'
import { snapshot, generate } from '../../src/engine/backtest'
import {
  standard,
  select,
  lock,
  evaluate,
  inspect,
  gridCandidates,
  shanghaiDay,
  boundaries,
  nullLaw,
  fairMean,
  auditCsv,
  type Grid,
  type Lock,
} from '../../src/engine/evaluation'
test('project tracking accepts only the original prospective registration', () => {
  const original: Lock = JSON.parse(registration)
  const prefix = archive.slice(0, original.selection.cut)
  expect(inspectProject(original, prefix)).toMatchObject({ collected: 0, ready: false })
  const replacement = lock(original.selection, 'archive', original.datasetName, '2026-12-16T12:00:00Z')
  expect(() => inspectProject(replacement, prefix)).toThrow('原始登记')
})
const sample = archive.slice(-100)
const grid: Grid = {
  ...standard(),
  methods: ['M01', 'M04'],
  shorts: [4, 5],
  windows: [20, 30],
  size: 10,
  folds: 3,
  horizon: 10,
  repeats: 10,
}
const prefix = sample.slice(0, -10)
const selection = select(prefix, grid)
const plan = lock(selection, 'archive', '历史库', '2026-12-15T01:00:00Z')
test('Cartesian grid ignores redundant short windows and aligns folds', () => {
  const { first, cut, candidates } = boundaries(sample.length, grid)
  expect([first, cut, candidates.length]).toEqual([60, 90, 6])
  expect(selection.ranking[0].candidate).toEqual(selection.winner)
  for (const row of selection.ranking) {
    expect(row.folds.map((f) => f.start)).toEqual([60, 70, 80].map((i) => sample[i].issue))
    expect(row.folds.map((f) => f.end)).toEqual([69, 79, 89].map((i) => sample[i].issue))
    expect(row.adjusted).toBeGreaterThanOrEqual(row.raw)
  }
  expect(select(prefix, { ...grid, methods: ['M04', 'M01'], windows: [30, 20] }).winner).toEqual(
    selection.winner,
  )
})
test('historical holdout never goes to selection, no own-period feature leakage', () => {
  const changed = structuredClone(sample)
  changed[90].redBalls = [1, 2, 3, 4, 5, 6]
  changed[90].blueBall = 7
  expect(select(changed.slice(0, 90), grid)).toEqual(selection)
  const a = evaluate(plan, sample),
    b = evaluate(plan, changed)
  const d = a.result.details[0]
  expect(d.start).toBe(sample[90 - selection.winner.window].issue)
  expect(d.end).toBe(sample[89].issue)
  expect(d.actual.issue).toBe(sample[90].issue)
  const expected = generate(
    prefix.slice(-selection.winner.window),
    selection.winner.strategy,
    1,
    a.config,
  )
  expect(b.result.details[0].tickets[0]).toMatchObject(expected[0])
  expect(a.result.details[1].end).toBe(sample[90].issue)
  expect(auditCsv(plan, a.result).split('\n')).toHaveLength(11)
  expect(evaluate(plan, [...sample, ...sample])).toEqual(a)
})
test('exact null distribution uses 6 of 33 without replacement', () => {
  const one = nullLaw(1)
  expect(one.tail[6]).toBeCloseTo(1 / 1107568, 14)
  expect(one.tail.slice(1).reduce((a, b) => a + b)).toBeCloseTo(fairMean, 12)
  const two = nullLaw(2)
  expect(two.tail[12]).toBeCloseTo((1 / 1107568) ** 2, 20)
  expect(nullLaw(200).tail[241]).toBeCloseTo(0.0354684609298, 10)
})
test('future gate respects Shanghai registration date and blocks early inspection', () => {
  expect(shanghaiDay('2026-12-14T16:00:00Z')).toBe('2026-12-15')
  const p = lock(
    select(prefix, { ...grid, mode: 'future', horizon: 9 }),
    'archive',
    '库',
    sample[90].date + 'T10:00:00Z',
  )
  expect(inspect(p, sample.slice(0, 99))).toMatchObject({ collected: 8, ready: false })
  expect(() => evaluate(p, sample.slice(0, 99))).toThrow('尚未收齐')
  const outcome = evaluate(p, sample)
  expect(outcome.skipped).toBe(1)
  expect(outcome.result.details[0].actual.issue).toBe(sample[91].issue)
  expect(outcome.hash).toBe(snapshot(sample))
})
test('tampering, missing rows and parameter drift fail closed', () => {
  const corrupted = structuredClone(plan)
  corrupted.selection.winner.window++
  expect(() => evaluate(corrupted, sample)).toThrow('校验')
  expect(() => evaluate(plan, sample.slice(1))).toThrow('已更改')
  expect(() =>
    evaluate(
      plan,
      sample.filter((_, i) => i !== 92),
    ),
  ).toThrow('缺期')
  expect(() => gridCandidates({ ...grid, shorts: [2, 2] })).toThrow('重复')
  expect(() => boundaries(21, grid)).toThrow('不足')
  expect(() => gridCandidates({ ...grid, methods: [] })).toThrow()
  expect(() => gridCandidates({ ...grid, windows: [-3] })).toThrow()
})
