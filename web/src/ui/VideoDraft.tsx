import { useEffect, useRef, useState } from 'react'
import type { MessageKey } from '../i18n/catalog'
import { voiceLength } from '../collage/songBand'
import { VIDEO_MAX_MS } from '../collage/wire'
import { measureVideo, VideoError, VideoRecorder, videoRecordingSupported, type CameraFacing, type VideoFailure, type VideoRecording } from '../create/videoSquare'
import { haptics } from './haptics'

const FAILURE: Record<VideoFailure, MessageKey> = {
  unsupported: 'videoUnsupported',
  denied: 'videoDenied',
  failed: 'videoFailed',
  'too-large': 'videoTooLarge',
  'too-short': 'videoTooShort',
}

/**
 * The video square in the photo step (ADR-021, the owner's look of 23
 * November): it takes one photo's place. "Record a video" opens the front
 * camera in a square viewfinder; tap to start, tap to stop, at most 30 s.
 * Then it loops silently like on the card, with record again and delete.
 */
export function VideoDraft(props: {
  video: VideoRecording | null
  onVideo: (video: VideoRecording | null) => void
  photosFull: boolean
  disabled: boolean
  /** True while the camera is open or a take is going (permission prompt included). */
  onActive?: (active: boolean) => void
  /** Opened in its own sheet with no take yet: the camera starts at once (Android Build 63). */
  autoStart?: boolean
  t: (key: MessageKey) => string
}) {
  const { video, onVideo, t } = props
  const [phase, setPhase] = useState<'idle' | 'camera' | 'recording' | 'measuring'>('idle')
  const [ready, setReady] = useState(false)
  const [canFlip, setCanFlip] = useState(false)
  const [facing, setFacing] = useState<CameraFacing>('user')
  const [switching, setSwitching] = useState(false)
  const [failure, setFailure] = useState<VideoFailure | null>(null)
  const [elapsed, setElapsed] = useState(0)
  const [url, setUrl] = useState<string | null>(null)
  const recorder = useRef<VideoRecorder | null>(null)
  const viewfinder = useRef<HTMLVideoElement | null>(null)
  const supported = videoRecordingSupported()

  useEffect(() => {
    if (video === null) {
      setUrl(null)
      return
    }
    const next = URL.createObjectURL(new Blob([video.bytes as unknown as BlobPart], { type: 'video/mp4' }))
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [video])

  useEffect(() => {
    if (phase !== 'recording') return
    const started = Date.now()
    const tick = setInterval(() => setElapsed(Math.min(VIDEO_MAX_MS, Date.now() - started)), 250)
    return () => clearInterval(tick)
  }, [phase])

  // Leaving the page drops a take in progress and frees the camera.
  useEffect(() => () => {
    recorder.current?.close()
    recorder.current = null
  }, [])

  const { onActive } = props
  useEffect(() => {
    onActive?.(phase !== 'idle')
    return () => onActive?.(false)
  }, [phase, onActive])

  useEffect(() => {
    if (phase !== 'camera' || recorder.current !== null) return
    const element = viewfinder.current
    if (element === null) return
    const next = new VideoRecorder()
    recorder.current = next
    setReady(false)
    setCanFlip(false)
    setFacing('user')
    next.start(element).then(async () => {
      if (recorder.current !== next) return
      setReady(true)
      const several = await next.canFlip()
      if (recorder.current === next) setCanFlip(several)
    }, (error: unknown) => {
      if (recorder.current !== next) return
      recorder.current = null
      next.close()
      setFailure(error instanceof VideoError ? error.code : 'failed')
      setPhase('idle')
    })
  }, [phase])

  // The sheet was opened to shoot: go straight to the viewfinder, once.
  const autoStarted = useRef(false)
  useEffect(() => {
    if (autoStarted.current || !props.autoStart || !supported || props.disabled || props.photosFull || video !== null) return
    autoStarted.current = true
    open()
  }, [props.autoStart, props.disabled, props.photosFull, supported, video])

  function open(): void {
    setFailure(null)
    setElapsed(0)
    setPhase('camera')
  }

  function close(): void {
    recorder.current?.close()
    recorder.current = null
    setPhase('idle')
  }

  function flip(): void {
    const current = recorder.current
    if (current === null || switching) return
    const before = current.facingMode
    setSwitching(true)
    current.flip().then((after) => {
      if (recorder.current !== current) return
      setFacing(after)
      if (after !== before) haptics.tick()
      if (after === before) setCanFlip(false)
    }, (error: unknown) => {
      if (recorder.current !== current) return
      recorder.current = null
      current.close()
      setFailure(error instanceof VideoError ? error.code : 'failed')
      setPhase('idle')
    }).finally(() => setSwitching(false))
  }

  function record(): void {
    const current = recorder.current
    if (current === null) return
    // Before the take starts, so the click is not on its sound.
    haptics.shutter()
    try {
      current.record(() => { void stop() })
      setPhase('recording')
    } catch (error) {
      close()
      setFailure(error instanceof VideoError ? error.code : 'failed')
    }
  }

  async function stop(): Promise<void> {
    const current = recorder.current
    if (current === null) return
    recorder.current = null
    setPhase('measuring')
    haptics.shutter()
    try {
      const take = await current.stop()
      onVideo(await measureVideo(take.bytes, take.durationMs, take.poster))
    } catch (error) {
      setFailure(error instanceof VideoError ? error.code : 'failed')
    } finally {
      current.close()
      setPhase('idle')
    }
  }

  if (!supported) return <p className="field-hint">{t('videoUnsupported')}</p>

  const shooting = phase === 'camera' || phase === 'recording' || phase === 'measuring'
  return (
    <div className="video-draft">
      {shooting ? (
        <div className="video-shoot">
          <div className="video-viewfinder">
            <video ref={viewfinder} muted playsInline aria-hidden="true" />
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M7 19V7H19M81 7H93V19M93 81V93H81M19 93H7V81" /></svg>
            {phase === 'camera' && ready && canFlip ? (
              <button type="button" className="video-flip" disabled={switching} onClick={flip}
                aria-label={t(facing === 'user' ? 'videoFlipToBack' : 'videoFlipToFront')}
                title={t(facing === 'user' ? 'videoFlipToBack' : 'videoFlipToFront')}>⇄</button>
            ) : null}
          </div>
          <div className="voice-row">
            {phase === 'recording' ? (
              <button type="button" className="primary voice-record is-recording" onClick={() => { void stop() }}>
                <span className="voice-dot" aria-hidden="true" />{t('videoStop')}
              </button>
            ) : (
              <button type="button" className="primary voice-record" disabled={phase !== 'camera' || !ready || switching} onClick={record}>
                <span className="voice-dot" aria-hidden="true" />{t('videoStart')}
              </button>
            )}
            <span className="voice-time" role="timer">{voiceLength(Math.max(0, elapsed))} / {voiceLength(VIDEO_MAX_MS)}</span>
            {phase !== 'measuring' ? <button type="button" className="quiet" onClick={close}>{t('videoCancel')}</button> : null}
          </div>
        </div>
      ) : video !== null ? (
        <div className="voice-row">
          <div className="video-viewfinder is-small">
            {url !== null ? <video src={url} muted loop autoPlay playsInline aria-hidden="true" /> : null}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M7 19V7H19M81 7H93V19M93 81V93H81M19 93H7V81" /></svg>
          </div>
          <span className="voice-time">{voiceLength(video.durationMs)}</span>
          <button type="button" disabled={props.disabled} onClick={open}>{t('videoRerecord')}</button>
          <button type="button" className="quiet" disabled={props.disabled} onClick={() => onVideo(null)}>{t('videoDelete')}</button>
        </div>
      ) : (
        <div className="voice-row">
          <button type="button" disabled={props.disabled || props.photosFull} onClick={open}>
            <span className="voice-dot" aria-hidden="true" />{t('videoRecord')}
          </button>
        </div>
      )}
      {failure !== null
        ? <p role="alert">{t(FAILURE[failure])}</p>
        : <p className="field-hint">{t(props.photosFull && video === null ? 'videoPhotosFull' : 'videoHint')}</p>}
    </div>
  )
}
