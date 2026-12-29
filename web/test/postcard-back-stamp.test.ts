import { existsSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import artJson from '../src/collage/postcardStampArt.json'
import indexJson from '../src/collage/postcardStampIndex.json'
import { stampIndexOf } from '../tools/stamp-index.mjs'
import { layoutCreatorNote } from '../src/collage/creatorNote'
import { creatorScene, plannerFromTextMeasurer, previewCandidates } from '../src/collage/creatorPreview'
import { captureFrozenRenderedPlan } from '../src/collage/frozenRenderedPlan'
import { buildFrozenExpression } from '../src/collage/frozenExpression'
import { encodeContentManifest } from '../src/collage/manifest'
import { parseContentManifest } from '../src/collage/wire'
import { styleById, styleIds } from '../src/collage/styles'
import { freezeSelection } from '../src/create/creatorFreeze'
import { protoBytes } from '../src/protocol/proto'
import type { ResolvedExpression } from '../src/collage/model'
import type { TextMeasurer } from '../src/collage/prepare'
import {
  BACK_STAMP_FIELD,
  EMPTY_BACK_STAMP,
  backStampField,
  dateIsoValid,
  encodeBackStamp,
  parseBackStamp,
  postmarkDate,
  todayIso,
  type PostcardBackStamp,
} from '../src/collage/postcardBackStamp'
import {
  BACK_TEXT,
  CITIES,
  NEUTRAL_STAMPS,
  STAMP_INDEX,
  STOCK,
  backFace,
  cityById,
  fold as stampFold,
  installStampArt,
  stampArt,
  matchCity,
  nextVariant,
  paletteFor,
  tonedPalette,
  searchCities,
  senderHandle,
  variantCount,
  type PaletteId,
} from '../src/collage/postcardStamps'

// The full drawing, as the browser fetches it once; names and search never need it.
const STAMP_ART = installStampArt(artJson)

const CAPSULE = Uint8Array.from({ length: 16 }, (_value, index) => 0xa0 + index)
const CANDIDATE = 'cand-1'
const measurer: TextMeasurer = {
  measure(request) {
    return { width: request.text.length * 10, height: request.line, hasVisualOverflow: false }
  },
}
const hexHash = (index: number) => `${(index + 1).toString(16).padStart(2, '0')}`.repeat(32)

/** The manifest suite's fixture: a 3-photo `press` card with a short note. */
async function expressionFor(note: string | null): Promise<ResolvedExpression> {
  const source = Array.from({ length: 3 }, (_, index) => ({ contentId: `p${index}`, width: 1000, height: 1000, contentHash: hexHash(index) }))
  const style = styleById('press')!
  const view = previewCandidates(
    { id: 'creator', sender: 'sergio', photos: source, note, music: null },
    undefined,
    plannerFromTextMeasurer(measurer, 640, 640, style.note),
  )[0]!
  const scene = creatorScene({
    view, styleId: 'press', senderHandle: 'sergio', noteText: note,
    photos: new Map(source.map((photo) => [photo.contentId, { width: photo.width, height: photo.height }])),
    track: null, measurer,
  })
  const noteLayout = scene.note
    ? layoutCreatorNote(scene.note.text,
      { font: scene.note.family, weight: scene.note.weight, italic: scene.note.italic, size: scene.note.size, line: scene.note.line },
      scene.note.region,
      (line) => measurer.measure({ text: line, family: scene.note!.family, size: scene.note!.size, weight: scene.note!.weight,
        italic: scene.note!.italic, line: scene.note!.line, maxWidth: Number.POSITIVE_INFINITY, maxHeight: Number.POSITIVE_INFINITY, softWrap: false }).width)
    : null
  const renderedPlan = captureFrozenRenderedPlan({ scene, noteLayout, branchId: view.branch, styleId: 'press', styleVersion: style.version })
  const result = freezeSelection({
    branchId: view.branch, styleId: 'press', styleVersion: style.version, senderHandle: 'sergio',
    slots: view.slots.map((slot, index) => ({ contentId: slot.photoId, ordinal: index, contentHash: hexHash(index),
      widthPx: source[index]!.width, heightPx: source[index]!.height, crop: { ...slot.crop } })),
    note, noteRegion: scene.note ? { ...scene.note.region } : null, noteFits: true, track: null,
    ownerId: 'owner-1', sessionGeneration: 7, recipient: { userId: 'u-1', keyBundleId: 'b-1', directoryVersion: 'd-1' },
    renderedKey: 'rk-1', renderedPlan, createdAtMs: 1,
  })
  if (!result.ok) throw new Error('freeze failed')
  const built = await buildFrozenExpression(result.frozen, 17n)
  if (!built.ok) throw new Error(built.reason)
  return built.expression
}

const blobsFor = (expression: ResolvedExpression) =>
  new Map(expression.input.photos.map((photo, index) => [photo.contentId, Uint8Array.from({ length: 16 }, () => index + 1)]))

async function manifest(backStamp?: PostcardBackStamp | null, letter: string | null = null): Promise<Uint8Array> {
  const expression = await expressionFor('Probe note text.')
  const encoded = await encodeContentManifest({ expression, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: blobsFor(expression), letter, backStamp })
  if (!encoded.ok) throw new Error(`encode failed: ${encoded.reason}`)
  return encoded.bytes
}

const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString('hex')

/**
 * Golden: this fixture's manifest as the released encoder (before field 11)
 * wrote it. Absent, null and empty stamps must keep these exact bytes.
 */
const GOLDEN_PLAIN_SHA256 = 'cbc84bf0b0030e04c3204892a38561bc3b280b3f8832bd70579b24f798d998b3'

describe('PostcardBackStamp on the wire (ContentManifest field 11)', () => {
  it('writes zero bytes when nothing was chosen, so the released manifest stays byte-identical', async () => {
    const plain = await manifest()
    expect(sha(plain)).toBe(GOLDEN_PLAIN_SHA256)
    for (const empty of [null, undefined, EMPTY_BACK_STAMP, { ...EMPTY_BACK_STAMP }]) {
      expect(hex(await manifest(empty))).toBe(hex(plain))
    }
    expect(encodeBackStamp(EMPTY_BACK_STAMP)).toBeNull()
    expect(backStampField(null).length).toBe(0)
    expect((await parseContentManifest(plain)).backStamp).toBeNull()
  })

  it('appends exactly one field-11 record after field 10 and reads it back', async () => {
    const plain = await manifest()
    const stamp: PostcardBackStamp = { cityId: 'rome', place: null, dateIso: '2026-06-13', variant: 2 }
    const stamped = await manifest(stamp)
    const record = backStampField(stamp)
    expect(BACK_STAMP_FIELD).toBe(11)
    expect(record[0]).toBe((11 << 3) | 2)
    // city_id = 1, date_iso = 3, variant = 4; place absent.
    expect(hex(record)).toBe('5a14' + '0a04' + hex(new TextEncoder().encode('rome')) + '1a0a' + hex(new TextEncoder().encode('2026-06-13')) + '2002')
    expect(hex(stamped)).toBe(hex(plain) + hex(record))
    expect((await parseContentManifest(stamped)).backStamp).toEqual(stamp)
  })

  it('round-trips a custom place, a letter beside it, and omits variant 0', async () => {
    const stamp: PostcardBackStamp = { cityId: null, place: 'Дача у озера', dateIso: '2026-08-18', variant: 0 }
    const payload = encodeBackStamp(stamp)!
    const place = new TextEncoder().encode('Дача у озера')
    // place = 2 and date_iso = 3 only: no city, no variant record for 0.
    expect(hex(payload)).toBe('12' + place.length.toString(16).padStart(2, '0') + hex(place) + '1a0a' + hex(new TextEncoder().encode('2026-08-18')))
    expect(parseBackStamp(payload)).toEqual(stamp)
    const parsed = await parseContentManifest(await manifest(stamp, 'Long letter text.'))
    expect(parsed.backStamp).toEqual(stamp)
    expect(parsed.letter).toBe('Long letter text.')
    // Only a stamp tap, no place or date: still a record.
    expect(parseBackStamp(encodeBackStamp({ ...EMPTY_BACK_STAMP, variant: 3 })!)).toEqual({ ...EMPTY_BACK_STAMP, variant: 3 })
  })

  it('refuses out-of-bounds stamps on encode and fails closed on forged bytes', async () => {
    const expression = await expressionFor('Probe note text.')
    const base = { expression, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: blobsFor(expression) }
    for (const bad of [
      { cityId: 'Rome', place: null, dateIso: null, variant: 0 },
      { cityId: null, place: ' padded', dateIso: null, variant: 0 },
      { cityId: null, place: 'x'.repeat(49), dateIso: null, variant: 0 },
      { cityId: null, place: 'two\nlines', dateIso: null, variant: 0 },
      { cityId: null, place: null, dateIso: '2026-02-30', variant: 0 },
      { cityId: null, place: null, dateIso: '13.06.2026', variant: 0 },
      { cityId: 'rome', place: null, dateIso: null, variant: 4 },
    ]) {
      expect(await encodeContentManifest({ ...base, backStamp: bad })).toMatchObject({ ok: false, reason: 'back-stamp' })
    }
    const plain = await manifest()
    const forge = async (payload: Uint8Array) => parseContentManifest(new Uint8Array([...plain, ...protoBytes(11, payload)]))
    await expect(forge(new Uint8Array(0))).rejects.toThrow() // an empty record nobody wrote
    await expect(forge(new Uint8Array([0x20, 0x07]))).rejects.toThrow() // variant 7
    await expect(forge(new Uint8Array([0x2a, 0x01, 0x41]))).rejects.toThrow() // unknown field 5
    await expect(forge(new Uint8Array([0x12, 0x02, 0xc3, 0x28]))).rejects.toThrow() // bad UTF-8
    const twice = new Uint8Array([...plain, ...backStampField({ ...EMPTY_BACK_STAMP, variant: 1 }), ...backStampField({ ...EMPTY_BACK_STAMP, variant: 2 })])
    await expect(parseContentManifest(twice)).rejects.toThrow()
  })

  it('validates calendar dates and prints them as the postmark does', () => {
    expect(dateIsoValid('2028-02-29')).toBe(true)
    expect(dateIsoValid('2026-02-29')).toBe(false)
    expect(postmarkDate('2026-06-13')).toBe('13.06.2026')
    expect(postmarkDate(null)).toBe('')
    expect(todayIso(new Date(2026, 11, 12, 23, 59))).toBe('2026-12-12')
  })
})

describe('bundled city stamps and the V4 fallback', () => {
  it('keeps the curated cities in their order, draws those without generated art, and four neutral prints', () => {
    const ids = STAMP_INDEX.cities.map((city) => city.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.slice(0, 29)).toEqual([
      'rome', 'nijmegen', 'kyoto', 'paris', 'amsterdam', 'kyiv', 'tokyo', 'lisbon',
      // The first European issue.
      'london', 'barcelona', 'venice', 'florence', 'milan', 'naples', 'prague', 'vienna',
      'berlin', 'budapest', 'athens', 'santorini', 'istanbul', 'krakow', 'lviv', 'stockholm',
      // The second sheet (Amsterdam above is redrawn on it).
      'rotterdam', 'the-hague', 'hamburg', 'dnipro', 'moscow',
    ])
    // Then the world sheets (world-NN.mjs), ten cities each.
    expect(ids.length - 29).toBe(100)
    const drawn = STAMP_ART.cities.filter((city) => cityById(city.id)!.raster === undefined)
    expect(drawn).toHaveLength(12)
    // Nobody would see the others' drawings: they stay in tools/postcard-stamps.
    for (const city of STAMP_ART.cities) if (!drawn.includes(city)) expect([city.stamps, city.engraving], city.id).toEqual([[], undefined])
    for (const city of drawn) {
      expect(city.stamps.length, city.id).toBeGreaterThanOrEqual(3)
      expect(city.stamps.length, city.id).toBeLessThanOrEqual(4)
      for (const stamp of city.stamps) {
        expect(stamp.layers.length, `${city.id}/${stamp.motif}`).toBeGreaterThan(3)
        expect(Object.keys(stamp.names).sort()).toEqual(['en', 'ru', 'uk'])
      }
    }
    // Every drawn city has its landmark plate: open line work on the 200 x 140 plate, no fills.
    for (const city of drawn) {
      expect(city.engraving, city.id).toBeDefined()
      expect([city.engraving!.width, city.engraving!.height], city.id).toEqual([200, 140])
      expect(city.engraving!.layers.length, city.id).toBeGreaterThan(3)
      for (const layer of city.engraving!.layers) expect(layer.fill, city.id).toBeUndefined()
    }
    expect(NEUTRAL_STAMPS.map((stamp) => stamp.motif)).toEqual(['LAKE', 'COTTAGE', 'SAIL', 'RIVER'])
  })

  it('lets every spelling name exactly one city and keeps every stamp line short', () => {
    const owner = new Map<string, string>()
    const fold = (value: string) => value.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim()
    for (const city of CITIES) {
      for (const key of new Set([city.id, city.latin, ...city.aliases, ...Object.values(city.names)].map(fold))) {
        expect(owner.get(key) ?? city.id, key).toBe(city.id)
        owner.set(key, city.id)
      }
      // "NATION · MOTIF" is set at 4.15 under the print: 24 characters fill it.
      for (const stamp of city.stamps) expect([...`${city.nation} · ${stamp.motif}`].length, stamp.motif).toBeLessThanOrEqual(24)
    }
  })

  // The web deploy builds from an archive without android/; the check runs wherever both copies are.
  const androidArt = resolve(__dirname, '../../android/app/src/main/assets/postcard/stamp_art.json')
  it.skipIf(!existsSync(androidArt))('is the same file Android reads', () => {
    const here = readFileSync(resolve(__dirname, '../src/collage/postcardStampArt.json'))
    const android = readFileSync(androidArt)
    expect(sha(android)).toBe(sha(here))
  })

  it('draws the exact Remanence mark (favicon paths) for the V4 watermark', () => {
    const favicon = readFileSync(resolve(__dirname, '../public/favicon.svg'), 'utf8')
    for (const layer of STAMP_INDEX.mark.layers) expect(favicon).toContain(`d="${layer.d}"`)
  })

  it('bundles only an index of the art: every name and spelling, no city drawing (node tools/stamp-index.mjs)', () => {
    // Drift guard: regenerate the index whenever the art is redrawn.
    expect(indexJson).toEqual(stampIndexOf(artJson))
    expect(STAMP_INDEX.cities.map((city) => city.id)).toEqual(STAMP_ART.cities.map((city) => city.id))
    for (const city of STAMP_INDEX.cities) {
      expect(city.engraved, city.id).toBe(cityById(city.id)!.raster === undefined)
      expect('engraving' in city, city.id).toBe(false)
      for (const stamp of city.stamps) expect('layers' in stamp, `${city.id}/${stamp.motif}`).toBe(false)
    }
    // The neutral prints, frame, postmark and mark are whole: a back without a city never waits.
    expect(STAMP_INDEX.neutral).toEqual(STAMP_ART.neutral)
    expect(STAMP_INDEX.frame).toEqual(STAMP_ART.frame)
    expect(STAMP_INDEX.postmark).toEqual(STAMP_ART.postmark)
    expect(STAMP_INDEX.mark).toEqual(STAMP_ART.mark)
    expect(JSON.stringify(indexJson).length).toBeLessThan(JSON.stringify(artJson).length / 2)
  })

  it('names a city and its print before the drawing arrives, then draws it', () => {
    expect(stampArt()).toBe(STAMP_ART)
    const arnhem = STAMP_ART.cities.find((city) => city.id === 'arnhem')!
    const stamp: PostcardBackStamp = { cityId: 'arnhem', place: null, dateIso: '2026-06-13', variant: 1 }
    const waiting = backFace(stamp, 'en', null)
    expect(waiting.art).toEqual({ motif: 'SONSBEEK', names: arnhem.stamps[1]!.names })
    expect(waiting.layers).toBeNull()
    expect(waiting.engraving).toBeNull()
    expect(waiting.plateLoading).toBe(true)
    expect(waiting.inscription).toBe('ARNHEM')
    expect(waiting.stampLine).toBe('NEDERLAND · SONSBEEK')
    const drawn = backFace(stamp, 'en', STAMP_ART)
    expect(drawn.layers).toBe(arnhem.stamps[1]!.layers)
    expect(drawn.engraving).toBe(arnhem.engraving)
    expect(drawn.plateLoading).toBe(false)
    // Neutral prints are in the index: no wait, no placeholder.
    const bemmel = backFace({ cityId: null, place: 'Bemmel', dateIso: null, variant: 2 }, 'en', null)
    expect(bemmel.layers).toBe(NEUTRAL_STAMPS[2]!.layers)
    expect(bemmel.plateLoading).toBe(false)
  })

  it('matches ISTANBUL in a Turkish locale (dotless ı never folds in)', () => {
    const turkish = vi.spyOn(String.prototype, 'toLocaleLowerCase').mockImplementation(function (this: string) {
      return this.replace(/I/g, 'ı').toLowerCase()
    })
    try {
      expect(stampFold('ISTANBUL')).toBe('istanbul')
      expect(matchCity('ISTANBUL')?.id).toBe('istanbul')
      // Without an alias spelled with ı: PARIS must not fold to parıs.
      expect(matchCity('PARIS')?.id).toBe('paris')
      expect(matchCity('MILANO')?.id).toBe('milan')
      expect(searchCities('PARI').map((city) => city.id)).toContain('paris')
    } finally {
      turkish.mockRestore()
    }
  })

  it('gives Bemmel, custom places and old cards the neutral stamps and the V4 mark, with no city text on it', () => {
    const bemmel = backFace({ cityId: null, place: 'Bemmel', dateIso: '2026-08-18', variant: 1 }, 'ru')
    expect(bemmel.city).toBeNull()
    expect(bemmel.engraving).toBeNull()
    expect(bemmel.art.motif).toBe('COTTAGE')
    expect(bemmel.inscription).toBe('BEMMEL')
    expect([bemmel.place, bemmel.date]).toEqual(['Bemmel', '18.08.2026'])
    expect(matchCity('Bemmel')).toBeNull()
    const old = backFace(null, 'en')
    expect(old.engraving).toBeNull()
    expect(old.art.motif).toBe('LAKE')
    expect(old.inscription).toBe('REMANENCE')
    expect([old.place, old.date]).toEqual([null, ''])
    // A slug from a newer registry is still a place.
    expect(backFace({ ...EMPTY_BACK_STAMP, cityId: 'port-louis' }, 'en').place).toBe('Port Louis')
  })

  it('finds curated cities in every language and spelling, and keeps the city name localized', () => {
    expect(matchCity('Рим')?.id).toBe('rome')
    expect(matchCity('roma')?.id).toBe('rome')
    expect(matchCity('Kiev')?.id).toBe('kyiv')
    expect(matchCity('Київ')?.id).toBe('kyiv')
    expect(matchCity('lisboa')?.id).toBe('lisbon')
    expect(matchCity('Львов')?.id).toBe('lviv')
    expect(matchCity('Wien')?.id).toBe('vienna')
    expect(matchCity('Αθήνα')?.id).toBe('athens')
    expect(matchCity('krakow')?.id).toBe('krakow')
    for (const spelling of ['Dnipro', 'Dnepr', 'Днипро', 'Днепр', 'Дніпро', 'Dnipropetrovsk']) expect(matchCity(spelling)?.id, spelling).toBe('dnipro')
    for (const spelling of ['Den Haag', 'The Hague', 'Гаага', "'s-Gravenhage"]) expect(matchCity(spelling)?.id, spelling).toBe('the-hague')
    for (const spelling of ['Москва', 'Moscow', 'Moskva']) expect(matchCity(spelling)?.id, spelling).toBe('moscow')
    expect(backFace({ cityId: 'moscow', place: null, dateIso: null, variant: 0 }, 'en').engraving).not.toBeNull()
    expect(matchCity('Роттердам')?.id).toBe('rotterdam')
    expect(matchCity('Гамбург')?.id).toBe('hamburg')
    expect(backFace({ cityId: 'the-hague', place: null, dateIso: null, variant: 0 }, 'ru').place).toBe('Гаага')
    expect(backFace({ cityId: 'the-hague', place: null, dateIso: null, variant: 0 }, 'en').inscription).toBe('DEN HAAG')
    expect(searchCities('ky').map((city) => city.id).slice(0, 2)).toEqual(['kyoto', 'kyiv'])
    expect(searchCities('').length).toBe(CITIES.length)
    const rome = backFace({ cityId: 'rome', place: null, dateIso: '2026-06-13', variant: 1 }, 'uk')
    expect(rome.rasterPlate).not.toBeNull()
    expect(rome.rasterStamp?.url).toContain('/rome-2.webp')
    expect([rome.place, rome.date]).toEqual(['Рим', '13.06.2026'])
    expect([rome.inscription, rome.nation]).toEqual(['ROMA', 'ITALIA'])
  })

  it('cycles a tapped stamp through its set and wraps', () => {
    let stamp: PostcardBackStamp = { cityId: 'arnhem', place: null, dateIso: null, variant: 0 }
    const seen: string[] = []
    for (let tap = 0; tap < 4; tap++) {
      seen.push(backFace(stamp, 'en').art.motif)
      stamp = { ...stamp, variant: nextVariant(stamp) }
    }
    expect(seen).toEqual(['EUSEBIUSKERK', 'SONSBEEK', 'TROLLEYBUS', 'EUSEBIUSKERK'])
    expect(variantCount(null)).toBe(NEUTRAL_STAMPS.length)
    expect(nextVariant(null)).toBe(1)
    expect(nextVariant({ ...EMPTY_BACK_STAMP, variant: 3 })).toBe(0)
  })

  it('echoes the front style in a palette whose inks stay legible on white', () => {
    const argb = (rgb: number) => (0xff000000 | rgb) >>> 0
    expect(paletteFor([argb(0xfafaf8), argb(0x2e5c9a)])).toBe('blue')
    expect(paletteFor([argb(0x7b263f), argb(0xffffff)])).toBe('wine')
    expect(paletteFor([argb(0xc78a31)])).toBe('ochre')
    expect(paletteFor([argb(0x5f8a6a)])).toBe('sage')
    expect(paletteFor([argb(0x111111), argb(0xf4f2ec)])).toBe('coal')
    // Transparent paints never vote.
    expect(paletteFor([0x002e5c9a, argb(0x222222)])).toBe('coal')
    const contrast = (a: string, b: string) => {
      const lum = (value: string) => {
        const [r, g, b2] = [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b2!
      }
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
      return (hi! + 0.05) / (lo! + 0.05)
    }
    expect(STOCK).toBe('#FAFAF8')
    expect(contrast(BACK_TEXT, STOCK)).toBeGreaterThan(12)
    for (const id of Object.keys(STAMP_INDEX.palettes) as PaletteId[]) {
      const palette = STAMP_INDEX.palettes[id]
      expect(contrast(palette.ink, STOCK), `${id} ink`).toBeGreaterThanOrEqual(7)
      expect(contrast(palette.accent, STOCK), `${id} accent`).toBeGreaterThanOrEqual(4.5)
    }
    // Pack 6 names the back's inks itself; one object per set keeps a drawn stamp from being drawn again.
    const night = styleIds().map((id) => styleById(id)!).filter((style) => style.back !== undefined)
    expect(night).toHaveLength(10)
    for (const { id, back } of night) {
      const palette = tonedPalette(back!)
      expect(palette, id).toEqual({ ...STAMP_INDEX.palettes[back!.base], ink: back!.ink, accent: back!.accent })
      expect(tonedPalette(back!), id).toBe(palette)
      expect(contrast(palette.ink, STOCK), `${id} ink`).toBeGreaterThanOrEqual(7)
      expect(contrast(palette.accent, STOCK), `${id} accent`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('reads the handle from the front sender line', () => {
    expect(senderHandle([{ kind: 'brand', text: 'remanence' }, { kind: 'sender', text: 'From @anna.k' }])).toBe('@anna.k')
    expect(senderHandle([{ kind: 'brand', text: 'remanence' }])).toBeNull()
  })

  it('prefers an explicit @handle over the line\'s first word', () => {
    const read = (text: string) => senderHandle([{ kind: 'sender', text }])
    expect(read('От @anna')).toBe('@anna')
    expect(read('from @anna')).toBe('@anna')
    expect(read('Від\u00A0@anna')).toBe('@anna')
    expect(read('@anna')).toBe('@anna')
    // An @ inside a word is not a handle token.
    expect(read('From anna@example')).toBe('@anna')
  })

  it('reads the sealed sender line, whose normalized handle has no @', () => {
    // GeneratorExpression.senderMarkText: "From " + handleNormalized.
    expect(senderHandle([{ kind: 'sender', text: 'From lucas' }])).toBe('@lucas')
    expect(senderHandle([{ kind: 'sender', text: 'From anna.k_2' }])).toBe('@anna.k_2')
    expect(senderHandle([{ kind: 'sender', text: 'From ' }])).toBeNull()
  })
})
