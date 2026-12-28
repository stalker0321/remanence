import type { StillCapture } from './camera'
import { ScanError } from './errors'

const LONG_SIDE = 1920

/** A photo from the library as the camera would have given it: an upright JPEG, no larger than a camera frame. */
export async function pickedStill(doc: Document, file: Blob): Promise<StillCapture> {
  const image = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    const scale = Math.min(1, LONG_SIDE / Math.max(image.width, image.height))
    const canvas = doc.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new ScanError('CAMERA_UNAVAILABLE')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
    if (!blob) throw new ScanError('CAMERA_UNAVAILABLE')
    return { bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height }
  } finally {
    image.close()
  }
}
