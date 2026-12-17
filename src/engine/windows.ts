import { defaults, propose } from './models'
import { rules, backHits, type Draw, type Game } from '../domain'

export const windows = [30, 60, 100, 200, 500, 1000]
export const start = Math.max(...windows)
export function compareWindow(rows: Draw[], game: Game, size: number) {
  const spec = {
    game,
    window: size,
    strategy: 'M03' as const,
    seed: game + '-2026',
    count: 3,
    options: defaults(game),
  }
  const scores = rows.slice(start).map((actual, index) => {
    const end = start + index
    spec.window = size || end
    const { top } = propose(rows.slice(end - spec.window, end), spec, false)
    let front = 0,
      back = 0,
      hits = 0
    for (const ticket of top) {
      const a = ticket.redBalls.filter((n) => actual.redBalls.includes(n)).length
      const b = backHits(actual, ticket)
      front += a
      back += b
      if (qualifies(game, a, b)) hits++
    }
    return { front, back, hits }
  })

  const periods = [scores.length, 400, 100]
  return {
    size,
    hits: periods.map((n) => (n > scores.length ? null : scores.slice(-n).filter((r) => r.hits).length)),
    front: scores.reduce((sum, r) => sum + r.front, 0) / (scores.length * 3),
    back: scores.reduce((sum, r) => sum + r.back, 0) / (scores.length * 3),
    hitTickets: scores.reduce((sum, r) => sum + r.hits, 0),
  }
}
export function qualifies(game: Game, a: number, b: number) {
  return game === 'ssq' ? b === 1 || a >= 4 : b === 2 || a + b >= 3
}
// Three independent uniform tickets, with replacement.
export function randomRate(game: Game) {
  const { size, count, backSize, backCount } = rules[game]
  function choose(n: number, k: number) {
    let v = 1
    for (let i = 1; i <= k; i++) v = (v * (n - i + 1)) / i
    return v
  }
  function probability(n: number, k: number, h: number) {
    return (choose(k, h) * choose(n - k, k - h)) / choose(n, k)
  }
  let p = 0
  for (let a = 0; a <= count; a++)
    for (let b = 0; b <= backCount; b++) {
      if (qualifies(game, a, b)) p += probability(size, count, a) * probability(backSize, backCount, b)
    }
  return 1 - (1 - p) ** 3
}
