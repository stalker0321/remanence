import { isAppPath } from './route'

/**
 * Who sees the public landing page. Only a cold visitor in a normal browser
 * tab, on the bare root URL, who is not signed in on this device. Everything
 * else opens the app directly: an installed PWA or TWA, a signed-in device,
 * and any deep link (/c, /claim, /gift, /scan, /create, /@nick, ?query, #fragment).
 *
 * This module is part of the main bundle; the landing UI itself is a lazy
 * chunk that is imported only once `landingCandidate` and the saved-session
 * check both say yes.
 */

export interface EntryUrl {
  pathname: string
  search: string
  hash: string
}

export interface DisplayProbe {
  matchMedia?: (query: string) => { matches: boolean }
  /** iOS Safari sets navigator.standalone for home-screen apps. */
  navigator?: object
  document?: { referrer?: string }
}

/** Display modes a browser only reports for an installed web app. */
const INSTALLED_MODES = ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay'] as const

/** True inside an installed PWA (any platform) or the Android trusted web activity. */
export function isInstalledApp(probe: DisplayProbe): boolean {
  if ((probe.navigator as { standalone?: unknown } | undefined)?.standalone === true) return true
  if ((probe.document?.referrer ?? '').startsWith('android-app://')) return true
  if (typeof probe.matchMedia !== 'function') return false
  // Called as a method: window.matchMedia throws when detached from window.
  return INSTALLED_MODES.some((mode) => {
    try { return probe.matchMedia!(`(display-mode: ${mode})`).matches } catch { return false }
  })
}

/** The clean root: the base path (or its index.html) with no query and no fragment. */
export function isCleanRoot(url: EntryUrl, base = '/'): boolean {
  if (url.search !== '' || url.hash !== '') return false
  return url.pathname === base || url.pathname === `${base}index.html`
}

/** May this page load show the landing, before we know about a saved session? */
export function landingCandidate(url: EntryUrl, probe: DisplayProbe, base = '/'): boolean {
  return isCleanRoot(url, base) && !isInstalledApp(probe)
}

export type Surface = 'landing' | 'app'

/** The first surface of this document. `signedIn` covers the live session and a saved one. */
export function initialSurface(url: EntryUrl, probe: DisplayProbe, signedIn: boolean, base = '/'): Surface {
  return landingCandidate(url, probe, base) && !signedIn ? 'landing' : 'app'
}

/**
 * History marker on the root entry the landing was shown on. Back from the app
 * to that entry shows the landing again; the app's own links to "/" (pushed
 * with a null state) stay in the app.
 */
export const LANDING_STATE_KEY = '__remanenceLandingV1'

export function withLandingMarker(state: unknown): Record<string, unknown> {
  const base = typeof state === 'object' && state !== null ? state as Record<string, unknown> : {}
  return { ...base, [LANDING_STATE_KEY]: true }
}

export function hasLandingMarker(state: unknown): boolean {
  return typeof state === 'object' && state !== null && (state as Record<string, unknown>)[LANDING_STATE_KEY] === true
}

/** After back/forward: the landing again only on its own marked root entry, and only while signed out. */
export function surfaceAfterPop(url: EntryUrl, state: unknown, signedIn: boolean, base = '/'): Surface {
  return !signedIn && isCleanRoot(url, base) && hasLandingMarker(state) ? 'landing' : 'app'
}

/** In-app destinations a landing CTA may open. Each is a real route of this document. */
export const LANDING_ENTRIES = {
  signIn: '/account',
  scan: '/scan',
  create: '/create',
  code: '/c',
} as const

export type LandingEntry = keyof typeof LANDING_ENTRIES

export interface HistoryWriter {
  pushState(state: unknown, unused: string, url: string): void
}

/**
 * A landing CTA: push the app route on top of the (marked) root entry, so Back
 * returns to the landing. The caller then swaps the surface to the app, which
 * reads its route from the URL.
 */
export function enterApp(entry: LandingEntry, history: HistoryWriter): Surface {
  const path = LANDING_ENTRIES[entry]
  if (!isAppPath(path)) throw new Error('LANDING_ENTRY_NOT_APP_ROUTE')
  history.pushState(null, '', path)
  return 'app'
}
