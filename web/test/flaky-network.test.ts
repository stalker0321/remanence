import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DOWNLOAD_STALL_MS, REQUEST_TIMEOUT_MS, fetchTransport, uploadTimeoutMs } from '../src/auth/http'
import { fetchAsset } from '../src/auth/reach'
import { fetchSealedCover, SEALED_COVER_WAIT_MS } from '../src/collage/cover'
import { MusicDraft, searchMusic } from '../src/create/music'
import { lookupRecipient, RecipientDraft, type RecipientSnapshot } from '../src/create/recipient'
import { sendExit, sendFeedback, sendRetryable } from '../src/create/sendFeedback'
import { fetchPendingIncoming } from '../src/sync/pendingIncoming'
import { explainScan } from '../src/scan/notice'
import { SyncError } from '../src/sync/errors'
import { SessionStore } from '../src/session/session'
import type { ServicePin } from '../src/gift/claim'
import type { ApiRequest, ApiTransport } from '../src/auth/http'

const A = '11111111-2222-4333-8444-555555555555'
const B = '66666666-7777-4888-8999-aaaaaaaaaaaa'

/** A network that accepts the request and then says nothing, as in a tunnel. */
function hang() {
  const seen: AbortSignal[] = []
  const fetcher = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_, reject) => {
    const signal = init.signal as AbortSignal
    seen.push(signal)
    signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
  }))
  vi.stubGlobal('fetch', fetcher)
  return { fetcher, seen }
}

/** Headers arrive, then one chunk per step; the body errors when the request is aborted, as fetch does. */
function trickle(chunks: number, everyMs: number, status = 200) {
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => new Response(new ReadableStream({
    start(controller) {
      let left = chunks
      const timer = setInterval(() => {
        if (left-- > 0) controller.enqueue(new Uint8Array([1]))
        else { clearInterval(timer); if (chunks >= 0) controller.close() }
      }, everyMs)
      init.signal!.addEventListener('abort', () => { clearInterval(timer); controller.error(new DOMException('aborted', 'AbortError')) })
    },
  }), { status })))
}

const settle = async (work: Promise<unknown>, ms: number) => {
  const outcome = work.then((value) => ({ value }), (error: { code?: string }) => ({ code: error.code ?? String(error) }))
  await vi.advanceTimersByTimeAsync(ms)
  return Promise.race([outcome, Promise.resolve('pending' as const)])
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('every call ends by itself', () => {
  const transport = fetchTransport('https://api.example')

  it('gives up on a silent server: reads, writes, music', async () => {
    hang()
    const cases: [ApiRequest, number][] = [
      [{ path: '/v1/directory/handles/ada', method: 'GET' }, REQUEST_TIMEOUT_MS.read],
      [{ path: '/v1/capsules', method: 'POST', body: {} }, REQUEST_TIMEOUT_MS.write],
      [{ path: '/music/v1/search', method: 'GET' }, REQUEST_TIMEOUT_MS.music],
    ]
    for (const [request, limit] of cases) {
      const work = transport.request(request)
      expect(await settle(work, limit - 1), request.path).toBe('pending')
      expect(await settle(work, 1), request.path).toEqual({ code: 'TRANSPORT_FAILED' })
    }
  })

  it('reports the caller\'s own cancel as a cancel, also while the body is being read', async () => {
    trickle(1000, 100)
    const controller = new AbortController()
    const work = settle(transport.request({ path: '/v1/x', method: 'GET', signal: controller.signal }), 450)
    await work
    const reading = transport.requestBytes({ path: '/v1/x', maxBytes: 5000, signal: controller.signal })
    const ended = reading.catch((error: { code: string }) => error.code)
    await vi.advanceTimersByTimeAsync(450)
    controller.abort()
    expect(await ended).toBe('CANCELLED')
  })

  it('lets a slow download finish but not a silent one', async () => {
    trickle(6, DOWNLOAD_STALL_MS - 1000)
    const slow = transport.requestBytes({ path: '/v1/x', maxBytes: 100 })
    expect(await settle(slow, DOWNLOAD_STALL_MS * 7)).toMatchObject({ value: { status: 200 } })
    trickle(6, DOWNLOAD_STALL_MS + 1000)
    expect(await settle(transport.requestBytes({ path: '/v1/x', maxBytes: 100 }), DOWNLOAD_STALL_MS + 1)).toEqual({ code: 'TRANSPORT_FAILED' })
  })

  it('gives a large upload time by its size', async () => {
    hang()
    const body = new Uint8Array(3_200_000)
    expect(uploadTimeoutMs(body.length)).toBe(130_000)
    const work = transport.uploadBytes({ path: `/v1/capsules/${A}/blobs/${B}`, token: 't', idempotencyKey: A, ciphertextSha256: new Uint8Array(32), body })
    expect(await settle(work, 129_999)).toBe('pending')
    expect(await settle(work, 1)).toEqual({ code: 'TRANSPORT_FAILED' })
  })

  it('stops waiting for the recipient\'s song cover, so the card opens without it', async () => {
    const { seen } = hang()
    const work = fetchSealedCover({ provider: 'coverartarchive', url: 'https://archive.org/download/x/y.jpg', sha256: new Uint8Array(32), mimeType: 'image/jpeg', width: 1, height: 1 })
    expect(await settle(work, SEALED_COVER_WAIT_MS)).toEqual({ value: null })
    expect(seen[0]!.aborted).toBe(true)
  })

  it('does not wait forever for a model file', async () => {
    hang()
    const work = fetchAsset('/model.onnx')
    expect(await settle(work, 19_999)).toBe('pending')
    expect(await settle(work, 1)).not.toBe('pending')
  })
})

describe('no answer is not "nothing found"', () => {
  const session = () => {
    const store = new SessionStore('en')
    store.signIn({ accountId: A, bundleId: B, handle: 'ada', accessToken: 'access', refreshToken: 'refresh', accessExpiresAt: '2030-10-20T00:00:00Z', refreshExpiresAt: '2030-11-20T00:00:00Z' })
    store.unlock()
    return store
  }
  const answering = (status: number): ApiTransport => ({ request: async () => ({ status, body: null }) })

  it('separates an absent person from a server that is down', async () => {
    expect(await lookupRecipient(session(), answering(404), 'bob')).toEqual({ kind: 'not-found' })
    for (const status of [500, 502, 503, 504]) {
      await expect(lookupRecipient(session(), answering(status), 'bob')).rejects.toMatchObject({ code: 'TRANSPORT_FAILED' })
    }
  })
  it('calls a gateway error an outage of the search', async () => {
    for (const status of [429, 502, 503, 504]) {
      await expect(searchMusic(session(), answering(status), 'song')).rejects.toMatchObject({ code: 'MUSIC_UNAVAILABLE' })
    }
  })
  it('drops answers that arrive out of order', () => {
    const music = new MusicDraft()
    const first = music.nextTicket()
    const second = music.nextTicket()
    const hit = (id: string) => ({ id, title: id, artists: ['x'], version: null, release: null, year: null, durationMs: null, artworkAvailable: false, recordingMbid: null })
    expect(music.offer(second, [hit(B)])).toBe(true)
    expect(music.offer(first, [hit(A)])).toBe(false)
    expect(music.hits().map((item) => item.id)).toEqual([B])

    const recipient = new RecipientDraft()
    const slow = recipient.nextTicket(A)
    const quick = recipient.nextTicket(A)
    expect(recipient.offer(quick, A, { handle: 'bob' } as RecipientSnapshot)).toBe(true)
    expect(recipient.offer(slow, A, { handle: 'ada' } as RecipientSnapshot)).toBe(false)
    expect(recipient.pending()?.handle).toBe('bob')
  })
  it('tells the scan that some gifts did not load, and does not wait once per gift', async () => {
    const rows = { items: [1, 2, 3].map(() => ({ delivery_id: A, capsule_id: B })) }
    const calls: string[] = []
    const load = (fail: () => Promise<{ status: number; body: unknown }>) => {
      calls.length = 0
      let unreached = 0
      const transport: ApiTransport = { request: async ({ path }) => { calls.push(path); return path === '/v2/pending-incoming' ? { status: 200, body: rows } : fail() } }
      return fetchPendingIncoming(transport, () => 't', { accountId: A, bundleId: B }, {} as ServicePin, undefined, () => { unreached += 1 })
        .then((items) => ({ items, unreached }))
    }
    const { AuthError } = await import('../src/auth/errors')
    expect(await load(async () => { throw new AuthError('TRANSPORT_FAILED') })).toEqual({ items: [], unreached: 1 })
    expect(calls).toHaveLength(2)
    expect(await load(async () => ({ status: 503, body: null }))).toEqual({ items: [], unreached: 3 })
    expect(await load(async () => ({ status: 404, body: null }))).toEqual({ items: [], unreached: 0 })
    expect(explainScan(new SyncError('UNREACHED'))).toBe('scanLoadIncomplete')
  })
})

describe('what a failed send offers', () => {
  it('retries what may pass, never a definite refusal', () => {
    for (const code of ['transport', 'cancelled', 'unknown', 'http', 'INTERNAL_UNAVAILABLE', 'RATE_LIMITED']) {
      expect(sendRetryable({ kind: 'unknown', stage: 'upload', code }), code).toBe(true)
      expect(sendRetryable({ kind: 'refused', stage: 'draft', code }), code).toBe(true)
    }
    expect(sendRetryable({ kind: 'access-unavailable' })).toBe(true)
    expect(sendRetryable({ kind: 'refused', stage: 'preflight', code: 'expression' })).toBe(true)
    for (const code of ['RECIPIENT_KEY_STALE', 'TERMS_REQUIRED', 'FINALIZE_CONFLICT', 'malformed']) {
      expect(sendRetryable({ kind: 'unknown', stage: 'finalize', code }), code).toBe(false)
    }
    expect(sendRetryable({ kind: 'refused', stage: 'preflight', code: 'photos' })).toBe(false)
    expect(sendRetryable({ kind: 'access-denied' })).toBe(false)
    expect(sendRetryable({ kind: 'sent', readyAt: '', locator: null })).toBe(false)
    expect(sendRetryable(null)).toBe(false)
  })
  it('says "not sent yet" only before finalize, and points to history after it', () => {
    const early = sendFeedback({ kind: 'unknown', stage: 'upload', code: 'transport' })
    expect(early).toEqual({ notice: 'sendInterrupted', help: 'sendRetryHelp' })
    expect(sendExit(early).target).toBe('home')
    const late = sendFeedback({ kind: 'unknown', stage: 'finalize', code: 'transport' })
    expect(late).toEqual({ notice: 'sendNotConfirmed', help: 'sendRetryHelp' })
    expect(sendExit(late).target).toBe('history')
  })
})
