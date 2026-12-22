import { afterEach, describe, expect, it, vi } from 'vitest'
import { dissolve, endDissolve } from '../src/ui/dissolve'
import { OrderedPostcardState } from '../src/ordered/orderedState'
import { readyCatalog } from '../src/ordered/coverArt'

function browser({ reduced = false, hidden = false } = {}) {
  const steps: (() => void)[] = []
  const skipTransition = vi.fn()
  const startViewTransition = vi.fn((update: () => void) => {
    steps.push(update)
    return { ready: Promise.reject(new Error('skipped')), finished: new Promise(() => {}), skipTransition }
  })
  vi.stubGlobal('document', { startViewTransition, visibilityState: hidden ? 'hidden' : 'visible' })
  vi.stubGlobal('window', { matchMedia: () => ({ matches: reduced }) })
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => { run(); return 1 })
  return { startViewTransition, skipTransition, frame: () => steps.splice(0).forEach((run) => run()) }
}
afterEach(() => { endDissolve(); vi.unstubAllGlobals() })

describe('dissolve', () => {
  it('changes the screen inside one view transition, then settles', () => {
    const page = browser()
    const order: string[] = []
    dissolve(() => { order.push('update'); dissolve(() => order.push('nested')) }, () => order.push('settle'))
    expect(order).toEqual([])
    page.frame()
    expect(order).toEqual(['update', 'nested', 'settle'])
    expect(page.startViewTransition).toHaveBeenCalledTimes(1)
  })
  it('is immediate with reduced motion, in a hidden page and without support', () => {
    for (const make of [() => browser({ reduced: true }), () => browser({ hidden: true }), () => vi.stubGlobal('document', { visibilityState: 'visible' })]) {
      make()
      const update = vi.fn()
      dissolve(update)
      expect(update).toHaveBeenCalledTimes(1)
    }
  })
  it('drops the old picture at once when the session ends', () => {
    const page = browser()
    dissolve(() => {})
    endDissolve()
    expect(page.skipTransition).toHaveBeenCalledTimes(1)
    endDissolve()
    expect(page.skipTransition).toHaveBeenCalledTimes(1)
  })
})

describe('ordered postcard screens', () => {
  it('turns between tabs and stages, and tells everything else at once', () => {
    const turns: string[] = []
    const state: OrderedPostcardState = new OrderedPostcardState((tell) => { turns.push(state.getSnapshot().stage); tell() })
    const heard = vi.fn()
    state.subscribe(heard)
    state.setPrompt('a sea')
    state.openSheet()
    expect(turns).toHaveLength(0)
    state.setMode('order')
    state.choose(readyCatalog()[0]!)
    state.toAddress()
    state.setAddress({ name: 'Ada' })
    state.back()
    expect(turns).toEqual(['preview', 'preview', 'address', 'preview'])
    expect(heard).toHaveBeenCalledTimes(7)
  })
})
