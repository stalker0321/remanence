import type { SessionStore } from '../session/session'

/** Wire rule from protocol/fixtures/limits-v1.json. The test locks this number to that file. */
export const NOTE_MAX_UTF8_BYTES = 1000

const encoder = new TextEncoder()

export function noteUtf8Bytes(text: string): number {
  return encoder.encode(text).byteLength
}

/** Editable note. Input past the byte or character limit is cut at the last whole character that fits. */
export class NoteDraft {
  #text = ''
  readonly #limit: number
  readonly #maxChars: number

  /**
   * @param limit the field's byte bound: the note's, or the letter's when the text can turn over to the back.
   * @param maxChars the most characters the sender may write (the letter's 600, owner 13 December 2026).
   */
  constructor(limit: number = NOTE_MAX_UTF8_BYTES, maxChars: number = Number.POSITIVE_INFINITY) {
    this.#limit = limit
    this.#maxChars = maxChars
  }

  /** Characters written, counted as the reader sees them (code points). */
  chars(): number {
    return [...this.#text].length
  }

  /** How many more characters fit, or null when only the byte bound applies. */
  charsLeft(): number | null {
    return Number.isFinite(this.#maxChars) ? Math.max(0, this.#maxChars - this.chars()) : null
  }

  text(): string {
    return this.#text
  }

  bytes(): number {
    return noteUtf8Bytes(this.#text)
  }

  fits(): boolean {
    return this.bytes() <= this.#limit && this.chars() <= this.#maxChars
  }

  /** Empty is no note. Over the byte limit is not a note. */
  accepted(): string | null {
    if (!this.fits()) return null
    return this.#text.length === 0 ? null : this.#text
  }

  /** @returns true when the input was cut to fit the limit. */
  edit(text: string): boolean {
    if (noteUtf8Bytes(text) <= this.#limit && [...text].length <= this.#maxChars) {
      this.#text = text
      return false
    }
    let kept = ''
    let bytes = 0
    let count = 0
    for (const character of text) {
      const size = noteUtf8Bytes(character)
      if (bytes + size > this.#limit || count + 1 > this.#maxChars) break
      kept += character
      bytes += size
      count++
    }
    this.#text = kept
    return true
  }

  wipe(): void {
    this.#text = ''
  }

  attach(session: SessionStore): () => void {
    return session.subscribe(() => {
      const view = session.getSnapshot()
      if (view.phase === 'signed-out' || view.phase === 'authenticated') this.wipe()
    })
  }
}
