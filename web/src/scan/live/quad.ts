/**
 * Plane geometry of a photographed card: the same rules as Android's
 * `CardQuadGeometry`. Corners run clockwise from the top left: TL, TR, BR, BL.
 */
export interface Pt { readonly x: number; readonly y: number }
export type Quad = readonly [Pt, Pt, Pt, Pt]

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y)

export function quadOf(points: readonly Pt[]): Quad | null {
  return points.length === 4 ? [points[0]!, points[1]!, points[2]!, points[3]!] : null
}

export function mapQuad(quad: Quad, change: (point: Pt) => Pt): Quad {
  return [change(quad[0]), change(quad[1]), change(quad[2]), change(quad[3])]
}

export function lerpQuad(from: Quad, to: Quad, t: number): Quad {
  const mix = (a: Pt, b: Pt): Pt => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
  return [mix(from[0], to[0]), mix(from[1], to[1]), mix(from[2], to[2]), mix(from[3], to[3])]
}

/** `next` renumbered so that each corner continues the nearest corner of `previous`; "top left" may flip between frames. */
export function alignTo(previous: Quad, next: Quad): Quad {
  let best = next
  let least = Infinity
  for (let shift = 0; shift < 4; shift++) {
    const turned: Quad = [next[shift]!, next[(shift + 1) % 4]!, next[(shift + 2) % 4]!, next[(shift + 3) % 4]!]
    const sum = turned.reduce((total, point, i) => total + dist(point, previous[i]!), 0)
    if (sum < least) { least = sum; best = turned }
  }
  return best
}

export function largestShift(a: Quad, b: Quad): number {
  return Math.max(...a.map((point, i) => dist(point, b[i]!)))
}

export function longestSide(quad: Quad): number {
  return Math.max(...quad.map((point, i) => dist(point, quad[(i + 1) % 4]!)))
}

export function quadCentre(quad: Quad): Pt {
  return { x: quad.reduce((sum, p) => sum + p.x, 0) / 4, y: quad.reduce((sum, p) => sum + p.y, 0) / 4 }
}

/** A phone's main camera: focal length over the long side of its frame. */
export const FOCAL_OVER_LONG_SIDE = 0.78

/**
 * Width over height of the real card (Zhang and He), whatever its tilt: the
 * sides seen in the picture are foreshortened and lie about it.
 */
export function trueAspect(quad: Quad, width: number, height: number, focal = FOCAL_OVER_LONG_SIDE * Math.max(width, height)): number {
  const at = (p: Pt): [number, number, number] => [p.x - width / 2, p.y - height / 2, 1]
  const tl = at(quad[0]), tr = at(quad[1]), br = at(quad[2]), bl = at(quad[3])
  const cross = (a: number[], b: number[]) => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!]
  const dot = (a: number[], b: number[]) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!
  const k2 = dot(cross(tl, br), bl) / dot(cross(tr, br), bl)
  const k3 = dot(cross(tl, br), tr) / dot(cross(bl, br), tr)
  const length2 = (k: number, p: number[]) => {
    const x = k * p[0]! - tl[0], y = k * p[1]! - tl[1], z = k - 1
    return (x * x + y * y) / (focal * focal) + z * z
  }
  return Math.sqrt(length2(k2, tr) / length2(k3, bl))
}

/** Long side over short side that a real postcard can have, measurement error included. */
export const POSTCARD_ASPECT = [1.15, 1.85] as const

export function isPostcardAspect(aspect: number): boolean {
  const long = aspect >= 1 ? aspect : 1 / aspect
  return Number.isFinite(long) && long >= POSTCARD_ASPECT[0] && long <= POSTCARD_ASPECT[1]
}

/** Corners of the card stood upright: a landscape card is turned a quarter clockwise, as it opens on both platforms. */
export function uprightQuad(quad: Quad, aspect: number): Quad {
  return aspect > 1 ? [quad[3], quad[0], quad[1], quad[2]] : quad
}

/**
 * The CSS transform (origin 0 0) that lays a `width` x `height` element exactly
 * on `quad`, perspective included; null when the corners span no plane.
 */
export function matrix3dFromQuad(width: number, height: number, quad: Quad): string | null {
  const m = homography(width, height, quad)
  if (m === null) return null
  const [a, b, c, d, e, f, g, h] = m as [number, number, number, number, number, number, number, number]
  const n = (value: number) => Number(value.toPrecision(10))
  return `matrix3d(${[a, d, 0, g, b, e, 0, h, 0, 0, 1, 0, c, f, 0, 1].map(n).join(',')})`
}

/** Row-major 3x3 without its last 1: the rectangle (0,0,width,height) onto `quad` (Heckbert). */
export function homography(width: number, height: number, quad: Quad): number[] | null {
  const [p0, p1, p2, p3] = quad
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, sx = p0.x - p1.x + p2.x - p3.x
  const dy1 = p1.y - p2.y, dy2 = p3.y - p2.y, sy = p0.y - p1.y + p2.y - p3.y
  const det = dx1 * dy2 - dx2 * dy1
  if (!(width > 0) || !(height > 0) || !Number.isFinite(det) || Math.abs(det) < 1e-9) return null
  const g = (sx * dy2 - dx2 * sy) / det
  const h = (dx1 * sy - sx * dy1) / det
  return [
    (p1.x - p0.x + g * p1.x) / width, (p3.x - p0.x + h * p3.x) / height, p0.x,
    (p1.y - p0.y + g * p1.y) / width, (p3.y - p0.y + h * p3.y) / height, p0.y,
    g / width, h / height,
  ]
}

export function rectQuad(left: number, top: number, width: number, height: number): Quad {
  return [{ x: left, y: top }, { x: left + width, y: top }, { x: left + width, y: top + height }, { x: left, y: top + height }]
}
