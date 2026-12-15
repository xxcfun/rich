import { compute } from '../engine/stats'
import { preview } from '../data/codec'
self.onmessage = async ({ data: d }) => {
  try {
    if (d.file) {
      const bytes = await (d.file as File).arrayBuffer()
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
      const digest = crypto.subtle
        ? Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (v) =>
            v.toString(16).padStart(2, '0'),
          ).join('')
        : 'unavailable'
      self.postMessage({ result: preview(text, d.format, d.rows, d.id, d.revision, d.game), digest })
    } else {
      self.postMessage({ result: compute(d.rows, d.start, d.color) })
    }
  } catch (e) {
    self.postMessage({ error: (e as Error).message })
  }
}
