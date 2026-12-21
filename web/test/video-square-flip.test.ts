import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { catalog } from '../src/i18n/catalog'
import { isMirrored, VideoError, VideoRecorder } from '../src/create/videoSquare'

class FakeTrack { stopped = false; stop() { this.stopped = true } }
class FakeStream {
  readonly tracks = [new FakeTrack(), new FakeTrack()]
  getTracks() { return this.tracks }
  getAudioTracks() { return [this.tracks[1]] }
}

interface Setup { streams: FakeStream[]; requests: string[]; getUserMedia: ReturnType<typeof vi.fn>; drawn: { scale: number[][] } }

function setup(options: { cameras?: number; failFacing?: string; gate?: () => Promise<void> } = {}): Setup {
  const streams: FakeStream[] = []
  const requests: string[] = []
  const drawn = { scale: [] as number[][] }
  const getUserMedia = vi.fn(async (constraints: { video: { facingMode: string } }) => {
    const facing = constraints.video.facingMode
    requests.push(facing)
    if (options.gate && streams.length > 0) await options.gate()
    if (facing === options.failFacing) throw new DOMException('no', 'OverconstrainedError')
    const stream = new FakeStream()
    streams.push(stream)
    return stream
  })
  const context = {
    save() {}, restore() {}, translate() {}, drawImage() {},
    scale(x: number, y: number) { drawn.scale.push([x, y]) },
  }
  vi.stubGlobal('navigator', {
    mediaDevices: {
      getUserMedia,
      enumerateDevices: async () => Array.from({ length: options.cameras ?? 2 }, () => ({ kind: 'videoinput' })).concat([{ kind: 'audioinput' }]),
    },
  })
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context, captureStream: () => ({}) }) })
  vi.stubGlobal('HTMLCanvasElement', function HTMLCanvasElement() {} as unknown as object)
  ;(globalThis.HTMLCanvasElement as unknown as { prototype: object }).prototype = { captureStream() {} }
  vi.stubGlobal('MediaRecorder', class { static isTypeSupported() { return true } })
  vi.stubGlobal('requestAnimationFrame', () => 1)
  vi.stubGlobal('cancelAnimationFrame', () => undefined)
  return { streams, requests, getUserMedia, drawn }
}

function preview() {
  return { srcObject: null, muted: false, playsInline: false, style: { transform: '' }, videoWidth: 640, videoHeight: 480, play: async () => undefined } as unknown as HTMLVideoElement
}

describe('video square camera flip', () => {
  beforeEach(() => { vi.useRealTimers() })
  afterEach(() => { vi.unstubAllGlobals() })

  it('opens the front camera first, mirrored', async () => {
    const s = setup()
    const view = preview()
    const recorder = new VideoRecorder()
    await recorder.start(view)
    expect(s.requests).toEqual(['user'])
    expect(recorder.facingMode).toBe('user')
    expect(view.style.transform).toBe('scaleX(-1)')
    expect(s.drawn.scale).toEqual([[-1, 1]])
  })

  it('offers the flip only with two or more cameras', async () => {
    setup({ cameras: 1 })
    const one = new VideoRecorder()
    await one.start(preview())
    expect(await one.canFlip()).toBe(false)
    setup({ cameras: 2 })
    const two = new VideoRecorder()
    await two.start(preview())
    expect(await two.canFlip()).toBe(true)
  })

  it('has no flip when enumerateDevices is missing or throws', async () => {
    const s = setup()
    const recorder = new VideoRecorder()
    await recorder.start(preview())
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: s.getUserMedia } })
    expect(await recorder.canFlip()).toBe(false)
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: s.getUserMedia, enumerateDevices: async () => { throw new Error('x') } } })
    expect(await recorder.canFlip()).toBe(false)
  })

  it('stops the old tracks before opening the other camera, unmirrors the rear one and flips back', async () => {
    const s = setup()
    const view = preview()
    const recorder = new VideoRecorder()
    await recorder.start(view)
    s.getUserMedia.mockImplementationOnce(async (constraints: { video: { facingMode: string } }) => {
      expect(s.streams[0]!.tracks.every((track) => track.stopped)).toBe(true)
      s.requests.push(constraints.video.facingMode)
      const stream = new FakeStream()
      s.streams.push(stream)
      return stream
    })
    expect(await recorder.flip()).toBe('environment')
    expect(s.requests).toEqual(['user', 'environment'])
    expect(view.style.transform).toBe('')
    expect(s.streams[1]!.tracks.some((track) => track.stopped)).toBe(false)
    expect(await recorder.flip()).toBe('user')
    expect(view.style.transform).toBe('scaleX(-1)')
    expect(s.streams[1]!.tracks.every((track) => track.stopped)).toBe(true)
  })

  it('draws the rear camera without the mirror', async () => {
    const s = setup()
    const recorder = new VideoRecorder()
    await recorder.start(preview())
    expect(s.drawn.scale).toHaveLength(1)
    await recorder.flip()
    expect(isMirrored(recorder.facingMode)).toBe(false)
    expect(isMirrored('user')).toBe(true)
  })

  it('falls back to the previous camera when the other cannot open', async () => {
    const s = setup({ failFacing: 'environment' })
    const view = preview()
    const recorder = new VideoRecorder()
    await recorder.start(view)
    expect(await recorder.flip()).toBe('user')
    expect(s.requests).toEqual(['user', 'environment', 'user'])
    expect(view.style.transform).toBe('scaleX(-1)')
    expect(s.streams).toHaveLength(2)
  })

  it('fails cleanly when no camera reopens', async () => {
    const s = setup()
    const recorder = new VideoRecorder()
    await recorder.start(preview())
    s.getUserMedia.mockRejectedValue(new DOMException('gone', 'NotFoundError'))
    await expect(recorder.flip()).rejects.toBeInstanceOf(VideoError)
  })

  it('ignores a second tap while a switch is under way', async () => {
    let release: () => void = () => undefined
    const s = setup({ gate: () => new Promise<void>((resolve) => { release = resolve }) })
    const recorder = new VideoRecorder()
    await recorder.start(preview())
    const first = recorder.flip()
    const second = await recorder.flip()
    expect(second).toBe('user')
    release()
    expect(await first).toBe('environment')
    expect(s.requests).toEqual(['user', 'environment'])
  })

  it('frees the new camera when closed mid-switch', async () => {
    let release: () => void = () => undefined
    const s = setup({ gate: () => new Promise<void>((resolve) => { release = resolve }) })
    const recorder = new VideoRecorder()
    await recorder.start(preview())
    const pending = recorder.flip()
    recorder.close()
    release()
    await expect(pending).rejects.toBeInstanceOf(VideoError)
    expect(s.streams[1]!.tracks.every((track) => track.stopped)).toBe(true)
  })

  it('refuses to flip while a take is going', async () => {
    const s = setup()
    const recorder = new VideoRecorder()
    await recorder.start(preview())
    ;(recorder as unknown as { recorder: object }).recorder = {}
    expect(await recorder.flip()).toBe('user')
    expect(s.requests).toEqual(['user'])
  })

  it('has the localized labels', () => {
    expect(catalog.en.videoFlipToBack).toBe('switch to the back camera')
    expect(catalog.en.videoFlipToFront).toBe('switch to the front camera')
    expect(catalog.ru.videoFlipToBack).toBe('переключить на заднюю камеру')
    expect(catalog.ru.videoFlipToFront).toBe('переключить на фронтальную камеру')
    expect(catalog.uk.videoFlipToBack).toBe('перемкнути на задню камеру')
    expect(catalog.uk.videoFlipToFront).toBe('перемкнути на фронтальну камеру')
  })
})
