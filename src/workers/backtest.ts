import { simulate, snapshot } from '../engine/backtest'
self.onmessage = ({ data }) => {
  try {
    if (snapshot(data.rows) !== data.digest) throw Error('快照校验失败')
    const result = simulate(data.rows, data.config, (done, total) => self.postMessage({ done, total }))
    self.postMessage({ result })
  } catch (e) {
    self.postMessage({ error: (e as Error).message })
  }
}
