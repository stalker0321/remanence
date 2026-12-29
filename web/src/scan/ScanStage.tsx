import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type Ref } from 'react'
import type { MessageKey } from '../i18n/catalog'
import { href } from '../router/route'
import { Icon } from '../ui/Primitives'
import { cameraBox, type Box } from './cameraBox'
import { GuideCorners } from './GuideCorners'
import { LiveBrackets, type CardTrack } from './live/LiveBrackets'
import { LiftedCard } from './live/LiftedCard'
import type { CardFace } from './live/viewfinder'
import './scan.css'

type T = (key: MessageKey) => string

export interface FrozenShot { url: string; width: number; height: number }

const px = (box: Box): CSSProperties => ({ left: box.left, top: box.top, width: box.width, height: box.height })

/** The picture's own light behind it, so the canvas reaches every edge whatever the camera's proportions are. */
function Ambient({ source }: { source: HTMLVideoElement | null }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const context = canvas.current?.getContext('2d')
    if (!source || !context) return
    const draw = () => { if (source.videoWidth > 0) context.drawImage(source, 0, 0, 24, 32) }
    draw()
    const timer = setInterval(draw, 200)
    return () => clearInterval(timer)
  }, [source])
  return <canvas ref={canvas} className="scan-ambient" width={24} height={32} aria-hidden="true" />
}

/**
 * The scanner: one dark canvas from edge to edge, the way back at its top left,
 * the brackets in the middle of what the notch and the shutter leave, the
 * shutter under the thumb. A taken picture stays exactly where the live one was,
 * and the card found in it lifts off it while it is recognised. `sheet` is the one thing that needs an answer; it
 * takes the shutter's place.
 */
export function ScanStage({ t, host, video, track, frozen, face, card, working, status, canShoot, onShoot, onLeave, gift, sheet, chooser }: {
  t: T
  host: Ref<HTMLDivElement>
  video: HTMLVideoElement | null
  /** The card the live picture is following; without it the brackets only show the guide. */
  track?: CardTrack
  frozen: FrozenShot | null
  /** The card found in the taken picture; undefined while it is being looked for, null when there is no clear one. */
  face?: CardFace | null
  /** The lifted card's element, for the opening to take over from. */
  card?: Ref<HTMLDivElement>
  working: boolean
  /** What is happening now, under the picture. */
  status: string | null
  canShoot: boolean
  onShoot: () => void
  onLeave: () => void
  gift?: ReactNode
  sheet?: ReactNode
  /** Several postcards fit: the choice takes the whole screen. */
  chooser?: ReactNode
}) {
  const stage = useRef<HTMLElement>(null)
  const free = useRef<HTMLDivElement>(null)
  const [frame, setFrame] = useState<{ width: number; height: number } | null>(null)
  const [room, setRoom] = useState<{ stage: { width: number; height: number }; free: Box } | null>(null)

  useLayoutEffect(() => {
    if (video === null) { setFrame(null); return }
    const read = () => setFrame(video.videoWidth > 0 && video.videoHeight > 0 ? { width: video.videoWidth, height: video.videoHeight } : null)
    read()
    // Turning the phone swaps the sides of the frame.
    video.addEventListener('resize', read)
    video.addEventListener('loadedmetadata', read)
    return () => { video.removeEventListener('resize', read); video.removeEventListener('loadedmetadata', read) }
  }, [video])

  useLayoutEffect(() => {
    const whole = stage.current
    const area = free.current
    if (!whole || !area) return
    const measure = () => setRoom({
      stage: { width: whole.clientWidth, height: whole.clientHeight },
      free: { left: area.offsetLeft, top: area.offsetTop, width: area.offsetWidth, height: area.offsetHeight },
    })
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(whole)
    watch.observe(area)
    return () => watch.disconnect()
  }, [])

  const shown = frozen ?? frame
  const box = room !== null && shown !== null ? cameraBox(room.stage, room.free, shown) : null
  return <section ref={stage} className="scan-stage" data-live={video !== null || undefined} data-held={frozen !== null || undefined} aria-label={t('scanTitle')}>
    <Ambient source={video} />
    <div className="scan-view" style={box ? px(box.picture) : undefined} data-framed={box !== null || undefined}>
      <div ref={host} />
      {frame !== null && frozen === null && box !== null ? track ? <LiveBrackets {...frame} track={track} /> : <GuideCorners {...frame} /> : null}
    </div>
    {/* The taken picture takes the live one's place, pixel for pixel: nothing goes grey in between. */}
    {frozen !== null && box !== null ? <img className="scan-still" src={frozen.url} alt="" style={px(box.picture)} data-dim={face !== undefined || undefined} /> : null}
    {frozen !== null && box !== null && face ? <LiftedCard face={face} picture={box.picture} guide={box.guide} working={working} element={card} /> : null}
    {frozen !== null && box !== null && face === null ? <div className="scan-card" data-working={working || undefined} style={px(box.guide)}>
      <img src={frozen.url} alt="" style={{
        left: `${(box.picture.left - box.guide.left) / box.guide.width * 100}%`, top: `${(box.picture.top - box.guide.top) / box.guide.height * 100}%`,
        width: `${box.picture.width / box.guide.width * 100}%`, height: `${box.picture.height / box.guide.height * 100}%`,
      }} />
      {working ? <i className="scan-shimmer" aria-hidden="true" /> : null}
    </div> : null}
    <header className="scan-top" inert={chooser !== undefined && chooser !== null}>
      <a className="scan-back" data-testid="scan-back" href={href('home')} aria-label={t('back')} title={t('back')} onClick={onLeave}><Icon name="back" /></a>
      <h1 className="visually-hidden" tabIndex={-1}>{t('scanTitle')}</h1>
      {gift}
    </header>
    <div ref={free} className="scan-free" />
    <div className="scan-bottom" inert={chooser !== undefined && chooser !== null}>
      {sheet ? <div className="scan-sheet" data-testid="scan-sheet">{sheet}</div> : <>
        <p className="scan-status" role="status">{status}</p>
        <button type="button" className="scan-shutter" data-testid="scan-shutter" aria-label={t('takePicture')} title={t('takePicture')}
          disabled={!canShoot} data-away={frozen !== null || undefined} onClick={onShoot}><span aria-hidden="true" /></button>
      </>}
    </div>
    {chooser ? <div className="scan-chooser" data-testid="scan-chooser">{chooser}</div> : null}
  </section>
}
