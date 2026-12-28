import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { fetchTransport, type ApiRequest } from '../src/auth/http'
import { openedEvents, readOpened, type OpenedEvent } from '../src/history/api'
import { takeNewlyOpened } from '../src/history/openedSeen'
import { catalog, loadLanguage, type Language, type MessageKey } from '../src/i18n/catalog'
import { safePreferences } from '../src/preferences/safeStorage'
import type { PreferencePort } from '../src/preferences/language'
import { noteGiftOpened } from '../src/scan/admission'
import { SessionStore } from '../src/session/session'
import { OpenedCard, openedText } from '../src/ui/OpenedToast'

const id = (n: number) => `aaaaaaaa-bbbb-4ccc-8ddd-${String(n).padStart(12, '0')}`
const anna = id(900), boris = id(901)
const time = '2026-12-28T10:00:00.123456+00:00'
const event = (n: number, recipientHandle: string | null = 'anna'): OpenedEvent => ({ capsuleId: id(n), recipientHandle, openedAt: time })
const wire = (n: number, patch = {}) => ({ ...event(n), kind: 'direct', ...patch })
function port() {
  const held = new Map<string, string>()
  const preferences: PreferencePort = { get: (key) => held.get(key) ?? null, set: (key, value) => { held.set(key, value) }, remove: (key) => { held.delete(key) } }
  return { held, preferences }
}
function signedIn() {
  const store = new SessionStore()
  store.signIn({ accountId: anna, bundleId: boris, handle: 'sender_qa', accessToken: 'synthetic-token', refreshToken: 'r', accessExpiresAt: time, refreshExpiresAt: time })
  return store
}
afterEach(() => vi.unstubAllGlobals())

it('stays quiet about openings older than the first look, then tells each one once', () => {
  const { preferences } = port()
  expect(takeNewlyOpened(preferences, anna, [event(2), event(1)])).toEqual([])
  expect(takeNewlyOpened(preferences, anna, [event(2), event(1)])).toEqual([])
  expect(takeNewlyOpened(preferences, anna, [event(4), event(3), event(2)])).toEqual([event(4), event(3)])
  expect(takeNewlyOpened(preferences, anna, [event(4), event(3), event(2)])).toEqual([])
})
it('tells about the very first opening after an empty look', () => {
  const { preferences } = port()
  expect(takeNewlyOpened(preferences, anna, [])).toEqual([])
  expect(takeNewlyOpened(preferences, anna, [event(1)])).toEqual([event(1)])
})
it('keeps accounts apart, and stores nothing but postcard ids', () => {
  const { preferences, held } = port()
  takeNewlyOpened(preferences, anna, [])
  takeNewlyOpened(preferences, anna, [event(1)])
  expect(takeNewlyOpened(preferences, boris, [event(1)])).toEqual([])
  expect([...held]).toEqual([[`remanence.opened-seen.${anna}`, JSON.stringify([id(1)])], [`remanence.opened-seen.${boris}`, JSON.stringify([id(1)])]])
})
it('is silent, not repetitive, with damaged or refused storage', () => {
  const { preferences, held } = port()
  held.set(`remanence.opened-seen.${anna}`, '{broken')
  expect(takeNewlyOpened(preferences, anna, [event(1)])).toEqual([])
  expect(takeNewlyOpened(preferences, anna, [event(2), event(1)])).toEqual([event(2)])
  const refused = safePreferences(() => { throw new Error('denied') })
  expect(takeNewlyOpened(refused, anna, [event(1)])).toEqual([])
  expect(takeNewlyOpened(refused, anna, [event(1)])).toEqual([])
})

it('asks the exact endpoint with the bearer and reads only the agreed fields', async () => {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response(JSON.stringify({ events: [wire(2, { kind: 'pending', recipientHandle: null }), wire(1)] })))
  vi.stubGlobal('fetch', fetch)
  expect(await openedEvents(signedIn(), fetchTransport(''), new AbortController().signal)).toEqual([event(2, null), event(1)])
  expect(fetch.mock.calls[0]![0]).toBe('/capsules/v1/opened-events')
  expect((fetch.mock.calls[0]![1].headers as Record<string, string>).authorization).toBe('Bearer synthetic-token')
})
it('refuses a malformed feed', () => {
  for (const body of [null, {}, { events: {} }, { events: [wire(1, { openedAt: null })] }, { events: [wire(1, { capsuleId: 'x' })] },
    { events: [wire(1, { recipientHandle: '<b>' })] }, { events: [wire(1, { kind: 'self' })] }, { events: Array.from({ length: 51 }, (_, n) => wire(n)) }]) {
    expect(() => readOpened(body)).toThrow()
  }
})

it('notes a claimed gift as opened, and a failure goes nowhere', async () => {
  const request = vi.fn(async (_input: ApiRequest) => { throw new Error('offline') })
  noteGiftOpened({ request } as never, id(1), new Uint8Array(32).fill(0xab), 'synthetic-token')
  noteGiftOpened(undefined, id(1), new Uint8Array(32), 'synthetic-token')
  await Promise.resolve()
  expect(request).toHaveBeenCalledTimes(1)
  expect(request.mock.calls[0]![0]).toMatchObject({ method: 'POST', path: `/v2/capsules/${id(1)}/locator-open-completion`, token: 'synthetic-token', body: { publication_sha256_hex: 'ab'.repeat(32) } })
  const fetch = vi.fn(async () => new Response('{}'))
  vi.stubGlobal('fetch', fetch)
  await fetchTransport('').request(request.mock.calls[0]![0])
  expect(fetch).toHaveBeenCalledTimes(1)
})

it('names one reader, counts several, and has copy for an unknown one', async () => {
  await loadLanguage('ru')
  const t = (language: Language) => (key: MessageKey) => catalog[language][key]
  expect(openedText([event(1)], t('en'))).toBe('@anna opened your postcard')
  expect(openedText([event(1, null)], t('ru'))).toBe('вашу открытку открыли')
  expect(openedText([event(1), event(2)], t('ru'))).toBe('ваши открытки открыли: 2')
})
it('draws a link to history and a close button, nothing to reply with', () => {
  const html = renderToStaticMarkup(createElement(OpenedCard, { text: '@anna opened your postcard', close: 'close', leaving: false, onHold: () => {}, onClose: () => {} }))
  expect(html).toMatch(/<a href="\/history">.*@anna opened your postcard/)
  expect(html.match(/<button/g)).toHaveLength(1)
  expect(html).toContain('aria-label="close"')
  expect(readFileSync('src/design/tokens.css', 'utf8')).toMatch(/prefers-reduced-motion:reduce\) \{ \.opened-toast,/)
})
