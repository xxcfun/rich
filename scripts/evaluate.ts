import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { archives, archiveSet as ssqSet, dltSet } from '../src/data/archive'
import {
  standard,
  select,
  boundaries,
  lock,
  evaluate,
  auditCsv,
  type Lock,
} from '../src/engine/evaluation'

function freeze(file: string, contents: string) {
  if (existsSync(file)) {
    if (readFileSync(file, 'utf8') !== contents) throw Error('复算结果不一致，保留原文件 ' + file)
  } else writeFileSync(file, contents, { flag: 'wx' })
}
const dlt = process.argv.includes('--dlt')
const archiveSet = dlt ? dltSet : ssqSet
const archive = archives[archiveSet.game]
const g = standard(archiveSet.game)
const { cut } = boundaries(archive.length, g)
const selection = select(archive.slice(0, cut), g)
const path = 'docs/reports/' + (dlt ? 'dlt-' : '') + 'evaluation-' + archive.at(-1)!.issue
const file = path + '-lock.json'
if (!existsSync(file) && (existsSync(path + '.json') || existsSync(path + '.csv')))
  throw Error('缺少原始方案，请先恢复 ' + file)
const previous: Lock | undefined = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : undefined
const plan = lock(
  selection,
  archiveSet.id,
  archiveSet.name,
  previous?.registered ?? new Date().toISOString(),
)
freeze(file, JSON.stringify(plan, null, 2) + '\n')
const outcome = evaluate(plan, archive)
freeze(path + '.json', JSON.stringify(outcome, null, 2) + '\n')
freeze(path + '.csv', auditCsv(plan, outcome.result))
console.log(
  selection.ranking[0],
  outcome.config.start,
  outcome.config.end,
  outcome.result.strategy.red,
  outcome.result.strategy.blue,
  outcome.result.control.red,
  outcome.low,
  outcome.high,
  outcome.p,
)
