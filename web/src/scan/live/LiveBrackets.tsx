import { useEffect, useRef } from 'react'
import { guideFrame } from '../guideFrame'
import { alignTo, lerpQuad, rectQuad, type Pt, type Quad } from './quad'
import type { TrackedQuad } from './quadTracker'

/** The tracked card, written by the live loop and read every frame without a render. */
export interface CardTrack { current: TrackedQuad | null }

/** Time in which the brackets close about two thirds of the way to the card. */
const GLIDE_MS = 90
/** Arm length over the shorter of the two sides that meet in the corner. */
const ARM = 0.13

/** The brackets' next place: always on the way to `target`, never a jump. */
export function glide(from: Quad, target: Quad, elapsedMs: number): Quad {
  return lerpQuad(from, target, 1 - Math.exp(-Math.max(0, elapsedMs) / GLIDE_MS))
}

/** Four corner brackets lying in the card's own perspective. */
export function bracketPath(quad: Quad): string {
  return quad.map((corner, i) => {
    const before = quad[(i + 3) % 4]!, after = quad[(i + 1) % 4]!
    const arm = ARM * Math.min(Math.hypot(before.x - corner.x, before.y - corner.y), Math.hypot(after.x - corner.x, after.y - corner.y))
    const toward = (to: Pt) => {
      const length = Math.max(1, Math.hypot(to.x - corner.x, to.y - corner.y))
      return `${(corner.x + (to.x - corner.x) * arm / length).toFixed(1)} ${(corner.y + (to.y - corner.y) * arm / length).toFixed(1)}`
    }
    return `M${toward(before)}L${corner.x.toFixed(1)} ${corner.y.toFixed(1)}L${toward(after)}`
  }).join('')
}

/**
 * The brackets while the camera is live: at rest they outline the guide, and
 * they glide onto the corners of the card once it is found. Drawn in the
 * camera frame's own pixels over the picture.
 */
export function LiveBrackets({ width, height, track }: { width: number; height: number; track: CardTrack }) {
  const path = useRef<SVGPathElement>(null)
  useEffect(() => {
    const guide = guideFrame(width, height)
    if (guide === null) return
    const rest = rectQuad(guide.left / 100 * width, guide.top / 100 * height, guide.width / 100 * width, guide.height / 100 * height)
    let shown = rest
    let last: number | null = null
    let frame = 0
    const step = (now: number) => {
      const card = track.current
      const target = alignTo(shown, card?.locked ? card.quad : rest)
      shown = glide(shown, target, last === null ? 0 : now - last)
      last = now
      path.current?.setAttribute('d', bracketPath(shown))
      path.current?.toggleAttribute('data-steady', card?.steady === true)
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [width, height, track])
  return <svg className="scan-brackets" viewBox={`0 0 ${width} ${height}`} aria-hidden="true" data-testid="scan-guide"><path ref={path} /></svg>
}
