import { archives } from '../src/data/archive'
import { defaults, propose } from '../src/engine/models'
import { backHits } from '../src/domain'

console.log('game,window,start,end,draws,hitDraws,hitRatePct,frontPerTicket,backPerTicket,hitTickets')
for (const game of ['ssq', 'dlt'] as const) {
  const rows = archives[game]
  for (const window of [30, 60, 100, 200, 500]) {
    const spec = {
      game,
      window,
      strategy: 'M03' as const,
      seed: game + '-2026',
      count: 3,
      options: defaults(game),
    }
    const scores = rows.slice(500).map((actual, index) => {
      const end = 500 + index
      const { top } = propose(rows.slice(end - window, end), spec, false)
      let front = 0,
        back = 0,
        hits = 0
      for (const ticket of top) {
        const a = ticket.redBalls.filter((n) => actual.redBalls.includes(n)).length
        const b = backHits(actual, ticket)
        front += a
        back += b
        if (game === 'ssq' ? b === 1 || a >= 4 : b === 2 || a + b >= 3) hits++
      }
      return { front, back, hits }
    })
    for (const n of [scores.length, 400, 100]) {
      const sample = scores.slice(-n)
      const sum = (key: keyof (typeof scores)[number]) => sample.reduce((s, r) => s + r[key], 0)
      const hits = sample.filter((r) => r.hits).length
      console.log(
        [
          game,
          window,
          rows.at(-n)!.issue,
          rows.at(-1)!.issue,
          n,
          hits,
          ((hits * 100) / n).toFixed(3),
          ...[sum('front'), sum('back')].map((x) => (x / (3 * n)).toFixed(5)),
          sum('hits'),
        ].join(','),
      )
    }
  }
}
