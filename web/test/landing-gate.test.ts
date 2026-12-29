import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  LANDING_ENTRIES, LANDING_STATE_KEY, enterApp, hasLandingMarker, initialSurface, isCleanRoot, isInstalledApp,
  landingCandidate, surfaceAfterPop, withLandingMarker, type DisplayProbe, type EntryUrl,
} from '../src/router/landingGate'
import { isAppPath, parseRoute } from '../src/router/route'
import { hasSavedDeviceSession, type DeviceSessionPort } from '../src/session/device'
import { isLandingOutput, shellBundleFiles } from '../tools/static-shell.mjs'
import { landingLanguages, loadLandingCopy, type LandingCopy } from '../src/landing/copy'
import { fill } from '../src/i18n/plural'
import { LANDING_SPRITE } from '../src/landing/sprite'
import { BACK_LINES } from '../src/collage/CardBack'
import { CONTACT_MAIL, PLAY_LISTED, PRIVACY_PATH } from '../src/landing/links'
import { languages, type Language } from '../src/i18n/catalog'

const LANDING_COPY = Object.fromEntries(await Promise.all(landingLanguages.map(async (code) => [code, await loadLandingCopy(code)]))) as Record<Language, LandingCopy>

const url = (pathname: string, search = '', hash = ''): EntryUrl => ({ pathname, search, hash })
/** A probe shaped like `window`; matchMedia must work when called as a method only. */
function browser({ modes = [] as string[], standalone, referrer = '' }: { modes?: string[]; standalone?: boolean; referrer?: string } = {}): DisplayProbe {
  return {
    matchMedia(this: unknown, query: string) {
      if (this === undefined) throw new TypeError('Illegal invocation')
      return { matches: modes.some((mode) => query === `(display-mode: ${mode})`) }
    },
    navigator: standalone === undefined ? {} : { standalone },
    document: { referrer },
  }
}

describe('landing gate', () => {
  it('shows the landing to a cold, signed-out visitor on the bare root in a browser tab', () => {
    expect(initialSurface(url('/'), browser(), false)).toBe('landing')
    expect(initialSurface(url('/index.html'), browser(), false)).toBe('landing')
    expect(landingCandidate(url('/'), browser())).toBe(true)
  })

  it('opens the app straight away inside an installed PWA or TWA', () => {
    for (const mode of ['standalone', 'fullscreen', 'minimal-ui', 'window-controls-overlay']) {
      expect(isInstalledApp(browser({ modes: [mode] }))).toBe(true)
      expect(initialSurface(url('/'), browser({ modes: [mode] }), false)).toBe('app')
    }
    expect(initialSurface(url('/'), browser({ standalone: true }), false)).toBe('app') // iOS home screen
    expect(initialSurface(url('/'), browser({ referrer: 'android-app://dev.hryshyn.remanence/' }), false)).toBe('app')
    expect(isInstalledApp(browser({ modes: ['browser'], standalone: false }))).toBe(false)
    expect(isInstalledApp({})).toBe(false)
  })

  it('opens the app for a signed-in device', () => {
    expect(initialSurface(url('/'), browser(), true)).toBe('app')
  })

  it('never intercepts a deep link, query or fragment', () => {
    for (const path of ['/c', '/claim', '/g/X4T-P9R-K12', '/@luca', '/luca', '/me', '/receive', '/create', '/scan',
      '/account', '/settings', '/history', '/gift', '/legal/privacy']) {
      expect(initialSurface(url(path), browser(), false), path).toBe('app')
    }
    expect(initialSurface(url('/', '?code=X4T'), browser(), false)).toBe('app')
    expect(initialSurface(url('/', '', '#/scan'), browser(), false)).toBe('app')
    expect(initialSurface(url('/', '', '#top'), browser(), false)).toBe('app')
  })

  it('follows a non-root static base', () => {
    expect(isCleanRoot(url('/web/'), '/web/')).toBe(true)
    expect(isCleanRoot(url('/'), '/web/')).toBe(false)
    expect(initialSurface(url('/web/'), browser(), false, '/web/')).toBe('landing')
  })

  it('enters the real app route from every landing CTA, on top of the landing entry', () => {
    const pushed: [unknown, string][] = []
    const history = { pushState: (state: unknown, _: string, path: string) => { pushed.push([state, path]) } }
    for (const entry of Object.keys(LANDING_ENTRIES) as (keyof typeof LANDING_ENTRIES)[]) {
      expect(enterApp(entry, history)).toBe('app')
      expect(isAppPath(LANDING_ENTRIES[entry])).toBe(true)
    }
    expect(pushed).toEqual([[null, '/account'], [null, '/scan'], [null, '/create'], [null, '/c']])
    expect(['/account', '/scan', '/create', '/c'].map((path) => parseRoute(path))).toEqual(['account', 'scan', 'create', 'gift'])
  })

  it('returns to the landing on Back only to its own marked root entry while signed out', () => {
    const marked = withLandingMarker({ other: 1 })
    expect(marked).toEqual({ other: 1, [LANDING_STATE_KEY]: true })
    expect(hasLandingMarker(withLandingMarker(null))).toBe(true)
    expect(surfaceAfterPop(url('/'), marked, false)).toBe('landing')
    // The app's own links to "/" push a null state: stay in the app.
    expect(surfaceAfterPop(url('/'), null, false)).toBe('app')
    expect(surfaceAfterPop(url('/'), marked, true)).toBe('app')
    expect(surfaceAfterPop(url('/scan'), marked, false)).toBe('app')
  })
})

describe('saved device session probe', () => {
  const port = (load: DeviceSessionPort['load']): DeviceSessionPort => ({ load, save: async () => {}, clear: async () => {} })
  const saved = (refreshExpiresAt: string) => ({
    accountId: 'a', bundleId: 'b', handle: null, keys: {} as never,
    secrets: { accessToken: 'x', refreshToken: 'y', accessExpiresAt: refreshExpiresAt, refreshExpiresAt },
  })
  const now = () => Date.parse('2026-12-21T00:00:00Z')
  it('counts only an unexpired saved sign-in, and never throws', async () => {
    expect(await hasSavedDeviceSession(port(async () => null), now)).toBe(false)
    expect(await hasSavedDeviceSession(port(async () => saved('2026-12-20T00:00:00Z')), now)).toBe(false)
    expect(await hasSavedDeviceSession(port(async () => saved('2027-01-20T00:00:00Z')), now)).toBe(true)
    expect(await hasSavedDeviceSession(port(async () => { throw new Error('blocked') }), now)).toBe(false)
  })
})

describe('landing stays out of the app bundle and the service worker', () => {
  it('leaves landing chunks, CSS and media out of the precache', () => {
    const files = shellBundleFiles({
      'assets/index-a.js': { type: 'chunk', fileName: 'assets/index-a.js', code: 'x' },
      'assets/index-a.css': { type: 'asset', fileName: 'assets/index-a.css', source: 'x' },
      'assets/landing-b.js': { type: 'chunk', fileName: 'assets/landing-b.js', code: 'x' },
      'assets/landing-b.css': { type: 'asset', fileName: 'assets/landing-b.css', source: 'x' },
      'assets/landing-grain-c.svg': { type: 'asset', fileName: 'assets/landing-grain-c.svg', source: '<svg/>' },
      'assets/landing-hero-d.webp': { type: 'asset', fileName: 'assets/landing-hero-d.webp', source: new Uint8Array(1) },
      'assets/landing-river-e.mp4': { type: 'asset', fileName: 'assets/landing-river-e.mp4', source: new Uint8Array(1) },
    })
    expect([...files.keys()].sort()).toEqual(['assets/index-a.css', 'assets/index-a.js'])
    expect(isLandingOutput('assets/landing-x.js')).toBe(true)
    expect(isLandingOutput('assets/index-x.js')).toBe(false)
  })

  it('imports the landing module only lazily from the entry and never from the app', () => {
    const main = readFileSync(new URL('../src/main.tsx', import.meta.url), 'utf8')
    const staticImports = [...main.matchAll(/^import\s+(?!type\b)[^\n]*from\s+'(\.\/landing\/[^']*)'/gm)]
    expect(staticImports).toEqual([])
    expect(main).toMatch(/import\('\.\/landing\/landing'\)/)
    const app = readFileSync(new URL('../src/ui/App.tsx', import.meta.url), 'utf8')
    expect(app).not.toMatch(/landing\//)
  })
})

describe('landing copy and links', () => {
  it('speaks every app language with every line filled', () => {
    expect([...landingLanguages].sort()).toEqual([...languages].sort())
    const keys = Object.keys(LANDING_COPY.en)
    for (const language of languages) {
      const copy = LANDING_COPY[language] as unknown as Record<string, unknown>
      expect(Object.keys(copy).sort()).toEqual([...keys].sort())
      for (const [key, value] of Object.entries(copy)) {
        if (typeof value === 'string') expect(value.trim(), `${language}.${key}`).not.toBe('')
        if (Array.isArray(value)) for (const line of value.flatMap((item: string | object) => typeof item === 'string' ? item : Object.values(item))) expect(String(line).trim()).not.toBe('')
      }
    }
    expect(LANDING_COPY.uk.headlineA).not.toBe(LANDING_COPY.ru.headlineA)
    expect(fill(LANDING_COPY.uk.position, { index: 2, total: 5 })).toBe('Позиція 2 з 5')
  })

  it('keeps to the current product terms and numbers', () => {
    const all = JSON.stringify(LANDING_COPY)
    expect(all).not.toMatch(/3[–-]5|3 (?:to|до) 5|\b130\b|подписк|підписк|subscription/i)
    expect(LANDING_COPY.en.steps[2].text).toContain('picture side')
    expect(LANDING_COPY.ru.steps[2].text).toMatch(/сторону с\u00a0картинкой/)
    expect(LANDING_COPY.uk.steps[2].text).toMatch(/бік із\u00a0картинкою/)
  })

  it('hints on the first screen, speaks to the recipient, and says send rather than give', () => {
    const contents = /фото|видео|відео|голос|письм|лист(?!івк)|записк|photo|video|voice|letter|note/i
    for (const language of languages) expect(LANDING_COPY[language].description, language).not.toMatch(contents)
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
    expect(html.split(`content="${LANDING_COPY.en.description.replaceAll('\u00a0', ' ')}"`)).toHaveLength(3)
    expect((['en', 'uk', 'ru'] as const).map((language) => LANDING_COPY[language].gotPostcard))
      .toEqual(['I got a postcard', 'Мені прийшла листівка', 'Мне пришла открытка'])
    // Two buttons share one row on a 360px phone.
    for (const language of languages) expect(LANDING_COPY[language].gotPostcard.length).toBeLessThanOrEqual(21)
    expect(LANDING_COPY.ru.steps[2].title).toBe('Отправьте её')
    expect(JSON.stringify(languages.map((language) => LANDING_COPY[language].steps))).not.toMatch(/подар|give it|заменить|замінити|replace|\d/i)
  })

  // The drawings are in tools/, which the web deploy's archive leaves out; the check runs wherever they are.
  const drawings = new URL('../../tools/postcard-stamps/generate.mjs', import.meta.url)
  it.skipIf(!existsSync(drawings))('draws its engravings as the postage registry does', async () => {
    const { registry } = await import(/* @vite-ignore */ drawings.href) as { registry: { cities: { id: string; engraving: { layers: { d: string }[] } }[] } }
    for (const id of ['rome', 'paris', 'kyoto', 'venice']) {
      expect(LANDING_SPRITE).toContain(`id="lp-etch-${id}"`)
      for (const layer of registry.cities.find((city) => city.id === id)!.engraving.layers) expect(LANDING_SPRITE).toContain(layer.d)
    }
  })

  it('draws the app\'s card back: four ruled lines, the postmark under the stamp', () => {
    const source = readFileSync(new URL('../src/landing/landing.tsx', import.meta.url), 'utf8')
    const form = source.slice(source.indexOf('function BackForm'), source.indexOf('function Hero'))
    expect(form.match(/className="lp-field"/g)).toHaveLength(BACK_LINES)
    const css = readFileSync(new URL('../src/landing/landing.css', import.meta.url), 'utf8')
    const layer = (name: string) => Number(new RegExp(`\\.lp \\.${name} \\{[^}]*z-index:(\\d)`).exec(css)?.[1])
    expect(layer('lp-cancel')).toBeLessThan(layer('lp-stamp'))
  })

  it('links only to real places', () => {
    // The privacy page is a server page: a full load, not an app route.
    expect(isAppPath(PRIVACY_PATH)).toBe(false)
    expect(PRIVACY_PATH).toBe('/legal/privacy')
    expect(CONTACT_MAIL).toBe('mailto:hello@remanence.to')
    // The Play listing is not public yet; the button must stay hidden until it is.
    expect(PLAY_LISTED).toBe(false)
  })
})
