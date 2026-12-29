import { useEffect, useSyncExternalStore } from 'react'
import { fetchAsset } from '../auth/reach'
import artUrl from './postcardStampArt.json?url'
import index from './postcardStampIndex.json'
import rasterManifest from './postcardRasterManifest.json'
import { engravingUrl, parseRasterManifest, rasterKey, stampUrl, useRasterImage, type RasterCity, type RasterFile } from './rasterArt'
import { SENDER_PREFIX } from './model'
import type { BackTones } from './styles'
import { postmarkDate, STAMP_VARIANTS, type PostcardBackStamp } from './postcardBackStamp'

/**
 * The bundled postage. 308 cities wear generated artwork (rasterArt.ts,
 * `postcardRasterManifest.json`): two to four stamps and an engraving each.
 * Twelve more are still drawn, with three colour stamps and a landmark plate,
 * and four neutral stamps and the Remanence mark serve every other place. The
 * drawings (tools/postcard-stamps/generate.mjs) ship byte-for-byte to Android
 * as `assets/postcard/stamp_art.json`; the Android `PostcardStamps` reads the
 * same two files and keeps these rules.
 *
 * The web bundle carries only `postcardStampIndex.json` (web/tools/stamp-index.mjs:
 * every name and spelling, the neutral prints, frame, postmark and mark, no
 * city drawing), so search, matching and labels stay synchronous. The city
 * drawings are a hashed asset outside the offline shell, fetched once when a
 * drawn city's back is first shown and kept in memory (`useStampArt`).
 *
 * The stamp and the engraving stand each on its own: whatever the manifest or
 * the network does not give is drawn, by the neutral print and the mark for a
 * city without drawings.
 */

import type { Language } from '../i18n/languages'

export type InkRole = 'ink' | 'accent' | 'sky' | 'dusk' | 'sun' | 'brick' | 'sand' | 'white'
export type PaletteId = 'blue' | 'coal' | 'wine' | 'ochre' | 'sage'
export type Palette = Record<InkRole, string>
export type Lang = Language
/** City and print names are drawn data in three languages; every other reader gets the English one. */
export type LocalNames = Record<'en' | 'ru' | 'uk', string>
export const localName = (names: LocalNames, lang: Lang): string => (names as Partial<Record<Lang, string>>)[lang] ?? names.en

export interface ArtLayer {
  d: string
  fill?: string
  stroke?: string
  w?: number
  o?: number
  t?: number[]
}

/** A print's name; its drawing lives in the full art. */
export interface StampInfo {
  motif: string
  names: LocalNames
}

export interface StampArt extends StampInfo {
  layers: ArtLayer[]
}

export interface Plate {
  width: number
  height: number
  layers: ArtLayer[]
}

/** A curated city as the index knows it: names, spellings, postage, no drawing. */
export interface StampCity {
  id: string
  names: LocalNames
  aliases: string[]
  latin: string
  nation: string
  value: string
  /** The full art has a landmark plate for it. */
  engraved: boolean
  /** Its drawn prints; none for a city with generated stamps. */
  stamps: StampInfo[]
  raster?: RasterCity
}

/** A city in the full art (`postcardStampArt.json`). */
export interface ArtCity extends Omit<StampCity, 'engraved' | 'stamps' | 'raster'> {
  engraving?: Plate
  stamps: StampArt[]
}

interface Shared {
  version: number
  stock: string
  text: string
  palettes: Record<PaletteId, Palette>
  frame: { width: number; height: number; window: number[]; edge: string; screen: string }
  postmark: { width: number; height: number; waves: string }
  mark: Plate
  neutral: StampArt[]
}

/** The whole registry, Android's `stamp_art.json`. */
export interface Registry extends Shared {
  cities: ArtCity[]
}

export interface StampIndex extends Shared {
  cities: StampCity[]
}

export const STAMP_INDEX = index as unknown as StampIndex
/** Crisp matte white cardstock; never the front's colour, never parchment. */
export const STOCK = STAMP_INDEX.stock
/** Body ink on the stock: 12.5:1, legible whatever the front looks like. */
export const BACK_TEXT = STAMP_INDEX.text
export let CITIES: readonly StampCity[] = withRaster(STAMP_INDEX.cities, parseRasterManifest(rasterManifest))

/** The drawn cities with their generated artwork attached, then the cities only the manifest knows. */
export function withRaster(drawn: readonly StampCity[], raster: readonly RasterCity[]): StampCity[] {
  const bySlug = new Map(raster.map((entry) => [entry.slug, entry]))
  const ids = new Set(drawn.map((city) => city.id))
  return [
    ...drawn.map((city) => {
      const entry = bySlug.get(city.id)
      return entry ? { ...city, aliases: [...city.aliases, ...entry.aliases], raster: entry } : city
    }),
    ...raster.filter((entry) => !ids.has(entry.slug)).map((entry): StampCity => ({
      id: entry.slug,
      names: entry.names ?? { en: entry.stampLabel, ru: entry.stampLabel, uk: entry.stampLabel },
      aliases: entry.aliases, latin: entry.stampLabel, nation: entry.country, value: entry.stampPrice,
      engraved: false, stamps: [], raster: entry,
    })),
  ]
}

/** Another manifest, for tests. */
export function installRasterManifest(manifest: unknown): void {
  CITIES = withRaster(STAMP_INDEX.cities, parseRasterManifest(manifest))
}
export const NEUTRAL_STAMPS: readonly StampArt[] = STAMP_INDEX.neutral

let loadedArt: Registry | null = null
let pendingArt: Promise<Registry> | null = null
const artListeners = new Set<() => void>()

/** The full art once it has arrived, else null. */
export function stampArt(): Registry | null {
  return loadedArt
}

/** Hands over the full art (the fetch below, or a test reading the file). */
export function installStampArt(art: unknown): Registry {
  loadedArt = art as Registry
  for (const listener of [...artListeners]) listener()
  return loadedArt
}

/** Fetches the full art once; a failed fetch (offline) is tried again on the next call. */
export function loadStampArt(): Promise<Registry> {
  if (loadedArt !== null) return Promise.resolve(loadedArt)
  pendingArt ??= fetchAsset(artUrl, { credentials: 'omit' })
    .then((bytes) => JSON.parse(new TextDecoder().decode(bytes)) as unknown)
    .then((art) => installStampArt(art))
    .catch((error: unknown) => {
      pendingArt = null
      throw error
    })
  return pendingArt
}

function subscribeArt(listener: () => void): () => void {
  artListeners.add(listener)
  return () => { artListeners.delete(listener) }
}

/**
 * The full art for a component, null until it arrives; asks for it only when
 * [wanted] (a curated city is on the back). Re-renders when it arrives.
 */
export function useStampArt(wanted = true): Registry | null {
  const art = useSyncExternalStore(subscribeArt, stampArt, stampArt)
  useEffect(() => {
    if (wanted && art === null) loadStampArt().catch(() => {})
  }, [wanted, art])
  return art
}

export function cityById(id: string | null | undefined): StampCity | null {
  if (!id) return null
  return CITIES.find((city) => city.id === id) ?? null
}

/** Locale-independent: a Turkish browser must still read ISTANBUL as istanbul, not ıstanbul. */
export function fold(value: string): string {
  return value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim()
}

/** A typed place that names a curated city (any language, a few spellings), or null. */
export function matchCity(query: string): StampCity | null {
  const wanted = fold(query)
  if (wanted === '') return null
  return CITIES.find((city) =>
    city.id === wanted || fold(city.latin) === wanted || city.aliases.some((alias) => fold(alias) === wanted) ||
    Object.values(city.names).some((name) => fold(name) === wanted),
  ) ?? matchRasterCity(query)
}

/** A city with generated artwork by any spelling, spaces and hyphens aside. */
export function matchRasterCity(query: string | null | undefined): StampCity | null {
  const wanted = rasterKey(query ?? '')
  if (wanted === '') return null
  return CITIES.find((city) => city.raster !== undefined &&
    [city.id, city.latin, ...city.aliases, ...Object.values(city.names)].some((name) => rasterKey(name) === wanted)) ?? null
}

/**
 * The city on this back: the one sealed by id, else one with generated artwork
 * that the id or the sender's own words name (a card sealed before the city was curated).
 */
export function cityOf(stamp: PostcardBackStamp | null | undefined): StampCity | null {
  return cityById(stamp?.cityId) ?? matchRasterCity(stamp?.cityId ?? stamp?.place)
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

function printsOf(city: StampCity | null): readonly StampInfo[] {
  return city !== null && city.stamps.length > 0 ? city.stamps : NEUTRAL_STAMPS
}

/** How many prints a tap on the stamp cycles through: the city's generated ones, else its drawn or the neutral ones. */
export function variantCount(stamp: PostcardBackStamp | null | undefined): number {
  return countOf(cityOf(stamp))
}

function countOf(city: StampCity | null): number {
  return Math.min(STAMP_VARIANTS, city?.raster?.stamps?.length || printsOf(city).length)
}

/** The next variant a tap on the stamp shows, wrapping at the end of the set. */
export function nextVariant(stamp: PostcardBackStamp | null | undefined): number {
  return ((stamp?.variant ?? 0) + 1) % variantCount(stamp)
}

/** What the back prints, resolved once for both layouts. */
export interface BackFace {
  city: StampCity | null
  art: StampInfo
  /** The print's drawing; null while a city's art is still on its way. */
  layers: readonly ArtLayer[] | null
  variant: number
  count: number
  /** The landmark plate for top cities; null draws the large quiet Remanence mark (V4), or nothing while it loads. */
  engraving: Plate | null
  /** A curated city whose plate is coming: the back keeps its place blank rather than flash the mark. */
  plateLoading: boolean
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
  /** The generated stamp, printed instead of [layers]; [next] is the print a tap shows, null when there is only one. */
  rasterStamp: { url: string; next: string | null; label: string; price: string } | null
  /** The generated engraving, printed instead of [engraving]. */
  rasterPlate: { url: string; file: RasterFile } | null
}

/** Generated artwork that could not be fetched: the drawn art stands in for it. */
export interface RasterMissing { stamp?: boolean; plate?: boolean }

/** [art] is the full drawing (`stampArt()`), null while it loads: names and labels never wait for it. */
export function backFace(stamp: PostcardBackStamp | null | undefined, lang: Lang, art: Registry | null = loadedArt, missing: RasterMissing = {}): BackFace {
  const city = cityOf(stamp)
  const stamps = printsOf(city)
  const raster = city?.raster
  // The sealed variant alone picks the print, on both platforms, whether or not its file arrives.
  const count = countOf(city)
  const variant = Math.min(stamp?.variant ?? 0, STAMP_VARIANTS - 1) % count
  const rasterStamp = raster?.stamps?.length && !missing.stamp
    ? { url: stampUrl(raster, variant), next: count > 1 ? stampUrl(raster, (variant + 1) % count) : null, label: raster.stampLabel, price: raster.stampPrice } : null
  const rasterPlate = raster?.engraving && !missing.plate
    ? { url: engravingUrl(raster), file: raster.engraving } : null
  const drawnVariant = variant % stamps.length
  const info = stamps[drawnVariant]!
  const drawn = city === null ? null : art?.cities.find((entry) => entry.id === city.id) ?? null
  const layers = city === null || city.stamps.length === 0 ? NEUTRAL_STAMPS[drawnVariant]!.layers : drawn?.stamps[drawnVariant]?.layers ?? null
  const custom = stamp?.place ?? null
  // A slug from a newer registry still names the place, set in title case.
  const unknownSlug = city === null && stamp?.cityId ? titleSlug(stamp.cityId) : null
  const place = custom ?? (city ? localName(city.names, lang) : unknownSlug)
  const date = postmarkDate(stamp?.dateIso ?? null)
  const inscription = city && custom === null ? city.latin : place !== null ? place.toLocaleUpperCase(lang) : 'REMANENCE'
  return {
    city,
    art: rasterStamp ? { motif: rasterStamp.label, names: city!.names } : { motif: info.motif, names: info.names },
    layers,
    variant,
    count,
    engraving: rasterPlate ? null : drawn?.engraving ?? null,
    plateLoading: rasterPlate === null && city !== null && city.engraved && drawn === null,
    place,
    date,
    inscription,
    nation: city?.nation ?? '',
    stampTitle: city ? city.latin : 'REMANENCE',
    stampValue: city ? city.value : (stamp?.dateIso?.slice(0, 4) ?? ''),
    stampLine: city ? `${city.nation} · ${info.motif}` : info.motif,
    rasterStamp,
    rasterPlate,
  }
}

/**
 * The face for a component. It asks for the city's generated files, and for the
 * full drawing only when something of the city is still drawn from it.
 * [plate] is false for chrome that shows the stamp alone.
 */
export function useBackFace(stamp: PostcardBackStamp | null | undefined, lang: Lang, plate = true): BackFace {
  const wanted = backFace(stamp, lang, null)
  const missing: RasterMissing = {
    stamp: useRasterImage(wanted.rasterStamp?.url ?? null).status === 'failed',
    plate: useRasterImage(plate ? wanted.rasterPlate?.url ?? null : null).status === 'failed',
  }
  const face = backFace(stamp, lang, null, missing)
  const drawnStamp = face.rasterStamp === null && face.layers === null
  const art = useStampArt(drawnStamp || (plate && face.plateLoading))
  return art === null ? face : backFace(stamp, lang, art, missing)
}

function titleSlug(slug: string): string {
  return slug.split('-').map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(' ')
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
  return STAMP_INDEX.palettes[id]
}

const tonedPalettes = new Map<string, Palette>()

/** A tested palette with a style's own ink and accent; one object per set, so a drawn stamp is not drawn again. */
export function tonedPalette(tones: BackTones): Palette {
  const key = `${tones.base}/${tones.ink}/${tones.accent}`
  let palette = tonedPalettes.get(key)
  if (palette === undefined) tonedPalettes.set(key, palette = { ...paletteOf(tones.base), ink: tones.ink, accent: tones.accent })
  return palette
}

/** A role name or a literal colour from the drawing, in this palette. */
export function inkOf(palette: Palette, value: string | undefined): string {
  if (value === undefined) return 'none'
  return value.startsWith('#') ? value : palette[value as InkRole] ?? value
}

/**
 * The front's sender line → "@anna". Sealed lines read `From anna` (the
 * normalized handle has no `@`); older or hand-made lines may already carry
 * one ("from @anna", "От @anna"), and then that `@handle` wins over the line's
 * first word. Android `PostcardStamps.senderHandle` is the same rule.
 */
export function senderHandle(marks: ReadonlyArray<{ kind: string; text: string }>): string | null {
  const sender = marks.find((mark) => mark.kind === 'sender')
  if (!sender) return null
  // An `@handle` token: the `@` opens the line or follows white space.
  const at = /(?:^|[\s\p{Z}])@([\p{L}\p{N}._-]+)/u.exec(sender.text)
  if (at) return `@${at[1]}`
  const rest = sender.text.startsWith(SENDER_PREFIX) ? sender.text.slice(SENDER_PREFIX.length) : sender.text
  const handle = /@?([\p{L}\p{N}._-]+)/u.exec(rest.trim())
  return handle ? `@${handle[1]}` : null
}
