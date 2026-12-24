import { afterEach, describe, expect, it, vi } from 'vitest'
import { canonicalCoverUrl, fetchSealedCover, pickReleaseGroup, resolveCover, type HeldCover, type ServerCovers } from '../src/collage/cover'

describe('song covers', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('picks the earliest dated release group, unknown dates last, id as the tie-break', () => {
    const a = '11111111-1111-4111-8111-111111111111'
    const b = '22222222-2222-4222-8222-222222222222'
    const c = '33333333-3333-4333-8333-333333333333'
    expect(pickReleaseGroup({ releases: [
      { date: null, 'release-group': { id: a } },
      { date: '1975-11-21', 'release-group': { id: c } },
      { date: '1975-11-21', 'release-group': { id: b } },
      { date: '1970', 'release-group': { id: 'not-a-uuid' } },
    ] })).toBe(b)
    expect(pickReleaseGroup({ releases: [] })).toBeNull()
  })

  it('maps the browser-visible last hop back to the archive.org download URL Android seals', () => {
    expect(canonicalCoverUrl('https://dn710607.ca.archive.org/0/items/mbid-956f/mbid-956f-34025419985_thumb500.jpg'))
      .toBe('https://archive.org/download/mbid-956f/mbid-956f-34025419985_thumb500.jpg')
    expect(canonicalCoverUrl('https://archive.org/download/x/y.jpg')).toBe('https://archive.org/download/x/y.jpg')
    expect(canonicalCoverUrl('https://evil.example/0/items/x/y.jpg')).toBeNull()
    expect(canonicalCoverUrl('https://archive.org:8443/download/x/y.jpg')).toBeNull()
    expect(canonicalCoverUrl('http://dn1.ca.archive.org/0/items/x/y.jpg')).toBeNull()
    expect(canonicalCoverUrl('https://dn1.ca.archive.org/0/items/x/y.jpg?t=1')).toBeNull()
  })

  const RECORDING = '46fe768c-7b38-4147-9f02-815b9f0759e2'
  const FIRST = '11111111-1111-4111-8111-111111111111'
  const SECOND = '22222222-2222-4222-8222-222222222222'
  const metadata = () => new Response(JSON.stringify({ releases: [
    { date: '1970', 'release-group': { id: FIRST } }, { date: '1980', 'release-group': { id: SECOND } },
  ] }), { status: 200 })
  const image = () => {
    const response = new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { 'content-type': 'image/jpeg' } })
    Object.defineProperty(response, 'url', { value: 'https://archive.org/download/x/y.jpg' })
    return response
  }
  const serve = (...answers: Array<() => Response>) => {
    const fetcher = vi.fn(async (_url: string) => {
      const next = answers.shift()
      if (next === undefined) throw new Error('unexpected request')
      return next()
    })
    vi.stubGlobal('fetch', fetcher)
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 500, height: 500, close: () => {} })))
    return fetcher
  }

  it('tries again after a busy service and a lost connection, without asking twice for what it knows', async () => {
    const fetcher = serve(() => new Response(null, { status: 503 }), metadata, () => { throw new TypeError('network') })
    expect(await resolveCover(RECORDING, undefined, [0, 0])).toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(4)

    const lucky = serve(metadata, () => { throw new TypeError('network') }, image)
    expect((await resolveCover(RECORDING, undefined, [0, 0]))?.ref.url).toBe('https://archive.org/download/x/y.jpg')
    expect(lucky.mock.calls.filter(([url]) => url.includes('musicbrainz'))).toHaveLength(1)
  })

  it('takes the next album when the earliest has no front image', async () => {
    const fetcher = serve(metadata, () => new Response(null, { status: 404 }), image)
    expect(await resolveCover(RECORDING, undefined, [0, 0])).not.toBeNull()
    expect(fetcher.mock.calls[2]![0]).toContain(SECOND)
  })

  it('does not repeat a definite answer, and stops when the song changes', async () => {
    const none = serve(() => new Response(null, { status: 404 }))
    expect(await resolveCover(RECORDING, undefined, [0, 0])).toBeNull()
    expect(none).toHaveBeenCalledTimes(1)

    const abort = new AbortController()
    const busy = serve(() => { abort.abort(); return new Response(null, { status: 503 }) })
    expect(await resolveCover(RECORDING, abort.signal, [60_000])).toBeNull()
    expect(busy).toHaveBeenCalledTimes(1)
  })

  const RELEASE = '44444444-4444-4444-8444-444444444444'
  const STABLE = 'https://archive.org/download/x/y.jpg'
  const answer = (status: number, body: unknown = { url: STABLE }) => vi.fn<ServerCovers>(async () => ({ status, body }))
  const silent = () => vi.fn<ServerCovers>((_recording, _release, signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted')))))

  it('asks the archive for a known release without MusicBrainz, and falls back when it has no cover', async () => {
    const direct = serve(image)
    expect(await resolveCover(RECORDING, undefined, [], { release: RELEASE })).not.toBeNull()
    expect(direct.mock.calls).toEqual([[`https://coverartarchive.org/release/${RELEASE}/front-500`, expect.anything()]])
    const fallback = serve(() => new Response(null, { status: 404 }), metadata, image)
    expect(await resolveCover(RECORDING, undefined, [], { release: RELEASE })).not.toBeNull()
    expect(fallback).toHaveBeenCalledTimes(3)
    // Trouble with the release is not a "no cover": it is tried again.
    const passing = serve(() => new Response(null, { status: 503 }), () => new Response(null, { status: 404 }), image)
    expect(await resolveCover(RECORDING, undefined, [0], { release: RELEASE })).not.toBeNull()
    expect(passing).toHaveBeenCalledTimes(3)
  })

  it('downloads the cover from the address the server names, and believes its "none"', async () => {
    const fetcher = serve(image)
    const server = answer(200)
    const cover = await resolveCover(RECORDING, undefined, [], { server, release: RELEASE })
    expect(cover?.ref).toMatchObject({ provider: 'coverartarchive', url: STABLE, width: 500 })
    expect(cover?.bytes).toEqual(new Uint8Array([1, 2, 3]))
    expect(server.mock.calls[0]!.slice(0, 2)).toEqual([RECORDING, RELEASE])
    expect(fetcher.mock.calls).toEqual([[STABLE, expect.objectContaining({ credentials: 'omit', referrerPolicy: 'no-referrer' })]])
    expect(await resolveCover(RECORDING, undefined, [], { server: answer(404, { url: null }) })).toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('asks the archive itself when the server is older, in trouble, untrustworthy or silent', async () => {
    const refusing = vi.fn<ServerCovers>(async () => { throw new Error('offline') })
    const untrusted = ['https://evil.example/y.jpg', 'http://archive.org/download/x/y.jpg', `${STABLE}?sig=1`, 'https://archive.org:8443/download/x/y.jpg',
      'https://user@archive.org/download/x/y.jpg', 'https://archive.org/download/../x/y.jpg', 'https://dn1.ca.archive.org/0/items/x/y.jpg',
      `https://archive.org/download/${'x'.repeat(3000)}`, 7, null]
    for (const server of [answer(404, { detail: 'Not Found' }), answer(404, null), answer(503, null), answer(200, null), refusing, silent(),
      ...untrusted.map((url) => answer(200, { url }))]) {
      const fetcher = serve(metadata, image)
      expect((await resolveCover(RECORDING, undefined, [], { server, patienceMs: 10 }))?.ref.url).toBe(STABLE)
      expect(fetcher).toHaveBeenCalledTimes(2)
      expect(fetcher.mock.calls[0]![0]).toContain('musicbrainz.org')
    }
  })

  it('looks for the cover itself when the named address does not deliver an image', async () => {
    const broken = [() => new Response(null, { status: 404 }), () => new Response(null, { status: 503 }), () => { throw new TypeError('network') },
      () => new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } })]
    for (const first of broken) {
      const fetcher = serve(first, metadata, image)
      expect(await resolveCover(RECORDING, undefined, [], { server: answer(200) })).not.toBeNull()
      expect(fetcher).toHaveBeenCalledTimes(3)
    }
  })

  it('does not look twice while a named image is still loading', async () => {
    const fetcher = vi.fn(async (_url: string) => {
      await new Promise((resolve) => setTimeout(resolve, 40))
      return image()
    })
    serve()
    vi.stubGlobal('fetch', fetcher)
    expect(await resolveCover(RECORDING, undefined, [], { server: answer(200), patienceMs: 5 })).not.toBeNull()
    expect(fetcher).toHaveBeenCalledTimes(1)
  })

  it('still waits for a slow server when the device finds nothing', async () => {
    serve(() => new Response(null, { status: 404 }), image)
    const slow = vi.fn<ServerCovers>(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40))
      return { status: 200, body: { url: STABLE } }
    })
    expect(await resolveCover(RECORDING, undefined, [], { server: slow, patienceMs: 5 })).not.toBeNull()
  })

  it('shows the cover of a recent song at once and forgets old ones', async () => {
    serve(...Array.from({ length: 7 }, () => image))
    const kept = new Map<string, HeldCover>()
    const server = answer(200)
    const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`
    for (const n of [1, 1, 2, 3, 4, 5, 6, 7]) await resolveCover(id(n), undefined, [], { server, kept })
    expect(server).toHaveBeenCalledTimes(7)
    expect([...kept.keys()]).toEqual([2, 3, 4, 5, 6, 7].map(id))
  })

  it('keeps a downloaded cover only when its bytes hash to the sealed digest', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([1, 2, 3]), { status: 200 })))
    const cover = await fetchSealedCover({
      provider: 'coverartarchive',
      url: 'https://archive.org/download/x/y.jpg',
      sha256: new Uint8Array(32),
      mimeType: 'image/jpeg',
      width: 500,
      height: 500,
    })
    expect(cover).toBeNull()
    expect(await fetchSealedCover({
      provider: 'catalog-sample', url: 'https://archive.org/download/x/y.jpg', sha256: new Uint8Array(32), mimeType: 'image/jpeg', width: 1, height: 1,
    })).toBeNull()
  })
})
