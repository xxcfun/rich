import 'fake-indexeddb/auto'
import { expect, test } from 'vitest'
import rows from '../../docs/examples/ssq-demo.json'
import { finish, startRun, restore } from '../../src/data/runs'
import { read } from '../../src/data/db'
import { simulate } from '../../src/engine/backtest'
test('snapshots persist original rows and block tampered replays', async () => {
  const input = structuredClone(rows)
  const run = await startRun((await read('demo')).current, input, {
    window: 3,
    mode: 'expanding',
    strategy: 'F00',
    count: 1,
    start: '2000004',
    end: '2000006',
    seed: '4',
    repeats: 4,
    split: '验证',
  })
  const result = simulate(input, run.config)
  const saved = await finish(run, 'completed', 3, undefined, result)
  input.pop()
  expect(await restore(saved)).toEqual({ rows, result })
  await expect(restore({ ...saved, hash: 'bad' })).rejects.toThrow('快照')
  await expect(restore({ ...saved, engine: 'other' })).rejects.toThrow('版本')
  await expect(restore({ ...saved, checksum: 'bad' })).rejects.toThrow('结果')
  await expect(finish(run, 'cancelled', 2)).rejects.toThrow('已结束')
})
