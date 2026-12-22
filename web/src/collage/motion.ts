import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import {
  OPEN_ROOM,
  REVEAL_DURATION_MS,
  REVEAL_POSE_END,
  cubicBezier,
  developFilter,
  poseShadow,
  poseTransform,
  revealPose,
  turnLight,
  type CornerRoom,
  type RevealStyle,
} from './reveal'

function reducedMotionQuery(): MediaQueryList | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null
}

export function prefersReducedMotion(): boolean {
  return reducedMotionQuery()?.matches ?? false
}

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(prefersReducedMotion)
  useEffect(() => {
    const query = reducedMotionQuery()
    if (query === null) return
    const change = () => setReduced(query.matches)
    query.addEventListener('change', change)
    return () => query.removeEventListener('change', change)
  }, [])
  return reduced
}

/** The free space around the resting `card` inside its viewport (its parent). */
export function cardRoom(card: HTMLElement): Readonly<CornerRoom> {
  const box = card.getBoundingClientRect()
  const view = card.parentElement?.getBoundingClientRect()
  if (!view || box.width <= 0 || box.height <= 0) return OPEN_ROOM
  const centre = box.left + box.width / 2
  return {
    aspect: box.width / box.height,
    side: Math.min(centre - view.left, view.right - centre) / box.width,
    above: (box.top - view.top) / box.height,
    below: (view.bottom - box.bottom) / box.height,
  }
}

/** The reduced-motion reveal: a plain crossfade, nothing turns. */
export const REDUCED_REVEAL_MS = 450

/**
 * Plays the reveal of `style` on the card `sheet` once `ready` turns true:
 * the sheet takes the pose's transform and cast shadow, `paper` (a plain
 * white cardstock layer over the card) hides the print until the pose turns
 * it over (its child is the card's real back, seen while a twirl faces away),
 * and `print` develops from a soft faded print into full colour.
 * A tap skips to the end. Every inline style is removed when it lands, so the
 * resting card is exactly the static one.
 */
export function useReveal(
  { sheet, paper, print }: { sheet: RefObject<HTMLElement | null>; paper: RefObject<HTMLElement | null>; print: RefObject<HTMLElement | null> },
  key: unknown,
  style: RevealStyle,
  ready: boolean | null,
): boolean {
  const [running, setRunning] = useState(true)
  const done = useRef<unknown>(null)

  // A new card starts covered by its paper again.
  useLayoutEffect(() => {
    if (done.current === key) return
    setRunning(true)
    const cover = paper.current
    if (cover) { cover.style.opacity = '1'; cover.hidden = false }
  }, [key, paper])

  useLayoutEffect(() => {
    if (done.current === key) return
    const card = sheet.current
    const cover = paper.current
    const film = print.current
    if (ready === null || card === null || cover === null) return
    const reduced = prefersReducedMotion()
    const total = reduced ? REDUCED_REVEAL_MS : REVEAL_DURATION_MS[style]
    let frame = 0
    let start: number | null = null
    let finished = false

    const land = () => {
      if (finished) return
      finished = true
      cancelAnimationFrame(frame)
      card.style.transform = ''
      card.style.transformOrigin = ''
      card.style.boxShadow = ''
      card.style.willChange = ''
      cover.hidden = true
      cover.style.opacity = ''
      cover.removeAttribute('data-back')
      cover.style.removeProperty('--sheen')
      if (film) film.style.filter = ''
      card.removeEventListener('click', skip, true)
      done.current = key
      setRunning(false)
    }
    function skip(event: Event): void {
      event.preventDefault()
      event.stopPropagation()
      land()
    }
    // A card that could not be painted just shows its state, no turn.
    if (ready === false) { land(); return }

    // Measured once, before the card has any transform.
    const room = cardRoom(card)
    const apply = (t: number) => {
      const p = revealPose(style, Math.min(1, t / REVEAL_POSE_END), reduced, room)
      const width = card.offsetWidth
      const height = card.offsetHeight
      card.style.transformOrigin = `${(p.pivotX * 100).toFixed(1)}% ${(p.pivotY * 100).toFixed(1)}%`
      card.style.transform = poseTransform(p, width, height)
      const shade = poseShadow(p)
      // The shadow is drawn in the card's plane: while the card is upside down, "below" is up.
      const down = Math.cos((p.rotationX * Math.PI) / 180) < 0 ? -1 : 1
      card.style.boxShadow = `0 ${(down * (4 + 12 * p.lift)).toFixed(1)}px ${(10 + 22 * p.lift).toFixed(1)}px rgb(0 0 0 / ${(0.33 * shade).toFixed(3)})`
      cover.style.opacity = String(p.showingPaperBack ? 1 : 1 - p.backAlpha)
      cover.toggleAttribute('data-back', p.showingPaperBack)
      cover.style.setProperty('--sheen', String(p.sheen))
      if (film) film.style.filter = reduced ? '' : developFilter(t, style) ?? ''
    }
    const step = (now: number) => {
      start ??= now
      const t = Math.min(1, (now - start) / total)
      apply(t)
      if (t >= 1) land()
      else frame = requestAnimationFrame(step)
    }
    card.style.willChange = 'transform'
    card.addEventListener('click', skip, true)
    apply(0)
    frame = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(frame)
      card.removeEventListener('click', skip, true)
      if (!finished) {
        card.style.transform = ''
        card.style.boxShadow = ''
        card.style.willChange = ''
      }
    }
  }, [key, style, ready, sheet, paper, print])

  return running
}

export const TURN_MS = 600
const turnEase = cubicBezier(0.3, 0.1, 0.2, 1)

/**
 * Turns the card over (Android `CardSides`). One angle per frame drives it all:
 * the two sides (`--turn`), the width of the shadow on the table
 * (`--turn-width`) and the softness and light (`--turn-lift`), so the shadow
 * cannot trail the card. tokens.css draws them.
 */
export function useCardTurn(target: RefObject<HTMLElement | null>, turned: boolean): void {
  const angle = useRef(0)
  useLayoutEffect(() => {
    const element = target.current
    if (element === null) return
    const place = (degrees: number) => {
      angle.current = degrees
      const light = turnLight(degrees)
      element.style.setProperty('--turn', `${degrees.toFixed(3)}deg`)
      element.style.setProperty('--turn-width', light.width.toFixed(4))
      element.style.setProperty('--turn-lift', light.lift.toFixed(4))
    }
    const from = angle.current
    const to = turned ? 180 : 0
    if (from === to || prefersReducedMotion()) {
      place(to)
      return
    }
    let frame = 0
    let start: number | null = null
    const step = (now: number) => {
      start ??= now
      const t = Math.min(1, (now - start) / TURN_MS)
      place(from + (to - from) * turnEase(t))
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [turned, target])
}
