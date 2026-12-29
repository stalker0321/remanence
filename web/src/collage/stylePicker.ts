import { goldenHour, nightness, type PhotoMood } from './photoMood'

/**
 * Which layouts the sender sees first, and in what company. Android
 * `StylePicker.kt` is the same code with the same table and constants, and both
 * read `protocol/fixtures/style-picker-v1.json`.
 *
 * The chooser shows five layouts at a time. Every five come from five different
 * families, so no two look alike; the next five are always ones not seen yet.
 * The first five hold at most one country layout, and only when the sender
 * named a city there: it stands where its score puts it, never lower than third.
 */

/** Layouts on screen at once. */
export const PICKER_SIZE = 5

/** What the photos and the draft say about the layouts. */
export interface PickSignals {
  /** Photos and the video square together. */
  media: number
  /** How many of them lie (width over height at least 1.2). */
  landscape: number
  mood: PhotoMood | null
  /** Photos with a prominent face, and photos of a thing or a table; 0 without analysis. */
  faces: number
  things: number
  /** The country layout of the sender's city, or null. */
  country: string | null
}

/** A layout as the picker weighs it. */
export interface PickEntry {
  grammar: string
  /** How well its best palette suits the photos, 0…1; 0.5 when unknown. */
  fit: number
  /** The draft's own seeded place, 0…1. */
  chance: number
}

/** A sheet lying down, for the wide layouts. */
export const LANDSCAPE_ASPECT = 1.2

const FAMILIES: Record<string, readonly number[]> = {
  country: [53, 54, 55, 56, 57],
  cinema: [58, 33, 39, 12],
  quiet: [59, 29, 45],
  folded: [46, 47],
  slides: [49, 25, 28, 42],
  word: [48, 31, 5, 35],
  night: [51, 52],
  stage: [34, 38, 41, 44],
  journal: [21, 30, 32, 36],
  mass: [17, 27, 43, 11],
  mount: [18, 40, 50],
  music: [6, 20, 24],
  windows: [22, 23, 26, 37],
}

const FAMILY_OF: ReadonlyMap<string, string> = new Map<string, string>(Object.entries(FAMILIES).flatMap(([family, ids]) => ids.map((id) => [`g${id}`, family] as const)))

/** Layouts of one family look alike at a thumbnail's size; an unknown one is a family of its own. */
export function pickFamily(grammar: string): string {
  return FAMILY_OF.get(grammar) ?? grammar
}

export function isCountryGrammar(grammar: string): boolean {
  return FAMILY_OF.get(grammar) === 'country'
}

/** The layouts the owner likes best among the older ones. */
const LIKED = new Set(['g49', 'g48', 'g43', 'g17', 'g37', 'g47', 'g46', 'g28', 'g21', 'g45', 'g52', 'g5', 'g50'])
/** Crowded with four photos: never among the first five there. */
const CROWDED = new Set(['g6', 'g51'])
/** Frames narrow enough to be hard on a face. */
const NARROW = new Set(['g39', 'g42', 'g33', 'g12'])

const COUNTRY_BY_NATION: Record<string, string> = {
  PORTUGAL: 'g53',
  NEDERLAND: 'g54', 'BELGIË': 'g54', BELGIQUE: 'g54',
  'ČESKO': 'g55', 'ÖSTERREICH': 'g55', 'MAGYARORSZÁG': 'g55', SLOVENSKO: 'g55',
  NIPPON: 'g56',
  ITALIA: 'g57',
}

/** The country layout for a stamp city's nation, as the stamp index writes it. */
export function countryGrammar(nation: string | null | undefined): string | null {
  return nation === null || nation === undefined ? null : COUNTRY_BY_NATION[nation] ?? null
}

/** Lower comes first. */
export function pickScore(entry: PickEntry, signals: PickSignals): number {
  const { grammar } = entry
  const mood = signals.mood
  const lying = signals.media > 0 ? signals.landscape / signals.media : 0
  let score = 0.45 * (1 - entry.fit) + 0.35 * entry.chance
  if (LIKED.has(grammar)) score -= 0.12
  if (isCountryGrammar(grammar)) score += grammar === signals.country ? -0.12 : 0.3
  if (grammar === 'g58') score += lying >= 0.5 ? -0.25 : 0.1
  if ((grammar === 'g12' || grammar === 'g33') && lying >= 0.75) score -= 0.08
  if (grammar === 'g59') score -= 0.06
  if (mood !== null) {
    const night = nightness(mood)
    if (grammar === 'g51' || grammar === 'g52') score += night >= 0.5 ? -0.25 : 0.08
    if (grammar === 'g59' || grammar === 'g29') score += night >= 0.5 ? 0.12 : -0.06 * (1 - mood.vividness)
    if (goldenHour(mood) && (grammar === 'g58' || grammar === 'g43' || grammar === 'g46')) score -= 0.05
  }
  if (signals.faces > 0) {
    if (grammar === 'g22' || grammar === 'g27') score -= 0.06
    if (NARROW.has(grammar)) score += 0.1
  }
  if (signals.things > 0 && (grammar === 'g59' || grammar === 'g49' || grammar === 'g21')) score -= 0.05
  return score
}

/** Every layout, in the order the chooser deals them out five by five. */
export function pickOrder(entries: readonly PickEntry[], signals: PickSignals): string[] {
  const scored = entries.map((entry) => ({ grammar: entry.grammar, score: pickScore(entry, signals) }))
  scored.sort((a, b) => a.score - b.score || Number(a.grammar.slice(1)) - Number(b.grammar.slice(1)))
  let left = scored.map((entry) => entry.grammar)
  const out: string[] = []
  while (left.length > 0) {
    const first = out.length === 0
    const held = (grammar: string): boolean => first &&
      ((signals.media >= 4 && CROWDED.has(grammar)) || (isCountryGrammar(grammar) && grammar !== signals.country))
    const batch: string[] = []
    const families = new Set<string>()
    const take = (grammar: string): void => {
      batch.push(grammar)
      families.add(pickFamily(grammar))
    }
    for (const grammar of left) {
      if (batch.length === PICKER_SIZE) break
      if (!held(grammar) && !families.has(pickFamily(grammar))) take(grammar)
    }
    if (first && signals.country !== null && left.includes(signals.country)) {
      const at = batch.indexOf(signals.country)
      if (at < 0 && batch.length === PICKER_SIZE) batch.pop()
      if (at > 2) batch.splice(at, 1)
      if (at < 0 || at > 2) batch.splice(2, 0, signals.country)
    }
    // Too few families are left: the best of the rest, a repeated family before a held layout.
    for (const pass of [false, true]) for (const grammar of left) {
      if (batch.length < PICKER_SIZE && !batch.includes(grammar) && (pass || !held(grammar))) batch.push(grammar)
    }
    out.push(...batch)
    left = left.filter((grammar) => !batch.includes(grammar))
  }
  return out
}

/** The five layouts of one page; pages go round, so «more» never runs dry. */
export function pickerPage<T>(items: readonly T[], page: number): T[] {
  const pages = pickerPages(items.length)
  if (pages === 0) return []
  const at = ((page % pages) + pages) % pages
  return items.slice(at * PICKER_SIZE, (at + 1) * PICKER_SIZE)
}

export function pickerPages(count: number): number {
  return Math.ceil(count / PICKER_SIZE)
}
