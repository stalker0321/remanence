import { describe, expect, it } from 'vitest'
import { nextFrame, type TypewriterFrame } from '../src/ordered/typewriter'
import en from '../src/i18n/locales/en.json'
import ru from '../src/i18n/locales/ru.json'
import uk from '../src/i18n/locales/uk.json'

describe('the prompt typewriter', () => {
  it('types a phrase, holds it two seconds, erases it and moves on, then wraps round', () => {
    let frame: TypewriterFrame = { phrase: 0, length: 0, erasing: false }
    const seen: string[] = []
    const waits: number[] = []
    for (let i = 0; i < 12; i += 1) {
      const [next, wait] = nextFrame(frame, [2, 1])
      frame = next
      seen.push(`${frame.phrase}:${frame.length}${frame.erasing ? '-' : ''}`)
      waits.push(wait)
    }
    expect(seen).toEqual(['0:1', '0:2', '0:2-', '0:1-', '0:0-', '1:0', '1:1', '1:1-', '1:0-', '0:0', '0:1', '0:2'])
    expect(waits[2]).toBe(2000)
  })
})

describe('postcard wording', () => {
  it('names the sides without "лицо"/"лице" and never calls the remanence a collage', () => {
    for (const locale of [en, ru, uk]) {
      for (const [key, text] of Object.entries(locale).filter(([key]) => key.startsWith('ordered'))) {
        expect(text, key).not.toMatch(/(?<![а-яіїєґ])(лицо|лице)(?![а-яіїєґ])/i)
        expect(text, key).not.toMatch(/collage|коллаж|колаж/i)
      }
    }
    expect([ru.orderedPreviewFront, ru.orderedPreviewBack]).toEqual(['обложка', 'оборот'])
    expect([uk.orderedPreviewFront, uk.orderedPreviewBack]).toEqual(['обкладинка', 'зворот'])
    expect([en.orderedPreviewFront, en.orderedPreviewBack]).toEqual(['cover', 'back'])
  })
})
