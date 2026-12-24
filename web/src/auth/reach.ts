import { AuthError } from './errors'

/** The server gave no real answer: a gateway error, an outage or "too busy". Asking again is safe. */
export const unreachedStatus = (status: number): boolean => status === 408 || status === 429 || status >= 500

/** The request was lost on the way (offline, timeout, a gateway page instead of an answer). */
export const lostRequest = (error: unknown): boolean => error instanceof AuthError && error.code === 'TRANSPORT_FAILED'

/** Reads a same-origin file that may be large: slow is fine, silence longer than [stallMs] is a failure. */
export async function fetchAsset(url: string, init: Omit<RequestInit, 'signal'> = {}, signal?: AbortSignal, stallMs = 20_000): Promise<Uint8Array> {
  const controller = new AbortController()
  const stop = () => controller.abort()
  if (signal?.aborted) stop()
  signal?.addEventListener('abort', stop, { once: true })
  let timer = setTimeout(stop, stallMs)
  try {
    const response = await fetch(url, { ...init, signal: controller.signal })
    if (response.status !== 200) throw new Error(`asset ${response.status}`)
    const reader = response.body?.getReader()
    if (!reader) return new Uint8Array(await response.arrayBuffer())
    const chunks: Uint8Array[] = []
    let total = 0
    for (;;) {
      clearTimeout(timer)
      timer = setTimeout(stop, stallMs)
      const step = await reader.read()
      if (step.done) break
      chunks.push(step.value)
      total += step.value.length
    }
    const bytes = new Uint8Array(total)
    let offset = 0
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length }
    return bytes
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', stop)
  }
}
