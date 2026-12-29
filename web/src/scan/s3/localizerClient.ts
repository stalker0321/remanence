import type { LocalizerReply, LocalizerRequest } from './localizerWorker'

export interface LocalizerNetwork {
  run(input: Float32Array): Promise<Float32Array>
  close(): void
}

const START_MS = 20_000

/** Starts the localizer's worker with `model`; rejects where workers or WASM SIMD are missing. `lost` hears of a worker that dies later. */
export function startLocalizerWorker(model: Uint8Array, lost: () => void = () => undefined): Promise<LocalizerNetwork> {
  return new Promise((resolve, reject) => {
    if (typeof Worker === 'undefined') { reject(new Error('no workers')); return }
    const worker = new Worker(new URL('./localizerWorker.ts', import.meta.url), { type: 'module' })
    const pending = new Map<number, { resolve(output: Float32Array): void; reject(error: Error): void }>()
    let nextId = 1
    let dead = false
    let ready = false
    const fail = () => {
      if (dead) return
      dead = true
      if (ready) lost()
      clearTimeout(timer)
      worker.terminate()
      for (const entry of pending.values()) entry.reject(new Error('localizer worker failed'))
      pending.clear()
      reject(new Error('localizer worker failed'))
    }
    const timer = setTimeout(fail, START_MS)
    const send = (request: LocalizerRequest, transfer: Transferable[] = []) => worker.postMessage(request, transfer)
    worker.onerror = fail
    worker.onmessage = (event: MessageEvent<LocalizerReply>) => {
      const reply = event.data
      if (reply.kind === 'failed') { fail(); return }
      if (reply.kind === 'ready') {
        clearTimeout(timer)
        ready = true
        resolve({
          run: (input) => new Promise((done, broken) => {
            if (dead) { broken(new Error('localizer worker failed')); return }
            const id = nextId++
            pending.set(id, { resolve: done, reject: broken })
            send({ kind: 'run', id, input }, [input.buffer])
          }),
          close: fail,
        })
        return
      }
      const entry = pending.get(reply.id)
      pending.delete(reply.id)
      if (reply.output) entry?.resolve(reply.output)
      else entry?.reject(new Error('localizer failed'))
    }
    send({ kind: 'load', base: import.meta.env.BASE_URL, model })
  })
}
