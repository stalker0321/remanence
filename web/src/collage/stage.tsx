import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MessageKey } from '../i18n/catalog'
import { exportComposition } from './exportComposition'
import { zipStore, type ZipEntry } from './zipStore'
import { paintScene, type PaintImage } from './paint'
import type { HeldSheet } from './memory'
import type { Scene } from './prepare'
import { PhotoViewer } from './PhotoViewer'
import { CardBack, LetterMark, useSwipeFlip, type BackCopy } from './CardBack'
import type { Lang } from './postcardStamps'
import { VoiceBand } from './VoiceBand'
import { VideoSquare } from './VideoSquare'
import { Icon } from '../ui/Primitives'

export interface StagePorts {
  loadImage(url: string): Promise<PaintImage>
  loadFaces(scene: Scene): Promise<void>
  encode(canvas: HTMLCanvasElement): Promise<Blob | null>
}

type PaintState = 'loading' | 'ready' | 'failed'

/** Shell DOM focus only; independent of sheet admission, data and rendering.
 * The shell can contain a semantic main rather than itself being that main. */
export function stageFocusFallback(root: Document): HTMLElement | null {
  return root.querySelector<HTMLElement>('.shell .card button:not(:disabled), .shell .card a')
    ?? root.querySelector<HTMLElement>('.shell')
}

/**
 * The admitted sheet. The bitmap is the 360×640 composition.
 * Export saves that bitmap, and the photo viewer pages the original frames.
 */
export function CollageStage({
  held,
  t,
  onClose,
  ports,
  navigation,
  lang = 'en',
}: {
  held: HeldSheet
  t: (key: MessageKey) => string
  onClose: () => void
  /** The reader's language, for the city names on the back. */
  lang?: Lang
  ports?: Partial<StagePorts>
  navigation?: {
    index: number | null
    open: (index: number) => void
    select: (index: number) => void
    close: () => void
  }
}) {
  const loadImagePort = ports?.loadImage ?? loadImage
  const loadFacesPort = ports?.loadFaces ?? loadFaces
  const encodePort = ports?.encode ?? encodePng
  const canvas = useRef<HTMLCanvasElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)
  const entryFocus = useRef<HTMLElement | null>(null)
  const returnFrame = useRef<number | null>(null)
  const epoch = useRef(0)
  const exportUrls = useRef(new Set<string>())
  const restoreFocus = useRef<{ trigger: HTMLButtonElement; owner: HeldSheet } | null>(null)
  const [viewer, setViewer] = useState<{ index: number; owner: HeldSheet } | null>(null)
  // The card turned over to its back; tied to the sheet so another sheet opens on its front.
  // Every card has a back, with or without a letter.
  const [turnedOwner, setTurnedOwner] = useState<HeldSheet | null>(null)
  const turned = turnedOwner === held
  const continued = held.letter !== null && !turned
  const swipe = useSwipeFlip(() => setTurnedOwner(turned ? null : held))
  const backCopy: BackCopy = {
    title: t('letterTitle'),
    from: t('backFrom'),
    self: t('backSelf'),
    stamp: (name, index, count) => t('backStamp').replace('{name}', name).replace('{index}', String(index)).replace('{count}', String(count)),
  }
  const [paintState, setPaintState] = useState<PaintState>('loading')
  const [exporting, setExporting] = useState(false)
  const [exportFailed, setExportFailed] = useState(false)
  const viewerIndex = navigation ? navigation.index : viewer?.owner === held ? viewer.index : null
  const viewerOpen = viewerIndex !== null
  const status = paintState === 'loading'
    ? t('sheetPreparing')
    : paintState === 'failed'
      ? t('sheetUnavailable')
      : exportFailed
        ? t('sheetSaveFailed')
        : ''

  useEffect(() => {
    const target = canvas.current
    const context = target?.getContext('2d')
    const token = ++epoch.current
    setPaintState('loading')
    setExportFailed(false)
    setExporting(false)
    if (!target || !context) {
      setPaintState('failed')
      return
    }
    clearCanvas(target, context)
    target.dataset.painted = 'pending'
    void paintHeld(context, held, loadImagePort, loadFacesPort, () => token === epoch.current)
      .then((painted) => {
        if (token !== epoch.current) return
        if (!painted) {
          clearCanvas(target, context)
          target.dataset.painted = 'refused'
          setPaintState('failed')
          return
        }
        target.dataset.painted = 'ready'
        setPaintState('ready')
      })
      .catch(() => {
        if (token !== epoch.current) return
        clearCanvas(target, context)
        target.dataset.painted = 'refused'
        setPaintState('failed')
      })
    return () => {
      epoch.current += 1
      clearCanvas(target, context)
    }
  }, [held, loadImagePort, loadFacesPort])

  useEffect(() => {
    const urls = exportUrls.current
    return () => {
      for (const url of urls) URL.revokeObjectURL(url)
      urls.clear()
    }
  }, [])

  useEffect(() => {
    if (viewer !== null && viewer.owner !== held) setViewer(null)
  }, [held, viewer])

  useEffect(() => {
    if (viewerOpen) {
      // A native Forward can reopen the nested layer without clicking a hit.
      if (restoreFocus.current?.owner !== held && viewerIndex !== null) {
        const trigger = panel.current?.querySelectorAll<HTMLButtonElement>('.hit')[viewerIndex]
        if (trigger) restoreFocus.current = { trigger, owner: held }
      }
      return
    }
    const pending = restoreFocus.current
    restoreFocus.current = null
    if (pending !== null && pending.owner === held && pending.trigger.isConnected) pending.trigger.focus()
  }, [viewerOpen, viewerIndex, held])

  useLayoutEffect(() => {
    if (returnFrame.current !== null) cancelAnimationFrame(returnFrame.current)
    const active = document.activeElement
    if (active instanceof HTMLElement && active !== document.body && active !== document.documentElement && !panel.current?.contains(active)) entryFocus.current = active
    closeButton.current?.focus({ preventScroll: true })
    return () => {
      returnFrame.current = requestAnimationFrame(() => {
        // A replacement sheet owns focus now; do not focus behind its modal.
        if (document.querySelector('.stage') !== null) return
        const trigger = entryFocus.current
        if (trigger?.isConnected && !trigger.closest('[inert]') && !trigger.matches(':disabled') && trigger.getClientRects().length > 0) {
          trigger.focus({ preventScroll: true })
        } else {
          const fallback = stageFocusFallback(document)
          fallback?.focus({ preventScroll: true })
        }
      })
    }
  }, [held])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (viewerOpen || event.defaultPrevented) return
      if (event.key === 'Escape') {
        event.preventDefault()
        // Like Back on Android: the back turns to the front before the card closes.
        if (turned) setTurnedOwner(null)
        else onClose()
        return
      }
      if (event.key !== 'Tab') return
      const nodes = [...(panel.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])') ?? [])]
        .filter((node) => !node.closest('[inert]') && node.getClientRects().length > 0)
      const first = nodes[0]
      const last = nodes.at(-1)
      if (!first || !last) return
      const active = document.activeElement
      if (!nodes.some((node) => node === active) || (event.shiftKey ? active === first : active === last)) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      }
    }
    document.addEventListener('keydown', onKey, true)
    return () => document.removeEventListener('keydown', onKey, true)
  }, [viewerOpen, onClose, turned])

  function openPhoto(index: number, trigger: HTMLButtonElement): void {
    restoreFocus.current = { trigger, owner: held }
    if (navigation) navigation.open(index)
    else setViewer({ index, owner: held })
  }

  async function exportSheet(whole = false) {
    if (paintState !== 'ready' || exporting) return
    const target = canvas.current
    if (!target) return
    const token = epoch.current
    const sheet = held
    setExporting(true)
    setExportFailed(false)
    const outcome = await exportComposition({
      isCurrent: () => token === epoch.current && canvas.current === target,
      encode: () => whole ? encodeWhole(sheet, () => encodePort(target)) : encodePort(target),
      createUrl: (blob) => {
        const url = URL.createObjectURL(blob)
        exportUrls.current.add(url)
        return url
      },
      download: (url) => {
        const link = document.createElement('a')
        link.href = url
        link.download = whole ? 'remanence.zip' : 'remanence.png'
        link.click()
      },
      revokeUrl: (url) => {
        exportUrls.current.delete(url)
        URL.revokeObjectURL(url)
      },
    })
    if (token !== epoch.current) return
    setExporting(false)
    if (outcome === 'failed' || outcome === 'empty') setExportFailed(true)
  }

  return (
    <div ref={panel} className="stage" role="dialog" aria-modal="true" aria-label={t('sheetViewer')}>
      <div className="stage-main" inert={viewerOpen}>
        <div className="stage-viewport">
          <div className="sheet card-sides" data-turned={turned ? 'true' : undefined}
            {...swipe}>
            <div className="sheet-front" inert={turned}>
            <canvas ref={canvas} width={held.scene.canvasWidth} height={held.scene.canvasHeight} />
            {held.scene.photos.map((item, index) => (
              <button
                key={item.contentId}
                type="button"
                className="hit"
                style={{
                  left: `${(item.destination.x / held.scene.canvasWidth) * 100}%`,
                  top: `${(item.destination.y / held.scene.canvasHeight) * 100}%`,
                  width: `${(item.destination.width / held.scene.canvasWidth) * 100}%`,
                  height: `${(item.destination.height / held.scene.canvasHeight) * 100}%`,
                }}
                onClick={(event) => openPhoto(index, event.currentTarget)}
              >
                {t('photoViewer')}
              </button>
            ))}
            {held.letter !== null ? <LetterMark scene={held.scene} label={t('letterMark')} onTurn={() => setTurnedOwner(held)} /> : null}
            {held.sound !== null ? <VoiceBand scene={held.scene} sound={held.sound} listen={t('voiceListen')} pause={t('voicePause')} /> : null}
            {held.video !== null && held.film !== null ? (
              <VideoSquare scene={held.scene} video={held.video} film={held.film} watch={t('videoWatch')} mute={t('videoMute')} />
            ) : null}
            </div>
            <div className="sheet-back" inert={!turned}>
              <CardBack scene={held.scene} letter={held.letter} stamp={held.backStamp ?? null} lang={lang} copy={backCopy}
                selfAddressed={held.selfAddressed ?? false} />
            </div>
          </div>
        </div>
        <div className="stage-chrome">
          <p className="status" role="status" aria-live="polite">{status}</p>
          <div className="actions">
            {/* A front that shows only the start of the letter says the rest is on the back, like the creator and Android. */}
            <button type="button" className={`quiet card-flip${continued ? ' continued' : ''}`} aria-pressed={turned} data-testid="card-flip"
              onClick={() => setTurnedOwner(turned ? null : held)}><Icon name="flip" /><span>{t(continued ? 'backFlipContinued' : 'backFlip')}</span></button>
            <button type="button" className="icon-action" aria-label={t('exportComposition')} title={t('exportComposition')}
              disabled={paintState !== 'ready' || exporting} onClick={() => { void exportSheet() }}><Icon name="download" /></button>
            {held.letter !== null || held.sound !== null || held.film !== null ? (
              <button type="button" className="icon-action" aria-label={t('exportPostcard')} title={t('exportPostcard')}
                disabled={paintState !== 'ready' || exporting} onClick={() => { void exportSheet(true) }}><Icon name="postcard" /></button>
            ) : null}
            <button ref={closeButton} type="button" className="icon-action" aria-label={t('closeSheet')} title={t('closeSheet')}
              onClick={onClose}><Icon name="close" /></button>
          </div>
        </div>
      </div>
      {viewerIndex !== null ? (
        <PhotoViewer
          held={held}
          index={viewerIndex}
          t={t}
          onIndex={(index) => navigation ? navigation.select(index) : setViewer({ index, owner: held })}
          onClose={() => navigation ? navigation.close() : setViewer(null)}
        />
      ) : null}
    </div>
  )
}

async function paintHeld(
  context: CanvasRenderingContext2D,
  held: HeldSheet,
  load: StagePorts['loadImage'],
  faces: StagePorts['loadFaces'],
  isCurrent: () => boolean,
): Promise<boolean> {
  if (!isCurrent()) return false
  const images = new Map<string, PaintImage>()
  for (const photo of held.scene.photos) {
    const url = held.photos.get(photo.contentId)
    if (!url) return false
    const image = await load(url)
    if (!isCurrent()) return false
    images.set(photo.contentId, image)
  }
  let artwork: PaintImage | null = null
  if (held.artwork) {
    artwork = await load(held.artwork)
    if (!isCurrent()) return false
  }
  await faces(held.scene)
  if (!isCurrent()) return false
  return paintScene(context, held.scene, images, artwork)
}

function loadImage(url: string): Promise<PaintImage> {
  const image = new Image()
  image.src = url
  return image.decode().then(() => ({ source: image, width: image.naturalWidth, height: image.naturalHeight }))
}

async function loadFaces(scene: Scene): Promise<void> {
  const faces = new Set<string>()
  if (scene.note) faces.add(`${scene.note.weight} ${scene.note.size}px ${scene.note.family}`)
  if (scene.music) {
    faces.add(`${scene.music.weight} ${scene.music.size}px ${scene.music.family}`)
    if (scene.music.vertical) faces.add('400 11px StudySans')
  }
  for (const mark of scene.provenance) faces.add(`${mark.weight} ${mark.size}px ${mark.family}`)
  await Promise.all([...faces].map((face) => document.fonts.load(face)))
}

/**
 * ADR-021 §6: the whole postcard in one archive, so nothing the picture
 * cannot hold is lost: the picture, the letter as text, the voice note and
 * the video as the MP4s the sender recorded.
 */
async function encodeWhole(held: HeldSheet, picture: () => Promise<Blob | null>): Promise<Blob | null> {
  const png = await picture()
  if (png === null) return null
  const entries: ZipEntry[] = [{ name: 'postcard.png', bytes: new Uint8Array(await png.arrayBuffer()) }]
  if (held.letter !== null) entries.push({ name: 'letter.txt', bytes: new TextEncoder().encode(held.letter) })
  if (held.sound !== null) entries.push({ name: 'voice.m4a', bytes: new Uint8Array(await (await fetch(held.sound)).arrayBuffer()) })
  if (held.film !== null) entries.push({ name: 'video.mp4', bytes: new Uint8Array(await (await fetch(held.film)).arrayBuffer()) })
  const zip = zipStore(entries)
  return new Blob([zip as unknown as BlobPart], { type: 'application/zip' })
}

function encodePng(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => resolve(blob), 'image/png')
    } catch (error) {
      reject(error)
    }
  })
}

function clearCanvas(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D): void {
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, canvas.width, canvas.height)
}
