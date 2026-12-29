import { MatchGate, MIN_APART_MS } from './matchGate'
import { QuadTracker, type TrackedQuad } from './quadTracker'
import type { Quad } from './quad'

export interface LiveFrame { quad: Quad | null; width: number; height: number }

/** What one still matched on its own. `answer` names it: equal answers mean the same postcard. */
export interface LiveMatch<Found> { answer: string; found: Found }

export interface LiveScanPorts<Found> {
  /** The card in the current camera frame; null while no frame can be read. */
  detect(): Promise<LiveFrame | null>
  /** Takes its own still and matches it strictly; null when it matched nothing or matching is not ready. */
  recognise(): Promise<LiveMatch<Found> | null>
  /** True while postcards are ready to be matched against. */
  ready(): boolean
  track(card: TrackedQuad | null): void
  confirmed(found: Found): void
  now(): number
  wait(ms: number): Promise<void>
}

/** Localizer time per frame decides how much this phone does by itself. */
export type LiveTier = 'full' | 'slow' | 'manual'
export const FULL_MS = 150
export const SLOW_MS = 350
const PERIOD_MS: Readonly<Record<LiveTier, number>> = { full: 280, slow: 1000, manual: 1500 }
const WARM_FRAMES = 3
/** Searching without a card, the camera is read half as often. */
const IDLE_AFTER = 8
const RETRY_MS = 700
/** A card that keeps failing is left to the shutter until another one, or a new look at it, appears. */
export const MAX_TRIES = 6

export function liveTier(times: readonly number[]): LiveTier {
  const sorted = [...times].sort((a, b) => a - b)
  const middle = sorted[Math.floor(sorted.length / 2)] ?? Infinity
  return middle <= FULL_MS ? 'full' : middle <= SLOW_MS ? 'slow' : 'manual'
}

/**
 * The viewfinder's loop: finds the card, keeps the brackets on it and, when it
 * lies still, matches it without the shutter. One step at a time, so frames
 * never queue. `stop` is final for everything under way: a late answer after
 * the shutter, a hidden page or a closed camera opens nothing.
 */
export class LiveScan<Found> {
  readonly #ports: LiveScanPorts<Found>
  readonly #tracker = new QuadTracker()
  readonly #gate = new MatchGate()
  #run = 0
  #running = false
  #times: number[] = []
  #tier: LiveTier | null = null

  constructor(ports: LiveScanPorts<Found>) { this.#ports = ports }

  get running(): boolean { return this.#running }

  start(): void {
    if (this.#running) return
    this.#running = true
    void this.#loop(++this.#run)
  }

  stop(): void {
    this.#run += 1
    this.#running = false
    this.#tracker.reset()
    this.#gate.reset()
  }

  async #loop(run: number): Promise<void> {
    const { detect, recognise, ready, track, confirmed, now, wait } = this.#ports
    const live = () => this.#run === run
    let tries = 0
    let nextTry = 0
    let empty = 0
    let warm = this.#tier !== null
    while (live()) {
      const began = now()
      let frame: LiveFrame | null = null
      try { frame = await detect() } catch { /* The shutter still works; the next frame may too. */ }
      if (!live()) return
      if (frame !== null) {
        // The first run compiles the model and says nothing about the phone.
        if (!warm) warm = true
        else if (this.#tier === null) {
          this.#times.push(now() - began)
          if (this.#times.length >= WARM_FRAMES) this.#tier = liveTier(this.#times)
        }
      }
      const card = frame === null ? null : this.#tracker.update(frame.quad, frame.width, frame.height, now())
      empty = card === null ? empty + 1 : 0
      if (card === null) { tries = 0; this.#gate.reset() }
      track(card)
      if (card?.steady && this.#tier !== null && this.#tier !== 'manual' && tries < MAX_TRIES && now() >= nextTry && ready()) {
        const takenAt = now()
        let match: LiveMatch<Found> | null = null
        try { match = await recognise() } catch { /* A blurred still is just no answer. */ }
        if (!live()) return
        if (this.#gate.offer(match?.answer ?? null, takenAt) && match !== null) {
          this.stop()
          confirmed(match.found)
          return
        }
        // A first answer is checked at once, a miss waits for a better picture.
        if (match === null) { tries += 1; nextTry = now() + RETRY_MS } else nextTry = takenAt + MIN_APART_MS
      }
      const period = PERIOD_MS[this.#tier ?? 'full'] * (empty >= IDLE_AFTER ? 2 : 1)
      await wait(Math.max(30, period - (now() - began)))
    }
  }
}
