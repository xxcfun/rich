import { backs, type Draw, type Game } from '../domain'
import { generate, strategies, type Config } from './backtest'
import { models, describe, type Model } from './models'

export type Prediction = { name: string; front: number[]; back: number[] }

export function predictPrior(game: Game, rows: Draw[], index: number): Prediction[] {
  if (index < 30 || index >= rows.length) throw Error('至少需要前 30 期记录')
  const prior = rows.slice(0, index)
  return (['M01', ...Object.keys(models)] as ('M01' | Model)[]).map((strategy) => {
    const config: Config = {
      game,
      strategy,
      start: rows[index].issue,
      end: rows[index].issue,
      window: index,
      mode: 'expanding',
      count: 1,
      repeats: 1000,
      seed: game + '-2026',
      split: '验证',
    }
    const pick = generate(prior, strategy, 1, config)[0]
    return {
      name: strategy + ' ' + describe(strategies[strategy], game),
      front: pick.redBalls,
      back: backs(pick),
    }
  })
}

export function scorePick(p: Prediction, actual: Draw) {
  const frontHits = p.front.filter((n) => actual.redBalls.includes(n))
  const backHits = p.back.filter((n) => backs(actual).includes(n))
  return { ...p, frontHits, backHits }
}
