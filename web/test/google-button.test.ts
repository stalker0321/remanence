import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { browserGoogleIdentity } from '../src/auth/googleBrowser'
import { GoogleButton } from '../src/ui/Primitives'

/** Synthetic GIS and page; the adapter is the real one. */
function page(options: { renderThrows?: boolean; promptThrows?: boolean; room?: number } = {}) {
  let credential: (response: { credential?: string }) => void = () => undefined
  let moment: (value: unknown) => void = () => undefined
  const children: unknown[] = []
  const slot = { parentElement: { clientWidth: options.room ?? 326 }, focus: vi.fn(), replaceChildren: vi.fn(() => { children.length = 0 }) }
  const meta = { content: 'no-referrer' }
  let referrerAtRender = ''
  const sdk = {
    initialize: vi.fn((config: { callback: typeof credential }) => { credential = config.callback }),
    prompt: vi.fn((listener: typeof moment) => { if (options.promptThrows) throw new Error('suppressed'); moment = listener }),
    renderButton: vi.fn((parent: unknown, _config: Record<string, unknown>) => {
      if (options.renderThrows) throw new Error('blocked')
      referrerAtRender = meta.content
      expect(parent).toBe(slot); children.push('google button')
    }),
    cancel: vi.fn(), disableAutoSelect: vi.fn(),
  }
  vi.stubGlobal('google', { accounts: { id: sdk } })
  const doc = {
    documentElement: { lang: 'uk' },
    querySelector: (selector: string) => selector === '[data-google-slot]' ? slot : selector === 'meta[name="referrer"]' ? meta : null,
  } as unknown as Document
  return { doc, sdk, slot, meta, children, referrerAtRender: () => referrerAtRender,
    choose: () => credential({ credential: 'id.token' }),
    moment: (kind: 'skipped' | 'not-displayed', reason: string) => moment({
      isNotDisplayed: () => kind === 'not-displayed', isSkippedMoment: () => kind === 'skipped',
      getNotDisplayedReason: () => reason, getSkippedReason: () => reason,
    }) }
}
const ready = () => new Promise((resolve) => setTimeout(resolve, 0))
afterEach(() => vi.unstubAllGlobals())

describe("Google's own button next to One Tap", () => {
  it.each([['skipped', 'user_cancel'], ['skipped', 'tap_outside'], ['not-displayed', 'suppressed_by_user'], ['not-displayed', 'browser_not_supported']] as const)(
    'still signs in after One Tap is %s (%s)', async (kind, reason) => {
      const p = page()
      const settled = vi.fn()
      const token = browserGoogleIdentity(p.doc).requestIdToken('client', 'nonce')
      token.then(settled, settled)
      await ready(); p.moment(kind, reason); await ready()
      expect(settled).not.toHaveBeenCalled()
      expect(p.children).toHaveLength(1)
      p.choose()
      await expect(token).resolves.toBe('id.token')
      expect(p.children).toHaveLength(0)
      expect(p.sdk.cancel).toHaveBeenCalledOnce()
    })

  it('still signs in when One Tap cannot even be asked for', async () => {
    const p = page({ promptThrows: true })
    const token = browserGoogleIdentity(p.doc).requestIdToken('client', 'nonce')
    await ready(); p.choose()
    await expect(token).resolves.toBe('id.token')
  })

  it.each([[326, 326], [120, 200], [900, 400]])('fits a %ipx column with a %ipx button in the page language', async (room, width) => {
    const p = page({ room })
    const token = browserGoogleIdentity(p.doc).requestIdToken('client', 'nonce')
    await ready()
    expect(p.sdk.renderButton.mock.calls[0]![1]).toMatchObject({ type: 'standard', text: 'continue_with', width, locale: 'uk' })
    p.choose(); await token
  })

  it('lets Google see the page origin only while the button is up', async () => {
    const p = page(); const controller = new AbortController()
    const token = browserGoogleIdentity(p.doc).requestIdToken('client', 'nonce', controller.signal)
    await ready()
    expect(p.referrerAtRender()).toBe('strict-origin-when-cross-origin')
    controller.abort()
    await expect(token).rejects.toMatchObject({ code: 'CANCELLED' })
    expect(p.meta.content).toBe('no-referrer'); expect(p.children).toHaveLength(0)
  })

  it('falls back to One Tap alone when the button cannot be drawn', async () => {
    const p = page({ renderThrows: true })
    const token = browserGoogleIdentity(p.doc).requestIdToken('client', 'nonce')
    const refused = expect(token).rejects.toMatchObject({ code: 'GOOGLE_CANCELLED' })
    await ready(); p.moment('skipped', 'user_cancel')
    await refused
    expect(p.meta.content).toBe('no-referrer')
  })

  it('every sign-in screen has an empty slot right before our button', () => {
    const html = renderToStaticMarkup(createElement(GoogleButton, { label: 'Continue with Google', onClick: () => undefined }))
    expect(html).toMatch(/^<div class="google-slot"[^>]*data-google-slot=""[^>]*><\/div><button/)
  })
})
