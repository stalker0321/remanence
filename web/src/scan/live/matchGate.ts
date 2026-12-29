/**
 * Opening a postcard cannot be undone and tells its sender, so one frame never
 * decides: only the same answer from two pictures in a row, taken apart in
 * time, passes. Anything else in between starts over.
 */
export const CONFIRMATIONS = 2
export const MIN_APART_MS = 200

export class MatchGate {
  #answer: string | null = null
  #count = 0
  #at = 0

  /** `answer` is what one picture matched (null: nothing). True once it is confirmed; it passes only once. */
  offer(answer: string | null, takenAt: number): boolean {
    if (answer === null || answer !== this.#answer) {
      this.#answer = answer
      this.#count = answer === null ? 0 : 1
      this.#at = takenAt
      return false
    }
    // Two pictures of the same instant are one piece of evidence.
    if (takenAt - this.#at < MIN_APART_MS) return false
    this.#at = takenAt
    this.#count += 1
    if (this.#count < CONFIRMATIONS) return false
    this.reset()
    return true
  }

  reset(): void {
    this.#answer = null
    this.#count = 0
    this.#at = 0
  }
}
