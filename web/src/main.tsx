import { StrictMode, useEffect, useLayoutEffect, useState, useSyncExternalStore, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryKeys } from './auth/memoryKeys'
import { PresentationMemory } from './collage/memory'
import { MusicDraft } from './create/music'
import { NoteDraft } from './create/note'
import { LETTER_MAX_UTF8_BYTES } from './collage/wire'
import { LETTER_MAX_CHARS } from './create/letter'
import { PhotoDraft } from './create/photos'
import { RecipientDraft } from './create/recipient'
import { readLanguage, type PreferencePort } from './preferences/language'
import { chooseLanguage } from './preferences/chooseLanguage'
import { loadLanguage } from './i18n/catalog'
import { safePreferences } from './preferences/safeStorage'
import { SessionStore } from './session/session'
import { App, WEB_SENDS_LETTER } from './ui/App'
import { startShell } from './pwa/shell'
import { loadDeploymentConfig, type DeploymentConfig } from './deployment/config'
import { deploymentPorts } from './deployment/ports'
import { verifyDeploymentWorker } from './deployment/worker'
import { fetchTransport } from './auth/http'
import { hasSavedDeviceSession, keepDeviceSession } from './session/device'
import { enterApp, initialSurface, landingCandidate, surfaceAfterPop, withLandingMarker, type EntryUrl, type Surface } from './router/landingGate'
import type { LandingProps } from './landing/landing'
import './design/tokens.css'

const preferences: PreferencePort = safePreferences(() => window.localStorage)

const language = readLanguage(preferences, navigator.languages ?? [navigator.language])
document.documentElement.lang = language
const languageLoad = loadLanguage(language)
const store = new SessionStore(language)
const keys = new MemoryKeys()
keys.attach(store)
const memory = new PresentationMemory()
memory.attach(store)
const recipient = new RecipientDraft()
recipient.attach(store)
// With the letter on, the one text field holds the whole letter; the layout takes its start.
const note = new NoteDraft(WEB_SENDS_LETTER ? LETTER_MAX_UTF8_BYTES : undefined, WEB_SENDS_LETTER ? LETTER_MAX_CHARS : undefined)
note.attach(store)
const photos = new PhotoDraft()
photos.attach(store)
const music = new MusicDraft()
music.attach(store)

const root = document.getElementById('root')
if (!root) throw new Error('ROOT_MISSING')
if (import.meta.env.PROD) startShell(import.meta.env.BASE_URL)

// The public landing is for cold visitors on the bare root in a browser tab.
// Installed apps and deep links never fetch it; a device with a saved sign-in
// is checked locally first, so signed-in users never download it either.
const base = import.meta.env.BASE_URL
const entryUrl = (): EntryUrl => ({ pathname: location.pathname, search: location.search, hash: location.hash })
type LandingView = ComponentType<LandingProps>
const landingLoad: Promise<LandingView | null> = landingCandidate(entryUrl(), window, base)
  ? hasSavedDeviceSession().then((saved) => saved ? null : // src/landing/landing.tsx is emitted as the lazy `assets/landing-*` chunk the worker never precaches.
    import('./landing/landing').then(async (module) => { await module.loadLandingCopy(language); return module.Landing }, () => null))
  : Promise.resolve(null)
const signedIn = () => store.getSnapshot().phase !== 'signed-out'

const reactRoot = createRoot(root)
function ConfiguredApplication({ config, controller, Landing, initial }: {
  config: DeploymentConfig | null
  controller: ServiceWorker | null
  Landing: LandingView | null
  initial: Surface
}) {
  const [surface, setSurface] = useState<Surface>(initial)
  const view = useSyncExternalStore(store.subscribe, store.getSnapshot)
  useLayoutEffect(() => {
    // Mark the root entry the landing owns, so Back from the app returns to it.
    if (initial === 'landing') history.replaceState(withLandingMarker(history.state), '')
  }, [initial])
  useEffect(() => {
    if (!Landing) return
    const onPop = () => setSurface(surfaceAfterPop(entryUrl(), history.state, signedIn(), base))
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [Landing])
  const [unavailable, setUnavailable] = useState(config === null)
  useEffect(() => {
    if (config === null) return
    const recover = () => {
      if (navigator.onLine !== false && (navigator.serviceWorker?.controller ?? null) === controller) {
        setUnavailable(false)
      }
    }
    window.addEventListener('online', recover)
    return () => window.removeEventListener('online', recover)
  }, [config, controller])
  const [ports] = useState(() => deploymentPorts(config,
    () => navigator.onLine !== false && (navigator.serviceWorker?.controller ?? null) === controller,
    () => setUnavailable(true), document))
  if (surface === 'landing' && Landing) {
    return <Landing language={view.language} onLanguage={(next) => { void chooseLanguage(preferences, store, next) }} onEnter={(entry) => {
      setSurface(enterApp(entry, history))
      window.scrollTo(0, 0)
    }} />
  }
  return <App store={store} preferences={preferences} keys={keys} memory={memory} recipient={recipient} note={note} photos={photos} music={music} deploymentUnavailable={unavailable} {...ports} />
}
async function start() {
  let config: DeploymentConfig | null = null
  const controller = navigator.serviceWorker?.controller ?? null
  try {
    // Verify a controlling worker before asking it for live deployment config.
    await verifyDeploymentWorker(import.meta.env.BASE_URL, location.origin, controller)
    config = await loadDeploymentConfig(new URL(`${import.meta.env.BASE_URL}app-config.json`, location.origin), location.origin, window.isSecureContext)
    if ((navigator.serviceWorker?.controller ?? null) !== controller) config = null
  } catch { /* Offline/unverified/mismatched: full static UI, no API/provider selection. */ }
  // Like the app: this device stays signed in until sign-out.
  if (config && 'apiOrigin' in config) await keepDeviceSession(store, keys, fetchTransport(config.apiOrigin)).catch(() => undefined)
  const Landing = await landingLoad
  // The copy could not be fetched: the interface is English, and says so to screen readers.
  if (!await languageLoad) {
    store.setLanguage('en')
    document.documentElement.lang = 'en'
  }
  const initial = Landing ? initialSurface(entryUrl(), window, signedIn(), base) : 'app'
  reactRoot.render(<StrictMode><ConfiguredApplication config={config} controller={controller} Landing={Landing} initial={initial} /></StrictMode>)
}
void start()
