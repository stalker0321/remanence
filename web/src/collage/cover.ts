import type { ArtworkRef } from './model'
import { arrayBuffer } from '../protocol/bytes'
import { equalBytes } from './styles'

/**
 * Song covers, the way Android handles them (`MusicBrainzCoverArtResolver`,
 * `HttpArtworkFetcher`). The server only names the address of the sender's cover;
 * the image always comes from the archive itself, straight to this device. When the
 * server is older, silent or in trouble, this device looks for the address as well.
 * Sealed are the archive's stable URL and the SHA-256 and size of the bytes; the
 * recipient's device downloads that URL and keeps it only if they match.
 */

export const COVER_PROVIDER = 'coverartarchive'
const MUSICBRAINZ = 'https://musicbrainz.org/ws/2/recording/'
const COVER_ART = 'https://coverartarchive.org/'
const COVER_THUMB = 'front-500'
const MAX_METADATA_BYTES = 1024 * 1024
/** Aligned with Android's sealing ceiling. */
export const MAX_COVER_BYTES = 10 * 1024 * 1024
const ARTWORK_DIM_MAX = 4096
const ARTWORK_URL_MAX = 2048
const UNKNOWN_DATE = '9999-99-99'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])

export interface HeldCover {
  ref: ArtworkRef
  bytes: Uint8Array
}

/** Asks the server where a cover lies; it may refuse by throwing. */
export type ServerCovers = (recording: string, release: string | null, signal: AbortSignal) => Promise<{ status: number; body: unknown }>

interface RecordingLookup {
  releases?: Array<{ date?: string | null; 'release-group'?: { id?: string } | null }>
}

/** Every release group, earliest known release first, unknown dates last, id as the tie-break. */
export function releaseGroups(lookup: RecordingLookup): string[] {
  const candidates = (lookup.releases ?? [])
    // Like Android, only a missing date sorts last; an empty one sorts first.
    .map((release) => ({ date: release.date ?? UNKNOWN_DATE, id: release['release-group']?.id ?? '' }))
    .filter((candidate) => UUID.test(candidate.id))
  candidates.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  return [...new Set(candidates.map((candidate) => candidate.id))]
}

export function pickReleaseGroup(lookup: RecordingLookup): string | null {
  return releaseGroups(lookup)[0] ?? null
}

/**
 * The URL Android seals: the `archive.org/download/…` hop of the cover's
 * redirect chain. A browser only reports the last hop
 * (`https://<node>.archive.org/<n>/items/<item>/<file>`), which maps back to
 * that hop one to one.
 */
export function canonicalCoverUrl(finalUrl: string): string | null {
  let url: URL
  try {
    url = new URL(finalUrl)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.port || url.search || url.hash || url.username || url.password) return null
  if (url.hostname === 'archive.org' && url.pathname.startsWith('/download/')) return url.href
  const node = /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.archive\.org$/.test(url.hostname)
  const match = /^\/\d+\/items\/([^/]+)\/([^/]+)$/.exec(url.pathname)
  if (!node || !match) return null
  return `https://archive.org/download/${match[1]}/${match[2]}`
}

async function boundedBytes(response: Response, max: number): Promise<Uint8Array | null> {
  const declared = Number(response.headers.get('content-length') ?? '0')
  if (declared > max) return null
  const bytes = new Uint8Array(await response.arrayBuffer())
  return bytes.length > max ? null : bytes
}

async function imageSize(bytes: Uint8Array, mimeType: string): Promise<{ width: number; height: number } | null> {
  try {
    const image = await createImageBitmap(new Blob([arrayBuffer(bytes)], { type: mimeType }))
    const size = { width: image.width, height: image.height }
    image.close()
    if (size.width < 1 || size.height < 1 || size.width > ARTWORK_DIM_MAX || size.height > ARTWORK_DIM_MAX) return null
    return size
  } catch {
    return null
  }
}

function mediaType(header: string | null): string | null {
  const type = (header ?? '').split(';')[0]!.trim().toLowerCase()
  return MIME_TYPES.has(type) ? type : null
}

async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', arrayBuffer(bytes)))
}

/** One try may take this long before it counts as lost. */
const ATTEMPT_TIMEOUT_MS = 8_000
/** How long an opening postcard waits for its song's cover. */
export const SEALED_COVER_WAIT_MS = 3_000
/** Pauses before the second and third try; MusicBrainz asks for at most one request a second. */
export const COVER_RETRY_DELAYS_MS: readonly number[] = [1_000, 2_000]
/** Albums asked for a front image; the earliest often has none. */
const MAX_RELEASE_GROUPS = 3

/** Worth another try: the network failed, or the service was busy. */
class CoverRetry extends Error {}

function refused(response: Response): boolean {
  if (response.ok) return false
  if (response.status === 404) return true
  throw new CoverRetry()
}

/** Checks fetched bytes and describes them for sealing; digest and size come from the bytes in hand. */
async function heldCover(bytes: Uint8Array | null, contentType: string | null, url: string | null): Promise<HeldCover | null> {
  const mimeType = mediaType(contentType)
  if (url === null || url.length > ARTWORK_URL_MAX || mimeType === null || bytes === null) return null
  const size = await imageSize(bytes, mimeType)
  if (size === null) return null
  return { ref: { provider: COVER_PROVIDER, url, sha256: await sha256(bytes), mimeType, width: size.width, height: size.height }, bytes }
}

async function get(url: string, signal: AbortSignal): Promise<Response> {
  try {
    return await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal })
  } catch {
    throw new CoverRetry()
  }
}

async function read(response: Response, max: number): Promise<Uint8Array | null> {
  try {
    return await boundedBytes(response, max)
  } catch {
    throw new CoverRetry()
  }
}

/** Downloads a cover from the archive. `sealed` is its stable address when that is already known. */
async function image(url: string, signal: AbortSignal, sealed?: string): Promise<HeldCover | 'missing' | null> {
  const cover = await get(url, signal)
  if (refused(cover)) return 'missing'
  return heldCover(await read(cover, MAX_COVER_BYTES), cover.headers.get('content-type'), sealed ?? canonicalCoverUrl(cover.url))
}

/** The address the server names, checked like any other; null is its "no cover". */
async function serverAddress(server: ServerCovers, recording: string, release: string | null, signal: AbortSignal): Promise<string | null> {
  let answer: Awaited<ReturnType<ServerCovers>>
  try {
    answer = await server(recording, release, signal)
  } catch {
    throw new CoverRetry()
  }
  const url = (answer.body as { url?: unknown } | null | undefined)?.url
  // A server without this route says 404 as well, but names no `url`: that tells nothing about the cover.
  if (answer.status === 404 && url === null) return null
  if (answer.status !== 200 || typeof url !== 'string' || url.length > ARTWORK_URL_MAX || canonicalCoverUrl(url) !== url) throw new CoverRetry()
  return url
}

async function serverCover(server: ServerCovers, recording: string, release: string | null, signal: AbortSignal, answered: () => void): Promise<HeldCover | null> {
  const url = await serverAddress(server, recording, release, signal)
  if (url === null) return null
  answered()
  const cover = await image(url, signal, url)
  if (cover === null || cover === 'missing') throw new CoverRetry()
  return cover
}

/** How long the server's answer is waited for before this device asks as well. */
const SERVER_PATIENCE_MS = 2_000

/**
 * The server first; when it fails or stays silent this device asks as well, and the
 * cover that comes sooner wins. Once the server has named an address (`answered`),
 * looking for it again would only load the same image twice, so the wait is over.
 * The server's "no cover" is believed: it has looked in more places.
 */
async function hedged(first: ((answered: () => void) => Promise<HeldCover | null>) | null, second: () => Promise<HeldCover | null>, patienceMs: number): Promise<HeldCover | null> {
  if (first === null) return second()
  return new Promise((resolve, reject) => {
    let failed = 0
    let absent = false
    let asked = false
    const lost = (): void => {
      failed++
      if (failed === 2) { if (absent) resolve(null); else reject(new CoverRetry()) }
    }
    const askSecond = (): void => {
      if (asked) return
      asked = true
      clearTimeout(timer)
      second().then((cover) => {
        if (cover !== null) { resolve(cover); return }
        absent = true
        lost()
      }, lost)
    }
    const timer = setTimeout(askSecond, patienceMs)
    first(() => clearTimeout(timer)).then((cover) => { clearTimeout(timer); resolve(cover) }, () => { askSecond(); lost() })
  })
}

async function attemptCover(recordingMbid: string, releaseMbid: string | null, known: { groups: string[] | null }, signal: AbortSignal): Promise<HeldCover | null> {
  // A known release needs no lookup: MusicBrainz is the slow, often busy step.
  let trouble = false
  if (releaseMbid !== null) {
    try {
      const cover = await image(`${COVER_ART}release/${releaseMbid}/${COVER_THUMB}`, signal)
      if (cover !== 'missing' && cover !== null) return cover
    } catch {
      trouble = true
    }
  }
  const none = (): null => {
    if (trouble) throw new CoverRetry()
    return null
  }
  if (known.groups === null) {
    const metadata = await get(`${MUSICBRAINZ}${recordingMbid}?inc=releases+release-groups&fmt=json`, signal)
    if (refused(metadata)) return none()
    const body = await read(metadata, MAX_METADATA_BYTES)
    if (body === null) return none()
    known.groups = releaseGroups(JSON.parse(new TextDecoder().decode(body)) as RecordingLookup).slice(0, MAX_RELEASE_GROUPS)
  }
  for (const releaseGroup of known.groups) {
    const cover = await image(`${COVER_ART}release-group/${releaseGroup}/${COVER_THUMB}`, signal)
    if (cover === 'missing') continue
    return cover ?? none()
  }
  return none()
}

function pause(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.resolve()
  return new Promise((resolve) => {
    const done = (): void => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', done)
      resolve()
    }
    const timer = setTimeout(done, ms)
    signal?.addEventListener('abort', done)
  })
}

const KEPT_COVERS = 6

export interface CoverSources {
  release?: string | null
  server?: ServerCovers | null
  /** Covers of the last few songs, so that returning to one shows it at once. */
  kept?: Map<string, HeldCover>
  patienceMs?: number
}

/**
 * The sender's cover for a recording, or null: the song then stays a text
 * band, exactly like Android. A lost connection or a busy service is tried
 * again after a pause; a definite "no cover" is not.
 */
export async function resolveCover(
  recordingMbid: string | null,
  signal?: AbortSignal,
  delays: readonly number[] = COVER_RETRY_DELAYS_MS,
  sources: CoverSources = {},
): Promise<HeldCover | null> {
  if (recordingMbid === null || !UUID.test(recordingMbid)) return null
  const release = sources.release && UUID.test(sources.release) ? sources.release : null
  const server = sources.server ?? null
  const kept = sources.kept
  const before = kept?.get(recordingMbid)
  if (before !== undefined) return before
  const known: { groups: string[] | null } = { groups: null }
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    if (attempt > 0) await pause(delays[attempt - 1]!, signal)
    if (signal?.aborted) return null
    const limit = new AbortController()
    const stop = (): void => limit.abort()
    const timer = setTimeout(stop, ATTEMPT_TIMEOUT_MS)
    signal?.addEventListener('abort', stop)
    try {
      const cover = await hedged(
        server === null ? null : (answered) => serverCover(server, recordingMbid, release, limit.signal, answered),
        () => attemptCover(recordingMbid, release, known, limit.signal),
        sources.patienceMs ?? SERVER_PATIENCE_MS,
      )
      if (cover !== null && kept !== undefined) {
        kept.set(recordingMbid, cover)
        if (kept.size > KEPT_COVERS) kept.delete(kept.keys().next().value as string)
      }
      return cover
    } catch (error) {
      if (!(error instanceof CoverRetry)) return null
    } finally {
      clearTimeout(timer)
      limit.abort() // whoever lost the race stops here
      signal?.removeEventListener('abort', stop)
    }
  }
  return null
}

/**
 * The recipient's side: download a sealed cover and keep it only when the
 * bytes hash to the sealed SHA-256 and decode to the sealed size.
 */
export async function fetchSealedCover(ref: ArtworkRef, caller?: AbortSignal): Promise<{ bytes: Uint8Array; width: number; height: number } | null> {
  if (ref.provider !== COVER_PROVIDER || canonicalCoverUrl(ref.url) !== ref.url) return null
  // The card waits for this: a slow archive must not hold it, the song is then named in text.
  const limit = new AbortController()
  const stop = () => limit.abort()
  const timer = setTimeout(stop, SEALED_COVER_WAIT_MS)
  if (caller?.aborted) stop()
  caller?.addEventListener('abort', stop, { once: true })
  const signal = limit.signal
  try {
    const response = await fetch(ref.url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal })
    if (!response.ok) return null
    const bytes = await boundedBytes(response, MAX_COVER_BYTES)
    if (bytes === null || !equalBytes(await sha256(bytes), ref.sha256)) return null
    const size = await imageSize(bytes, ref.mimeType)
    if (size === null || size.width !== ref.width || size.height !== ref.height) return null
    return { bytes, width: size.width, height: size.height }
  } catch {
    return null
  } finally {
    clearTimeout(timer)
    caller?.removeEventListener('abort', stop)
  }
}
