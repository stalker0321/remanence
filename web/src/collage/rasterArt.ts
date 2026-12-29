import { useEffect, useSyncExternalStore } from 'react'

/**
 * Generated city artwork for the back: a full-bleed 3:4 picture that is framed,
 * recoloured, lettered and perforated here, and a landmark engraving kept as an
 * alpha mask. `tools/pack_postcard_art.py` writes the manifest and the files
 * (docs/postcard-raster-art.md). The bundle carries the manifest only; a file is
 * fetched from `/postcard-art/` when its city's back is shown. Android
 * `RasterArt.kt` keeps the same numbers.
 */

export interface RasterFile {
  width: number
  height: number
  hash: string
}

export interface RasterCity {
  slug: string
  stampLabel: string
  stampPrice: string
  country: string
  aliases: string[]
  /** Only for a city the drawn registry does not have. */
  names?: Record<'en' | 'ru' | 'uk', string>
  /** The content hashes of its prints, in the order a tap shows them; the sealed variant picks one. */
  stamps?: string[]
  engraving?: RasterFile
}

export const RASTER_VERSION = 2

/** The manifest's cities; none from a schema this build does not know. */
export function parseRasterManifest(value: unknown): RasterCity[] {
  const manifest = value as { version?: unknown; cities?: unknown } | null
  return manifest?.version === RASTER_VERSION && Array.isArray(manifest.cities) ? manifest.cities as RasterCity[] : []
}

/** "New Orleans", "new-orleans" and "neworleans" are one place (`match_key` in the packer). */
export function rasterKey(value: string): string {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}

const artUrl = (path: string, hash: string) => `${import.meta.env.BASE_URL}postcard-art/${path}.webp?v=${hash}`
/** The print a [variant] names; files are numbered from 1. */
export const stampUrl = (city: RasterCity, variant: number): string => artUrl(`stamps/${city.slug}-${variant + 1}`, city.stamps![variant]!)
export const engravingUrl = (city: RasterCity): string => artUrl(`engravings/${city.slug}`, city.engraving!.hash)

// ── Colour ────────────────────────────────────────────────────────────────

type Rgb = readonly [number, number, number]

export interface RasterPalette {
  ink: Rgb
  mid: Rgb
  warm: Rgb
  paper: Rgb
  /** False for the inks the artwork is already painted in. */
  recolor: boolean
}

/** The inks the artwork is generated in. */
export const NATIVE_PALETTE: RasterPalette = { ink: [28, 53, 87], mid: [100, 138, 174], warm: [215, 152, 62], paper: [246, 243, 232], recolor: false }

const rgb = (hex: string): Rgb => {
  const value = parseInt(hex.slice(1, 7), 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}
const css = (color: Rgb) => `rgb(${color[0]}, ${color[1]}, ${color[2]})`

/**
 * The card's palette as the artwork's four paints. The blue palette is the
 * artwork's own, so it is left alone; the paper takes a breath of the palette's sky.
 */
export function rasterPalette(id: string, roles: { ink: string; dusk: string; sun: string; sky: string }): RasterPalette {
  if (id === 'blue') return NATIVE_PALETTE
  const sky = rgb(roles.sky)
  const paper = NATIVE_PALETTE.paper.map((base, index) => Math.round(base + (sky[index]! - base) * 0.12)) as unknown as Rgb
  return { ink: rgb(roles.ink), mid: rgb(roles.dusk), warm: rgb(roles.sun), paper, recolor: true }
}

/** The approved mapping (`recolorImageData`): paper, warm accent, ink and mid tones by luminance and warmth, in place. */
export function recolorPixels(data: Uint8ClampedArray, palette: RasterPalette): void {
  if (!palette.recolor) return
  const { ink, mid, warm, paper } = palette
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 10) continue
    const r = data[i]!
    const g = data[i + 1]!
    const b = data[i + 2]!
    const lum = 0.299 * r + 0.587 * g + 0.114 * b
    const paperish = lum > 224 && Math.max(r, g, b) - Math.min(r, g, b) < 26
    const warmish = !paperish && r - b > 28 && lum > 95
    // Every branch is from + (to - from) * t.
    let from = paper
    let to = paper
    let t = 0
    let shade = 1
    if (warmish) {
      from = to = warm
      shade = 0.85 + 0.15 * Math.min(1, Math.max(0, (lum - 110) / 115))
    } else if (!paperish && lum < 95) {
      from = ink; to = mid; t = (lum / 95) * 0.28
    } else if (!paperish) {
      from = mid; to = paper; t = Math.min(1, (lum - 95) / 135) * 0.72
    }
    for (let c = 0; c < 3; c++) data[i + c] = Math.round((from[c]! + (to[c]! - from[c]!) * t) * shade)
  }
}

// ── The stamp ─────────────────────────────────────────────────────────────

/** The stamp's own units, 3:4. */
export const RASTER_STAMP = { width: 600, height: 800, art: { x: 56, y: 56, width: 488, height: 600 }, columns: 13, rows: 17, notch: 13.5 } as const
const FOOTER = { left: 70, right: 530, gap: 14, middle: 656 + 88 * 0.54, price: 44, minLabel: 22 }
/** Half the cap height of Nimbus Roman Bold: capitals stand centred on the footer's middle line. */
const HALF_CAPS = 0.338

export interface RasterFooter { label: number; price: number }

/**
 * Sizes for the city and its price on one line. The city starts at the preview's
 * steps (48, 38 past seven letters, 31 past nine) and shrinks into the room the
 * price leaves; past its floor both shrink together, so they never meet.
 * [labelWidth] and [priceWidth] are the widths at 1 px of type.
 */
export function rasterFooter(label: string, labelWidth: number, priceWidth: number): RasterFooter {
  const length = [...label].length
  const base = length > 9 ? 31 : length > 7 ? 38 : 48
  const room = FOOTER.right - FOOTER.left - FOOTER.gap
  const fitted = labelWidth > 0 ? Math.min(base, (room - priceWidth * FOOTER.price) / labelWidth) : base
  if (fitted >= FOOTER.minLabel) return { label: fitted, price: FOOTER.price }
  const both = Math.min(1, room / (labelWidth * FOOTER.minLabel + priceWidth * FOOTER.price))
  return { label: FOOTER.minLabel * both, price: FOOTER.price * both }
}

/** The part of the picture that covers the window, kept a little towards the sky. */
export function coverCrop(width: number, height: number): { x: number; y: number; width: number; height: number } {
  const ratio = RASTER_STAMP.art.width / RASTER_STAMP.art.height
  if (width / height > ratio) {
    const crop = height * ratio
    return { x: (width - crop) / 2, y: 0, width: crop, height }
  }
  const crop = width / ratio
  return { x: 0, y: (height - crop) * 0.35, width, height: crop }
}

export interface StampWords { label: string; price: string }

const FONT = 'StudySerif, Georgia, "Times New Roman", serif'

/** Draws the whole stamp [width] px wide; without [art] the window shows a plain sky. */
export function drawFramedStamp(
  ctx: CanvasRenderingContext2D, width: number, art: { source: CanvasImageSource; width: number; height: number } | null,
  words: StampWords, palette: RasterPalette,
): void {
  const { width: W, height: H, art: view, columns, rows, notch } = RASTER_STAMP
  const ink = css(palette.ink)
  ctx.save()
  ctx.scale(width / W, width / W)
  ctx.clearRect(0, 0, W, H)
  ctx.fillStyle = css(palette.paper)
  ctx.fillRect(0, 0, W, H)
  if (art !== null) {
    const crop = coverCrop(art.width, art.height)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(art.source, crop.x, crop.y, crop.width, crop.height, view.x, view.y, view.width, view.height)
  } else {
    ctx.globalAlpha = 0.18
    ctx.fillStyle = css(palette.mid)
    ctx.fillRect(view.x, view.y, view.width, view.height)
    ctx.globalAlpha = 1
  }
  ctx.strokeStyle = ink
  ctx.lineWidth = 4.5
  ctx.strokeRect(46, 46, 508, 708)
  ctx.lineWidth = 2.2
  ctx.strokeRect(56, 56, 488, 688)
  ctx.lineWidth = 3.2
  ctx.beginPath()
  ctx.moveTo(56, 656)
  ctx.lineTo(544, 656)
  ctx.stroke()

  const widthOf = (text: string) => { ctx.font = `700 100px ${FONT}`; return ctx.measureText(text).width / 100 }
  const footer = rasterFooter(words.label, widthOf(words.label), widthOf(words.price))
  ctx.fillStyle = ink
  ctx.textBaseline = 'alphabetic'
  ctx.font = `700 ${footer.label}px ${FONT}`
  ctx.textAlign = 'left'
  ctx.fillText(words.label, FOOTER.left, FOOTER.middle + footer.label * HALF_CAPS)
  ctx.font = `700 ${footer.price}px ${FONT}`
  ctx.textAlign = 'right'
  ctx.fillText(words.price, FOOTER.right, FOOTER.middle + footer.price * HALF_CAPS)

  ctx.globalCompositeOperation = 'destination-out'
  const cut = (x: number, y: number) => { ctx.beginPath(); ctx.arc(x, y, notch, 0, Math.PI * 2); ctx.fill() }
  for (let i = 1; i < columns; i++) { cut((W / columns) * i, 0); cut((W / columns) * i, H) }
  for (let j = 1; j < rows; j++) { cut(0, (H / rows) * j); cut(W, (H / rows) * j) }
  ctx.restore()
}

/** The mask filled with [ink] in one pass; the element's opacity is the watermark's tone. */
export function drawTintedMask(ctx: CanvasRenderingContext2D, mask: CanvasImageSource, width: number, height: number, ink: string): void {
  ctx.globalCompositeOperation = 'source-over'
  ctx.clearRect(0, 0, width, height)
  ctx.drawImage(mask, 0, 0, width, height)
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = ink
  ctx.fillRect(0, 0, width, height)
}

/** The drawn width for [target] device px: a few steps, so nearby sizes share one print. */
const BUCKETS = [96, 192, 288, 384, 576, 768]
export function stampBucket(target: number): number {
  return BUCKETS.find((bucket) => bucket >= target) ?? BUCKETS[BUCKETS.length - 1]!
}

/** A small least-recently-used cache. */
export class Lru<V> {
  private readonly entries = new Map<string, V>()
  constructor(private readonly limit: number) {}
  get(key: string): V | undefined {
    const value = this.entries.get(key)
    if (value !== undefined) { this.entries.delete(key); this.entries.set(key, value) }
    return value
  }
  set(key: string, value: V): void {
    this.entries.delete(key)
    this.entries.set(key, value)
    if (this.entries.size > this.limit) this.entries.delete(this.entries.keys().next().value!)
  }
}

const prints = new Lru<HTMLCanvasElement>(16)

function sheet(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

/** The finished stamp, from the cache when this city, palette and size were printed before. */
export function stampPrint(url: string, image: HTMLImageElement, words: StampWords, palette: RasterPalette, bucket: number, fontReady: boolean): HTMLCanvasElement {
  const key = [url, palette.ink, palette.paper, bucket, words.label, words.price].join('|')
  const known = prints.get(key)
  if (known !== undefined) return known
  const { naturalWidth: width, naturalHeight: height } = image
  let source: CanvasImageSource = image
  if (palette.recolor) {
    const canvas = sheet(width, height)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(image, 0, 0)
    try {
      const pixels = ctx.getImageData(0, 0, width, height)
      recolorPixels(pixels.data, palette)
      ctx.putImageData(pixels, 0, 0)
    } catch {
      // A browser that forbids reading canvases keeps the artwork's own inks.
    }
    source = canvas
  }
  const print = sheet(bucket, (bucket * 4) / 3)
  drawFramedStamp(print.getContext('2d')!, bucket, { source, width, height }, words, palette)
  if (fontReady) prints.set(key, print)
  return print
}

// ── Loading ───────────────────────────────────────────────────────────────

export type RasterImage = { status: 'loading' | 'failed'; image: null } | { status: 'ready'; image: HTMLImageElement }

const LOADING: RasterImage = { status: 'loading', image: null }
const FAILED: RasterImage = { status: 'failed', image: null }
const images = new Map<string, RasterImage>()
const pending = new Set<string>()
const listeners = new Set<() => void>()

/** Fetches and decodes the file once; one that failed (offline, missing) is tried again by the next back that wants it. */
export async function loadRasterImage(url: string, create: () => HTMLImageElement = () => new Image()): Promise<void> {
  if (pending.has(url) || images.get(url)?.status === 'ready') return
  pending.add(url)
  let result = FAILED
  try {
    const image = create()
    image.src = url
    await image.decode()
    result = { status: 'ready', image }
  } catch {
    // Stays FAILED: the drawn stamp and engraving take over.
  }
  pending.delete(url)
  images.set(url, result)
  for (const listener of [...listeners]) listener()
}

export function rasterImage(url: string | null): RasterImage {
  return (url === null ? undefined : images.get(url)) ?? LOADING
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/** The file for a component, which re-renders when it arrives or fails; null asks for nothing. */
export function useRasterImage(url: string | null): RasterImage {
  const read = () => rasterImage(url)
  const state = useSyncExternalStore(subscribe, read, read)
  useEffect(() => { if (url !== null) void loadRasterImage(url) }, [url])
  return state
}
