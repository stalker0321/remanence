import { useRef, type Ref } from 'react'
import { FRAMING_ZOOM_MAX } from './framing'
import { entersDetent, zoomOfRail } from './slotGesture'

/** The thumb is taken hold of rather than jumped to when the finger lands this near it (px). */
const GRAB = 24
const KEY_ZOOM = 0.1

/** Moves the thumb without a render: the hand's zoom changes every frame. */
export function placeThumb(rail: HTMLElement | null, z: number, place: number): void {
  if (rail === null) return
  rail.style.setProperty('--zoom', place.toFixed(4))
  rail.setAttribute('aria-valuenow', z.toFixed(2))
}

/**
 * The zoom of the open photo, on a thin rail beside the card's right edge: 1×
 * at the bottom, the most a frame allows at the top. It is there only while a
 * photo is open. Android `SlotZoomSlider` is the same rail.
 */
export function ZoomSlider({ open, label, rail, zoom, onZoom, onDetent, onEnd }: {
  open: boolean
  label: string
  rail: Ref<HTMLDivElement>
  /** The zoom now. */
  zoom: () => number
  onZoom: (z: number) => void
  /** The thumb fell into the notch at 1×. */
  onDetent: () => void
  onEnd: () => void
}) {
  const held = useRef<{ id: number; offset: number } | null>(null)
  const set = (z: number): void => {
    const before = zoom()
    if (z === before) return
    onZoom(z)
    if (entersDetent(before, z)) onDetent()
  }
  const track = (target: HTMLElement) => target.querySelector('.slot-zoom-track')!.getBoundingClientRect()
  const placeAt = (event: React.PointerEvent<HTMLDivElement>, offset: number): number => {
    const box = track(event.currentTarget)
    return (box.bottom - event.clientY - offset) / box.height
  }
  const release = (event: React.PointerEvent): void => {
    event.stopPropagation()
    if (held.current?.id !== event.pointerId) return
    held.current = null
    onEnd()
  }
  return (
    <div ref={rail} className="slot-zoom" role="slider" data-testid="slot-zoom" data-open={open ? 'true' : undefined} inert={!open}
      tabIndex={open ? 0 : -1} aria-label={label} aria-orientation="vertical" aria-valuemin={1} aria-valuemax={FRAMING_ZOOM_MAX} aria-valuenow={1}
      onPointerDown={(event) => {
        event.stopPropagation()
        if (!open || held.current !== null) return
        const box = track(event.currentTarget)
        const thumb = box.bottom - ((zoom() - 1) / (FRAMING_ZOOM_MAX - 1)) * box.height
        const offset = Math.abs(event.clientY - thumb) <= GRAB ? thumb - event.clientY : 0
        held.current = { id: event.pointerId, offset }
        try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* the pointer is already up */ }
        if (offset === 0) set(zoomOfRail(placeAt(event, 0)))
      }}
      onPointerMove={(event) => {
        event.stopPropagation()
        if (held.current?.id === event.pointerId) set(zoomOfRail(placeAt(event, held.current.offset)))
      }}
      onPointerUp={release} onPointerCancel={release}
      onKeyDown={(event) => {
        const now = zoom()
        const next = { ArrowUp: now + KEY_ZOOM, ArrowRight: now + KEY_ZOOM, ArrowDown: now - KEY_ZOOM, ArrowLeft: now - KEY_ZOOM, Home: 1, End: FRAMING_ZOOM_MAX }[event.key]
        if (next === undefined) return
        event.preventDefault()
        // The keys step evenly: the notch would swallow the first step up.
        set(Math.min(FRAMING_ZOOM_MAX, Math.max(1, Math.round(next * 100) / 100)))
        onEnd()
      }}>
      <span className="slot-zoom-track"><i /></span>
    </div>
  )
}
