import art from './postcardStampArt.json'
import { SENDER_PREFIX } from './model'
import { postmarkDate, STAMP_VARIANTS, type PostcardBackStamp } from './postcardBackStamp'

/**
 * The bundled postage: the curated cities with three colour stamps and a
 * landmark engraving each (the study's eight and the European issues), and
 * four neutral stamps and the Remanence mark for every other place. Drawn
 * once (tools/postcard-stamps/generate.mjs) and shipped byte-for-byte to
 * Android as `assets/postcard/stamp_art.json`; the Android `PostcardStamps`
 * reads the same file and keeps these rules.
 */

export type InkRole = 'ink' | 'accent' | 'sky' | 'dusk' | 'sun' | 'brick' | 'sand' | 'white'
export type PaletteId = 'blue' | 'coal' | 'wine' | 'ochre' | 'sage'
export type Palette = Record<InkRole, string>
export type Lang = 'en' | 'ru' | 'uk'

export interface ArtLayer {
  d: string
  fill?: string
  stroke?: string
  w?: number
  o?: number
  t?: number[]
}

export interface StampArt {
  motif: string
  names: Record<Lang, string>
  layers: ArtLayer[]
}

export interface Plate {
  width: number
  height: number
  layers: ArtLayer[]
}

export interface StampCity {
  id: string
  names: Record<Lang, string>
  aliases: string[]
  latin: string
  nation: string
  value: string
  engraving?: Plate
  stamps: StampArt[]
}

interface Registry {
  version: number
  stock: string
  text: string
  palettes: Record<PaletteId, Palette>
  frame: { width: number; height: number; window: number[]; edge: string; screen: string }
  postmark: { width: number; height: number; waves: string }
  mark: Plate
  cities: StampCity[]
  neutral: StampArt[]
}

export const STAMP_ART = art as unknown as Registry
/** Crisp matte white cardstock; never the front's colour, never parchment. */
export const STOCK = STAMP_ART.stock
/** Body ink on the stock: 12.5:1, legible whatever the front looks like. */
export const BACK_TEXT = STAMP_ART.text
export const CITIES: readonly StampCity[] = STAMP_ART.cities
export const NEUTRAL_STAMPS: readonly StampArt[] = STAMP_ART.neutral

export function cityById(id: string | null | undefined): StampCity | null {
  if (!id) return null
  return CITIES.find((city) => city.id === id) ?? null
}

function fold(value: string): string {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase().trim()
}

/** A typed place that names a curated city (any language, a few spellings), or null. */
export function matchCity(query: string): StampCity | null {
  const wanted = fold(query)
  if (wanted === '') return null
  return CITIES.find((city) =>
    city.id === wanted || fold(city.latin) === wanted || city.aliases.some((alias) => fold(alias) === wanted) ||
    Object.values(city.names).some((name) => fold(name) === wanted),
  ) ?? null
}

/** Cities whose name, Latin name or spelling starts with or contains the query; all when empty. */
export function searchCities(query: string): StampCity[] {
  const wanted = fold(query)
  if (wanted === '') return [...CITIES]
  const keys = (city: StampCity) => [city.id, city.latin, ...city.aliases, ...Object.values(city.names)].map(fold)
  const starts = CITIES.filter((city) => keys(city).some((key) => key.startsWith(wanted)))
  const within = CITIES.filter((city) => !starts.includes(city) && keys(city).some((key) => key.includes(wanted)))
  return [...starts, ...within]
}

/** The stamps a back can cycle through: the city's own, or the neutral prints. */
export function stampsFor(stamp: PostcardBackStamp | null | undefined): readonly StampArt[] {
  return cityById(stamp?.cityId)?.stamps ?? NEUTRAL_STAMPS
}

/** The next variant a tap on the stamp shows, wrapping at the end of the set. */
export function nextVariant(stamp: PostcardBackStamp | null | undefined): number {
  const count = Math.min(STAMP_VARIANTS, stampsFor(stamp).length)
  return ((stamp?.variant ?? 0) + 1) % count
}

/** What the back prints, resolved once for both layouts. */
export interface BackFace {
  city: StampCity | null
  art: StampArt
  variant: number
  count: number
  /** The landmark plate for top cities; null draws the large quiet Remanence mark (V4). */
  engraving: Plate | null
  /** "Rome" / "Дача у озера" in the reader's language, or null. */
  place: string | null
  /** dd.mm.yyyy, or '' when no date was chosen. */
  date: string
  /** The postmark's top line. */
  inscription: string
  /** The postmark's bottom line, '' for places outside the registry. */
  nation: string
  stampTitle: string
  stampValue: string
  stampLine: string
}

export function backFace(stamp: PostcardBackStamp | null | undefined, lang: Lang): BackFace {
  const city = cityById(stamp?.cityId)
  const stamps = city?.stamps ?? NEUTRAL_STAMPS
  const variant = Math.min(stamp?.variant ?? 0, STAMP_VARIANTS - 1) % stamps.length
  const art = stamps[variant]!
  const custom = stamp?.place ?? null
  // A slug from a newer registry still names the place, set in title case.
  const unknownSlug = city === null && stamp?.cityId ? titleSlug(stamp.cityId) : null
  const place = custom ?? (city ? city.names[lang] : unknownSlug)
  const date = postmarkDate(stamp?.dateIso ?? null)
  const inscription = city && custom === null ? city.latin : place !== null ? place.toLocaleUpperCase(lang) : 'REMANENCE'
  return {
    city,
    art,
    variant,
    count: stamps.length,
    engraving: city?.engraving ?? null,
    place,
    date,
    inscription,
    nation: city?.nation ?? '',
    stampTitle: city ? city.latin : 'REMANENCE',
    stampValue: city ? city.value : (stamp?.dateIso?.slice(0, 4) ?? ''),
    stampLine: city ? `${city.nation} · ${art.motif}` : art.motif,
  }
}

function titleSlug(slug: string): string {
  return slug.split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ')
}

/** "Rome · 13.06.2026", "Rome", "13.06.2026", or null. */
export function placeLine(face: BackFace): string | null {
  const parts = [face.place, face.date].filter((part): part is string => part !== null && part !== '')
  return parts.length === 0 ? null : parts.join(' · ')
}

/**
 * The front's style echoed in the back's inks: the most colourful of the front's
 * paints picks a tested palette (its blue, wine, ochre or sage), a front without
 * colour gets coal. Android `PostcardStamps.paletteFor` is the same rule.
 */
export function paletteFor(colors: readonly number[]): PaletteId {
  let best = { chroma: 0, hue: 0 }
  for (const color of colors) {
    const value = color >>> 0
    const alpha = ((value >>> 24) & 255) / 255
    if (alpha < 0.5) continue
    const r = ((value >>> 16) & 255) / 255
    const g = ((value >>> 8) & 255) / 255
    const b = (value & 255) / 255
    const max = Math.max(r, g, b)
    const min = Math.min(r, g, b)
    const chroma = max - min
    if (chroma <= best.chroma) continue
    let hue = 0
    if (max === r) hue = ((g - b) / chroma) % 6
    else if (max === g) hue = (b - r) / chroma + 2
    else hue = (r - g) / chroma + 4
    best = { chroma, hue: (hue * 60 + 360) % 360 }
  }
  if (best.chroma < 0.16) return 'coal'
  const hue = best.hue
  if (hue >= 15 && hue < 70) return 'ochre'
  if (hue >= 70 && hue < 170) return 'sage'
  if (hue >= 170 && hue < 285) return 'blue'
  return 'wine'
}

export function paletteOf(id: PaletteId): Palette {
  return STAMP_ART.palettes[id]
}

/** A role name or a literal colour from the drawing, in this palette. */
export function inkOf(palette: Palette, value: string | undefined): string {
  if (value === undefined) return 'none'
  return value.startsWith('#') ? value : palette[value as InkRole] ?? value
}

/**
 * The front's sender line → "@anna". Sealed lines read `From anna` (the
 * normalized handle has no `@`); older or hand-made lines may already carry
 * one. Android `PostcardStamps.senderHandle` is the same rule.
 */
export function senderHandle(marks: ReadonlyArray<{ kind: string; text: string }>): string | null {
  const sender = marks.find((mark) => mark.kind === 'sender')
  if (!sender) return null
  const rest = sender.text.startsWith(SENDER_PREFIX) ? sender.text.slice(SENDER_PREFIX.length) : sender.text
  const handle = /@?([\p{L}\p{N}._-]+)/u.exec(rest.trim())
  return handle ? `@${handle[1]}` : null
}
