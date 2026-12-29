import { PACK6_VERSION, styleById, styleIds } from './styles'

/**
 * The mood of a photo set and how well each bundled style's palette suits it.
 * Plain arithmetic over a few thousand sampled pixels; Android's `PhotoMood.kt`
 * is the same code with the same constants, and both have the same golden test.
 *
 * The result only orders the chooser. It never hides, changes or seals a style.
 */
export interface PhotoMood {
  /** 0 bright … 1 dark. */
  darkness: number
  /** 0 grey … 1 saturated, loud colour. */
  vividness: number
  /** 0 cold … 0.5 neutral … 1 warm. */
  warmth: number
  /** 0 flat haze … 1 full range from black to white. */
  contrast: number
}

/** Photos are read as a grid of this many points per side. */
export const MOOD_GRID = 48

const clamp = (value: number): number => Math.min(1, Math.max(0, value))

/** One photo's mood from sRGB pixels, four bytes each; alpha is ignored. Null when there are none. */
export function moodOfPixels(rgba: ArrayLike<number>): PhotoMood | null {
  const count = Math.floor(rgba.length / 4)
  if (count === 0) return null
  const lumas = new Float64Array(count)
  const chromas = new Float64Array(count)
  let lumaSum = 0
  let chromaSum = 0
  let warmthSum = 0
  for (let index = 0; index < count; index++) {
    const r = rgba[index * 4]! / 255
    const g = rgba[index * 4 + 1]! / 255
    const b = rgba[index * 4 + 2]! / 255
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b
    const chroma = Math.max(r, g, b) - Math.min(r, g, b)
    lumas[index] = luma
    chromas[index] = chroma
    lumaSum += luma
    chromaSum += chroma
    warmthSum += r - b
  }
  lumas.sort()
  chromas.sort()
  const at = (sorted: Float64Array, part: number): number => sorted[Math.floor(part * (count - 1))]!
  // Neon on black is mostly black: the loud tenth of the pixels counts as much as the average.
  const vivid = (chromaSum / count + at(chromas, 0.9)) / 2
  return {
    darkness: clamp((0.7 - lumaSum / count) / 0.5),
    vividness: clamp((vivid - 0.08) / 0.42),
    warmth: clamp(0.5 + (warmthSum / count) * 1.6),
    contrast: clamp((at(lumas, 0.95) - at(lumas, 0.05) - 0.3) / 0.6),
  }
}

/** The set's mood: every photo counts the same. */
export function combineMoods(moods: readonly PhotoMood[]): PhotoMood | null {
  if (moods.length === 0) return null
  const mean = (pick: (mood: PhotoMood) => number): number => moods.reduce((sum, mood) => sum + pick(mood), 0) / moods.length
  return {
    darkness: mean((mood) => mood.darkness),
    vividness: mean((mood) => mood.vividness),
    warmth: mean((mood) => mood.warmth),
    contrast: mean((mood) => mood.contrast),
  }
}

/** Samples already decoded photos; null without a canvas or when nothing can be read. */
export function moodOfImages(images: readonly CanvasImageSource[]): PhotoMood | null {
  try {
    const canvas = document.createElement('canvas')
    canvas.width = MOOD_GRID
    canvas.height = MOOD_GRID
    const context = canvas.getContext('2d', { willReadFrequently: true })
    if (context === null) return null
    const moods: PhotoMood[] = []
    for (const image of images) {
      context.clearRect(0, 0, MOOD_GRID, MOOD_GRID)
      context.drawImage(image, 0, 0, MOOD_GRID, MOOD_GRID)
      const mood = moodOfPixels(context.getImageData(0, 0, MOOD_GRID, MOOD_GRID).data)
      if (mood !== null) moods.push(mood)
    }
    context.clearRect(0, 0, MOOD_GRID, MOOD_GRID)
    return combineMoods(moods)
  } catch {
    return null
  }
}

function channels(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16)
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255]
}

/** What the card looks like at arm's length: mostly paper, some surface and band, a little edge. */
function rawProfile(id: string): [number, number, number, number] {
  const palette = styleById(id)!.palette
  const paper = channels(palette.paper)
  const surface = channels(palette.surface)
  const sound = channels(palette.sound)
  const edge = channels(palette.edge)
  const ink = channels(palette.ink)
  const mix = (of: (c: [number, number, number]) => number): number => 0.5 * of(paper) + 0.2 * of(surface) + 0.2 * of(sound) + 0.1 * of(edge)
  const luma = (c: [number, number, number]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  return [
    1 - mix(luma),
    mix((c) => Math.max(...c) - Math.min(...c)),
    mix((c) => c[0] - c[2]),
    Math.abs(luma(ink) - luma(paper)),
  ]
}

/** Places each value among all of them, 0 lowest … 1 highest; equal values share their middle place. */
function places(values: readonly number[]): number[] {
  if (values.length < 2) return values.map(() => 0.5)
  return values.map((value) => {
    let less = 0
    let equal = 0
    for (const other of values) {
      if (other < value) less++
      else if (other === value) equal++
    }
    return (less + (equal - 1) / 2) / (values.length - 1)
  })
}

/** Darkness leads, contrast matters least. */
const WEIGHTS = [0.4, 0.25, 0.2, 0.15] as const

/** How much closer the after-dark styles (pack 6) stand to a night set than their palettes alone say. */
const NIGHT_LIFT = 0.15

/** 0 by day … 1 for a set shot after dark: concerts, clubs, night streets. */
export function nightness(mood: PhotoMood): number {
  return clamp((mood.darkness - 0.6) / 0.3)
}

/** Warm light on a scene that is neither night nor grey: late sun. */
export function goldenHour(mood: PhotoMood): boolean {
  return mood.warmth >= 0.62 && nightness(mood) < 0.5 && mood.vividness >= 0.25
}

let profiles: { ids: string[]; dims: number[][] } | null = null

function styleProfiles(): { ids: string[]; dims: number[][] } {
  if (profiles !== null) return profiles
  const ids = styleIds().sort()
  const raw = ids.map(rawProfile)
  profiles = { ids, dims: [0, 1, 2, 3].map((dim) => places(raw.map((profile) => profile[dim]!))) }
  return profiles
}

/**
 * How well each bundled style suits the mood: 1 the best of the whole registry,
 * 0 the worst. It depends on the mood alone, so a style keeps its fit whichever
 * layouts happen to be drawable.
 */
export function styleFit(mood: PhotoMood): Map<string, number> {
  const { ids, dims } = styleProfiles()
  const wanted = [mood.darkness, mood.vividness, mood.warmth, mood.contrast]
  const lift = NIGHT_LIFT * nightness(mood)
  const near = ids.map((id, index) => {
    let distance = styleById(id)!.version === PACK6_VERSION ? -lift : 0
    for (let dim = 0; dim < 4; dim++) distance += WEIGHTS[dim]! * Math.abs(dims[dim]![index]! - wanted[dim]!)
    return -distance
  })
  const fit = places(near)
  return new Map(ids.map((id, index) => [id, fit[index]!]))
}

/** How many palettes of a pack 7 layout a photo set is offered. */
export const PALETTES_SHOWN = 4

/**
 * The palettes of one layout that suit these photos best, best first; `ids` in
 * the registry's own order, which stands when there is no mood. Android
 * `StyleMood.bestPalettes`.
 */
export function bestPalettes(ids: readonly string[], mood: PhotoMood | null, count = PALETTES_SHOWN): string[] {
  if (mood === null) return ids.slice(0, count)
  const fit = styleFit(mood)
  return ids.map((id, index) => ({ id, index, fit: fit.get(id) ?? 0.5 }))
    .sort((a, b) => b.fit - a.fit || a.index - b.index)
    .slice(0, count)
    .map((entry) => entry.id)
}

/** The palette decides more than chance, yet the draft's own order still shows through. */
const MOOD_SHARE = 0.65

/** Lower comes first. `chance` is the draft's seeded place, 0…1. */
export function moodOrderKey(fit: number | undefined, chance: number): number {
  return MOOD_SHARE * (1 - (fit ?? 0.5)) + (1 - MOOD_SHARE) * chance
}
