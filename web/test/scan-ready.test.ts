import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { browserCamera } from '../src/scan/camera'
import { guideFrame } from '../src/scan/guideFrame'
import { frameBounds } from '../src/scan/s3/frozenMatcher'
import { GuideCorners } from '../src/scan/GuideCorners'
import { warmRecognition } from '../src/scan/warmup'

const load = vi.hoisted(() => ({ opencv: vi.fn(), asset: vi.fn(), localizer: vi.fn() }))
vi.mock('../src/scan/opencvRuntime', async (original) => ({ ...await original<object>(), loadOpenCvModule: load.opencv }))
vi.mock('../src/auth/reach', async (original) => ({ ...await original<object>(), fetchAsset: load.asset }))
vi.mock('../src/scan/s3/frozenMatcher', async (original) => ({ ...await original<object>(), createVocabulary: () => ({}), createLocalizer: load.localizer }))

afterEach(() => vi.unstubAllGlobals())

describe('the camera request', () => {
  it('asks for a sharp rear frame and only as a wish', async () => {
    const stop = vi.fn()
    const getUserMedia = vi.fn(async (_wanted: MediaStreamConstraints) => ({ getTracks: () => [{ stop }] }))
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } })
    const doc = { createElement: () => ({ play: async () => undefined }) } as unknown as Document
    const session = await browserCamera(doc).open()
    const video = getUserMedia.mock.calls[0]![0].video as MediaTrackConstraints
    expect(video).toEqual({ facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } })
    expect(JSON.stringify(video)).not.toMatch(/exact|min|max/)
    session.stop()
    expect(stop).toHaveBeenCalledOnce()
  })
})

describe('the brackets in the viewfinder', () => {
  it.each([[1440, 1920], [1080, 1920], [480, 640], [1920, 1440], [1280, 720]])('outline what the matcher reads in a %i×%i frame', (width, height) => {
    const guide = guideFrame(width, height)!
    const [x0, y0, x1, y1] = frameBounds(width, height)
    expect(Math.abs(guide.left / 100 * width - x0)).toBeLessThanOrEqual(1)
    expect(Math.abs(guide.top / 100 * height - y0)).toBeLessThanOrEqual(1)
    expect(Math.abs((guide.left + guide.width) / 100 * width - x1)).toBeLessThanOrEqual(1.5)
    expect(Math.abs((guide.top + guide.height) / 100 * height - y1)).toBeLessThanOrEqual(1.5)
  })

  it('are four silent corners, and nothing before the frame size is known', () => {
    const html = renderToStaticMarkup(createElement(GuideCorners, { width: 1440, height: 1920 }))
    expect(html).toContain('aria-hidden="true"')
    expect(html.match(/<i>/g)).toHaveLength(4)
    expect(renderToStaticMarkup(createElement(GuideCorners, { width: 0, height: 0 }))).toBe('')
  })
})

describe('recognition fetched on entering the scan page', () => {
  beforeEach(() => { vi.resetModules(); vi.clearAllMocks()
    load.opencv.mockResolvedValue({}); load.asset.mockResolvedValue(new Uint8Array(8)); load.localizer.mockReturnValue({}) })
  const ports = async () => {
    const assets = await import('../src/scan/s3/s3Assets')
    return { assets, ports: { code: async () => undefined, matcher: () => assets.loadFrozenMatcher() } }
  }
  const files = () => load.asset.mock.calls.map(([url]) => String(url).split('/').at(-1))

  it('downloads each file once for repeated visits and the scan itself', async () => {
    const { assets, ports: real } = await ports()
    const signal = new AbortController().signal
    await Promise.all([warmRecognition(signal, real), warmRecognition(signal, real)])
    await warmRecognition(signal, real)
    await (await assets.loadFrozenMatcher()).localizer()
    expect(load.opencv).toHaveBeenCalledOnce()
    expect(files()).toEqual(['s3_vocabulary.bin', 'model_fold0_seed0.onnx'])
    expect(load.localizer).toHaveBeenCalledOnce()
  })

  it('leaving stops before the next file without breaking the one under way', async () => {
    const { assets, ports: real } = await ports()
    let arrive!: (cv: object) => void
    load.opencv.mockReturnValue(new Promise((resolve) => { arrive = resolve }))
    const leaving = new AbortController()
    const warm = warmRecognition(leaving.signal, real)
    await vi.waitFor(() => expect(load.opencv).toHaveBeenCalledOnce())
    const scan = assets.loadFrozenMatcher()
    leaving.abort(); arrive({})
    await warm
    await expect(scan).resolves.toBeDefined()
    expect(files()).toEqual(['s3_vocabulary.bin'])
  })

  it('does nothing when already left, and a failure stays silent and can be tried again', async () => {
    const { ports: real } = await ports()
    await warmRecognition(AbortSignal.abort(), real)
    expect(load.opencv).not.toHaveBeenCalled()
    load.opencv.mockRejectedValueOnce(new Error('offline'))
    const signal = new AbortController().signal
    await expect(warmRecognition(signal, real)).resolves.toBeUndefined()
    await warmRecognition(signal, real)
    expect(files()).toEqual(['s3_vocabulary.bin', 'model_fold0_seed0.onnx'])
  })
})
