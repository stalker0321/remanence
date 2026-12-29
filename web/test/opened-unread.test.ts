import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { afterEach, expect, it, vi } from 'vitest'
import { fetchTransport, type ApiRequest } from '../src/auth/http'
import { openedEvents, readOpened, type OpenedEvent } from '../src/history/api'
import { markOpenedSeen, newlyOpened } from '../src/history/openedSeen'
import { openedText } from '../src/history/openedUnread'
import { catalog, loadLanguage, type Language, type MessageKey } from '../src/i18n/catalog'
import { safePreferences } from '../src/preferences/safeStorage'
import type { PreferencePort } from '../src/preferences/language'
import { noteGiftOpened } from '../src/scan/admission'
import { SessionStore } from '../src/session/session'
import { HistoryRow } from '../src/history/HistoryPage'
import { HomeBar } from '../src/ui/FlowBar'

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

it('stays quiet about openings older than the first look, then keeps each new one until History is opened', () => {
  const { preferences } = port()
  expect(newlyOpened(preferences, anna, [event(2), event(1)])).toEqual([])
  const feed = [event(4), event(3), event(2)]
  expect(newlyOpened(preferences, anna, feed)).toEqual([event(4), event(3)])
  expect(newlyOpened(preferences, anna, feed)).toEqual([event(4), event(3)])
  markOpenedSeen(preferences, anna, feed)
  expect(newlyOpened(preferences, anna, feed)).toEqual([])
})
it('tells about the very first opening after an empty look', () => {
  const { preferences } = port()
  expect(newlyOpened(preferences, anna, [])).toEqual([])
  expect(newlyOpened(preferences, anna, [event(1)])).toEqual([event(1)])
})
it('keeps accounts apart, and stores nothing but postcard ids', () => {
  const { preferences, held } = port()
  newlyOpened(preferences, anna, [])
  markOpenedSeen(preferences, anna, [event(1)])
  expect(newlyOpened(preferences, boris, [event(1)])).toEqual([])
  expect([...held]).toEqual([[`remanence.opened-seen.${anna}`, JSON.stringify([id(1)])], [`remanence.opened-seen.${boris}`, JSON.stringify([id(1)])]])
})
it('is silent, not repetitive, with damaged or refused storage', () => {
  const { preferences, held } = port()
  held.set(`remanence.opened-seen.${anna}`, '{broken')
  expect(newlyOpened(preferences, anna, [event(1)])).toEqual([])
  expect(newlyOpened(preferences, anna, [event(2), event(1)])).toEqual([event(2)])
  const refused = safePreferences(() => { throw new Error('denied') })
  expect(newlyOpened(refused, anna, [event(1)])).toEqual([])
  expect(newlyOpened(refused, anna, [event(1)])).toEqual([])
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
it('is a dot on the History icon of Home and nothing over the page', () => {
  const t = (key: MessageKey) => catalog.en[key]
  const bar = (unread: OpenedEvent[]) => renderToStaticMarkup(createElement(HomeBar, { t, signedIn: true, unread }))
  expect(bar([event(1)])).toMatch(/<a [^>]*data-testid="home-history"[^>]*href="\/history" aria-label="[^"]*@anna opened your postcard"/)
  expect(bar([event(1)]).match(/unread-dot/g)).toHaveLength(1)
  expect(bar([])).not.toContain('unread-dot')
  expect(readFileSync('src/design/tokens.css', 'utf8')).not.toContain('toast')
})
it('highlights the newly opened row in History', () => {
  const row = { capsule_id: id(1), protocol_version: 1, delivery_id: null, status: 'OPENED', created_at: time, published_at: time, expires_at: null, first_opened_at: time, revoked_at: null,
    recipient: { user_id: boris, handle: 'anna', hint: null, is_self: false }, locator: { status: 'ACTIVE', code: null }, cancel_action: null, cancel_deadline: null }
  const html = (fresh: boolean) => renderToStaticMarkup(createElement(HistoryRow, { row: row as never, t: (key: MessageKey) => catalog.en[key], language: 'en', disabled: false, alive: () => true, returnsStamp: false, onCancel: () => {}, fresh }))
  expect(html(true)).toContain('data-fresh="true"')
  expect(html(true)).toContain('unread-dot')
  expect(html(false)).not.toMatch(/data-fresh|unread-dot/)
})
it('keeps the day it was sent and tells the opening beside it', () => {
  const sent = '2026-12-20T10:00:00.000000+00:00'
  const base = { capsule_id: id(1), protocol_version: 1, delivery_id: null, created_at: '2026-12-19T10:00:00.000000+00:00', published_at: sent, expires_at: null, revoked_at: null,
    recipient: { user_id: boris, handle: 'anna', hint: null, is_self: false }, locator: { status: 'ACTIVE', code: null }, cancel_action: null, cancel_deadline: null }
  const summary = (patch: object) => renderToStaticMarkup(createElement(HistoryRow, { row: { ...base, ...patch } as never, t: (key: MessageKey) => catalog.en[key], language: 'en', disabled: false, alive: () => true, returnsStamp: false, onCancel: () => {} })).split('</summary>')[0]!
  const waiting = summary({ status: 'READY', first_opened_at: null }), opened = summary({ status: 'OPENED', first_opened_at: time })
  const line = /data-testid="history-sent">.*?<\/span>/
  expect(waiting).toContain(`sent · <time dateTime="${sent}"`)
  expect(opened.match(line)![0]).toBe(waiting.match(line)![0])
  expect(opened).toContain(`opened · <time dateTime="${time}"`)
  expect(waiting).not.toContain(time)
})
