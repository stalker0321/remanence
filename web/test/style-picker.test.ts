import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { creatorChoices } from '../src/collage/creatorPreview'
import { bestPalettes, moodOfPixels, PALETTES_SHOWN, styleFit, type PhotoMood } from '../src/collage/photoMood'
import { placeDateWords } from '../src/collage/PlaceDateBar'
import { EMPTY_BACK_STAMP, encodeBackStamp, parseBackStamp } from '../src/collage/postcardBackStamp'
import { backFace, cityOf, matchCity } from '../src/collage/postcardStamps'
import { countryGrammar, isCountryGrammar, pickFamily, pickOrder, pickerPage, pickerPages, PICKER_SIZE, type PickEntry, type PickSignals } from '../src/collage/stylePicker'
import { PACK7_GRAMMAR_IDS } from '../src/collage/postcardPacks'
import { styleById, styleIds } from '../src/collage/styles'
import { NOTE, SENDER, TRACK, measurer, photos } from './packSeal'

/**
 * The chooser's rules. The same numbers are in Android's `StylePickerTest`:
 * `protocol/fixtures/style-picker-v1.json` pins the order both sides deal
 * (`STYLE_PICKER=write` records it again).
 */
const FILE = resolve(__dirname, '../../protocol/fixtures/style-picker-v1.json')

const NIGHT: PhotoMood = { darkness: 0.95, vividness: 0.8, warmth: 0.45, contrast: 0.6 }
const SUNSET: PhotoMood = { darkness: 0.4, vividness: 0.6, warmth: 0.8, contrast: 0.5 }
const FOG: PhotoMood = { darkness: 0.3, vividness: 0.05, warmth: 0.5, contrast: 0.1 }
const ALL = [5, 6, 11, 12, 17, 18, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59]

/** Numbers that look random and are the same everywhere (Park–Miller). */
function draws(seed: number): () => number {
  let state = seed
  return () => { state = (state * 48_271) % 2_147_483_647; return Math.round((state / 2_147_483_647) * 1000) / 1000 }
}
const entriesOf = (seed: number, ids: readonly number[] = ALL): PickEntry[] => {
  const next = draws(seed)
  return ids.map((id) => ({ grammar: `g${id}`, fit: next(), chance: next() }))
}
const still: PickSignals = { media: 3, landscape: 0, mood: null, faces: 0, things: 0, country: null }
const country = (order: readonly string[]) => order.slice(0, PICKER_SIZE).filter(isCountryGrammar)

describe('the first five and the next', () => {
  const moods = [null, NIGHT, SUNSET, FOG]
  const cases = Array.from({ length: 48 }, (_value, index) => {
    const signals: PickSignals = {
      media: index % 2 === 0 ? 3 : 4, landscape: index % 5, mood: moods[index % 4]!, faces: index % 3, things: (index >> 1) % 2,
      country: [null, 'g53', null, 'g56', 'g54', null, 'g57', 'g55'][index % 8]!,
    }
    if (signals.landscape > signals.media) signals.landscape = signals.media
    return { signals, entries: entriesOf(index + 1, index % 6 === 5 ? ALL.filter((id) => id % 3 === 0) : ALL) }
  })

  it('deals the same order on both platforms', () => {
    const dealt = cases.map(({ signals, entries }) => ({ signals, entries: entries.map((e) => [e.grammar, e.fit, e.chance]), order: pickOrder(entries, signals) }))
    if (process.env.STYLE_PICKER === 'write') {
      writeFileSync(FILE, `{\n  "format": "style-picker-v1",\n  "cases": [\n${dealt.map((entry) => `    ${JSON.stringify(entry)}`).join(',\n')}\n  ]\n}\n`)
    }
    expect(JSON.parse(readFileSync(FILE, 'utf8')).cases).toEqual(JSON.parse(JSON.stringify(dealt)))
  })

  it('shows five families at once, one country at most and only where the city is', () => {
    const places = new Set<number>()
    for (let seed = 1; seed <= 400; seed++) {
      for (const [media, wanted] of [[3, null], [4, null], [3, 'g53'], [4, 'g56'], [3, 'g57']] as const) {
        const order = pickOrder(entriesOf(seed), { ...still, media, country: wanted })
        const five = order.slice(0, PICKER_SIZE)
        expect(new Set(five.map(pickFamily)).size).toBe(PICKER_SIZE)
        expect(country(order)).toEqual(wanted === null ? [] : [wanted])
        if (wanted !== null) places.add(five.indexOf(wanted))
        if (media === 4) expect(five.includes('g6') || five.includes('g51')).toBe(false)
        // Nothing is lost and nothing comes twice.
        expect([...order].sort()).toEqual(ALL.map((id) => `g${id}`).sort())
      }
    }
    // The country layout takes its natural place among the first three, not always the first.
    expect([...places].sort()).toEqual([0, 1, 2])
  })

  it('does not show the same five to everyone', () => {
    const fives = Array.from({ length: 60 }, (_value, seed) => pickOrder(entriesOf(seed + 1), still).slice(0, PICKER_SIZE))
    expect(new Set(fives.map((five) => [...five].sort().join())).size).toBeGreaterThan(50)
    expect(new Set(fives.flat()).size).toBeGreaterThan(20)
  })

  it('answers the photos: lying ones bring matinee, a night set brings the night, four drop the crowded', () => {
    const share = (grammar: string, signals: Partial<PickSignals>) => Array.from({ length: 200 }, (_value, seed) =>
      pickOrder(entriesOf(seed + 1), { ...still, ...signals }).slice(0, PICKER_SIZE).includes(grammar)).filter(Boolean).length
    expect(share('g58', { landscape: 3 })).toBeGreaterThan(2 * share('g58', {}))
    expect(share('g52', { mood: NIGHT })).toBeGreaterThan(2 * share('g52', { mood: SUNSET }))
    expect(share('g59', { mood: FOG })).toBeGreaterThan(share('g59', { mood: NIGHT }))
    expect(share('g22', { faces: 2 })).toBeGreaterThan(share('g22', {}))
    expect(share('g51', { media: 3, mood: NIGHT })).toBeGreaterThan(0)
    expect(share('g51', { media: 4, mood: NIGHT })).toBe(0)
  })

  it('gives layouts not seen yet for every «more», then starts over', () => {
    const order = pickOrder(entriesOf(7), still)
    const pages = pickerPages(order.length)
    const seen = new Set<string>()
    for (let page = 0; page < pages; page++) for (const grammar of pickerPage(order, page)) {
      expect(seen.has(grammar)).toBe(false)
      seen.add(grammar)
    }
    expect(seen.size).toBe(order.length)
    expect(pickerPage(order, pages)).toEqual(pickerPage(order, 0))
    expect(pickerPage([], 3)).toEqual([])
  })
})

describe('the chooser on real drafts', () => {
  const preview = (sizes: Array<[number, number]>) => ({ id: 'c', sender: SENDER, photos: photos(sizes, false), note: NOTE, music: { artwork: false } })
  const order = (sizes: Array<[number, number]>, seed: string, over: object = {}) =>
    [...new Set(creatorChoices({ preview: preview(sizes), measurer, track: TRACK, seed, ...over }).map((view) => view.grammarId))]
  const THREE: Array<[number, number]> = [[1000, 1400], [1500, 1000], [1000, 1000]]
  const FOUR: Array<[number, number]> = [...THREE, [1200, 1000]]

  it('keeps the rules with the layouts these photos really have', () => {
    for (let draft = 0; draft < 12; draft++) {
      const plain = order(FOUR, `d${draft}`)
      const rome = order(FOUR, `d${draft}`, { country: 'g57' })
      expect(country(plain)).toEqual([])
      expect(country(rome)).toEqual(['g57'])
      expect(rome.indexOf('g57')).toBeLessThan(3)
      expect(new Set(rome.slice(0, 5).map(pickFamily)).size).toBe(5)
      for (const grammar of ['g6', 'g51']) expect(plain.slice(0, 5)).not.toContain(grammar)
    }
  }, 30_000)

  it('surfaces the four palettes nearest to the photos, and other photos bring others', () => {
    const palettes = (mood: PhotoMood, gid: number) => creatorChoices({ preview: preview(THREE), measurer, track: TRACK, seed: 'p', mood })
      .filter((view) => view.grammarId === `g${gid}`).map((view) => view.styleId).sort()
    for (const gid of PACK7_GRAMMAR_IDS) {
      const ids = styleIds().filter((id) => styleById(id)!.grammar === gid)
      expect(ids.length).toBeGreaterThanOrEqual(6)
      expect(ids.length).toBeLessThanOrEqual(8)
      const night = bestPalettes(ids, NIGHT)
      const day = bestPalettes(ids, moodOfPixels([250, 245, 235, 255, 200, 225, 240, 255])!)
      expect(night).toHaveLength(PALETTES_SHOWN)
      expect(new Set(night)).not.toEqual(new Set(day))
      const fit = styleFit(NIGHT)
      const hidden = ids.filter((id) => !night.includes(id))
      expect(Math.min(...night.map((id) => fit.get(id)!))).toBeGreaterThanOrEqual(Math.max(...hidden.map((id) => fit.get(id)!)))
      // Matinee needs lying photos, so this set has none of it.
      if (gid !== 58) expect(palettes(NIGHT, gid)).toEqual([...night].sort())
    }
  })
})

describe('the city on the content step', () => {
  it('brings its country layout and is the very stamp the back prints', () => {
    const wanted: Record<string, string | null> = { lisbon: 'g53', amsterdam: 'g54', prague: 'g55', vienna: 'g55', budapest: 'g55', tokyo: 'g56', rome: 'g57', paris: null }
    for (const [name, grammar] of Object.entries(wanted)) {
      const city = matchCity(name)
      expect(city, name).not.toBeNull()
      const stamp = { ...EMPTY_BACK_STAMP, cityId: city!.id, dateIso: '2026-06-13' }
      expect(countryGrammar(cityOf(stamp)?.nation), name).toBe(grammar)
      // One record: what the bar says, the back prints, and the recipient reads after sealing.
      const words = placeDateWords(stamp, 'en')
      const opened = parseBackStamp(encodeBackStamp(stamp)!)
      expect(opened).toEqual(stamp)
      const face = backFace(opened, 'en', null)
      expect([words.city, words.date], name).toEqual([face.place, face.date])
      expect(words.date).toBe('13.06.2026')
    }
  })

  it('asks for nothing: no city, no date, no layout, no bytes', () => {
    expect(placeDateWords(null, 'ru')).toEqual({ city: null, date: null })
    expect(countryGrammar(cityOf(null)?.nation)).toBeNull()
    expect(encodeBackStamp(null)).toBeNull()
    // A place of one's own shows on both, and picks no country.
    const own = { ...EMPTY_BACK_STAMP, place: 'Дача у озера' }
    expect(placeDateWords(own, 'ru')).toEqual({ city: 'Дача у озера', date: null })
    expect(countryGrammar(cityOf(own)?.nation)).toBeNull()
  })
})
