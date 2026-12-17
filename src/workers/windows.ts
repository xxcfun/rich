import { compareWindow, windows } from '../engine/windows'

self.onmessage = ({ data }) => {
  try {
    for (const size of [...windows, 0]) {
      self.postMessage({ result: compareWindow(data.rows, data.game, size) })
    }
  } catch (e) {
    self.postMessage({ error: (e as Error).message })
  }
}
