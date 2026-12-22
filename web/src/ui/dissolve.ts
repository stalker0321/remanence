import { flushSync } from 'react-dom'

// Timed in tokens.css: 220 ms, as Android `AstraMotionSpec.CROSSFADE_MS`.
let running: ViewTransition | null = null
let committing = false

function canDissolve(): boolean {
  return typeof document !== 'undefined' && typeof document.startViewTransition === 'function'
    && document.visibilityState === 'visible' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * The one transition between ordinary screens and steps (Android
 * `AstraCrossfade`): the new one dissolves over the old one's last frame, so
 * there is never an empty page in between. `update` changes the state, a frame
 * later when it dissolves, so it must check for itself that it still applies.
 * `settle` runs once the new screen is laid out (focus, scroll). Without
 * browser support, or with reduced motion, the change is simply immediate.
 */
export function dissolve(update: () => void, settle?: () => void): void {
  if (committing) { update(); settle?.(); return }
  if (!canDissolve()) {
    update()
    if (settle) requestAnimationFrame(settle)
    return
  }
  const transition = document.startViewTransition(() => {
    committing = true
    try { flushSync(update); settle?.() } finally { committing = false }
  })
  running = transition
  const over = () => { if (running === transition) running = null }
  // A skipped dissolve rejects `ready`; the change itself has still happened.
  transition.ready.catch(() => undefined)
  transition.finished.then(over, over)
}

/** Drops the old screen's picture at once: a session that ends must not linger on the glass. */
export function endDissolve(): void {
  running?.skipTransition()
  running = null
}
