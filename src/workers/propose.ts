import { propose } from '../engine/models'
self.onmessage = ({ data }) => {
  try {
    self.postMessage({ result: propose(data.history, data.spec) })
  } catch (e) {
    self.postMessage({ error: (e as Error).message })
  }
}
