import { expect, it } from 'vitest'
import { archives } from '../../src/data/archive'
import { predictPrior, scorePick } from '../../src/engine/replay'

it.each(['ssq', 'dlt'] as const)('%s excludes target and later draws', (game) => {
  const rows = archives[game]
  const i = game === 'ssq' ? rows.findIndex((d) => d.issue === '2016144') : 500
  const picks = predictPrior(game, rows, i)
  const changed = rows.map((d, j) => (j < i ? d : { ...rows[0], issue: d.issue }))
  expect(predictPrior(game, changed, i)).toEqual(picks)
  expect(picks).toHaveLength(8)
  for (const pick of picks) {
    expect(pick.front).toHaveLength(game === 'ssq' ? 6 : 5)
    expect(pick.back).toHaveLength(game === 'ssq' ? 1 : 2)
  }
  if (game === 'ssq') {
    expect(rows[i - 1].issue).toBe('2016143')
    expect(scorePick(picks[0], rows[i])).toMatchObject({ frontHits: [32], backHits: [] })
  }
})
