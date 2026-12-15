import 'fake-indexeddb/auto'
import { expect, test } from 'vitest'
import { archive, archiveSet } from '../../src/data/archive'
import { evaluate, standard, select } from '../../src/engine/evaluation'
import { historyList, register, saveOutcome, loadOutcome } from '../../src/data/evaluations'
const grid = {
  ...standard(),
  windows: [30],
  methods: ['M01' as const],
  folds: 2,
  size: 5,
  horizon: 5,
  repeats: 5,
}
test('experiment registration is idempotent and cannot overwrite the report', async () => {
  const s = select(archive.slice(0, -5), grid)
  const a = await register(s, archiveSet, archive)
  expect(await register(s, archiveSet, archive)).toEqual(a)
  const r = evaluate(a, archive)
  await saveOutcome(a, archive, r)
  await expect(saveOutcome(a, archive, { ...r, p: 1.1 })).rejects.toThrow('不符')
  expect(await loadOutcome(a.id)).toEqual(r)
  expect((await historyList('archive')).find((x) => x.plan.id === a.id)?.completed).toBe(true)
})
test('one active prospective protocol even with concurrent registrations', async () => {
  const a = select(archive, { ...grid, mode: 'future' })
  const b = select(archive, { ...grid, mode: 'future', seed: '2' })
  await expect(register(a, { ...archiveSet, kind: 'demo' }, archive)).rejects.toThrow('只读')
  const attempts = await Promise.allSettled([
    register(a, archiveSet, archive),
    register(b, archiveSet, archive),
  ])
  expect(attempts.filter((t) => t.status === 'fulfilled')).toHaveLength(1)
})
