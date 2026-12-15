import { openDB, type DBSchema } from 'idb'
import { snapshot, version, rngVersion, digest, type Config, type Result } from '../engine/backtest'
import { assertGame, type Draw, type Dataset, type Game } from '../domain'
export interface Run {
  id: string
  created: string
  dataset: Dataset
  hash: string
  engine: string
  rng: string
  config: Config
  state: 'running' | 'completed' | 'failed' | 'cancelled'
  completed: number
  reason?: string
  checksum?: string
  metrics?: { red: number; blue: number; delta: number }
}
interface Runs extends DBSchema {
  snapshots: { key: string; value: Draw[] }
  runs: { key: string; value: Run }
  results: { key: string; value: Result }
}
const open = () =>
  openDB<Runs>('rising-experiments', 1, {
    upgrade(db) {
      db.createObjectStore('snapshots')
      db.createObjectStore('runs', { keyPath: 'id' })
      db.createObjectStore('results')
    },
  })
let connection: ReturnType<typeof open> | undefined
const database = () => (connection ??= open())
export async function startRun(dataset: Dataset, rows: Draw[], config: Config) {
  const db = await database()
  assertGame(rows, dataset.game)
  if ((config.game ?? 'ssq') !== dataset.game) throw Error('回测彩种不匹配')
  const run: Run = {
    id: Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-'),
    created: new Date().toISOString(),
    hash: snapshot(rows),
    dataset,
    config,
    engine: version,
    rng: rngVersion,
    state: 'running',
    completed: 0,
  }
  const tx = db.transaction(['snapshots', 'runs'], 'readwrite')
  const store = tx.objectStore('snapshots')
  if (!(await store.count(run.hash))) await store.add(rows, run.hash)
  await tx.objectStore('runs').add(run)
  await tx.done
  return run
}
export async function finish(
  run: Run,
  state: Exclude<Run['state'], 'running'>,
  completed: number,
  reason?: string,
  result?: Result,
) {
  if (state === 'completed' && (!result || result.total !== completed)) throw Error('结果不完整')
  const updated: Run = {
    ...run,
    state,
    reason,
    completed,
    checksum: result ? digest(result) : undefined,
    metrics: result
      ? { red: result.strategy.red, blue: result.strategy.blue, delta: result.delta }
      : undefined,
  }
  const db = await database()
  const tx = db.transaction(['runs', 'results'], 'readwrite')
  const store = tx.objectStore('runs')
  if ((await store.get(run.id))?.state !== 'running') throw Error('任务已结束')
  await Promise.all([
    tx.done,
    store.put(updated),
    result && tx.objectStore('results').add(result, run.id),
  ])
  return updated
}
export async function listRuns(game: Game = 'ssq') {
  return (await (await database()).getAll('runs'))
    .filter((r) => r.dataset.game === game)
    .sort((a, b) => b.created.localeCompare(a.created))
}
export async function restore(run: Run) {
  if (
    (run.engine !== version &&
      !(run.engine === '2.0.0' && ['M01', 'L01', 'F00'].includes(run.config.strategy))) ||
    run.rng !== rngVersion
  )
    throw Error('执行器或随机算法版本不兼容')
  const db = await database()
  const rows = await db.get('snapshots', run.hash)
  if (!rows || snapshot(rows) !== run.hash) throw Error('快照已缺失或损坏')
  const result = await db.get('results', run.id)
  if (run.state === 'completed' && (!result || digest(result) !== run.checksum))
    throw Error('结果校验失败')
  return { rows, result }
}
