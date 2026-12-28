import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { catalog, languages, type Language, type MessageKey } from '../src/i18n/catalog'
import { LAB_STORAGE_KEY, LocalLabPostcardBilling, type LabStorage } from '../src/billing/localLabPostcardBilling'
import { PeekingStamp, ReplyStampCard, ReplyStampReveal } from '../src/ordered/ReplyStamp'
import { PEEK_SPOTS, REVEAL_FADE_MS, REVEAL_HOLD_MS, REVEAL_SETTLE_MS, REVEAL_TICK_MS, peekSpotIndex, startReveal, type RevealPhase } from '../src/ordered/replyStamp'
import { OrderedTab } from '../src/ordered/OrderedFlow'
import { OrderedPostcardState } from '../src/ordered/orderedState'
import { readyCatalog } from '../src/ordered/coverArt'
import { PresentationHistory } from '../src/router/presentationHistory'

function memory(): LabStorage {
  const values = new Map<string, string>()
  return { getItem: (k) => values.get(k) ?? null, setItem: (k, v) => { values.set(k, v) }, removeItem: (k) => { values.delete(k) } }
}
const tr = (language: Language) => (key: MessageKey) => catalog[language][key]
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el)
const ID = '3f2504e0-4f89-41d3-9a0c-0305e82c3301'

describe('reply stamp ledger', () => {
  it('attach takes one stamp, undo returns it, both once', () => {
    const billing = new LocalLabPostcardBilling(memory())
    billing.setPrintedBalance(2)
    expect(billing.attachReplyStamp(ID, '@me')).toBe('attached')
    expect(billing.attachReplyStamp(ID, '@me')).toBe('attached')
    expect(billing.getSnapshot().printedBalance).toBe(1)
    expect(billing.replyStamp(ID)).toEqual({ from: '@me', state: 'waiting' })
    expect(billing.detachReplyStamp(ID)).toBe(true)
    expect(billing.detachReplyStamp(ID)).toBe(false)
    expect(billing.getSnapshot().printedBalance).toBe(2)
    expect(billing.replyStamp(ID)).toBeNull()
  })

  it('an empty booklet attaches nothing and never goes below zero', () => {
    const billing = new LocalLabPostcardBilling(memory())
    expect(billing.attachReplyStamp(ID, null)).toBe('no-stamps')
    expect(billing.getSnapshot().printedBalance).toBe(0)
    expect(billing.replyStamp(ID)).toBeNull()
  })

  it('is credited exactly once: not on a second opening, after a reload, or by a second tab', () => {
    const storage = memory()
    const sender = new LocalLabPostcardBilling(storage)
    sender.setPrintedBalance(1)
    sender.attachReplyStamp(ID, '@me')
    const first = new LocalLabPostcardBilling(storage)
    const second = new LocalLabPostcardBilling(storage)
    expect(first.receiveReplyStamp(ID.toUpperCase())).toEqual({ from: '@me', balanceBefore: 0 })
    expect(second.receiveReplyStamp(ID)).toBeNull()
    expect(first.receiveReplyStamp(ID)).toBeNull()
    const later = new LocalLabPostcardBilling(storage)
    expect(later.receiveReplyStamp(ID)).toBeNull()
    expect(later.getSnapshot().printedBalance).toBe(1)
    // A taken stamp can be neither undone nor attached again.
    expect(later.detachReplyStamp(ID)).toBe(false)
    later.attachReplyStamp(ID, '@me')
    expect(later.getSnapshot().printedBalance).toBe(1)
  })

  it('an unopened postcard keeps its stamp however many others are opened, and other ids get nothing', () => {
    const billing = new LocalLabPostcardBilling(memory())
    billing.setPrintedBalance(101)
    billing.attachReplyStamp('waits', '@me')
    for (let i = 0; i < 100; i++) { billing.attachReplyStamp(`c${i}`, '@me'); billing.receiveReplyStamp(`c${i}`) }
    expect(billing.receiveReplyStamp('someone-else')).toBeNull()
    expect(billing.receiveReplyStamp('waits')).toEqual({ from: '@me', balanceBefore: 100 })
  })

  it('survives broken storage and stored data from before reply stamps', () => {
    const broken: LabStorage = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('quota') }, removeItem: () => {} }
    const lab = new LocalLabPostcardBilling(broken)
    lab.setPrintedBalance(1)
    lab.attachReplyStamp(ID, null)
    expect(lab.receiveReplyStamp(ID)).toEqual({ from: null, balanceBefore: 0 })
    const storage = memory()
    storage.setItem(LAB_STORAGE_KEY, JSON.stringify({ trial: 2, balance: 4, replyStamps: [{ id: 7 }, null, 'x'] }))
    const old = new LocalLabPostcardBilling(storage)
    expect(old.getSnapshot()).toMatchObject({ ownCardTrialRemaining: 2, printedBalance: 4 })
    expect(old.attachReplyStamp(ID, null)).toBe('attached')
  })
})

describe('the card on the done screen', () => {
  const card = (billing: LocalLabPostcardBilling, language: Language, recipient: string | null = '@anya') =>
    html(createElement(ReplyStampCard, { billing, sendId: ID, from: '@me', recipient, opensHere: true, onEmpty: () => {}, t: tr(language) }))

  it('offers the approved words, then a way back', () => {
    const titles: Partial<Record<Language, string>> = { ru: 'положить марку на ответ', en: 'slip in a reply stamp', uk: 'покласти марку на відповідь' }
    for (const language of languages) {
      const billing = new LocalLabPostcardBilling(memory())
      expect(card(billing, language)).toContain(tr(language)('orderedReplyEmpty'))
      billing.setPrintedBalance(1)
      const offer = card(billing, language)
      expect(offer).toContain(titles[language] ?? tr(language)('orderedReplyTitle'))
      expect(offer).toContain('@anya')
      expect(card(billing, language, null)).toContain(tr(language)('orderedReplyHintPlain'))
      billing.attachReplyStamp(ID, '@me')
      expect(card(billing, language)).toContain('data-testid="reply_stamp_undo"')
      billing.receiveReplyStamp(ID)
      expect(card(billing, language)).toBe('')
    }
  })

  it('appears on the done step of an order only, never while ordering', async () => {
    const billing = new LocalLabPostcardBilling(memory())
    billing.setPrintedBalance(2)
    const state = new OrderedPostcardState()
    const shown = () => html(createElement(OrderedTab, { state, billing, backStamp: null, senderLabel: '@me', recipientLabel: '@anya', onHome: () => {}, t: tr('ru'), language: 'ru' }))
    state.setMode('order')
    expect(shown()).not.toContain('reply_stamp')
    state.choose(readyCatalog()[0]!)
    expect(shown()).not.toContain('reply_stamp')
    state.toAddress()
    state.setAddress({ name: 'A', street: 'B', city: 'C', postalCode: 'D', country: 'E' })
    expect(shown()).not.toContain('reply_stamp')
    state.toReview()
    expect(shown()).not.toContain('reply_stamp')
    await state.submit(billing)
    expect(shown()).toContain('data-testid="reply_stamp_card"')
    billing.attachReplyStamp(state.getSnapshot().orderId!, '@me')
    expect(billing.getSnapshot().printedBalance).toBe(0)
  })
})

/** FNV-1a mod 5, computed apart from this code; Android's ReplyStampTest pins the same ones. */
const SPOT_VECTORS = [1, 0, 2, 0]

describe('the stamp behind an opened postcard', () => {
  it('has five places, always the same one for one postcard (shared vectors with Android)', () => {
    expect(PEEK_SPOTS).toHaveLength(5)
    expect(peekSpotIndex(ID)).toBe(peekSpotIndex(ID.toUpperCase()))
    const seen = new Set(Array.from({ length: 200 }, (_, i) => peekSpotIndex(`capsule-${i}`)))
    expect(seen.size).toBe(5)
    expect(['', 'a', 'capsule-1', ID].map(peekSpotIndex)).toEqual(SPOT_VECTORS)
  })

  it('is a labelled button', () => {
    const out = html(createElement(PeekingStamp, { capsuleId: ID, onTake: () => {}, t: tr('ru') }))
    expect(out).toContain('aria-label="марка на ответ, забрать"')
    expect(out).toContain(PEEK_SPOTS[peekSpotIndex(ID)]!.name)
  })
})
describe('the reveal', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('ticks, rests for about three seconds and leaves by itself', () => {
    const phases: RevealPhase[] = []
    startReveal((phase) => phases.push(phase))
    expect(REVEAL_HOLD_MS).toBeGreaterThanOrEqual(2_500)
    expect(REVEAL_HOLD_MS).toBeLessThanOrEqual(3_000)
    vi.advanceTimersByTime(REVEAL_TICK_MS)
    expect(phases).toEqual(['ticked'])
    vi.advanceTimersByTime(REVEAL_SETTLE_MS + REVEAL_HOLD_MS - REVEAL_TICK_MS)
    expect(phases).toEqual(['ticked', 'leaving'])
    vi.advanceTimersByTime(REVEAL_FADE_MS)
    expect(phases).toEqual(['ticked', 'leaving', 'done'])
  })

  it('a tap ends it early, once; stop leaves nothing running', () => {
    const phases: RevealPhase[] = []
    const reveal = startReveal((phase) => phases.push(phase))
    vi.advanceTimersByTime(200)
    reveal.finish()
    reveal.finish()
    vi.advanceTimersByTime(20_000)
    expect(phases).toEqual(['leaving', 'done'])
    const stopped: RevealPhase[] = []
    startReveal((phase) => stopped.push(phase)).stop()
    vi.advanceTimersByTime(20_000)
    expect(stopped).toEqual([])
  })

  it('shows the stamp, who it is from and N → N+1, with no button to skip', () => {
    const out = html(createElement(ReplyStampReveal, { gift: { from: '@me', balanceBefore: 4 }, onDone: () => {}, t: tr('ru') }))
    expect(out).toContain('марка на ответ')
    expect(out).toContain('от @me')
    expect(out).toContain('<span>4</span><span>5</span>')
    expect(out).not.toContain('<button')
    expect(out).not.toMatch(/пропустить|skip/i)
  })

  it('App credits on every close of the postcard, before anything is animated', () => {
    const app = readFileSync(new URL('../src/ui/App.tsx', import.meta.url), 'utf8')
    expect(app).toMatch(/view\.phase !== 'keys-unlocked'\) return\n[^]{0,420}?\n\s+const closed = Date\.now\(\)\n\s+whenAnswered\(billing\?\.receiveReplyStamp\(capsuleId\)/)
  })
})

describe('going Home after a closed card', () => {
  it('waits for the history step of the card, so the push is not undone', () => {
    const states: unknown[] = [null]
    let at = 0
    const history = new PresentationHistory({
      state: () => states[at], url: () => '/scan', id: () => '3f2504e0-4f89-41d3-9a0c-0305e82c3301',
      write: (mode, state) => { if (mode === 'push') { states.splice(at + 1); at += 1 } states[at] = state },
      go: (delta) => { at += delta },
    })
    history.initialize()
    const calls: string[] = []
    history.present({}, () => calls.push('closed'))
    history.closeSheet()
    history.whenSettled(() => calls.push('home'))
    expect(calls).toEqual(['closed'])
    history.navigated()
    expect(calls).toEqual(['closed', 'home'])
    history.whenSettled(() => calls.push('now'))
    expect(calls.at(-1)).toBe('now')
  })
})
