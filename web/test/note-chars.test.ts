import { describe, expect, it } from 'vitest'
import { NoteDraft } from '../src/create/note'
import { LETTER_COUNT_FROM, LETTER_MAX_CHARS } from '../src/create/letter'
import { LETTER_MAX_UTF8_BYTES } from '../src/collage/wire'

describe('the letter field holds 600 characters (owner, 13 December 2026)', () => {
  it('cuts input at 600 characters, counted as the reader sees them', () => {
    expect(LETTER_MAX_CHARS).toBe(600)
    expect(LETTER_COUNT_FROM).toBe(450)
    const draft = new NoteDraft(LETTER_MAX_UTF8_BYTES, LETTER_MAX_CHARS)
    expect(draft.edit('ж'.repeat(600))).toBe(false)
    expect(draft.charsLeft()).toBe(0)
    expect(draft.edit('ж'.repeat(601))).toBe(true)
    expect(draft.chars()).toBe(600)
    // An emoji is one character for the reader, two UTF-16 units.
    expect(draft.edit('🙂'.repeat(610))).toBe(true)
    expect(draft.chars()).toBe(600)
    expect(draft.accepted()).not.toBeNull()
  })

  it('keeps the old byte bound alone when no character limit is given', () => {
    const draft = new NoteDraft()
    expect(draft.charsLeft()).toBeNull()
    expect(draft.edit('a'.repeat(900))).toBe(false)
  })
})
