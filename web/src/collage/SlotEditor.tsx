import { useEffect, useMemo, useRef, useState } from 'react'
import { centreOf, turnPoint } from './cardArt'
import { FRAMING_ZOOM_MAX, FRAMING_ZOOM_SLACK, framingCrop, panFraming, settleFraming, zoomFraming, type Framing } from './framing'
import { prefersReducedMotion } from './motion'
import { enterPhotoFrame, monochrome, tracePhotoFrame, type PaintImage } from './paint'
import type { Scene, ScenePhoto } from './prepare'
import { haptics } from '../ui/haptics'
import { LAND_MS, SlotPress, canSwap, liftScale, railOfZoom, tapAction, type Point } from './slotGesture'
import { ZoomSlider, placeThumb } from './ZoomSlider'

export interface SlotEditorCopy {
  /** The three hints under the card, by what the hand can do next. */
  tap: string
  move: string
  swap: string
  video: string
  slot: (index: number) => string
  /** The zoom slider's name. */
  zoom: string
}

const W = 360
const H = 640
/** Overlay pixels per card unit: sharp on a phone without a huge canvas. */
const SCALE = 2
const DRAG_START = 3
const KEY_STEP = 8
const CREAM = '#fffdf3'
/** The nudge may zoom past the limit for a moment. */
const NUDGE_ZOOM = FRAMING_ZOOM_SLACK * 1.1
/** Room round the lifted photo's picture for a turned frame's corners, in shares of the frame. */
const GHOST_PAD = 0.15

/** The frame under a card point, if any; turned frames are met in their own axes. */
export function slotAt(photos: readonly ScenePhoto[], x: number, y: number): number {
  return photos.findIndex(({ destination: r, rotationDeg }) => {
    const [cx, cy] = centreOf(r)
    const [px, py] = rotationDeg ? turnPoint(x, y, cx, cy, -rotationDeg) : [x, y]
    return px >= r.x && px <= r.x + r.width && py >= r.y && py <= r.y + r.height
  })
}

/**
 * Photos on the card, moved by hand (the owner's approved round 2 gesture):
 * a tap opens a frame, which stays put while its photo slides and zooms under
 * it, with the zoom also on a slider beside the card; a glimpse of the photo's
 * hidden edges shows what there is to find. A tap on another photo opens that
 * one, a tap anywhere else lets go. Held for a moment, a photo comes off the
 * card, and dropped on another the two trade places. The card itself is repainted only when the
 * hand lets go, everything before that is drawn on this layer. Android
 * `SlotEditorCanvas` follows the same rules.
 */
export function SlotEditor({ scene, images, sources, framings, video, copy, onFraming, onSwap, onHint, away = false }: {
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
  /** The card shows its back: an open photo is let go. */
  away?: boolean
}) {
  const [at, setAt] = useState(-1)
  const [learned, setLearned] = useState(false)
  /** The video was asked to leave its square. */
  const [refused, setRefused] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const rail = useRef<HTMLDivElement>(null)
  const ghost = useRef<HTMLCanvasElement>(null)
  const landing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const hand = useRef({
    points: new Map<number, Point>(), live: null as Framing | null, before: null as Framing | null, finger: { x: 0, y: 0 } as Point,
    carried: -1, over: -1, grab: { x: 0, y: 0 } as Point, railed: false,
    ghost: 0, goal: 0, grid: 0, nudge: 0, pill: 0, raf: 0, spring: false, wheel: 0,
  })
  const photos = scene.photos
  const open = at >= 0 ? photos[at] ?? null : null
  const source = open === null ? null : sources.get(open.contentId) ?? null
  const latest = useRef({ open, source, at, onFraming, onSwap, framings, sources, scene, images, video })
  latest.current = { open, source, at, onFraming, onSwap, framings, sources, scene, images, video }
  const press = useRef<SlotPress | null>(null)
  press.current ??= new SlotPress({
    hit: (point) => slotAt(latest.current.scene.photos, point.x, point.y),
    video: () => latest.current.video,
    onLift: (index) => pickUp(index),
    onOver: (index) => {
      hand.current.over = index
      if (index >= 0) haptics.slotEnter()
      draw()
    },
    onVideo: () => setRefused(true),
  })
  /** Nothing can be taken hold of while a dropped photo is still landing. */
  const landed = () => landing.current === undefined

  const layout = useMemo(() => JSON.stringify([scene.grammarId, scene.styleId, photos.map((photo) => [photo.contentId, photo.destination])]), [scene])
  useEffect(() => { putDown(); close() }, [layout])
  useEffect(() => { if (away) close() }, [away])
  useEffect(() => () => { press.current?.cancel(); clearTimeout(landing.current) }, [])
  // A tap anywhere off the card lets go of the photo, a press on another control too.
  useEffect(() => {
    if (at < 0) return
    const outside = (event: MouseEvent) => {
      const target = event.target as Node | null
      if (event.detail === 0 || root.current?.contains(target) || rail.current?.contains(target)) return
      close()
    }
    document.addEventListener('click', outside, true)
    return () => document.removeEventListener('click', outside, true)
  }, [at])

  const calm = () => prefersReducedMotion()

  function draw(): void {
    const target = canvas.current
    const context = target?.getContext('2d')
    if (!target || !context) return
    const { open: photo, source: size, scene: card, images: bitmaps } = latest.current
    const state = hand.current
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.clearRect(0, 0, target.width, target.height)
    if (hand.current.carried >= 0) { drawPlaces(context); return }
    if (photo === null || size === null || state.live === null) return
    const image = bitmaps.get(photo.contentId)
    if (!image) return
    placeThumb(rail.current, state.live.z, railOfZoom(state.live.z))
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

  /** While a photo is off the card: its empty place, and the one it would trade with. */
  function drawPlaces(context: CanvasRenderingContext2D): void {
    const { scene: card } = latest.current
    const state = hand.current
    context.setTransform(SCALE, 0, 0, SCALE, 0, 0)
    const place = (index: number, wash: string, line: string, width: number) => {
      const photo = card.photos[index]
      if (!photo) return
      context.save()
      enterPhotoFrame(context, card.grammarId, photo)
      context.fillStyle = wash
      context.fillRect(photo.destination.x - W, photo.destination.y - H, W * 3, H * 3)
      context.strokeStyle = line
      context.lineWidth = width
      tracePhotoFrame(context, card.grammarId, photo)
      context.stroke()
      context.restore()
    }
    place(state.carried, '#1d2136a6', '#fffdf359', 2)
    if (state.over >= 0) place(state.over, '#fffdf340', CREAM, 8)
  }

  /** The photo as it stands in its frame, on a sheet of its own that follows the finger. */
  function pickUp(index: number): void {
    const { scene: card, images: bitmaps, framings: shown, sources: originals } = latest.current
    const state = hand.current
    const photo = card.photos[index]
    const image = photo && bitmaps.get(photo.contentId)
    const size = photo && originals.get(photo.contentId)
    const framing = photo && shown.get(photo.contentId)
    const sheet = ghost.current
    if (!photo || !image || !size || !framing || !sheet) { press.current?.cancel(); return }
    if (state.raf !== 0) cancelAnimationFrame(state.raf)
    // What the finger moved before the hold was over goes back.
    Object.assign(state, { raf: 0, live: state.before, ghost: 0, goal: 0, grid: 0, pill: 0, nudge: 0, spring: false, carried: index, over: -1, grab: state.finger })
    const frame = photo.destination
    const [padX, padY] = [frame.width * GHOST_PAD, frame.height * GHOST_PAD]
    sheet.width = Math.round((frame.width + 2 * padX) * SCALE)
    sheet.height = Math.round((frame.height + 2 * padY) * SCALE)
    const context = sheet.getContext('2d')
    const crop = framingCrop(size, frame, framing)
    if (context && crop) {
      context.setTransform(SCALE, 0, 0, SCALE, (padX - frame.x) * SCALE, (padY - frame.y) * SCALE)
      enterPhotoFrame(context, card.grammarId, photo)
      context.imageSmoothingQuality = 'high'
      const [width, height] = [frame.width / crop.width, frame.height / crop.height]
      context.drawImage(image.source, frame.x - crop.x * width, frame.y - crop.y * height, width, height)
      if (photo.mono) monochrome(context, frame)
    }
    Object.assign(sheet.style, {
      left: `${((frame.x - padX) / W) * 100}%`, top: `${((frame.y - padY) / H) * 100}%`,
      width: `${((frame.width + 2 * padX) / W) * 100}%`, height: `${((frame.height + 2 * padY) / H) * 100}%`,
      // The point the finger took hold of stays under it.
      transformOrigin: `${((state.grab.x - frame.x + padX) / (frame.width + 2 * padX)) * 100}% ${((state.grab.y - frame.y + padY) / (frame.height + 2 * padY)) * 100}%`,
    })
    sheet.style.setProperty('--lift', liftScale(frame.width, frame.height).toFixed(4))
    sheet.dataset.carried = String(index)
    moveGhost(0, 0)
    haptics.photoLift()
    setRefused(false)
    draw()
  }

  /** Card units; the sheet is placed in shares of the card's width, so it holds through a resize. */
  function moveGhost(dx: number, dy: number): void {
    if (ghost.current) ghost.current.style.translate = `${((dx / W) * 100).toFixed(3)}cqw ${((dy / W) * 100).toFixed(3)}cqw`
  }

  function putDown(): void {
    clearTimeout(landing.current)
    landing.current = undefined
    Object.assign(hand.current, { carried: -1, over: -1 })
    const sheet = ghost.current
    if (sheet) { delete sheet.dataset.carried; delete sheet.dataset.landing; sheet.removeAttribute('style') }
  }

  /** The photo glides into the frame it was dropped on, or back into its own. */
  function land(from: number, to: number | null): void {
    const frames = latest.current.scene.photos
    const [here, there] = [frames[from]?.destination, frames[to ?? from]?.destination]
    const done = () => {
      putDown()
      close()
      if (to === null) return
      haptics.photoDrop()
      latest.current.onSwap(from, to)
      if (!calm()) root.current?.parentElement?.animate?.([{ transform: 'scale(.985)' }, { transform: 'none' }], { duration: 200, easing: 'ease-out' })
    }
    if (!here || !there || calm()) { done(); return }
    const sheet = ghost.current
    const scale = to === null ? 1 : Math.min(there.width / here.width, there.height / here.height)
    if (sheet) {
      sheet.dataset.landing = 'true'
      sheet.style.scale = String(scale)
    }
    const [hx, hy] = centreOf(here)
    const [tx, ty] = centreOf(there)
    // The sheet shrinks about the finger's point, so its middle has that much further to go.
    const { grab } = hand.current
    moveGhost(tx - grab.x - (hx - grab.x) * scale, ty - grab.y - (hy - grab.y) * scale)
    landing.current = setTimeout(done, LAND_MS)
  }

  function step(): void {
    const state = hand.current
    const { open: photo, source: size } = latest.current
    state.raf = 0
    const ease = calm() ? 1 : 0.2
    const pressed = state.points.size > 0 || state.railed
    const dragging = state.railed || (state.points.size > 0 && press.current!.moved > DRAG_START)
    state.ghost += (state.goal - state.ghost) * ease
    state.grid += ((dragging ? 1 : 0) - state.grid) * ease
    if (state.nudge > 0) {
      state.nudge = calm() ? 0 : Math.max(0, state.nudge - 0.02)
      if (state.nudge === 0 && !pressed) state.goal = 0
    }
    if (state.pill > 0 && !pressed) state.pill = Math.max(0, state.pill - 0.03)
    if (state.spring && state.live !== null && photo !== null && size !== null) {
      const goal = Math.min(FRAMING_ZOOM_MAX, state.live.z)
      const z = calm() || state.live.z - goal < 0.004 ? goal : state.live.z + (goal - state.live.z) * 0.3
      state.live = settleFraming(size, photo.destination, { ...state.live, z }, FRAMING_ZOOM_SLACK)
      if (z === goal) state.spring = false
    }
    draw()
    if (photo !== null && (state.nudge > 0 || state.spring || (state.pill > 0 && !pressed) ||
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
    setRefused(false)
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
    // A wheel has no release: what it did is kept even if the photo is let go right after.
    if (state.wheel !== 0) { clearTimeout(state.wheel); state.wheel = 0; commit() }
    press.current?.cancel()
    Object.assign(state, { raf: 0, live: null, ghost: 0, goal: 0, grid: 0, pill: 0, nudge: 0, spring: false, railed: false })
    state.points.clear()
    latest.current = { ...latest.current, at: -1, open: null, source: null }
    setAt(-1)
    draw()
  }

  function tap(index: number): void {
    const now = latest.current.at
    const action = tapAction(now, index)
    if (action === 'close') close()
    else if (action === 'open') select(index)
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

  /** The keyboard's way to trade places, Shift and an arrow: the photo before or after in the sender's order. */
  function trade(step: number): void {
    const now = latest.current.at
    let other = now + step
    if (other === video) other += step
    if (!canSwap(now, other, video) || other >= photos.length) return
    close()
    haptics.photoDrop()
    onSwap(now, other)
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
      if (latest.current.at < 0 || state.carried >= 0) return
      event.preventDefault()
      Object.assign(state, { goal: 1, nudge: 0 })
      zoom(Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0016)), where(event))
      setLearned(true)
      clearTimeout(state.wheel)
      state.wheel = window.setTimeout(() => { Object.assign(state, { goal: 0, spring: true, wheel: 0 }); commit(); run() }, 350)
      run()
    }
    // The page scrolls under a finger on the card, but not once that finger carries a photo.
    const still = (event: TouchEvent) => { if (hand.current.carried >= 0 && event.cancelable) event.preventDefault() }
    target.addEventListener('wheel', wheel, { passive: false })
    target.addEventListener('touchmove', still, { passive: false })
    return () => {
      target.removeEventListener('wheel', wheel)
      target.removeEventListener('touchmove', still)
      clearTimeout(hand.current.wheel)
      cancelAnimationFrame(hand.current.raf)
      hand.current.raf = 0
    }
  }, [])

  const lift = (event: React.PointerEvent, cancelled: boolean) => {
    const state = hand.current
    if (at >= 0 || state.carried >= 0) event.stopPropagation()
    // The finger that lifted a photo drops it, whatever another one still does.
    const carrier = state.carried >= 0 && state.points.keys().next().value === event.pointerId
    if (!state.points.delete(event.pointerId) || (state.points.size > 0 && !carrier)) return
    state.points.clear()
    const end = press.current!.end(cancelled)
    state.goal = 0
    if (end.kind === 'tap') { tap(end.index); return }
    if (end.kind !== 'moved') { land(end.from, end.kind === 'swap' ? end.to : null); return }
    if (at < 0) return
    state.spring = (state.live?.z ?? 1) > FRAMING_ZOOM_MAX
    commit()
    run()
  }

  const hint = refused ? copy.video : at < 0 ? copy.tap : !learned ? copy.move : at === video ? copy.video : copy.swap
  useEffect(() => { onHint(hint) }, [hint])
  return (<>
    <div ref={root} className="slot-editor" data-testid="slot-editor" data-open={at >= 0 ? at : undefined}
      onPointerDown={(event) => {
        const state = hand.current
        if (!landed() || (event.pointerType === 'mouse' && event.button !== 0)) return
        const point = where(event)
        state.points.set(event.pointerId, point)
        if (state.points.size === 1) {
          Object.assign(state, { before: state.live, finger: point })
          setRefused(false)
          press.current!.begin(point)
        } else press.current!.pinch()
        if (at >= 0) {
          event.stopPropagation()
          state.nudge = 0
        } else if (event.pointerType !== 'mouse') return
        // A finger is captured by the button under it; a mouse has to be, or it leaves the card with the photo.
        try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* the pointer is already up */ }
      }}
      onPointerMove={(event) => {
        const state = hand.current
        const old = state.points.get(event.pointerId)
        if (!old) return
        const now = where(event)
        state.points.set(event.pointerId, now)
        const pressing = press.current!
        // Only the finger that lifted the photo carries it.
        if (pressing.carried >= 0 && state.points.keys().next().value !== event.pointerId) return
        pressing.move(now, Math.hypot(now.x - old.x, now.y - old.y))
        state.finger = now
        if (pressing.carried >= 0) {
          event.stopPropagation()
          moveGhost(now.x - state.grab.x, now.y - state.grab.y)
          return
        }
        if (at < 0) return
        event.stopPropagation()
        if (pressing.moved <= DRAG_START) return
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
      onContextMenu={(event) => { if (hand.current.points.size > 0) event.preventDefault() }}
      onKeyDown={(event) => {
        if (at < 0) return
        if (event.shiftKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
          event.preventDefault()
          trade(event.key === 'ArrowLeft' ? -1 : 1)
          return
        }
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
        <button key={photo.contentId} type="button" className="slot-hit" data-testid={`creator-slot-${index}`} aria-pressed={index === at} aria-keyshortcuts="Shift+ArrowLeft Shift+ArrowRight" aria-label={copy.slot(index)}
          style={{
            left: `${(photo.destination.x / W) * 100}%`, top: `${(photo.destination.y / H) * 100}%`,
            width: `${(photo.destination.width / W) * 100}%`, height: `${(photo.destination.height / H) * 100}%`,
          }}
          // The pointer is handled above; a click without one comes from the keyboard or a screen reader.
          onClick={(event) => { if (event.detail === 0) tap(index) }} />
      ))}
    </div>
    <canvas ref={ghost} className="slot-ghost" data-testid="slot-ghost" aria-hidden="true" />
    <ZoomSlider open={at >= 0} label={copy.zoom} rail={rail} zoom={() => hand.current.live?.z ?? 1}
      onZoom={(z) => {
        const state = hand.current
        if (state.live === null) return
        Object.assign(state, { railed: true, goal: 1, nudge: 0 })
        zoom(z / state.live.z, null, FRAMING_ZOOM_MAX)
        // The notch is exactly 1, whatever the division left.
        if (state.live !== null) state.live = { ...state.live, z }
        if (!learned) setLearned(true)
        run()
      }}
      onDetent={() => haptics.zoomDetent()}
      onEnd={() => {
        Object.assign(hand.current, { railed: false, goal: 0 })
        commit()
        run()
      }} />
  </>)
}
