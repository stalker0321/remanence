import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { creatorChoices } from '../src/collage/creatorPreview'
import { paintScene, type PaintImage } from '../src/collage/paint'
import type { Scene } from '../src/collage/prepare'
import { filmWindow, paintStoryFrame, recordStory, StoryExport, storyFile, storyPasses, storySlot, storyType, type StoryPorts, type StoryState } from '../src/collage/storyVideo'
import { NOTE, SENDER, TRACK, measurer, photos, sealAndOpen } from './packSeal'

/**
 * Sharing a card with a video square. Android's `CapsuleStoryVideoTest` reads
 * the same `protocol/fixtures/story-slot-v1.json`, so the film sits in the same
 * pixels on both (`STORY_SLOT=write` records it again).
 */
const FILE = resolve(__dirname, '../../protocol/fixtures/story-slot-v1.json')
const SIDE = 1080
const round = (value: number) => Math.round(value * 1e6) / 1e6
const box = (b: { x: number; y: number; width: number; height: number }) => [b.x, b.y, b.width, b.height].map(round)

/** Every layout the site offers with a video square, sealed and opened, one per branch. */
async function videoScenes(): Promise<Array<{ grammar: string; branch: string; scene: Scene }>> {
  const found = new Map<string, { grammar: string; branch: string; scene: Scene }>()
  for (const sizes of [[[SIDE, SIDE], [1000, 1500], [1500, 1000]], [[SIDE, SIDE], [1000, 1500], [1500, 1000], [1000, 1400]]] as Array<Array<[number, number]>>) {
    for (const withTrack of [true, false]) {
      const source = photos(sizes, true)
      const views = creatorChoices({
        preview: { id: 'c', sender: SENDER, photos: source, note: NOTE, music: withTrack ? { artwork: false } : null },
        measurer, track: withTrack ? TRACK : null, seed: 'story', packsOffered: true, posterContentId: 'v',
      })
      for (const view of views) {
        const key = `${view.grammarId}/${view.branch}`
        if (found.has(key)) continue
        const { opened } = await sealAndOpen(view, source, withTrack)
        if (opened.kind !== 'ready') throw new Error(`${key}: ${opened.reason}`)
        found.set(key, { grammar: view.grammarId, branch: view.branch, scene: opened.scene })
      }
    }
  }
  return [...found.values()]
}

/** A context that writes down what is drawn, with the composite mode and turn it is drawn in. */
function recordingContext() {
  const calls: Array<{ name: string; args: unknown[]; mode: string }> = []
  const state = { globalCompositeOperation: 'source-over' } as Record<string, unknown>
  const saved: Array<Record<string, unknown>> = []
  const context = new Proxy(state, {
    get: (_, name: string) => name in state ? state[name] : (...args: unknown[]) => {
      if (name === 'save') saved.push({ ...state })
      if (name === 'restore') Object.assign(state, saved.pop())
      calls.push({ name, args, mode: String(state.globalCompositeOperation) })
      return name === 'measureText' ? { width: 10 } : name.startsWith('create') ? { addColorStop() {} } : undefined
    },
    set: (_, name: string, value) => { state[name] = value; return true },
  }) as unknown as CanvasRenderingContext2D
  return { context, calls }
}

describe('where the film sits in a 1080×1920 story', () => {
  it('is the video square of every layout, g53–g59 included, with the poster’s own crop', async () => {
    const scenes = await videoScenes()
    const grammars = new Set(scenes.map((entry) => entry.grammar))
    for (const gid of [28, 44, 48, 49, 50, 52, 53, 54, 55, 56, 57, 58, 59]) expect(grammars, `g${gid}`).toContain(`g${gid}`)
    const cases = scenes.map(({ grammar, branch, scene }) => {
      const slot = storySlot(scene, 'v', SIDE)!
      const at = `${grammar}/${branch}`
      const { destination, source } = slot.photo
      expect(slot.frame, at).toEqual({ x: destination.x * 3, y: destination.y * 3, width: destination.width * 3, height: destination.height * 3 })
      expect(slot.bounds.x, at).toBeGreaterThanOrEqual(0)
      expect(slot.bounds.y, at).toBeGreaterThanOrEqual(0)
      expect(slot.bounds.x + slot.bounds.width, at).toBeLessThanOrEqual(1080)
      expect(slot.bounds.y + slot.bounds.height, at).toBeLessThanOrEqual(1920)
      // Never stretched: the visible part of the film has the frame's shape.
      expect(Math.abs(slot.window.width / slot.window.height - destination.width / destination.height), at).toBeLessThan(0.02)
      // The poster's crop, in the pixels of a 480 film.
      const film = filmWindow(slot, 480, 480)
      expect(film.x, at).toBeCloseTo((source.x / SIDE) * 480, 6)
      expect(film.x + film.width, at).toBeLessThanOrEqual(480 + 1e-6)
      expect(film.y + film.height, at).toBeLessThanOrEqual(480 + 1e-6)
      return {
        grammar, branch, shape: slot.photo.shape, rotationDeg: slot.rotationDeg, clip: slot.photo.clip ?? null, side: SIDE,
        destination: box(destination), source: box(source), frame: box(slot.frame), window: box(slot.window), bounds: box(slot.bounds),
      }
    })
    if (process.env.STORY_SLOT === 'write') {
      writeFileSync(FILE, `{\n  "format": "story-slot-v1",\n  "cases": [\n${cases.map((entry) => `    ${JSON.stringify(entry)}`).join(',\n')}\n  ]\n}\n`)
    }
    expect(JSON.parse(readFileSync(FILE, 'utf8')).cases).toEqual(JSON.parse(JSON.stringify(cases)))
  })

  it('leaves only the square’s own frame clear, under everything drawn over it', async () => {
    const images = (scene: Scene) => new Map<string, PaintImage>(scene.photos.map((photo) => [photo.contentId, { source: { id: photo.contentId } as never, width: 4000, height: 4000 }]))
    for (const { grammar, branch, scene } of await videoScenes()) {
      const at = `${grammar}/${branch}`
      const { context, calls } = recordingContext()
      expect(paintScene(context, scene, images(scene), null, 3, null, 'v'), at).toBe(true)
      const holes = calls.filter((call) => call.mode === 'destination-out')
      const { x, y, width, height } = scene.photos.find((photo) => photo.contentId === 'v')!.destination
      expect(holes.map((call) => [call.name, ...call.args]).filter(([name]) => name === 'fillRect'), at).toEqual([['fillRect', x, y, width, height]])
      const drawn = calls.filter((call) => call.name === 'drawImage').map((call) => (call.args[0] as { id: string }).id)
      expect(drawn, at).not.toContain('v')
      expect(drawn.length, at).toBe(scene.photos.length - 1)
      // The clear frame is cut to the photo's shape first, and the words come after it.
      const hole = calls.findIndex((call) => call.mode === 'destination-out')
      expect(calls.slice(0, hole).some((call) => call.name === 'clip'), at).toBe(true)
      expect(calls.slice(hole).some((call) => call.name === 'fillText'), at).toBe(true)
      expect(calls.at(-1)!.mode, at).toBe('source-over')
    }
  })

  it('draws the film in its turned frame, then the card over it', async () => {
    const { scene } = (await videoScenes()).find((entry) => entry.grammar === 'g53')!
    const slot = { ...storySlot(scene, 'v', SIDE)!, rotationDeg: 30 }
    const { context, calls } = recordingContext()
    const [film, front] = [{ id: 'film' }, { id: 'front' }] as never[]
    paintStoryFrame(context, slot, { source: film!, width: 640, height: 480 }, front!)
    const names = calls.map((call) => call.name)
    expect(names.indexOf('rotate')).toBeLessThan(names.indexOf('drawImage'))
    const [under, over] = calls.filter((call) => call.name === 'drawImage')
    const from = filmWindow(slot, 640, 480)
    expect(from.x).toBeGreaterThanOrEqual(80) // the middle square of a wider film
    expect(under!.args).toEqual([film, from.x, from.y, from.width, from.height, slot.frame.x, slot.frame.y, slot.frame.width, slot.frame.height])
    const b = slot.bounds
    expect(over!.args).toEqual([front, b.x, b.y, b.width, b.height, b.x, b.y, b.width, b.height])
    expect(storySlot(scene, 'nobody', SIDE)).toBeNull()
  })
})

describe('what a story is recorded as', () => {
  it('prefers MP4 (Safari), takes WebM where that is all there is (older Chrome), and nothing where nothing works', () => {
    expect(storyType((type) => type.startsWith('video/mp4'))).toBe('video/mp4;codecs=avc1.640028,mp4a.40.2')
    expect(storyType((type) => type === 'video/mp4')).toBe('video/mp4')
    expect(storyType(() => true)).toContain('video/mp4')
    expect(storyType((type) => type.startsWith('video/webm'))).toBe('video/webm;codecs=vp9,opus')
    expect(storyType((type) => type === 'video/webm')).toBe('video/webm')
    expect(storyType(() => false)).toBeNull()
    expect(storyType(() => { throw new Error('odd browser') })).toBeNull()
    expect(storyType(null)).toBeNull()
  })

  it('names the file by what it is and repeats a very short take', () => {
    const mp4 = storyFile(new Blob(['x']), 'video/mp4;codecs=avc1')
    expect([mp4.name, mp4.type]).toEqual(['remanence.mp4', 'video/mp4'])
    expect(storyFile(new Blob(['x']), 'video/webm;codecs=vp9').name).toBe('remanence.webm')
    expect([1000, 2000, 2999, 3000, 30_000].map(storyPasses)).toEqual([6, 3, 3, 1, 1])
  })
})

/** Fakes for one recording; `film` plays `frames` frames and ends. */
function studio(options: { types?: string; sound?: 'none' | 'silent' | 'ok' | 'broken'; recorderFails?: boolean; stalls?: boolean; noFilm?: boolean; empty?: boolean } = {}) {
  const log: string[] = []
  const canvases: Array<{ width: number; height: number }> = []
  const tracks: Array<{ kind: string; stop: () => void }> = []
  const track = (kind: string) => { const made = { kind, stop: vi.fn() }; tracks.push(made); return made as unknown as MediaStreamTrack }
  let hide = () => {}
  let streamed: MediaStreamTrack[] = []
  const video = Object.assign(new EventTarget(), {
    readyState: 0, videoWidth: 480, videoHeight: 480, currentTime: 0, src: '',
    load() { queueMicrotask(() => video.dispatchEvent(new Event(options.noFilm ? 'error' : 'loadeddata'))) },
    pause: vi.fn(), remove: vi.fn(), removeAttribute: vi.fn(),
    plays: 0,
    async play() {
      video.plays += 1
      if (video.plays === 1 || options.stalls) return // the first play only wakes the film up
      setTimeout(() => { video.currentTime = 1; frame?.(); video.dispatchEvent(new Event('ended')) }, 1)
    },
    requestVideoFrameCallback(run: () => void) { frame = run; return 1 },
    cancelVideoFrameCallback: vi.fn(() => { frame = null }),
  })
  let frame: (() => void) | null = null
  const recorder = {
    state: 'inactive', mimeType: '', ondataavailable: null as ((event: { data: Blob }) => void) | null, onstop: null as (() => void) | null, onerror: null as (() => void) | null,
    start() { recorder.state = 'recording'; if (options.recorderFails) queueMicrotask(() => recorder.onerror?.()) },
    stop() { log.push('stop'); recorder.state = 'inactive'; const { ondataavailable, onstop } = recorder; if (!options.empty) ondataavailable?.({ data: new Blob(['film']) }); onstop?.() },
  }
  const sound = {
    track: vi.fn(async () => {
      if (options.sound === 'broken') throw new Error('no sound here')
      return options.sound === 'ok' ? track('audio') : null
    }),
    play: vi.fn(), close: vi.fn(),
  }
  const unhide = vi.fn()
  const ports: StoryPorts = {
    supported: (type) => type.startsWith(options.types ?? 'video/mp4'),
    createCanvas: () => { const made = { width: 0, height: 0, getContext: () => recordingContext().context }; canvases.push(made); return made as unknown as HTMLCanvasElement },
    createVideo: () => video as unknown as HTMLVideoElement,
    capture: (_, fps) => { log.push(`capture ${fps} ${canvases.map((c) => `${c.width}x${c.height}`).join(' ')}`); return { getVideoTracks: () => [track('video')] } as unknown as MediaStream },
    stream: (list) => { streamed = [...list]; return {} as MediaStream },
    recorder: (_, config) => { recorder.mimeType = config.mimeType!; return recorder as unknown as MediaRecorder },
    openSound: () => options.sound === 'none' ? null : sound,
    onHidden: (listener) => { hide = listener; return unhide },
  }
  const clean = () => {
    expect(canvases.every((canvas) => canvas.width === 0 && canvas.height === 0)).toBe(true)
    expect(tracks.every((made) => (made.stop as ReturnType<typeof vi.fn>).mock.calls.length > 0)).toBe(true)
    expect(video.remove).toHaveBeenCalled()
    expect(video.removeAttribute).toHaveBeenCalledWith('src')
    if (options.sound !== 'none') expect(sound.close).toHaveBeenCalledTimes(1)
    expect(recorder.state).toBe('inactive')
    expect(unhide).toHaveBeenCalledTimes(1)
  }
  return { ports, log, sound, video, clean, hide: () => hide(), streamed: () => streamed.map((item) => item.kind), canvases }
}

async function request(signal = new AbortController().signal, durationMs = 5000) {
  const { scene } = (await cached()).find((entry) => entry.grammar === 'g59')!
  const holes: Array<string | null> = []
  const shares: number[] = []
  return { holes, shares, value: { scene, slot: storySlot(scene, 'v', SIDE)!, film: 'blob:film', durationMs, signal, onProgress: (share: number) => { shares.push(share) },
    paint: async (_: CanvasRenderingContext2D, scale: number, hole: string | null) => { expect(scale).toBe(3); holes.push(hole); return true } } }
}
let kept: ReturnType<typeof videoScenes> | null = null
const cached = () => kept ??= videoScenes()

describe('recording a story', () => {
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })

  it('gives an MP4 with the film’s sound and frees everything', async () => {
    const set = studio({ sound: 'ok' })
    const { value, holes, shares } = await request()
    const file = (await recordStory(value, set.ports))!
    expect([file.name, file.type, file.size]).toEqual(['remanence.mp4', 'video/mp4', 4])
    expect(set.log[0]).toBe('capture 30 1080x1920 1080x1920')
    expect(holes).toEqual([null, 'v'])
    expect(set.streamed()).toEqual(['video', 'audio'])
    expect(set.sound.play).toHaveBeenCalledTimes(1)
    expect(shares.at(-1)).toBeCloseTo(0.2)
    set.clean()
  })

  it('goes on without sound when there is none or it cannot be read, and plays a short take again', async () => {
    for (const sound of ['none', 'silent', 'broken'] as const) {
      const set = studio({ sound, types: 'video/webm' })
      const { value } = await request(undefined, 2000)
      expect((await recordStory(value, set.ports))!.type).toBe('video/webm')
      expect(set.streamed()).toEqual(['video'])
      expect(set.video.plays).toBe(4) // one to wake it, three passes
      set.clean()
    }
  })

  it('gives null, for the picture, whatever goes wrong', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    expect(await recordStory((await request()).value, studio({ types: 'nothing' }).ports)).toBeNull()
    for (const options of [{ recorderFails: true, stalls: true }, { noFilm: true }, { empty: true }]) {
      const set = studio(options)
      expect(await recordStory((await request()).value, set.ports), JSON.stringify(options)).toBeNull()
      set.clean()
    }
    const hidden = studio({ stalls: true })
    const running = recordStory((await request()).value, hidden.ports)
    await new Promise((done) => setTimeout(done, 5))
    hidden.hide()
    expect(await running).toBeNull()
    hidden.clean()
  })

  it('does not wait for ever for a film that stands still', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const { value } = await request()
    vi.useFakeTimers()
    const set = studio({ stalls: true })
    const running = recordStory(value, set.ports)
    await vi.advanceTimersByTimeAsync(31_000)
    expect(await running).toBeNull()
    set.clean()
  })

  it('stops at once when the share sheet closes', async () => {
    const stop = new AbortController()
    const set = studio({ stalls: true, sound: 'ok' })
    const running = recordStory((await request(stop.signal)).value, set.ports)
    await new Promise((done) => setTimeout(done, 5))
    stop.abort()
    await expect(running).rejects.toMatchObject({ name: 'AbortError' })
    set.clean()
    await expect(recordStory((await request(stop.signal)).value, set.ports)).rejects.toMatchObject({ name: 'AbortError' })
  })
})

describe('the share sheet’s story', () => {
  const file = new File(['x'], 'remanence.mp4', { type: 'video/mp4' })
  function setup() {
    const states: StoryState[] = []
    return { states, story: new StoryExport((state) => states.push(state)) }
  }

  it('is made once, shows whole per cent, and is kept for the next time', async () => {
    const { story, states } = setup()
    const make = vi.fn(async (_: AbortSignal, onProgress: (share: number) => void) => { for (const share of [0.101, 0.104, 0.2]) onProgress(share); return file })
    await story.start(make)
    expect(states).toEqual([{ kind: 'making', share: 0 }, { kind: 'making', share: 0.101 }, { kind: 'making', share: 0.2 }, { kind: 'ready', file }])
    story.cancel()
    await story.start(make)
    expect(make).toHaveBeenCalledTimes(1)
    expect(story.state.kind).toBe('ready')
    story.reset()
    expect(story.state.kind).toBe('idle')
  })

  it('turns to the picture when no film came out, and may try again', async () => {
    const { story } = setup()
    await story.start(async () => null)
    expect(story.state.kind).toBe('picture')
    await story.start(async () => { throw new Error('odd') })
    expect(story.state.kind).toBe('picture')
    await story.start(async () => file)
    expect(story.state.kind).toBe('ready')
  })

  it('forgets a stopped film: its late result changes nothing', async () => {
    const { story } = setup()
    let finish!: (value: File | null) => void
    let seen!: AbortSignal
    const first = story.start((signal) => { seen = signal; return new Promise((done) => { finish = done }) })
    story.cancel()
    expect(seen.aborted).toBe(true)
    expect(story.state.kind).toBe('idle')
    const second = story.start(async () => null)
    finish(file)
    await Promise.all([first, second])
    expect(story.state.kind).toBe('picture')
  })
})
