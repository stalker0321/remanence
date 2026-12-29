import { alignTo, largestShift, lerpQuad, longestSide, quadCentre, type Quad } from './quad'

/** One card followed from frame to frame. Corners are in the pixels of the camera frame. */
export interface TrackedQuad {
  readonly quad: Quad
  /** Seen in enough frames for the brackets to leave the guide and hold it. */
  readonly locked: boolean
  /** Lying still, whole, centred and large enough to be read without the shutter. */
  readonly steady: boolean
}

/** Shares of the card's longest side. Same numbers as Android's `CardQuadTracker`. */
export const SAME_CARD_SHIFT = 0.25
export const STILL_SHIFT = 0.035
export const STEADY_MS = 350
export const LOCK_FRAMES = 2
export const LOST_FRAMES = 3
/** The card's longest side over the frame's: a card lying across an upright frame counts the same. */
export const MIN_LONG_SIDE = 0.38
const EDGE = 0.01
const OFF_CENTRE = 0.2

/**
 * Follows the localizer's corners: jitter is averaged away, a moving card is
 * followed at once, a frame or two without a card is bridged, and another card
 * starts over.
 */
export class QuadTracker {
  #quad: Quad | null = null
  #frames = 0
  #misses = 0
  #stillSince = 0

  update(found: Quad | null, width: number, height: number, now: number): TrackedQuad | null {
    if (found === null) {
      if (this.#quad === null) return null
      this.#misses += 1
      this.#stillSince = now
      if (this.#misses >= LOST_FRAMES) { this.reset(); return null }
      return { quad: this.#quad, locked: this.#frames >= LOCK_FRAMES, steady: false }
    }
    this.#misses = 0
    const previous = this.#quad
    const next = previous === null ? found : alignTo(previous, found)
    const shift = previous === null ? Infinity : largestShift(previous, next) / Math.max(1, longestSide(next))
    if (previous === null || shift > SAME_CARD_SHIFT) {
      this.#quad = next
      this.#frames = 1
      this.#stillSince = now
    } else {
      // Small differences are the localizer's noise, large ones the hand.
      this.#quad = lerpQuad(previous, next, Math.min(1, Math.max(0.35, shift / 0.08)))
      this.#frames += 1
      if (shift > STILL_SHIFT) this.#stillSince = now
    }
    const quad = this.#quad!
    const locked = this.#frames >= LOCK_FRAMES
    return { quad, locked, steady: locked && now - this.#stillSince >= STEADY_MS && readable(quad, width, height) }
  }

  reset(): void {
    this.#quad = null
    this.#frames = 0
    this.#misses = 0
  }
}

/** Whole in the frame, near its middle, and large enough. */
export function readable(quad: Quad, width: number, height: number): boolean {
  const centre = quadCentre(quad)
  return longestSide(quad) >= MIN_LONG_SIDE * Math.max(width, height)
    && quad.every((p) => p.x >= EDGE * width && p.x <= (1 - EDGE) * width && p.y >= EDGE * height && p.y <= (1 - EDGE) * height)
    && Math.abs(centre.x / width - 0.5) <= OFF_CENTRE && Math.abs(centre.y / height - 0.5) <= OFF_CENTRE
}
