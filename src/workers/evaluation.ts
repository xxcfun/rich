import { select, evaluate } from '../engine/evaluation'
self.onmessage = ({ data }) => {
  try {
    const progress = (done: number, total: number) => self.postMessage({ done, total })
    const result = data.plan
      ? evaluate(data.plan, data.rows, progress)
      : select(data.rows, data.grid, progress)
    self.postMessage({ result })
  } catch (e) {
    self.postMessage({ error: (e as Error).message })
  }
}
