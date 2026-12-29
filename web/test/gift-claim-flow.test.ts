import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import en from '../src/i18n/locales/en.json'
import ru from '../src/i18n/locales/ru.json'
import uk from '../src/i18n/locales/uk.json'
import context from '../src/i18n/locales/context.json'
import { translate } from '../src/i18n/translate'
import { initialSurface, landingCandidate } from '../src/router/landingGate'
import { href, isAppPath, parseLocation } from '../src/router/route'
import { parseCode } from '../src/gift/cardSeal'
import {
  TILT, accentParts, backspaceGroup, displayPhone, editGroup, formatCode, isCodeComplete, joinedCode, normalizeCodeInput,
  pasteIntoGroup, phoneMatchesCode, resendWait, splitGroups, stageOf, stepNumber, type ClaimStep,
} from '../src/gift/claimFlow'
import { GiftPage, groupCode } from '../src/gift/GiftPage'
import { GiftUnavailable } from '../src/gift/GiftUnavailable'
import { clearHeldGiftCode, heldGift } from '../src/gift/heldCode'
import { SessionStore } from '../src/session/session'
import type { ApiTransport } from '../src/auth/http'
import type { MemoryKeys } from '../src/auth/memoryKeys'
import type { ServicePin } from '../src/gift/claim'

const EMPTY = ['', '', '']

describe('/claim opens the first gift', () => {
  it('routes /claim, /c and /gift to the gift page, never to a handle', () => {
    for (const path of ['/claim', '/claim/', '/c', '/gift']) expect(parseLocation(path), path).toEqual({ route: 'gift', recipient: null })
    expect(isAppPath('/claim')).toBe(true)
    expect(href('gift')).toBe('/c')
  })
  it('skips the landing for a cold, signed-out visitor', () => {
    const probe = { matchMedia: () => ({ matches: false }), navigator: {}, document: { referrer: '' } }
    const at = (pathname: string) => ({ pathname, search: '', hash: '' })
    expect(landingCandidate(at('/claim'), probe)).toBe(false)
    expect(initialSurface(at('/claim'), probe, false)).toBe('app')
    expect(initialSurface(at('/'), probe, false)).toBe('landing')
  })
})

describe('the three-group code', () => {
  it('normalizes typed and pasted text: NFKC, capitals, Cyrillic look-alikes, no separators', () => {
    expect(normalizeCodeInput(' x4t-p9r k12 ')).toBe('X4TP9RK12')
    expect(normalizeCodeInput('Ｘ４Ｔ－Ｐ９Ｒ－Ｋ１２')).toBe('X4TP9RK12')
    expect(normalizeCodeInput('ХАТ-РМК-ЕС1')).toBe('XATPMKEC1')
    expect(normalizeCodeInput('X4TP9RK12EXTRA')).toBe('X4TP9RK12')
    expect(formatCode('x4tp9rk12')).toBe('X4T-P9R-K12')
    expect(formatCode('x4tp')).toBe('X4T-P')
    expect(groupCode('x4t p9r')).toBe('X4T-P9R')
  })
  it('hands what it built to the real parser, which still decides', () => {
    expect(parseCode(joinedCode(splitGroups('x4t-p9r-k12')))).toEqual({ secret: 'X4TP9RK', hintDigits: '12' })
    // Cyrillic Х and К typed on a Russian keyboard reach the same code.
    expect(parseCode(normalizeCodeInput('Х4Т-Р9R-К12'))).toEqual({ secret: 'X4TP9RK', hintDigits: '12' })
    expect(parseCode(normalizeCodeInput('X4T-P9R-K1A'))).toBeNull()
  })
  it('moves on when a box is full and keeps other boxes while fixing one', () => {
    expect(editGroup(EMPTY, 0, 'x4')).toEqual({ groups: ['X4', '', ''], focus: 0 })
    expect(editGroup(EMPTY, 0, 'x4t')).toEqual({ groups: ['X4T', '', ''], focus: 1 })
    expect(editGroup(['X4T', 'P9R', 'K12'], 1, 'P9')).toEqual({ groups: ['X4T', 'P9', 'K12'], focus: 1 })
    expect(editGroup(['X4T', 'P9R', 'K12'], 2, 'K12')).toEqual({ groups: ['X4T', 'P9R', 'K12'], focus: 2 })
  })
  it('overwrites forward when typing past a full box', () => {
    expect(editGroup(['X4T', '', ''], 0, 'X4TP')).toEqual({ groups: ['X4T', 'P', ''], focus: 1 })
    expect(editGroup(['X4T', 'Q9R', 'K12'], 0, 'X4TP')).toEqual({ groups: ['X4T', 'P9R', 'K12'], focus: 1 })
  })
  it('fills every box from a whole code pasted anywhere', () => {
    for (const index of [0, 1, 2]) {
      expect(pasteIntoGroup(['AAA', 'BBB', ''], index, 'x4t-p9r-k12').groups, String(index)).toEqual(['X4T', 'P9R', 'K12'])
    }
    expect(pasteIntoGroup(['X4T', '', ''], 1, 'p9r k12')).toEqual({ groups: ['X4T', 'P9R', 'K12'], focus: 2 })
    expect(pasteIntoGroup(['X4T', '', ''], 1, ' - ')).toEqual({ groups: ['X4T', '', ''], focus: 1 })
  })
  it('steps back on backspace in an empty box', () => {
    expect(backspaceGroup(['X4T', '', ''], 1)).toEqual({ groups: ['X4', '', ''], focus: 0 })
    expect(backspaceGroup(['X4T', 'P', ''], 1)).toEqual({ groups: ['X4T', 'P', ''], focus: 1 })
    expect(backspaceGroup(EMPTY, 0)).toEqual({ groups: EMPTY, focus: 0 })
  })
  it('is complete only with nine symbols', () => {
    expect(isCodeComplete(['X4T', 'P9R', 'K1'])).toBe(false)
    expect(isCodeComplete(['X4T', 'P9R', 'K12'])).toBe(true)
  })
})

describe('steps and the paper', () => {
  const order: ClaimStep[] = ['code', 'phone', 'sms', 'opening']
  it('settles the tilt -8 → -5 → -3 → -2 as the steps advance', () => {
    expect(order.map((step) => TILT[stageOf(step)])).toEqual([-8, -5, -3, -2])
    expect(stageOf('wrong-code')).toBe('code')
    expect(stageOf('none')).toBe('phone')
    expect(stageOf('done')).toBe('open')
    expect(stageOf('failed')).toBe('open')
  })
  it('counts three steps the person takes', () => {
    expect(order.map(stepNumber)).toEqual([1, 2, 3, null])
    expect(stepNumber('wrong-code')).toBe(1)
    expect(stepNumber('none')).toBeNull()
  })
  it('has a CSS rule for every tilt and honours reduced motion', () => {
    const css = readFileSync(new URL('../src/design/tokens.css', import.meta.url), 'utf8')
    expect(css).toContain('.claim-paper { --tilt:-8deg;')
    expect(css).toContain('.claim-paper[data-stage="phone"] { --tilt:-5deg; }')
    expect(css).toContain('.claim-paper[data-stage="sms"] { --tilt:-3deg; }')
    expect(css).toContain('.claim-paper[data-stage="open"] { --tilt:-2deg;')
    const reduced = css.slice(css.indexOf('First gift (/c, /claim, /gift)'))
    expect(reduced).toMatch(/prefers-reduced-motion:reduce\) \{[^@]*\.claim-paper-tilt[^}]*transition:none/)
    expect(css).toContain('@media (min-width:840px)')
  })
})

describe('number and text', () => {
  it('refuses a number that cannot end like the code, before any text', () => {
    expect(phoneMatchesCode('+447700900012', '12')).toBe(true)
    expect(phoneMatchesCode('+447700900022', '12')).toBe(false)
    expect(phoneMatchesCode('+447700900012', '1')).toBe(false)
  })
  it('counts the resend wait by the clock', () => {
    expect(resendWait(null, 5_000)).toBe(0)
    expect(resendWait(0, 0)).toBe(60)
    expect(resendWait(0, 59_001)).toBe(1)
    expect(resendWait(0, 60_000)).toBe(0)
  })
  it('reads the number back in groups', () => {
    expect(displayPhone('+447700900012', '44')).toBe('+44 770 090 0012')
    expect(displayPhone('+380501234567', '380')).toBe('+380 501 234 567')
    expect(displayPhone('+12025550100', '44')).toBe('+12025550100')
  })
})

describe('first-gift copy', () => {
  const locales = { en, ru, uk } as Record<string, Record<string, string>>
  const giftKeys = Object.keys(en).filter((key) => key.startsWith('gift'))

  it('exists in every language and for translators', () => {
    for (const locale of [ru, uk, context] as Record<string, string>[]) {
      for (const key of giftKeys) expect(locale[key]?.trim(), key).toBeTruthy()
    }
  })
  it('speaks lowercase, with at most one accent pair per line', () => {
    for (const [name, locale] of Object.entries(locales)) for (const key of giftKeys) {
      const text = locale[key]!
      expect(text, `${name}.${key}`).toBe(text.toLowerCase())
      const marks = text.split('_').length - 1
      expect(marks === 0 || marks === 2, `${name}.${key}`).toBe(true)
      expect(marks, `${name}.${key} accents like en`).toBe(en[key as keyof typeof en].split('_').length - 1)
    }
  })
  it('never tells the recipient the digits hidden in the code', () => {
    for (const locale of Object.values(locales)) {
      expect(locale.giftPhoneTitle).not.toContain('{digits}')
      for (const key of giftKeys) expect(locale[key], key).not.toMatch(/\{digits\}|\{last\}/)
      expect(locale.giftSmsBody).toContain('{tel}')
      expect(locale.giftResendIn).toContain('{s}')
      expect(locale.giftCodePart).toContain('{n}')
    }
  })
  it('keeps the offline retry wording', () => {
    expect(translate('ru', 'giftOfflineRetry')).toBe('нужен интернет · попробовать снова')
  })
  it('splits the accent', () => {
    expect(accentParts('a _postcard_ for you')).toEqual([
      { text: 'a ', accent: false }, { text: 'postcard', accent: true }, { text: ' for you', accent: false },
    ])
    expect(accentParts('nothing here')).toEqual([{ text: 'nothing here', accent: false }])
  })
})

describe('the page', () => {
  const A = '11111111-2222-4333-8444-555555555555'
  const B = '66666666-7777-4888-8999-aaaaaaaaaaaa'
  const calls: string[] = []
  const transport: ApiTransport = { request: async (request) => { calls.push(request.path); return { status: 500, body: null } } }
  const render = (store: SessionStore, language: 'en' | 'ru' = 'en', linkedCode?: string) => renderToStaticMarkup(createElement(GiftPage, {
    t: (key) => translate(language, key), store, keys: {} as MemoryKeys, transport, pin: {} as ServicePin, language, linkedCode,
  }))
  afterEach(() => { clearHeldGiftCode(); calls.length = 0 })

  it('opens on the code: paper at -8°, three labelled boxes, no request', () => {
    const html = render(new SessionStore())
    expect(html).toContain('data-stage="code"')
    expect(html).toContain('class="claim-paper" data-stage="code" aria-hidden="true"')
    expect(html.match(/aria-label="code, group \d of 3"/g)).toHaveLength(3)
    expect(html).toContain('<em>postcard</em>')
    expect(html).toContain('step 1 of 3')
    expect(calls).toEqual([])
  })
  it('fills in the code from a /c/<code> address, ahead of an older held one, and waits for the person', () => {
    heldGift.code = { parsed: { secret: 'AAAAAAA', hintDigits: '99' }, ownerAccountId: null }
    const html = render(new SessionStore(), 'en', parseLocation('/c/x4t-p9r-k12').giftCode)
    expect(html).toContain('data-stage="code"')
    expect([...html.matchAll(/<input[^>]*value="([^"]*)"/g)].map((match) => match[1])).toEqual(['X4T', 'P9R', 'K12'])
    expect(calls).toEqual([])
  })
  it('keeps a held code across sign-in and asks to sign in first', () => {
    heldGift.code = { parsed: { secret: 'X4TP9RK', hintDigits: '12' }, ownerAccountId: null }
    const html = render(new SessionStore(), 'ru')
    expect(html).toContain('data-stage="phone"')
    expect(html).toContain('href="/account"')
    expect(html).toContain('шаг 2 из 3')
    // Signing in never puts the code in the page or a link.
    expect(html).not.toMatch(/X4T|P9R|K12/)
  })
  it('shows the number step once keys are unlocked, without the hint digits', () => {
    const store = new SessionStore()
    store.signIn({ accountId: A, bundleId: B, handle: 'alice', accessToken: 'at', refreshToken: 'rt',
      accessExpiresAt: new Date(Date.now() + 600_000).toISOString(), refreshExpiresAt: new Date(Date.now() + 86_400_000).toISOString() })
    store.unlock()
    heldGift.code = { parsed: { secret: 'X4TP9RK', hintDigits: '47' }, ownerAccountId: A }
    const html = render(store)
    expect(html).toContain('type="tel"')
    expect(html).toMatch(/autocomplete="tel"/i)
    const heading = /<header[\s\S]*?<\/header>/.exec(html)?.[0] ?? ''
    expect(heading).toContain('<em>number</em>')
    expect(heading).not.toContain('47')
    expect(calls).toEqual([])
  })
  it('stays a paper page when the config is missing', () => {
    const html = renderToStaticMarkup(createElement(GiftUnavailable, { t: (key) => translate('ru', key), onRetry: () => undefined }))
    expect(html).toContain('class="claim-paper"')
    expect(html).toContain('нужен интернет · попробовать снова')
  })
})
