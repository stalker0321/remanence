import { monochrome } from './paint'
import type { Scene, ScenePhoto } from './prepare'
import { EXPORT_SCALE, freeCanvas, sheetRaster, sizeCanvas } from './sheetRaster'

/**
 * The shared story of a card with a video square: a 1080×1920 film in which
 * the card stands still and only its square plays. The card is painted once
 * with the square's frame left clear; every film frame goes under it. It is
 * recorded in real time, so it is made while the share sheet is open and
 * handed over on a fresh tap (browsers refuse to share long after one).
 * Android's `CapsuleStoryVideo` is the same picture.
 */

export const STORY_FPS = 30
const VIDEO_BITS = 10_000_000
const AUDIO_BITS = 128_000
/** A take shorter than this is repeated up to about {@link REPEAT_MS}. */
const SHORT_MS = 3_000
const REPEAT_MS = 6_000

/** MP4 first: it is what phones and story apps take. H.264 level 4.0 is the lowest that holds 1080×1920 at 30. */
const STORY_TYPES = [
  'video/mp4;codecs=avc1.640028,mp4a.40.2',
  'video/mp4;codecs=avc1.4D0028,mp4a.40.2',
  'video/mp4;codecs=avc1.42E028,mp4a.40.2',
  'video/mp4;codecs=avc1,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp9',
  'video/webm',
]

/** What this browser records a story as, or null: then the picture is shared instead. */
export function storyType(supported: ((type: string) => boolean) | null): string | null {
  if (supported === null) return null
  return STORY_TYPES.find((type) => {
    try {
      return supported(type)
    } catch {
      return false
    }
  }) ?? null
}

/** How many times the film plays in the story. */
export function storyPasses(durationMs: number): number {
  return durationMs >= SHORT_MS ? 1 : Math.ceil(REPEAT_MS / Math.max(1, durationMs))
}

export function storyFile(blob: Blob, type: string): File {
  const plain = type.split(';')[0]!.trim()
  return new File([blob], plain === 'video/mp4' ? 'remanence.mp4' : 'remanence.webm', { type: plain })
}

interface Box { x: number; y: number; width: number; height: number }

/** Where the film goes in the 1080×1920 story. */
export interface StorySlot {
  photo: ScenePhoto
  /** The square's frame in story pixels, before its turn. */
  frame: Box
  /** The clockwise turn about the frame's middle. */
  rotationDeg: number
  /** The visible part of the film's square, 0 to 1: the poster's own crop and zoom. */
  window: Box
  /** Whole pixels that hold the turned frame: all that changes from frame to frame. */
  bounds: Box
}

export function storySlot(scene: Scene, posterContentId: string, posterSide: number): StorySlot | null {
  const photo = scene.photos.find((item) => item.contentId === posterContentId)
  if (!photo || !(posterSide > 0)) return null
  const { width, height, scale } = sheetRaster(scene, EXPORT_SCALE)
  const { destination, source } = photo
  const frame = { x: destination.x * scale, y: destination.y * scale, width: destination.width * scale, height: destination.height * scale }
  const angle = ((photo.rotationDeg ?? 0) * Math.PI) / 180
  const [cos, sin] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))]
  const across = frame.width * cos + frame.height * sin
  const down = frame.width * sin + frame.height * cos
  const [cx, cy] = [frame.x + frame.width / 2, frame.y + frame.height / 2]
  // Two spare pixels for the smoothed edge.
  const left = Math.max(0, Math.floor(cx - across / 2) - 2)
  const top = Math.max(0, Math.floor(cy - down / 2) - 2)
  const right = Math.min(width, Math.ceil(cx + across / 2) + 2)
  const bottom = Math.min(height, Math.ceil(cy + down / 2) + 2)
  return {
    photo,
    frame,
    rotationDeg: photo.rotationDeg ?? 0,
    window: { x: source.x / posterSide, y: source.y / posterSide, width: source.width / posterSide, height: source.height / posterSide },
    bounds: { x: left, y: top, width: right - left, height: bottom - top },
  }
}

/** The slot's window in a decoded frame's own pixels; the poster is the middle square of the film. */
export function filmWindow(slot: StorySlot, videoWidth: number, videoHeight: number): Box {
  const side = Math.min(videoWidth, videoHeight)
  return {
    x: (videoWidth - side) / 2 + slot.window.x * side,
    y: (videoHeight - side) / 2 + slot.window.y * side,
    width: slot.window.width * side,
    height: slot.window.height * side,
  }
}

/** One frame of the story: the film in its frame, then the card with the clear frame over it. */
export function paintStoryFrame(
  context: CanvasRenderingContext2D,
  slot: StorySlot,
  film: { source: CanvasImageSource; width: number; height: number },
  front: CanvasImageSource,
): void {
  if (film.width < 1 || film.height < 1) return
  const { frame, bounds } = slot
  const from = filmWindow(slot, film.width, film.height)
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.save()
  if (slot.rotationDeg !== 0) {
    const [cx, cy] = [frame.x + frame.width / 2, frame.y + frame.height / 2]
    context.translate(cx, cy)
    context.rotate((slot.rotationDeg * Math.PI) / 180)
    context.translate(-cx, -cy)
  }
  context.drawImage(film.source, from.x, from.y, from.width, from.height, frame.x, frame.y, frame.width, frame.height)
  // A layout that prints in black and white prints its film so too.
  if (slot.photo.mono) monochrome(context, frame)
  context.restore()
  context.drawImage(front, bounds.x, bounds.y, bounds.width, bounds.height, bounds.x, bounds.y, bounds.width, bounds.height)
}

/** The film's own sound on its way into the recording; it is never heard while recording. */
export interface StorySound {
  /** Null when the film has no sound this browser can read. */
  track(film: string): Promise<MediaStreamTrack | null>
  /** Plays the sound from the start, with the film. */
  play(): void
  close(): void
}

export interface StoryPorts {
  supported: ((type: string) => boolean) | null
  createCanvas(): HTMLCanvasElement
  createVideo(): HTMLVideoElement
  capture(canvas: HTMLCanvasElement, fps: number): MediaStream
  stream(tracks: MediaStreamTrack[]): MediaStream
  recorder(stream: MediaStream, options: MediaRecorderOptions): MediaRecorder
  openSound(): StorySound | null
  /** Calls back when the page is hidden: phones stop the film then. Returns the way to stop listening. */
  onHidden(listener: () => void): () => void
}

export interface StoryRequest {
  scene: Scene
  slot: StorySlot
  /** The film as an object URL; the held sheet owns it. */
  film: string
  durationMs: number
  /** Paints the card at `scale`, with the frame of the photo `hole` left clear. */
  paint(context: CanvasRenderingContext2D, scale: number, hole: string | null): Promise<boolean>
  signal: AbortSignal
  onProgress(share: number): void
}

const aborted = () => new DOMException('stopped', 'AbortError')

/**
 * Records the story. Null when this browser cannot, or it failed: the caller
 * shares the picture. Rejects only when `signal` stops it. Call it from the
 * tap itself, so that the browser lets the sound in.
 */
export async function recordStory(request: StoryRequest, ports: StoryPorts = browserPorts()): Promise<File | null> {
  const { signal } = request
  if (signal.aborted) throw aborted()
  const type = storyType(ports.supported)
  if (type === null) return null

  let sound: StorySound | null = null
  let video: HTMLVideoElement | null = null
  let stopLoop = () => {}
  let recorder: MediaRecorder | null = null
  let watchdog: ReturnType<typeof setTimeout> | undefined
  const canvases: HTMLCanvasElement[] = []
  const tracks: MediaStreamTrack[] = []

  let halt!: (reason: unknown) => void
  // Settles every wait below at once, whatever the browser forgot to tell us.
  const halted = new Promise<never>((_, reject) => { halt = reject })
  halted.catch(() => undefined)
  const orHalt = <T>(work: Promise<T>): Promise<T> => Promise.race([work, halted])
  const onAbort = () => halt(aborted())
  signal.addEventListener('abort', onAbort)
  const unhide = ports.onHidden(() => halt(new Error('hidden')))

  try {
    // Before the first wait: a sound may only be opened inside the tap.
    try { sound = ports.openSound() } catch { sound = null }
    const canvas = () => {
      const made = ports.createCanvas()
      canvases.push(made)
      sizeCanvas(made, sheetRaster(request.scene, EXPORT_SCALE))
      const context = made.getContext('2d')
      if (context === null) throw new Error('canvas')
      return { made, context }
    }
    const [stage, front] = [canvas(), canvas()]
    const passes = storyPasses(request.durationMs)
    watchdog = setTimeout(() => halt(new Error('timeout')), request.durationMs * passes * 2 + 20_000)

    if (!await orHalt(request.paint(stage.context, EXPORT_SCALE, null))) return null
    if (!await orHalt(request.paint(front.context, EXPORT_SCALE, request.slot.photo.contentId))) return null

    const player = ports.createVideo()
    video = player
    player.src = request.film
    await orHalt(loaded(player))
    // A story without sound is better than no story.
    const voice = sound === null ? null : await orHalt(sound.track(request.film).catch(() => null))

    const draw = () => paintStoryFrame(stage.context, request.slot,
      { source: player, width: player.videoWidth, height: player.videoHeight }, front.made)
    draw()
    tracks.push(...ports.capture(stage.made, STORY_FPS).getVideoTracks())
    if (tracks.length === 0) return null
    if (voice !== null) tracks.push(voice)
    const taking = ports.recorder(ports.stream(tracks), { mimeType: type, videoBitsPerSecond: VIDEO_BITS, audioBitsPerSecond: AUDIO_BITS })
    recorder = taking
    const chunks: Blob[] = []
    const finished = new Promise<void>((resolve, reject) => {
      taking.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data) }
      taking.onstop = () => resolve()
      taking.onerror = () => reject(new Error('recorder'))
    })
    finished.catch((reason: unknown) => halt(reason))
    taking.start()

    const total = request.durationMs * passes
    for (let pass = 0; pass < passes; pass += 1) {
      const over = ended(player)
      if (pass > 0) player.currentTime = 0
      await orHalt(player.play())
      if (voice !== null) sound?.play()
      stopLoop()
      stopLoop = eachFrame(player, () => {
        draw()
        request.onProgress(Math.min(0.99, (pass * request.durationMs + player.currentTime * 1000) / total))
      })
      await orHalt(over)
    }
    stopLoop()
    draw()
    taking.stop()
    await orHalt(finished)
    const blob = new Blob(chunks, { type })
    return blob.size === 0 ? null : storyFile(blob, taking.mimeType || type)
  } catch (error) {
    if (signal.aborted) throw aborted()
    console.warn('story: sharing the picture instead', error instanceof Error ? error.message : 'failed')
    return null
  } finally {
    clearTimeout(watchdog)
    signal.removeEventListener('abort', onAbort)
    unhide()
    stopLoop()
    if (recorder !== null) {
      recorder.ondataavailable = null
      recorder.onstop = null
      recorder.onerror = null
      try { if (recorder.state !== 'inactive') recorder.stop() } catch { /* already gone */ }
    }
    for (const track of tracks) track.stop()
    if (video !== null) {
      video.pause()
      video.removeAttribute('src')
      video.load()
      video.remove()
    }
    try { sound?.close() } catch { /* already closed */ }
    canvases.forEach(freeCanvas)
  }
}

/** Waits for the first frame. iPhone may load nothing before `play`, so the film is started, stopped and rewound. */
async function loaded(video: HTMLVideoElement): Promise<void> {
  if (video.readyState < 2) {
    await new Promise<void>((resolve, reject) => {
      video.addEventListener('loadeddata', () => resolve(), { once: true })
      video.addEventListener('error', () => reject(new Error('film')), { once: true })
      video.load()
      video.play().catch(() => undefined)
    })
    video.pause()
  }
  if (video.currentTime > 0) {
    await new Promise<void>((resolve) => {
      video.addEventListener('seeked', () => resolve(), { once: true })
      video.currentTime = 0
    })
  }
}

function ended(video: HTMLVideoElement): Promise<void> {
  return new Promise((resolve) => { video.addEventListener('ended', () => resolve(), { once: true }) })
}

/** Runs `step` on every new film frame, or every screen frame where the browser cannot tell. */
function eachFrame(video: HTMLVideoElement, step: () => void): () => void {
  let live = true
  let id = 0
  const byFilm = typeof video.requestVideoFrameCallback === 'function'
  const next = () => {
    if (!live) return
    id = byFilm ? video.requestVideoFrameCallback(run) : requestAnimationFrame(run)
  }
  const run = () => {
    if (!live) return
    step()
    next()
  }
  next()
  return () => {
    live = false
    if (byFilm) video.cancelVideoFrameCallback(id)
    else cancelAnimationFrame(id)
  }
}

export function storySupported(): boolean {
  return typeof HTMLCanvasElement !== 'undefined'
    && typeof HTMLCanvasElement.prototype.captureStream === 'function'
    && storyType(browserSupport()) !== null
}

function browserSupport(): ((type: string) => boolean) | null {
  return typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function'
    ? null : (type) => MediaRecorder.isTypeSupported(type)
}

function browserPorts(): StoryPorts {
  return {
    supported: storySupported() ? browserSupport() : null,
    createCanvas: () => document.createElement('canvas'),
    createVideo() {
      const video = document.createElement('video')
      video.muted = true
      video.playsInline = true
      video.preload = 'auto'
      video.setAttribute('aria-hidden', 'true')
      // iPhone decodes frames reliably only for a film that is on the page.
      video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none'
      document.body.append(video)
      return video
    },
    capture: (canvas, fps) => canvas.captureStream(fps),
    stream: (tracks) => new MediaStream(tracks),
    recorder: (stream, options) => new MediaRecorder(stream, options),
    openSound: openBrowserSound,
    onHidden(listener) {
      const check = () => { if (document.hidden) listener() }
      document.addEventListener('visibilitychange', check)
      return () => document.removeEventListener('visibilitychange', check)
    },
  }
}

function openBrowserSound(): StorySound | null {
  if (typeof AudioContext === 'undefined') return null
  const context = new AudioContext()
  const resumed = context.resume().catch(() => undefined)
  const destination = context.createMediaStreamDestination()
  let buffer: AudioBuffer | null = null
  let playing: AudioBufferSourceNode | null = null
  return {
    async track(film) {
      buffer = await context.decodeAudioData(await (await fetch(film)).arrayBuffer())
      // A sound the browser keeps asleep would hold the whole recording back.
      await Promise.race([resumed, new Promise((resolve) => setTimeout(resolve, 700))])
      return context.state === 'running' ? destination.stream.getAudioTracks()[0] ?? null : null
    },
    play() {
      playing?.stop()
      playing = context.createBufferSource()
      playing.buffer = buffer
      playing.connect(destination)
      playing.start()
    },
    close() {
      buffer = null
      void context.close().catch(() => undefined)
    },
  }
}

export type StoryState =
  | { kind: 'idle' }
  | { kind: 'making'; share: number }
  | { kind: 'ready'; file: File }
  /** No film came out: the picture is shared instead. */
  | { kind: 'picture' }

/** One card's story: made once, kept while the card is open, stopped with the share sheet. */
export class StoryExport {
  #state: StoryState = { kind: 'idle' }
  #run: AbortController | null = null

  constructor(private readonly changed: (state: StoryState) => void) {}

  get state(): StoryState {
    return this.#state
  }

  /** Does nothing while one is being made or is ready; one that failed is tried again. */
  async start(make: (signal: AbortSignal, onProgress: (share: number) => void) => Promise<File | null>): Promise<void> {
    if (this.#run !== null || this.#state.kind === 'ready') return
    const run = new AbortController()
    this.#run = run
    this.#set({ kind: 'making', share: 0 })
    let file: File | null = null
    try {
      file = await make(run.signal, (share) => {
        // The row shows whole per cent; no need to draw it more often.
        const shown = this.#state.kind === 'making' ? Math.floor(this.#state.share * 100) : 0
        if (this.#run === run && Math.floor(share * 100) > shown) this.#set({ kind: 'making', share })
      })
    } catch {
      file = null
    }
    if (this.#run !== run) return
    this.#run = null
    this.#set(file === null ? { kind: 'picture' } : { kind: 'ready', file })
  }

  /** The share sheet closed: a story in the making stops, a ready one stays for the next time. */
  cancel(): void {
    if (this.#run === null) return
    const run = this.#run
    this.#run = null
    run.abort()
    this.#set({ kind: 'idle' })
  }

  /** Another card, or none: nothing of this one is kept. */
  reset(): void {
    this.cancel()
    if (this.#state.kind !== 'idle') this.#set({ kind: 'idle' })
  }

  #set(state: StoryState): void {
    this.#state = state
    this.changed(state)
  }
}
