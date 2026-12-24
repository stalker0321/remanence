/**
 * Where a waiting reply stamp looks out from behind the opened postcard, and
 * how long its reveal takes (Android `ReplyStamp.kt`; the same numbers).
 */
export interface PeekSpot {
  readonly name: 'top-right' | 'right' | 'bottom-right' | 'top-left' | 'left'
  /** The stamp's centre: fractions of the card, plus fractions of the stamp. */
  readonly u: number
  readonly v: number
  readonly x: number
  readonly y: number
  readonly rotate: number
  /** Which way it slides out from under the card. */
  readonly dx: number
  readonly dy: number
}

export const PEEK_SPOTS: readonly PeekSpot[] = [
  { name: 'top-right', u: 1, v: 0, x: -1.3, y: .16, rotate: 14, dx: 0, dy: -1 },
  { name: 'right', u: 1, v: .44, x: -.14, y: 0, rotate: -9, dx: 1, dy: 0 },
  { name: 'bottom-right', u: 1, v: 1, x: -.8, y: -.16, rotate: -13, dx: 0, dy: 1 },
  { name: 'top-left', u: 0, v: 0, x: .5, y: .16, rotate: -19, dx: -.35, dy: -.94 },
  { name: 'left', u: 0, v: .86, x: .14, y: 0, rotate: 11, dx: -1, dy: 0 },
]

/** FNV-1a over the lowercase id: one postcard always has its stamp in the same place, on every device. */
export function peekSpotIndex(capsuleId: string): number {
  let hash = 0x811c9dc5
  for (const char of capsuleId.toLowerCase()) hash = Math.imul(hash ^ char.charCodeAt(0), 0x01000193) >>> 0
  return hash % PEEK_SPOTS.length
}

export const peekSpot = (capsuleId: string): PeekSpot => PEEK_SPOTS[peekSpotIndex(capsuleId)]!

/** The stamp settles, the counter ticks while it rests, and the scene leaves by itself. */
export const REVEAL_SETTLE_MS = 900
export const REVEAL_TICK_MS = 1_500
export const REVEAL_HOLD_MS = 2_800
export const REVEAL_FADE_MS = 450

export type RevealPhase = 'arriving' | 'ticked' | 'leaving' | 'done'

/**
 * The reveal's clock. The stamp is already credited before it starts, so it
 * only tells a story: `finish` (a tap anywhere) shortens it and nothing here
 * can lose or repeat the credit.
 */
export function startReveal(show: (phase: RevealPhase) => void): { finish: () => void; stop: () => void } {
  let leaving = false
  let timers: ReturnType<typeof setTimeout>[] = []
  const at = (ms: number, run: () => void) => { timers.push(setTimeout(run, ms)) }
  const stop = () => { for (const timer of timers) clearTimeout(timer); timers = [] }
  const finish = () => {
    if (leaving) return
    leaving = true
    stop()
    show('leaving')
    at(REVEAL_FADE_MS, () => show('done'))
  }
  at(REVEAL_TICK_MS, () => show('ticked'))
  at(REVEAL_SETTLE_MS + REVEAL_HOLD_MS, finish)
  return { finish, stop }
}

/** Runs `press` once per reveal: as the counter reaches its new number, or when a tap ends the scene before that. */
export function creditPress(press: () => void): (phase: RevealPhase) => void {
  let pressed = false
  return (phase) => {
    if (pressed || (phase !== 'ticked' && phase !== 'leaving')) return
    pressed = true
    press()
  }
}
