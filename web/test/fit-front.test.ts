import { describe, expect, it } from 'vitest'
import { fitFront, MIN_LEAD_WORDS } from '../src/create/letter'

/** A region that holds `max` characters. */
const room = (max: number) => (front: string) => [...front].length <= max

describe('fitFront (Android LetterSplitTest.fitFront mirrors these cases)', () => {
  const text = 'Ещё один тоннель, и снова море. Мы ехали весь день. Завтра домой.'

  it('keeps the whole text when it fits', () => {
    expect(fitFront(text, room(200))).toEqual({ front: text, truncated: false })
    expect(fitFront('  Утро.  ', room(10))).toEqual({ front: 'Утро.', truncated: false })
  })

  it('takes whole sentences of the first paragraph', () => {
    expect(fitFront(text, room(52))).toEqual({ front: 'Ещё один тоннель, и снова море. Мы ехали весь день.', truncated: true })
    expect(fitFront(text, room(31))).toEqual({ front: 'Ещё один тоннель, и снова море.', truncated: true })
    expect(fitFront('Первый абзац.\nВторой абзац длиннее.', room(20))).toEqual({ front: 'Первый абзац.', truncated: true })
  })

  it('falls back to whole words with an ellipsis, at least three', () => {
    expect(fitFront(text, room(20))).toEqual({ front: 'Ещё один тоннель…', truncated: true })
    // Ends on "тоннель", not on "и": 20 characters would hold "Ещё один тоннель, и…".
    expect(fitFront(text, room(21))).toEqual({ front: 'Ещё один тоннель…', truncated: true })
    expect(fitFront(text, room(14))).toBeNull()
    expect(MIN_LEAD_WORDS).toBe(3)
  })

  it('drops trailing punctuation before the ellipsis', () => {
    expect(fitFront('Мы шли, шли и шли по берегу без конца', room(12))).toEqual({ front: 'Мы шли, шли…', truncated: true })
  })

  it('has nothing to fit for an empty text', () => {
    expect(fitFront('   ', room(10))).toBeNull()
  })
})
