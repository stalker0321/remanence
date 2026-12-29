import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import {
  OPEN_ROOM,
  REVEAL_DURATION_MS,
  REVEAL_POSE_END,
  cubicBezier,
  developFilter,
  groundTransform,
  poseShadow,
  poseTransform,
  revealPose,
  turnLight,
  type CornerRoom,
  type RevealStyle,
} from './reveal'
import { haptics } from '../ui/haptics'
import { CARRY_MS, carriedCard, carryOffset, dropCarried, type CarriedCard, type CarryOffset } from '../scan/live/carry'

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

interface ScreenBox { left: number; top: number; width: number; height: number }

function carryTransform(offset: CarryOffset): string {
  return `translate3d(${offset.dx.toFixed(2)}px, ${offset.dy.toFixed(2)}px, 0) scale(${offset.scaleX.toFixed(5)}, ${offset.scaleY.toFixed(5)})`
}

/** The photo covers the card at its own proportions, however the carried card is stretched towards the sheet's. */
export function photoSize(face: { width: number; height: number }, card: { width: number; height: number }, offset: Pick<CarryOffset, 'scaleX' | 'scaleY'> | null): { width: number; height: number } {
  const x = offset?.scaleX ?? 1, y = offset?.scaleY ?? 1
  const cover = Math.max(card.width * x / face.width, card.height * y / face.height)
  return { width: face.width * cover / x, height: face.height * cover / y }
}

function layPhoto(cover: HTMLElement, face: ScreenBox, card: ScreenBox, offset: CarryOffset | null): void {
  const size = photoSize(face, card, offset)
  cover.style.backgroundSize = `${size.width.toFixed(2)}px ${size.height.toFixed(2)}px`
}

/** The reduced-motion reveal: a plain crossfade, nothing turns. */
export const REDUCED_REVEAL_MS = 450

/**
 * Plays the reveal of `style` on the card `sheet` once `ready` turns true:
 * the sheet takes the pose's transform and cast shadow, `paper` (a plain
 * white cardstock layer over the card) hides the print until the pose turns
 * it over (its child is the card's real back, seen while a twirl faces away),
 * and `print` develops from a soft faded print into full colour. A style that
 * takes the card off the table throws its shadow on `table`, a layer behind the
 * card, from the same pose and in the same frame.
 * A card carried over from the scanner is that paper: it starts where the scan
 * left it, glides to its place and turns over as the person's own photograph.
 * A tap skips to the end. Every inline style is removed when it lands, so the
 * resting card is exactly the static one.
 */
export function useReveal(
  { sheet, paper, print, table }: {
    sheet: RefObject<HTMLElement | null>
    paper: RefObject<HTMLElement | null>
    print: RefObject<HTMLElement | null>
    table: RefObject<HTMLElement | null>
  },
  key: unknown,
  style: RevealStyle,
  ready: boolean | null,
): boolean {
  const [running, setRunning] = useState(true)
  const done = useRef<unknown>(null)
  const scanned = useRef<{ key: unknown; card: CarriedCard; from: ScreenBox | null } | null>(null)

  // A new card starts covered by its paper again.
  useLayoutEffect(() => {
    if (done.current === key) return
    setRunning(true)
    const cover = paper.current
    if (cover) { cover.style.opacity = '1'; cover.hidden = false }
    const card = sheet.current
    const photo = carriedCard()
    if (scanned.current?.key !== key) scanned.current = photo && { key, card: photo, from: prefersReducedMotion() ? null : photo.rect() }
    const carried = scanned.current
    if (!cover || !card || carried === null) return
    cover.style.backgroundImage = `url("${carried.card.url}")`
    cover.toggleAttribute('data-photo', true)
    if (carried.from === null) return
    // It waits where the scan left it until the print is ready.
    card.style.transform = ''
    const box = card.getBoundingClientRect()
    if (box.width <= 0 || box.height <= 0) return
    const offset = carryOffset(carried.from, box, 0)
    card.style.transformOrigin = '50% 50%'
    card.style.transform = carryTransform(offset)
    layPhoto(cover, carried.from, box, offset)
  }, [key, paper, sheet])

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
    const carried = scanned.current?.key === key ? scanned.current : null
    const view = card.parentElement
    const shadow = table.current
    const cast = shadow?.firstElementChild as HTMLElement | null | undefined

    const land = () => {
      if (finished) return
      finished = true
      cancelAnimationFrame(frame)
      card.style.transform = ''
      card.style.transformOrigin = ''
      card.style.boxShadow = ''
      card.style.willChange = ''
      if (view) view.style.perspectiveOrigin = ''
      if (shadow) shadow.style.opacity = '0'
      cover.hidden = true
      cover.style.opacity = ''
      cover.removeAttribute('data-back')
      cover.style.removeProperty('--sheen')
      cover.removeAttribute('data-photo')
      cover.style.backgroundImage = ''
      cover.style.backgroundSize = ''
      if (carried !== null) dropCarried(carried.card)
      if (film) { film.style.filter = ''; film.style.opacity = '' }
      card.removeEventListener('click', skip, true)
      done.current = key
      setRunning(false)
    }
    // Only a card that really turned is felt settling.
    const settle = () => {
      if (!finished) haptics.cardFlip()
      land()
    }
    function skip(event: Event): void {
      event.preventDefault()
      event.stopPropagation()
      settle()
    }
    // A card that could not be painted just shows its state, no turn.
    if (ready === false) { land(); return }

    // Measured once, without the transform it may be waiting in.
    card.style.transform = ''
    const room = cardRoom(card)
    const box = card.getBoundingClientRect()
    const around = view?.getBoundingClientRect()
    const left = around ? box.left - around.left : 0
    const top = around ? box.top - around.top : 0
    if (cast) Object.assign(cast.style, { left: `${left}px`, top: `${top}px`, width: `${box.width}px`, height: `${box.height}px` })
    const glide = carried?.from ? CARRY_MS : 0
    const apply = (t: number, ms: number) => {
      const p = revealPose(style, Math.min(1, t / REVEAL_POSE_END), reduced, room)
      const width = card.offsetWidth
      const height = card.offsetHeight
      card.style.transformOrigin = `${(p.pivotX * 100).toFixed(1)}% ${(p.pivotY * 100).toFixed(1)}%`
      const offset = carried?.from && ms < glide ? carryOffset(carried.from, box, ms) : null
      // The glide is over before the turn begins, so the two never mix.
      card.style.transform = offset ? carryTransform(offset) : poseTransform(p, width, height)
      if (offset) card.style.transformOrigin = '50% 50%'
      if (carried?.from) layPhoto(cover, carried.from, box, offset)
      const ground = p.ground
      if (ground !== null && view) {
        // As on Android, the viewer stands right before the pivot, so the card closes to a line exactly where it changes sides.
        view.style.perspectiveOrigin = `${(left + (p.pivotX + p.translationX) * width).toFixed(1)}px ${(top + (p.pivotY + p.translationY) * height).toFixed(1)}px`
      }
      if (shadow && cast) {
        shadow.style.opacity = ground === null ? '0' : (0.33 * (1 - 0.4 * ground.height)).toFixed(3)
        if (ground !== null) {
          shadow.style.filter = `blur(${(5 + 11 * p.lift + 10 * ground.height).toFixed(1)}px)`
          shadow.style.transform = `translateY(${(4 + 12 * p.lift).toFixed(1)}px)`
          cast.style.transform = groundTransform(ground, width, height)
        }
      }
      const shade = ground === null ? poseShadow(p) : 0
      // The shadow is drawn in the card's plane: while the card is upside down, "below" is up.
      const down = Math.cos((p.rotationX * Math.PI) / 180) < 0 ? -1 : 1
      card.style.boxShadow = `0 ${(down * (4 + 12 * p.lift)).toFixed(1)}px ${(10 + 22 * p.lift).toFixed(1)}px rgb(0 0 0 / ${(0.33 * shade).toFixed(3)})`
      cover.style.opacity = String(p.showingPaperBack ? 1 : 1 - p.backAlpha)
      cover.toggleAttribute('data-back', p.showingPaperBack)
      cover.style.setProperty('--sheen', String(p.sheen))
      if (film) {
        film.style.filter = reduced ? '' : developFilter(t, style) ?? ''
        // Under the paper the soft print would glow around the card's edges.
        film.style.opacity = ground !== null && p.backAlpha === 0 ? '0' : ''
      }
    }
    const step = (now: number) => {
      start ??= now
      const t = Math.min(1, Math.max(0, now - start - glide) / total)
      apply(t, now - start)
      if (t >= 1) settle()
      else frame = requestAnimationFrame(step)
    }
    card.style.willChange = 'transform'
    card.addEventListener('click', skip, true)
    apply(0, 0)
    frame = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(frame)
      card.removeEventListener('click', skip, true)
      if (!finished) {
        card.style.transform = ''
        card.style.boxShadow = ''
        card.style.willChange = ''
        if (view) view.style.perspectiveOrigin = ''
        if (shadow) shadow.style.opacity = '0'
        if (film) film.style.opacity = ''
      }
    }
  }, [key, style, ready, sheet, paper, print, table])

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
