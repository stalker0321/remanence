import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { MessageKey } from '../i18n/catalog'
import { exportComposition } from './exportComposition'
import { zipStore, type ZipEntry } from './zipStore'
import { paintScene, type PaintImage } from './paint'
import type { HeldSheet } from './memory'
import type { Scene } from './prepare'
import { encodeSheet, freeCanvas, sheetRaster, sizeCanvas } from './sheetRaster'
import { recordStory, StoryExport, storySlot, storySupported, type StoryState } from './storyVideo'
import { PhotoViewer } from './PhotoViewer'
import { CardBack, LetterMark, useSwipeFlip, type BackCopy } from './CardBack'
import type { Lang } from './postcardStamps'
import { VoiceBand } from './VoiceBand'
import { bandTurn, photoTurn } from './stageBoxes'
import { VideoSquare } from './VideoSquare'
import { Icon } from '../ui/Primitives'
import { ActionRow, Sheet } from '../ui/Sheet'
import { ShareChoices, shareFormat, type ShareFormat } from './ShareChoices'
import { useReveal, useCardTurn } from './motion'
import { backMirror, revealStyleForSeed } from './reveal'
import { LISTEN_SERVICES, listenUrl } from './listen'
import { PeekingStamp } from '../ordered/ReplyStamp'
import { haptics } from '../ui/haptics'

export interface StagePorts {
  loadImage(url: string): Promise<PaintImage>
  loadFaces(scene: Scene): Promise<void>
  encode(canvas: HTMLCanvasElement): Promise<Blob | null>
}

/** The card slides off the table (tokens: ordered.css `.stage.is-leaving`). */
const LEAVE_MS = 340

type PaintState = 'loading' | 'ready' | 'failed'

/** Shell DOM focus only; independent of sheet admission, data and rendering.
 * The shell can contain a semantic main rather than itself being that main. */
export function stageFocusFallback(root: Document): HTMLElement | null {
  return root.querySelector<HTMLElement>('.shell .card button:not(:disabled), .shell .card a')
    ?? root.querySelector<HTMLElement>('.shell')
}

/**
 * The admitted sheet: the 360×640 composition on a bitmap as dense as the
 * screen. Export saves it at 1080×1920, and the photo viewer pages the original frames.
 */
export function CollageStage({
  held,
  t,
  onClose,
  ports,
  navigation,
  lang = 'en',
  hasReplyStamp = false,
}: {
  held: HeldSheet
  t: (key: MessageKey) => string
  onClose: () => void
  /** The reader's language, for the city names on the back. */
  lang?: Lang
  /** A reply stamp waits behind this card: its edge shows, and closing the card (by it or not) reveals it. */
  hasReplyStamp?: boolean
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
  const [density] = useState(() => globalThis.devicePixelRatio)
  const raster = sheetRaster(held.scene, density)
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
  const turnTo = (side: boolean): void => {
    if (side === turned) return
    setTurnedOwner(side ? held : null)
    setStampOwner(null)
    haptics.cardFlip()
  }
  // The stamp on the back brought up to look at. Nothing on the card says it can be.
  const [stampOwner, setStampOwner] = useState<HeldSheet | null>(null)
  const stampUp = turned && stampOwner === held
  const lookAtStamp = (open: boolean): void => {
    if (open === stampUp) return
    setStampOwner(open ? held : null)
    if (open) haptics.stampOut()
    else haptics.stampBack()
  }
  const swipe = useSwipeFlip(() => turnTo(!turned))
  const backCopy: BackCopy = {
    title: t('letterTitle'),
    from: t('backFrom'),
    stamp: (name, index, count) => t('backStamp').replace('{name}', name).replace('{index}', String(index)).replace('{count}', String(count)),
  }
  const [paintState, setPaintState] = useState<PaintState>('loading')
  const [exporting, setExporting] = useState(false)
  const [exportFailed, setExportFailed] = useState(false)
  // The share and "listen in" sheets (Android Build 64): one at a time, tied to the sheet.
  const [menu, setMenu] = useState<{ kind: 'share' | 'listen'; owner: HeldSheet } | null>(null)
  const openMenu = menu !== null && menu.owner === held ? menu.kind : null
  // A card with a video square is shared as a film in which only the square plays.
  const [story, setStory] = useState<StoryState>({ kind: 'idle' })
  const stories = useRef<StoryExport | null>(null)
  stories.current ??= new StoryExport(setStory)
  const slot = held.video !== null && held.film !== null ? storySlot(held.scene, held.video.posterContentId, held.video.posterSide) : null
  const canFilm = slot !== null && storySupported()
  const [chosenFormat, setChosenFormat] = useState<ShareFormat>('video')
  const format = shareFormat(canFilm, chosenFormat, story)
  const sheetRef = useRef<HTMLDivElement>(null)
  const paperRef = useRef<HTMLDivElement>(null)
  const frontRef = useRef<HTMLDivElement>(null)
  const tableRef = useRef<HTMLDivElement>(null)
  const revealStyle = revealStyleForSeed(held.scene.photos[0]?.contentId ?? null)
  const mirror = backMirror(revealStyle)
  const revealing = useReveal({ sheet: sheetRef, paper: paperRef, print: frontRef, table: tableRef }, held, revealStyle,
    paintState === 'loading' ? null : paintState === 'ready')
  useCardTurn(sheetRef, turned)
  const canShareFiles = typeof navigator !== 'undefined' && typeof navigator.canShare === 'function'
  const viewerIndex = navigation ? navigation.index : viewer?.owner === held ? viewer.index : null
  const viewerOpen = viewerIndex !== null
  const status = paintState === 'loading'
    ? t('sheetPreparing')
    : paintState === 'failed'
      ? t('sheetUnavailable')
      : exportFailed
        ? t('sheetSaveFailed')
        : ''

  // Only a card with a stamp behind it slides away before it closes; any other closes at once.
  const [leaving, setLeaving] = useState(false)
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => { setLeaving(false); return () => clearTimeout(leaveTimer.current) }, [held])
  function close(): void {
    clearTimeout(leaveTimer.current)
    if (!hasReplyStamp || leaving || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { onClose(); return }
    setLeaving(true)
    leaveTimer.current = setTimeout(onClose, LEAVE_MS)
  }
  const closeNow = useRef(close)
  closeNow.current = close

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
    // The cleanup below emptied the bitmap; React only writes sizes that changed.
    sizeCanvas(target, raster)
    target.dataset.painted = 'pending'
    void paintHeld(context, held, raster.scale, loadImagePort, loadFacesPort, t('backFrom'), () => token === epoch.current)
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
      freeCanvas(target)
    }
  }, [held, raster.width, raster.height, raster.scale, loadImagePort, loadFacesPort])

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

  useEffect(() => () => { stories.current?.reset(); setChosenFormat('video') }, [held])

  // Another card closes the share or "listen in" sheet; coming back opens on the card, not on a stale sheet.
  useEffect(() => {
    if (menu !== null && menu.owner !== held) setMenu(null)
  }, [held, menu])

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
    // Focus moves into the card for the keyboard; nobody asked for a ring around the button.
    closeButton.current?.focus({ preventScroll: true, focusVisible: false } as FocusOptions)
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
      if (viewerOpen || openMenu !== null || event.defaultPrevented) return
      if (event.key === 'Escape') {
        event.preventDefault()
        // Like Back on Android: the back turns to the front before the card closes.
        if (stampUp) lookAtStamp(false)
        else if (turned) { setTurnedOwner(null); haptics.cardFlip() }
        else closeNow.current()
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
  }, [viewerOpen, openMenu, turned, stampUp])

  function openPhoto(index: number, trigger: HTMLButtonElement): void {
    restoreFocus.current = { trigger, owner: held }
    if (navigation) navigation.open(index)
    else setViewer({ index, owner: held })
  }

  /** The picture people save and share: full HD whatever the screen's own density. */
  function encodePicture(target: HTMLCanvasElement, sheet: HeldSheet): Promise<Blob | null> {
    const token = epoch.current
    return encodeSheet(target, sheet.scene, {
      createCanvas: () => document.createElement('canvas'),
      paint: (context, scale) => paintHeld(context, sheet, scale, loadImagePort, loadFacesPort, t('backFrom'), () => token === epoch.current),
      encode: encodePort,
    })
  }

  /** Opens the share sheet and starts the film at once: it is recorded in real time, and must be ready when an app is picked. */
  function openShare(): void {
    setExportFailed(false)
    setMenu({ kind: 'share', owner: held })
    if (chosenFormat === 'video') startStory()
  }

  /** The picture is there at once; a film already in the making goes on behind it. */
  function chooseFormat(next: ShareFormat): void {
    setExportFailed(false)
    setChosenFormat(next)
    if (next === 'video') startStory()
  }

  /** Does nothing while the film is being made or is ready; one that failed is tried again. */
  function startStory(): void {
    const { film, video } = held
    if (slot === null || film === null || video === null || !storySupported()) return
    const sheet = held
    const token = epoch.current
    void stories.current?.start((signal, onProgress) => recordStory({
      scene: sheet.scene,
      slot,
      film,
      durationMs: video.durationMs,
      paint: (context, scale, hole) => paintHeld(context, sheet, scale, loadImagePort, loadFacesPort, t('backFrom'),
        () => token === epoch.current && !signal.aborted, hole),
      signal,
      onProgress,
    }))
  }

  function closeMenu(): void {
    stories.current?.cancel()
    setMenu(null)
  }

  /** The film if it was chosen and this browser can hand it over; otherwise the picture. */
  function shareable(): File | null {
    return format === 'video' && story.kind === 'ready' && navigator.canShare?.({ files: [story.file] }) ? story.file : null
  }

  async function saveStory(): Promise<void> {
    if (story.kind !== 'ready') return
    const { file } = story
    const outcome = await exportComposition({
      isCurrent: () => true,
      encode: () => Promise.resolve(file),
      createUrl: (blob) => URL.createObjectURL(blob),
      download: (url) => {
        const link = document.createElement('a')
        link.href = url
        link.download = file.name
        link.click()
      },
      // Phones read a large film only after the tap is over.
      revokeUrl: (url) => { setTimeout(() => URL.revokeObjectURL(url), 60_000) },
    })
    setExportFailed(outcome !== 'exported')
  }

  async function shareSheet(): Promise<void> {
    if (paintState !== 'ready' || exporting) return
    const target = canvas.current
    if (!target) return
    setExporting(true)
    setExportFailed(false)
    try {
      // No wait before a ready film: the tap is still fresh for the browser.
      let file = shareable()
      if (file === null) {
        const blob = await encodePicture(target, held)
        if (blob === null) throw new Error('empty')
        file = new File([blob], 'remanence.png', { type: 'image/png' })
      }
      if (!navigator.canShare?.({ files: [file] })) throw new Error('unsupported')
      await navigator.share({ files: [file] })
      setMenu(null)
    } catch (error) {
      // Closing the system share sheet is not a failure.
      if (!(error instanceof DOMException && error.name === 'AbortError')) setExportFailed(true)
    } finally {
      setExporting(false)
    }
  }

  function listen(service: (typeof LISTEN_SERVICES)[number]['id']): void {
    const music = held.scene.music
    const url = music === null ? null : listenUrl(service, music.title, music.artist)
    if (url !== null) window.open(url, '_blank', 'noopener,noreferrer')
    setMenu(null)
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
      encode: () => whole ? encodeWhole(sheet, () => encodePicture(target, sheet)) : encodePicture(target, sheet),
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

  const shareNote = exportFailed ? 'sheetSaveFailed'
    : canFilm && chosenFormat === 'video' && story.kind === 'picture' ? 'exportVideoFailed'
      : canFilm ? 'shareWarningVideo' : 'shareWarning'

  return (
    <div ref={panel} className={`stage${leaving ? ' is-leaving' : ''}`} role="dialog" aria-modal="true" aria-label={t('sheetViewer')}>
      <div className="stage-main" inert={viewerOpen || openMenu !== null}>
        {/* Android `CapsuleSheetFrame`: share on the left, close on the right, the card between, the flip under it. */}
        <div className="stage-top">
          <button type="button" className="icon-action" aria-label={t('shareTitle')} title={t('shareTitle')} aria-haspopup="dialog" data-testid="share-open"
            disabled={paintState !== 'ready'} onClick={openShare}><Icon name="share" /></button>
          <button ref={closeButton} type="button" className="icon-action" aria-label={t('closeSheet')} title={t('closeSheet')}
            onClick={close}><Icon name="close" /></button>
        </div>
        <div className={`stage-viewport${hasReplyStamp ? ' has-stamp' : ''}`}
          onClick={(event) => { if (stampUp && !sheetRef.current?.contains(event.target as Node)) lookAtStamp(false) }}>
          {/* The table under the card: only the reveal's shadow is drawn on it. */}
          <div className="reveal-table" aria-hidden="true"><div ref={tableRef} className="reveal-shadow"><div /></div></div>
          <div ref={sheetRef} className="sheet card-sides" data-turned={turned ? 'true' : undefined}
            data-reveal={revealing ? revealStyle : undefined} {...swipe}>
            {hasReplyStamp && held.capsuleId && !revealing && paintState === 'ready' ? <PeekingStamp capsuleId={held.capsuleId} onTake={close} t={t} /> : null}
            <div ref={frontRef} className="sheet-front" inert={turned}>
            <canvas ref={canvas} width={raster.width} height={raster.height} />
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
                  ...photoTurn(item),
                }}
                onClick={(event) => openPhoto(index, event.currentTarget)}
              >
                {t('photoViewer')}
              </button>
            ))}
            {held.letter !== null ? <LetterMark scene={held.scene} label={t('letterMark')} onTurn={() => turnTo(true)} /> : null}
            {held.sound !== null ? <VoiceBand scene={held.scene} sound={held.sound} listen={t('voiceListen')} pause={t('voicePause')} /> : null}
            {held.video !== null && held.film !== null ? (
              <VideoSquare scene={held.scene} video={held.video} film={held.film} watch={t('videoWatch')} mute={t('videoMute')} hidden={turned || openMenu === 'share'} />
            ) : null}
            {/* Only a song opens "listen in"; a voice note plays in the same band. */}
            {held.scene.music !== null && held.voice === null && held.sound === null ? (
              <button type="button" className="hit song-hit" data-testid="song-listen" aria-haspopup="dialog"
                style={{
                  left: `${(held.scene.music.region.x / held.scene.canvasWidth) * 100}%`,
                  top: `${(held.scene.music.region.y / held.scene.canvasHeight) * 100}%`,
                  width: `${(held.scene.music.region.width / held.scene.canvasWidth) * 100}%`,
                  height: `${(held.scene.music.region.height / held.scene.canvasHeight) * 100}%`,
                  ...bandTurn(held.scene),
                }}
                onClick={() => setMenu({ kind: 'listen', owner: held })}>{t('listenTitle')}</button>
            ) : null}
            </div>
            <div className="sheet-back" inert={!turned}>
              <CardBack scene={held.scene} letter={held.letter} stamp={held.backStamp ?? null} lang={lang} copy={backCopy}
                closeUp={{ open: stampUp, onChange: lookAtStamp }} selfAddressed={held.selfAddressed ?? false} />
            </div>
            {/* Plain white cardstock over the card until the reveal turns it over. */}
            <div ref={paperRef} className="reveal-paper" aria-hidden="true" inert>
              {revealing && mirror !== null ? <div className="reveal-back" style={{ transform: mirror }}>
                <CardBack scene={held.scene} letter={null} unwritten={held.letter !== null} stamp={held.backStamp ?? null} lang={lang} copy={backCopy}
                  selfAddressed={held.selfAddressed ?? false} />
              </div> : null}
            </div>
          </div>
        </div>
        <div className="stage-chrome">
          <p className="status" role="status" aria-live="polite">{status}</p>
          {/* A front that shows only the start of the letter says the rest is on the back, like the creator and Android. */}
          <button type="button" className={`card-flip${continued ? ' continued' : ''}`} aria-pressed={turned} data-testid="card-flip"
            onClick={() => turnTo(!turned)}><Icon name="flip" /><span>{t(continued ? 'backFlipContinued' : 'backFlip')}</span></button>
        </div>
      </div>
      {openMenu === 'share' ? (
        <Sheet title={t('shareTitle')} closeLabel={t('closeSheet')} note={t(shareNote)} testId="share-sheet" onClose={closeMenu}>
          <ShareChoices canFilm={canFilm} format={format} story={story} canShare={canShareFiles} ready={paintState === 'ready'} busy={exporting}
            whole={held.letter !== null || held.sound !== null || held.film !== null} t={t} onFormat={chooseFormat}
            onShare={() => { void shareSheet() }} onSaveVideo={() => { void saveStory() }}
            onSavePicture={() => { void exportSheet() }} onSaveWhole={() => { void exportSheet(true) }} />
        </Sheet>
      ) : null}
      {openMenu === 'listen' && held.scene.music !== null && held.voice === null ? (
        <Sheet title={t('listenTitle')} closeLabel={t('closeSheet')} note={`${held.scene.music.title} · ${held.scene.music.artist}`} testId="listen-sheet"
          onClose={() => setMenu(null)}>
          {LISTEN_SERVICES.map((service) => (
            <ActionRow key={service.id} icon="music" label={service.name} detail={t('listenSearch')} testId={`listen-${service.id}`}
              onClick={() => listen(service.id)} />
          ))}
        </Sheet>
      ) : null}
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
  scale: number,
  load: StagePorts['loadImage'],
  faces: StagePorts['loadFaces'],
  from: string,
  isCurrent: () => boolean,
  hole: string | null = null,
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
  context.imageSmoothingQuality = 'high'
  return paintScene(context, held.scene, images, artwork, scale, from, hole)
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
