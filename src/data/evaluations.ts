import { openDB, type DBSchema } from 'idb'
import { digest, snapshot } from '../engine/backtest'
import { inspect, lock, type Selection, type Lock, type Outcome } from '../engine/evaluation'
import { rules, type Dataset, type Draw } from '../domain'
interface Store extends DBSchema {
  plans: { key: string; value: Lock }
  reports: { key: string; value: { outcome: Outcome; checksum: string } }
}
const open = () =>
  openDB<Store>('rising-evaluation', 1, {
    upgrade(db) {
      db.createObjectStore('plans', { keyPath: 'id' })
      db.createObjectStore('reports')
    },
  })
let connection: ReturnType<typeof open> | undefined
const database = () => (connection ??= open())
export async function register(selection: Selection, dataset: Dataset, rows: Draw[]) {
  if ((selection.grid.game ?? 'ssq') !== dataset.game) throw Error('评估彩种不匹配')
  const future = selection.grid.mode === 'future'
  if (
    future &&
    (dataset.kind !== 'archive' ||
      dataset.id !== rules[dataset.game].archive ||
      selection.cut !== rows.length)
  )
    throw Error('前瞻登记仅限当前只读历史库的最新一期')
  const plan = lock(selection, dataset.id, dataset.name, new Date().toISOString())
  const { end } = inspect(plan, rows)
  if (!future && end !== rows.length) throw Error('选模期间历史发生变化，请重新运行')
  const db = await database()
  const tx = db.transaction(['plans', 'reports'], 'readwrite')
  const plans = tx.objectStore('plans'),
    reports = tx.objectStore('reports')
  for (const prev of await plans.getAll()) {
    if (prev.datasetId !== plan.datasetId) continue
    if (prev.selection.seal === selection.seal) return prev
    if (future && prev.selection.grid.mode === 'future') {
      const prior = await reports.get(prev.id)
      if (!prior || prior.outcome.config.end >= selection.cutoff)
        throw Error('同一历史库已有前瞻方案。原测试完成并新增数据后才能再次登记')
    }
  }
  await plans.add(plan)
  await tx.done
  return plan
}
export async function historyList(datasetId: string) {
  const tx = (await database()).transaction(['plans', 'reports'])
  const [all, completed] = await Promise.all([
    tx.objectStore('plans').getAll(),
    tx.objectStore('reports').getAllKeys(),
  ])
  const ids = new Set(completed)
  return all
    .filter((p) => p.datasetId === datasetId)
    .sort((a, b) => b.registered.localeCompare(a.registered))
    .map((plan) => ({ plan, completed: ids.has(plan.id) }))
}
export async function saveOutcome(plan: Lock, rows: Draw[], outcome: Outcome) {
  const { end, ready } = inspect(plan, rows)
  if (!ready || outcome.hash !== snapshot(rows.slice(0, end))) throw Error('测试输入已变更')
  const checksum = digest(outcome)
  const db = await database()
  const tx = db.transaction(['plans', 'reports'], 'readwrite')
  const stored = await tx.objectStore('plans').get(plan.id)
  if (!stored || digest(stored) !== digest(plan)) throw Error('找不到原始登记')
  const reports = tx.objectStore('reports')
  const prior = await reports.get(plan.id)
  if (prior && prior.checksum !== checksum) throw Error('重算与原报告不符，已保留原报告')
  if (!prior) await reports.add({ outcome, checksum }, plan.id)
  await tx.done
}
export async function loadOutcome(id: string) {
  const data = await (await database()).get('reports', id)
  if (data && data.checksum !== digest(data.outcome)) throw Error('报告摘要异常')
  return data?.outcome
}
