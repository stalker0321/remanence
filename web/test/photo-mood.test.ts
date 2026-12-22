import { describe, expect, it } from 'vitest'
import { creatorChoices, type ChoicesInput } from '../src/collage/creatorPreview'
import { combineMoods, moodOfPixels, styleFit, type PhotoMood } from '../src/collage/photoMood'
import type { TextMeasurer } from '../src/collage/prepare'
import { styleById, styleIds } from '../src/collage/styles'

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
    expect(best(moodOfPixels(RAVE)!, 6)).toEqual(GOLDEN_RAVE)
    expect(best(moodOfPixels(COAST)!, 6)).toEqual(GOLDEN_COAST)
    expect(styleFit(moodOfPixels(RAVE)!).size).toBe(styleIds().length)
  })

  it('only reorders the offered layouts and still opens with one card per grammar', () => {
    const plain = creatorChoices(choices())
    const names = (views: typeof plain) => views.map((view) => `${view.grammarId}/${view.styleId}`)
    for (const pixels of [RAVE, COAST]) {
      const moody = creatorChoices(choices({ mood: moodOfPixels(pixels) }))
      expect([...names(moody)].sort()).toEqual([...names(plain)].sort())
      const grammars = new Set(plain.map((view) => view.grammarId)).size
      expect(new Set(moody.slice(0, grammars).map((view) => view.grammarId)).size).toBe(grammars)
      expect(names(creatorChoices(choices({ mood: moodOfPixels(pixels) })))).toEqual(names(moody))
    }
    const opening = (pixels: number[]) => mean(creatorChoices(choices({ mood: moodOfPixels(pixels) })).slice(0, 8).map((view) => luma(view.styleId)))
    expect(opening(RAVE)).toBeLessThan(opening(COAST) - 0.2)
  })
})

const GOLDEN_RAVE = ['rain-check', 'blue-letter-sound', 'porto-petrol', 'radio-iris', 'midnight-sleeve', 'dusk-orchid']
const GOLDEN_COAST = ['registration', 'folio', 'ultraviolet', 'celadon-mist', 'linen', 'saffron-r2']
