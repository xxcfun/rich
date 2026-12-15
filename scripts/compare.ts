import { writeFileSync } from 'node:fs'
import { archive } from '../src/data/archive'
import { defaults, models, type Model } from '../src/engine/models'
import { generate, simulate, version, snapshot, type Config } from '../src/engine/backtest'
const config: Config = {
  strategy: 'M01',
  start: archive[30].issue,
  end: archive.at(-1)!.issue,
  window: 30,
  mode: 'rolling',
  count: 1,
  repeats: 1000,
  seed: 'ssq-2026',
  split: '开发',
}
const reference = simulate(archive, config)
const results = []
for (const id of ['M01', ...Object.keys(models)] as ('M01' | Model)[]) {
  let red = 0,
    blue = 0
  const start = Date.now()
  for (let i = config.window; i < archive.length; i++) {
    const ticket = generate(archive.slice(i - config.window, i), id, 1, {
      ...config,
      strategy: id,
      options: defaults(),
    })[0]
    red += ticket.redBalls.filter((v) => archive[i].redBalls.includes(v)).length
    blue += Number(ticket.blueBall === archive[i].blueBall)
  }
  const item = { id, red, blue, avg: red / reference.total, rate: blue / reference.total }
  console.log(item, Date.now() - start)
  results.push(item)
}
writeFileSync(
  'docs/reports/V3-comparison.json',
  JSON.stringify(
    {
      version,
      hash: snapshot(archive),
      config,
      options: defaults(),
      total: reference.total,
      baseline: reference.control,
      low: reference.low,
      high: reference.high,
      results,
    },
    null,
    2,
  ) + '\n',
)
