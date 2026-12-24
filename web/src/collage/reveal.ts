/**
 * The physical reveal of an opened postcard: the same pool as Android's
 * `PostcardRevealChoreography` (ui/motion), in the same order, as pure
 * functions from progress to a pose. Every style turns the card right over,
 * through its edge. At progress 0 and 1 every pose is exactly the resting
 * one, so the card always lands flat at 0 degrees. Angles in degrees;
 * translations in card widths / heights.
 */

export type RevealStyle = 'MAGNETIC_TURN' | 'PITCH_LIFT_X' | 'DIAGONAL_TWIRL' | 'CORNER_HANG' | 'COIN_SPIN' | 'TOP_SWING' | 'LEAF_FLOAT'

export const REVEAL_STYLES: readonly RevealStyle[] = [
  'MAGNETIC_TURN', 'PITCH_LIFT_X', 'DIAGONAL_TWIRL', 'CORNER_HANG', 'COIN_SPIN', 'TOP_SWING', 'LEAF_FLOAT',
]

/** The whole reveal of each style, as on Android; the turn is the REVEAL_POSE_END (0.8) share of it. */
export const REVEAL_DURATION_MS: Readonly<Record<RevealStyle, number>> = {
  // 1200 ms of turning.
  MAGNETIC_TURN: 1500,
  // 1320 ms.
  PITCH_LIFT_X: 1650,
  // 1560 ms: Opus direction 01 (1.30 s), slowed down 1.2x.
  DIAGONAL_TWIRL: 1950,
  // 1700 ms.
  CORNER_HANG: 2125,
  // 2500 ms.
  COIN_SPIN: 3125,
  // 2450 ms.
  TOP_SWING: 3063,
  // 3000 ms.
  LEAF_FLOAT: 3750,
}

/** How the back seen in mid-turn is laid down so that it reads upright; null = the style never shows one. */
export function backMirror(style: RevealStyle): string | null {
  // About the vertical axis the back comes round left to right, over the top edge upside down.
  switch (style) {
    case 'CORNER_HANG': case 'COIN_SPIN': case 'LEAF_FLOAT': return 'scaleX(-1)'
    case 'DIAGONAL_TWIRL': case 'TOP_SWING': return 'scaleY(-1)'
    default: return null
  }
}

/**
 * The card's shadow laid on the table by a light above and to the left, all in
 * card widths: the centre from the resting card's centre, and where the card's
 * top edge (`right`) and left edge (`down`) fall. `height` (0..1) is how far
 * the card is above the table, which softens and thins the shadow.
 */
export interface GroundShadow {
  x: number
  y: number
  rightX: number
  rightY: number
  downX: number
  downY: number
  height: number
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
  /** Horizontal pivot of the rotation, 0 = left edge, 1 = right edge. */
  pivotX: number
  /** Vertical pivot of the rotation, 0 = top edge, 1 = bottom edge. */
  pivotY: number
  /** How much of the opened card shows instead of the plain cardstock. */
  backAlpha: number
  /** True while a twirl faces backwards (90..270 degrees): the postcard's real back. */
  showingPaperBack: boolean
  /** Where the shadow falls when the card really leaves the table; null = right under the card. */
  ground: Readonly<GroundShadow> | null
}

export const REST_POSE: Readonly<RevealPose> = Object.freeze({
  rotationX: 0, rotationY: 0, rotationZ: 0, translationX: 0, translationY: 0,
  scale: 1, lift: 0, sheen: 0, pivotX: 0.5, pivotY: 0.5, backAlpha: 0, showingPaperBack: false, ground: null,
})

export const FINISHED_POSE: Readonly<RevealPose> = Object.freeze({ ...REST_POSE, backAlpha: 1 })

function pose(partial: Partial<RevealPose>): RevealPose {
  return { ...REST_POSE, ...partial }
}

/**
 * The free space around the resting card, which the styles that travel have
 * to stay inside: `side` from the card's centre to the nearer viewport edge in card
 * widths, `above` / `below` past the card's edges in card heights.
 */
export interface CornerRoom {
  /** Card width / height: sets the angle at which the diagonal hangs plumb. */
  aspect: number
  side: number
  above: number
  below: number
}

export const OPEN_ROOM: Readonly<CornerRoom> = Object.freeze({ aspect: 9 / 16, side: Infinity, above: Infinity, below: Infinity })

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
export function revealPose(style: RevealStyle, progress: number, reducedMotion = false, room: Readonly<CornerRoom> = OPEN_ROOM): RevealPose {
  const u = Number.isNaN(progress) ? 0 : Math.min(1, Math.max(0, progress))
  if (u <= 0) return { ...REST_POSE }
  if (u >= 1) return { ...FINISHED_POSE }
  if (reducedMotion) return pose({ backAlpha: smooth(phase(u, 0.2, 0.8)) })
  const raw = style === 'MAGNETIC_TURN' ? magneticTurn(u)
    : style === 'PITCH_LIFT_X' ? pitchLift(u)
      : style === 'DIAGONAL_TWIRL' ? diagonalTwirl(u)
        : style === 'CORNER_HANG' ? cornerHang(u, room)
          : style === 'COIN_SPIN' ? coinSpin(u, room)
            : style === 'TOP_SWING' ? topSwing(u, room)
              : leafFloat(u, room)
  // The styles that throw a real shadow catch the light by their own angle, the others sweep once.
  const sweep = raw.ground !== null ? raw.sheen : phase(u, SHEEN_FROM, SHEEN_TO)
  raw.sheen = u >= SHEEN_FROM && u <= SHEEN_TO ? 0.02 + 0.96 * sweep : 0
  return raw
}

/**
 * Half a turn, 0..180 degrees: speeds up through the edge, clicks a few
 * degrees past flat and springs back.
 */
function halfTurn(u: number): number {
  const v = phase(u, 0.8, 1)
  return 180 * twirlEase(phase(u, 0.03, 0.86)) + 4 * Math.sin(PI * v) * (1 - v)
}

/** Over like a page, about the vertical axis. */
function magneticTurn(u: number): RevealPose {
  const angle = halfTurn(u)
  const arc = Math.sin(PI * u)
  const back = angle >= 90
  // The opened card is laid out upright, so past the edge it comes in from -90.
  return pose({ rotationY: back ? angle - 180 : angle, scale: 1 + 0.05 * arc, lift: arc, backAlpha: back ? 1 : 0 })
}

/** Over its top edge: the bottom comes up towards the viewer and goes on over. */
function pitchLift(u: number): RevealPose {
  const angle = halfTurn(u)
  const arc = Math.sin(PI * u)
  const back = angle >= 90
  return pose({
    rotationX: back ? angle - 180 : angle,
    rotationZ: -2 * arc,
    translationY: -0.05 * arc,
    // The near edge grows in perspective: held smaller, it stays on the screen.
    scale: 1 - 0.08 * arc,
    lift: arc,
    backAlpha: back ? 1 : 0,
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
    // As in the pitch: the near edge must not leave the screen.
    scale: 1 - 0.08 * turning,
    lift,
    // 0..90: physical front; 90..270: the postcard's real back; 270..360: the opened card.
    backAlpha: theta >= 270 ? 1 : 0,
    showingPaperBack: theta >= 90 && theta < 270,
  })
}

const CORNER_MS = 1700
/** The card's size while it hangs, with room to spare. */
const HANG_SCALE = 0.865

/** Zero speed and zero acceleration at both ends. */
function move(t: number, from: number, to: number): number {
  const x = phase(t, from, to)
  return x * x * x * (x * (6 * x - 15) + 10)
}

/** Torque, coast, brake: 0..1 with speed rising a..b, constant b..c, falling c..d. */
function spin(t: number, a: number, b: number, c: number, d: number): number {
  if (t <= a) return 0
  if (t >= d) return 1
  const v = 2 / (c + d - a - b)
  return t < b ? (v * (t - a) ** 2) / (2 * (b - a)) : t < c ? v * ((b - a) / 2 + t - b) : 1 - (v * (d - t) ** 2) / (2 * (d - c))
}

/** Damped rest: starts at 0, ends at exactly 0. */
function ring(t: number, from: number, to: number, decay: number, waves: number): number {
  const v = phase(t, from, to)
  return v <= 0 || v >= 1 ? 0 : Math.exp(-decay * v) * Math.sin(2 * PI * waves * v) * (1 - v)
}

/**
 * Held by the top right corner: the card swings until its diagonal hangs
 * plumb (atan(w / h), 29.4 degrees for 9:16), twirls once about the vertical
 * and is laid back flat. 620 ms pendulum, damping 0.3.
 */
function cornerHang(u: number, room: Readonly<CornerRoom>): RevealPose {
  const t = u * CORNER_MS
  const since = Math.max(0, t - 160)
  const k = 0.0031
  const w = (2 * PI) / 620
  const hang = 1 - Math.exp(-k * since) * (Math.cos(w * since) + (k / w) * Math.sin(w * since))
  const carry = move(t, 10, 420) * (1 - move(t, 1060, 1500))
  const level = 1 - move(t, 1030, 1470)
  const plumb = (Math.atan(room.aspect) * 180) / PI
  // In a tight viewport the card is held smaller and lower, never cut off.
  const lift = Math.min(0.085, Math.max(0, room.above))
  const fitSide = Math.max(0, (room.side - 0.155) / 0.625)
  // The swing dips below the plumb rest, so a short floor is given extra slack.
  const reach = (1 + lift + Math.max(0, room.below)) / (HANG_SCALE * Math.hypot(1, room.aspect))
  const fitBelow = 1 - 1.5 * Math.max(0, 1 - reach)
  const hung = HANG_SCALE * Math.min(1, fitSide, fitBelow)
  const theta = 360 * spin(t, 200, 400, 880, 1330) + 5 * ring(t, 1270, 1700, 3.4, 1.25)
  return pose({
    rotationY: theta,
    rotationZ: -plumb * hang * level + 1.5 * ring(t, 1400, 1700, 2.6, 1.25),
    translationX: -0.5 * carry,
    translationY: -lift * carry + 0.004 * ring(t, 1430, 1700, 3, 1),
    scale: 1 - (1 - hung) * carry,
    lift: carry,
    pivotX: 1,
    pivotY: 0,
    backAlpha: theta >= 270 ? 1 : 0,
    showingPaperBack: theta >= 90 && theta < 270,
  })
}

/*
 * COIN_SPIN, TOP_SWING and LEAF_FLOAT are staged in a small world, as in the
 * approved study: the table is the plane z = 0, the card is 1 wide, x points
 * right, y up and z at the viewer. The card is rigid.
 */
type Turn3 = readonly [number, number, number, number, number, number, number, number, number]

const DEG = PI / 180

function turnX(degrees: number): Turn3 {
  const c = Math.cos(degrees * DEG), s = Math.sin(degrees * DEG)
  return [1, 0, 0, 0, c, -s, 0, s, c]
}

function turnY(degrees: number): Turn3 {
  const c = Math.cos(degrees * DEG), s = Math.sin(degrees * DEG)
  return [c, 0, s, 0, 1, 0, -s, 0, c]
}

function turnZ(degrees: number): Turn3 {
  const c = Math.cos(degrees * DEG), s = Math.sin(degrees * DEG)
  return [c, -s, 0, s, c, 0, 0, 0, 1]
}

/** `a` after `b`. */
function after(a: Turn3, b: Turn3): Turn3 {
  const cell = (i: number, j: number) => a[i * 3]! * b[j]! + a[i * 3 + 1]! * b[3 + j]! + a[i * 3 + 2]! * b[6 + j]!
  return [cell(0, 0), cell(0, 1), cell(0, 2), cell(1, 0), cell(1, 1), cell(1, 2), cell(2, 0), cell(2, 1), cell(2, 2)]
}

/** Smooth keyframes: a monotone cubic through [t, value], at rest at both ends. */
function keyframes(points: ReadonlyArray<readonly [number, number]>): (t: number) => number {
  const last = points.length - 1
  const slope = points.map(([t, v], i) => {
    if (i === 0 || i === last) return 0
    const a = (v - points[i - 1]![1]) / (t - points[i - 1]![0])
    const b = (points[i + 1]![1] - v) / (points[i + 1]![0] - t)
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  return (t) => {
    if (t <= points[0]![0]) return points[0]![1]
    for (let i = 1; i <= last; i++) {
      const [t1, v1] = points[i]!
      if (t > t1) continue
      const [t0, v0] = points[i - 1]!
      const h = t1 - t0
      const x = (t - t0) / h
      const q = x * x
      const c = q * x
      return (2 * c - 3 * q + 1) * v0 + (c - 2 * q + x) * h * slope[i - 1]! + (3 * q - 2 * c) * v1 + (c - q) * h * slope[i]!
    }
    return points[last]![1]
  }
}

/** Viewer's distance at rest, in card widths. */
const VIEW_DISTANCE = 5.2
/** How far a point one card width above the table throws its shadow to the right and down. */
const LIGHT_X = 0.21
const LIGHT_Y = 0.32

/** The viewer: bent over the table by `pitch` degrees, `distance` times as far as at rest, looking at (0, y, z). */
interface Viewer { pitch: number; distance: number; y: number; z: number }

/**
 * A pose of the staged world: the card turned by `turn`, its centre over
 * (x, y) and its lowest corner `gap` above the table, seen by `viewer`; `fit`
 * holds the whole picture smaller in a tight viewport.
 */
function staged(turn: Turn3, x: number, y: number, gap: number, viewer: Viewer, fit: number, aspect: number): RevealPose {
  const h = 1 / aspect
  const z = gap + (Math.abs(turn[6]) + Math.abs(turn[7]) * h) / 2
  const c = Math.cos(viewer.pitch * DEG)
  const s = Math.sin(viewer.pitch * DEG)
  const project = (px: number, py: number, pz: number) => {
    const qy = py - viewer.y
    const qz = pz - viewer.z
    const k = (fit * VIEW_DISTANCE) / (VIEW_DISTANCE * viewer.distance + s * qy - c * qz)
    return { x: px * k, y: -(c * qy + s * qz) * k, k }
  }
  const centre = project(x, y, z)
  const fall = project(x + LIGHT_X * z, y - LIGHT_Y * z, 0)
  const lay = (vx: number, vy: number, vz: number) =>
    [(vx + LIGHT_X * vz) * fall.k, -c * (vy - LIGHT_Y * vz) * fall.k] as const
  const right = lay(turn[0], turn[3], turn[6])
  const down = lay(-turn[1] * h, -turn[4] * h, -turn[7] * h)
  // The same turn as the X, Y, Z angles of CSS and Compose, whose y points down.
  const seen = after(turnX(-viewer.pitch), turn)
  return pose({
    rotationX: Math.atan2(seen[5], seen[8]) / DEG,
    rotationY: Math.asin(Math.min(1, Math.max(-1, seen[2]))) / DEG,
    rotationZ: Math.atan2(seen[1], seen[0]) / DEG,
    translationX: centre.x,
    translationY: centre.y * aspect,
    scale: centre.k,
    ground: { x: fall.x, y: fall.y, rightX: right[0], rightY: right[1], downX: down[0], downY: down[1], height: 0 },
  })
}

/** Which side `p` shows: the paper whenever it faces away, the opened card once `turned` has gone past half a turn. */
function sided(p: RevealPose, turned: number): RevealPose {
  p.showingPaperBack = Math.cos(p.rotationX * DEG) * Math.cos(p.rotationY * DEG) < 0
  p.backAlpha = !p.showingPaperBack && turned > 180 ? 1 : 0
  return p
}

/** The sheen crosses the card once each time a side comes round, and is off it at rest. */
function sheenAt(turned: number, whole: number): number {
  if (turned <= 90) return Math.max(0, turned / 90)
  if (turned >= whole - 90) return Math.min(1, (turned - whole + 90) / 90)
  return ((turned - 90) % 180) / 180
}

/** Half the viewport, in card heights, that the card may use around its resting centre. */
function halfRoom(room: Readonly<CornerRoom>): number {
  return 0.5 + Math.max(0, Math.min(room.above, room.below))
}

const COIN_MS = 2500
/** Half the coin's width and height while it stands, against its diagonal. */
const COIN_WIDE = 0.92
const COIN_TALL = 0.4
const coinTurn = keyframes([[0, 0], [170, -7], [420, 95], [760, 420], [1100, 745], [1420, 965], [1660, 1061], [1860, 1080], [2500, 1080]])

/**
 * Flicked up onto its corner, the card spins three times like a coin, loses
 * way, falls over and rattles flat, the rim rolling faster as it dies away.
 */
function coinSpin(u: number, room: Readonly<CornerRoom>): RevealPose {
  const t = u * COIN_MS
  const h = 1 / room.aspect
  const diagonal = Math.hypot(1, h)
  const plumb = Math.atan(room.aspect) / DEG
  const up = move(t, 60, 430)
  const fall = phase(t, 1500, 1965) ** 2.6
  const spun = coinTurn(t)
  const onCorner = move(t, 90, 470) * (1 - move(t, 1420, 1900))
  const rattle = phase(t, 1900, 2480)
  const tilt = rattle > 0 && rattle < 1 ? 6.4 * (1 - rattle) ** 1.6 * move(rattle, 0, 0.2) : 0
  const rim = 150 + 960 * (1 - (1 - rattle) ** 0.62)
  const wobble = 7 * Math.sin(2 * PI * 2.4 * phase(t, 420, 1560)) * move(t, 420, 700) * (1 - move(t, 1300, 1560))
  const lean = 90 * up * (1 - fall) - 0.55 * wobble - 9 * move(t, 1250, 1560) * (1 - fall)
  const seen = move(t, 40, 520) * (1 - move(t, 1490, 2150))
  const rolled = after(turnZ(rim), after(turnX(tilt), turnZ(-rim)))
  const turn = after(rolled, after(turnZ(spun), after(turnX(lean), turnZ(plumb * onCorner + 0.5 * wobble))))
  // Standing on its corner the card is as wide as its two other corners are apart.
  const fit = Math.min(1, room.side / (COIN_WIDE * h / diagonal), (halfRoom(room) * h) / (COIN_TALL * diagonal))
  const p = staged(turn, 0.05 * Math.sin(2 * PI * 1.3 * phase(t, 420, 1700)) * seen, -0.46 * seen,
    0.05 * Math.sin(PI * phase(t, 70, 330)), {
      pitch: 63 * seen,
      distance: 1 + 0.26 * seen + 0.22 * Math.sin(PI * phase(t, 60, 620)) + 0.1 * Math.sin(PI * phase(t, 1350, 2000)),
      y: -0.42 * seen,
      z: 0.98 * seen,
    }, 1 - (1 - fit) * move(t, 0, 300) * (1 - move(t, 1560, 2150)), room.aspect)
  p.lift = seen
  p.ground = { ...p.ground!, height: 0.3 * seen }
  p.sheen = sheenAt(spun, 1080)
  return sided(p, spun)
}

const SWING_MS = 2450
/** Let go here, wound up `SWING_BACK` degrees towards the viewer. */
const SWING_FROM = 430
const SWING_BACK = 52
/** The card's size on the bar, how much its near end grows on the screen, and half its width there. */
const SWING_SCALE = 0.7
const SWING_NEAR = 1.09
const SWING_WIDE = 0.64

/** A real pendulum pushed over its bar, integrated once: degrees for every ms after it is let go. */
const swingAngle: readonly number[] = (() => {
  const angles: number[] = []
  let angle = -SWING_BACK * DEG
  let speed = 0
  for (let ms = 0; ms <= 2100; ms++) {
    if (ms < 105) speed += 0.142
    speed += (-62 * Math.sin(angle) - speed * (angle > PI * 1.7 ? 6 : 0.25)) * 0.001
    angle += speed * 0.001
    angles.push(angle / DEG)
  }
  return angles
})()

/** Hung by its top edge: wound up, once right round over the bar, then swinging to rest. */
function topSwing(u: number, room: Readonly<CornerRoom>): RevealPose {
  const t = u * SWING_MS
  const h = 1 / room.aspect
  let angle: number
  if (t < SWING_FROM) angle = -SWING_BACK * move(t, 0, SWING_FROM)
  else {
    const at = Math.min(swingAngle.length - 1.001, (t - SWING_FROM) * 1.02)
    const i = Math.floor(at)
    const free = swingAngle[i]! + (swingAngle[i + 1]! - swingAngle[i]!) * (at - i)
    // Past the bar the swing dies away around the whole turn.
    angle = 360 + (free - 360) * (1 - move(t, 1750, 2420))
  }
  const off = move(t, 0, SWING_FROM) * (1 - move(t, 1400, 2400))
  const away = move(t, 0, 440) * (1 - move(t, 1080, 2150))
  // The bar gives way a little to the card, more in a tight viewport, so that the whole loop is seen.
  const half = halfRoom(room)
  const give = Math.min(0.6, Math.max(0.3, 2 * (1 - half / (SWING_SCALE * SWING_NEAR))))
  const held = Math.min(SWING_SCALE, half / ((1 - give / 2) * SWING_NEAR), room.side / SWING_WIDE)
  const scale = 1 - (1 - held) * away
  const sway = -2.2 * Math.sin(2 * PI * 1.5 * phase(t, SWING_FROM, 2200)) * off
  const c = Math.cos(angle * DEG), s = -Math.sin(angle * DEG)
  const cz = Math.cos(sway * DEG), sz = Math.sin(sway * DEG)
  const bar = -0.5 * (1 - away) - (away * give * held * c) / 2
  // Below the bar and in front of it is positive here, as on the screen.
  const table = scale * (1 - 0.12 * off)
  const lay = (x: number, y: number, z: number) => [(x + LIGHT_X * z) * table, (y + LIGHT_Y * z) * table] as const
  const right = lay(cz, c * sz, s * sz)
  const down = lay(-sz * h, c * cz * h, s * cz * h)
  const [x, y] = lay(0, 0, 1.94 * off)
  return sided(pose({
    // Bottom edge first towards the viewer, then down, away and up over the bar.
    rotationX: -angle,
    rotationZ: sway,
    translationY: bar + 0.5,
    scale,
    lift: off,
    pivotY: 0,
    sheen: sheenAt(angle, 360),
    ground: {
      x: x + down[0] / 2, y: y + bar * h + down[1] / 2,
      rightX: right[0], rightY: right[1], downX: down[0], downY: down[1], height: 0.8 * off,
    },
  }), angle)
}

const LEAF_MS = 3000
/** Half the room the card needs in flight, in card widths and heights. */
const LEAF_WIDE = 0.58
const LEAF_TALL = 0.56
const leafHeight = keyframes([[0, 0], [120, 0.02], [760, 1.5], [1000, 1.56], [1420, 1.02], [1640, 1.04], [2060, 0.4], [2240, 0.33], [2560, 0.075], [3000, 0]])
const leafTurn = keyframes([[0, 0], [160, 9], [520, 96], [800, 170], [1000, 190], [1230, 214], [1540, 322], [1720, 341], [1960, 376], [2230, 368], [2480, 356.5], [2740, 361], [3000, 360]])
const leafX = keyframes([[0, 0], [260, -0.03], [760, -0.17], [1130, -0.13], [1600, 0.2], [1800, 0.21], [2200, -0.09], [2400, -0.1], [2780, 0.012], [3000, 0]])
const leafY = keyframes([[0, 0], [700, 0.09], [1400, -0.02], [1900, 0.05], [2500, -0.02], [3000, 0]])
const leafPitch = keyframes([[0, 0], [420, -13], [800, 8], [1200, -15], [1640, 12], [2060, -8], [2460, 3.4], [2760, -0.8], [3000, 0]])
const leafRoll = keyframes([[0, 0], [600, -9], [1150, -4], [1660, 10], [2150, 4], [2600, -1.6], [3000, 0]])

/** A draught lifts an edge and turns the card over; it glides down in two dips onto a cushion of air. */
function leafFloat(u: number, room: Readonly<CornerRoom>): RevealPose {
  const t = u * LEAF_MS
  const h = 1 / room.aspect
  const turned = leafTurn(t)
  const height = leafHeight(t)
  const seen = move(t, 120, 780) * (1 - move(t, 1300, 2650))
  const fit = Math.min(1, room.side / LEAF_WIDE, halfRoom(room) / LEAF_TALL)
  const p = staged(after(turnZ(leafRoll(t)), after(turnX(leafPitch(t)), turnY(turned))), leafX(t), leafY(t), height,
    { pitch: 13 * seen, distance: 1 + 0.5 * seen, y: 0, z: 0.3 * seen },
    1 - (1 - fit) * move(t, 0, 240) * (1 - move(t, 2100, 2900)), room.aspect)
  // The drift is as wide as the free space beside the card, so it never leaves the viewport.
  const roll = Math.abs(p.rotationZ) > 90 ? 180 - Math.abs(p.rotationZ) : Math.abs(p.rotationZ)
  const lean = Math.sin(roll * DEG)
  const x = within(p.translationX, room.side - (p.scale * (1 + lean * h)) / 2)
  const y = within(p.translationY, halfRoom(room) - (p.scale * (1 + lean * room.aspect)) / 2)
  p.ground = { ...p.ground!, x: p.ground!.x + x - p.translationX, y: p.ground!.y + (y - p.translationY) * h, height: height / 1.56 }
  p.translationX = x
  p.translationY = y
  p.lift = Math.min(1, height)
  p.sheen = sheenAt(turned, 360)
  return sided(p, turned)
}

/** `value` bent softly so that it never passes `limit` either way. */
function within(value: number, limit: number): number {
  if (limit <= 0) return 0
  return limit === Infinity ? value : limit * Math.tanh(value / limit)
}

/**
 * A card turning in place by `degrees` (Android `CardSides`): `width` is how
 * wide it stands to the viewer and so how wide its shadow lies on the table,
 * `lift` how high it stands (0 flat, 1 on its edge), which softens the shadow
 * and brings in the turning light.
 */
export function turnLight(degrees: number): { width: number; lift: number } {
  const rad = (degrees * Math.PI) / 180
  return { width: Math.abs(Math.cos(rad)), lift: Math.abs(Math.sin(rad)) }
}

/** Shadow strength of a whole pose: it thins out evenly as the card nears its edge, never at a threshold. */
export function poseShadow(p: RevealPose): number {
  return turnLight(p.rotationX).width * turnLight(p.rotationY).width
}

/**
 * The CSS transform of a pose, for a card `width` x `height` px. Compose's
 * graphicsLayer and CSS agree on the signs: a positive rotationX takes the
 * top edge away from the viewer and brings the bottom one up.
 */
export function poseTransform(p: RevealPose, width: number, height: number): string {
  const tx = p.translationX * width
  const ty = p.translationY * height
  return `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) rotateX(${p.rotationX.toFixed(3)}deg) rotateY(${p.rotationY.toFixed(3)}deg) rotateZ(${p.rotationZ.toFixed(3)}deg) scale(${p.scale.toFixed(4)})`
}

/** The shadow on the table as a CSS transform of a box the size of the resting card, `width` x `height` px. */
export function groundTransform(g: Readonly<GroundShadow>, width: number, height: number): string {
  const down = width / height
  return `matrix(${g.rightX.toFixed(5)}, ${g.rightY.toFixed(5)}, ${(g.downX * down).toFixed(5)}, ${(g.downY * down).toFixed(5)}, ${(g.x * width).toFixed(2)}, ${(g.y * width).toFixed(2)})`
}

/** Fraction of the reveal spent turning; the rest develops the print into colour. */
export const REVEAL_POSE_END = 0.8

/** Soft, faded print sharpening into full colour from about when the style first shows it (null when done). */
export function developFilter(t: number, style: RevealStyle = 'MAGNETIC_TURN'): string | null {
  const d = phase(t, style === 'CORNER_HANG' ? 0.55 : 0.35, 1)
  if (d >= 1) return null
  const eased = fastOutSlowIn(d)
  const blur = 6 * (1 - eased)
  return `saturate(${(0.15 + 0.85 * eased).toFixed(3)}) sepia(${(0.25 * (1 - eased)).toFixed(3)})${blur >= 0.25 ? ` blur(${blur.toFixed(2)}px)` : ''}`
}
