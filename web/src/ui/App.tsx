import { Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react'
import { explainFailure, explainGoogle, explainRestore } from '../auth/notice'
import { browserGoogleIdentity } from '../auth/googleBrowser'
import { continueWithGoogle, type GoogleIdentityPort } from '../auth/google'
import { RegistrationDraft } from '../auth/register'
import type { AtomicPort } from '../auth/atomicWire'
import { HandlePicker } from '../auth/HandlePicker'
import { enrollHeldIdentity } from '../auth/enroll'
import { b64 } from '../../../server/src/remanence/recovery/web/crypto.mjs'
import { apiOrigin, fetchTransport, type ApiTransport, type ByteTransport } from '../auth/http'
import { MemoryKeys } from '../auth/memoryKeys'
import { browserPasskey, type PasskeyPort } from '../auth/passkey'
import { restoreSignedInAccount } from '../auth/restore'
import { type Language, type MessageKey } from '../i18n/catalog'
import { phaseKey, translate } from '../i18n/translate'
import type { PreferencePort } from '../preferences/language'
import { chooseLanguage } from '../preferences/chooseLanguage'
import { ROUTE_CHANGE, currentLocation, currentRoute, href, interceptLinks, navigate, onRouteChange, type LinkedRecipient, type RouteName } from '../router/route'
import { PresentationHistory } from '../router/presentationHistory'
import { LanguageMenu } from './LanguageMenu'
import { ShellStatus } from '../pwa/ShellStatus'
import { keepLanguageOffline } from '../pwa/shell'
import { FlowBar, HomeBar } from './FlowBar'
import { useOpenedUnread } from '../history/openedUnread'
import type { OpenedEvent } from '../history/api'
import type { PresentationMemory } from '../collage/memory'
import { browserCamera, type CameraPort, type CameraSession, type StillCapture } from '../scan/camera'
import { ScanError } from '../scan/errors'
import { settledRecognition, type MatchResult, type RecognitionEngine } from '../scan/grant'
import { explainScan } from '../scan/notice'
import { ScanStage, type FrozenShot } from '../scan/ScanStage'
import { pickedStill } from '../scan/pickedStill'
import { warmRecognition } from '../scan/warmup'
import { PostcardStack, ScanFailurePanel, scanFailure, type ScanChoice, type ScanFailure } from '../scan/ScanPanels'
import { GiftUnavailable } from '../gift/GiftUnavailable'
import { clearHeldGiftCode, shouldClearHeldGiftCode } from '../gift/heldCode'
import type { ServicePin } from '../gift/claim'
import { clearPhotoAnalysisCache } from '../collage/analysis/photoAnalyzer'
import { senderHandles } from '../scan/senders'
import { downloadCiphertext } from '../sync/incoming'
import { PREPARED_MAX_AGE_MS, prepareScan, scannableCatalog, type PreparedScan } from '../scan/prepared'
import { LiveScan } from '../scan/live/liveScan'
import type { TrackedQuad } from '../scan/live/quadTracker'
import { photographedCard, videoDetector, type CardFace } from '../scan/live/viewfinder'
import { carryCard, dropCarried } from '../scan/live/carry'
import { canvasTextMeasurer } from '../collage/measure'
import type { CreatorComposerPhoto } from '../collage/CreatorComposer'
import { resolveCover, type HeldCover } from '../collage/cover'
import type { ArtworkRef } from '../collage/model'
import type { CreatorFreeze } from '../create/creatorFreeze'
import { CreatorImageBridge, browserImageDecode, type CreatorImageDecode } from '../create/creatorImages'
import { FrontHold, type FrontStill } from '../create/front'
import { FrontFingerprintHold } from '../create/frontFingerprint'
import { AuthError } from '../auth/errors'
import { lostRequest } from '../auth/reach'
import { sendFeedback, sendExit, sendRetryable } from '../create/sendFeedback'
import { recordingBlocksStep } from '../create/stepGuard'
import { resetCreateDraft } from '../create/finishDraft'
import {
  SendAttemptController,
  nextCreateVisitEpoch,
  preloadSend,
  sendVisitStillCurrent,
  type SendOutcome,
  type SendPortsFull,
  type SendPhase,
  type SendVisit,
} from '../create/sendAttempt'
import { FrontStillError } from '../scan/frontStillError'
import { browserPhotoCodec } from '../create/browserPhoto'
import { PhotoIntake, PhotoNormalizer, type PhotoCodec, type IntakeFence, type IntakeOutcome } from '../create/normalize'
import { PhotoIntakeActivity } from '../create/intakeActivity'
import { LETTER_COUNT_FROM, splitLetter, type LetterSplit } from '../create/letter'
import type { PostcardBackStamp } from '../collage/postcardBackStamp'
import { coverIdsOf, MUSIC_QUERY_MAX_CODE_POINTS, MUSIC_SEARCH_DEBOUNCE_MS, musicLine, MusicDraft, searchMusic, serverCovers, trackSnapshotOf } from '../create/music'
import type { NoteDraft } from '../create/note'
import { CREATOR_MEDIA_MAX, type PhotoDraft } from '../create/photos'
import { arrayBuffer } from '../protocol/bytes'
import { RecipientDraft, lookupRecipient, type RecipientSnapshot } from '../create/recipient'
import { SessionStore } from '../session/session'
import { RecentRecipients, RecipientSuggestions, useRecents } from '../history/RecentRecipients'
import { dissolve, endDissolve } from './dissolve'
import { haptics } from './haptics'
import { onDemand } from './onDemand'
import { GoogleButton, Icon, StepTrail } from './Primitives'
import { CameraFeedback, type CameraFailure } from './CameraFeedback'
import { VoiceDraft } from './VoiceDraft'
import type { VoiceRecording } from '../create/voice'
import { photoCountLabel } from '../create/photoCountLabel'
import { effectiveSound, type SoundKind } from '../create/sound'
import { VideoDraft } from './VideoDraft'
import { Sheet } from './Sheet'
import { soundAfterTab, soundSummary, textKind, textPreview, traySlots, type ContentSheet } from '../create/contentBuilder'
import { voiceLength } from '../collage/songBand'
import type { VideoRecording } from '../create/videoSquare'
import { hasLabControls, whenAnswered, type PostcardBilling, type PostcardEntitlements, type ReceivedReplyStamp } from '../billing/postcardBilling'
import { postcardBillingForBuild } from '../billing/provider'
import { serverStampsApi } from '../billing/stampsApi'
import { AttachModeSwitch, PrintedPostcardPill } from '../ordered/AttachModes'
import { ReplyStampCard, ReplyStampReveal } from '../ordered/ReplyStamp'
import { OrderedPostcardState } from '../ordered/orderedState'
import { ownCollageCover } from '../ordered/coverArt'

// Secondary routes and heavy features load on demand; the shell precaches every chunk.
const AtomicAccount = onDemand(() => import('../auth/AtomicAccount').then((m) => m.AtomicAccount))
const Settings = onDemand(() => import('./Settings').then((m) => m.Settings))
const GiftPage = onDemand(() => import('../gift/GiftPage').then((m) => m.GiftPage))
const HistoryPage = onDemand(() => import('../history/HistoryPage').then((m) => m.HistoryPage))
const CollageStage = lazy(() => import('../collage/stage').then((m) => ({ default: m.CollageStage })))
// Ordered printed postcards: the order flow and the counter sheet load on first use, outside the main chunk.
const OrderedTab = onDemand(() => import('../ordered/OrderedFlow').then((m) => m.OrderedTab))
const PrintedCounterSheet = lazy(() => import('../ordered/PrintedCounterSheet').then((m) => ({ default: m.PrintedCounterSheet })))
const PlaceDateBar = onDemand(() => import('../collage/PlaceDateBar').then((m) => m.PlaceDateBar))
const CreatorComposer = onDemand(() => import('../collage/CreatorComposer').then((m) => m.CreatorComposer))

/** The chunks a route needs before it can replace the screen that is showing. */
const ROUTE_PAGES: Partial<Record<RouteName, { preload: () => Promise<unknown> }>> = {
  account: AtomicAccount, settings: Settings, gift: GiftPage, history: HistoryPage,
}
/** A slow chunk holds the old screen no longer than this. */
const PAGE_WAIT_MS = 1500
/** A reply stamp credited later than this after its postcard closed shows only in the balance. */
const REVEAL_WAIT_MS = 4000

export function App({
  store,
  preferences,
  keys,
  memory,
  transport = fetchTransport(apiOrigin()),
  engine,
  google = browserGoogleIdentity(document),
  passkeys = browserPasskey(),
  camera = browserCamera(document),
  recipient,
  note,
  photos,
  music,
  atomicRegistration,
  pendingServicePin,
  deploymentUnavailable = false,
  billing: billingProp,
}: {
  store: SessionStore
  preferences: PreferencePort
  keys: MemoryKeys
  memory: PresentationMemory
  transport?: ApiTransport & ByteTransport
  engine?: RecognitionEngine
  google?: GoogleIdentityPort
  passkeys?: PasskeyPort
  camera?: CameraPort
  recipient: RecipientDraft
  note: NoteDraft
  photos: PhotoDraft
  music: MusicDraft
  /** Explicit configured DEV/TEST composition; absent/default keeps registration paused. */
  atomicRegistration?: AtomicPort
  deploymentUnavailable?: boolean
  /** ADR-020: public key that signs first-gift claims. Absent keeps the journey off. */
  pendingServicePin?: ServicePin
  /** Ordered postcards; absent = this build's default (server stamps over the free beta lab), null = feature off. */
  billing?: PostcardBilling | null
}) {
  const view = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const [billing] = useState<PostcardBilling | null>(() => billingProp !== undefined ? billingProp
    : postcardBillingForBuild(undefined, undefined, serverStampsApi(store, transport)))
  const held = useSyncExternalStore(memory.subscribe, memory.getSnapshot)
  const draft = useRef(new RegistrationDraft())
  const [initialLocation] = useState(() => {
    const location = currentLocation()
    // Old #/ links land on the same page under its real path.
    if (window.location.hash.startsWith('#/')) history.replaceState(history.state, '', href(location.route))
    return location
  })
  const [route, setRoute] = useState<RouteName>(initialLocation.route)
  // /me and /<nick> preselect who to write to; it outlives a detour to sign in.
  const [linkedRecipient, setLinkedRecipient] = useState<LinkedRecipient>(initialLocation.recipient)
  const [notice, setNotice] = useState<MessageKey>('errorRegion')
  const navigation = useMemo(() => new PresentationHistory(), [])
  const layers = useSyncExternalStore(navigation.subscribe, navigation.getSnapshot)
  const presenting = view.phase === 'presentation-admitted' && held !== null
  const t = (key: MessageKey) => translate(view.language, key)
  useEffect(() => { keepLanguageOffline(view.language) }, [view.language])
  // Recognized: felt as the postcard starts to open, before its reveal.
  useEffect(() => { if (presenting) haptics.matchLocked() }, [presenting, held])
  // The photographed card belongs to one opening; closing it early must not keep the picture.
  const wasPresenting = useRef(false)
  useEffect(() => {
    if (wasPresenting.current && !presenting) dropCarried()
    wasPresenting.current = presenting
  }, [presenting])
  // The balance is asked for again on every screen, and when the page comes back to the front.
  useEffect(() => {
    if (billing === null) return
    const refresh = () => { if (document.visibilityState === 'visible') void billing.refresh() }
    refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => document.removeEventListener('visibilitychange', refresh)
  }, [billing, view.accountId, route])
  // Whether a stamp waits behind the opened postcard: its edge appears when the answer is there.
  const [stampBehind, setStampBehind] = useState<string | null>(null)
  const shownCapsule = presenting ? held?.capsuleId ?? null : null
  useLayoutEffect(() => {
    if (billing === null || shownCapsule === null) return
    let current = true
    whenAnswered(billing.findReplyStamp(shownCapsule), (waits) => { if (current && waits) setStampBehind(shownCapsule) })
    return () => { current = false; setStampBehind(null) }
  }, [billing, shownCapsule])
  // A reply stamp behind the opened postcard is credited the moment that postcard closes, however it
  // closes; the reveal only shows it. Signing out leaves the stamp waiting for the next opening.
  const [replyStamp, setReplyStamp] = useState<ReceivedReplyStamp | null>(null)
  const revealingStamp = useRef(false)
  const openedCapsule = useRef<string | null>(null)
  useLayoutEffect(() => {
    if (presenting) { openedCapsule.current = held?.capsuleId ?? null; return }
    const capsuleId = openedCapsule.current
    openedCapsule.current = null
    if (capsuleId === null || view.phase !== 'keys-unlocked') return
    // Closing an opened postcard ends the visit to the scanner, as on Android: home, not a camera that wakes up again.
    navigation.whenSettled(() => { if (currentLocation().route === 'scan' && memory.getSnapshot() === null) navigate(href('home'), 'replace') })
    const closed = Date.now()
    whenAnswered(billing?.receiveReplyStamp(capsuleId) ?? null, (received) => {
      // Credited either way. After a slow answer the person is already busy with something else.
      if (received === null || Date.now() - closed > REVEAL_WAIT_MS
        || store.getSnapshot().accountId !== view.accountId || memory.getSnapshot() !== null) return
      revealingStamp.current = true
      setReplyStamp(received)
      navigation.whenSettled(() => { if (currentLocation().route !== 'home') navigate(href('home')) })
    })
  }, [presenting, held, view.phase, billing, navigation])
  // An account that ends takes its scene with it.
  useEffect(() => {
    if (view.phase === 'signed-out') { revealingStamp.current = false; setReplyStamp(null) }
  }, [view.phase])
  const content = useRef<HTMLElement>(null)
  const previousRoute = useRef(route)
  const [accountReturn, setAccountReturn] = useState<RouteName | null>(null)
  const [accountFrom, setAccountFrom] = useState<RouteName | null>(null)

  useEffect(() => {
    if (previousRoute.current === route) return
    setAccountFrom(route === 'account' ? previousRoute.current : null)
    if (route === 'account' && ['scan', 'create', 'history', 'gift'].includes(previousRoute.current)) setAccountReturn(previousRoute.current)
    else if (route !== 'account') setAccountReturn(null)
    previousRoute.current = route
    const heading = content.current?.querySelector('h1')
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }) }
    window.scrollTo({ top: 0, behavior: 'instant' })
    setNotice('errorRegion')
  }, [route])

  useEffect(() => {
    const current = draft.current
    let previous = store.getSnapshot()
    const stop = store.subscribe(() => {
      const next = store.getSnapshot()
      if (next.generation !== previous.generation &&
        (next.phase === 'signed-out' || (next.bundleId !== null && current.bundleId() !== next.bundleId))) {
        current.wipe()
        // Logging in to an existing account (empty registration draft) must not
        // eat the gift code typed from the postcard: only sign-out or another account does.
        if (shouldClearHeldGiftCode(previous, next)) clearHeldGiftCode()
        clearPhotoAnalysisCache()
      }
      previous = next
    })
    return () => { stop(); current.wipe() }
  }, [store])

  useEffect(() => {
    const sync = () => {
      const owner = memory.getSnapshot()
      navigation.present(store.getSnapshot().phase === 'presentation-admitted' ? owner : null, () => {
        // An old history callback cannot close a replacement session or sheet.
        // Closing an opened postcard returns to keys-unlocked (never locks the account).
        if (owner !== null && memory.getSnapshot() === owner && store.getSnapshot().phase === 'presentation-admitted') {
          store.closePresentation()
        }
      })
    }
    window.addEventListener('popstate', navigation.navigated)
    window.addEventListener(ROUTE_CHANGE, navigation.navigated)
    navigation.initialize()
    const stopSession = store.subscribe(sync)
    const stopMemory = memory.subscribe(sync)
    sync()
    return () => {
      stopSession()
      stopMemory()
      window.removeEventListener('popstate', navigation.navigated)
      window.removeEventListener(ROUTE_CHANGE, navigation.navigated)
    }
  }, [store, memory, navigation])

  useEffect(() => {
    document.documentElement.dataset.remanenceBoot = 'ready'
    let visits = 0
    let shown = initialLocation.route
    const stopRoutes = onRouteChange(() => {
      const location = currentLocation()
      const visit = ++visits
      const arrive = () => {
        // The newest address wins.
        if (visit !== visits) return
        setRoute(location.route)
        // The sign-in detour and its way back to Create keep the link; any other page drops it.
        if (location.recipient || (location.route !== 'account' && location.route !== 'create')) setLinkedRecipient(location.recipient)
      }
      // An opened postcard has its own reveal and never lingers under another screen.
      if (memory.getSnapshot() !== null || revealingStamp.current || location.route === shown) { shown = location.route; arrive(); return }
      shown = location.route
      const page = ROUTE_PAGES[location.route]
      if (!page) { dissolve(arrive); return }
      const go = () => { if (visit === visits) dissolve(arrive) }
      void Promise.race([page.preload(), new Promise((done) => { setTimeout(done, PAGE_WAIT_MS) })]).then(go, go)
    })
    const stopLinks = interceptLinks()
    // Signing out, locking or opening a postcard is immediate: no picture of the old screen stays.
    let phase = store.getSnapshot().phase
    let generation = store.getSnapshot().generation
    const stopSession = store.subscribe(() => {
      const next = store.getSnapshot()
      if (next.phase !== phase || next.generation !== generation) endDissolve()
      phase = next.phase
      generation = next.generation
    })
    return () => { visits += 1; stopRoutes(); stopLinks(); stopSession() }
  }, [])

  const unread = useOpenedUnread({ accountId: view.phase === 'signed-out' ? null : view.accountId, generation: view.generation, route, store, transport, preferences })
  // Create and Settings go back through their own steps before the arrow leaves them.
  const createBack = useRef<(() => boolean) | null>(null)
  const signedIn = view.phase !== 'signed-out'
  /** The arrow on the account page leads to the screen that sent the person there. */
  const cameFrom: RouteName = route === 'account' ? accountReturn ?? (accountFrom === 'settings' ? 'settings' : 'home') : 'home'

  const selectLanguage = (language: Language) => { void chooseLanguage(preferences, store, language) }

  return (
    <>
    <div className="shell" data-route={route} inert={presenting || replyStamp !== null} tabIndex={-1}>
      <button className="skip-content" onClick={() => content.current?.focus()}>{t('skipContent')}</button>
      {/* One header per screen, as on Android: Home carries its own row, the camera floats its own way back. */}
      {route === 'home' || route === 'scan' ? null
        : <FlowBar t={t} back={cameFrom} close={route === 'create'} onBack={route === 'create' || route === 'settings' ? () => createBack.current?.() ?? false : undefined}
          tools={route === 'account' && !signedIn ? <LanguageMenu language={view.language} onSelect={selectLanguage} label={t('language')} compact /> : undefined} />}
      {deploymentUnavailable ? <p className="notice notice--warning" role="alert" data-deployment-unavailable>{t('deploymentUnavailable')}</p> : null}
      <ShellStatus t={t} details={false} />
      <main className={`route-content route-${route}`} id="route-content" ref={content} tabIndex={-1}>
      {route === 'home' ? <Home t={t} signedIn={signedIn} billing={billing} language={view.language} onSelectLanguage={selectLanguage} unread={unread} /> : null}
      {route === 'gift' && pendingServicePin ? <Suspense fallback={null}><GiftPage t={t} store={store} keys={keys} transport={transport} pin={pendingServicePin} language={view.language} linkedCode={currentLocation().giftCode} /></Suspense> : null}
      {route === 'gift' && !pendingServicePin ? <GiftUnavailable t={t} onRetry={() => window.location.reload()} /> : null}
      {route === 'history' ? <Suspense fallback={null}><HistoryPage key={`${view.accountId}:${view.generation}`} fresh={unread} onCancelled={(capsuleId) => billing?.postcardCancelled(capsuleId) ?? false} stampBehind={(capsuleId) => billing?.replyStamp(capsuleId)?.state === 'waiting'} store={store} transport={transport} t={t} language={view.language} /></Suspense> : null}
      {route === 'scan' ? (
        <Scan
          t={t}
          language={view.language}
          camera={camera}
          onNotice={SHOWN_BY_SCAN}
          store={store}
          keys={keys}
          memory={memory}
          transport={transport}
          engine={engine}
          pendingServicePin={pendingServicePin}
        />
      ) : null}
      {route === 'create' ? (
        <Create t={t} store={store} transport={transport} recipient={recipient} camera={camera} note={note} photos={photos} music={music} onNotice={setNotice} keys={keys} linked={linkedRecipient} onLinkedUsed={() => setLinkedRecipient(null)} billing={billing} goBack={createBack} />
      ) : null}
      {route === 'settings' ? (
        <Suspense fallback={null}>
        <Settings
          t={t}
          language={view.language}
          onSelectLanguage={selectLanguage}
          handle={view.handle}
          store={store}
          transport={transport}
          goBack={createBack}
          signedIn={view.phase !== 'signed-out'}
          sessionState={view.phase === 'keys-unlocked' ? null : t(phaseKey(view.phase))}
          billingLab={billing !== null && hasLabControls(billing) ? billing : null}
        />
        </Suspense>
      ) : null}
      {route === 'account' && atomicRegistration ? <Suspense fallback={null}><AtomicAccount store={store} keys={keys} transport={transport} setup={atomicRegistration} google={google} passkeys={passkeys} t={t} returnTo={accountReturn} /></Suspense> : null}
      {route === 'account' && !atomicRegistration ? (
        <Account
          store={store}
          keys={keys}
          transport={transport}
          google={google}
          passkeys={passkeys}
          draft={draft.current}
          t={t}
          returnTo={accountReturn}
          onNotice={setNotice}
        />
      ) : null}
      {deploymentUnavailable || notice === 'errorRegion' || route === 'scan' || (route === 'account' && atomicRegistration) ? null : <p key={notice} ref={bringIntoView} className="notice" role="alert">{t(notice)}</p>}
      </main>
      {route === 'home' && !signedIn ? <footer className="site-footer"><p>{t('homePrivate')}</p></footer> : null}
    </div>
    {presenting && held ? (
      <Suspense fallback={null}>
        <CollageStage held={held} t={t} lang={view.language} hasReplyStamp={stampBehind !== null && stampBehind === held.capsuleId} onClose={() => navigation.closeSheet()} navigation={{
          index: layers?.owner === held ? layers.index : null,
          open: (index) => navigation.openPhoto(index),
          select: (index) => navigation.selectPhoto(index),
          close: () => navigation.closePhoto(),
        }} />
      </Suspense>
    ) : null}
    {replyStamp !== null && !presenting ? <ReplyStampReveal gift={replyStamp} t={t} onDone={() => {
      revealingStamp.current = false
      setReplyStamp(null)
      requestAnimationFrame(() => content.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true }))
    }} /> : null}
    </>
  )
}

/** The scan screen shows its own messages over the camera. */
const SHOWN_BY_SCAN = () => {}
/** How long "Choose a design" waits for a cover that is still loading. */
const COVER_GRACE_MS = 2_000
const NO_BILLING = () => () => {}
const NO_ENTITLEMENTS = (): PostcardEntitlements | null => null

/** Entitlements of `billing`, or null when the feature is off. */
function useEntitlements(billing: PostcardBilling | null): PostcardEntitlements | null {
  return useSyncExternalStore(billing?.subscribe ?? NO_BILLING, billing?.getSnapshot ?? NO_ENTITLEMENTS, billing?.getSnapshot ?? NO_ENTITLEMENTS)
}

function Home({ t, signedIn, billing, language, onSelectLanguage, unread }: {
  t: (key: MessageKey) => string; signedIn: boolean; billing: PostcardBilling | null; language: Language
  onSelectLanguage: (language: Language) => void; unread: readonly OpenedEvent[]
}) {
  const ent = useEntitlements(billing)
  const [counterOpen, setCounterOpen] = useState(false)
  // Signed in: the printed-postcard pill is the feature's only Home surface (no banner, no trial text), shown at 0 too.
  const pill = signedIn && billing !== null && ent !== null
  return (
    <>
      <HomeBar t={t} signedIn={signedIn} unread={unread}>
        {pill ? <PrintedPostcardPill balance={ent.printedBalance} t={t} onClick={() => setCounterOpen(true)} /> : null}
        {signedIn ? null : <LanguageMenu language={language} onSelect={onSelectLanguage} label={t('language')} compact />}
      </HomeBar>
      {counterOpen && billing ? <Suspense fallback={null}><PrintedCounterSheet billing={billing} t={t} language={language} onClose={() => setCounterOpen(false)} /></Suspense> : null}
      <div className="home-actions">
      <a className="action-card action-card--receive" href={href('scan')} aria-label={t('scan')}>
        <h2>{t('homeOpenTitle')}</h2>
        <p>{t('homeOpenBody')}</p>
        <span className="action-card-footer"><span>{t('scan')}</span><span className="arrow-tile"><Icon name="arrow" /></span></span>
      </a>
      <a className="action-card action-card--create" href={href('create')} aria-label={t('make')}>
        <h2>{t('homeMakeTitle')}</h2>
        <p>{t('homeMakeBody')}</p>
        <span className="action-card-footer"><span>{t('make')}</span><span className="arrow-tile"><Icon name="arrow" /></span></span>
      </a>
      </div>
      {signedIn ? null : <details className="home-about"><summary>{t('homeHow')}</summary><p>{t('homeTitle')}</p><p>{t('homeExplanation')}</p><p>{t('homeAccountHint')}</p></details>}
    </>
  )
}

export function Scan({
  t,
  language,
  camera,
  onNotice,
  store,
  keys,
  memory,
  transport,
  engine,
  pendingServicePin,
}: {
  t: (key: MessageKey) => string
  camera: CameraPort
  onNotice: (notice: MessageKey) => void
  store: SessionStore
  keys: MemoryKeys
  memory: PresentationMemory
  transport: ApiTransport & ByteTransport
  engine?: RecognitionEngine
  pendingServicePin?: ServicePin
  language?: Language
}) {
  const host = useRef<HTMLDivElement>(null)
  const session = useRef<CameraSession | null>(null)
  const heldShot = useRef<StillCapture | null>(null)
  const busy = useRef(false)
  const openAbort = useRef<AbortController | null>(null)
  const operation = useRef(0)
  const cameraButton = useRef<HTMLButtonElement>(null)
  const focusAfterClose = useRef(false)
  const [live, setLive] = useState(false)
  const { phase } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const [opening, setOpening] = useState(false)
  /** Why the last picture opened nothing, in one line; the photo stays held for another try. */
  const [message, setMessage] = useState<MessageKey | null>(null)
  const [working, setWorking] = useState(false)
  /** The photo fits several received postcards: which one to open. */
  const [choices, setChoices] = useState<readonly ScanChoice[]>([])
  /** The last try ended on its own screen; the photo stays held for another. */
  const [failure, setFailure] = useState<ScanFailure | null>(null)
  const lastChosen = useRef<string | undefined>(undefined)
  const [openStatus, setOpenStatus] = useState<MessageKey>('scanPreparing')
  const [cameraFailure, setCameraFailure] = useState<CameraFailure | null>(null)
  const frozenUrl = useRef<string | null>(null)
  const [frozen, setFrozen] = useState<FrozenShot | null>(null)
  /** The card in the taken picture: undefined while it is looked for, null when there is no clear one. */
  const [face, setFace] = useState<CardFace | null | undefined>(undefined)
  const faceJob = useRef<Promise<unknown>>(Promise.resolve())
  const liftedCard = useRef<HTMLDivElement>(null)
  /** What the picture in hand is already known to show, so another try opens exactly that. */
  const settled = useRef<MatchResult | null>(null)
  const preparation = useRef<Preparation | null>(null)
  const preparedAt = useRef(-Infinity)
  const liveScan = useRef<LiveScan<AutoFound> | null>(null)
  const track = useRef<TrackedQuad | null>(null)

  useEffect(() => {
    if (!live && focusAfterClose.current) {
      focusAfterClose.current = false
      cameraButton.current?.focus()
    }
  }, [live, working])

  // Recognition downloads while the person aims, not after the shutter. A given engine brings its own.
  useEffect(() => {
    if (engine) return
    const leaving = new AbortController()
    void warmRecognition(leaving.signal)
    return () => leaving.abort()
  }, [engine])

  /** The received postcards are listed and read while the person aims, not after the shutter. */
  function startPreparing(): Preparation {
    preparedAt.current = Date.now()
    const abort = new AbortController()
    const next: Preparation = { abort, value: null, scan: prepareScan({ store, keys, transport, pendingServicePin, signal: abort.signal }) }
    next.scan.then((value) => {
      if (abort.signal.aborted) { value.dispose(); return }
      next.value = value
      const { index } = value
      if (index && !engine) void import('../scan/recognitionEngine').then(({ warmReferences }) => warmReferences(index)).catch(() => undefined)
    }, () => { if (preparation.current === next) preparation.current = null })
    return next
  }

  function dropPreparation(old: Preparation | null = preparation.current) {
    if (old === null) return
    if (preparation.current === old) preparation.current = null
    old.abort.abort()
    old.value?.dispose()
  }

  /** Postcards to match live frames against; asks again for a failed or an old list. */
  function preparedForLive(): PreparedScan | null {
    if (store.getSnapshot().phase !== 'keys-unlocked') return null
    const value = preparation.current?.value ?? null
    if (value !== null && (value.disposed || Date.now() - value.at > PREPARED_MAX_AGE_MS)) dropPreparation()
    if (preparation.current === null && Date.now() - preparedAt.current > PREPARE_RETRY_MS) preparation.current = startPreparing()
    const fresh = preparation.current?.value ?? null
    return fresh !== null && fresh.index !== null && fresh.index.entries().length > 0 ? fresh : null
  }

  /**
   * Follows the card in the live picture and, once it lies still, opens it
   * without the shutter, after two pictures in a row gave the same postcard.
   */
  function startLive() {
    const camera = session.current
    if (engine || !camera || heldShot.current !== null || document.hidden || liveScan.current !== null) return
    let last: AutoFound | null = null
    const keep = (found: AutoFound | null) => { if (last !== found) last?.picture.bytes.fill(0); last = found }
    const scan: LiveScan<AutoFound> = new LiveScan<AutoFound>({
      detect: videoDetector(camera.preview),
      ready: () => !busy.current && preparedForLive() !== null,
      async recognise() {
        const prepared = preparation.current
        const value = preparedForLive()
        if (!prepared || !value?.index || busy.current) return null
        const { createRecognitionEngine } = await import('../scan/recognitionEngine')
        const picture = await camera.capture()
        let found: AutoFound | null = null
        try {
          const result = await createRecognitionEngine({ signal: prepared.abort.signal })
            .match(picture, scannableCatalog(value), { index: value.index, strict: true })
          const ids = result.kind === 'one' && result.capsuleId ? [result.capsuleId] : [...result.capsuleIds ?? []].sort()
          if (liveScan.current === scan && ids.length > 0) found = { picture, result, answer: ids.join(' ') }
        } finally {
          if (found === null) picture.bytes.fill(0)
        }
        keep(found)
        return found && { answer: found.answer, found }
      },
      track: (card) => { track.current = card },
      confirmed({ picture, result }) {
        liveScan.current = null
        last = null
        if (busy.current || session.current !== camera) { picture.bytes.fill(0); return }
        operation.current += 1
        haptics.shutter()
        hold(picture, result)
      },
      now: () => performance.now(),
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    })
    liveScan.current = scan
    forgetLive.current = () => keep(null)
    scan.start()
  }

  const forgetLive = useRef<() => void>(() => undefined)
  function stopLive() {
    liveScan.current?.stop()
    liveScan.current = null
    forgetLive.current()
    forgetLive.current = () => undefined
    track.current = null
  }

  useEffect(() => {
    // A page nobody looks at neither searches nor opens anything.
    const change = () => { if (document.hidden) stopLive(); else startLive() }
    document.addEventListener('visibilitychange', change)
    return () => document.removeEventListener('visibilitychange', change)
  }, [])

  /** `opened`: the lifted card goes on into the opening, which now owns its picture. */
  function release(opened = false) {
    stopLive()
    dropPreparation()
    if (!opened) dropCarried()
    settled.current = null
    operation.current += 1
    busy.current = false
    openAbort.current?.abort()
    openAbort.current = null
    session.current?.stop()
    session.current = null
    heldShot.current?.bytes.fill(0)
    heldShot.current = null
    showFrozen(null)
    host.current?.replaceChildren()
  }

  // The captured frame stays on screen while the postcard is matched; the live viewfinder is hidden behind it.
  function showFrozen(shot: StillCapture | null) {
    if (frozenUrl.current !== null) URL.revokeObjectURL(frozenUrl.current)
    frozenUrl.current = shot === null ? null : URL.createObjectURL(new Blob([arrayBuffer(shot.bytes)], { type: 'image/jpeg' }))
    setFrozen(shot === null || frozenUrl.current === null ? null : { url: frozenUrl.current, width: shot.width, height: shot.height })
    setFace(undefined)
    faceJob.current = shot === null ? Promise.resolve() : liftCard(shot, frozenUrl.current)
  }

  /** Finds the card in the taken picture; it lifts out of it and stays the one object on screen until it turns over. */
  async function liftCard(shot: StillCapture, of: string | null) {
    const found = engine ? null : await photographedCard(shot).catch(() => null)
    if (frozenUrl.current !== of) { if (found) URL.revokeObjectURL(found.url); return }
    if (found) {
      let place: DOMRect | null = null
      carryCard({ url: found.url, rect: () => (place = liftedCard.current?.getBoundingClientRect() ?? place) })
    }
    setFace(found)
  }

  // The scanner opens looking, as on Android. A reader who cannot open anything yet is asked to sign in first.
  const ready = phase === 'keys-unlocked'
  const lastPhase = useRef(phase)
  useEffect(() => {
    const closing = lastPhase.current === 'presentation-admitted'
    lastPhase.current = phase
    if (ready && !closing && currentRoute() === 'scan') void open()
    // open reads the current render; becoming ready is the only thing that starts the camera by itself.
  }, [ready, phase])

  useEffect(() => {
    let previous = store.getSnapshot()
    // Native Back bypasses the explicit Back link. Cancel in the navigation
    // event, before a completed async receive can run and before React's
    // passive unmount cleanup. Same-route presentation history stays owned by
    // PresentationHistory; it is not a departure from this Scan visit.
    const onRouteDeparture = () => {
      if (currentRoute() !== 'scan') close()
    }
    window.addEventListener('popstate', onRouteDeparture, true)
    window.addEventListener(ROUTE_CHANGE, onRouteDeparture, true)
    const unsubscribe = store.subscribe(() => {
      const next = store.getSnapshot()
      if (next.accountId !== previous.accountId || next.bundleId !== previous.bundleId ||
          (next.generation !== previous.generation && (next.phase === 'authenticated' || next.phase === 'signed-out'))) {
        close()
      }
      previous = next
    })
    return () => {
      window.removeEventListener('popstate', onRouteDeparture, true)
      window.removeEventListener(ROUTE_CHANGE, onRouteDeparture, true)
      unsubscribe()
      release()
    }
  }, [store])

  async function open() {
    if (busy.current) return
    busy.current = true
    setOpening(true)
    setCameraFailure(null)
    onNotice('errorRegion')
    const attempt = ++operation.current
    openAbort.current?.abort()
    const controller = new AbortController()
    openAbort.current = controller
    try {
      const next = await camera.open(controller.signal)
      if (controller.signal.aborted || operation.current !== attempt) {
        next.stop()
        return
      }
      session.current?.stop()
      session.current = next
      heldShot.current?.bytes.fill(0)
      heldShot.current = null
      next.preview.className = 'preview'
      if (store.getSnapshot().phase === 'keys-unlocked') preparation.current ??= startPreparing()
      dissolve(() => {
        if (operation.current !== attempt || session.current !== next) return
        host.current?.replaceChildren(next.preview)
        setLive(true)
        startLive()
        onNotice('errorRegion')
      })
    } catch (error) {
      if (controller.signal.aborted || operation.current !== attempt) return
      setCameraFailure({ notice: error instanceof ScanError && error.code === 'CAMERA_DENIED' ? 'cameraDenied' : 'cameraUnavailable' })
    } finally {
      if (operation.current === attempt) { busy.current = false; setOpening(false) }
    }
  }

  async function take() {
    if (busy.current) return
    const current = session.current
    if (!current) return
    busy.current = true
    stopLive()
    setCameraFailure(null)
    const attempt = ++operation.current
    try {
      const shot = current.capture()
      haptics.shutter()
      const picture = await shot
      if (operation.current !== attempt || session.current !== current) {
        picture.bytes.fill(0)
        return
      }
      hold(picture)
    } catch {
      if (operation.current === attempt) { busy.current = false; haptics.reject(); setCameraFailure({ notice: 'cameraUnavailable' }) }
    }
  }

  /** A picture in hand is looked up at once: there is nothing to confirm. `known`: the live scan has already matched it. */
  function hold(picture: StillCapture, known: MatchResult | null = null) {
    stopLive()
    dropCarried()
    settled.current = known
    heldShot.current?.bytes.fill(0)
    heldShot.current = picture
    showFrozen(picture)
    busy.current = false
    void match()
  }

  /** Without a camera a photo from the library does the same job. */
  async function pick(file: File | undefined) {
    if (!file || busy.current) return
    busy.current = true
    const attempt = ++operation.current
    try {
      const picture = await pickedStill(document, file)
      if (operation.current !== attempt) { picture.bytes.fill(0); return }
      setCameraFailure(null)
      hold(picture)
    } catch {
      if (operation.current === attempt) { busy.current = false; haptics.reject(); setMessage('scanRetake') }
    }
  }

  /** Back to the live picture for another try; the camera never stopped, unless there was none. */
  function retake() {
    operation.current += 1
    busy.current = false
    openAbort.current?.abort()
    openAbort.current = null
    heldShot.current?.bytes.fill(0)
    heldShot.current = null
    settled.current = null
    showFrozen(null)
    dropCarried()
    setChoices([])
    setFailure(null)
    setMessage(null)
    setWorking(false)
    onNotice('errorRegion')
    if (session.current === null) { void open(); return }
    if (store.getSnapshot().phase === 'keys-unlocked') preparation.current ??= startPreparing()
    startLive()
  }

  /** Some refusals come with a drawing and their own actions; the rest are one line and one button. */
  function refuse(notice: MessageKey) {
    const screen = scanFailure(notice)
    setFailure(screen)
    setMessage(screen === null ? notice : null)
    onNotice(screen === null ? notice : 'errorRegion')
  }

  async function match(chosen?: string) {
    if (busy.current) return
    const picture = heldShot.current
    if (!picture) return
    if (store.getSnapshot().phase !== 'keys-unlocked') {
      refuse('keysLocked')
      return
    }
    busy.current = true
    lastChosen.current = chosen
    setWorking(true)
    setChoices([])
    setFailure(null)
    setMessage(null)
    onNotice('errorRegion')
    setOpenStatus('scanPreparing')
    let senders = new Map<string, string>()
    let hints = new Map<string, { createdAt: bigint | null; place: string | null }>()
    let unreadable = 0
    let unreached = false
    const attempt = ++operation.current
    const controller = new AbortController()
    openAbort.current?.abort()
    openAbort.current = controller
    try {
      // The recognition stack (matcher, SIFT, OpenCV ports) loads on first scan only.
      const matching = settled.current !== null ? settledRecognition(settled.current)
        : engine ?? (await import('../scan/recognitionEngine')).createRecognitionEngine({ signal: controller.signal })
      if (controller.signal.aborted) return
      const lifted = faceJob.current
      const engineForAttempt: RecognitionEngine = {
        async match(...input) {
          const result = await matching.match(...input)
          // The card that turns over is the person's own: it is nearly always ready by now.
          await Promise.race([lifted, new Promise((resolve) => setTimeout(resolve, FACE_WAIT_MS))])
          return result
        },
      }
      const { receivePostcard } = await import('../scan/receive')
      if (controller.signal.aborted) return
      // Prepared while aiming; a list that failed or grew old is asked for now.
      const early = preparation.current
      preparation.current = null
      let own = early !== null && (early.value === null || (!early.value.disposed && Date.now() - early.value.at <= PREPARED_MAX_AGE_MS)) ? early : null
      if (own === null) { dropPreparation(early); own = startPreparing() }
      const stop = () => dropPreparation(own)
      controller.signal.addEventListener('abort', stop, { once: true })
      try {
        let prepared: PreparedScan
        try { prepared = await own.scan } catch (error) {
          if (controller.signal.aborted) return
          if (own !== early) throw error
          own = startPreparing()
          prepared = await own.scan
        }
        if (controller.signal.aborted) return
        unreached = prepared.unreached
        const { catalog, index } = prepared
        if (catalog.items.length === 0 || index === null) {
          haptics.reject()
          refuse(unreached ? 'scanLoadIncomplete' : 'emptyIndex')
          return
        }
        unreadable = index.skipped
        const entries = index.entries()
        hints = new Map(entries.map((entry) => [entry.capsuleId, { createdAt: entry.createdAt ?? null, place: entry.place ?? null }]))
        if (entries.length === 0) throw new ScanError('NO_MATCH')
        const scannableIncoming = scannableCatalog(prepared)
        senders = new Map(scannableIncoming.items.map((item) => [item.capsuleId, item.senderUserId]))
        await receivePostcard(
          store,
          keys,
          memory,
          engineForAttempt,
          picture,
          scannableIncoming,
          { read: (item, blobId, signal) => downloadCiphertext(store, transport, item, blobId, signal) },
          canvasTextMeasurer(document),
          controller.signal,
          index,
          transport,
          () => { if (!controller.signal.aborted && operation.current === attempt) setOpenStatus('openChecking') },
          chosen,
        )
      } finally {
        // T328: this attempt owns the transient index and the collected metadata.
        controller.signal.removeEventListener('abort', stop)
        dropPreparation(own)
      }
      if (!controller.signal.aborted && operation.current === attempt) {
        release(true)
        setLive(false)
        setWorking(false)
        onNotice('errorRegion')
      }
    } catch (error) {
      if (!controller.signal.aborted && operation.current === attempt && error instanceof ScanError && error.code === 'AMBIGUOUS' && error.choices.length >= 2) {
        const handles = await senderHandles(store, transport, error.choices.map((id) => senders.get(id) ?? ''), controller.signal)
        if (!controller.signal.aborted && operation.current === attempt) {
          const reader = store.getSnapshot().accountId
          setChoices(error.choices.map((capsuleId) => ({
            capsuleId,
            handle: handles.get(senders.get(capsuleId) ?? '') ?? null,
            own: reader !== null && senders.get(capsuleId) === reader,
            createdAt: hints.get(capsuleId)?.createdAt ?? null,
            place: hints.get(capsuleId)?.place ?? null,
          })))
        }
      } else if (!controller.signal.aborted && operation.current === attempt) {
        haptics.reject()
        const noMatch = error instanceof ScanError && error.code === 'NO_MATCH'
        // The photo is still held: "find the postcard" can be pressed again without a new shot.
        refuse(noMatch && unreached ? 'scanLoadIncomplete' : noMatch && unreadable > 0 ? 'noMatchUnreadable' : explainScan(error))
      }
    } finally {
      if (operation.current === attempt) { busy.current = false; setWorking(false) }
    }
  }

  function close() {
    focusAfterClose.current = true
    setChoices([])
    setFailure(null)
    setMessage(null)
    release()
    setOpening(false)
    setLive(false)
    setWorking(false)
    setCameraFailure(null)
    onNotice('errorRegion')
  }

  const locked = phase === 'signed-out' || phase === 'authenticated'
  // The same photo again only helps when the photo was not the problem.
  const again = message !== null && RETAKE.includes(message)
  const sheet = locked ? <>
    <p>{t('scanAccountHint')}</p>
    <div className="actions"><a className="button primary" href={href('account')} onClick={close}>{t(phase === 'signed-out' ? 'signInToOpen' : 'unlockToOpen')}<Icon name="arrow" /></a></div>
  </> : failure !== null ? <ScanFailurePanel failure={failure} t={t} onRetry={() => { void match(lastChosen.current) }} onClose={retake} onRefresh={() => window.location.reload()} />
    : message !== null ? <>
      <p role="alert">{t(message)}</p>
      <div className="actions">
        {again || frozen === null ? <button type="button" className="primary" onClick={retake}>{t('scanAgain')}</button> : <>
          <button type="button" className="primary" onClick={() => { void match(lastChosen.current) }}>{t('historyRetry')}</button>
          <button type="button" className="quiet" onClick={retake}>{t('scanAgain')}</button></>}
      </div>
    </> : cameraFailure !== null ? <>
      <CameraFeedback failure={cameraFailure} t={t} />
      <div className="actions">
        <button type="button" className="primary" onClick={() => { void open() }}>{t('historyRetry')}</button>
        <label className="scan-pick" title={t('addPhotos')}><Icon name="image" /><input type="file" accept="image/jpeg,image/png,image/webp" aria-label={t('addPhotos')}
          onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ''; void pick(file) }} /></label>
      </div>
    </> : !live && !opening && frozen === null ? <>
      <p>{t('scanWaiting')}</p>
      <div className="actions"><button ref={cameraButton} type="button" className="primary" onClick={() => { void open() }}>{t('useCamera')}</button></div>
    </> : null

  return <ScanStage t={t} host={host} video={live ? session.current?.preview ?? null : null} track={track} frozen={frozen} face={face} card={liftedCard} working={working}
    status={working ? t(openStatus) : live && frozen === null ? t('scanGuideHint') : null}
    canShoot={live && frozen === null} onShoot={() => { void take() }} onLeave={close}
    // ADR-020: a card with a code on the back opens by its code first, so the way there is offered before any picture is taken.
    gift={pendingServicePin && frozen === null ? <p className="scan-gift"><a href={href('gift')} aria-label={`${t('homeGiftTitle')} ${t('homeGiftAction')}`} onClick={close}>{t('homeGiftAction')}<Icon name="arrow" /></a></p> : null}
    sheet={sheet}
    chooser={choices.length >= 2 && !working ? <>
      <div className="flow-bar"><button type="button" className="flow-button" aria-label={t('back')} title={t('back')} onClick={retake}><Icon name="back" /></button></div>
      <PostcardStack choices={choices} t={t} language={language ?? store.getSnapshot().language} onChoose={(capsuleId) => { void match(capsuleId) }} />
      <button type="button" className="scan-rescan" onClick={retake}>{t('scanAgain')}</button>
    </> : null} />
}

/** Received postcards on their way to being matched against; `value` once they are ready. */
interface Preparation { readonly abort: AbortController; readonly scan: Promise<PreparedScan>; value: PreparedScan | null }
/** A postcard found without the shutter, with the picture it was found in. */
interface AutoFound { readonly picture: StillCapture; readonly result: MatchResult; readonly answer: string }
const PREPARE_RETRY_MS = 10_000
const FACE_WAIT_MS = 1_200

/** Refusals that a new picture can fix. */
const RETAKE: readonly MessageKey[] = ['noMatch', 'noMatchUnreadable', 'ambiguousMatch', 'scanRetake']



// The letter on the back of the card: receiving one always works; sending is on (owner, 23 November)
// unless the build sets VITE_SENDS_LETTER=false.
export const WEB_SENDS_LETTER = import.meta.env.VITE_SENDS_LETTER !== 'false'

/** The page's notice sits under its content, on a phone often below the tab bar: bring it to the reader. */
function bringIntoView(element: HTMLElement | null) {
  element?.scrollIntoView?.({ block: 'nearest' })
}

/** The one text field's two sides; without the letter the whole text is the note, as before. */
function sides(text: string | null): LetterSplit {
  return WEB_SENDS_LETTER ? splitLetter(text ?? '') : { front: text ?? '', letter: null }
}

/**
 * The letter sealed with a frozen layout: the text's own, or the whole text
 * when the layout prints only its start (`fitFront`, owner 13 December 2026).
 */
function letterFor(text: string | null, freeze: { note: string | null } | null): string | null {
  const split = sides(text)
  if (split.letter !== null) return split.letter
  if (!WEB_SENDS_LETTER || freeze === null || freeze.note === null || split.front === '') return null
  return freeze.note !== split.front ? split.front : null
}

/** Exported for connected browser checks; production renders it via App. */
export function Create({
  t,
  store,
  transport,
  recipient,
  camera,
  note,
  photos,
  music,
  onNotice,
  keys,
  linked = null,
  onLinkedUsed,
  photoCodec = browserPhotoCodec(document),
  imageDecode = browserImageDecode(),
  billing = null,
  goBack,
}: {
  /** The page header's arrow asks Create to go one step back first. */
  goBack?: RefObject<(() => boolean) | null>
  t: (key: MessageKey) => string
  store: SessionStore
  transport: ApiTransport
  recipient: RecipientDraft
  camera: CameraPort
  note: NoteDraft
  photos: PhotoDraft
  music: MusicDraft
  onNotice: (notice: MessageKey) => void
  /**
   * Accepted MemoryKeys for the real Send path. API-only test callers may
   * omit it: Send then reports an explicit unavailable capability instead
   * of faking upload success.
   */
  keys?: MemoryKeys
  /** Recipient from a /me or /<nick> link: looked up once, then confirmed like a typed one. */
  linked?: LinkedRecipient
  onLinkedUsed?: () => void
  /**
   * Injectable codec seam for connected tests (default: real browser
   * decoder). Production always uses the default; tests inject a gated
   * fake around the real codec or a full fake. No test bypass route.
   */
  photoCodec?: PhotoCodec
  /**
   * Injectable normalized-photo decode seam (default: real browser
   * `createImageBitmap`). Tests gate timing only; production uses the real
   * decoder. No plaintext or provider bypass.
   */
  imageDecode?: CreatorImageDecode
  /** Ordered postcards. Null keeps the attach step as it was: own card only. */
  billing?: PostcardBilling | null
}) {
  const view = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const entitlements = useEntitlements(billing)
  const [stampsOpen, setStampsOpen] = useState(false)
  // One ordered-postcard journey per Create visit; the "order delivery" tab renders it from a lazy chunk.
  const recents = useRecents(store, transport)
  const handleField = useRef<HTMLDivElement>(null)
  const [handleInUse, setHandleInUse] = useState(false)
  const ordered = useMemo(() => new OrderedPostcardState(dissolve), [])
  const orderedSnap = useSyncExternalStore(ordered.subscribe, ordered.getSnapshot, ordered.getSnapshot)
  const attachMode = billing === null ? 'own' : orderedSnap.attachMode
  const orderedInFlow = billing !== null && attachMode === 'order' && orderedSnap.active && orderedSnap.chosen !== null
  const [handle, setHandle] = useState('')
  const [busy, setBusy] = useState(false)
  const [stamp, setStamp] = useState(0)
  const [noteAtLimit, setNoteAtLimit] = useState(false)
  const [live, setLive] = useState(false)
  const [pictured, setPictured] = useState(false)
  const [cameraFailure, setCameraFailure] = useState<CameraFailure | null>(null)
  const [createStep, setCreateStep] = useState<'content' | 'composition' | 'postcard'>('content')
  // A voice or video take (or its permission prompt) is open: the step must not move on behind it.
  const [voiceActive, setVoiceActive] = useState(false)
  const [videoActive, setVideoActive] = useState(false)
  const recordingActive = voiceActive || videoActive
  const abort = useRef<AbortController | null>(null)
  const musicAbort = useRef<AbortController | null>(null)
  const musicTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [musicQuery, setMusicQuery] = useState('')
  const front = useRef(new FrontHold())
  const frontFp = useRef(new FrontFingerprintHold())
  const fpAttempt = useRef(0)
  const [fpState, setFpState] = useState<'idle' | 'working' | 'ready' | 'failed'>('idle')
  const host = useRef<HTMLDivElement>(null)
  const urls = useRef(new Map<string, string>())
  const mounted = useRef(true)
  const intake = useRef<PhotoIntake | null>(null)
  const intakeActivity = useRef(new PhotoIntakeActivity())
  const imageBridge = useRef<CreatorImageBridge | null>(null)
  const frozenRef = useRef<CreatorFreeze | null>(null)
  // Place, date and stamp for the white back; outside the freeze, read at Send.
  const [backStamp, setBackStamp] = useState<PostcardBackStamp | null>(null)
  const backStampRef = useRef<PostcardBackStamp | null>(null)
  backStampRef.current = backStamp
  const [creatorImages, setCreatorImages] = useState<CreatorComposerPhoto[] | null>(null)
  const [creatorImageState, setCreatorImageState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle')
  const measurer = useMemo(() => canvasTextMeasurer(document), [])
  const recipientHeading = useRef<HTMLHeadingElement>(null)
  const composition = useRef<HTMLDivElement>(null)
  // A still of the chosen layout, shown beside the camera so the person sees what the card will open.
  const [designUrl, setDesignUrl] = useState<string | null>(null)

  const open = view.phase !== 'signed-out' && view.phase !== 'authenticated' && view.accountId !== null
  const pending = open ? recipient.pending() : null
  const confirmed = open ? recipient.confirmed() : null
  // Voice and song drafts coexist; only the chosen kind goes into the card (W5).
  const [voice, setVoiceState] = useState<VoiceRecording | null>(null)
  const voiceRef = useRef<VoiceRecording | null>(null)
  voiceRef.current = voice
  const [soundTab, setSoundTab] = useState<SoundKind>('song')
  const [soundChoice, setSoundChoice] = useState<SoundKind>('song')
  // The content step's editors open in sheets (Android Build 63).
  const [contentSheet, setContentSheet] = useState<ContentSheet | null>(null)
  /** What the song search is doing; shown in its own sheet, which covers the page's notices. */
  const [musicStatus, setMusicStatus] = useState<MessageKey | null>(null)
  /** A recipient lookup that got no answer, for one tap to repeat. */
  const [lookupLost, setLookupLost] = useState<{ mode: 'named' | 'self'; handle: string; expectedUserId?: string | undefined } | null>(null)
  // Closing the song sheet ends its search; opening it again asks once more.
  useEffect(() => { if (contentSheet !== 'sound') stopMusicSearch() }, [contentSheet])
  // The one photo picker; the tray's empty slots open it too.
  const photoInput = useRef<HTMLInputElement>(null)
  const draftMusic = confirmed ? music.selected() : null
  const soundKind = effectiveSound(soundChoice, draftMusic !== null, voice !== null)
  const selectedMusic = soundKind === 'song' ? draftMusic : null
  const soundKindRef = useRef<SoundKind | null>(null)
  soundKindRef.current = soundKind
  const activeVoice = soundKind === 'voice' ? voice : null
  // One stable snapshot per picked song, so the composer replans only when the song changes.
  const selectedTrack = useMemo(() => (selectedMusic === null ? null : trackSnapshotOf(selectedMusic)), [selectedMusic])
  // The picked song's cover, looked for as soon as the song is picked.
  const [cover, setCover] = useState<{ trackId: string; ref: ArtworkRef; image: ImageBitmap } | null>(null)
  // The unmount cleanup needs the bitmap itself: React may never run a state updater queued there.
  const coverRef = useRef(cover)
  coverRef.current = cover
  const coverIds = coverIdsOf(selectedMusic)
  const coverTrackId = coverIds?.trackId ?? null
  const coverMbid = coverIds?.recording ?? null
  const coverRelease = coverIds?.release ?? null
  // The song whose cover is still being looked up. The step to the designs waits for it, briefly.
  const [coverPending, setCoverPending] = useState<string | null>(null)
  const coverLoading = coverTrackId !== null && coverPending === coverTrackId
  const [waitingForCover, setWaitingForCover] = useState(false)
  // A chosen design is not redrawn: a cover that comes after the choice stays aside until it is undone.
  const lateCover = useRef<{ trackId: string; ref: ArtworkRef; image: ImageBitmap } | null>(null)
  const keptCovers = useRef(new Map<string, HeldCover>())
  const dropLateCover = (): void => { lateCover.current?.image.close(); lateCover.current = null }
  useEffect(() => {
    dropLateCover()
    setCoverPending(coverTrackId !== null && coverMbid !== null ? coverTrackId : null)
    if (coverTrackId === null || coverMbid === null) {
      setCover((prev) => { prev?.image.close(); return null })
      return
    }
    const abort = new AbortController()
    void (async () => {
      const held = await resolveCover(coverMbid, abort.signal, undefined, { release: coverRelease, server: serverCovers(store, transport), kept: keptCovers.current })
      if (abort.signal.aborted) return
      if (held === null) { setCoverPending(null); return }
      try {
        const image = await createImageBitmap(new Blob([arrayBuffer(held.bytes)], { type: held.ref.mimeType }))
        if (abort.signal.aborted) image.close()
        else if (frozenRef.current !== null) lateCover.current = { trackId: coverTrackId, ref: held.ref, image }
        else setCover((prev) => { prev?.image.close(); return { trackId: coverTrackId, ref: held.ref, image } })
      } catch {
        /* an undecodable cover leaves the song as text */
      } finally {
        if (!abort.signal.aborted) setCoverPending(null)
      }
    })()
    return () => abort.abort()
  }, [coverTrackId, coverMbid, coverRelease])
  useEffect(() => () => {
    dropLateCover()
    coverRef.current?.image.close()
    voiceRef.current?.bytes.fill(0)
    videoRef.current?.bytes.fill(0)
  }, [])
  // Clear local Create media/preview state on account sign-out, lock, or recipient switch.
  const boundAccount = `${view.phase === 'keys-unlocked' ? view.accountId ?? '' : ''}:${confirmed?.userId ?? ''}`
  const prevBoundRef = useRef(boundAccount)
  useEffect(() => {
    if (prevBoundRef.current === boundAccount) return
    prevBoundRef.current = boundAccount
    voiceRef.current?.bytes.fill(0)
    voiceRef.current = null
    setVoiceState(null)
    dropVideoPoster()
    videoRef.current?.bytes.fill(0)
    videoRef.current = null
    setVideoState(null)
    setDesignUrl(null)
    dropLateCover()
    keptCovers.current.clear()
    setCover((prev) => { prev?.image.close(); return null })
  }, [boundAccount])
  // The video's first frame sits among the photos; it must not outlive the cleared video.
  function dropVideoPoster(): void {
    const held = videoRef.current
    if (held === null) return
    photos.remove(held.posterId)
    rememberPhotos()
  }
  const selectedCover = cover !== null && cover.trackId === selectedTrack?.trackId ? cover : null
  // The recorded voice note takes the song's place in the band (ADR-021); one sound per card.
  const creatorVoice = useMemo(() => (activeVoice === null ? null : { sha256Hex: activeVoice.sha256Hex, durationMs: activeVoice.durationMs, peaks: activeVoice.peaks }), [activeVoice])
  function setVoice(next: VoiceRecording | null): void {
    invalidateSend()
    // Recording a voice note keeps the picked song as a draft; the note becomes the card's sound.
    if (next !== null) setSoundChoice('voice')
    setVoiceState(next)
    setStamp((value) => value + 1)
  }
  // The video square takes one photo's place (ADR-021): its first frame joins
  // the photos as the tile it plays in, and goes with it.
  const [video, setVideoState] = useState<(VideoRecording & { posterId: string }) | null>(null)
  const videoRef = useRef<(VideoRecording & { posterId: string }) | null>(null)
  videoRef.current = video
  const creatorVideo = useMemo(() => (video === null ? null : { sha256Hex: video.sha256Hex, durationMs: video.durationMs, size: video.size, posterContentId: video.posterId }), [video])
  async function setVideo(next: VideoRecording | null): Promise<void> {
    invalidateSend()
    const previous = videoRef.current
    const drop = (held: (VideoRecording & { posterId: string }) | null) => {
      if (held === null) return
      photos.remove(held.posterId)
      rememberPhotos()
    }
    if (next === null) {
      drop(previous)
      setVideoState(null)
      videoRef.current = null
      setStamp((value) => value + 1)
      return
    }
    // The new first frame joins first; only once it is in does the old take go,
    // so a refused frame keeps the video the card had.
    const before = new Set(photos.photos().map((photo) => photo.id))
    await addPhotos([new File([next.poster], 'video-first-frame.jpg', { type: 'image/jpeg' })])
    const added = photos.photos().filter((photo) => !before.has(photo.id))
    const poster = added.find((photo) => photo.width === photo.height && photo.width === next.size) ?? added[added.length - 1]
    if (!poster) return
    drop(previous)
    const held = { ...next, posterId: poster.id }
    videoRef.current = held
    setVideoState(held)
    setStamp((value) => value + 1)
  }
  // Removing the first frame from the photos removes the video with it.
  useEffect(() => {
    if (video !== null && !photos.photos().some((photo) => photo.id === video.posterId)) {
      videoRef.current?.bytes.fill(0)
      videoRef.current = null
      setVideoState(null)
    }
  }, [video, stamp, photos])
  const bound = confirmed ? `${confirmed.userId}:${confirmed.keyBundleId}:${confirmed.directoryVersion}` : ''
  useEffect(() => {
    if (pending !== null && confirmed === null) recipientHeading.current?.focus()
  }, [pending, confirmed])
  void stamp
  // ---- T326 in-memory Send (one admitted attempt per mounted Create visit) ----
  // Epoch + capsuleId are allocated lazily ONCE per mount (a new Create visit
  // gets new values; re-renders/language changes keep them).
  const visitEpochRef = useRef<bigint | undefined>(undefined)
  if (visitEpochRef.current === undefined) visitEpochRef.current = nextCreateVisitEpoch()
  const capsuleIdRef = useRef<string | undefined>(undefined)
  if (capsuleIdRef.current === undefined) capsuleIdRef.current = crypto.randomUUID()
  const [sendPhase, setSendPhase] = useState<SendPhase>('idle')
  const [sendOutcome, setSendOutcome] = useState<SendOutcome | null>(null)
  const feedback = sendFeedback(sendOutcome)
  const sendControllerRef = useRef<SendAttemptController | null>(null)
  const sentVisit = useRef<Omit<SendVisit, 'mounted'> | null>(null)
  const sendPortsRef = useRef<SendPortsFull | null>(null)
  const sendUploadCapable = typeof (transport as { uploadBytes?: unknown }).uploadBytes === 'function'
  sendPortsRef.current = {
    session: store,
    // Type is the runtime fetchTransport object (Api+Byte+Upload); API-only
    // test callers without uploadBytes never pass the capability gate.
    keys: keys as MemoryKeys,
    transport: transport as SendPortsFull['transport'],
    recipientCurrent: () => recipient.confirmed(),
    photosCurrent: () => photos.photos(),
    noteTextCurrent: () => sides(note.accepted()).front,
    letterTextCurrent: () => letterFor(note.accepted(), frozenRef.current) ?? '',
    backStampCurrent: () => backStampRef.current,
    trackIdCurrent: () => (soundKindRef.current === 'song' ? music.selected()?.id ?? null : null),
    voiceCurrent: () => (soundKindRef.current === 'voice' ? voiceRef.current?.bytes ?? null : null),
    videoCurrent: () => videoRef.current?.bytes ?? null,
    freezeCurrent: () => frozenRef.current,
    stillCurrent: () => front.current.still(),
    fingerprintCurrent: () => frontFp.current.current(),
    mountedCurrent: () => mounted.current,
  }
  if (sendControllerRef.current === null && keys !== undefined) {
    const controller: SendAttemptController = new SendAttemptController(
      () => sendPortsRef.current as SendPortsFull,
      () => mounted.current,
      // A retired attempt that ends late says nothing about the next postcard.
      (phase) => { if (sendControllerRef.current === controller) setSendPhase(phase) },
    )
    sendControllerRef.current = controller
  }
  function intakeFence(): IntakeFence {
    const current = store.getSnapshot()
    return { owner: current.accountId, generation: current.generation,
      confirmed: recipient.confirmed(), mounted: mounted.current }
  }
  function pendingPhotoIntakes(): number {
    return intakeActivity.current.pending(intake.current, intakeFence())
  }
  const photoIntakePending = pendingPhotoIntakes() > 0
  // Render-time availability (no attempt consumed on an unready click).
  const sendReady = (() => {
    if (photoIntakePending) return false
    if (!sendUploadCapable || keys === undefined || sendPhase !== 'idle') return false
    const snap = store.getSnapshot()
    if (snap.phase !== 'keys-unlocked' || snap.accountId === null || !confirmed) return false
    if (frozenRef.current === null) return false
    if (front.current.still() === null) return false
    if (frontFp.current.current() === null) return false
    if ((selectedMusic?.id ?? null) !== (frozenRef.current.track?.trackId ?? null)) return false
    if (photos.photos().length < 3 || photos.photos().length > CREATOR_MEDIA_MAX) return false
    return true
  })()
  // The chosen design is also a ready cover ("your collage") for an ordered postcard.
  const designKey = useRef(0)
  useEffect(() => {
    designKey.current += 1
    ordered.offerOwnCollage(designUrl ? ownCollageCover(designUrl, String(designKey.current)) : null)
  }, [designUrl, ordered])
  /** One synchronous owner: any in-visit draft/attempt invalidation aborts
   * the in-flight Send and stops every subsequent publication request. */
  function invalidateSend(): void {
    sendControllerRef.current?.invalidate()
  }

  /** The next postcard: the used controller, capsule id and epoch belong to the last one. */
  function newSendVisit(): void {
    sendControllerRef.current?.abort()
    sendControllerRef.current = null
    capsuleIdRef.current = crypto.randomUUID()
    visitEpochRef.current = nextCreateVisitEpoch()
    setSendOutcome(null)
    setSendPhase('idle')
  }

  function forgetPhotos() {
    for (const url of urls.current.values()) URL.revokeObjectURL(url)
    urls.current.clear()
  }

  function rememberPhotos() {
    const live = new Set(photos.photos().map((photo) => photo.id))
    for (const [id, url] of urls.current) {
      if (live.has(id)) continue
      URL.revokeObjectURL(url)
      urls.current.delete(id)
    }
    for (const photo of photos.photos()) {
      if (urls.current.has(photo.id)) continue
      urls.current.set(photo.id, URL.createObjectURL(new Blob([arrayBuffer(photo.bytes)], { type: 'image/jpeg' })))
    }
  }

  // Owned Create mount only: the intake is bound to this draft for the visit;
  // a StrictMode remount disposes the old intake and builds a fresh one.
  // The codec comes from props (default: real browser decoder) so connected
  // checks can gate timing without touching production wiring.
  useEffect(() => {
    mounted.current = true
    const next = new PhotoIntake(new PhotoNormalizer(photoCodec), photos)
    intake.current = next
    const bridge = new CreatorImageBridge(imageDecode)
    imageBridge.current = bridge
    return () => {
      mounted.current = false
      next.dispose()
      intakeActivity.current.retire(next)
      if (intake.current === next) intake.current = null
      bridge.dispose()
      if (imageBridge.current === bridge) imageBridge.current = null
      frozenRef.current = null
      abort.current?.abort()
      abort.current = null
      recipient.cancelPending()
      musicAbort.current?.abort()
      if (musicTimer.current !== null) clearTimeout(musicTimer.current)
      fpAttempt.current += 1
      frontFp.current.clear()
      front.current.close()
      sendControllerRef.current?.abort()
      forgetPhotos()
    }
  }, [])

  useEffect(() => {
    let generation = store.getSnapshot().generation
    return store.subscribe(() => {
      const next = store.getSnapshot().generation
      if (next === generation) return
      generation = next
      if (abort.current === null) return
      abort.current.abort()
      abort.current = null
      recipient.cancelPending()
      setBusy(false)
      setStamp((value) => value + 1)
    })
  }, [store, recipient])

  useEffect(() => {
    if (bound) return
    fpAttempt.current += 1
    frontFp.current.clear()
    setFpState('idle')
    // Visit death also ends an in-flight Send (fences + best-effort abort), and
    // its result must not hold the next postcard's steps closed.
    if (sendControllerRef.current !== null && sendControllerRef.current.phase !== 'idle') newSendVisit()
    // Release a stuck busy so lock-during-work followed by unlock/reconfirm
    // can take again; the bumped attempt keeps a stale finally from clearing
    // a newer operation's busy state.
    setBusy(false)
    front.current.close()
    host.current?.replaceChildren()
    setLive(false)
    setPictured(false)
    setCameraFailure(null)
  }, [bound])

  useEffect(() => {
    if (!open) {
      forgetPhotos()
      return
    }
    const before = urls.current.size
    rememberPhotos()
    if (urls.current.size !== before) setStamp((value) => value + 1)
  }, [open])

  const accepted = confirmed ? photos.accepted() : null
  const acceptedKey = accepted ? accepted.map((photo) => `${photo.id}:${photo.contentHash}`).join(',') : ''
  const noteFits = note.fits()
  // Stable recipient tuple: a fresh object each render would re-sign the
  // composer's freeze signature and repaint in a loop.
  const composerRecipient = useMemo(
    () =>
      confirmed === null
        ? null
        : {
            userId: confirmed.userId,
            keyBundleId: confirmed.keyBundleId,
            directoryVersion: confirmed.directoryVersion,
            handle: confirmed.handle,
          },
    [confirmed],
  )

  // Normalized photos -> owner/generation/confirmed/mount-fenced decoded
  // images for the creator composer. Any stale completion is dropped and
  // its owned bitmaps closed; a new image set drops a held selection.
  useEffect(() => {
    const bridge = imageBridge.current
    frozenRef.current = null
    if (!open || confirmed === null || accepted === null || !noteFits || bridge === null) {
      // Sensitive teardown: lock / account-context loss / recipient loss /
      // over-limit note must close the published decoded plaintext now, not
      // only at component unmount. The bridge is reusable; the next accepted
      // load re-decodes from the current draft.
      bridge?.dispose()
      setCreatorImages(null)
      setCreatorImageState('idle')
      // With nothing to lay out, the layout and postcard steps have nothing
      // to show: a draft emptied under them (another account signs in, the
      // keys lock) goes back to its first step, not to a postcard with no layout.
      setCreateStep('content')
      return
    }
    let cancelled = false
    // Keep the mounted composer stable across reorder/restore loads: only
    // the very first load shows the preparing state (cached bitmaps resolve
    // without an unmount flash).
    if (creatorImages === null) setCreatorImageState('loading')
    void bridge
      .load(accepted, acceptedKey, () => ({
        owner: store.getSnapshot().accountId,
        generation: store.getSnapshot().generation,
        confirmed: recipient.confirmed(),
        mounted: mounted.current,
      }))
      .then((result) => {
        if (cancelled) return
        if (result.ok) {
          setCreatorImages(result.photos)
          setCreatorImageState('ready')
        } else {
          setCreatorImages(null)
          setCreatorImageState(result.stale ? 'idle' : 'error')
        }
      })
    return () => {
      cancelled = true
    }
  }, [acceptedKey, open, confirmed, noteFits])

  useEffect(() => {
    if (open) return
    if (musicTimer.current !== null) {
      clearTimeout(musicTimer.current)
      musicTimer.current = null
    }
    musicAbort.current?.abort()
    setMusicQuery('')
    setMusicStatus(null)
  }, [open])

  // A route departure can release a pending reply before React's passive
  // unmount cleanup. Fence this UI search in capture phase, like Scan's Back
  // cleanup; same-Create hash navigation must keep a legitimate search alive.
  useEffect(() => {
    const leave = () => { if (currentRoute() !== 'create') stopMusicSearch() }
    window.addEventListener('popstate', leave, true)
    window.addEventListener(ROUTE_CHANGE, leave, true)
    return () => {
      window.removeEventListener('popstate', leave, true)
      window.removeEventListener(ROUTE_CHANGE, leave, true)
    }
  }, [])

  function stopMusicSearch() {
    if (musicTimer.current !== null) {
      clearTimeout(musicTimer.current)
      musicTimer.current = null
    }
    musicAbort.current?.abort()
    musicAbort.current = null
  }

  function closeCamera() {
    setCameraFailure(null)
    invalidateSend()
    abort.current?.abort()
    fpAttempt.current += 1
    frontFp.current.clear()
    setFpState('idle')
    // The invalidation owner releases busy so the same mounted Create can
    // take again after close/retake; no newer attempt can be running here
    // (takes are busy-serialized), so this cannot clear a newer busy state.
    setBusy(false)
    front.current.close()
    host.current?.replaceChildren()
    setLive(false)
    setPictured(false)
  }

  function changeRecipient() {
    closeCamera()
    stopMusicSearch()
    voiceRef.current?.bytes.fill(0)
    voiceRef.current = null
    setVoiceState(null)
    dropVideoPoster()
    videoRef.current?.bytes.fill(0)
    videoRef.current = null
    setVideoState(null)
    setDesignUrl(null)
    setCover((prev) => { prev?.image.close(); return null })
    recipient.restart()
    if (sendPhase !== 'idle') newSendVisit()
    setCreateStep('content')
    setStamp((value) => value + 1)
    onNotice('errorRegion')
  }

  /** "Done" after a sent postcard: a clean draft and a fresh send attempt for the next one. */
  function finishSend() {
    closeCamera()
    stopMusicSearch()
    voiceRef.current?.bytes.fill(0)
    voiceRef.current = null
    setVoiceState(null)
    dropVideoPoster()
    videoRef.current?.bytes.fill(0)
    videoRef.current = null
    setVideoState(null)
    setDesignUrl(null)
    setCover((prev) => { prev?.image.close(); return null })
    resetCreateDraft({ recipient, note, photos, music })
    setSoundChoice('song')
    setSoundTab('song')
    forgetPhotos()
    frozenRef.current = null
    setBackStamp(null)
    newSendVisit()
    setNoteAtLimit(false)
    setCreateStep('content')
    setStamp((value) => value + 1)
    ordered.reset()
    onNotice('errorRegion')
  }

  function showAttachMode(mode: 'own' | 'order') {
    if (sendPhase !== 'idle' || busy) return
    // The camera lives in the own-card tab; a hidden tab must not keep it streaming.
    if (mode === 'order' && live) closeCamera()
    ordered.setMode(mode)
  }

  function showCreateStep(step: 'content' | 'composition' | 'postcard') {
    if (sendPhase !== 'idle' || busy) return
    if (recordingBlocksStep(recordingActive, createStep, step)) { onNotice('createFinishRecording'); return }
    // A hidden camera must not keep recording. Returning to preparation asks
    // for a fresh photograph; the identity/content/crop ownership stays intact.
    if (createStep === 'postcard' && step !== 'postcard') closeCamera()
    // Each arrival at the attach step starts on "your own card"; the sheet never opens by itself.
    if (step === 'postcard') { void OrderedTab.preload().catch(() => undefined); void preloadSend().catch(() => undefined) }
    dissolve(() => {
      if (step === 'postcard' && createStep !== 'postcard') ordered.arrive()
      setCreateStep(step)
    }, () => { recipientHeading.current?.focus({ preventScroll: true }); window.scrollTo({ top: 0, behavior: 'instant' }) })
  }

  // "Choose a design": a cover that is nearly here is worth a moment, never more than COVER_GRACE_MS.
  function chooseComposition(): void {
    if (coverLoading) setWaitingForCover(true)
    else showCreateStep('composition')
  }
  useEffect(() => {
    if (!waitingForCover) return
    if (createStep !== 'content') { setWaitingForCover(false); return }
    const go = (): void => { setWaitingForCover(false); showCreateStep('composition') }
    if (!coverLoading) { go(); return }
    const timer = setTimeout(go, COVER_GRACE_MS)
    return () => clearTimeout(timer)
  }, [waitingForCover, coverLoading, createStep])

  async function openCamera() {
    if (busy || !confirmed) return
    setCameraFailure(null)
    onNotice('errorRegion')
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setBusy(true)
    try {
      const session = await front.current.open(camera, controller.signal)
      if (controller.signal.aborted) return
      session.preview.className = 'preview'
      host.current?.replaceChildren(session.preview)
      setLive(true)
      setPictured(false)
      onNotice('errorRegion')
    } catch (error) {
      if (controller.signal.aborted || (error instanceof ScanError && error.code === 'CANCELLED')) return
      setCameraFailure({ notice: error instanceof ScanError && error.code === 'CAMERA_DENIED' ? 'cameraDenied' : 'cameraUnavailable' })
    } finally {
      if (abort.current === controller) setBusy(false)
    }
  }

  /** ONE admitted Send: capture the coherent visit synchronously at click. */
  function handleSend(): void {
    // Re-read synchronously: an earlier render/callback may still say ready
    // after a picker has queued work but before React commits its busy state.
    if (pendingPhotoIntakes() > 0) return
    const controller = sendControllerRef.current
    if (!controller || !sendReady || sendPhase !== 'idle') return
    const acceptedSides = sides(note.accepted())
    const acceptedNote = acceptedSides.front
    const freeze = frozenRef.current
    const still = front.current.still()
    const fingerprint = frontFp.current.current()
    const rec = recipient.confirmed()
    if (!freeze || !still || !fingerprint || !rec) return // unready: no attempt
    const snap = store.getSnapshot()
    const visit: Omit<SendVisit, 'mounted'> = {
      epoch: visitEpochRef.current as bigint,
      capsuleId: capsuleIdRef.current as string,
      account: snap.accountId,
      bundleId: snap.bundleId,
      generation: snap.generation,
      keysReady: snap.phase === 'keys-unlocked',
      recipient: rec,
      // Snapshot identity values; never alias the live PhotoDraft array.
      photos: photos.photos().slice(),
      noteText: acceptedNote,
      letterText: letterFor(note.accepted(), freeze) ?? '',
      backStamp: backStampRef.current,
      trackId: selectedMusic?.id ?? null,
      voice: soundKind === 'voice' ? voiceRef.current?.bytes ?? null : null,
      video: videoRef.current?.bytes ?? null,
      freeze,
      still,
      fingerprint,
    }
    if (!controller.begin(visit)) return
    sentVisit.current = visit
    runSend(controller, visit)
  }

  /** The same sealed postcard again after a lost connection; nothing is made anew. */
  function retrySend(): void {
    const controller = sendControllerRef.current
    const visit = sentVisit.current
    if (!controller || !visit || !controller.retry()) return
    setSendOutcome(null)
    runSend(controller, visit)
  }

  function runSend(controller: SendAttemptController, visit: Omit<SendVisit, 'mounted'>): void {
    // Retire the old preparation notice immediately. This caveat remains true
    // even if the visit is abandoned and the guarded completion stays silent.
    onNotice('sendWorkingHelp')
    const coherentVisit = (): boolean => sendControllerRef.current === controller &&
      sendVisitStillCurrent({ ...visit, mounted: mounted.current }, sendPortsRef.current as SendPortsFull)
    void (async () => {
      const outcome = await controller.run()
      // Guard ALL post-await UI writes (state and notice) on the FULL current
      // visit, not only on a notice-time tuple check.
      if (!coherentVisit()) return
      setSendOutcome(outcome)
      if (outcome?.kind === 'sent') haptics.stampPress()
      const resultFeedback = sendFeedback(outcome)
      if (resultFeedback) onNotice(resultFeedback.notice)
    })()
  }

  async function takeFront() {
    const snapshot = recipient.confirmed()
    if (!snapshot || busy) return
    setCameraFailure(null)
    invalidateSend()
    // Capture the full current visit BEFORE the camera await: the sender
    // tuple, session generation/phase, and the confirmed recipient identity.
    const visit = store.getSnapshot()
    // This attempt owns every state/notice mutation below; a newer attempt,
    // close, recipient change or unmount invalidates it. Stale completions
    // must not clear another attempt's busy/notice/ready state.
    const my = ++fpAttempt.current
    // A retake aborts old processing and wipes the prior wire BEFORE the take.
    frontFp.current.clear()
    setBusy(true)
    // Full current-visit recheck. The producer and holder continuations are
    // distinct Promises, so their fences cannot cover this continuation's
    // gap: recheck everything after EVERY await before ANY side effect.
    const visitOk = (still: FrontStill | null): boolean => {
      const now = store.getSnapshot()
      return now.accountId === visit.accountId
        && now.bundleId === visit.bundleId
        && now.generation === visit.generation
        && now.phase === visit.phase
        && now.phase !== 'signed-out'
        && now.phase !== 'authenticated'
        && recipient.confirmed() === snapshot
        && (still === null || front.current.still() === still)
        && mounted.current
        && fpAttempt.current === my
    }
    try {
      const shot = front.current.take(snapshot)
      haptics.shutter()
      const still = await shot
      if (!visitOk(still)) return
      setPictured(true)
      onNotice('frontHeld')
      setFpState('working')
      let fp
      try {
        fp = await frontFp.current.run(still, {
          store,
          recipient,
          hold: front.current,
          mounted: () => mounted.current,
        })
      } catch (error) {
        // Leaving-visit stale/cancel produces no misleading error or success.
        if (!visitOk(still)) return
        if (error instanceof FrontStillError && (error.code === 'stale' || error.code === 'cancelled')) return
        setFpState('failed')
        haptics.reject()
        onNotice('frontScanFailed')
        return
      }
      // Authoritative final boundary: the held fingerprint must still be the
      // value this attempt produced — a session/recipient invalidation may
      // have landed after the holder resolved but before this continuation.
      if (!visitOk(still) || frontFp.current.current() !== fp) return
      setFpState('ready')
      onNotice('frontReady')
    } catch (error) {
      // A camera failure is also an awaited outcome: recheck the full
      // current visit before any error notice, so a stale invalidation
      // cannot surface a misleading cameraUnavailable.
      if (!visitOk(null)) return
      if (error instanceof ScanError && error.code === 'CANCELLED') return
      haptics.reject()
      setCameraFailure({ notice: 'cameraUnavailable' })
    } finally {
      if (mounted.current && fpAttempt.current === my) setBusy(false)
    }
  }

  async function addPhotos(list: File[] | FileList | null) {
    if (!list || list.length === 0 || !confirmed) return
    const intakePort = intake.current
    const fence = intakeFence()
    if (!intakePort || !fence.mounted || fence.owner === null || fence.confirmed !== confirmed) return
    const work = intakeActivity.current.begin(intakePort, fence)
    const photoKey = () => photos.photos().map((photo) => `${photo.id}:${photo.contentHash}`).join(',')
    const before = photoKey()
    // Acquire before any callback/await; includes picks queued in PhotoIntake.
    invalidateSend()
    setStamp((value) => value + 1)
    onNotice('photoLoading')
    let outcome: IntakeOutcome | undefined
    let failed = false
    try {
      outcome = await intakePort.addFiles(list, intakeFence)
    } catch {
      failed = true
    } finally {
      const current = intakeActivity.current.owns(work, intake.current, intakeFence())
      // Drop a changed selection BEFORE releasing this busy lease, not in a
      // later React effect. A wholly failed/cancelled unchanged pick preserves
      // an otherwise valid freeze; it never restores an invalidated freeze.
      if (current && ((outcome?.added ?? 0) > 0 || photoKey() !== before)) frozenRef.current = null
      intakeActivity.current.finish(work)
      // An old owner/recipient/mount cannot clear a replacement's busy,
      // object URLs or notice, even after a late read rejection.
      if (current) {
        rememberPhotos()
        setStamp((value) => value + 1)
        onNotice(failed || outcome?.refused ? 'photoRejected' : pendingPhotoIntakes() > 0 ? 'photoLoading' : 'errorRegion')
      }
    }
  }

  function onMusicInput(value: string) {
    setMusicQuery(value)
    stopMusicSearch()
    setMusicStatus(null)
    const trimmed = value.trim()
    if (trimmed.length === 0 || [...trimmed].length > MUSIC_QUERY_MAX_CODE_POINTS) {
      music.nextTicket()
      setStamp((next) => next + 1)
      if (trimmed.length > 0) setMusicStatus('musicRejected')
      return
    }
    const ticket = music.nextTicket()
    setMusicStatus('musicSearching')
    setStamp((next) => next + 1)
    musicTimer.current = setTimeout(() => {
      musicTimer.current = null
      void runMusic(ticket, trimmed)
    }, MUSIC_SEARCH_DEBOUNCE_MS)
  }

  /** The same words again, at once: after a lost connection, or for a search the closed sheet stopped. */
  function repeatMusicSearch(): void {
    const query = musicQuery.trim()
    if (query.length === 0 || [...query].length > MUSIC_QUERY_MAX_CODE_POINTS) return
    stopMusicSearch()
    setMusicStatus('musicSearching')
    void runMusic(music.nextTicket(), query)
  }

  function openSoundSheet(): void {
    setContentSheet('sound')
    if (musicStatus === 'musicSearching') repeatMusicSearch()
  }

  async function runMusic(ticket: number, query: string) {
    const controller = new AbortController()
    musicAbort.current = controller
    const current = () => mounted.current && musicAbort.current === controller &&
      !controller.signal.aborted && currentRoute() === 'create'
    try {
      const outcome = await searchMusic(store, transport, query, controller.signal)
      if (!current()) return
      if (outcome.kind === 'empty') {
        music.offer(ticket, [])
        setMusicStatus(null)
        return
      }
      if (!music.offer(ticket, outcome.hits)) return
      setMusicStatus(outcome.hits.length === 0 ? 'musicNone' : null)
    } catch (error) {
      if (current()) setMusicStatus(lostRequest(error) ? 'musicUnreached' : explainFailure(error))
    } finally {
      if (current()) setStamp((next) => next + 1)
    }
  }

  function editRecipient(value: string): void {
    abort.current?.abort()
    abort.current = null
    recipient.cancelPending()
    setBusy(false)
    setLookupLost(null)
    setHandle(value)
    setStamp((next) => next + 1)
    onNotice('errorRegion')
  }

  async function lookup(mode: 'named' | 'self', selectedHandle = handle, expectedUserId?: string) {
    if (busy || !open || view.accountId === null) return
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    const ticket = recipient.nextTicket(view.accountId)
    const generation = store.getSnapshot().generation
    const current = () => mounted.current && abort.current === controller
      && !controller.signal.aborted && store.getSnapshot().generation === generation
    const settle = () => {
      abort.current = null
      setBusy(false)
      setStamp((value) => value + 1)
    }
    let found = false
    setLookupLost(null)
    setBusy(true)
    setStamp((value) => value + 1)
    try {
      const outcome = await lookupRecipient(store, transport, selectedHandle, controller.signal, mode)
      if (!current()) return
      if (outcome.kind === 'not-found') {
        onNotice('recipientNotFound')
        return
      }
      if (expectedUserId && outcome.snapshot.userId !== expectedUserId) {
        onNotice('recentChanged')
        return
      }
      found = true
      const owner = view.accountId
      // One change: the answer and the end of the wait arrive with the confirm screen.
      dissolve(() => {
        if (!current()) return
        if (recipient.offer(ticket, owner, outcome.snapshot)) onNotice('errorRegion')
        settle()
      }, () => window.scrollTo({ top: 0, behavior: 'instant' }))
    } catch (error) {
      if (current()) {
        onNotice(lostRequest(error) ? 'recipientUnreached' : explainFailure(error))
        if (lostRequest(error) || (error instanceof AuthError && error.code === 'DIRECTORY_REJECTED')) setLookupLost({ mode, handle: selectedHandle, expectedUserId })
      }
    } finally {
      if (!found && current()) settle()
    }
  }

  function writeAgain(row: { handle: string; user_id: string }): void {
    recipient.cancelPending()
    void lookup('named', row.handle, row.user_id)
  }

  // When the keyboard takes half the screen, the field moves up so the people under it stay in sight.
  useEffect(() => {
    const visible = window.visualViewport
    if (!handleInUse || !visible) return
    const before = visible.height
    const lift = () => { if (visible.height < before - 120) handleField.current?.scrollIntoView({ block: 'start', behavior: 'instant' }) }
    visible.addEventListener('resize', lift)
    return () => visible.removeEventListener('resize', lift)
  }, [handleInUse])

  // The next steps' code is here before they are.
  const isConfirmed = confirmed !== null
  useEffect(() => { if (isConfirmed) void CreatorComposer.preload().catch(() => undefined) }, [isConfirmed])

  useEffect(() => {
    if (!linked || !open || view.handle === null || busy || pending !== null || confirmed !== null) return
    onLinkedUsed?.()
    if (linked.kind === 'self') void lookup('self')
    else { setHandle(linked.handle); void lookup('named', linked.handle) }
    // lookup reads the current render; the link is consumed exactly once.
  }, [linked, open, view.handle])

  function stepBack(): boolean {
    if (!open) return false
    if (confirmed === null) {
      if (pending === null) return false
      askAnotherRecipient()
      return true
    }
    if (createStep === 'content' || sendPhase !== 'idle' || busy) return false
    if (createStep === 'postcard' && attachMode === 'order' && orderedSnap.active) {
      // A placed order has nothing to go back to: the arrow leaves it as its own button does.
      if (orderedSnap.stage === 'done') { finishSend(); return false }
      ordered.back()
      return true
    }
    showCreateStep(createStep === 'postcard' ? 'composition' : 'content')
    return true
  }
  useEffect(() => {
    if (!goBack) return
    goBack.current = stepBack
    return () => { goBack.current = null }
  })

  function askAnotherRecipient(): void {
    abort.current?.abort()
    recipient.restart()
    dissolve(() => {
      setStamp((value) => value + 1)
      onNotice('errorRegion')
    })
  }

  if (!open) {
    return (
      <section className="card create-locked">
        <header className="page-heading"><h1>{t('homeMakeTitle')}</h1><p className="page-lead">{t('homeMakeBody')}</p></header>
        {/* A /<nick> or /me link names who it is for before anything else. */}
        {linked ? <p className="linked-recipient">{t(linked.kind === 'self' ? 'createLinkedSelf' : 'createLinkedFor')}{linked.kind === 'named' ? <strong>@{linked.handle}</strong> : null}</p> : null}
        <div className="empty-state"><Icon name="key" /><p>{t('createLocked')}</p>
        <div className="actions">
          <a className="button primary" href={href('account')}>{t(view.phase === 'signed-out' ? 'signInToMake' : 'unlockToMake')}<Icon name="arrow" /></a>
        </div>
        </div>
      </section>
    )
  }

  // The first postcard needs a handle; it is picked here once, and Create goes on.
  if (view.handle === null) return <HandlePicker t={t} store={store} transport={transport} />

  const canRetry = sendPhase === 'terminal' && sendRetryable(sendOutcome)
  // The last step: photograph the front, then send. One copy for both layouts of the step.
  const photographAndSend = <>
    <section className="front-section">
      <h2>{t('createFrontTitle')}</h2><p>{t('createFrontHint')}</p>
      <div ref={host} />
      {pictured && fpState === 'idle' && sendPhase === 'idle' ? <p role="status">{t('frontHeld')}</p> : null}
      {pictured && fpState === 'working' && sendPhase === 'idle' ? <p role="status">{t('frontWorking')}</p> : null}
      {pictured && fpState === 'ready' && sendPhase === 'idle' ? <p role="status">{t('frontReady')}</p> : null}
      {pictured && fpState === 'failed' ? <p role="alert">{t('frontScanFailed')}</p> : null}
      {cameraFailure ? <CameraFeedback failure={cameraFailure} t={t} /> : null}
      <div className="actions">
        {live ? <>
          <button type="button" className="primary" disabled={busy || sendPhase !== 'idle'} onClick={() => { void takeFront() }}>{t('takePicture')}</button>
          <button type="button" disabled={busy || sendPhase !== 'idle'} onClick={closeCamera}>{t('closeCamera')}</button>
        </> : <button type="button" className="primary" disabled={busy || sendPhase !== 'idle'} onClick={() => { void openCamera() }}>{t('useCamera')}</button>}
      </div>
    </section>
      <div className="send-block">
        {sendPhase === 'idle' && !sendReady ? <p className="field-hint">{t('createSendHint')}</p> : null}
        <button
          type="button"
          data-testid="send_button"
          disabled={!sendReady}
          onClick={handleSend}
        >
          {t('sendAction')}
        </button>
        {sendPhase === 'working' ? (
          <>
            <p data-testid="send_state">{t('sendWorking')}</p>
            <p data-testid="send_help">{t('sendWorkingHelp')}</p>
          </>
        ) : feedback ? (
          <>
            <p data-testid="send_state" role={feedback.help ? 'alert' : undefined}>{t(feedback.notice)}</p>
            {feedback.help ? (
              <>
                <p data-testid="send_help">{t(feedback.help)}</p>
                {canRetry ? <button type="button" className="primary" data-testid="send_retry" onClick={retrySend}>{t('sendRetry')}</button> : null}
                {!canRetry || sendExit(feedback).target === 'history'
                  ? <a className="button" data-testid="send_exit" href={href(sendExit(feedback).target)}>{t(sendExit(feedback).label)}</a> : null}
              </>
            ) : sendOutcome?.kind === 'sent' ? (
              <>
                <p className="field-hint">{t('sendMailPaper')}</p>
                {billing !== null && capsuleIdRef.current !== undefined ? <ReplyStampCard billing={billing} sendId={capsuleIdRef.current} opensHere from={view.handle ? `@${view.handle}` : null}
                  recipient={confirmed && !confirmed.self ? `@${confirmed.handle}` : null} onEmpty={() => setStampsOpen(true)} t={t} /> : null}
                {stampsOpen && billing !== null ? <Suspense fallback={null}><PrintedCounterSheet billing={billing} t={t} language={view.language} onClose={() => setStampsOpen(false)} /></Suspense> : null}
                <button type="button" className="primary" data-testid="send_done" onClick={finishSend}>{t('sendDone')}</button>
              </>
            ) : null}
          </>
        ) : null}
      </div>
  </>

  return (
    <section className={`card create-page${confirmed ? '' : ' recipient-picker'}`} data-workspace={confirmed ? createStep : undefined}>
      {!confirmed ? <StepTrail labels={['stepRecipient', 'stepCompose', 'stepPostcard']} current={0} t={t} /> : <nav className="workspace-nav" aria-label={t('createSteps')}><div className="workspace-steps">
        {(['content', 'composition', 'postcard'] as const).map((step, index) => <button key={step} type="button" aria-current={createStep === step ? 'step' : undefined}
          disabled={sendPhase !== 'idle' || busy || recordingBlocksStep(recordingActive, createStep, step) || (step === 'composition' && (accepted === null || !noteFits || photoIntakePending || creatorImages === null)) || (step === 'postcard' && frozenRef.current === null)}
          onClick={() => showCreateStep(step)}><span aria-hidden="true">{index + 1}</span>{t(step === 'content' ? 'createContent' : step === 'composition' ? 'createComposition' : 'stepPostcard')}</button>)}
      </div></nav>}
      <div className="create-context">
      <header className="page-heading"><h1 ref={recipientHeading} tabIndex={-1}>{t(confirmed && createStep === 'postcard' && sendOutcome?.kind === 'sent' ? 'sendDoneTitle' : confirmed ? createStep === 'composition' ? 'createCompositionTitle' : createStep === 'postcard' ? 'createPostcardTitle' : 'createDetailsTitle' : pending ? 'recipientConfirmTitle' : 'recipientTitle')}</h1>
      {!confirmed || createStep === 'content' ? <p className="page-lead">{t(confirmed ? 'createDraftHint' : pending ? 'recipientOnly' : 'recipientBody')}</p> : null}</header>
      {confirmed ? <div className="draft-recipient"><RecipientLine t={t} snapshot={confirmed} held={false} /><button type="button" disabled={busy || sendPhase === 'working'} onClick={() => dissolve(changeRecipient)}>{t('recipientChange')}</button></div> : null}
      </div>
      {!confirmed && !pending ? (
        <>
        <form
          className="handle-form"
          onSubmit={(event) => {
            event.preventDefault()
            void lookup('named')
          }}
        >
          <div className="handle-field" ref={handleField}
            onFocus={() => { setHandleInUse(true); recents.load() }}
            onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setHandleInUse(false) }}>
          <label>
            {t('handleLabel')}
            <input
              value={handle}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              maxLength={32}
              onChange={(event) => editRecipient(event.target.value)}
            />
          </label>
          {handleInUse || handle.trim() !== '' ? <RecipientSuggestions recents={recents} typed={handle} t={t} disabled={busy} onSelect={writeAgain} /> : null}
          </div>
          <div className="actions">
            <button type="submit" className="primary" disabled={busy || handle.trim().length === 0}>{t(busy ? 'accountWorking' : 'lookupRecipient')}</button>
          </div>
        </form>
        {lookupLost !== null && !busy ? <div className="actions"><button type="button" data-testid="lookup_retry"
          onClick={() => { void lookup(lookupLost.mode, lookupLost.handle, lookupLost.expectedUserId) }}>{t('sendRetry')}</button></div> : null}
        <p className="choice-divider">{t('recipientDivider')}</p>
        <button type="button" className="self-choice" aria-label={t('forMyself')} disabled={busy || view.handle === null} onClick={() => { void lookup('self') }}><span><strong>{t('forMyself')}</strong>{view.handle ? <span>@{view.handle}</span> : null}<small>{t('recipientSelfHint')}</small></span><Icon name="arrow" /></button>
        </>
      ) : null}
      {/* The wait shows on the button itself; a line of its own would push the screen down and back. */}
      {!confirmed ? <p className="visually-hidden" role="status">{busy ? t('accountWorking') : ''}</p> : null}
      {!confirmed && !pending ? <RecentRecipients key={`${view.accountId}:${view.generation}`} recents={recents} t={t} disabled={busy} onSelect={writeAgain} /> : null}
      {pending && !confirmed ? (
        <div className="recipient-confirm">
        <RecipientLine t={t} snapshot={pending} held={false} />
        <div className="actions">
          <button
            type="button"
            className="primary"
            onClick={() => {
              if (recipient.pending() === null) return
              recipient.confirm()
              dissolve(() => {
                setStamp((value) => value + 1)
                onNotice('errorRegion')
              }, () => window.scrollTo({ top: 0, behavior: 'instant' }))
            }}
          >
            {t('recipientConfirm')}
          </button>
          <button
            type="button"
            onClick={askAnotherRecipient}
          >
            {t('recipientChange')}
          </button>
        </div>
        </div>
      ) : null}
      {confirmed ? (
        <>
          <div hidden={createStep !== 'content'} className="content-workspace content-builder">
          {/* Astra's card builder (Android Build 63): a tray of four frames, then the text and the sound as cards. */}
          <section className="photo-draft content-tray" aria-busy={photoIntakePending} aria-labelledby="content-tray-title">
            <div className="content-tray-head">
              <h2 id="content-tray-title">{t('contentTrayTitle')}</h2>
              <span className="content-tray-count">{photoCountLabel(t, view.language, photos.photos().length, video !== null, CREATOR_MEDIA_MAX)}</span>
            </div>
            <div className="content-slots">
              {/* The held frames are the list; the empty slots after them each open the picker. */}
              <ul className="photo-grid">
                {traySlots(photos.photos().map((photo) => photo.id), video?.posterId ?? null, CREATOR_MEDIA_MAX).flatMap((slot) => slot.kind === 'empty' ? [] : [(
                  <li key={slot.id} className={`content-slot${slot.kind === 'video' ? ' is-video' : ''}`}>
                    <img src={urls.current.get(slot.id)} alt="" />
                    {slot.kind === 'video' ? <>
                      <svg className="photo-video-mark" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d="M7 19V7H19M81 7H93V19M93 81V93H81M19 93H7V81" /></svg>
                      <button type="button" className="content-slot-open" data-testid="content-video-open" aria-haspopup="dialog" aria-label={t('contentMediaVideo')}
                        disabled={sendPhase !== 'idle'} onClick={() => setContentSheet('video')} />
                    </> : null}
                    <button type="button" className="photo-remove" aria-label={t(slot.kind === 'video' ? 'contentVideoRemove' : 'removePhoto')} title={t(slot.kind === 'video' ? 'contentVideoRemove' : 'removePhoto')}
                      onClick={() => {
                        if (slot.kind === 'video') { void setVideo(null); return }
                        invalidateSend(); photos.remove(slot.id); rememberPhotos(); setStamp((value) => value + 1)
                      }}><span aria-hidden="true">×</span></button>
                  </li>
                )])}
              </ul>
              {traySlots(photos.photos().map((photo) => photo.id), video?.posterId ?? null, CREATOR_MEDIA_MAX).flatMap((slot) => slot.kind !== 'empty' ? [] : [(
                <button key={`empty-${slot.index}`} type="button" className="content-slot is-empty content-slot-pick" data-testid={`content-slot-empty-${slot.index}`}
                  aria-label={t('addPhotos')} disabled={sendPhase === 'working' || photoIntakePending}
                  onClick={() => photoInput.current?.click()}>
                  <Icon name="image" /><span aria-hidden="true">{t('contentAddPhoto')}</span>
                </button>
              )])}
            </div>
            <div className="content-tray-actions">
              {photos.photos().length < CREATOR_MEDIA_MAX ? <label className="button photo-pick">
                <Icon name="image" />{t(photos.photos().length === 0 ? 'addPhotos' : 'addMorePhotos')}
                <input ref={photoInput} type="file" accept="image/jpeg,.jpg,.jpeg" multiple disabled={sendPhase === 'working' || photoIntakePending}
                  onChange={(event) => {
                    const list = event.target.files ? Array.from(event.target.files) : null
                    event.target.value = ''
                    void addPhotos(list)
                  }} />
              </label> : null}
              {video === null ? (
                <button type="button" data-testid="content-video-record" aria-haspopup="dialog"
                  disabled={sendPhase !== 'idle' || photoIntakePending || photos.photos().length >= CREATOR_MEDIA_MAX}
                  onClick={() => setContentSheet('video')}><Icon name="video" />{t('contentRecordVideo')}</button>
              ) : null}
            </div>
            {photos.photos().length >= CREATOR_MEDIA_MAX ? <p className="field-hint">{t('contentTrayFull')}</p> : null}
          </section>
          <div className="content-cards">
            <button type="button" className={`content-card${note.text().trim() !== '' ? ' is-filled' : ''}`} data-testid="content-text-open" aria-haspopup="dialog"
              disabled={sendPhase === 'working'} onClick={() => setContentSheet('text')}>
              <span className="content-card-mark"><Icon name="pencil" /></span>
              <span className="content-card-words">
                <strong>{t(textKind(note.text(), sides(note.text()).letter) === 'letter' ? 'contentTextLetter' : 'contentTextNote')}</strong>
                <span>{note.text().trim() === '' ? t('contentTextAdd') : textPreview(note.text())}</span>
              </span>
            </button>
            {(() => {
              const summary = soundSummary(soundKind, draftMusic !== null ? musicLine(draftMusic) : null, voice?.durationMs ?? null)
              return (
                <button type="button" className={`content-card${summary.kind !== 'none' ? ' is-filled' : ''}`} data-testid="content-sound-open" aria-haspopup="dialog"
                  disabled={sendPhase === 'working'} onClick={openSoundSheet}>
                  <span className="content-card-mark">{summary.kind === 'song' && coverLoading ? <span className="cover-wait" data-testid="cover-wait" aria-hidden="true" /> : <Icon name={summary.kind === 'voice' ? 'mic' : 'music'} />}</span>
                  <span className="content-card-words">
                    <strong>{t('createMusicTitle')}</strong>
                    <span>{summary.kind === 'song' ? summary.line : summary.kind === 'voice' ? t('contentSoundVoice').replace('{time}', voiceLength(summary.durationMs)) : t('contentSoundCaption')}</span>
                  </span>
                </button>
              )
            })()}
          </div>
          {/* Optional, and quieter than the cards above; the back of the card edits the same record. */}
          <Suspense fallback={<div className="place-date-bar" aria-hidden="true" />}>
            <PlaceDateBar stamp={backStamp} lang={view.language} disabled={sendPhase === 'working'}
              onChange={(next) => { invalidateSend(); setBackStamp(next) }} />
          </Suspense>
          {noteAtLimit ? <p className="field-hint">{t('noteTooLong')}</p> : null}
          {/* The text stays in the page while its sheet is closed, so the draft is always there. */}
            <Sheet open={contentSheet === 'text' && createStep === 'content'} title={t(textKind(note.text(), sides(note.text()).letter) === 'letter' ? 'contentTextLetter' : 'contentTextNote')} closeLabel={t('contentDone')}
              testId="content-text-sheet" onClose={() => setContentSheet(null)}>
              <label className="handle-form content-text-field">
                <span className="visually-hidden">{t('noteLabel')}</span>
                <textarea
                  value={note.text()}
                  rows={WEB_SENDS_LETTER ? 9 : 4}
                  placeholder={t('contentTextPlaceholder')}
                  disabled={sendPhase === 'working'}
                  onChange={(event) => {
                    invalidateSend()
                    setNoteAtLimit(note.edit(event.target.value))
                    setStamp((value) => value + 1)
                  }}
                />
              </label>
              <p className="field-hint content-text-side" aria-live="polite">
                {noteAtLimit ? t('noteTooLong') : t(sides(note.text()).letter !== null ? 'contentSideLetter' : 'contentSideNote')}
                {!noteAtLimit && note.charsLeft() !== null && note.chars() >= LETTER_COUNT_FROM ? ` · ${t('noteCharsLeft').replace('{n}', String(note.charsLeft()))}` : ''}
              </p>
              <div className="sheet-actions"><button type="button" className="primary" onClick={() => setContentSheet(null)}>{t('contentDone')}</button></div>
            </Sheet>
          </div>
          {contentSheet === 'video' && createStep === 'content' ? (
            <Sheet title={t('contentMediaVideo')} closeLabel={t('contentDone')} testId="content-video-sheet" onClose={() => setContentSheet(null)}>
              <VideoDraft
                video={video}
                onVideo={(next) => { void setVideo(next) }}
                photosFull={photos.photos().length >= CREATOR_MEDIA_MAX}
                disabled={sendPhase !== 'idle' || photoIntakePending}
                onActive={setVideoActive}
                autoStart
                t={t}
              />
              {!videoActive ? <div className="sheet-actions"><button type="button" className="primary" onClick={() => setContentSheet(null)}>{t('contentDone')}</button></div> : null}
            </Sheet>
          ) : null}
          <div hidden={createStep !== 'composition'} className="composition-workspace" ref={composition}>
          {accepted !== null && noteFits ? (
            creatorImageState === 'loading' ? (
              <p>{t('photoLoading')}</p>
            ) : creatorImageState === 'error' ? (
              <p role="alert">{t('createComposeFailed')}</p>
            ) : creatorImages !== null ? (
              <div className="creator-connected">
                <Suspense fallback={<p>{t('photoLoading')}</p>}>
                <CreatorComposer
                  photos={creatorImages}
                  note={sides(note.accepted()).front || null}
                  letter={sides(note.accepted()).letter}
                  text={WEB_SENDS_LETTER ? (sides(note.accepted()).letter ?? (sides(note.accepted()).front || null)) : null}
                  track={selectedTrack}
                  voice={creatorVoice}
                  video={creatorVideo}
                  cover={selectedCover}
                  recipient={composerRecipient}
                  ownerId={view.accountId ?? ''}
                  session={store}
                  lang={view.language}
                  measurer={measurer}
                  analyze
                  chooseLabel={t('createContinuePostcard')}
                  backStamp={backStamp}
                  selfAddressed={confirmed?.self ?? false}
                  onBackStampChange={(next) => { invalidateSend(); setBackStamp(next) }}
                  onFrozenChange={(frozen) => {
                    frozenRef.current = frozen
                    // Freeze readiness is owned by the child composer; make it
                    // reactive in the parent so camera-before-freeze arms Send
                    // (and any freeze drop invalidates readiness/attempt) in
                    // the same visit without extra parent state updates.
                    invalidateSend()
                    setStamp((value) => value + 1)
                    const late = lateCover.current
                    if (frozen === null && late !== null) {
                      lateCover.current = null
                      setCover((prev) => { prev?.image.close(); return late })
                    }
                    let still: string | null = null
                    try { if (frozen !== null) still = composition.current?.querySelector('canvas')?.toDataURL('image/jpeg', 0.85) ?? null } catch { still = null }
                    setDesignUrl(still)
                    if (frozen !== null) showCreateStep('postcard')
                  }}
                />
                </Suspense>
              </div>
            ) : null
          ) : null}
          <div className="workspace-next"><button type="button" className="quiet" onClick={() => showCreateStep('content')}>{t('createEditContent')}</button></div>
          </div>
          {contentSheet === 'sound' && createStep === 'content' ? (
          <Sheet title={t('createMusicTitle')} closeLabel={t('contentDone')} testId="content-sound-sheet" steady onClose={() => setContentSheet(null)}>
          <div className="music-draft">
            <div className="sound-tabs" role="tablist" aria-label={t('createMusicTitle')}>
              {(['song', 'voice'] as const).map((tab) => (
                <button key={tab} type="button" role="tab" id={`sound-tab-${tab}`} aria-controls={`sound-panel-${tab}`} aria-selected={soundTab === tab}
                  onClick={() => { setSoundTab(tab); setSoundChoice((current) => soundAfterTab(tab, draftMusic !== null, voice !== null, current)) }}>{t(tab === 'song' ? 'soundSong' : 'soundVoice')}</button>
              ))}
            </div>
            <div role="tabpanel" id="sound-panel-voice" aria-labelledby="sound-tab-voice" hidden={soundTab !== 'voice'}>
              <VoiceDraft voice={voice} onVoice={setVoice} songChosen={draftMusic !== null} disabled={sendPhase !== 'idle'} onActive={setVoiceActive} t={t} />
            </div>
            <div role="tabpanel" id="sound-panel-song" aria-labelledby="sound-tab-song" hidden={soundTab !== 'song'}>
            <label className="handle-form">
              {t('musicLabel')}
              <input
                value={musicQuery}
                autoComplete="off"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                onChange={(event) => onMusicInput(event.target.value)}
              />
            </label>
            {musicStatus === 'musicSearching' || musicStatus === 'musicNone' ? <p className="field-hint" role="status">{t(musicStatus)}</p>
              : musicStatus !== null ? <div role="alert" data-testid="music_failed"><p>{t(musicStatus)}</p>
                {musicStatus === 'musicRejected' && [...musicQuery.trim()].length > MUSIC_QUERY_MAX_CODE_POINTS ? null
                  : <button type="button" onClick={repeatMusicSearch}>{t('sendRetry')}</button>}</div> : null}
            {draftMusic ? (
              <div>
                <p>{musicLine(draftMusic)}</p>
                {coverLoading ? <p className="field-hint" role="status" data-testid="cover-loading"><span className="cover-wait" aria-hidden="true" /> {t('musicCoverLoading')}</p>
                  : selectedCover === null ? <p className="field-hint">{t('musicTextOnly')}</p> : null}
                <button type="button" onClick={() => { invalidateSend(); music.remove(); setStamp((value) => value + 1) }}>{t('musicRemove')}</button>
              </div>
            ) : null}
            <ul>
              {music.hits().filter((hit) => trackSnapshotOf(hit) !== null).map((hit) => (
                <li key={hit.id}>
                  <button
                    type="button"
                    onClick={() => {
                      invalidateSend()
                      music.select(hit.id)
                      setSoundChoice('song')
                      setStamp((value) => value + 1)
                      onNotice('errorRegion')
                    }}
                  >
                    {musicLine(hit)}
                  </button>
                </li>
              ))}
            </ul>
            </div>
            </div>
            <div className="sheet-actions"><button type="button" className="primary" disabled={voiceActive} onClick={() => setContentSheet(null)}>{t('contentDone')}</button></div>
          </Sheet>
          ) : null}
          <div hidden={createStep !== 'content'} className="workspace-next"><p className="field-hint">{t('createContentHint')}</p><button type="button" className="primary" disabled={accepted === null || !noteFits || photoIntakePending || creatorImages === null || sendPhase !== 'idle' || recordingActive || waitingForCover} aria-busy={waitingForCover} onClick={chooseComposition}>{t('createChooseComposition')}{waitingForCover ? <span className="cover-wait" aria-hidden="true" /> : <Icon name="arrow" />}</button></div>
          <div hidden={createStep !== 'postcard'} className="postcard-workspace">
          {!orderedInFlow ? <figure className={`chosen-design${designUrl ? ' is-ready' : ''}`}>
            {designUrl ? <img src={designUrl} alt="" /> : null}
            <figcaption><span>{t('createChosenDesign')}</span>
              <button type="button" className="quiet" disabled={sendPhase !== 'idle' || busy} onClick={() => showCreateStep('composition')}>{t('createBackComposition')}</button></figcaption>
          </figure> : null}
          {billing === null ? photographAndSend : <div className={`attach-step${orderedInFlow ? ' is-ordered' : ''}`} data-testid="attach_step">
            {!orderedInFlow ? <AttachModeSwitch mode={attachMode} printedBalance={entitlements?.printedBalance ?? 0} onMode={showAttachMode}
              disabled={sendPhase !== 'idle' || busy} t={t} /> : null}
            <div className="attach-panel" role="tabpanel" id="attach-panel-own" aria-labelledby="attach-tab-own" hidden={attachMode !== 'own'} data-testid="attach_panel_own">
            {photographAndSend}
            </div>
            {attachMode === 'order' && createStep === 'postcard' ? <div className="attach-panel" role="tabpanel" id="attach-panel-order" aria-labelledby="attach-tab-order" data-testid="attach_panel_order">
              <Suspense fallback={<p className="field-hint">{t('photoLoading')}</p>}>
                <OrderedTab state={ordered} billing={billing} backStamp={backStamp} senderLabel={view.handle ? `@${view.handle}` : null} recipientLabel={confirmed ? `@${confirmed.handle}` : null} t={t} language={view.language}
                  onHome={() => { finishSend(); navigate(href('home')) }} />
              </Suspense>
            </div> : null}
          </div>}
          </div>
        </>
      ) : null}
    </section>
  )
}

function RecipientLine({
  t,
  snapshot,
  held,
}: {
  t: (key: MessageKey) => string
  snapshot: RecipientSnapshot
  held: boolean
}) {
  return (
    <p className="recipient-line">
      <strong>@{snapshot.handle}</strong>
      {snapshot.self ? <span>{t('forMyself')}</span> : null}
      {held ? <span>{t('recipientHeld')}</span> : null}
    </p>
  )
}

function Account({
  store,
  keys,
  transport,
  google,
  passkeys,
  draft,
  t,
  onNotice,
  returnTo,
}: {
  store: SessionStore
  keys: MemoryKeys
  transport: ApiTransport
  google: GoogleIdentityPort
  passkeys: PasskeyPort
  draft: RegistrationDraft
  t: (key: MessageKey) => string
  onNotice: (notice: MessageKey) => void
  returnTo?: RouteName | null
}) {
  const view = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const [busy, setBusy] = useState(false)
  const [choosing, setChoosing] = useState(() => draft.hasTicket())
  const [recoveryCode, setRecoveryCode] = useState('')
  const busyRef = useRef(false)
  const primary = useRef<HTMLButtonElement>(null)
  const abort = useRef<AbortController | null>(null)
  const signedIn = view.phase !== 'signed-out'
  const unlocked = signedIn && view.phase !== 'authenticated'

  useEffect(() => {
    const leave = () => { if (currentRoute() !== 'account') cancel() }
    window.addEventListener(ROUTE_CHANGE, leave)
    window.addEventListener('popstate', leave)
    return () => {
      window.removeEventListener(ROUTE_CHANGE, leave)
      window.removeEventListener('popstate', leave)
      abort.current?.abort()
    }
  }, [])

  useEffect(() => {
    let previous = store.getSnapshot()
    return store.subscribe(() => {
      const next = store.getSnapshot()
      if (next.accountId !== previous.accountId || next.bundleId !== previous.bundleId ||
        (next.generation !== previous.generation && (next.phase === 'signed-out' || next.phase === 'authenticated'))) {
        cancel()
        setRecoveryCode('')
        setChoosing(false)
        onNotice('errorRegion')
      }
      previous = next
    })
  }, [store])

  function cancel() {
    abort.current?.abort()
    abort.current = null
    busyRef.current = false
    setBusy(false)
    primary.current?.focus()
  }

  async function run(action: (signal: AbortSignal) => Promise<MessageKey | null>) {
    if (busyRef.current) return
    busyRef.current = true
    abort.current?.abort()
    const controller = new AbortController()
    abort.current = controller
    setBusy(true)
    onNotice('errorRegion')
    try {
      const next = await action(controller.signal)
      if (!controller.signal.aborted) onNotice(next ?? 'errorRegion')
    } catch (error) {
      if (!controller.signal.aborted) onNotice(explainFailure(error))
    } finally {
      if (abort.current === controller) {
        busyRef.current = false
        setBusy(false)
      }
    }
  }

  return (
    <section className="card legacy-account">
      <h1>{t('authTitle')}</h1>
      <p>{t('authBody')}</p>
      {!signedIn ? <p>{t('accountExistingOnly')}</p> : null}
      {view.handle ? <p className="account-handle">@{view.handle}</p> : null}
      <p role="status">{t(phaseKey(view.phase))}</p>
      {signedIn && (unlocked || returnTo === 'history') && returnTo ? <div className="actions"><a className="button primary" href={href(returnTo)}>{t(returnTo === 'create' ? 'returnMake' : returnTo === 'scan' ? 'returnOpen' : 'returnHistory')}<Icon name="arrow" /></a></div> : null}
      <div className="actions">
        {signedIn ? null : (
          <GoogleButton
            ref={primary}
            label={t('continueGoogle')}
            busy={busy}
            onClick={() => {
              void run(async (signal) => {
                const outcome = await continueWithGoogle(store, transport, google, signal, draft)
                if (!signal.aborted) setChoosing(outcome.kind === 'needs-handle')
                // The inline gate is a live status; do not repeat its long copy
                // in the global alert below the whole account card.
                return outcome.kind === 'needs-handle' ? null : explainGoogle(outcome)
              })
            }}
          />
        )}
        {signedIn && !unlocked && draft.bundleId() === view.bundleId ? (
          <button
            type="button"
            className="primary"
            ref={primary}
            aria-disabled={busy}
            onClick={() => {
              void run(async (signal) => {
                const outcome = await enrollHeldIdentity(store, transport, passkeys, keys, draft, signal)
                if (outcome.kind === 'enrolled') {
                  try { if (!signal.aborted) setRecoveryCode(b64(outcome.code)) }
                  finally { outcome.code.fill(0) }
                }
                return null
              })
            }}
          >
            {t('savePasskey')}
          </button>
        ) : null}
        {signedIn && !unlocked && draft.bundleId() !== view.bundleId ? (
          <button
            type="button"
            className="primary"
            ref={primary}
            aria-disabled={busy}
            onClick={() => {
              void run((signal) => restoreSignedInAccount(store, transport, passkeys, keys, signal).then(explainRestore))
            }}
          >
            {t('openWithPasskey')}
          </button>
        ) : null}
        {unlocked ? (
          <button type="button" disabled={busy} onClick={() => store.lock()}>{t('lock')}</button>
        ) : null}
        {signedIn ? (
          <button
            type="button"
            onClick={() => {
              cancel()
              const snap = store.getSnapshot()
              const activeSecrets = store.secretsFor(snap.generation)
              if (activeSecrets) {
                void transport.request({
                  path: '/v1/auth/logout',
                  method: 'POST',
                  token: activeSecrets.accessToken,
                  body: { refresh_token: activeSecrets.refreshToken },
                }).catch(() => undefined)
              }
              draft.wipe()
              clearHeldGiftCode()
              clearPhotoAnalysisCache()
              store.signOut()
              setChoosing(false)
              setRecoveryCode('')
              onNotice('errorRegion')
            }}
          >
            {t('signOut')}
          </button>
        ) : null}
        <a href={href('home')} onClick={cancel}>{t('back')}</a>
      </div>
      {busy ? <div className="actions"><p role="status">{t('accountWorking')}</p><button type="button" onClick={cancel}>{t('accountCancel')}</button></div> : null}
      {recoveryCode ? <p className="recovery-code">{t('recoveryCodeHint')} {recoveryCode}</p> : null}
      {choosing && !signedIn ? (
        <div className="handle-form">
          <p role="status">{t('registrationPaused')}</p>
          <div className="actions">
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                cancel()
                draft.wipe()
                setChoosing(false)
                onNotice('errorRegion')
              }}
            >
              {t('cancelRegistration')}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  )
}
