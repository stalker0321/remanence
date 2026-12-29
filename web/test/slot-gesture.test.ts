import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/** The handlers of the last slider drawn: they run without a DOM. */
const drawn = vi.hoisted(() => ({ slider: null as Record<string, unknown> | null }))
vi.mock('react/jsx-dev-runtime', async (original) => {
  const real = await original<{ jsxDEV: (...args: unknown[]) => unknown }>()
  return { ...real, jsxDEV: (type: unknown, props: Record<string, unknown>, ...rest: unknown[]) => {
    if (props['data-testid'] === 'slot-zoom') drawn.slider = props
    return real.jsxDEV(type, props, ...rest)
  } }
})

import { FRAMING_ZOOM_MAX } from '../src/collage/framing'
import type { Scene } from '../src/collage/prepare'
import { SlotEditor } from '../src/collage/SlotEditor'
import { HOLD_MS, SlotPress, canSwap, entersDetent, liftScale, railOfZoom, tapAction, zoomOfRail, type Point } from '../src/collage/slotGesture'
import { ZoomSlider, placeThumb } from '../src/collage/ZoomSlider'

describe('a tap', () => {
  it('opens a photo, moves on to another one without a swap, and lets go anywhere else', () => {
    expect(tapAction(-1, 1)).toBe('open')
    expect(tapAction(1, 2)).toBe('open')
    expect(tapAction(1, 1)).toBe('close')
    expect(tapAction(1, -1)).toBe('close')
    expect(tapAction(-1, -1)).toBe('none')
  })
})

describe('a hold', () => {
  /** Slots 0, 1 and 2 stand side by side, 100 wide; past them is paper. */
  const at = (slot: number): Point => ({ x: slot * 100 + 50, y: 50 })
  const outside: Point = { x: 900, y: 50 }
  let felt: string[]
  const press = (video: number | null = null) => new SlotPress({
    hit: ({ x }) => (x < 300 ? Math.floor(x / 100) : -1), video: () => video,
    onLift: (index) => felt.push(`lift ${index}`), onOver: (index) => felt.push(`over ${index}`), onVideo: () => felt.push('video'),
  })
  beforeEach(() => { felt = []; vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('lifts the photo, says once which one it is over, and trades the two on release', () => {
    const hand = press()
    hand.begin(at(0))
    vi.advanceTimersByTime(HOLD_MS - 1)
    expect(hand.carried).toBe(-1)
    vi.advanceTimersByTime(1)
    expect(hand.carried).toBe(0)
    hand.move({ x: 90, y: 50 }, 40)
    hand.move(at(1), 60)
    hand.move({ x: 160, y: 60 }, 14)
    hand.move(at(2), 90)
    expect(felt).toEqual(['lift 0', 'over 1', 'over 2'])
    expect(hand.end(false)).toEqual({ kind: 'swap', from: 0, to: 2 })
    expect(hand.carried).toBe(-1)
  })

  it('shows the photo a little larger, but a big one small enough to see where it goes', () => {
    expect(liftScale(117, 120)).toBe(1.05)
    expect(liftScale(342, 248) * 342).toBeCloseTo(165)
  })

  it('goes back when it is let go over nothing, over itself, or cancelled', () => {
    for (const [last, cancelled] of [[outside, false], [at(0), false], [at(1), true]] as const) {
      const hand = press()
      hand.begin(at(0))
      vi.advanceTimersByTime(HOLD_MS)
      hand.move(at(1), 100)
      hand.move(last, 100)
      expect(hand.end(cancelled)).toEqual({ kind: 'return', from: 0 })
    }
  })

  it('never happens for a quick tap, a pan, a pinch or empty paper', () => {
    const tap = press()
    tap.begin(at(1))
    vi.advanceTimersByTime(120)
    expect(tap.end(false)).toEqual({ kind: 'tap', index: 1 })
    const pan = press()
    pan.begin(at(1))
    pan.move({ x: 170, y: 50 }, 20)
    const pinch = press()
    pinch.begin(at(1))
    pinch.pinch()
    const paper = press()
    paper.begin(outside)
    vi.advanceTimersByTime(HOLD_MS * 3)
    expect(felt).toEqual([])
    expect(pan.end(false)).toEqual({ kind: 'moved' })
    expect(paper.end(false)).toEqual({ kind: 'tap', index: -1 })
  })

  it('leaves the video in its square: it neither comes off nor takes a photo', () => {
    const held = press(1)
    held.begin(at(1))
    vi.advanceTimersByTime(HOLD_MS)
    expect(held.carried).toBe(-1)
    expect(felt).toEqual(['video'])
    felt = []
    const over = press(1)
    over.begin(at(0))
    vi.advanceTimersByTime(HOLD_MS)
    over.move(at(1), 100)
    over.move({ x: 155, y: 50 }, 5)
    expect(felt).toEqual(['lift 0', 'video'])
    expect(over.end(false)).toEqual({ kind: 'return', from: 0 })
    expect([canSwap(0, 2, 1), canSwap(0, 1, 1), canSwap(1, 0, 1), canSwap(0, 0, null), canSwap(0, -1, null)]).toEqual([true, false, false, false, false])
  })
})

describe('the zoom slider', () => {
  const draw = (open: boolean, zoom = 1) => {
    const set: number[] = []
    const notches: number[] = []
    let now = zoom
    let ended = 0
    const html = renderToStaticMarkup(createElement(ZoomSlider, {
      open, label: 'zoom', rail: null, zoom: () => now, onZoom: (z: number) => { now = z; set.push(z) },
      onDetent: () => notches.push(now), onEnd: () => { ended++ },
    }))
    const track = { getBoundingClientRect: () => ({ bottom: 300, height: 200 }) }
    const send = (name: string, clientY: number) => (drawn.slider![name] as (event: unknown) => void)({
      pointerId: 1, clientY, stopPropagation() {}, currentTarget: { querySelector: () => track, setPointerCapture() {} },
    })
    return { html, set, notches, send, ended: () => ended }
  }

  it('runs from 1× at the bottom to the most a frame allows, with a notch at 1×', () => {
    expect([railOfZoom(1), railOfZoom(2), railOfZoom(FRAMING_ZOOM_MAX), railOfZoom(3.1)]).toEqual([0, 0.5, 1, 1])
    expect([zoomOfRail(-1), zoomOfRail(0), zoomOfRail(0.02), zoomOfRail(0.5), zoomOfRail(4)]).toEqual([1, 1, 1, 2, FRAMING_ZOOM_MAX])
    expect([entersDetent(1.4, 1), entersDetent(1, 1), entersDetent(1.4, 1.2)]).toEqual([true, false, false])
  })

  it('is only there while a photo is open', () => {
    expect(draw(false).html).toMatch(/inert/)
    expect(draw(false).html).not.toContain('data-open')
    expect(draw(true).html).toContain('data-open="true"')
    expect(draw(true).html).not.toMatch(/inert/)
    // Closed, it takes nothing.
    const closed = draw(false)
    closed.send('onPointerDown', 150)
    closed.send('onPointerMove', 120)
    expect(closed.set).toEqual([])
    const scene = { grammarId: 'g', styleId: 's', photos: [{ contentId: 'a', destination: { x: 0, y: 0, width: 100, height: 100 } }] } as unknown as Scene
    const editor = renderToStaticMarkup(createElement(SlotEditor, {
      scene, images: new Map(), sources: new Map(), framings: new Map(), video: null,
      copy: { tap: '', move: '', swap: '', video: '', slot: () => '', zoom: 'zoom' }, onFraming() {}, onSwap() {}, onHint() {},
    }))
    expect(editor).toMatch(/data-testid="slot-zoom"[^>]*inert/)
  })

  it('follows the finger, holds the thumb where it was taken, and notches once on the way back', () => {
    const slider = draw(true, 2)
    // Taken 10px under the thumb (which stands at 200): the photo does not jump.
    slider.send('onPointerDown', 210)
    expect(slider.set).toEqual([])
    slider.send('onPointerMove', 160)
    expect(slider.set).toEqual([2.5])
    slider.send('onPointerMove', 309)
    slider.send('onPointerMove', 330)
    expect(slider.set).toEqual([2.5, 1])
    expect(slider.notches).toEqual([1])
    slider.send('onPointerUp', 330)
    expect(slider.ended()).toBe(1)
    // Far from the thumb the rail is tapped, not dragged.
    const tapped = draw(true, 1)
    tapped.send('onPointerDown', 100)
    expect(tapped.set).toEqual([FRAMING_ZOOM_MAX])
  })

  it('shows a pinch or a wheel at once', () => {
    const style = new Map<string, string>()
    const attributes = new Map<string, string>()
    const rail = { style: { setProperty: (k: string, v: string) => style.set(k, v) }, setAttribute: (k: string, v: string) => attributes.set(k, v) } as unknown as HTMLElement
    placeThumb(rail, 1.5, railOfZoom(1.5))
    expect(style.get('--zoom')).toBe('0.2500')
    expect(attributes.get('aria-valuenow')).toBe('1.50')
    placeThumb(null, 2, 0.5)
  })
})

describe('the wiring on the card', () => {
  const read = (file: string) => readFileSync(new URL(`../src/${file}`, import.meta.url), 'utf8')
  it('lets go of the photo when the card turns or another control is pressed', () => {
    expect(read('collage/CreatorComposer.tsx')).toMatch(/<SlotEditor[\s\S]+?away=\{showBack\}/)
    expect(read('collage/SlotEditor.tsx')).toMatch(/if \(away\) close\(\)/)
    expect(read('collage/SlotEditor.tsx')).toMatch(/document\.addEventListener\('click', outside, true\)/)
  })
})
