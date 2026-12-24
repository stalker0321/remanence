/**
 * What the hand feels, named by the physical moment (Android
 * `RemanenceHaptics`, the same six cues). One cue per discrete event: never
 * per drag frame, never on ordinary buttons.
 */
export type HapticCue = 'tick' | 'shutter' | 'cardFlip' | 'stampPress' | 'reject' | 'matchLocked'

/** Milliseconds, as `navigator.vibrate` takes them: pulse, or pulse, pause, pulse. */
export const HAPTIC_PATTERNS: Readonly<Record<HapticCue, number | readonly number[]>> = {
  /** A light notch: another layout, style, cover, place, date or stamp. */
  tick: 8,
  /** A mechanical click: the photo is taken, a recording starts or stops. */
  shutter: 12,
  /** Paper snapping over: a card turned by hand, or settling after its reveal. */
  cardFlip: 10,
  /** A stamp pressed onto paper: put in, received, or the postcard is sent. */
  stampPress: [10, 24, 14],
  /** The photo or the search did not work and asks for another try. */
  reject: [14, 30, 14],
  /** The postcard is recognized and its opening begins. */
  matchLocked: 16,
}

/** Best effort: silent without support, with reduced motion, or before the page was ever touched. */
function perform(cue: HapticCue): void {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return
    // The browser would refuse, with a console warning.
    if (navigator.userActivation?.hasBeenActive === false) return
    const pattern = HAPTIC_PATTERNS[cue]
    navigator.vibrate(typeof pattern === 'number' ? pattern : [...pattern])
  } catch {
    // Feedback never breaks the action it accompanies.
  }
}

export const haptics: Readonly<Record<HapticCue, () => void>> = {
  tick: () => perform('tick'),
  shutter: () => perform('shutter'),
  cardFlip: () => perform('cardFlip'),
  stampPress: () => perform('stampPress'),
  reject: () => perform('reject'),
  matchLocked: () => perform('matchLocked'),
}
