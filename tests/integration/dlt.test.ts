import 'fake-indexeddb/auto'
import { openDB } from 'idb'
import { expect, test } from 'vitest'
import { archive, archiveSet, dltArchive, dltSet } from '../../src/data/archive'
import { commit, read } from '../../src/data/db'
import { preview, encode } from '../../src/data/codec'
import { select, standard, inspect } from '../../src/engine/evaluation'
import { savePreset, presets } from '../../src/data/strategies'
import { defaults } from '../../src/engine/models'
import { register, historyList } from '../../src/data/evaluations'

test('old database migration retains user data and separates new DLT storage', async () => {
  const db = await openDB('risingAllTheWay', 1, {
    upgrade(db) {
      db.createObjectStore('datasets', { keyPath: 'id' })
      db.createObjectStore('draws', { keyPath: ['datasetId', 'issue'] })
      db.createObjectStore('settings')
      db.createObjectStore('imports', { autoIncrement: true })
    },
  })
  await db.put('datasets', {
    ...archiveSet,
    id: 'personal',
    kind: 'personal',
    name: '已有库',
    revision: 1,
  })
  await db.put('draws', { ...archive[0], datasetId: 'personal' })
  await db.put('settings', 'personal', 'current')
  db.close()
  const current = await read()
  expect(current.rows).toEqual([archive[0]])
  expect(current.current.name).toBe('已有库')
  const dlt = await read('dlt-personal')
  expect(dlt.current.game).toBe('dlt')
  await expect(
    commit(preview(encode(archive.slice(0, 1), 'csv'), 'csv', [], dlt.current.id, 0)),
  ).rejects.toThrow('彩种')
  await commit(preview(encode(dltArchive.slice(0, 2), 'json'), 'json', [], dlt.current.id, 0, 'dlt'))
  expect((await read('dlt-personal')).rows).toEqual(dltArchive.slice(0, 2))
  expect((await read('personal')).rows).toEqual([archive[0]])
})
test('presets and pending registrations are independent across games', async () => {
  for (const [dataset, rows] of [
    [archiveSet, archive],
    [dltSet, dltArchive],
  ] as const) {
    const game = dataset.game
    await savePreset('同名', {
      game,
      options: defaults(game),
      strategy: 'M03',
      window: 30,
      seed: 'x',
      count: 1,
    })
    const selection = select(rows, {
      ...standard(game),
      mode: 'future',
      size: 3,
      folds: 2,
      methods: ['M01'],
      windows: [30],
    })
    const plan = await register(selection, dataset, rows)
    expect(inspect(plan, rows).collected).toBe(0)
    await expect(register(selection, game === 'ssq' ? dltSet : archiveSet, rows)).rejects.toThrow('彩种')
  }
  for (const dataset of [archiveSet, dltSet]) {
    expect((await presets(dataset.game)).map((p) => p.revision)).toEqual([1])
    expect((await historyList(dataset.id)).map((log) => log.plan.datasetId)).toEqual([dataset.id])
  }
})
