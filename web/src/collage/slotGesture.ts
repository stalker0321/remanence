import { FRAMING_ZOOM_MAX } from './framing'

/**
 * What a hand does to the photos on the card, without a canvas or a DOM. A tap
 * chooses the photo to frame, a hold lifts it off the card, and only a lifted
 * photo dropped on another trades places with it. Android `SlotGesture.kt` is
 * the same rules.
 */

/** A press this long, kept still, lifts the photo. */
export const HOLD_MS = 290
/** A press that travels less is a tap (card units, along the whole path). */
export const TAP_SLOP = 5
/** A press that has gone further than this from where it began is a drag, never a hold. */
export const HOLD_SLOP = 8
/** How long a dropped photo takes to land. */
export const LAND_MS = 180

/** A lifted photo is a little larger than in its frame, but never so large that it hides where it is going (card units). */
export function liftScale(width: number, height: number): number {
  return Math.min(1.05, 165 / Math.max(width, height))
}

export interface Point { x: number; y: number }

/** What a tap on slot `hit` does while slot `at` is open (-1: none). It never swaps. */
export function tapAction(at: number, hit: number): 'open' | 'close' | 'none' {
  if (hit < 0 || hit === at) return at < 0 ? 'none' : 'close'
  return 'open'
}

/** Two photos may trade places; the video square lives only in its own. */
export function canSwap(from: number, to: number, video: number | null): boolean {
  return from >= 0 && to >= 0 && from !== to && from !== video && to !== video
}

// ── The zoom slider ───────────────────────────────────────────────────────

/** Near its lower end the slider lets go only at exactly 1. */
export const ZOOM_DETENT = 0.06

/** Where the thumb stands for a zoom: 0 at the bottom (1×), 1 at the top (the most a frame allows). */
export function railOfZoom(z: number): number {
  return Math.min(1, Math.max(0, (z - 1) / (FRAMING_ZOOM_MAX - 1)))
}

/** The zoom at a place on the rail, caught by the notch at 1×. */
export function zoomOfRail(place: number): number {
  const z = 1 + Math.min(1, Math.max(0, place)) * (FRAMING_ZOOM_MAX - 1)
  return z < 1 + ZOOM_DETENT ? 1 : z
}

/** The notch is felt on the way in, once. */
export function entersDetent(before: number, after: number): boolean {
  return before > 1 && after === 1
}

// ── The press ─────────────────────────────────────────────────────────────

export interface PressHooks {
  /** The slot under a card point, or -1. */
  hit: (point: Point) => number
  video: () => number | null
  /** The hold is over: the photo comes off the card. */
  onLift: (index: number) => void
  /** The lifted photo is over another one it can trade with, or over none (-1). */
  onOver: (index: number) => void
  /** The video square was held, or a photo was held over it. */
  onVideo: () => void
}

export type PressEnd =
  | { kind: 'tap'; index: number }
  | { kind: 'swap'; from: number; to: number }
  /** Lifted and let go anywhere else. */
  | { kind: 'return'; from: number }
  /** A pan, a pinch or a cancelled touch. */
  | { kind: 'moved' }

/** One press from the first finger down to the last one up. */
export class SlotPress {
  private origin: Point = { x: 0, y: 0 }
  private timer: ReturnType<typeof setTimeout> | undefined
  private start = -1
  private travelled = 0
  private lifted = -1
  private target = -1
  private onVideo = false

  constructor(private readonly hooks: PressHooks) {}

  get moved(): number { return this.travelled }
  /** The lifted photo, or -1. */
  get carried(): number { return this.lifted }
  /** The photo it would trade with, or -1. */
  get over(): number { return this.target }

  begin(point: Point): void {
    this.cancel()
    this.origin = point
    this.start = this.hooks.hit(point)
    if (this.start >= 0) this.timer = setTimeout(() => this.hold(), HOLD_MS)
  }

  /** A second finger means a pinch. */
  pinch(): void { clearTimeout(this.timer) }

  /** `step` is how far the finger went since the last call. */
  move(point: Point, step: number): void {
    this.travelled += step
    if (this.lifted < 0) {
      if (Math.hypot(point.x - this.origin.x, point.y - this.origin.y) > HOLD_SLOP) clearTimeout(this.timer)
      return
    }
    const hit = this.hooks.hit(point)
    const video = this.hooks.video()
    if (hit >= 0 && hit === video) {
      if (!this.onVideo) this.hooks.onVideo()
      this.onVideo = true
    } else this.onVideo = false
    const target = canSwap(this.lifted, hit, video) ? hit : -1
    if (target === this.target) return
    this.target = target
    this.hooks.onOver(target)
  }

  end(cancelled: boolean): PressEnd {
    const { lifted, target, start, travelled } = this
    this.cancel()
    if (lifted >= 0) return !cancelled && target >= 0 ? { kind: 'swap', from: lifted, to: target } : { kind: 'return', from: lifted }
    return !cancelled && travelled <= TAP_SLOP ? { kind: 'tap', index: start } : { kind: 'moved' }
  }

  cancel(): void {
    clearTimeout(this.timer)
    this.travelled = 0
    this.lifted = this.target = -1
    this.onVideo = false
  }

  private hold(): void {
    // The video stays in its square; it says so instead of coming off the card.
    if (this.start === this.hooks.video()) { this.hooks.onVideo(); return }
    this.lifted = this.start
    this.hooks.onLift(this.start)
  }
}
