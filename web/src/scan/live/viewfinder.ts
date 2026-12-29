import { loadFrozenMatcher } from '../s3/s3Assets'
import { cardQuad, letterbox, localizerInput, maskFromLogits, type Cv, type Localizer } from '../s3/frozenMatcher'
import { homography, isPostcardAspect, mapQuad, quadOf, trueAspect, uprightQuad, type Quad } from './quad'
import type { LiveFrame } from './liveScan'
import type { StillCapture } from '../camera'

type Source = CanvasImageSource

/** The card in any picture, as corners in its own pixels. Only a 320 px copy is read, and it is wiped. */
async function findCard(cv: Cv, localizer: Localizer, source: Source, width: number, height: number, canvas: HTMLCanvasElement): Promise<Quad | null> {
  if (!localizer.logits) return null
  const box = letterbox(width, height)
  canvas.width = box.newW
  canvas.height = box.newH
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  context.imageSmoothingQuality = 'medium'
  context.drawImage(source, 0, 0, box.newW, box.newH)
  const pixels = context.getImageData(0, 0, box.newW, box.newH)
  const input = localizerInput(pixels.data, 'rgba', box)
  pixels.data.fill(0)
  const mask = maskFromLogits(cv, await localizer.logits(input), box, box.newW, box.newH)
  const found = quadOf(cardQuad(cv, mask, box.newW, box.newH) ?? [])
  return found && mapQuad(found, (p) => ({ x: p.x * width / box.newW, y: p.y * height / box.newH }))
}

/** Reads the live camera picture with the same network the scan itself uses. */
export function videoDetector(video: HTMLVideoElement): () => Promise<LiveFrame | null> {
  const canvas = document.createElement('canvas')
  return async () => {
    const matcher = await loadFrozenMatcher()
    const localizer = await matcher.localizer()
    const width = video.videoWidth, height = video.videoHeight
    if (!localizer.background || width < 1 || height < 1 || video.readyState < 2) return null
    return { quad: await findCard(matcher.cv, localizer, video, width, height, canvas), width, height }
  }
}

/** The person's own card, cut out of their photo and stood upright. */
export interface CardFace {
  /** Object URL of the straightened card; whoever holds the face revokes it. */
  readonly url: string
  readonly width: number
  readonly height: number
  /** Where it lay: corners matching the face's own TL, TR, BR, BL, as shares of the photo. */
  readonly quad: Quad
}

const FACE_LONG_SIDE = 1280

/** Finds the card in a taken picture and straightens it; null when there is no clear card, and the photo is shown as it is. */
export async function photographedCard(picture: StillCapture): Promise<CardFace | null> {
  const matcher = await loadFrozenMatcher()
  const localizer = await matcher.localizer()
  const bitmap = await createImageBitmap(new Blob([picture.bytes.slice()], { type: 'image/jpeg' }))
  const work = document.createElement('canvas')
  try {
    const { width, height } = bitmap
    const lying = await findCard(matcher.cv, localizer, bitmap, width, height, work)
    if (lying === null) return null
    const aspect = trueAspect(lying, width, height)
    if (!isPostcardAspect(aspect)) return null
    const quad = uprightQuad(lying, aspect)
    const ratio = aspect > 1 ? 1 / aspect : aspect
    const faceHeight = FACE_LONG_SIDE
    const faceWidth = Math.round(faceHeight * ratio)
    const scale = Math.min(1, 1600 / Math.max(width, height))
    work.width = Math.round(width * scale)
    work.height = Math.round(height * scale)
    const context = work.getContext('2d', { willReadFrequently: true })
    if (!context) return null
    context.drawImage(bitmap, 0, 0, work.width, work.height)
    const blob = await straighten(matcher.cv, context.getImageData(0, 0, work.width, work.height), mapQuad(quad, (p) => ({ x: p.x * scale, y: p.y * scale })), faceWidth, faceHeight)
    if (blob === null) return null
    return { url: URL.createObjectURL(blob), width: faceWidth, height: faceHeight, quad: mapQuad(quad, (p) => ({ x: p.x / width, y: p.y / height })) }
  } finally {
    bitmap.close()
    work.width = 0
    work.height = 0
  }
}

async function straighten(cv: Cv, pixels: ImageData, quad: Quad, width: number, height: number): Promise<Blob | null> {
  const map = homography(width, height, quad)
  if (map === null) return null
  const source = new cv.Mat(pixels.height, pixels.width, cv.CV_8UC4)
  const face = new cv.Mat()
  const transform = cv.matFromArray(3, 3, cv.CV_64F, [...map, 1])
  const canvas = document.createElement('canvas')
  try {
    source.data.set(pixels.data)
    cv.warpPerspective(source, face, transform, new cv.Size(width, height), cv.INTER_LINEAR | cv.WARP_INVERSE_MAP, cv.BORDER_REPLICATE, new cv.Scalar())
    canvas.width = width
    canvas.height = height
    canvas.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(face.data as Uint8Array), width, height), 0, 0)
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
  } finally {
    source.data.fill(0)
    pixels.data.fill(0)
    source.delete(); face.delete(); transform.delete()
    canvas.width = 0
    canvas.height = 0
  }
}
