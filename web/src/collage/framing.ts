import { centerCoverBase, toCropWindow, type CropWindowInts, type NormalizedCrop } from './crop'

/**
 * A photo inside its fixed frame, moved and zoomed by hand. Android
 * `SlotFraming.kt` is the same code, and both read
 * `protocol/fixtures/slot-framing-v1.json`.
 *
 * `fx`, `fy` are the source point at the frame's centre, in fractions of the
 * photo; `z` is the zoom over the smallest picture that still fills the frame.
 * The record does not depend on the frame's shape, so a photo keeps its framing
 * from layout to layout. Only the quantized window it makes is ever sealed.
 */
export interface Framing {
  fx: number
  fy: number
  z: number
}

export interface Size {
  width: number
  height: number
}

export const FRAMING_ZOOM_MAX = 3
/** How far a pinch may stretch past the limits before it springs back. */
export const FRAMING_ZOOM_SLACK = 3.1

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value))

/** The nearest framing that leaves no empty edge; null for sizes that cannot be framed. */
export function settleFraming(source: Size, cell: Size, framing: Framing, zoomMax = FRAMING_ZOOM_MAX): Framing | null {
  const cover = centerCoverBase(source.width, source.height, cell.width, cell.height)
  if (cover === null || !Number.isFinite(framing.fx) || !Number.isFinite(framing.fy) || !Number.isFinite(framing.z)) return null
  const z = clamp(framing.z, 1, zoomMax)
  const halfWidth = cover.width / z / 2
  const halfHeight = cover.height / z / 2
  return { fx: clamp(framing.fx, halfWidth, 1 - halfWidth), fy: clamp(framing.fy, halfHeight, 1 - halfHeight), z }
}

/** What the frame shows, in fractions of the photo. */
export function framingCrop(source: Size, cell: Size, framing: Framing, zoomMax = FRAMING_ZOOM_MAX): NormalizedCrop | null {
  const settled = settleFraming(source, cell, framing, zoomMax)
  const cover = centerCoverBase(source.width, source.height, cell.width, cell.height)
  if (settled === null || cover === null) return null
  const width = cover.width / settled.z
  const height = cover.height / settled.z
  return {
    x: clamp(settled.fx - width / 2, 0, 1 - width),
    y: clamp(settled.fy - height / 2, 0, 1 - height),
    width,
    height,
  }
}

/** The sealed window of a framing. */
export function framingWindow(source: Size, cell: Size, framing: Framing, zoomMax = FRAMING_ZOOM_MAX): CropWindowInts | null {
  const crop = framingCrop(source, cell, framing, zoomMax)
  return crop === null ? null : toCropWindow(crop)
}

/** The framing behind a sealed window, so a hand starts from what is on screen. */
export function framingOf(source: Size, cell: Size, window: CropWindowInts): Framing | null {
  const cover = centerCoverBase(source.width, source.height, cell.width, cell.height)
  if (cover === null || window.width <= 0 || window.height <= 0) return null
  const z = Math.max((cover.width * 10_000) / window.width, (cover.height * 10_000) / window.height)
  return settleFraming(source, cell, { fx: (window.x + window.width / 2) / 10_000, fy: (window.y + window.height / 2) / 10_000, z })
}

/** The photo follows the finger; `dx`, `dy` are fractions of the frame. */
export function panFraming(source: Size, cell: Size, framing: Framing, dx: number, dy: number, zoomMax = FRAMING_ZOOM_MAX): Framing | null {
  const crop = framingCrop(source, cell, framing, zoomMax)
  if (crop === null) return null
  return settleFraming(source, cell, { fx: crop.x + crop.width / 2 - dx * crop.width, fy: crop.y + crop.height / 2 - dy * crop.height, z: framing.z }, zoomMax)
}

/** Zooms about a point of the frame (`px`, `py` in 0…1), which keeps its place under the fingers. */
export function zoomFraming(source: Size, cell: Size, framing: Framing, factor: number, px = 0.5, py = 0.5, zoomMax = FRAMING_ZOOM_MAX): Framing | null {
  const before = framingCrop(source, cell, framing, zoomMax)
  if (before === null || !(factor > 0)) return null
  const z = clamp(framing.z * factor, 1, zoomMax)
  const scale = clamp(framing.z, 1, zoomMax) / z
  const width = before.width * scale
  const height = before.height * scale
  return settleFraming(source, cell, {
    fx: before.x + px * before.width + (0.5 - px) * width,
    fy: before.y + py * before.height + (0.5 - py) * height,
    z,
  }, zoomMax)
}

/** Where the frame's own photo sits after swaps: for each slot, whose frame it took. */
export type Seating = readonly number[]

/** Two photos trade frames. Null when either is the video square, which lives only in its own. */
export function swapSeats(seats: Seating, a: number, b: number, video: number | null): number[] | null {
  if (a === b || a === video || b === video || !(a in seats) || !(b in seats)) return null
  const out = [...seats]
  out[a] = seats[b]!
  out[b] = seats[a]!
  return out
}
