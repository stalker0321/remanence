/**
 * "Listen in": the bundled streaming services for a card's song (Android
 * `StreamingService`). Generic web search URLs only, no vendor API and no
 * promise of an exact link. The query is `title artist`. User text is
 * percent-encoded and can only land in the path or query of a fixed HTTPS
 * origin; `isAllowedListenUrl` checks again before anything opens.
 *
 * Names only, never the services' marks: their logos come with rules (their
 * own artwork, fixed colours, set link wording) the sheet does not meet.
 */
export type ListenService = 'spotify' | 'apple' | 'youtube'

export const LISTEN_SERVICES: readonly { id: ListenService; host: string; name: string }[] = [
  { id: 'spotify', host: 'open.spotify.com', name: 'Spotify' },
  { id: 'apple', host: 'music.apple.com', name: 'Apple Music' },
  { id: 'youtube', host: 'music.youtube.com', name: 'YouTube Music' },
]

/** 100-char title + one space + 200-char artist, the sealed snapshot's bounds. */
export const LISTEN_MAX_QUERY_CHARS = 301

export function listenUrl(service: ListenService, title: string, artist: string): string | null {
  if (title.trim() === '' || artist.trim() === '') return null
  const query = `${title} ${artist}`
  if ([...query].length > LISTEN_MAX_QUERY_CHARS) return null
  const encoded = encodeURIComponent(query)
  const host = LISTEN_SERVICES.find((item) => item.id === service)?.host
  if (host === undefined) return null
  const url = service === 'spotify' ? `https://${host}/search/${encoded}`
    : service === 'apple' ? `https://${host}/us/search?term=${encoded}`
      : `https://${host}/search?q=${encoded}`
  return isAllowedListenUrl(url) ? url : null
}

/** Strict allowlist: https, an exact service host, no userinfo, port or fragment. */
export function isAllowedListenUrl(url: string): boolean {
  let parsed: URL
  try { parsed = new URL(url) } catch { return false }
  if (parsed.protocol !== 'https:' || parsed.username !== '' || parsed.password !== '' || parsed.port !== '' || parsed.hash !== '') return false
  return LISTEN_SERVICES.some((item) => item.host === parsed.hostname)
}
