import { expect, test } from 'vitest'
import { archive, dltArchive } from '../../src/data/archive'
import { backs } from '../../src/domain'
import { defaults, propose, type Spec } from '../../src/engine/models'

test.each(['ssq', 'dlt'] as const)('%s spreads numbers without changing the leading ticket', (game) => {
  const rows = (game === 'ssq' ? archive : dltArchive).slice(-100)
  const spec: Spec = {
    game,
    strategy: 'M03',
    count: 3,
    window: 100,
    seed: game + '-2026',
    options: defaults(game),
  }
  const original = propose(rows, spec, false).top
  const spread = propose(rows, { ...spec, diversify: true }).top
  expect(spread[0]).toEqual(original[0])
  expect(spread).toHaveLength(3)
  expect(new Set(spread.flatMap(backs)).size).toBe(game === 'ssq' ? 3 : 6)
  expect(new Set(spread.flatMap((t) => t.redBalls)).size).toBeGreaterThan(
    new Set(original.flatMap((t) => t.redBalls)).size,
  )
  expect(propose(rows, { ...spec, diversify: false }, false).top).toEqual(original)
})
