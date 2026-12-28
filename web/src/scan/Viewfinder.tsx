import { useLayoutEffect, useState, type CSSProperties, type Ref } from 'react'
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

/** The live picture (put into `host` by the scan page) in a box of its exact shape, so the brackets sit true. */
export function Viewfinder({ host, video, hidden }: { host: Ref<HTMLDivElement>; video: HTMLVideoElement | null; hidden: boolean }) {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  useLayoutEffect(() => {
    if (video === null) { setSize(null); return }
    const read = () => setSize(video.videoWidth > 0 && video.videoHeight > 0 ? { width: video.videoWidth, height: video.videoHeight } : null)
    read()
    // Turning the phone swaps the sides of the frame.
    video.addEventListener('resize', read)
    return () => video.removeEventListener('resize', read)
  }, [video])
  const shape = size === null ? undefined : { '--frame-aspect': size.width / size.height } as CSSProperties
  return <div className={size === null ? undefined : 'scan-view'} style={shape} hidden={hidden}>
    <div ref={host} />
    {size === null ? null : <GuideCorners {...size} />}
  </div>
}
