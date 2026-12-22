import { afterEach, describe, expect, it, vi } from 'vitest'
import { canonicalCoverUrl, fetchSealedCover, pickReleaseGroup, resolveCover } from '../src/collage/cover'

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
