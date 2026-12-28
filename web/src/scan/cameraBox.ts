import { guideFrame } from './guideFrame'

export interface Box { left: number; top: number; width: number; height: number }

/**
 * Where the camera picture lies on a full-screen stage. The brackets sit in the
 * middle of the free area, clear of the notch and the shutter; the picture fills
 * the screen around them and only shrinks when the brackets would not fit.
 * `guide` is the part the matcher reads, so what is inside it is what is matched.
 */
export function cameraBox(stage: { width: number; height: number }, free: Box, frame: { width: number; height: number }): { picture: Box; guide: Box } | null {
  const part = guideFrame(frame.width, frame.height)
  if (part === null || !(stage.width > 0) || !(stage.height > 0) || !(free.width > 0) || !(free.height > 0)) return null
  const x = free.left + free.width / 2
  const y = free.top + free.height / 2
  const cover = Math.max(2 * Math.max(x, stage.width - x) / frame.width, 2 * Math.max(y, stage.height - y) / frame.height)
  const fit = Math.min(free.width / (frame.width * part.width / 100), free.height / (frame.height * part.height / 100))
  const scale = Math.min(cover, fit)
  const centred = (width: number, height: number): Box => ({ left: x - width / 2, top: y - height / 2, width, height })
  return {
    picture: centred(frame.width * scale, frame.height * scale),
    guide: centred(frame.width * scale * part.width / 100, frame.height * scale * part.height / 100),
  }
}
