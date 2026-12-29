import { useEffect, useMemo, useRef, useState } from 'react'
import { centreOf, turnPoint } from './cardArt'
import { FRAMING_ZOOM_MAX, FRAMING_ZOOM_SLACK, framingCrop, panFraming, settleFraming, zoomFraming, type Framing } from './framing'
import { prefersReducedMotion } from './motion'
import { enterPhotoFrame, monochrome, tracePhotoFrame, type PaintImage } from './paint'
import type { Scene, ScenePhoto } from './prepare'
import { haptics } from '../ui/haptics'

export interface SlotEditorCopy {
  /** The three hints under the card, by what the hand can do next. */
  tap: string
  move: string
  swap: string
  video: string
  slot: (index: number) => string
}

const W = 360
const H = 640
/** Overlay pixels per card unit: sharp on a phone without a huge canvas. */
const SCALE = 2
/** A press that travels less is a tap (card units). */
const TAP_SLOP = 5
const DRAG_START = 3
const KEY_STEP = 8
const CREAM = '#fffdf3'
/** The nudge may zoom past the limit for a moment. */
const NUDGE_ZOOM = FRAMING_ZOOM_SLACK * 1.1

interface Point { x: number; y: number }

/** The frame under a card point, if any; turned frames are met in their own axes. */
export function slotAt(photos: readonly ScenePhoto[], x: number, y: number): number {
  return photos.findIndex(({ destination: r, rotationDeg }) => {
    const [cx, cy] = centreOf(r)
    const [px, py] = rotationDeg ? turnPoint(x, y, cx, cy, -rotationDeg) : [x, y]
    return px >= r.x && px <= r.x + r.width && py >= r.y && py <= r.y + r.height
  })
}

/** What a tap on slot `hit` does while slot `at` is open (-1: none). */
export function tapAction(at: number, hit: number, video: number | null): 'open' | 'close' | 'swap' | 'none' {
  if (hit < 0 || hit === at) return at < 0 ? 'none' : 'close'
  if (at < 0) return 'open'
  return hit === video || at === video ? 'open' : 'swap'
}

/**
 * Photos on the card, moved by hand (the owner's approved round 2 gesture):
 * a tap opens a frame, which stays put while its photo slides and zooms under
 * it; a glimpse of the photo's hidden edges shows what there is to find; a tap
 * on another photo trades the two. The card itself is repainted only when the
 * hand lets go, everything before that is drawn on this layer. Android
 * `SlotEditorCanvas` follows the same rules.
 */
export function SlotEditor({ scene, images, sources, framings, video, copy, onFraming, onSwap, onHint }: {
  scene: Scene
  images: ReadonlyMap<string, PaintImage>
  /** The photos' own sizes, by content id. */
  sources: ReadonlyMap<string, { width: number; height: number }>
  /** What each photo shows now, by content id. */
  framings: ReadonlyMap<string, Framing>
  /** The video square's slot. */
  video: number | null
  copy: SlotEditorCopy
  onFraming: (photoId: string, framing: Framing) => void
  onSwap: (a: number, b: number) => void
  /** The hint belongs under the card, outside its turning sides. */
  onHint: (hint: string) => void
}) {
  const [at, setAt] = useState(-1)
  const [learned, setLearned] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const hand = useRef({
    points: new Map<number, Point>(), start: -1, moved: 0, live: null as Framing | null,
    ghost: 0, goal: 0, grid: 0, nudge: 0, pill: 0, raf: 0, spring: false, wheel: 0,
  })
  const photos = scene.photos
  const open = at >= 0 ? photos[at] ?? null : null
  const source = open === null ? null : sources.get(open.contentId) ?? null
  const latest = useRef({ open, source, at, onFraming, framings, scene, images, video })
  latest.current = { open, source, at, onFraming, framings, scene, images, video }

  const layout = useMemo(() => JSON.stringify([scene.grammarId, scene.styleId, photos.map((photo) => [photo.contentId, photo.destination])]), [scene])
  useEffect(() => { close() }, [layout])

  const calm = () => prefersReducedMotion()

  function draw(): void {
    const target = canvas.current
    const context = target?.getContext('2d')
    if (!target || !context) return
    const { open: photo, source: size, at: index, scene: card, images: bitmaps, video: film } = latest.current
    const state = hand.current
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.clearRect(0, 0, target.width, target.height)
    if (photo === null || size === null || state.live === null) return
    const image = bitmaps.get(photo.contentId)
    if (!image) return
    const frame = photo.destination
    let shown = state.live
    if (state.nudge > 0) {
      const sway = Math.sin((1 - state.nudge) * Math.PI * 2) * state.nudge
      shown = { fx: shown.fx + sway * 0.035, fy: shown.fy + sway * 0.02, z: shown.z * (1 + 0.09 * Math.sin((1 - state.nudge) * Math.PI)) }
    }
    const crop = framingCrop(size, frame, shown, NUDGE_ZOOM)
    if (crop === null) return
    const width = frame.width / crop.width
    const height = frame.height / crop.height
    const x = frame.x - crop.x * width
    const y = frame.y - crop.y * height
    const turned = (paint: () => void) => {
      context.save()
      if (photo.rotationDeg) {
        const [cx, cy] = centreOf(frame)
        context.translate(cx, cy)
        context.rotate((photo.rotationDeg * Math.PI) / 180)
        context.translate(-cx, -cy)
      }
      paint()
      context.restore()
    }
    context.setTransform(SCALE, 0, 0, SCALE, 0, 0)
    context.fillStyle = '#1d2136a6'
    context.fillRect(0, 0, W, H)
    if (state.ghost > 0.01) turned(() => {
      context.globalAlpha = 0.5 * state.ghost
      context.drawImage(image.source, x, y, width, height)
      context.globalAlpha = 0.8 * state.ghost
      context.strokeStyle = CREAM
      context.lineWidth = 0.8
      context.setLineDash([4, 4])
      context.strokeRect(x, y, width, height)
    })
    context.save()
    enterPhotoFrame(context, card.grammarId, photo)
    context.imageSmoothingQuality = 'high'
    context.drawImage(image.source, x, y, width, height)
    if (photo.mono) monochrome(context, frame)
    if (state.grid > 0.01) {
      context.globalAlpha = 0.55 * state.grid
      context.strokeStyle = '#fff'
      context.lineWidth = 0.7
      context.beginPath()
      for (const part of [1 / 3, 2 / 3]) {
        context.moveTo(frame.x + frame.width * part, frame.y)
        context.lineTo(frame.x + frame.width * part, frame.y + frame.height)
        context.moveTo(frame.x, frame.y + frame.height * part)
        context.lineTo(frame.x + frame.width, frame.y + frame.height * part)
      }
      context.stroke()
    }
    context.restore()
    turned(() => {
      context.strokeStyle = CREAM
      context.lineWidth = 3
      tracePhotoFrame(context, card.grammarId, photo)
      context.stroke()
      const arm = 20
      const inset = 3.5
      context.lineWidth = 6
      context.lineCap = 'round'
      context.lineJoin = 'round'
      context.beginPath()
      const right = frame.x + frame.width - inset
      const bottom = frame.y + frame.height - inset
      for (const [a, b, i, j] of [[frame.x + inset, frame.y + inset, 1, 1], [right, frame.y + inset, -1, 1], [right, bottom, -1, -1], [frame.x + inset, bottom, 1, -1]] as const) {
        context.moveTo(a + arm * i, b)
        context.lineTo(a, b)
        context.lineTo(a, b + arm * j)
      }
      context.stroke()
    })
    if (index !== film) card.photos.forEach((other, i) => {
      if (i === index || i === film) return
      const [cx, cy] = centreOf(other.destination)
      context.save()
      context.globalAlpha = 1 - state.ghost
      context.beginPath()
      context.arc(cx, cy, 19, 0, Math.PI * 2)
      context.fillStyle = '#faf9f5'
      context.fill()
      context.strokeStyle = '#333951'
      context.lineWidth = 2
      context.lineCap = 'round'
      context.lineJoin = 'round'
      context.beginPath()
      context.moveTo(cx - 8, cy - 4)
      context.lineTo(cx + 8, cy - 4)
      context.lineTo(cx + 4, cy - 8)
      context.moveTo(cx + 8, cy + 4)
      context.lineTo(cx - 8, cy + 4)
      context.lineTo(cx - 4, cy + 8)
      context.stroke()
      context.restore()
    })
    if (state.pill > 0) {
      const cx = frame.x + frame.width / 2
      const cy = frame.y + 24
      context.save()
      context.globalAlpha = Math.min(1, state.pill * 2)
      context.beginPath()
      context.roundRect(cx - 23, cy - 13, 46, 24, 12)
      context.fillStyle = '#1d2136d9'
      context.fill()
      context.fillStyle = CREAM
      context.font = '600 13px "Hold Sans", StudySans, sans-serif'
      context.textAlign = 'center'
      context.fillText(`${new Intl.NumberFormat(document.documentElement.lang || undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(state.live.z)}×`, cx, cy + 4)
      context.restore()
    }
  }

  function step(): void {
    const state = hand.current
    const { open: photo, source: size } = latest.current
    state.raf = 0
    const ease = calm() ? 1 : 0.2
    const dragging = state.points.size > 0 && state.moved > DRAG_START
    state.ghost += (state.goal - state.ghost) * ease
    state.grid += ((dragging ? 1 : 0) - state.grid) * ease
    if (state.nudge > 0) {
      state.nudge = calm() ? 0 : Math.max(0, state.nudge - 0.02)
      if (state.nudge === 0 && state.points.size === 0) state.goal = 0
    }
    if (state.pill > 0 && state.points.size === 0) state.pill = Math.max(0, state.pill - 0.03)
    if (state.spring && state.live !== null && photo !== null && size !== null) {
      const goal = Math.min(FRAMING_ZOOM_MAX, state.live.z)
      const z = calm() || state.live.z - goal < 0.004 ? goal : state.live.z + (goal - state.live.z) * 0.3
      state.live = settleFraming(size, photo.destination, { ...state.live, z }, FRAMING_ZOOM_SLACK)
      if (z === goal) state.spring = false
    }
    draw()
    if (photo !== null && (state.nudge > 0 || state.spring || (state.pill > 0 && state.points.size === 0) ||
      Math.abs(state.goal - state.ghost) > 0.01 || (state.grid > 0.01 && !dragging) || (dragging && state.grid < 0.98))) run()
  }

  function run(): void {
    if (hand.current.raf === 0) hand.current.raf = requestAnimationFrame(step)
  }

  function select(index: number): void {
    const state = hand.current
    const photo = photos[index]
    if (!photo) { close(); return }
    latest.current = { ...latest.current, at: index, open: photo, source: sources.get(photo.contentId) ?? null }
    Object.assign(state, { live: framings.get(photo.contentId) ?? null, ghost: 0, grid: 0, pill: 0, spring: false, goal: 1, nudge: 1 })
    haptics.tick()
    setAt(index)
    if (calm()) {
      Object.assign(state, { nudge: 0, ghost: 1 })
      setTimeout(() => { if (state.points.size === 0) { state.goal = 0; run() } }, 1200)
    }
    run()
  }

  function close(): void {
    const state = hand.current
    if (state.raf !== 0) cancelAnimationFrame(state.raf)
    clearTimeout(state.wheel)
    Object.assign(state, { raf: 0, live: null, ghost: 0, goal: 0, grid: 0, pill: 0, nudge: 0, spring: false })
    state.points.clear()
    latest.current = { ...latest.current, at: -1, open: null, source: null }
    setAt(-1)
    draw()
  }

  function tap(index: number): void {
    const now = latest.current.at
    const action = tapAction(now, index, video)
    if (action === 'close') close()
    else if (action === 'open') select(index)
    else if (action === 'swap') {
      close()
      haptics.cardFlip()
      onSwap(now, index)
      if (!calm()) root.current?.parentElement?.animate?.([{ transform: 'scale(.98)' }, { transform: 'none' }], { duration: 200, easing: 'ease-out' })
    }
  }

  function commit(): void {
    const { open: photo, source: size } = latest.current
    const live = hand.current.live
    if (photo === null || size === null || live === null) return
    const settled = settleFraming(size, photo.destination, live)
    if (settled !== null) onFraming(photo.contentId, settled)
  }

  /** One movement of the hand, in card units; the frame's own axes when it is turned. */
  function pan(dx: number, dy: number): void {
    const { open: photo, source: size } = latest.current
    const live = hand.current.live
    if (photo === null || size === null || live === null) return
    const [x, y] = photo.rotationDeg ? turnPoint(dx, dy, 0, 0, -photo.rotationDeg) : [dx, dy]
    hand.current.live = panFraming(size, photo.destination, live, x / photo.destination.width, y / photo.destination.height, FRAMING_ZOOM_SLACK) ?? live
  }

  function zoom(factor: number, centre: Point | null, limit = FRAMING_ZOOM_SLACK): void {
    const { open: photo, source: size } = latest.current
    const live = hand.current.live
    if (photo === null || size === null || live === null) return
    const frame = photo.destination
    const px = centre === null ? 0.5 : Math.min(1, Math.max(0, (centre.x - frame.x) / frame.width))
    const py = centre === null ? 0.5 : Math.min(1, Math.max(0, (centre.y - frame.y) / frame.height))
    hand.current.live = zoomFraming(size, frame, live, factor, px, py, limit) ?? live
    hand.current.pill = 1
  }

  const where = (event: { clientX: number; clientY: number }): Point => {
    const box = root.current!.getBoundingClientRect()
    return { x: ((event.clientX - box.left) / box.width) * W, y: ((event.clientY - box.top) / box.height) * H }
  }

  // React listens to wheel passively, and a pinch on a trackpad must not zoom the page.
  useEffect(() => {
    const target = root.current
    if (target === null) return
    const wheel = (event: WheelEvent) => {
      const state = hand.current
      if (latest.current.at < 0) return
      event.preventDefault()
      Object.assign(state, { goal: 1, nudge: 0 })
      zoom(Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0016)), where(event))
      setLearned(true)
      clearTimeout(state.wheel)
      state.wheel = window.setTimeout(() => { Object.assign(state, { goal: 0, spring: true }); commit(); run() }, 350)
      run()
    }
    target.addEventListener('wheel', wheel, { passive: false })
    return () => {
      target.removeEventListener('wheel', wheel)
      clearTimeout(hand.current.wheel)
      cancelAnimationFrame(hand.current.raf)
      hand.current.raf = 0
    }
  }, [])

  const lift = (event: React.PointerEvent, cancelled: boolean) => {
    const state = hand.current
    if (at >= 0) event.stopPropagation()
    if (!state.points.delete(event.pointerId) || state.points.size > 0) return
    const tapped = !cancelled && state.moved <= TAP_SLOP
    state.goal = 0
    if (tapped) { tap(state.start); return }
    if (at < 0) return
    state.spring = (state.live?.z ?? 1) > FRAMING_ZOOM_MAX
    commit()
    run()
  }

  const hint = at < 0 ? copy.tap : !learned ? copy.move : at === video ? copy.video : copy.swap
  useEffect(() => { onHint(hint) }, [hint])
  return (
    <div ref={root} className="slot-editor" data-testid="slot-editor" data-open={at >= 0 ? at : undefined}
      onPointerDown={(event) => {
        const state = hand.current
        const point = where(event)
        state.points.set(event.pointerId, point)
        if (state.points.size === 1) Object.assign(state, { start: slotAt(photos, point.x, point.y), moved: 0 })
        if (at < 0) return
        event.stopPropagation()
        state.nudge = 0
        try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* the pointer is already up */ }
      }}
      onPointerMove={(event) => {
        const state = hand.current
        const old = state.points.get(event.pointerId)
        if (!old) return
        const now = where(event)
        state.moved += Math.hypot(now.x - old.x, now.y - old.y)
        state.points.set(event.pointerId, now)
        if (at < 0) return
        event.stopPropagation()
        if (state.moved <= DRAG_START) return
        state.goal = 1
        const other = [...state.points].find(([id]) => id !== event.pointerId)?.[1]
        if (other) {
          const apart = (point: Point) => Math.hypot(point.x - other.x, point.y - other.y)
          zoom(apart(now) / Math.max(8, apart(old)), { x: (now.x + other.x) / 2, y: (now.y + other.y) / 2 })
          pan((now.x - old.x) / 2, (now.y - old.y) / 2)
        } else pan(now.x - old.x, now.y - old.y)
        if (!learned) setLearned(true)
        run()
      }}
      onPointerUp={(event) => lift(event, false)}
      onPointerCancel={(event) => lift(event, true)}
      onKeyDown={(event) => {
        if (at < 0) return
        const move = { ArrowLeft: [-KEY_STEP, 0], ArrowRight: [KEY_STEP, 0], ArrowUp: [0, -KEY_STEP], ArrowDown: [0, KEY_STEP] }[event.key]
        if (move) pan(move[0]!, move[1]!)
        else if (event.key === '+' || event.key === '=') zoom(1.1, null, FRAMING_ZOOM_MAX)
        else if (event.key === '-') zoom(0.9, null, FRAMING_ZOOM_MAX)
        else if (event.key === 'Escape') { event.stopPropagation(); close(); return }
        else return
        event.preventDefault()
        setLearned(true)
        commit()
        run()
      }}>
      <canvas ref={canvas} width={W * SCALE} height={H * SCALE} aria-hidden="true" />
      {photos.map((photo, index) => (
        <button key={photo.contentId} type="button" className="slot-hit" data-testid={`creator-slot-${index}`} aria-pressed={index === at} aria-label={copy.slot(index)}
          style={{
            left: `${(photo.destination.x / W) * 100}%`, top: `${(photo.destination.y / H) * 100}%`,
            width: `${(photo.destination.width / W) * 100}%`, height: `${(photo.destination.height / H) * 100}%`,
          }}
          // The pointer is handled above; a click without one comes from the keyboard or a screen reader.
          onClick={(event) => { if (event.detail === 0) tap(index) }} />
      ))}
    </div>
  )
}
