/**
 * The physical reveal of an opened postcard: the same five choreographies as
 * Android's `PostcardRevealChoreography` (ui/motion), as pure functions from
 * progress to a pose. At progress 0 and 1 every pose is exactly the resting
 * one, so the card always lands flat at 0 degrees. Angles in degrees;
 * translations in card widths / heights.
 */

export type RevealStyle = 'WARM_DEVELOP' | 'MAGNETIC_TURN' | 'HAND_HELD_LIFT' | 'PITCH_LIFT_X' | 'DIAGONAL_TWIRL'

export const REVEAL_STYLES: readonly RevealStyle[] = ['WARM_DEVELOP', 'MAGNETIC_TURN', 'HAND_HELD_LIFT', 'PITCH_LIFT_X', 'DIAGONAL_TWIRL']

/** The whole turn of each style, as on Android. */
export const REVEAL_DURATION_MS: Readonly<Record<RevealStyle, number>> = {
  WARM_DEVELOP: 1250,
  MAGNETIC_TURN: 1200,
  HAND_HELD_LIFT: 1300,
  PITCH_LIFT_X: 1320,
  // Opus direction 01 (1.30 s), slowed down 1.2x.
  DIAGONAL_TWIRL: 1560,
}

export interface RevealPose {
  rotationX: number
  rotationY: number
  rotationZ: number
  translationX: number
  translationY: number
  scale: number
  /** 0..1 height above the table: drives the cast shadow. */
  lift: number
  /** Position 0..1 of the diagonal sheen across the card; 0 = no sheen. */
  sheen: number
  /** Vertical pivot of the rotation, 0 = top edge, 1 = bottom edge. */
  pivotY: number
  /** How much of the opened card shows instead of the plain cardstock. */
  backAlpha: number
  /** True while a twirl faces backwards (90..270 degrees): clean white paper. */
  showingPaperBack: boolean
}

export const REST_POSE: Readonly<RevealPose> = Object.freeze({
  rotationX: 0, rotationY: 0, rotationZ: 0, translationX: 0, translationY: 0,
  scale: 1, lift: 0, sheen: 0, pivotY: 0.5, backAlpha: 0, showingPaperBack: false,
})

export const FINISHED_POSE: Readonly<RevealPose> = Object.freeze({ ...REST_POSE, backAlpha: 1 })

function pose(partial: Partial<RevealPose>): RevealPose {
  return { ...REST_POSE, ...partial }
}

/** Java's `String.hashCode`, so a seed picks the same style as on Android. */
export function javaHash(text: string): number {
  let hash = 0
  for (let i = 0; i < text.length; i++) hash = (Math.imul(31, hash) + text.charCodeAt(i)) | 0
  return hash
}

/** Rotates cleanly across any integer sequence, negatives included. */
export function revealStyleForIndex(index: number): RevealStyle {
  const n = REVEAL_STYLES.length
  return REVEAL_STYLES[((Math.trunc(index) % n) + n) % n]!
}

/** Deterministic pick; no seed keeps the classic magnetic turn. */
export function revealStyleForSeed(seed: string | null | undefined): RevealStyle {
  return seed === null || seed === undefined ? 'MAGNETIC_TURN' : revealStyleForIndex(javaHash(seed))
}

/** A CSS / Compose cubic-bezier easing, solved for x by Newton then bisection. */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by
  const sampleX = (t: number) => ((ax * t + bx) * t + cx) * t
  const sampleY = (t: number) => ((ay * t + by) * t + cy) * t
  const slopeX = (t: number) => (3 * ax * t + 2 * bx) * t + cx
  return (x: number) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    let t = x
    for (let i = 0; i < 8; i++) {
      const error = sampleX(t) - x
      if (Math.abs(error) < 1e-6) return sampleY(t)
      const slope = slopeX(t)
      if (Math.abs(slope) < 1e-6) break
      t -= error / slope
    }
    let lo = 0, hi = 1
    t = x
    for (let i = 0; i < 30; i++) {
      const value = sampleX(t)
      if (Math.abs(value - x) < 1e-6) break
      if (value < x) lo = t
      else hi = t
      t = (lo + hi) / 2
    }
    return sampleY(t)
  }
}

export const fastOutSlowIn = cubicBezier(0.4, 0, 0.2, 1)
const twirlEase = cubicBezier(0.55, 0, 0.25, 1)
const pickEase = cubicBezier(0.2, 0.8, 0.3, 1)

const SHEEN_FROM = 0.05
const SHEEN_TO = 0.95

function phase(t: number, from: number, to: number): number {
  return Math.min(1, Math.max(0, (t - from) / (to - from)))
}

function smooth(x: number): number {
  return x * x * (3 - 2 * x)
}

const PI = Math.PI

/**
 * Pose of `style` at `progress` (0..1 of the turn). With `reducedMotion`
 * nothing rotates or travels: a short opacity crossfade only.
 */
export function revealPose(style: RevealStyle, progress: number, reducedMotion = false): RevealPose {
  const u = Number.isNaN(progress) ? 0 : Math.min(1, Math.max(0, progress))
  if (u <= 0) return { ...REST_POSE }
  if (u >= 1) return { ...FINISHED_POSE }
  if (reducedMotion) return pose({ backAlpha: smooth(phase(u, 0.2, 0.8)) })
  const raw = style === 'WARM_DEVELOP' ? warmDevelop(u)
    : style === 'MAGNETIC_TURN' ? magneticTurn(u)
      : style === 'HAND_HELD_LIFT' ? handHeld(u)
        : style === 'PITCH_LIFT_X' ? pitchLift(u)
          : diagonalTwirl(u)
  raw.sheen = u >= SHEEN_FROM && u <= SHEEN_TO ? 0.02 + 0.96 * phase(u, SHEEN_FROM, SHEEN_TO) : 0
  return raw
}

function warmDevelop(u: number): RevealPose {
  const lift = Math.sin(PI * u)
  // The tilt belongs to the lift only and is gone by the half.
  const tilt = Math.sin(PI * phase(u, 0, 0.5))
  return pose({ rotationX: -3 * tilt, rotationZ: 0.8 * tilt, scale: 1 + 0.03 * lift, lift, backAlpha: smooth(phase(u, 0.3, 0.8)) })
}

function magneticTurn(u: number): RevealPose {
  const v = phase(u, 0.8, 1)
  // Crisp snap past the mark, then a short spring back to flat.
  const angle = 180 * fastOutSlowIn(u) + 4 * Math.sin(PI * v) * (1 - v)
  const back = angle >= 90
  return pose({ rotationY: back ? angle - 180 : angle, lift: 0.6 * Math.sin(PI * u), backAlpha: back ? 1 : 0 })
}

function handHeld(u: number): RevealPose {
  const arc = Math.sin(PI * u)
  const v = phase(u, 0.72, 1)
  const spring = Math.exp(-7 * v) * Math.sin(2 * PI * 2 * v) * (1 - v)
  return pose({
    rotationX: -6 * arc + 1.4 * spring,
    rotationY: 9 * Math.sin(2 * PI * u) * arc,
    rotationZ: 2.5 * Math.sin(1.5 * PI * u) * arc - 0.9 * spring,
    translationX: 0.018 * Math.sin(2 * PI * u) * arc,
    translationY: -0.03 * arc,
    scale: 1 + 0.035 * arc,
    lift: arc,
    backAlpha: smooth(phase(u, 0.35, 0.7)),
  })
}

function pitchLift(u: number): RevealPose {
  // Tip up from the bottom edge, toward the viewer's eyes, and lay back.
  const rise = fastOutSlowIn(phase(u, 0, 0.5))
  const fall = smooth(phase(u, 0.5, 0.9))
  const v = phase(u, 0.88, 1)
  const settle = Math.exp(-6 * v) * Math.sin(2 * PI * 1.5 * v) * (1 - v)
  return pose({
    rotationX: -62 * (rise - fall) + 1.8 * settle,
    scale: 1 + 0.04 * Math.sin(PI * u),
    lift: Math.sin(PI * u),
    pivotY: 1,
    backAlpha: smooth(phase(u, 0.4, 0.6)),
  })
}

/**
 * Opus direction 01 at 1.2x: pick-up with a -5 degree counter-turn
 * (0..192 ms of 1560), a 72 ms breath, one 371 degree turn about the
 * diagonal, then a +6 degree finger-damped overshoot.
 */
function diagonalTwirl(u: number): RevealPose {
  const pickEnd = 192 / 1560
  const breathEnd = 264 / 1560
  const turnEnd = 1224 / 1560
  let theta: number
  if (u < pickEnd) theta = -5 * pickEase(phase(u, 0, pickEnd))
  else if (u < breathEnd) theta = -5
  else if (u < turnEnd) theta = -5 + 371 * twirlEase(phase(u, breathEnd, turnEnd))
  else {
    const v = phase(u, turnEnd, 1)
    theta = 360 + 6 * Math.exp(-5 * v) * Math.cos(2 * PI * 1.5 * v) * (1 - v)
  }
  const turning = Math.sin(PI * phase(u, breathEnd, turnEnd))
  const rad = (theta * PI) / 180
  const lift = Math.max(turning, u < breathEnd ? 0.3 * phase(u, 0, pickEnd) : 0)
  return pose({
    rotationX: theta,
    // Half-angle wobble: zero at 0 and 360 so the sheet ends flat.
    rotationY: 16 * Math.sin(rad / 2),
    rotationZ: -9 * turning,
    scale: 1 + 0.05 * lift,
    lift,
    // 0..90: physical front; 90..270: clean white cardstock flash; 270..360: the opened card.
    backAlpha: theta >= 270 ? 1 : 0,
    showingPaperBack: theta >= 90 && theta < 270,
  })
}

/**
 * How much of the card's cast shadow is drawn at a turn of `degrees`
 * (Android `CardSides`: |cos|^24). A shadow from a light above the screen
 * falls as a skewed wedge under a card turned in depth, so it is there only
 * while the card lies (nearly) flat: gone past ~25 degrees.
 */
export function flatShadow(degrees: number): number {
  return Math.abs(Math.cos((degrees * PI) / 180)) ** 24
}

/** Shadow factor of a whole pose: every tilt out of the table plane counts. */
export function poseShadow(p: RevealPose): number {
  return flatShadow(p.rotationX) * flatShadow(p.rotationY)
}

/**
 * The CSS transform of a pose, for a card `width` x `height` px. Compose's
 * graphicsLayer and CSS agree on the signs: a positive rotationX takes the
 * top edge away from the viewer, so the pitch lift's -62 degrees tips it up
 * toward the eyes.
 */
export function poseTransform(p: RevealPose, width: number, height: number): string {
  const tx = p.translationX * width
  const ty = p.translationY * height
  return `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) rotateX(${p.rotationX.toFixed(3)}deg) rotateY(${p.rotationY.toFixed(3)}deg) rotateZ(${p.rotationZ.toFixed(3)}deg) scale(${p.scale.toFixed(4)})`
}

/** Fraction of the reveal spent turning; the rest develops the print into colour. */
export const REVEAL_POSE_END = 0.8

/** Soft, faded print sharpening into full colour after the turn (null when done). */
export function developFilter(t: number): string | null {
  const d = phase(t, 0.48, 1)
  if (d >= 1) return null
  const eased = fastOutSlowIn(d)
  const blur = 6 * (1 - eased)
  return `saturate(${(0.15 + 0.85 * eased).toFixed(3)}) sepia(${(0.25 * (1 - eased)).toFixed(3)})${blur >= 0.25 ? ` blur(${blur.toFixed(2)}px)` : ''}`
}
