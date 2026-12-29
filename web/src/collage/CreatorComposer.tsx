import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import {
  creatorChoices,
  creatorScene,
  editView,
  sceneNoteLayout,
  type CreatorCandidateView,
} from './creatorPreview'
import { freezeSelection, freezeValid, type CreatorFreeze, type CreatorSlotFreeze, type CreatorVideo, type CreatorVoice, type FreezeCurrent } from '../create/creatorFreeze'
import { captureFrozenRenderedPlan, type FrozenRenderedPlan } from './frozenRenderedPlan'
import { paintCreatorNote, type CreatorNoteFace, type CreatorNoteLayout } from './creatorNote'
import { bundledFaces } from './fonts'
import { framingOf, swapSeats, type Framing } from './framing'
import { moodOfImages } from './photoMood'
import { SlotEditor } from './SlotEditor'
import { countryGrammar, pickerPage, pickerPages, PICKER_SIZE } from './stylePicker'
import { analyzePhotos } from './analysis/photoAnalyzer'
import type { CollageAnalysis } from './analysis/cropSolver'
import type { ArtworkRef } from './model'
import { bytesToHex } from '../protocol/bytes'
import { paintScene, type PaintImage } from './paint'
import { CardBack, LetterMark, useSwipeFlip } from './CardBack'
import { PlacePill } from './PlacePill'
import { PlaceDateEditor } from './PlaceDateEditor'
import { useCardTurn } from './motion'
import { Icon } from '../ui/Primitives'
import { haptics } from '../ui/haptics'
import { cityOf, nextVariant } from './postcardStamps'
import { EMPTY_BACK_STAMP, type PostcardBackStamp } from './postcardBackStamp'
import type { Scene, TextMeasurer } from './prepare'
import { styleById, type CollageStyle } from './styles'
import { composerCopy } from './composerCopy'
import type { Language } from '../i18n/catalog'
import type { SessionStore } from '../session/session'
import type { TrackSnapshot } from '../create/music'
import './creatorComposer.css'

export interface CreatorComposerPhoto {
  contentId: string
  width: number
  height: number
  contentHash: string
  image: CanvasImageSource
}

export interface CreatorComposerRecipient {
  userId: string
  keyBundleId: string
  directoryVersion: string
  handle: string
}

export interface CreatorComposerProps {
  photos: CreatorComposerPhoto[]
  note: string | null
  /** The whole text when it continues on the back; the preview shows the mark and turns over. */
  letter?: string | null
  /**
   * The sender's whole text when the letter can be sent: a layout whose note
   * region cannot hold the note prints as much as fits and the rest goes to the back.
   */
  text?: string | null
  /** The chosen song, painted in its band and sealed with the layout. */
  track: TrackSnapshot | null
  /** The recorded voice note, painted in the band and sealed instead of a song (ADR-021). */
  voice?: CreatorVoice | null
  /** The video square; its first frame is one of the photos and is seated only in a square tile (ADR-021). */
  video?: CreatorVideo | null
  /** The song's checked cover and its decoded image; null keeps the band as text. */
  cover?: { ref: ArtworkRef; image: CanvasImageSource } | null
  /** Offer only this style (tests); every bundled style otherwise. */
  styleId?: string
  /** Find faces and objects before offering layouts (production); off keeps the centred crop. */
  analyze?: boolean
  recipient: CreatorComposerRecipient | null
  /** Explicit sender handle (same owner). Falls back to the live session handle. */
  senderHandle?: string
  ownerId: string
  session: SessionStore
  lang: Language
  measurer: TextMeasurer
  /** Parent-visible freeze lifecycle: snapshot on freeze, null on every invalidation/teardown/unmount. */
  onFrozenChange?: (frozen: CreatorFreeze | null) => void
  /** Optional journey label; choosing still captures the exact rendered plan. */
  chooseLabel?: string
  /** Place, date and stamp on the white back; never part of the sealed front or its freeze. */
  backStamp?: PostcardBackStamp | null
  /** A card to oneself: the back has no sender line. */
  selfAddressed?: boolean
  /** The sender tapped the stamp or set the place and date; null clears them. */
  onBackStampChange?: (stamp: PostcardBackStamp | null) => void
}

const ANALYSIS_TIMEOUT_MS = 45_000

/**
 * T247 R2: a stable local id per measurer object. The rendered binding key is
 * otherwise blind to the measurer: two measurers can produce the SAME plan
 * region/state/branch/slots yet different wrapped note rows (same line count),
 * which would leave a held freeze valid while the canvas shows new rows.
 * Binding the key to the measurer's identity (local UI revision only — never a
 * wire/epoch/protocol value) makes replacing the measurer void the held render.
 * Production memoizes one measurer, so this id is stable across renders.
 */
const measurerIds = new WeakMap<TextMeasurer, number>()
let measurerIdSeq = 0
function measurerIdOf(measurer: TextMeasurer): number {
  const existing = measurerIds.get(measurer)
  if (existing !== undefined) return existing
  const next = ++measurerIdSeq
  measurerIds.set(measurer, next)
  return next
}

export function CreatorComposer(props: CreatorComposerProps): React.JSX.Element {
  const t = useMemo(() => composerCopy(props.lang), [props.lang])
  const onlyStyle = props.styleId
  /** One draft keeps one order of offered layouts. */
  const [seed] = useState(() => crypto.randomUUID())
  const snap = useSyncExternalStore(props.session.subscribe, props.session.getSnapshot)
  const [planIndex, setPlanIndex] = useState(0)
  /** Which five layouts the strip shows. */
  const [page, setPage] = useState(0)
  const [hint, setHint] = useState('')
  const [paintedScene, setPaintedScene] = useState<Scene | null>(null)
  const [turned, setTurned] = useState(false)
  const sidesRef = useRef<HTMLDivElement>(null)
  const turnTo = (side: boolean): void => {
    if (side === turned) return
    setTurned(side)
    // Nothing turns until the card is painted.
    if (paintedScene !== null) haptics.cardFlip()
  }
  const swipe = useSwipeFlip(() => turnTo(!turned))
  /** Framings by photo: a photo keeps its own from layout to layout. */
  const [framings, setFramings] = useState<Record<string, Framing>>({})
  /** Swaps by layout: whose frame each slot's photo took. */
  const [seats, setSeats] = useState<Record<string, number[]>>({})
  const [fontsReady, setFontsReady] = useState(false)
  const [fontsError, setFontsError] = useState<string | null>(null)
  const [frozen, setFrozen] = useState<CreatorFreeze | null>(null)
  const [freezeError, setFreezeError] = useState<string | null>(null)
  const [paintError, setPaintError] = useState<string | null>(null)
  const [noteFits, setNoteFits] = useState(true)
  const [readySig, setReadySig] = useState<string | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const fontsEpochRef = useRef(0)
  const frozenRef = useRef<CreatorFreeze | null>(null)
  /**
   * T247: the exact plan captured for the last successful paint, paired with
   * the signature it was painted for. Freeze consumes THIS — it never rebuilds
   * a scene from changed inputs at click time.
   */
  const renderedRef = useRef<{ key: string; plan: FrozenRenderedPlan } | null>(null)
  const onFrozenChangeRef = useRef(props.onFrozenChange)
  onFrozenChangeRef.current = props.onFrozenChange
  const notifyFrozen = (value: CreatorFreeze | null): void => {
    onFrozenChangeRef.current?.(value)
  }

  const locked = snap.phase === 'signed-out' || snap.phase === 'authenticated'
  const ownerMismatch = snap.accountId !== null && snap.accountId !== props.ownerId
  const tornDown = locked || ownerMismatch

  const explicitSender = props.senderHandle !== undefined && props.senderHandle.trim() !== '' ? props.senderHandle.trim() : null
  const sessionSender = snap.handle !== null && snap.handle.trim() !== '' ? snap.handle.trim() : null
  const senderHandle = explicitSender ?? sessionSender

  // Photo analysis (faces, objects, fields) runs once per photo set in a
  // worker. Layouts wait for it, up to a bound; a failure or a timeout keeps
  // the centred crop instead of blocking the postcard.
  const photosKey = useMemo(
    () => JSON.stringify(props.photos.map((photo) => [photo.contentId, photo.contentHash, photo.width, photo.height])),
    [props.photos],
  )
  const [analysed, setAnalysed] = useState<{ key: string; analyses: Map<string, CollageAnalysis> | null } | null>(null)
  useEffect(() => {
    if (props.analyze !== true || tornDown) return
    let cancelled = false
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), ANALYSIS_TIMEOUT_MS))
    void Promise.race([analyzePhotos(props.photos), timeout]).then((analyses) => {
      if (!cancelled) setAnalysed({ key: photosKey, analyses })
    })
    return () => {
      cancelled = true
    }
  }, [photosKey, props.analyze, tornDown])
  const analysisReady = props.analyze !== true || analysed?.key === photosKey
  const analyses = props.analyze === true && analysed?.key === photosKey ? analysed.analyses : null

  // A few thousand sampled pixels per set: which palettes suit these photos.
  const mood = useMemo(() => (tornDown ? null : moodOfImages(props.photos.map((photo) => photo.image))), [photosKey, tornDown])

  const cover = props.track === null ? null : props.cover ?? null
  const coverKey = cover === null ? null : bytesToHex(cover.ref.sha256)
  const voice = props.track === null ? props.voice ?? null : null
  const voiceKey = voice?.sha256Hex ?? null
  const voiceWords = useMemo(() => voice === null ? null : { peaks: voice.peaks, durationMs: voice.durationMs }, [voiceKey])
  const video = props.video ?? null
  const videoKey = video === null ? null : `${video.sha256Hex}:${video.posterContentId}`

  // The city on the back also tells the chooser which country layout belongs here.
  const country = countryGrammar(cityOf(props.backStamp)?.nation)

  const inputKey = useMemo(() => {
    const photosKey = JSON.stringify(props.photos.map((photo) => [photo.contentId, photo.width, photo.height, photo.contentHash]))
    return JSON.stringify([photosKey, props.note, onlyStyle, senderHandle, props.track, coverKey, voiceKey, videoKey])
  }, [props.photos, props.note, onlyStyle, senderHandle, props.track, coverKey, voiceKey, videoKey])

  // Fonts gate: the ONLY async step. Required bundled faces load first;
  // its own epoch, never shared with paint (paint is synchronous after
  // this gate). A held gate keeps the composer in an honest preparing
  // state — never a stale paint.
  useEffect(() => {
    if (tornDown) {
      setFontsReady(false)
      return
    }
    const epoch = ++fontsEpochRef.current
    setFontsReady(false)
    setFontsError(null)
    let cancelled = false
    void (async () => {
      try {
        // Every layout and style is measured before one is offered, so every
        // bundled face loads first.
        await Promise.all(bundledFaces().map((face) =>
          document.fonts.load(`${face.italic ? 'italic ' : ''}${face.weight} 20px ${face.family}`)))
        if (cancelled || epoch !== fontsEpochRef.current) return
        setFontsReady(true)
      } catch (error) {
        if (cancelled || epoch !== fontsEpochRef.current) return
        setFontsError(error instanceof Error ? error.message : String(error))
      }
    })()
    return () => {
      cancelled = true
      fontsEpochRef.current += 1
    }
  }, [tornDown])

  // Synchronous planning bound to the exact current inputs: after the
  // fonts gate, every render derives views deterministically from the
  // live props. No stale geometry can survive an input change, and no
  // paint epoch can cancel a replan.
  const planned: { views: CreatorCandidateView[] } | { error: string } | null = useMemo(() => {
    if (tornDown || !fontsReady || !analysisReady) return null
    try {
      const completed = creatorChoices({
        preview: {
          id: 'creator',
          sender: senderHandle ?? 'creator',
          photos: props.photos.map((photo) => ({
            contentId: photo.contentId,
            width: photo.width,
            height: photo.height,
            contentHash: photo.contentHash,
          })),
          note: props.note && props.note.trim() !== '' ? props.note : null,
          music: props.track === null ? (voiceWords === null ? null : { artwork: false }) : { artwork: cover !== null },
        },
        measurer: props.measurer,
        track: props.track === null ? null : { title: props.track.title, artistDisplay: props.track.artistDisplay },
        voice: voiceWords,
        seed,
        mood,
        analyses,
        cover: cover?.ref ?? null,
        posterContentId: video?.posterContentId ?? null,
        country,
        wholeText: props.text ?? null,
        ...(onlyStyle === undefined ? {} : { styleIds: [onlyStyle] }),
      })
      return { views: completed }
    } catch (error) {
      return { error: error instanceof Error ? error.message : String(error) }
    }
  }, [tornDown, fontsReady, analysisReady, analyses, cover, inputKey, props.measurer, props.photos, props.note, props.text, props.track, voiceWords, video?.posterContentId, country, senderHandle, seed, mood, onlyStyle])

  const views = planned !== null && 'views' in planned ? planned.views : null
  const layouts = useMemo(() => views === null ? [] : [...new Set(views.map((candidate) => candidate.grammarId))], [views])
  // The song's cover may arrive, and the city may be named on the back, while the sender is already
  // choosing. Both change the offered order, so the layout on screen is found again instead of whatever
  // took its place. While the composer is still hidden nobody has seen a layout, and the best one opens.
  const orderKey = `${coverKey ?? ''}|${country ?? ''}`
  const shown = useRef<{ orderKey: string; grammarId: string; styleId: string } | null>(null)
  useLayoutEffect(() => {
    if (views === null) return
    const last = shown.current
    if (last !== null && last.orderKey !== orderKey) {
      const visible = canvasRef.current !== null && canvasRef.current.offsetParent !== null
      const place = visible ? views.findIndex((candidate) => candidate.grammarId === last.grammarId && candidate.styleId === last.styleId) : 0
      if (place >= 0) {
        shown.current = { ...last, orderKey }
        setPage(Math.floor(Math.max(0, layouts.indexOf(views[place]?.grammarId ?? '')) / PICKER_SIZE))
        if (place !== planIndex) { setPlanIndex(place); return }
      }
    }
    const current = views[Math.min(planIndex, views.length - 1)]
    shown.current = current === undefined ? null : { orderKey, grammarId: current.grammarId, styleId: current.styleId }
  }, [views, layouts, planIndex, orderKey])
  const planError = fontsError ?? (planned !== null && 'error' in planned ? planned.error : null)
  const chosenView = views !== null ? views[Math.min(planIndex, views.length - 1)] ?? null : null
  const sizes = useMemo(() => new Map(props.photos.map((photo) => [photo.contentId, { width: photo.width, height: photo.height }])), [props.photos])
  const images = useMemo(() => new Map<string, PaintImage>(props.photos.map((photo) => [photo.contentId, { source: photo.image, width: photo.width, height: photo.height }])), [props.photos])
  const layoutKey = chosenView === null ? '' : `${chosenView.grammarId}/${chosenView.branch}`
  // The sender's own hand over the solved layout: swapped frames and moved photos.
  const edited = (candidate: CreatorCandidateView): CreatorCandidateView => {
    const swapped = seats[`${candidate.grammarId}/${candidate.branch}`]
    return editView(candidate, { ...(swapped === undefined ? {} : { seats: swapped }), framings: new Map(Object.entries(framings)) }, sizes)
  }
  const view = useMemo(() => chosenView === null ? null : edited(chosenView), [chosenView, seats, framings, sizes])
  const styleId = view?.styleId ?? ''
  const draftNote = props.note && props.note.trim() !== '' ? props.note : null
  // This layout's front (fitFront) when the whole text does not fit its region, else the draft's note.
  const viewNote = view?.noteText ?? draftNote
  // The back's letter: the draft's own, or the whole text when this layout prints only its start.
  const viewLetter = props.letter ?? (view?.noteText !== undefined ? (props.text?.trim() || null) : null)

  // T247 binding key: the full rendered geometry + choice/context that was
  // painted. The whole `view` is included, so a measurer/font change (which
  // changes the note region), a crop edit (effective/sourcePx/crop), a
  // destination/provenance change, or any owner/recipient/session/music/note
  // change all produce a new key and void a previously painted render.
  const renderedKey = useMemo(() => {
    if (view === null || senderHandle === null) return null
    const style = styleById(styleId)
    return JSON.stringify({
      measurer: measurerIdOf(props.measurer),
      view,
      styleId,
      styleVersion: style?.version ?? '',
      senderHandle,
      note: viewNote,
      ownerId: props.ownerId,
      generation: snap.generation,
      recipient:
        props.recipient === null
          ? null
          : [props.recipient.userId, props.recipient.keyBundleId, props.recipient.directoryVersion],
      track: props.track,
      cover: coverKey,
      voice: voiceKey,
      video: videoKey,
    })
  }, [props.measurer, view, styleId, senderHandle, viewNote, props.ownerId, snap.generation, props.recipient, props.track, coverKey, voiceKey, videoKey])

  const currentFreeze: FreezeCurrent | null = useMemo(() => {
    if (view === null) return null
    return {
      branchId: view.branch,
      styleId,
      styleVersion: styleById(styleId)?.version ?? '',
      senderHandle,
      trackId: props.track?.trackId ?? null,
      voiceSha256: voiceKey,
      videoSha256: video?.sha256Hex ?? null,
      renderedKey,
      slots: view.slots.map((slot, index) => {
        const meta = props.photos.find((photo) => photo.contentId === slot.photoId)
        return {
          contentId: slot.photoId,
          ordinal: index,
          contentHash: meta?.contentHash ?? '',
          widthPx: meta?.width ?? 0,
          heightPx: meta?.height ?? 0,
          crop: { ...slot.crop },
        }
      }),
      note: viewNote,
      ownerId: props.ownerId,
      sessionGeneration: snap.generation,
      recipient:
        props.recipient === null
          ? null
          : {
              userId: props.recipient.userId,
              keyBundleId: props.recipient.keyBundleId,
              directoryVersion: props.recipient.directoryVersion,
            },
    }
  }, [view, styleId, senderHandle, props.track, voiceKey, video, renderedKey, viewNote, props.photos, props.ownerId, props.recipient, snap.generation])

  const signature = renderedKey

  // Explicit parent-visible invalidation: the holder's snapshot becomes
  // unusable on any listed input/context change (checked with the same
  // gate the freeze tests use). A null/refused plan also drops a held
  // snapshot — missing geometry never preserves an old freeze.
  useEffect(() => {
    if (frozen !== null && (currentFreeze === null || freezeValid(frozen, currentFreeze).ok === false)) {
      frozenRef.current = null
      setFrozen(null)
      notifyFrozen(null)
    }
  }, [frozen, currentFreeze])

  // Sensitive teardown on lock/owner change and on unmount: clear the
  // canvas, drop the frozen snapshot (parent notified). Paint itself is
  // synchronous after the fonts gate, so no paint epoch is needed; the
  // fonts gate below owns the only async step with its own epoch.
  useEffect(() => {
    if (!tornDown) return
    renderedRef.current = null
    setReadySig(null)
    setFreezeError(null)
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (canvas && context) {
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, canvas.width, canvas.height)
      canvas.dataset['painted'] = 'cleared'
    }
    if (frozenRef.current !== null) {
      frozenRef.current = null
      setFrozen(null)
      notifyFrozen(null)
    }
  }, [tornDown])

  useEffect(() => {
    if (views !== null && planIndex >= views.length) setPlanIndex(0)
  }, [views, planIndex])

  // The strip and a moved photo change the front, so they show it. A text
  // that got short and long again also starts on the front.
  const hasLetter = !!viewLetter
  useEffect(() => {
    setTurned(false)
  }, [planIndex, seats, framings, hasLetter])
  const [editing, setEditing] = useState(false)
  const showBack = turned && paintedScene !== null
  useCardTurn(sidesRef, showBack)
  const changeStamp = (stamp: PostcardBackStamp | null): void => { props.onBackStampChange?.(stamp) }

  /** The card a layout makes of this draft. */
  const sceneOf = (candidate: CreatorCandidateView): Scene => {
    if (senderHandle === null) throw new Error('no sender')
    return creatorScene({
      view: candidate,
      styleId: candidate.styleId,
      senderHandle,
      noteText: candidate.noteText ?? draftNote,
      photos: sizes,
      track: props.track === null ? null : { title: props.track.title, artistDisplay: props.track.artistDisplay },
      voice: voiceWords,
      measurer: props.measurer,
      cover: cover?.ref ?? null,
    })
  }
  const coverImage: PaintImage | null = cover === null ? null : { source: cover.image, width: cover.ref.width, height: cover.ref.height }

  // Preview paint: real scene → real paint, fully synchronous after
  // the fonts gate. A painted `ready` for the current inputs arms the
  // ready gate that Freeze requires; refused/failed paint clears it.
  useEffect(() => {
    if (tornDown || view === null) {
      if (tornDown) {
        const canvas = canvasRef.current
        const context = canvas?.getContext('2d')
        if (canvas && context) {
          context.setTransform(1, 0, 0, 1, 0, 0)
          context.clearRect(0, 0, canvas.width, canvas.height)
          canvas.dataset['painted'] = 'cleared'
        }
      }
      return
    }
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    try {
      const style = styleById(styleId)
      if (!style) throw new Error(`unknown style ${styleId}`)
      const scene = sceneOf(view)
      // One shared wrapped layout drives BOTH the region (via the same
      // wrap in `plannerFromTextMeasurer`) and the painted rows. The base
      // scene is drawn WITHOUT its single-line note and the wrapper draws
      // the real rows on top, so a measured 3/7-line note is fully visible.
      let noteLayout: CreatorNoteLayout | null = null
      let noteFace: CreatorNoteFace | null = null
      const measuredNote = sceneNoteLayout(scene, props.measurer)
      if (measuredNote !== null) {
        noteLayout = measuredNote.layout
        noteFace = measuredNote.face
        setNoteFits(!measuredNote.layout.overflow)
        if (measuredNote.layout.overflow) {
          renderedRef.current = null
          setReadySig(null)
          context.setTransform(1, 0, 0, 1, 0, 0)
          context.clearRect(0, 0, canvas.width, canvas.height)
          canvas.dataset['painted'] = 'refused-note'
          return
        }
      } else {
        setNoteFits(true)
      }
      const painted = paintScene(context, { ...scene, note: null }, images, scene.artwork !== null ? coverImage : null, 1, t.backFrom)
      // The card's mark sits after the note's last painted word, so the scene keeps the rows.
      setPaintedScene(!painted ? null : scene.note !== null && noteLayout !== null ? { ...scene, note: { ...scene.note, noteLayout } } : scene)
      if (painted && scene.note !== null && noteLayout !== null && noteFace !== null) {
        paintCreatorNote(context, noteLayout, noteFace, scene.note.region, scene.note.color)
      }
      setPaintError(null)
      canvas.dataset['painted'] = painted ? 'ready' : 'refused'
      // T247: only a completed paint of the current inputs captures a plan.
      // Freeze later consumes exactly this, never a re-built scene.
      if (painted && signature !== null) {
        try {
          const plan = captureFrozenRenderedPlan({
            scene,
            noteLayout,
            branchId: view.branch,
            styleId,
            styleVersion: style.version,
            cover: cover?.ref ?? null,
          })
          renderedRef.current = { key: signature, plan }
          setReadySig(signature)
        } catch (captureError) {
          renderedRef.current = null
          setPaintError(captureError instanceof Error ? captureError.message : String(captureError))
          canvas.dataset['painted'] = 'refused'
          setReadySig(null)
        }
      } else {
        renderedRef.current = null
        setReadySig(null)
      }
    } catch (error) {
      setPaintError(error instanceof Error ? error.message : String(error))
      canvas.dataset['painted'] = 'refused'
      renderedRef.current = null
      setReadySig(null)
    }
  }, [view, props.photos, viewNote, props.track, voiceWords, props.measurer, styleId, tornDown, senderHandle, signature, cover, t.backFrom])

  // Unmount: release the parent snapshot. Paint is synchronous, so no
  // async fence is needed here; the fonts gate owns its own epoch.
  useEffect(() => {
    const notify = notifyFrozen
    return () => {
      renderedRef.current = null
      if (frozenRef.current !== null) {
        frozenRef.current = null
        notify(null)
      }
    }
  }, [])

  if (tornDown) {
    return (
      <div className="creator-composer" data-testid="creator-composer">
        <p data-testid="creator-locked">{t.locked}</p>
      </div>
    )
  }

  if (planError !== null) {
    return (
      <div className="creator-composer" data-testid="creator-composer">
        <p data-testid="creator-paint-error" data-detail={planError}>{t.failed}</p>
      </div>
    )
  }

  if (views !== null && views.length === 0) {
    return (
      <div className="creator-composer" data-testid="creator-composer">
        <p data-testid="creator-no-fit">{t.noFit}</p>
      </div>
    )
  }

  if (views === null || view === null) {
    return (
      <div className="creator-composer" data-testid="creator-composer">
        <p data-testid="creator-preparing">{t.preparing}</p>
      </div>
    )
  }

  const poster = video === null ? -1 : view.slots.findIndex((slot) => slot.photoId === video.posterContentId)
  const videoSlot = poster < 0 ? null : poster
  const current = new Map(view.slots.flatMap((slot) => {
    const size = sizes.get(slot.photoId)
    const framing = framings[slot.photoId] ?? (size === undefined ? null : framingOf(size, slot.destination, slot.crop))
    return framing === null ? [] : [[slot.photoId, framing] as const]
  }))
  const swap = (a: number, b: number): void => {
    const next = swapSeats(seats[layoutKey] ?? view.slots.map((_, index) => index), a, b, videoSlot)
    if (next === null) return
    // Both photos meet a new frame, so both start afresh in it.
    const moved = [view.slots[a]!.photoId, view.slots[b]!.photoId]
    setFramings((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !moved.includes(id))))
    setSeats((prev) => ({ ...prev, [layoutKey]: next }))
  }
  const touched = seats[layoutKey] !== undefined || view.slots.some((slot) => framings[slot.photoId] !== undefined)
  const resetPhotos = (): void => {
    const here = view.slots.map((slot) => slot.photoId)
    setFramings((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !here.includes(id))))
    setSeats((prev) => Object.fromEntries(Object.entries(prev).filter(([key]) => key !== layoutKey)))
  }
  const show = (index: number): void => {
    if (index < 0 || index === planIndex) return
    haptics.tick()
    setPlanIndex(index)
  }
  const strip = pickerPage(layouts, page)
  const siblings = views.flatMap((candidate, index) => candidate.grammarId === view.grammarId ? [{ candidate, index }] : [])

  const freezeBlocked: { disabled: boolean; reason: string | null } = (() => {
    if (senderHandle === null) return { disabled: true, reason: t.noSender }
    if (props.recipient === null) return { disabled: true, reason: t.noRecipient }
    if (view.note !== null && viewNote === null) return { disabled: true, reason: t.noteMissing }
    if (!noteFits) return { disabled: true, reason: t.noteOverflow }
    if (paintError !== null) return { disabled: true, reason: t.notReady }
    if (readySig === null || readySig !== signature) return { disabled: true, reason: t.notReady }
    return { disabled: false, reason: null }
  })()

  const handleFreeze = (): void => {
    if (freezeBlocked.disabled || view === null || senderHandle === null) return
    // T247: freeze captures the EXACT plan painted for the current binding
    // (never a re-built scene). Missing/stale captured render is an honest
    // refusal, never a silently absent note or geometry.
    const prepared = renderedRef.current
    if (renderedKey === null || prepared === null || prepared.key !== renderedKey) {
      setFreezeError(t.notReady)
      dropIfStale()
      return
    }
    // Re-check live owner/session context at click time: never freeze
    // from a stale render, and never emit a non-null callback torn down.
    const live = props.session.getSnapshot()
    const liveTornDown =
      live.phase === 'signed-out' || live.phase === 'authenticated' || (live.accountId !== null && live.accountId !== props.ownerId)
    // Never stamp a newer generation onto a DTO built from an older render:
    // require the live generation to match the prepared signature's. A
    // same-owner lock->unlock before React flushes bumps the generation, so
    // this refuses instead of emitting a non-null snapshot for a stale view.
    if (liveTornDown || live.generation !== snap.generation) {
      dropIfStale()
      return
    }
    const style = styleById(styleId)
    const slots: CreatorSlotFreeze[] = view.slots.map((slot, index) => {
      const meta = props.photos.find((photo) => photo.contentId === slot.photoId)
      return {
        contentId: slot.photoId,
        ordinal: index,
        contentHash: meta?.contentHash ?? '',
        widthPx: meta?.width ?? 0,
        heightPx: meta?.height ?? 0,
        crop: { ...slot.crop },
      }
    })
    const result = freezeSelection({
      branchId: view.branch,
      styleId,
      styleVersion: style?.version ?? '',
      senderHandle,
      slots,
      note: viewNote,
      noteRegion: view.note === null ? null : { ...view.note.region },
      noteFits,
      track: props.track,
      voice,
      video,
      ownerId: props.ownerId,
      sessionGeneration: live.generation,
      recipient:
        props.recipient === null
          ? null
          : {
              userId: props.recipient.userId,
              keyBundleId: props.recipient.keyBundleId,
              directoryVersion: props.recipient.directoryVersion,
            },
      renderedKey: prepared.key,
      renderedPlan: prepared.plan,
    })
    if (!result.ok) {
      setFreezeError(t.failed)
      setFrozen(null)
      frozenRef.current = null
      notifyFrozen(null)
      return
    }
    setFreezeError(null)
    setFrozen(result.frozen)
    frozenRef.current = result.frozen
    notifyFrozen(result.frozen)
  }

  function dropIfStale(): void {
    if (frozenRef.current !== null) {
      frozenRef.current = null
      setFrozen(null)
      notifyFrozen(null)
    }
  }

  const analysisState = props.analyze !== true ? 'off' : analyses !== null ? 'ready' : 'fallback'
  return (
    <div className="creator-composer" data-testid="creator-composer" data-analysis={analysisState}>
      <div className="creator-preview">
      <p className="creator-branch visually-hidden" aria-hidden="true" data-testid="creator-branch">
        {t.branch(view.branch)}
      </p>
      <div ref={sidesRef} className="card-sides creator-sides" data-turned={showBack ? 'true' : undefined}
        {...swipe}>
        <div className="sheet-front" inert={showBack}>
          <canvas ref={canvasRef} data-testid="creator-canvas" role="img" aria-label={t.preview} width={360} height={640} />
          {paintedScene !== null ? (
            <SlotEditor scene={paintedScene} images={images} sources={sizes} framings={current} video={videoSlot}
              copy={{ tap: t.hintTap, move: t.hintMove, swap: t.hintSwap, video: t.hintVideo, slot: t.slot, zoom: t.zoom }}
              onFraming={(id, framing) => setFramings((prev) => ({ ...prev, [id]: framing }))} onSwap={swap} onHint={setHint} away={showBack} />
          ) : null}
          {viewLetter && paintedScene !== null ? <LetterMark scene={paintedScene} label={t.letterMark} onTurn={() => turnTo(true)} /> : null}
        </div>
        {paintedScene !== null ? (
          <div className="sheet-back" inert={!showBack}>
            <CardBack scene={paintedScene} letter={viewLetter} stamp={props.backStamp ?? null} lang={props.lang}
              copy={{ title: t.letterTitle, from: t.backFrom, stamp: t.stamp, postmark: t.postmark }}
              selfAddressed={props.selfAddressed ?? false}
              onStampTap={() => { haptics.tick(); changeStamp({ ...(props.backStamp ?? EMPTY_BACK_STAMP), variant: nextVariant(props.backStamp) }) }}
              onPostmarkTap={() => setEditing(true)} />
          </div>
        ) : null}
      </div>
      <p className="slot-hint" aria-live="polite" data-testid="slot-hint" data-quiet={showBack ? 'true' : undefined}>{hint}</p>
      {paintedScene !== null ? (
        <div className="creator-back-row">
          {/* The place takes the row; the flip is its arrow alone, under the right thumb (Android `PostcardFlipArrow`). */}
          <PlacePill scene={paintedScene} stamp={props.backStamp ?? null} lang={props.lang} label={t.backPlace} onClick={() => setEditing(true)} />
          <button type="button" className="creator-flip" aria-pressed={showBack} data-testid="creator-flip" aria-label={t.flip} title={t.flip}
            onClick={() => turnTo(!turned)}><Icon name="flip" /></button>
        </div>
      ) : null}
      {editing ? (
        <PlaceDateEditor stamp={props.backStamp ?? null} lang={props.lang} copy={t.placeDate}
          onCancel={() => setEditing(false)}
          onDone={(stamp) => { changeStamp(stamp); setEditing(false); turnTo(true) }} />
      ) : null}
      </div>
      <div className="creator-controls">
      <div className="creator-strip" role="radiogroup" aria-label={t.preview} data-testid="creator-strip">
        {strip.map((grammar) => {
          const same = grammar === view.grammarId
          const index = same ? views.indexOf(chosenView!) : views.findIndex((candidate) => candidate.grammarId === grammar)
          return (
            <button key={grammar} type="button" role="radio" aria-checked={same} data-testid={`creator-thumb-${grammar}`}
              aria-label={t.count(layouts.indexOf(grammar), layouts.length)} onClick={() => show(index)}>
              <Thumb view={edited(views[index]!)} sceneOf={sceneOf} images={images} cover={coverImage} measurer={props.measurer} from={t.backFrom} />
            </button>
          )
        })}
      </div>
      {pickerPages(layouts.length) > 1 ? (
        <button type="button" className="creator-more" data-testid="creator-more" onClick={() => {
          const next = (page + 1) % pickerPages(layouts.length)
          setPage(next)
          show(views.findIndex((candidate) => candidate.grammarId === pickerPage(layouts, next)[0]))
        }}>{t.more}</button>
      ) : null}
      {siblings.length > 1 ? (
        <div className="creator-palettes" role="radiogroup" aria-label={t.palettes} data-testid="creator-palettes">
          {siblings.map(({ candidate, index }, place) => (
            <button key={candidate.styleId} type="button" role="radio" aria-checked={index === views.indexOf(chosenView!)} aria-label={t.palette(place, siblings.length)}
              data-testid={`creator-palette-${place}`} onClick={() => show(index)}><PaletteDot style={styleById(candidate.styleId)} /></button>
          ))}
        </div>
      ) : null}
      {touched ? <button type="button" className="quiet creator-reset" data-testid="creator-reset" onClick={resetPhotos}>{t.reset}</button> : null}
      {freezeBlocked.reason !== null ? <p data-testid="creator-freeze-blocked">{freezeBlocked.reason}</p> : null}
      <button type="button" data-testid="creator-freeze" disabled={freezeBlocked.disabled} onClick={handleFreeze}>
        {props.chooseLabel ?? t.freeze}
      </button>
      {frozen !== null ? (
        <p data-testid="creator-frozen">{t.frozen}</p>
      ) : freezeError !== null ? (
        <p data-testid="creator-freeze-error">{freezeError}</p>
      ) : null}
      {paintError !== null ? <p data-testid="creator-paint-error" data-detail={paintError}>{t.failed}</p> : null}
      </div>
    </div>
  )
}

/** A layout on the strip: the card itself, small. */
function Thumb({ view, sceneOf, images, cover, measurer, from }: {
  view: CreatorCandidateView
  sceneOf: (view: CreatorCandidateView) => Scene
  images: ReadonlyMap<string, PaintImage>
  cover: PaintImage | null
  measurer: TextMeasurer
  from: string
}): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  const key = JSON.stringify(view)
  useEffect(() => {
    const context = ref.current?.getContext('2d')
    if (!context) return
    try {
      const scene = sceneOf(view)
      const note = sceneNoteLayout(scene, measurer)
      paintScene(context, scene.note !== null && note !== null ? { ...scene, note: { ...scene.note, noteLayout: note.layout } } : scene,
        images, scene.artwork !== null ? cover : null, THUMB_SCALE, from)
    } catch { /* a layout that cannot be drawn small still says so when it is opened */ }
  }, [key, images, cover?.source, measurer, from])
  return <canvas ref={ref} width={360 * THUMB_SCALE} height={640 * THUMB_SCALE} aria-hidden="true" />
}

/** 180 pixels across: sharp at the strip's size on a dense screen. */
const THUMB_SCALE = 0.5

/** Paper on one half, the band's or the word's colour on the other (Android `CollageStyleDots`). */
function PaletteDot({ style }: { style: CollageStyle | null }): React.JSX.Element {
  const paper = style?.palette.paper ?? '#e8e9ee'
  const second = style === null ? '#333951' : style.palette.sound === style.palette.paper ? style.palette.ink : style.palette.sound
  return <i style={{ background: `linear-gradient(135deg, ${paper} 50%, ${second} 50%)` }} aria-hidden="true" />
}
