import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { catalog, languages, messageKeys, type Language, type MessageKey } from '../src/i18n/catalog'
import { DEFAULT_ENTITLEMENTS, PRINTED_PACKS, canSendOwnCard, hasLabControls, type PostcardEntitlements } from '../src/billing/postcardBilling'
import { LAB_STORAGE_KEY, LocalLabPostcardBilling, type LabStorage } from '../src/billing/localLabPostcardBilling'
import { postcardBillingForBuild } from '../src/billing/provider'
import { AttachModeSwitch, OwnExhaustedCard, OwnTrialLine, PrintedPostcardPill, SentTrialFooter } from '../src/ordered/AttachModes'
import { PrintedCounterContent } from '../src/ordered/PrintedCounterSheet'
import { OrderedTab } from '../src/ordered/OrderedFlow'
import { BillingLabSection } from '../src/ordered/BillingLabSection'
import { OrderedPostcardState } from '../src/ordered/orderedState'
import { ownCollageCover, readyCatalog } from '../src/ordered/coverArt'
import { pluralKey } from '../src/ordered/copy'

function memory(): LabStorage & { values: Map<string, string> } {
  const values = new Map<string, string>()
  return { values, getItem: (k) => values.get(k) ?? null, setItem: (k, v) => { values.set(k, v) }, removeItem: (k) => { values.delete(k) } }
}

const tr = (language: Language) => (key: MessageKey) => catalog[language][key]
const ent = (change: Partial<PostcardEntitlements>): PostcardEntitlements => ({ ...DEFAULT_ENTITLEMENTS, ...change })
const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el)
const ADDRESS = { name: 'Ada', street: 'Main 1', city: 'Lviv', postalCode: '79000', country: 'Ukraine' }

describe('local lab billing store', () => {
  it('starts at trial 3, no full version, balance 0, and is a lab with QA controls', () => {
    const billing = new LocalLabPostcardBilling(memory())
    expect(billing.getSnapshot()).toEqual({ ownCardTrialRemaining: 3, fullVersion: false, printedBalance: 0 })
    expect(billing.isLab).toBe(true)
    expect(hasLabControls(billing)).toBe(true)
  })

  it('credits free beta packs of 1, 3 and 5 instantly and notifies once per change', async () => {
    const billing = new LocalLabPostcardBilling(memory())
    let calls = 0
    billing.subscribe(() => { calls += 1 })
    expect(PRINTED_PACKS.map((p) => p.count)).toEqual([1, 3, 5])
    for (const pack of PRINTED_PACKS) expect((await billing.buyPrintedPack(pack)).kind).toBe('granted')
    expect(billing.getSnapshot().printedBalance).toBe(9)
    expect(calls).toBe(3)
  })

  it('keeps a stable snapshot until something changes', () => {
    const billing = new LocalLabPostcardBilling(memory())
    const a = billing.getSnapshot()
    billing.setPrintedBalance(0)
    expect(billing.getSnapshot()).toBe(a)
    billing.setPrintedBalance(2)
    expect(billing.getSnapshot()).not.toBe(a)
  })

  it('persists across instances and survives corrupt or throwing storage', async () => {
    const storage = memory()
    const first = new LocalLabPostcardBilling(storage)
    await first.buyPrintedPack(PRINTED_PACKS[1]!)
    first.recordOwnCardSend('c1')
    expect(new LocalLabPostcardBilling(storage).getSnapshot()).toEqual({ ownCardTrialRemaining: 2, fullVersion: false, printedBalance: 3 })

    storage.values.set(LAB_STORAGE_KEY, '{not json')
    expect(new LocalLabPostcardBilling(storage).getSnapshot()).toEqual(DEFAULT_ENTITLEMENTS)
    storage.values.set(LAB_STORAGE_KEY, JSON.stringify({ trial: 99, balance: -4, full: 'yes' }))
    expect(new LocalLabPostcardBilling(storage).getSnapshot()).toEqual({ ownCardTrialRemaining: 3, fullVersion: false, printedBalance: 0 })

    const broken: LabStorage = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('quota') }, removeItem: () => {} }
    const lab = new LocalLabPostcardBilling(broken)
    await lab.buyPrintedPack(PRINTED_PACKS[0]!)
    expect(lab.getSnapshot().printedBalance).toBe(1)
  })

  it('is on for this build and off when the feature switch is off', () => {
    expect(postcardBillingForBuild(true, memory())).toBeInstanceOf(LocalLabPostcardBilling)
    expect(postcardBillingForBuild(false, memory())).toBeNull()
  })
})

describe('promo codes', () => {
  it('accepts REMANENCE and BETA once each, case- and space-insensitive, +1 each', async () => {
    const billing = new LocalLabPostcardBilling(memory())
    expect(await billing.redeemPromo('  remanence ')).toMatchObject({ kind: 'applied', credited: 1 })
    expect(await billing.redeemPromo('REMANENCE')).toEqual({ kind: 'already-used' })
    expect(await billing.redeemPromo('Beta')).toMatchObject({ kind: 'applied' })
    expect(billing.getSnapshot().printedBalance).toBe(2)
  })

  it('rejects unknown and empty codes without crediting', async () => {
    const billing = new LocalLabPostcardBilling(memory())
    expect(await billing.redeemPromo('FREE100')).toEqual({ kind: 'unknown' })
    expect(await billing.redeemPromo('   ')).toEqual({ kind: 'empty' })
    expect(billing.getSnapshot().printedBalance).toBe(0)
  })

  it('works again after the lab forgets used codes', async () => {
    const billing = new LocalLabPostcardBilling(memory())
    await billing.redeemPromo('BETA')
    billing.resetPromoCodes()
    expect((await billing.redeemPromo('BETA')).kind).toBe('applied')
  })
})

describe('own-card trial', () => {
  it('counts 3 → 0 once per capsule id and never goes below 0', () => {
    const billing = new LocalLabPostcardBilling(memory())
    billing.recordOwnCardSend('a')
    billing.recordOwnCardSend('a')
    expect(billing.getSnapshot().ownCardTrialRemaining).toBe(2)
    billing.recordOwnCardSend('b')
    billing.recordOwnCardSend('c')
    billing.recordOwnCardSend('d')
    expect(billing.getSnapshot().ownCardTrialRemaining).toBe(0)
    expect(canSendOwnCard(billing.getSnapshot())).toBe(false)
  })

  it('does not spend the trial with the full version open; unlock reopens own cards at 0', async () => {
    const billing = new LocalLabPostcardBilling(memory())
    billing.setOwnCardTrial(0)
    await billing.unlockFullVersion()
    billing.recordOwnCardSend('x')
    expect(billing.getSnapshot()).toMatchObject({ ownCardTrialRemaining: 0, fullVersion: true })
    expect(canSendOwnCard(billing.getSnapshot())).toBe(true)
    billing.setFullVersion(false)
    expect(canSendOwnCard(billing.getSnapshot())).toBe(false)
  })

  it('QA controls clamp the trial to 0..3', () => {
    const billing = new LocalLabPostcardBilling(memory())
    billing.setOwnCardTrial(-5)
    expect(billing.getSnapshot().ownCardTrialRemaining).toBe(0)
    billing.setOwnCardTrial(7)
    expect(billing.getSnapshot().ownCardTrialRemaining).toBe(3)
  })

  it('a printed order spends 1 from the balance when there is one and never touches the trial', async () => {
    const billing = new LocalLabPostcardBilling(memory())
    billing.setOwnCardTrial(1)
    const order = { orderId: 'o', coverId: 'ready-0', recipientName: 'A', street: 'S', city: 'C', postalCode: 'P', country: 'X' }
    expect(await billing.placePrintOrder(order)).toMatchObject({ kind: 'placed', paidFromBalance: false })
    billing.setPrintedBalance(2)
    expect(await billing.placePrintOrder(order)).toMatchObject({ kind: 'placed', paidFromBalance: true })
    expect(billing.getSnapshot()).toMatchObject({ ownCardTrialRemaining: 1, printedBalance: 1 })
  })
})

describe('own-card tab (Tab 1)', () => {
  const t = tr('ru')
  it('trial 3 and 2: the quiet dots line, not the sand one', () => {
    for (const n of [3, 2]) {
      const out = html(createElement(OwnTrialLine, { entitlements: ent({ ownCardTrialRemaining: n }), t }))
      expect(out).toContain('data-testid="own_trial_line"')
      expect(out).not.toContain('is-last')
      expect(out.match(/class="is-on"/g)?.length).toBe(n)
    }
  })

  it('trial 1: the warm sand last-send line', () => {
    const out = html(createElement(OwnTrialLine, { entitlements: ent({ ownCardTrialRemaining: 1 }), t }))
    expect(out).toContain('own-trial-line is-last')
    expect(out).toContain(t('orderedTrialLast'))
  })

  it('full version and trial 0: no trial line at all', () => {
    expect(html(createElement(OwnTrialLine, { entitlements: ent({ fullVersion: true }), t }))).toBe('')
    expect(html(createElement(OwnTrialLine, { entitlements: ent({ ownCardTrialRemaining: 0 }), t }))).toBe('')
  })

  it('trial 0: a calm full-version card with a way to Tab 2 and no camera control', () => {
    const out = html(createElement(OwnExhaustedCard, { lab: true, onUnlock: () => {}, onToOrder: () => {}, t }))
    expect(out).toContain('data-testid="own_to_order"')
    expect(out).toContain(t('orderedExhaustedToOrder'))
    expect(out).toContain(t('orderedUnlock'))
    expect(out).not.toContain(t('useCamera'))
    expect(out).not.toMatch(/video|preview/)
  })

  it('the trial-0 shortcut lands on Tab 2 with the cover sheet closed', () => {
    const state = new OrderedPostcardState()
    state.arrive()
    state.setMode('order')
    expect(state.getSnapshot()).toMatchObject({ attachMode: 'order', sheetOpen: false, active: false })
  })

  it('the done screen shows the updated count after an own-card send', () => {
    expect(html(createElement(SentTrialFooter, { remaining: 2, t, language: 'ru' }))).toContain('осталось 2')
    expect(html(createElement(SentTrialFooter, { remaining: 0, t, language: 'ru' }))).toContain(t('orderedSentTrialNone'))
  })

  it('App gates the camera and Send on the trial, and records a sent own card', () => {
    const app = readFileSync(new URL('../src/ui/App.tsx', import.meta.url), 'utf8')
    expect(app).toMatch(/async function openCamera\(\) \{\n\s+if \(busy \|\| !confirmed \|\| ownCardBlocked\) return/)
    expect(app).toMatch(/if \(ownCardBlocked\) return\n\s+const controller = sendControllerRef\.current/)
    expect(app).toContain("billing.recordOwnCardSend(capsuleIdRef.current)")
    // The exhausted card replaces the whole camera section (never mounted, so no permission prompt).
    expect(app).toMatch(/ownCardBlocked && sendPhase === 'idle' && sendOutcome === null \? <OwnExhaustedCard/)
    // The order flow is a lazy chunk.
    expect(app).toContain("onDemand(() => import('../ordered/OrderedFlow')")
  })
})

describe('attach switch', () => {
  it('shows a neutral balance sub-label only at N ≥ 1, never "free"', () => {
    for (const language of languages) {
      const t = tr(language)
      const zero = html(createElement(AttachModeSwitch, { mode: 'own', printedBalance: 0, onMode: () => {}, t }))
      expect(zero).not.toContain('attach_mode_balance')
      const two = html(createElement(AttachModeSwitch, { mode: 'own', printedBalance: 2, onMode: () => {}, t }))
      expect(two).toContain('attach_mode_balance')
      expect(two.toLowerCase()).not.toMatch(/free|бесплат|безкошт/)
    }
    const ru = html(createElement(AttachModeSwitch, { mode: 'order', printedBalance: 3, onMode: () => {}, t: tr('ru') }))
    expect(ru).toContain('своя открытка')
    expect(ru).toContain('заказать отправку')
    expect(ru).toContain('на счету: 3')
  })
})

describe('order delivery tab (Tab 2)', () => {
  const t = tr('ru')
  it('does not auto-open the cover sheet: intro, status and "choose a cover"', () => {
    const state = new OrderedPostcardState()
    state.setMode('order')
    const out = html(createElement(OrderedTab, { state, billing: new LocalLabPostcardBilling(memory()), backStamp: null, recipientLabel: '@ada', onHome: () => {}, t, language: 'ru' }))
    expect(out).toContain('data-testid="order_intro"')
    expect(out).toContain('data-testid="order_pick_cover"')
    expect(out).not.toContain('ordered_sheet')
    state.openSheet()
    expect(state.getSnapshot().sheetOpen).toBe(true)
  })

  it('the empty cover is a button, the prompt keeps three lines, and no text promises 2K', () => {
    const state = new OrderedPostcardState()
    state.setMode('order')
    const render = () => html(createElement(OrderedTab, { state, billing: null, backStamp: null, recipientLabel: null, onHome: () => {}, t, language: 'ru' }))
    expect(render()).toMatch(/<button[^>]*data-testid="order_cover_frame"/)
    state.openSheet()
    expect(render()).toMatch(/<textarea[^>]*rows="3"/)
    state.choose(readyCatalog()[0]!)
    expect(render()).toContain(t('orderedFactSize'))
    for (const language of languages) for (const [key, text] of Object.entries(catalog[language])) if (key.startsWith('ordered')) expect(text).not.toMatch(/2\s?[KК]/i)
  })

  it('the cover sheet offers "your collage" first among ready covers and no drawing-check button', () => {
    const state = new OrderedPostcardState()
    state.offerOwnCollage(ownCollageCover('data:image/jpeg;base64,AA', '1'))
    state.setMode('order')
    state.openSheet()
    state.selectTab(true)
    expect(state.catalog[0]?.imageUrl).toBe('data:image/jpeg;base64,AA')
    const out = html(createElement(OrderedTab, { state, billing: null, backStamp: null, recipientLabel: null, onHome: () => {}, t, language: 'ru' }))
    expect(out).toContain('data-testid="ordered_own_collage"')
    expect(out).toContain(t('orderedOwnCollage'))
    expect(out).not.toMatch(/how to check|как проверить/i)
  })

  it('walks preview → address → review → 3-step prep → done, free in the lab, trial untouched, works at trial 0', async () => {
    const billing = new LocalLabPostcardBilling(memory())
    billing.setOwnCardTrial(0)
    const state = new OrderedPostcardState()
    state.setMode('order')
    state.choose(readyCatalog()[0]!)
    expect(state.getSnapshot()).toMatchObject({ active: true, stage: 'preview', sheetOpen: false })
    state.toAddress()
    state.toReview()
    expect(state.getSnapshot().stage).toBe('address')
    state.setAddress(ADDRESS)
    state.toReview()
    const review = html(createElement(OrderedTab, { state, billing, backStamp: null, recipientLabel: '@ada', onHome: () => {}, t, language: 'ru' }))
    expect(review).toContain('data-testid="ordered_review"')
    expect(review.toLowerCase()).not.toMatch(/gift|подар/)
    const steps: number[] = []
    state.subscribe(() => steps.push(state.getSnapshot().renderStep))
    await state.submit(billing)
    expect(state.getSnapshot().stage).toBe('done')
    expect(new Set(steps)).toEqual(new Set([0, 1, 2, 3]))
    expect(billing.getSnapshot()).toEqual({ ownCardTrialRemaining: 0, fullVersion: false, printedBalance: 0 })
    const done = html(createElement(OrderedTab, { state, billing, backStamp: null, recipientLabel: null, onHome: () => {}, t, language: 'ru' }))
    expect(done).toContain('data-testid="ordered_done"')
    expect(done).toContain('data-testid="ordered_lab_badge"')
  })
})

describe('counter sheet and Home pill', () => {
  it('the promo field is always open; packs 1/3/5; no gift-a-card row', () => {
    for (const language of languages) {
      const out = html(createElement(PrintedCounterContent, { billing: new LocalLabPostcardBilling(memory()), t: tr(language), language }))
      expect(out).toMatch(/<input[^>]*data-testid="counter_promo_field"/)
      expect(out).not.toContain('<details')
      for (const n of [1, 3, 5]) expect(out).toContain(`data-testid="counter_pack_${n}"`)
      expect(out.toLowerCase()).not.toMatch(/gift|подар|подарув/)
      expect(out).toContain('counter_lab_note')
    }
  })

  it('the pill shows the balance even at 0', () => {
    const out = html(createElement(PrintedPostcardPill, { balance: 0, onClick: () => {}, t: tr('en') }))
    expect(out).toContain('data-testid="home_printed_pill"')
    expect(out).toContain('>0<')
  })

  it('Home carries the pill and nothing else of the feature (no banner, no trial text)', () => {
    const app = readFileSync(new URL('../src/ui/App.tsx', import.meta.url), 'utf8')
    const home = app.slice(app.indexOf('function Home('), app.indexOf('export function Scan('))
    expect(home).toContain('<PrintedPostcardPill')
    expect(home).not.toMatch(/orderedTrial|OwnTrialLine|SentTrialFooter|ownCardTrial|gift/i)
  })

  it('the settings lab offers the five QA rows', () => {
    const billing = new LocalLabPostcardBilling(memory())
    const out = html(createElement(BillingLabSection, { billing, t: tr('en') }))
    for (const tag of ['trial_reset', 'trial_zero', 'full_toggle', 'balance_zero', 'promos_reset']) expect(out).toContain(`settings_lab_${tag}`)
  })
})

describe('ordered i18n parity', () => {
  const keys = messageKeys.filter((k) => k.startsWith('ordered'))
  const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

  it('every ordered key exists in every language with the same placeholders', () => {
    expect(keys.length).toBeGreaterThan(100)
    for (const language of languages) for (const key of keys) {
      expect(catalog[language][key].length, `${language}:${key}`).toBeGreaterThan(0)
      expect(holes(catalog[language][key]), `${language}:${key}`).toEqual(holes(catalog.en[key]))
    }
  })

  it('plural keys resolve for every count in every language', () => {
    for (const language of languages) for (const n of [0, 1, 2, 5, 11, 21, 22]) {
      expect(messageKeys).toContain(pluralKey(language, 'orderedPostcards', n))
    }
    expect(catalog.ru[pluralKey('ru', 'orderedPostcards', 2)]).toBe('{n} открытки')
  })
})
