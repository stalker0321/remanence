/// <reference lib="webworker" />
import * as ort from 'onnxruntime-web/wasm'

/**
 * Runs the card localizer off the main thread in onnxruntime-web (WASM, SIMD),
 * one session for as long as the page lives. It sees 320x320 numbers and gives
 * back 320x320 numbers; nothing is fetched here but the site's own runtime.
 */
declare const self: DedicatedWorkerGlobalScope

export type LocalizerRequest = { kind: 'load'; base: string; model: Uint8Array } | { kind: 'run'; id: number; input: Float32Array }
export type LocalizerReply = { kind: 'ready' } | { kind: 'failed' } | { kind: 'result'; id: number; output: Float32Array | null }

let session: ort.InferenceSession | null = null
// A session cannot run twice at once.
let queue: Promise<void> = Promise.resolve()

async function handle(request: LocalizerRequest): Promise<void> {
  if (request.kind === 'load') {
    try {
      // One thread: the site is not cross-origin isolated.
      ort.env.wasm.numThreads = 1
      ort.env.logLevel = 'error'
      ort.env.wasm.wasmPaths = { wasm: `${request.base}ort/ort-wasm-simd-threaded.wasm` }
      session = await ort.InferenceSession.create(request.model, { executionProviders: ['wasm'] })
      self.postMessage({ kind: 'ready' } satisfies LocalizerReply)
    } catch {
      self.postMessage({ kind: 'failed' } satisfies LocalizerReply)
    }
    return
  }
  let output: Float32Array | null = null
  try {
    if (session === null) throw new Error('not loaded')
    const input = new ort.Tensor('float32', request.input, [1, 3, 320, 320])
    const result = await session.run({ [session.inputNames[0]!]: input })
    output = (result[session.outputNames[0]!]!.data as Float32Array).slice()
  } catch { /* The caller hears null. */ }
  request.input.fill(0)
  self.postMessage({ kind: 'result', id: request.id, output } satisfies LocalizerReply, output === null ? [] : [output.buffer])
}

self.onmessage = (event: MessageEvent<LocalizerRequest>) => {
  const request = event.data
  queue = queue.then(() => handle(request))
}
