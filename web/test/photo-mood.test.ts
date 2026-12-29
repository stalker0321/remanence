import { describe, expect, it } from 'vitest'
import { creatorChoices, type ChoicesInput } from '../src/collage/creatorPreview'
import { combineMoods, moodOfPixels, styleFit, type PhotoMood } from '../src/collage/photoMood'
import type { TextMeasurer } from '../src/collage/prepare'
import { PACK6_VERSION, styleById, styleIds } from '../src/collage/styles'

/** The same scenes, numbers and names as Android's `PhotoMoodTest`. */
function scene(...parts: Array<[count: number, r: number, g: number, b: number]>): number[] {
  return parts.flatMap(([count, r, g, b]) => Array.from({ length: count }, () => [r, g, b, 255]).flat())
}
const RAVE = scene([70, 12, 8, 20], [12, 230, 20, 160], [10, 40, 60, 240], [8, 20, 220, 230])
const COAST = scene([45, 170, 210, 240], [30, 240, 225, 195], [20, 250, 248, 240], [5, 70, 110, 120])
const FOG = scene([60, 170, 172, 175], [40, 140, 143, 146])

const luma = (id: string): number => {
  const value = Number.parseInt(styleById(id)!.palette.paper.slice(1), 16)
  return (0.2126 * (value >> 16) + 0.7152 * ((value >> 8) & 255) + 0.0722 * (value & 255)) / 255
}
const best = (mood: PhotoMood, count: number): string[] =>
  [...styleFit(mood)].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, count).map(([id]) => id)
const mean = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length

const measurer: TextMeasurer = {
  measure: (request) => {
    const width = request.text.length * request.size * 0.5
    return { width, height: request.line, hasVisualOverflow: request.line > request.maxHeight }
  },
}
const choices = (over: Partial<ChoicesInput> = {}): ChoicesInput => ({
  preview: {
    id: 'mood', sender: 'sergio', note: null, music: null,
    photos: [1, 0.75, 1.33].map((aspect, index) => ({ contentId: `p${index}`, width: Math.round(aspect * 1200), height: 1200, contentHash: `0${index + 1}`.repeat(32) })),
  },
  measurer, track: null, seed: 'draft-1', ...over,
})

describe('photo mood', () => {
  it('reads dark neon, a bright coast and fog as they look', () => {
    const rave = moodOfPixels(RAVE)!
    const coast = moodOfPixels(COAST)!
    const fog = moodOfPixels(FOG)!
    expect(rave.darkness).toBeGreaterThan(0.8)
    expect(rave.vividness).toBeGreaterThan(0.8)
    expect(coast.darkness).toBeLessThan(0.1)
    expect(fog.vividness).toBeLessThan(0.05)
    expect(fog.contrast).toBeLessThan(0.05)
    expect(moodOfPixels([])).toBeNull()
    expect(combineMoods([])).toBeNull()
    expect(combineMoods([rave, coast])!.darkness).toBeCloseTo((rave.darkness + coast.darkness) / 2, 12)
  })

  it('puts dark papers first for dark photos and light papers first for bright ones', () => {
    const papers = (pixels: number[]) => mean(best(moodOfPixels(pixels)!, 20).map(luma))
    expect(papers(RAVE)).toBeLessThan(0.3)
    expect(papers(COAST)).toBeGreaterThan(0.75)
    expect(best(moodOfPixels(RAVE)!, 8)).toEqual(GOLDEN_RAVE)
    expect(best(moodOfPixels(COAST)!, 6)).toEqual(GOLDEN_COAST)
    expect(styleFit(moodOfPixels(RAVE)!).size).toBe(styleIds().length)
  })

  it('brings the after-dark styles up for a night set and leaves them low by day', () => {
    const night = styleIds().filter((id) => styleById(id)!.version === PACK6_VERSION)
    // A rave, a concert in red light, a night street, black and white after dark.
    for (const [darkness, vividness, warmth, contrast] of [[1, 1, 0.45, 0.6], [0.95, 0.8, 0.7, 0.6], [0.9, 0.6, 0.5, 0.7], [0.9, 0.02, 0.5, 0.9]]) {
      const fit = styleFit({ darkness: darkness!, vividness: vividness!, warmth: warmth!, contrast: contrast! })
      expect(Math.min(...night.map((id) => fit.get(id)!))).toBeGreaterThan(0.75)
    }
    const noon = styleFit(moodOfPixels(COAST)!)
    expect(Math.max(...night.map((id) => noon.get(id)!))).toBeLessThan(0.35)
    for (let draft = 0; draft < 20; draft++) {
      const dark = creatorChoices(choices({ seed: `night-${draft}`, mood: moodOfPixels(RAVE) })).map((view) => view.grammarId)
      const light = creatorChoices(choices({ seed: `night-${draft}`, mood: moodOfPixels(COAST) })).map((view) => view.grammarId)
      for (const grammar of ['g51', 'g52']) {
        expect(dark.indexOf(grammar), `${grammar} draft ${draft}`).toBeLessThan(8)
        expect(light.indexOf(grammar), `${grammar} draft ${draft}`).toBeGreaterThan(7)
      }
    }
  })

  it('only reorders the offered layouts and still opens with one card per grammar', () => {
    const plain = creatorChoices(choices())
    const names = (views: typeof plain) => views.map((view) => `${view.grammarId}/${view.styleId}`)
    for (const pixels of [RAVE, COAST]) {
      const moody = creatorChoices(choices({ mood: moodOfPixels(pixels) }))
      // Pack 7 shows the four palettes that suit the photos, so only its palettes may change.
      const steady = (views: typeof plain) => names(views.filter((view) => Number(view.grammarId.slice(1)) < 53)).sort()
      expect(steady(moody)).toEqual(steady(plain))
      expect([...new Set(moody.map((view) => view.grammarId))].sort()).toEqual([...new Set(plain.map((view) => view.grammarId))].sort())
      const grammars = new Set(plain.map((view) => view.grammarId)).size
      expect(new Set(moody.slice(0, grammars).map((view) => view.grammarId)).size).toBe(grammars)
      expect(names(creatorChoices(choices({ mood: moodOfPixels(pixels) })))).toEqual(names(moody))
    }
    const opening = (pixels: number[]) => mean(creatorChoices(choices({ mood: moodOfPixels(pixels) })).slice(0, 8).map((view) => luma(view.styleId)))
    expect(opening(RAVE)).toBeLessThan(opening(COAST) - 0.2)
  })
})

const GOLDEN_RAVE = ['violet-lime-trail', 'petrol-pink', 'violet-lime', 'midnight-chrome', 'burgundy-brass', 'street-lamp', 'pine-mint', 'rain-check']
const GOLDEN_COAST = ['registration', 'folio', 'ultraviolet', 'saffron-r2', 'koto-rice-paper', 'linen']
