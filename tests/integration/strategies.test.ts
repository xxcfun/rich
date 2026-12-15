import 'fake-indexeddb/auto'
import { test, expect } from 'vitest'
import { commit, create, read } from '../../src/data/db'
import { record, forecasts, savePreset, presets } from '../../src/data/strategies'
import { preview } from '../../src/data/codec'
import { defaults, propose, type Spec } from '../../src/engine/models'
import { archive } from '../../src/data/archive'
const spec: Spec = { strategy: 'M03', count: 2, window: 30, seed: 'test', options: defaults() }
test('same-name presets keep historical weights and versions', async () => {
  await savePreset('one', spec)
  await savePreset('one', { ...spec, count: 4 })
  expect((await presets()).map((p) => [p.revision, p.spec.count])).toEqual([
    [2, 4],
    [1, 2],
  ])
})
test('pin forecasts and append actual results only when present', async () => {
  const id = await create('演示1', 'demo')
  const rows = archive.slice(0, 30)
  await commit(preview(JSON.stringify(rows), 'json', [], id, 0))
  const { current } = await read(id)
  const { top } = propose(rows, spec, false)
  const next = archive[30]
  await record(current, rows, next.issue, spec, top)
  expect((await forecasts(current, rows))[0].actual).toBeUndefined()
  await expect(record(current, rows, next.issue, spec, top)).rejects.toThrow('重复')
  await commit(preview(JSON.stringify([next]), 'json', rows, id, 1))
  const updated = await read(id)
  const [f] = await forecasts(updated.current, updated.rows)
  expect(f.actual).toEqual(next)
  expect(f.verifiedRevision).toEqual(2)
  expect(f.candidates).toEqual(top)
  await expect(record(current, rows, next.issue, spec, top)).rejects.toThrow('更新')
})
