import 'fake-indexeddb/auto'
import { expect, test } from 'vitest'
import rows from '../../docs/examples/ssq-demo.json'
import { commit, create, read, choose } from '../../src/data/db'
import { preview, encode } from '../../src/data/codec'
test('independent libraries, repeated imports, restoration and active library', async () => {
  const id = await create('测试库', 'demo')
  const first = preview(encode(rows, 'csv'), 'csv', [], id, 0)
  await commit(first)
  await choose(id)
  expect((await read()).rows).toEqual(rows)
  expect((await read('personal')).rows).toEqual([])
  await commit(preview(JSON.stringify(rows), 'json', rows, id, 1))
  expect((await read(id)).current.revision).toBe(1)
  const clone = await create('副本', 'demo')
  await commit(preview(encode((await read(id)).rows, 'json'), 'json', [], clone, 0))
  expect((await read(clone)).rows).toEqual(rows)
})
test('stale preview and invalid batches never partially write', async () => {
  const id = await create('并发', 'personal')
  const plan = preview(JSON.stringify(rows), 'json', [], id, 0)
  const broken = preview(JSON.stringify([...rows, { ...rows[0], blueBall: 4 }]), 'json', [], id, 0)
  await expect(commit(broken)).rejects.toThrow()
  expect((await read(id)).rows).toEqual([])
  const gapped = preview(JSON.stringify([rows[0], rows[2]]), 'json', [], id, 0)
  await expect(commit(gapped)).rejects.toThrow()
  await commit(gapped, true)
  await expect(commit(plan)).rejects.toThrow('STALE_REVISION')
  expect((await read(id)).rows).toHaveLength(2)
})
test('duplicate key aborts the entire IndexedDB transaction', async () => {
  const id = await create('回滚', 'personal')
  const p = preview(JSON.stringify(rows), 'json', [], id, 0)
  p.added.push(rows[0])
  await expect(commit(p)).rejects.toThrow()
  expect((await read(id)).rows).toEqual([])
  expect((await read(id)).current.revision).toBe(0)
})
