import { arrayBuffer, bytesToHex } from '../protocol/bytes'
import { CanonicalWriter, roundAwayFromZero } from './canonical'
import records from './styles.json'

export interface TextRole {
  font: string
  size: number
  weight: number
  italic: boolean
}

export interface CollageStyle {
  id: string
  version: string
  grammar: number
  palette: {
    paper: string
    ink: string
    sound: string
    soundInk: string
    surface: string
    edge: string
  }
  brand: TextRole
  sender: TextRole
  note: TextRole
  music: TextRole
  tracking: number
  surfaceMode: string
  /** Packs 5 to 7: up to four more colours, for the parts a layout names by number. */
  accents?: string[]
  /** Pack 6: the card back's own inks; absent, the front's most colourful paint picks a palette. */
  back?: BackTones
  /** Character styles only: how the word sits in the card; absent keeps the sealed mark as is. */
  wordmark?: Wordmark
}

/** Android `StyleRegistry.BackTones`: a stamp palette (`postcardStamps.ts`) with its ink and accent replaced. */
export interface BackTones {
  base: 'blue' | 'coal' | 'wine' | 'ochre' | 'sage'
  ink: string
  accent: string
}

/**
 * Android `StyleRegistry.Wordmark`: the word's case and colour at draw time,
 * and at seal time its alignment, orientation, or a swap with the sender's box.
 * Names are the Android enum names, as the canonical bytes carry them.
 */
export interface Wordmark {
  case: 'LOWER' | 'UPPER' | 'TITLE'
  ink: string | null
  align: 'LEFT' | 'CENTER' | 'RIGHT' | null
  orientation: 'HORIZONTAL' | 'VERTICAL_UP' | 'VERTICAL_DOWN' | null
  swapWithSender: boolean
}

export const CHARACTER_VERSION = 'character-1'

/** The postcard packs' styles (grammars 28–59), Android `PACK1_VERSION` … `PACK7_VERSION`. */
export const PACK1_VERSION = 'postcards-1-v1'
export const PACK2_VERSION = 'postcards-2-v1'
export const PACK3_VERSION = 'postcards-3-v1'
export const PACK4_VERSION = 'postcards-4-v1'
export const PACK5_VERSION = 'postcards-5-v1'
export const PACK6_VERSION = 'postcards-6-v1'
export const PACK7_VERSION = 'postcards-7-v1'
const PACK_VERSIONS = new Set([PACK1_VERSION, PACK2_VERSION, PACK3_VERSION, PACK4_VERSION, PACK5_VERSION, PACK6_VERSION, PACK7_VERSION])

/**
 * Android `PostcardPacks.enabled`: the packs are live, so senders get
 * their styles alongside the frozen families.
 */
export const POSTCARD_PACKS_OFFERED = true

/**
 * Android `StyleRegistry.CHARACTER_STYLES_OFFERED`: receivers open character
 * styles now; senders get them once Android offers them too.
 */
export const CHARACTER_STYLES_OFFERED = false

/** Old styles a character style replaces for senders once offered. */
const REPLACED_BY_CHARACTER = new Set(['blue-letter'])

/**
 * Android `REFINED_VERSION`: founder-approved refinements of the 33 frozen
 * treatments, new records under new ids so sealed capsules keep their digests.
 */
export const REFINED_VERSION = 'edition-2'

/** Android `REFINED_STYLES_OFFERED`: senders get the refinements. */
export const REFINED_STYLES_OFFERED = true

/** Android `REFINED_REPLACES`: original id → the refinement that takes its place for senders. */
export const REFINED_REPLACES: ReadonlyMap<string, string> = new Map([
  ['folio', 'tracing-paper'],
  ['aubergine', 'aubergine-r2'],
  ['lacquer', 'lacquer-r2'],
  ['correspondence', 'correspondence-r2'],
  ['brass', 'brass-r2'],
  ['ultraviolet', 'ultraviolet-r2'],
  ['orchid', 'amaranth-ink'],
  ['rose-stock', 'rose-stock-r2'],
  ['registration', 'registration-r2'],
  ['nocturne', 'nocturne-r2'],
])

const styles = new Map<string, CollageStyle>((records as CollageStyle[]).map((style) => [style.id, style]))
const digests = new Map<string, Promise<Uint8Array>>()

export const PALETTE_VERSION = 1

/** Android `AllFamilyV4Adapter.textType`: a style role as a sealed text type, line = ceil(size * 1.12). */
export function roleTextType(role: TextRole): { family: string; size: number; weight: number; italic: boolean; line: number } {
  return { family: role.font, size: role.size, weight: role.weight, italic: role.italic, line: Math.ceil(role.size * 1.12) }
}

export function styleById(id: string): CollageStyle | null {
  return styles.get(id) ?? null
}

export function styleIds(): string[] {
  return [...styles.keys()]
}

/** Old receivers cannot open a style they lack, so new styles stay hidden from senders until offered. */
export function offeredToSenders(
  style: CollageStyle,
  characterOffered = CHARACTER_STYLES_OFFERED,
  packsOffered = POSTCARD_PACKS_OFFERED,
  refinedOffered = REFINED_STYLES_OFFERED,
): boolean {
  if (PACK_VERSIONS.has(style.version)) return packsOffered
  if (style.version === CHARACTER_VERSION) return characterOffered
  if (style.version === REFINED_VERSION) return refinedOffered
  if (REPLACED_BY_CHARACTER.has(style.id)) return !characterOffered
  if (REFINED_REPLACES.has(style.id)) return !refinedOffered
  return true
}

/** The brand text as drawn; the sealed text stays `Remanence`. */
export function brandDisplay(style: CollageStyle, sealed: string): string {
  if (style.wordmark?.case === 'LOWER') return sealed.toLowerCase()
  if (style.wordmark?.case === 'UPPER') return sealed.toUpperCase()
  return sealed
}

/** Brand tracking counts toward the fit only for character styles, as on Android. */
export function markFitTracking(style: CollageStyle, kind: 'brand' | 'sender'): number {
  return kind === 'brand' && style.wordmark ? style.tracking : 0
}

export function canonicalStyleBytes(style: CollageStyle): Uint8Array {
  const out = new CanonicalWriter()
  out.ascii('STYD01')
  out.str(style.version)
  out.str(style.id)
  out.int(style.grammar)
  for (const key of ['paper', 'ink', 'sound', 'soundInk', 'surface', 'edge'] as const) {
    out.str(key)
    out.str(style.palette[key])
  }
  for (const role of [style.brand, style.sender, style.note, style.music]) {
    out.str(role.font)
    out.int(role.size)
    out.int(role.weight)
    out.byte(role.italic ? 1 : 0)
  }
  out.int(roundAwayFromZero(style.tracking * 1000))
  out.str(style.surfaceMode)
  // Older records end here, so their digests are unchanged.
  const mark = style.wordmark
  if (mark) {
    out.str(mark.case)
    out.str(mark.ink ?? '')
    out.str(mark.align ?? '')
    out.str(mark.orientation ?? '')
    out.byte(mark.swapWithSender ? 1 : 0)
  }
  if (style.accents) {
    out.int(style.accents.length)
    for (const accent of style.accents) out.str(accent)
  }
  if (style.back) {
    out.str('back')
    out.str(style.back.base)
    out.str(style.back.ink)
    out.str(style.back.accent)
  }
  return out.finish()
}

export function styleDigest(id: string): Promise<Uint8Array | null> {
  const style = styles.get(id)
  if (!style) return Promise.resolve(null)
  const cached = digests.get(id)
  if (cached) return cached
  const pending = crypto.subtle.digest('SHA-256', arrayBuffer(canonicalStyleBytes(style))).then((digest) => new Uint8Array(digest))
  digests.set(id, pending)
  return pending
}

export async function styleDigestHex(id: string): Promise<string | null> {
  const digest = await styleDigest(id)
  return digest ? bytesToHex(digest) : null
}

export function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false
  let diff = 0
  for (let i = 0; i < left.length; i++) diff |= (left[i] ?? 0) ^ (right[i] ?? 0)
  return diff === 0
}

export function opaqueColor(hex: string): number {
  if (!/^#[0-9a-f]{6}$/.test(hex)) throw new Error('PALETTE_COLOR')
  return (0xff000000 + Number.parseInt(hex.slice(1), 16)) >>> 0
}

export function cssColor(color: number): string {
  const value = color >>> 0
  const alpha = ((value >>> 24) & 255) / 255
  return `rgba(${(value >>> 16) & 255}, ${(value >>> 8) & 255}, ${value & 255}, ${alpha})`
}
