import type { Rect } from './model'

/**
 * What the postcard packs 5 and 6 (g46–g52) draw beyond the sealed rectangles:
 * polygon-cut and turned photos, folds, slide mounts, colour planes, turned
 * text and a wordmark set in syllables. Android `CardArt.kt` line for line.
 *
 * None of it is on the wire. A sealed card names its grammar and branch, and
 * `cardLayout` (`postcardPacks.ts`) finds the same drawn layout again, so a
 * shipped branch must keep its geometry: a changed drawing takes a new branch
 * name. Every other grammar has no art and paints exactly as before.
 *
 * Polygons are flat `[x0, y0, x1, y1, …]` lists and always convex; degrees
 * turn clockwise, as on both platforms' canvases.
 */

/** A palette role, a style accent, or plain light and shade. */
export type ArtInk = 'ink' | 'sound' | 'surface' | 'edge' | 'accent0' | 'accent1' | 'accent2' | 'accent3' | 'white' | 'black'

export type ArtShape =
  | { kind: 'polygon'; points: number[]; fill: ArtInk; alpha: number }
  /** A rounded box `[x, y, width, height]` turned about `pivot`. */
  | { kind: 'slab'; box: number[]; radius: number; turn: number; pivot: number[]; fill: ArtInk; alpha: number }
  /** Light falling on a folded face: `lit` faces catch it, the others lose it. */
  | { kind: 'fold'; points: number[]; lit: boolean }
  /** The light table's glow, over the whole card. */
  | { kind: 'glow'; fill: ArtInk }

/** Letters `from` until `to` of the word, set on the bottom of `rect`. */
export interface ArtSyllable {
  from: number
  to: number
  rect: Rect
  align: 'left' | 'right'
  /** The style's accent of this number, when it has accents. */
  accent: number
}

export interface ArtTurns {
  brand: number
  sender: number
  note: number
  music: number
}

export interface CardArt {
  /** Over the paper, under the photos. */
  under: ArtShape[]
  /** Over the photos. */
  over: ArtShape[]
  /** Each region's turn about its own centre, in degrees. */
  turns: ArtTurns
  noteAlign: 'left' | 'center' | 'right'
  noteStand: 'top' | 'middle'
  /** A mark's colour when it is not the style's own. */
  brandInk: ArtInk | null
  senderInk: ArtInk | null
  /** What the note is written on; null is the paper. */
  noteGround: ArtInk | null
  syllables: ArtSyllable[]
  bandRadius: number
}

export const NO_TURNS: ArtTurns = { brand: 0, sender: 0, note: 0, music: 0 }

/** Capital height over size for the bundled faces; marks of pack 5 are centred on their capitals. */
export function capRatio(family: string, weight: number, italic: boolean): number {
  switch (family) {
    case 'Narrow': return 0.719
    case 'Gothic': return 0.75
    case 'StudyMono': return 0.579
    case 'StudySerif': return italic ? 0.657 : weight === 700 ? 0.688 : 0.672
    default: return 0.735
  }
}

/** The first baseline of `count` rows in a box of `height`, from its top. */
export function noteBaseline(stand: 'top' | 'middle', height: number, cap: number, line: number, count: number): number {
  return stand === 'top' ? cap : (height - cap - (count - 1) * line) / 2 + cap
}

// ---------------------------------------------------------------- polygons

export function centreOf(rect: Rect): [number, number] {
  return [rect.x + rect.width / 2, rect.y + rect.height / 2]
}

export function turnPoint(x: number, y: number, pivotX: number, pivotY: number, degrees: number): [number, number] {
  const angle = (degrees * Math.PI) / 180
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const dx = x - pivotX
  const dy = y - pivotY
  return [pivotX + dx * cos - dy * sin, pivotY + dx * sin + dy * cos]
}

/** A rectangle as a polygon: its normalized `clip` when it has one, turned about its centre. */
export function outline(rect: Rect, clip: readonly number[] | undefined, degrees: number): number[] {
  const unit = clip ?? [0, 0, 1, 0, 1, 1, 0, 1]
  const [cx, cy] = centreOf(rect)
  const out: number[] = []
  for (let i = 0; i < unit.length; i += 2) {
    const x = rect.x + unit[i]! * rect.width
    const y = rect.y + unit[i + 1]! * rect.height
    if (degrees === 0) out.push(x, y)
    else out.push(...turnPoint(x, y, cx, cy, degrees))
  }
  return out
}

export function polygonArea(points: readonly number[]): number {
  let twice = 0
  for (let i = 0; i < points.length; i += 2) {
    const j = (i + 2) % points.length
    twice += points[i]! * points[j + 1]! - points[j]! * points[i + 1]!
  }
  return Math.abs(twice) / 2
}

/** Whether two convex polygons run into each other by more than `tolerance` in every direction. */
export function polygonsOverlap(a: readonly number[], b: readonly number[], tolerance: number): boolean {
  for (const shape of [a, b]) {
    for (let i = 0; i < shape.length; i += 2) {
      const j = (i + 2) % shape.length
      const nx = shape[j + 1]! - shape[i + 1]!
      const ny = shape[i]! - shape[j]!
      const length = Math.sqrt(nx * nx + ny * ny)
      if (length < 1e-6) continue
      const [aMin, aMax] = span(a, nx / length, ny / length)
      const [bMin, bMax] = span(b, nx / length, ny / length)
      if (Math.min(aMax, bMax) - Math.max(aMin, bMin) <= tolerance) return false
    }
  }
  return true
}

function span(points: readonly number[], nx: number, ny: number): [number, number] {
  let min = Infinity
  let max = -Infinity
  for (let i = 0; i < points.length; i += 2) {
    const at = points[i]! * nx + points[i + 1]! * ny
    if (at < min) min = at
    if (at > max) max = at
  }
  return [min, max]
}

/** Whether a point of the unit square is inside a normalized convex polygon. */
export function insideClip(x: number, y: number, clip: readonly number[]): boolean {
  let sign = 0
  for (let i = 0; i < clip.length; i += 2) {
    const j = (i + 2) % clip.length
    const cross = (clip[j]! - clip[i]!) * (y - clip[i + 1]!) - (clip[j + 1]! - clip[i + 1]!) * (x - clip[i]!)
    if (Math.abs(cross) <= 1e-5) continue
    const side = cross > 0 ? 1 : -1
    if (sign === 0) sign = side
    else if (side !== sign) return false
  }
  return true
}

/** The regions of a plan as the validators compare them. */
export interface CardRegion {
  rect: Rect
  clip?: readonly number[]
  turn: number
}

/** Android `CardArt.collide`: the frozen 0.8 px rule, on the drawn outlines when either region is cut or turned. */
export function regionsCollide(a: CardRegion, b: CardRegion): boolean {
  if (a.clip === undefined && b.clip === undefined && a.turn === 0 && b.turn === 0) {
    return Math.min(a.rect.x + a.rect.width, b.rect.x + b.rect.width) - Math.max(a.rect.x, b.rect.x) > 0.8 &&
      Math.min(a.rect.y + a.rect.height, b.rect.y + b.rect.height) - Math.max(a.rect.y, b.rect.y) > 0.8
  }
  return polygonsOverlap(outline(a.rect, a.clip, a.turn), outline(b.rect, b.clip, b.turn), 0.8)
}

interface RegionPlan {
  tiles: Array<{ rect: Rect; clip?: number[]; rotationDeg?: number }>
  note: { rect: Rect } | null
  music: { rect: Rect } | null
  provenance: Array<{ role: string; rect: Rect }>
  art?: CardArt
}

export function planRegions(plan: RegionPlan): CardRegion[] {
  const turns = plan.art?.turns ?? NO_TURNS
  const out: CardRegion[] = plan.tiles.map((tile) => ({ rect: tile.rect, ...(tile.clip ? { clip: tile.clip } : {}), turn: tile.rotationDeg ?? 0 }))
  if (plan.note) out.push({ rect: plan.note.rect, turn: turns.note })
  if (plan.music) out.push({ rect: plan.music.rect, turn: turns.music })
  for (const mark of plan.provenance) out.push({ rect: mark.rect, turn: mark.role === 'sender' ? turns.sender : turns.brand })
  return out
}
