// The live detector, the scan and the sender all run one network. Its fast
// runtime (onnxruntime-web, in a worker on the site) must give the masks the
// frozen matcher was measured with (OpenCV's dnn). Runs the shipped model.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import * as ort from 'onnxruntime-web/wasm'
import { beforeAll, describe, expect, it } from 'vitest'
import * as S3 from '../src/scan/s3/frozenMatcher'
import { quadOf, trueAspect } from '../src/scan/live/quad'

const W = 720, H = 960
const at = (path: string) => fileURLToPath(new URL(`../public/${path}`, import.meta.url))
let cv: S3.Cv
let fast: S3.Localizer
let slow: S3.Localizer

beforeAll(async () => {
  const module = { exports: {} as S3.Cv }
  const host = globalThis as { Module?: unknown }
  host.Module = { wasmBinary: readFileSync(at('opencv/opencv_js.wasm')) }
  try {
    new Function('module', 'exports', 'require', '__dirname', '__filename', readFileSync(at('opencv/opencv.js'), 'utf8'))(
      module, module.exports, createRequire(import.meta.url), '.', at('opencv/opencv.js'))
    cv = module.exports
    if (typeof cv.then === 'function') cv = await cv
    if (typeof cv.Mat !== 'function') await new Promise<void>((resolve) => { cv.onRuntimeInitialized = resolve })
  } finally { delete host.Module }
  const model = new Uint8Array(readFileSync(at('frozen-matcher/v1/model_fold0_seed0.onnx')))
  slow = S3.createLocalizer(cv, model)
  ort.env.wasm.numThreads = 1
  const session = await ort.InferenceSession.create(model)
  fast = S3.networkLocalizer(cv, async (input) => {
    const out = await session.run({ [session.inputNames[0]!]: new ort.Tensor('float32', input, [1, 3, 320, 320]) })
    return out[session.outputNames[0]!]!.data as Float32Array
  })
}, 60_000)

/** A printed card (sky, hills, sun, white border) on a table, `corners` TL, TR, BR, BL. */
function scene(corners: number[][], table: number): S3.Cv {
  const out = new cv.Mat(H, W, cv.CV_8UC3, new cv.Scalar(table, table, table, 255))
  const card = new cv.Mat(600, 420, cv.CV_8UC3, new cv.Scalar(245, 245, 245, 255))
  cv.rectangle(card, new cv.Point(18, 18), new cv.Point(402, 330), new cv.Scalar(210, 150, 60, 255), -1)
  cv.rectangle(card, new cv.Point(18, 330), new cv.Point(402, 582), new cv.Scalar(60, 120, 40, 255), -1)
  cv.circle(card, new cv.Point(300, 120), 45, new cv.Scalar(60, 200, 250, 255), -1)
  cv.circle(card, new cv.Point(140, 380), 110, new cv.Scalar(40, 90, 90, 255), -1)
  const src = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, 420, 0, 420, 600, 0, 600])
  const dst = cv.matFromArray(4, 1, cv.CV_32FC2, corners.flat())
  const turn = cv.getPerspectiveTransform(src, dst)
  cv.warpPerspective(card, out, turn, new cv.Size(W, H), cv.INTER_LINEAR, cv.BORDER_TRANSPARENT, new cv.Scalar())
  card.delete(); src.delete(); dst.delete(); turn.delete()
  return out
}

describe('the localizer in onnxruntime', () => {
  it.each([
    ['upright on a dark table', [[180, 210], [540, 210], [540, 730], [180, 730]], 70],
    ['tilted away on a pale table', [[215, 260], [505, 260], [560, 720], [160, 720]], 205],
  ])('finds the same card as OpenCV: %s', async (_, corners, table) => {
    const image = scene(corners, table)
    try {
      const a = (await fast.mask(image))!, b = (await slow.mask(image))!
      expect(a).not.toBeNull()
      let same = 0
      for (let i = 0; i < a.length; i++) if (a[i] === b[i]) same++
      expect(same / a.length).toBeGreaterThan(0.999)
      const quad = quadOf(S3.cardQuad(cv, a, W, H)!)!
      quad.forEach((p, i) => expect(Math.hypot(p.x - corners[i]![0]!, p.y - corners[i]![1]!)).toBeLessThan(20))
      expect(trueAspect(quad, W, H)).toBeGreaterThan(0)
    } finally { image.delete() }
  }, 30_000)

  it('the live path (small RGBA frame) sees the card where the still path does', async () => {
    const image = scene([[180, 210], [540, 210], [540, 730], [180, 730]], 90)
    const box = S3.letterbox(W, H)
    const small = new cv.Mat(), rgba = new cv.Mat()
    try {
      cv.resize(image, small, new cv.Size(box.newW, box.newH), 0, 0, cv.INTER_AREA)
      cv.cvtColor(small, rgba, cv.COLOR_BGR2RGBA)
      const logits = await fast.logits!(S3.localizerInput(rgba.data as Uint8Array, 'rgba', box))
      const mask = S3.maskFromLogits(cv, logits, box, box.newW, box.newH)
      const live = S3.cardQuad(cv, mask, box.newW, box.newH)!.map((p) => ({ x: p.x * W / box.newW, y: p.y * H / box.newH }))
      const still = S3.cardQuad(cv, await fast.mask(image), W, H)!
      live.forEach((p, i) => expect(Math.hypot(p.x - still[i]!.x, p.y - still[i]!.y)).toBeLessThan(10))
    } finally { image.delete(); small.delete(); rgba.delete() }
  }, 30_000)

  it('is much faster than OpenCV', async () => {
    const image = scene([[180, 210], [540, 210], [540, 730], [180, 730]], 90)
    try {
      const time = async (localizer: S3.Localizer) => {
        await localizer.mask(image)
        const from = performance.now()
        for (let i = 0; i < 3; i++) await localizer.mask(image)
        return (performance.now() - from) / 3
      }
      const [onnx, dnn] = [await time(fast), await time(slow)]
      process.stdout.write(`localizer: onnxruntime ${onnx.toFixed(0)} ms, opencv ${dnn.toFixed(0)} ms\n`)
      expect(onnx).toBeLessThan(dnn)
    } finally { image.delete() }
  }, 30_000)
})
