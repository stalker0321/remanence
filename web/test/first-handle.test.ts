import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { HandlePicker } from '../src/auth/HandlePicker'
import { claimHandle, readHandle } from '../src/auth/claimHandle'
import type { ApiRequest, ApiResult, ApiTransport } from '../src/auth/http'
import { languages } from '../src/i18n/catalog'
import { translate } from '../src/i18n/translate'
import { SessionStore } from '../src/session/session'
import { Settings } from '../src/ui/Settings'

// Offline status has no server snapshot and nothing to do with handles.
vi.mock('../src/pwa/ShellStatus', () => ({ ShellStatus: () => null }))

const account = '11111111-2222-4333-8444-555555555555'
const t = (key: Parameters<typeof translate>[1]) => translate('en', key)

function signedIn(handle: string | null = null): SessionStore {
  const store = new SessionStore()
  store.signIn({ accountId: account, bundleId: 'cccccccc-dddd-4eee-8fff-111122223333', handle, accessToken: 'token-a', refreshToken: 'refresh-a',
    accessExpiresAt: '2026-10-17T12:00:00Z', refreshExpiresAt: '2026-11-17T12:00:00Z' })
  return store
}

function answers(...replies: [number, unknown][]) {
  const request = vi.fn(async (_: ApiRequest): Promise<ApiResult> => {
    const next = replies.shift()
    if (!next) throw new Error('unexpected request')
    return { status: next[0], body: next[1] } as ApiResult
  })
  return { request, transport: { request } as unknown as ApiTransport }
}

describe('choosing the one handle', () => {
  it('claims it once and carries it in the running session', async () => {
    const store = signedIn()
    const { request, transport } = answers([200, { user_id: account, handle: 'mila' }])
    await expect(claimHandle(store, transport, ' @Mila ')).resolves.toBe('mila')
    expect(request).toHaveBeenCalledWith(expect.objectContaining({ path: '/v2/me/handle', method: 'POST', token: 'token-a', body: { handle: 'mila' } }))
    expect(store.getSnapshot().handle).toBe('mila')
  })

  it('takes over a handle that another device picked first', async () => {
    const store = signedIn()
    const { transport } = answers([409, { code: 'HANDLE_IMMUTABLE' }], [200, { user_id: account, handle: 'elsewhere' }])
    await expect(claimHandle(store, transport, 'mila')).resolves.toBe('elsewhere')
    expect(store.getSnapshot().handle).toBe('elsewhere')
  })

  it('says what went wrong and leaves the account without a handle', async () => {
    for (const [status, body, code] of [
      [409, { code: 'HANDLE_UNAVAILABLE' }, 'HANDLE_TAKEN'],
      [422, {}, 'HANDLE_INVALID'],
      [429, {}, 'TRANSPORT_FAILED'],
      [200, { user_id: 'someone-else', handle: 'mila' }, 'WRONG_ACCOUNT'],
    ] as const) {
      const store = signedIn()
      await expect(claimHandle(store, answers([status, body]).transport, 'mila')).rejects.toMatchObject({ code })
      expect(store.getSnapshot().handle).toBeNull()
    }
    const { request, transport } = answers()
    await expect(claimHandle(signedIn(), transport, 'no spaces')).rejects.toMatchObject({ code: 'HANDLE_INVALID' })
    expect(request).not.toHaveBeenCalled()
  })

  it('reads null as not chosen yet and never lands in another account', async () => {
    const store = signedIn()
    await expect(readHandle(store, answers([200, { user_id: account, handle: null }]).transport)).resolves.toBeNull()
    const leaving = { request: async () => { store.signOut(); return { status: 200, body: { user_id: account, handle: 'mila' } } } } as unknown as ApiTransport
    await expect(readHandle(store, leaving)).rejects.toMatchObject({ code: 'STALE' })
    expect(store.getSnapshot().handle).toBeNull()
  })

  it('asks one thing and says it is once and for all, in every language', () => {
    for (const language of languages) {
      const html = renderToStaticMarkup(createElement(HandlePicker, { t: (key) => translate(language, key), store: signedIn(), transport: answers().transport }))
      expect(html.match(/<input/g), language).toHaveLength(1)
      expect(html.match(/<button/g), language).toHaveLength(1)
      expect(html, language).toContain(translate(language, 'handleOnceBody'))
    }
  })
})

describe('Settings without a handle', () => {
  const html = (handle: string | null, signedInNow = true) => renderToStaticMarkup(createElement(Settings, {
    t, language: 'en', onSelectLanguage: () => undefined, store: signedIn(handle), transport: answers().transport, handle, signedIn: signedInNow, sessionState: null,
  }))
  it('offers to choose one and never shows an empty one', () => {
    expect(html(null)).toContain('settings-choose-handle')
    expect(html(null)).not.toMatch(/@(?:null|undefined|<|\s)/)
  })
  it('only shows it once chosen, and offers nothing when signed out', () => {
    expect(html('mila')).toContain('@mila')
    expect(html('mila')).not.toContain('settings-choose-handle')
    expect(html(null, false)).not.toContain('settings-choose-handle')
  })
})
