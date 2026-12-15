import { openDB, type DBSchema } from 'idb'
import { type Game, type Draw, type Dataset, consecutive } from '../domain'
import { type Spec, type Proposal, validate } from '../engine/models'
import { snapshot, version } from '../engine/backtest'
import { archives } from './archive'
import { read } from './db'

export interface Preset {
  id: number
  name: string
  revision: number
  spec: Spec
  engine: string
}
export interface Forecast {
  id: number
  dataset: string
  source: string
  target: string
  cutoff: string
  created: string
  engine: string
  hash: string
  spec: Spec
  candidates: Proposal['top']
  verificationWarning?: string
  actual?: Draw
  verifiedRevision?: number
}
interface Studio extends DBSchema {
  presets: { key: number; value: Omit<Preset, 'id'> }
  forecasts: { key: number; value: Omit<Forecast, 'id'> }
}
const open = () =>
  openDB<Studio>('rising-studio', 1, {
    upgrade(db) {
      db.createObjectStore('presets', { autoIncrement: true })
      db.createObjectStore('forecasts', { autoIncrement: true })
    },
  })
let db: ReturnType<typeof open> | undefined
const database = () => (db ??= open())
export async function savePreset(name: string, spec: Spec) {
  validate(spec)
  name = name.trim()
  if (!name || name.length > 32) throw Error('策略名须为 1–32 个字符')
  const tx = (await database()).transaction('presets', 'readwrite')
  const revision =
    (await tx.store.getAll()).filter(
      (v) => v.name === name && (v.spec.game ?? 'ssq') === (spec.game ?? 'ssq'),
    ).length + 1
  const id = await tx.store.add({ name, revision, spec, engine: version })
  await tx.done
  return id
}
export async function presets(game: Game = 'ssq'): Promise<Preset[]> {
  const store = (await database()).transaction('presets').store
  const [items, ids] = await Promise.all([store.getAll(), store.getAllKeys()])
  return items
    .map((v, i) => ({ ...v, id: ids[i] }))
    .filter((v) => (v.spec.game ?? 'ssq') === game)
    .reverse()
}
export async function record(
  dataset: Dataset,
  history: Draw[],
  target: string,
  spec: Spec,
  candidates: Proposal['top'],
) {
  const { current, rows } = await read(dataset.id)
  const last = history.at(-1)
  if (
    dataset.game !== (spec.game ?? 'ssq') ||
    !last ||
    current.revision !== dataset.revision ||
    current.id !== dataset.id ||
    last.issue !== rows.at(-1)?.issue ||
    snapshot(rows.slice(-spec.window)) !== snapshot(history)
  )
    throw Error('数据已更新，请重新生成')
  if (
    !(dataset.game === 'ssq' ? /^\d{7}$/ : /^\d{5}$/).test(target) ||
    !consecutive(last, { ...last, issue: target })
  )
    throw Error('请输入紧邻的下一期号，跨年须确认新年首期')
  if (dataset.kind !== 'demo' && target <= archives[dataset.game].at(-1)!.issue)
    throw Error('该期已在历史范围内，请使用回测')
  const value = {
    dataset: dataset.id,
    source: dataset.name,
    target,
    cutoff: last.issue,
    created: new Date().toISOString(),
    engine: version,
    hash: snapshot(history),
    spec,
    candidates,
  }
  const tx = (await database()).transaction('forecasts', 'readwrite')
  if (
    (await tx.store.getAll()).some(
      (f) =>
        f.dataset === dataset.id && f.target === target && snapshotKey(f.spec) === snapshotKey(spec),
    )
  )
    throw Error('该参数已记录，请勿重复保存')
  await tx.store.add(value)
  await tx.done
}
function snapshotKey(spec: Spec) {
  return JSON.stringify(spec)
}
export async function forecasts(dataset: Dataset, rows: Draw[]): Promise<Forecast[]> {
  const tx = (await database()).transaction('forecasts', 'readwrite')
  const [values, ids] = await Promise.all([tx.store.getAll(), tx.store.getAllKeys()])
  const items: Forecast[] = []
  for (const [i, item] of values.entries()) {
    if (item.dataset !== dataset.id) continue
    const id = ids[i]
    const index = rows.findIndex((d) => d.issue === item.target)
    const actual = rows[index]
    const training = rows.slice(Math.max(0, index - item.spec.window), index)
    const mismatch =
      actual &&
      (training.at(-1)?.issue !== item.cutoff ||
        snapshot(training) !== item.hash ||
        (item.actual && snapshot([item.actual]) !== snapshot([actual])))
    if (!item.actual && actual && !mismatch) {
      item.actual = actual
      item.verifiedRevision = dataset.revision
      await tx.store.put(item, id)
    }
    items.push({
      ...item,
      id,
      verificationWarning: mismatch
        ? '目标期之前的记录与锁定时不一致，请核对期号和训练数据。'
        : undefined,
    })
  }
  await tx.done
  return items.reverse()
}
