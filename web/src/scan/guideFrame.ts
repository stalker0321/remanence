export interface GuideFrame { left: number; top: number; width: number; height: number }

/**
 * The centred upright 2:3 part of the camera frame the matcher reads, in
 * percent of the frame. Same numbers as `frameBounds` in s3/frozenMatcher.ts,
 * kept apart so the scan page does not pull in the matcher.
 */
export function guideFrame(frameWidth: number, frameHeight: number): GuideFrame | null {
  if (!(frameWidth > 0) || !(frameHeight > 0)) return null
  const guideWidth = Math.min(frameWidth * 0.6934, frameHeight * 0.78 * 2 / 3)
  const width = (guideWidth / frameWidth) * 100
  const height = (guideWidth * 1.5 / frameHeight) * 100
  return { left: (100 - width) / 2, top: (100 - height) / 2, width, height }
}
