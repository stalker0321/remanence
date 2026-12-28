import { guideFrame } from './guideFrame'

/** Four corner brackets around the part of the picture that is read, as on Android. */
export function GuideCorners({ width, height }: { width: number; height: number }) {
  const guide = guideFrame(width, height)
  if (guide === null) return null
  return <div className="scan-guide" aria-hidden="true" data-testid="scan-guide"
    style={{ left: `${guide.left}%`, top: `${guide.top}%`, width: `${guide.width}%`, height: `${guide.height}%` }}>
    <i /><i /><i /><i />
  </div>
}
