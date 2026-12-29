import { useLayoutEffect, useRef, type Ref } from 'react'
import type { Box } from '../cameraBox'
import type { CardFace } from './viewfinder'
import { lerpQuad, mapQuad, matrix3dFromQuad, rectQuad, type Quad } from './quad'
import { prefersReducedMotion } from '../../collage/motion'

export const LIFT_HOLD_MS = 120
export const LIFT_MS = 700

/** Where the lifted card comes to rest: its own proportions, in the middle of the guide, a little smaller. */
export function restBox(guide: Box, face: { width: number; height: number }): Box {
  const scale = Math.min(guide.width / face.width, guide.height / face.height) * 0.93
  const width = face.width * scale, height = face.height * scale
  return { left: guide.left + (guide.width - width) / 2, top: guide.top + (guide.height - height) / 2, width, height }
}

/**
 * The card's four corners on the stage `ms` after the shutter: first exactly
 * where they lay in the photo, at last a flat upright card at `rest`.
 */
export function liftedCorners(face: Pick<CardFace, 'quad'>, picture: Box, rest: Box, ms: number): Quad {
  const lying = mapQuad(face.quad, (p) => ({ x: picture.left + p.x * picture.width, y: picture.top + p.y * picture.height }))
  const t = Math.min(1, Math.max(0, (ms - LIFT_HOLD_MS) / LIFT_MS))
  return lerpQuad(lying, rectQuad(rest.left, rest.top, rest.width, rest.height), 1 - (1 - t) ** 3)
}

/** The person's card peeling out of the photo it was found in. */
export function LiftedCard({ face, picture, guide, working, element }: { face: CardFace; picture: Box; guide: Box; working: boolean; element?: Ref<HTMLDivElement> }) {
  const card = useRef<HTMLDivElement>(null)
  const began = useRef<{ face: CardFace; at: number } | null>(null)
  const rest = restBox(guide, face)
  useLayoutEffect(() => {
    if (began.current?.face !== face) began.current = { face, at: performance.now() }
    const from = prefersReducedMotion() ? -Infinity : began.current.at
    let frame = 0
    const place = () => {
      const ms = performance.now() - from
      const settled = ms >= LIFT_HOLD_MS + LIFT_MS
      const node = card.current
      if (!node) return
      node.style.transform = matrix3dFromQuad(rest.width, rest.height, liftedCorners(face, picture, rest, settled ? Infinity : ms)) ?? ''
      node.toggleAttribute('data-up', ms > LIFT_HOLD_MS)
      if (!settled) frame = requestAnimationFrame(place)
    }
    place()
    return () => cancelAnimationFrame(frame)
  })
  return <div ref={(node) => { card.current = node; if (typeof element === 'function') element(node); else if (element) element.current = node }}
    className="scan-lifted" data-working={working || undefined} data-testid="scan-lifted" style={{ width: rest.width, height: rest.height }}>
    <img src={face.url} alt="" />
    {working ? <i className="scan-shimmer" aria-hidden="true" /> : null}
  </div>
}
