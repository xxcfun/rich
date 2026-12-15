import { archives, archiveSet, dltSet } from './archive'
import { openDB, type DBSchema } from 'idb'
import { assertGame, type Dataset, type Draw, type Game } from '../domain'
import type { Plan } from './codec'
interface Storage extends DBSchema {
  datasets: { key: string; value: Dataset }
  draws: {
    key: [string, string]
    value: Draw & { datasetId: string }
    indexes: { date: [string, string] }
  }
  settings: { key: string; value: string }
  imports: {
    key: number
    value: {
      datasetId: string
      revision: number
      added: number
      total: number
      at: string
      warnings: string[]
      digest: string
    }
  }
}
function dataset(id: string, name: string, kind: Dataset['kind'], game: Game = 'ssq'): Dataset {
  return { id, name, kind, game, revision: 0, updatedAt: new Date().toISOString() }
}
function connect() {
  return openDB<Storage>('risingAllTheWay', 2, {
    upgrade(db, old, _version, transaction) {
      if (old < 1) {
        const sets = db.createObjectStore('datasets', { keyPath: 'id' })
        sets.add(dataset('personal', '我的数据', 'personal'))
        sets.add(dataset('demo', '内置样例', 'demo'))
        const draws = db.createObjectStore('draws', { keyPath: ['datasetId', 'issue'] })
        draws.createIndex('date', ['datasetId', 'date'])
        db.createObjectStore('settings')
        db.createObjectStore('imports', { autoIncrement: true })
      }
      const sets = transaction.objectStore('datasets')
      sets.add(dataset('dlt-personal', '大乐透个人库', 'personal', 'dlt'))
      sets.add(dataset('dlt-demo', '大乐透样例', 'demo', 'dlt'))
    },
    blocking() {
      void connection?.then((db) => db.close())
      connection = undefined
    },
    blocked() {
      window.dispatchEvent(new Event('db-blocked'))
    },
  })
}
let connection: ReturnType<typeof connect> | undefined
const database = () => (connection ??= connect())
export async function read(id?: string) {
  const db = await database()
  const t = db.transaction(['datasets', 'settings', 'draws'])
  const sets = await t.objectStore('datasets').getAll()
  sets.unshift(archiveSet, dltSet)
  const chosen = id ?? (await t.objectStore('settings').get('current'))
  const current =
    sets.find((d) => d.id === chosen) ??
    (sets.some((d) => d.id === 'personal' && d.revision > 0)
      ? sets.find((d) => d.id === 'personal')!
      : archiveSet)
  if (current.kind === 'archive') return { sets, current, rows: archives[current.game] }
  const data = await t
    .objectStore('draws')
    .getAll(IDBKeyRange.bound([current.id, ''], [current.id, '\uffff']))
  const rows = data.map(({ issue, date, redBalls, blueBall, blueBall2 }) => ({
    issue,
    date,
    redBalls,
    blueBall,
    ...(blueBall2 !== undefined ? { blueBall2 } : {}),
  }))
  return { sets, current, rows }
}
export async function choose(id: string) {
  await (await database()).put('settings', id, 'current')
}
export async function create(name: string, kind: 'personal' | 'demo', game: Game = 'ssq') {
  const id =
    crypto.randomUUID?.() ??
    Array.from(crypto.getRandomValues(new Uint8Array(16)), (v) => v.toString(16).padStart(2, '0')).join(
      '',
    )
  const set = dataset(id, name, kind, game)
  await (await database()).add('datasets', set)
  return set.id
}
export async function commit(plan: Plan, confirmed = false, digest = '') {
  if (plan.errors.length || (!confirmed && plan.warnings.length)) throw Error('请修正错误或确认警告')
  const db = await database()
  const t = db.transaction(['datasets', 'draws', 'imports'], 'readwrite')
  const sets = t.objectStore('datasets')
  const set = await sets.get(plan.id)
  if (!set || set.revision !== plan.revision)
    throw Error('STALE_REVISION 数据已更新，请重新选择文件预览')
  if (plan.game !== set.game) throw Error('目标库彩种不匹配')
  assertGame(plan.added, set.game)
  if (!plan.added.length) return
  set.revision++
  set.updatedAt = new Date().toISOString()
  const writes = plan.added.map((d) => t.objectStore('draws').add({ ...d, datasetId: set.id }))
  await Promise.all([
    t.done,
    ...writes,
    sets.put(set),
    t.objectStore('imports').add({
      datasetId: set.id,
      revision: set.revision,
      added: plan.added.length,
      total: plan.total,
      at: set.updatedAt,
      warnings: plan.warnings,
      digest,
    }),
  ])
}
