import { createElement, type ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** Every button drawn by the last render, by test id: its real click handler runs without a DOM. */
const drawn = vi.hoisted(() => new Map<string, () => void>())
vi.mock('react/jsx-dev-runtime', async (original) => {
  const real = await original<{ jsxDEV: (...args: unknown[]) => unknown }>()
  return { ...real, jsxDEV: (type: unknown, props: Record<string, unknown>, ...rest: unknown[]) => {
    if (typeof props['data-testid'] === 'string' && typeof props['onClick'] === 'function') drawn.set(props['data-testid'], props['onClick'] as () => void)
    return real.jsxDEV(type, props, ...rest)
  } }
})

import { catalog, type MessageKey } from '../src/i18n/catalog'
import { LocalLabPostcardBilling, type LabStorage } from '../src/billing/localLabPostcardBilling'
import { CoverPickerSheet, OrderedTab } from '../src/ordered/OrderedFlow'
import { OrderedPostcardState } from '../src/ordered/orderedState'
import { PrintedCounterContent } from '../src/ordered/PrintedCounterSheet'
import { ReplyStampCard } from '../src/ordered/ReplyStamp'
import { creditPress, startReveal, REVEAL_TICK_MS } from '../src/ordered/replyStamp'
import { HAPTIC_PATTERNS, haptics, type HapticCue } from '../src/ui/haptics'

const t = (key: MessageKey) => catalog.en[key]
const vibrate = vi.fn(() => true)

function memory(): LabStorage {
  const values = new Map<string, string>()
  return { getItem: (k) => values.get(k) ?? null, setItem: (k, v) => { values.set(k, v) }, removeItem: (k) => { values.delete(k) } }
}
function click(element: ReactElement, testId: string): void {
  drawn.clear()
  renderToStaticMarkup(element)
  const handler = drawn.get(testId)
  if (!handler) throw new Error(`no button ${testId}`)
  handler()
}
/** The cues felt so far. */
const felt = (): unknown[] => vibrate.mock.calls.map((call: unknown[]) => call[0])

beforeEach(() => { vibrate.mockReset(); vibrate.mockReturnValue(true); vi.stubGlobal('navigator', { vibrate }) })
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

describe('haptic cues', () => {
  it('are short pulses, none longer than a notch', () => {
    for (const cue of Object.keys(HAPTIC_PATTERNS) as HapticCue[]) haptics[cue]()
    expect(felt()).toEqual([8, 12, 10, [10, 24, 14], [14, 30, 14], 16, 9, 6, 15, 6, 18, 5])
    for (const pattern of Object.values(HAPTIC_PATTERNS)) {
      expect([pattern].flat().filter((_, i) => i % 2 === 0).every((ms) => ms <= 20)).toBe(true)
    }
  })

  it('stay silent without support, with reduced motion and before the page was touched', () => {
    vi.stubGlobal('navigator', {})
    expect(() => haptics.tick()).not.toThrow()
    vi.stubGlobal('navigator', undefined)
    expect(() => haptics.tick()).not.toThrow()
    vi.stubGlobal('navigator', { vibrate, userActivation: { hasBeenActive: false } })
    haptics.tick()
    vi.stubGlobal('navigator', { vibrate, userActivation: { hasBeenActive: true } })
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }))
    haptics.tick()
    expect(vibrate).not.toHaveBeenCalled()
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    haptics.tick()
    expect(vibrate).toHaveBeenCalledTimes(1)
  })

  it('a browser that refuses or throws never breaks the action', () => {
    vibrate.mockReturnValue(false)
    expect(() => haptics.reject()).not.toThrow()
    vibrate.mockImplementation(() => { throw new Error('blocked') })
    expect(() => haptics.reject()).not.toThrow()
  })
})

describe('where they are felt', () => {
  it('a reply stamp presses in, its undo ticks, an empty booklet is silent', () => {
    const billing = new LocalLabPostcardBilling(memory())
    const card = createElement(ReplyStampCard, { billing, sendId: 'c1', from: '@me', recipient: null, onEmpty: () => {}, t })
    click(card, 'reply_stamp_card')
    expect(felt()).toEqual([])
    billing.setPrintedBalance(1)
    click(card, 'reply_stamp_card')
    click(card, 'reply_stamp_undo')
    expect(felt()).toEqual([HAPTIC_PATTERNS.stampPress, HAPTIC_PATTERNS.tick])
  })

  it('the received stamp presses once: when the counter moves, or on an early tap', () => {
    vi.useFakeTimers()
    const press = vi.fn()
    startReveal(creditPress(press))
    vi.advanceTimersByTime(REVEAL_TICK_MS - 1)
    expect(press).not.toHaveBeenCalled()
    vi.advanceTimersByTime(20_000)
    expect(press).toHaveBeenCalledTimes(1)
    const early = vi.fn()
    startReveal(creditPress(early)).finish()
    vi.advanceTimersByTime(20_000)
    expect(early).toHaveBeenCalledTimes(1)
  })

  it('a stamp pack ticks once it is granted', async () => {
    const billing = new LocalLabPostcardBilling(memory())
    click(createElement(PrintedCounterContent, { billing, t, language: 'en' }), 'counter_pack_3')
    await vi.waitFor(() => expect(felt()).toEqual([HAPTIC_PATTERNS.tick]))
    expect(billing.getSnapshot().printedBalance).toBe(3)
  })

  it('covers tick on a new pick, the card snaps over only when it turns, the order is stamped', async () => {
    const billing = new LocalLabPostcardBilling(memory())
    const state = new OrderedPostcardState()
    state.setMode('order')
    state.openSheet()
    state.selectTab(true)
    const cover = state.catalog[0]!
    const sheet = () => createElement(CoverPickerSheet, { state, snap: state.getSnapshot(), t })
    click(sheet(), `ordered_option_${cover.id}`)
    click(sheet(), `ordered_option_${cover.id}`)
    expect(felt()).toEqual([HAPTIC_PATTERNS.tick])
    state.choose()
    vibrate.mockClear()
    const tab = () => createElement(OrderedTab, { state, billing, backStamp: null, recipientLabel: null, onHome: () => {}, t, language: 'en' })
    click(tab(), 'ordered_flip_card')
    click(tab(), 'ordered_face_back')
    click(tab(), 'ordered_face_front')
    expect(felt()).toEqual([HAPTIC_PATTERNS.cardFlip, HAPTIC_PATTERNS.cardFlip])
    state.setAddress({ name: 'A', street: 'B', city: 'C', postalCode: 'D', country: 'E' })
    state.toReview()
    vibrate.mockClear()
    vi.useFakeTimers()
    click(tab(), 'ordered_submit')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(state.getSnapshot().stage).toBe('done')
    expect(felt()).toEqual([HAPTIC_PATTERNS.stampPress])
  })

  // These need a camera, a microphone or a painted canvas, so the wiring itself is pinned.
  it.each([
    ['ui/App.tsx', /if \(presenting\) haptics\.matchLocked\(\)/],
    ['ui/App.tsx', /current\.capture\(\)\n\s+haptics\.shutter\(\)/],
    ['ui/App.tsx', /front\.current\.take\(snapshot\)\n\s+haptics\.shutter\(\)/],
    ['ui/App.tsx', /setFpState\('failed'\)\n\s+haptics\.reject\(\)/],
    ['ui/App.tsx', /outcome\?\.kind === 'sent'\) haptics\.stampPress\(\)/],
    ['collage/motion.ts', /if \(t >= 1\) settle\(\)/],
    ['collage/stage.tsx', /if \(open\) haptics\.stampOut\(\)\n\s+else haptics\.stampBack\(\)/],
    ['collage/SlotEditor.tsx', /haptics\.photoDrop\(\)\n\s+latest\.current\.onSwap\(from, to\)/],
    ['collage/stage.tsx', /useSwipeFlip\(\(\) => turnTo\(!turned\)\)/],
    ['collage/CreatorComposer.tsx', /useSwipeFlip\(\(\) => turnTo\(!turned\)\)/],
    ['ui/VoiceDraft.tsx', /haptics\.shutter\(\)[\s\S]+haptics\.shutter\(\)/],
    ['ui/VideoDraft.tsx', /haptics\.shutter\(\)[\s\S]+haptics\.shutter\(\)/],
  ])('%s fires its cue at the event', (file, wiring) => {
    expect(readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')).toMatch(wiring)
  })

  it('no gesture handler vibrates per frame, and nothing calls the browser around the module', () => {
    const cardBack = readFileSync(new URL('../src/collage/CardBack.tsx', import.meta.url), 'utf8')
    expect(cardBack).not.toContain('haptics')
    for (const file of ['ui/App.tsx', 'collage/stage.tsx', 'collage/CreatorComposer.tsx', 'ordered/ReplyStamp.tsx']) {
      expect(readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')).not.toContain('.vibrate(')
    }
  })
})
