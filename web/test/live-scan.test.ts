// The live viewfinder: corners followed from frame to frame, the opening that
// starts on those corners, and the one rule that matters most: a postcard opens
// without the shutter only after two pictures in a row gave the same answer.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { liftedCorners, LIFT_HOLD_MS, LIFT_MS, restBox } from '../src/scan/live/LiftedCard'
import { bracketPath, glide } from '../src/scan/live/LiveBrackets'
import { CARRY_MS, carriedCard, carryCard, carryOffset, dropCarried } from '../src/scan/live/carry'
import { LiveScan, liveTier, MAX_TRIES, type LiveFrame, type LiveMatch } from '../src/scan/live/liveScan'
import { MatchGate, MIN_APART_MS } from '../src/scan/live/matchGate'
import { alignTo, homography, isPostcardAspect, largestShift, matrix3dFromQuad, rectQuad, trueAspect, uprightQuad, type Pt, type Quad } from '../src/scan/live/quad'
import { LOST_FRAMES, QuadTracker, STEADY_MS } from '../src/scan/live/quadTracker'
import { settledRecognition } from '../src/scan/grant'

const W = 960, H = 1280
const card = rectQuad(230, 285, 500, 710)
const moved = (quad: Quad, dx: number, dy = 0): Quad => quad.map((p) => ({ x: p.x + dx, y: p.y + dy })) as unknown as Quad

/** A flat `width` x `height` card turned about both axes, seen by a phone camera. */
function photographed(width: number, height: number, pitch: number, yaw: number, away = 3): Quad {
  const f = 0.78 * H, rad = Math.PI / 180
  const see = (x: number, y: number): Pt => {
    const x1 = x * Math.cos(yaw * rad), z1 = -x * Math.sin(yaw * rad)
    const y2 = y * Math.cos(pitch * rad) - z1 * Math.sin(pitch * rad), z2 = y * Math.sin(pitch * rad) + z1 * Math.cos(pitch * rad)
    return { x: W / 2 + f * x1 / (away + z2), y: H / 2 + f * y2 / (away + z2) }
  }
  return [see(-width / 2, -height / 2), see(width / 2, -height / 2), see(width / 2, height / 2), see(-width / 2, height / 2)]
}

describe('card geometry', () => {
  it.each([[0, 0], [25, 0], [35, 10], [40, -20], [-30, 25]])('knows an A6 card tilted by %i and %i degrees', (pitch, yaw) => {
    const aspect = trueAspect(photographed(1.05, 1.48, pitch, yaw), W, H)
    expect(aspect).toBeCloseTo(1.05 / 1.48, 2)
    expect(isPostcardAspect(aspect)).toBe(true)
  })

  it('refuses a square and a strip', () => {
    expect(isPostcardAspect(1)).toBe(false)
    expect(isPostcardAspect(3)).toBe(false)
    expect(isPostcardAspect(NaN)).toBe(false)
  })

  it('keeps each corner on its corner when the numbering turns', () => {
    const turned: Quad = [card[1], card[2], card[3], card[0]]
    expect(alignTo(card, turned)).toEqual(card)
  })

  it('lays an element exactly on the photographed corners', () => {
    const quad = photographed(1.05, 1.48, 35, 12)
    const m = homography(300, 420, quad)!
    const at = (x: number, y: number): Pt => {
      const w = m[6]! * x + m[7]! * y + 1
      return { x: (m[0]! * x + m[1]! * y + m[2]!) / w, y: (m[3]! * x + m[4]! * y + m[5]!) / w }
    }
    expect(largestShift([at(0, 0), at(300, 0), at(300, 420), at(0, 420)], quad)).toBeLessThan(1e-6)
    expect(matrix3dFromQuad(300, 420, quad)).toMatch(/^matrix3d\((?:[^,]+,){15}1\)$/)
    expect(matrix3dFromQuad(300, 420, [quad[0], quad[0], quad[0], quad[0]])).toBeNull()
  })
})

describe('following the card', () => {
  it('locks on the second frame and is steady only after lying still', () => {
    const tracker = new QuadTracker()
    expect(tracker.update(card, W, H, 0)).toMatchObject({ locked: false, steady: false })
    expect(tracker.update(card, W, H, 200)).toMatchObject({ locked: true, steady: false })
    expect(tracker.update(card, W, H, STEADY_MS)).toMatchObject({ steady: true })
  })

  it('averages the localizer noise and bridges a missed frame', () => {
    const tracker = new QuadTracker()
    tracker.update(card, W, H, 0)
    const next = tracker.update(moved(card, 8), W, H, 100)!
    expect(next.quad[0].x).toBeGreaterThan(card[0].x)
    expect(next.quad[0].x).toBeLessThan(card[0].x + 8)
    expect(tracker.update(null, W, H, 200)).toMatchObject({ locked: true, steady: false })
    for (let i = 2; i < LOST_FRAMES; i++) tracker.update(null, W, H, 300)
    expect(tracker.update(null, W, H, 400)).toBeNull()
  })

  it('starts over on another card and is never steady while it moves', () => {
    const tracker = new QuadTracker()
    tracker.update(card, W, H, 0)
    tracker.update(card, W, H, 300)
    expect(tracker.update(moved(card, 260), W, H, 600)).toMatchObject({ locked: false, steady: false })
    let x = 0
    for (let t = 900; t < 3000; t += 300) expect(tracker.update(moved(card, x += 60), W, H, t)!.steady).toBe(false)
  })

  it('does not read a card that is cut off or far away', () => {
    for (const quad of [rectQuad(0, 285, 500, 710), rectQuad(400, 560, 150, 210)]) {
      const tracker = new QuadTracker()
      tracker.update(quad, W, H, 0)
      expect(tracker.update(quad, W, H, 1000)).toMatchObject({ locked: true, steady: false })
    }
  })

  it('moves the brackets towards the card without a jump', () => {
    const rest = rectQuad(100, 100, 760, 1080)
    const first = glide(rest, card, 16), later = glide(rest, card, 1000)
    expect(largestShift(rest, first)).toBeGreaterThan(0)
    expect(largestShift(rest, first)).toBeLessThan(largestShift(rest, card) / 2)
    expect(largestShift(later, card)).toBeLessThan(1)
    expect(bracketPath(card).match(/M/g)).toHaveLength(4)
  })
})

describe('two answers in a row', () => {
  it('passes only the same postcard twice, apart in time, and only once', () => {
    const gate = new MatchGate()
    expect(gate.offer('a', 0)).toBe(false)
    expect(gate.offer('a', MIN_APART_MS - 1)).toBe(false)
    expect(gate.offer('a', MIN_APART_MS)).toBe(true)
    expect(gate.offer('a', 2 * MIN_APART_MS)).toBe(false)
  })

  it('starts over after another answer or none', () => {
    const gate = new MatchGate()
    const answers = ['a', 'b', 'a', null, 'a', 'b', 'b']
    expect(answers.map((answer, i) => gate.offer(answer, i * 1000))).toEqual([false, false, false, false, false, false, true])
  })
})

describe('scanning without the shutter', () => {
  type Found = { id: string }
  /** Runs the loop on a clock of its own; every wait advances it. */
  function scanner(options: { frames?: (t: number) => Quad | null; answers?: (LiveMatch<Found> | null)[]; cost?: number; ready?: () => boolean; until?: number }) {
    let t = 0
    const recognised: number[] = [], confirmed: Found[] = []
    const answers = [...options.answers ?? []]
    let finish: () => void
    const done = new Promise<void>((resolve) => { finish = resolve })
    const scan: LiveScan<Found> = new LiveScan<Found>({
      async detect(): Promise<LiveFrame> { t += options.cost ?? 40; return { quad: options.frames ? options.frames(t) : card, width: W, height: H } },
      async recognise() { recognised.push(t); t += 200; return answers.length ? answers.shift()! : null },
      ready: options.ready ?? (() => true),
      track: () => undefined,
      confirmed: (found) => { confirmed.push(found); finish() },
      now: () => t,
      async wait(ms) { t += ms; if (t > (options.until ?? 30_000)) { scan.stop(); finish() } },
    })
    return { scan, recognised, confirmed, done, run: async () => { scan.start(); await done } }
  }
  const match = (id: string): LiveMatch<Found> => ({ answer: id, found: { id } })

  it('opens after two identical matches', async () => {
    const s = scanner({ answers: [match('a'), match('a')] })
    await s.run()
    expect(s.confirmed).toEqual([{ id: 'a' }])
    expect(s.recognised).toHaveLength(2)
    expect(s.recognised[1]! - s.recognised[0]!).toBeGreaterThanOrEqual(MIN_APART_MS)
    expect(s.scan.running).toBe(false)
  })

  it('never opens on one match, on alternating matches or on a match lost in between', async () => {
    for (const answers of [[match('a')], [match('a'), match('b'), match('a'), match('b')], [match('a'), null, match('a'), null]]) {
      const s = scanner({ answers })
      await s.run()
      expect(s.confirmed).toEqual([])
    }
  })

  it('does not carry the first match over to a card shown later', async () => {
    let gone = false
    const s = scanner({ answers: [match('a'), match('a')], frames: (t) => (s.recognised.length === 1 && !gone && t < 6000 ? null : card) })
    s.done.then(() => { gone = true })
    await s.run()
    // Once the card left, the count began again: the second answer is a first one.
    expect(s.confirmed).toEqual([])
  })

  it('a stop during recognition makes its answer worthless', async () => {
    let answer!: (value: LiveMatch<Found>) => void
    const confirmed = vi.fn()
    let t = 0
    let asked = 0
    const scan = new LiveScan<Found>({
      detect: async () => ({ quad: card, width: W, height: H }),
      recognise: () => { asked += 1; return asked === 1 ? Promise.resolve(match('a')) : new Promise((resolve) => { answer = resolve }) },
      ready: () => true, track: () => undefined, confirmed, now: () => (t += 10), wait: async (ms) => { t += ms },
    })
    scan.start()
    await vi.waitFor(() => expect(asked).toBe(2))
    scan.stop()
    answer(match('a'))
    await new Promise((resolve) => setTimeout(resolve, 5))
    expect(confirmed).not.toHaveBeenCalled()
  })

  it('leaves an unknown card, a slow phone and an unprepared list to the shutter', async () => {
    const unknown = scanner({})
    await unknown.run()
    expect(unknown.recognised).toHaveLength(MAX_TRIES)
    const slow = scanner({ cost: 500, answers: [match('a'), match('a')] })
    await slow.run()
    expect(slow.recognised).toHaveLength(0)
    const unready = scanner({ ready: () => false, answers: [match('a'), match('a')] })
    await unready.run()
    expect(unready.recognised).toHaveLength(0)
    expect([liveTier([90, 100, 900]), liveTier([200, 200, 90]), liveTier([500, 400, 90])]).toEqual(['full', 'slow', 'manual'])
  })

  it('opens exactly what was confirmed, without matching again', async () => {
    const result = { kind: 'one', capsuleId: 'a' } as const
    expect(await settledRecognition(result).match(null as never, null as never)).toBe(result)
  })
})

describe('from the corners to the opening', () => {
  const picture = { left: 0, top: 80, width: 390, height: 520 }, guide = { left: 45, top: 120, width: 300, height: 450 }
  const quad = photographed(1.05, 1.48, 30, 10).map((p) => ({ x: p.x / W, y: p.y / H })) as unknown as Quad

  it('starts exactly on the photographed corners and ends upright', () => {
    const rest = restBox(guide, { width: 908, height: 1280 })
    const lying = quad.map((p) => ({ x: picture.left + p.x * picture.width, y: picture.top + p.y * picture.height }))
    expect(liftedCorners({ quad }, picture, rest, 0)).toEqual(lying)
    expect(liftedCorners({ quad }, picture, rest, LIFT_HOLD_MS)).toEqual(lying)
    expect(largestShift(liftedCorners({ quad }, picture, rest, LIFT_HOLD_MS + LIFT_MS), rectQuad(rest.left, rest.top, rest.width, rest.height))).toBeLessThan(1e-9)
    expect(rest.width / rest.height).toBeCloseTo(908 / 1280, 6)
  })

  it('stands a landscape card up', () => {
    const flat = rectQuad(0, 0, 148, 105)
    expect(uprightQuad(flat, 148 / 105)).toEqual([flat[3], flat[0], flat[1], flat[2]])
    expect(uprightQuad(card, 0.7)).toBe(card)
  })

  it('carries the card into the opening from where the scan left it', () => {
    const from = { left: 60, top: 150, width: 260, height: 366 }, to = { left: 20, top: 90, width: 350, height: 500 }
    const start = carryOffset(from, to, 0)
    expect(to.width * start.scaleX).toBeCloseTo(from.width, 6)
    expect(to.left + to.width / 2 + start.dx).toBeCloseTo(from.left + from.width / 2, 6)
    const end = carryOffset(from, to, CARRY_MS)
    expect([end.dx + 0, end.dy + 0, end.scaleX, end.scaleY]).toEqual([0, 0, 1, 1])
  })

  afterEach(() => { vi.restoreAllMocks(); dropCarried() })
  it('keeps one photographed card and revokes it when it is done', () => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    const first = { url: 'blob:a', rect: () => null }, second = { url: 'blob:b', rect: () => null }
    carryCard(first)
    carryCard(second)
    expect(revoke).toHaveBeenCalledWith('blob:a')
    dropCarried(first)
    expect(carriedCard()).toBe(second)
    dropCarried(second)
    expect(revoke).toHaveBeenLastCalledWith('blob:b')
    expect(carriedCard()).toBeNull()
  })
})
