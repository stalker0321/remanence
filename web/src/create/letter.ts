import { LETTER_MAX_CHARS, LETTER_MAX_UTF8_BYTES } from '../collage/wire'
import { NOTE_MAX_UTF8_BYTES } from './note'

const encoder = new TextEncoder()

/** Typing past the letter bound keeps what fits, cut between characters. */
export function clipLetter(text: string): string {
  if (encoder.encode(text).length <= LETTER_MAX_UTF8_BYTES && [...text].length <= LETTER_MAX_CHARS) return text
  let bytes = 0
  let count = 0
  let out = ''
  for (const char of text) {
    const size = encoder.encode(char).length
    if (bytes + size > LETTER_MAX_UTF8_BYTES || count + 1 > LETTER_MAX_CHARS) break
    bytes += size
    count++
    out += char
  }
  return out
}

/** The most a sender writes when the text can turn over to the back: the letter's own bound. */
export { LETTER_MAX_CHARS }
/** The field shows how much is left from this many characters on. */
export const LETTER_COUNT_FROM = 450

/** A text this short, in at most this many lines, stays whole on the front. */
export const FRONT_WHOLE_CHARS = 240
const FRONT_WHOLE_LINES = 4
/** The front's share of a longer text. */
export const FRONT_LEAD_CHARS = 160

export interface LetterSplit {
  /** What the layout prints on the front (the sealed note). */
  front: string
  /** The whole text for the back, or null when it all fits on the front. */
  letter: string | null
}

/**
 * One text field, two sides (ADR-021 §2). A short text is the note. A longer
 * one goes whole to the back; the front takes whole sentences from its start
 * up to {@link FRONT_LEAD_CHARS}, or words with an ellipsis when the first
 * sentence is longer than that. Android `LetterSplit` is the same rule.
 */
export function splitLetter(text: string): LetterSplit {
  const whole = text.trim()
  if (whole === '') return { front: '', letter: null }
  const chars = [...whole]
  if (chars.length <= FRONT_WHOLE_CHARS && whole.split('\n').length <= FRONT_WHOLE_LINES && encoder.encode(whole).length <= NOTE_MAX_UTF8_BYTES) {
    return { front: whole, letter: null }
  }
  return { front: lead(whole), letter: whole }
}

function lead(whole: string): string {
  // The first paragraph is the most the front takes.
  const paragraph = whole.split(/\n/)[0]!.trim()
  const sentences = paragraph.match(/[^.!?…]+(?:[.!?…]+["»”)]*|$)\s*/gu) ?? [paragraph]
  let out = ''
  for (const sentence of sentences) {
    if ([...(out + sentence).trimEnd()].length > FRONT_LEAD_CHARS) break
    out += sentence
  }
  out = out.trimEnd()
  if (out !== '') return out
  // The first sentence alone is too long: whole words, then an ellipsis.
  const words = paragraph.split(/\s+/u)
  for (const word of words) {
    const next = out === '' ? word : `${out} ${word}`
    if ([...next].length > FRONT_LEAD_CHARS - 1) break
    out = next
  }
  if (out === '') out = [...paragraph].slice(0, FRONT_LEAD_CHARS - 1).join('')
  return `${out.replace(/[\s,;:—–-]+$/u, '')}…`
}

/** A front cut between words keeps at least this many of them, or the layout is not offered. */
export const MIN_LEAD_WORDS = 3

export interface FittedFront {
  /** The text this layout prints on the front. */
  front: string
  /** True when the rest of the text goes to the back as the letter. */
  truncated: boolean
}

/**
 * The most of `text` one layout's note region holds (owner, 13 December 2026).
 * The whole text when it fits; else whole sentences of the first paragraph;
 * else whole words with an ellipsis, at least {@link MIN_LEAD_WORDS} of them and
 * never ending on a one- or two-letter word.
 * Null when even that does not fit: the layout is not offered for this text.
 * `fits` measures a candidate front in the layout's region. Android
 * `LetterSplit.fitFront` is the same rule.
 */
export function fitFront(text: string, fits: (front: string) => boolean): FittedFront | null {
  const whole = text.trim()
  if (whole === '') return null
  if (fits(whole)) return { front: whole, truncated: false }
  const paragraph = whole.split(/\n/)[0]!.trim()
  const sentences = paragraph.match(/[^.!?…]+(?:[.!?…]+["»”)]*|$)\s*/gu) ?? [paragraph]
  let out = ''
  let best: string | null = null
  for (const sentence of sentences) {
    const next = (out + sentence).trimEnd()
    if (next === whole || !fits(next)) break
    best = next
    out += sentence
  }
  if (best !== null) return { front: best, truncated: true }
  const words = paragraph.split(/\s+/u).filter((word) => word !== '')
  let kept = ''
  for (let count = 1; count <= words.length; count++) {
    // Every word of the text is no cut: an ellipsis would promise more than there is.
    if (count === words.length && paragraph === whole) break
    const next = kept === '' ? words[count - 1]! : `${kept} ${words[count - 1]}`
    const candidate = `${next.replace(/[\s,;:—–-]+$/u, '')}…`
    if (!fits(candidate)) break
    // Never end on a one- or two-letter word ("и…", "на…", "to…"): the cut reads as a slip.
    const last = words[count - 1]!.replace(/[^\p{L}\p{N}]/gu, '')
    if (count >= MIN_LEAD_WORDS && [...last].length > 2) best = candidate
    kept = next
  }
  return best === null ? null : { front: best, truncated: true }
}
