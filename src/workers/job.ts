export function runWorker<T>(
  data: unknown,
  done: (value: T, digest: string) => void,
  failed: (message: string) => void,
) {
  const worker = new Worker(new URL('./calculate.ts', import.meta.url), { type: 'module' })
  let active = true
  const cancel = () => {
    active = false
    worker.terminate()
  }
  worker.onmessage = ({ data }) => {
    if (!active) return
    cancel()
    if (data.error) failed(data.error)
    else done(data.result, data.digest)
  }
  worker.onerror = () => {
    if (active) {
      cancel()
      failed('任务执行失败，请重试')
    }
  }
  worker.postMessage(data)
  return cancel
}
