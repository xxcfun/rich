import { writeFileSync } from 'node:fs'
import { archive } from '../src/data/archive'
import {
  type Config,
  simulate,
  exportCsv,
  snapshot,
  version,
  rngVersion,
  digest,
} from '../src/engine/backtest'
for (const start of [archive.at(-100)!.issue, archive[30].issue]) {
  const config: Config = {
    strategy: 'M01',
    start,
    end: archive.at(-1)!.issue,
    window: 30,
    mode: 'rolling',
    count: 1,
    repeats: 1000,
    seed: 'ssq-2026',
    split: '开发',
  }
  const result = simulate(archive, config)
  const { details, ...summary } = result
  const meta = {
    config,
    engine: version,
    rng: rngVersion,
    hash: snapshot(archive),
    checksum: digest(result),
    summary,
  }
  const path = 'docs/reports/M01-' + start + '-' + config.end
  writeFileSync(path + '.csv', exportCsv(config, result))
  writeFileSync(path + '.json', JSON.stringify(meta, null, 2) + '\n')
  console.log(
    start,
    details.length,
    summary.strategy.red,
    summary.control.red,
    summary.low,
    summary.high,
    summary.strategy.blue,
    summary.control.blue,
  )
}
