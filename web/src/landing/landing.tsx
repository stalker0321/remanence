import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent, type ReactNode, type RefObject } from 'react'
import type { Language } from '../i18n/catalog'
import { fill } from '../i18n/plural'
import { LanguageMenu } from '../ui/LanguageMenu'
import { LANDING_ENTRIES, type LandingEntry } from '../router/landingGate'
import { landingCopyNow, loadLandingCopy, type LandingCopy, type LandingStep } from './copy'
import { CONTACT_MAIL, PLAY_LISTED, PLAY_URL, PRIVACY_PATH } from './links'
import { LANDING_SPRITE } from './sprite'
import { LandingSound, remaining, SAMPLE_SECONDS } from './sound'
import riverMp4 from './media/landing-river.mp4'
import riverWebm from './media/landing-river.webm'
import './landing.css'

export interface LandingProps {
  language: Language
  onLanguage: (language: Language) => void
  /** A CTA into the app: the caller pushes the route and swaps to the app. */
  onEnter: (entry: LandingEntry) => void
}

type Face = 'living' | 'back' | 'paper'

const Icon = ({ id, className }: { id: string; className?: string }) =>
  <svg aria-hidden="true" className={className}><use href={`#lp-${id}`} /></svg>

function useMedia(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia?.(query).matches ?? false)
  useEffect(() => {
    const list = window.matchMedia?.(query)
    if (!list) return
    const update = () => setMatches(list.matches)
    update()
    list.addEventListener('change', update)
    return () => list.removeEventListener('change', update)
  }, [query])
  return matches
}

function useDocumentHidden(): boolean {
  return useSyncExternalStore((listener) => {
    document.addEventListener('visibilitychange', listener)
    return () => document.removeEventListener('visibilitychange', listener)
  }, () => document.hidden)
}

function useInView<T extends Element>(): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null)
  const [visible, setVisible] = useState(false)
  useEffect(() => {
    const node = ref.current
    if (!node || typeof IntersectionObserver === 'undefined') { setVisible(true); return }
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) setVisible(entry.isIntersecting)
    })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return [ref, visible]
}

let videoSource: string | null = null
function riverSource(video: HTMLVideoElement): string {
  videoSource ??= video.canPlayType('video/mp4; codecs="avc1.64001f"') ? riverMp4 : riverWebm
  return videoSource
}

/** A video square: the silent loop runs only while visible; a tap plays the river sound. */
function Film({ id, sound, copy, allowed }: { id: string; sound: LandingSound; copy: LandingCopy; allowed: boolean }) {
  const view = useSyncExternalStore(sound.subscribe, () => sound.view(id))
  const [ref, visible] = useInView<HTMLButtonElement>()
  const video = useRef<HTMLVideoElement>(null)
  const reduce = useMedia('(prefers-reduced-motion: reduce)')
  const hidden = useDocumentHidden()
  const present = visible && allowed && !hidden
  useEffect(() => {
    if (!present && sound.activeId() === id) sound.silence()
  }, [present, sound, id])
  useEffect(() => {
    const element = video.current
    if (!element) return
    if (present && (!reduce || view.on)) {
      if (!element.src) element.src = riverSource(element)
      if (element.paused) void element.play().catch(() => undefined)
    } else if (!element.paused) element.pause()
  }, [present, reduce, view.on])
  useEffect(() => {
    if (view.on && video.current) video.current.currentTime = 0
  }, [view.on])
  return (
    <button ref={ref} className="lp-film" type="button" aria-pressed={view.on} aria-label={view.on ? copy.mute : copy.watchWithSound}
      onClick={() => sound.toggle(id, 'film')}>
      <video ref={video} muted playsInline loop preload="none" aria-hidden="true" />
      <Icon id="finder" className="lp-finder" />
      <span className="lp-readout"><span className="lp-time">{remaining(view.elapsed)}</span><Icon id="mute" className="lp-mute" /><Icon id="sound" className="lp-sound" /></span>
    </button>
  )
}

function Voice({ id, sound, copy, allowed }: { id: string; sound: LandingSound; copy: LandingCopy; allowed: boolean }) {
  const view = useSyncExternalStore(sound.subscribe, () => sound.view(id))
  const [ref, visible] = useInView<HTMLButtonElement>()
  const hidden = useDocumentHidden()
  const present = visible && allowed && !hidden
  useEffect(() => {
    if (!present && sound.activeId() === id) sound.silence()
  }, [present, sound, id])
  const played = `${28 + 72 * Math.min(1, view.elapsed / SAMPLE_SECONDS)}%`
  return (
    <button ref={ref} className="lp-voice" type="button" aria-pressed={view.on} aria-label={view.on ? copy.pause : copy.playVoice}
      style={{ '--played': played } as CSSProperties} onClick={() => sound.toggle(id, 'voice')}>
      <span className="lp-play"><Icon id="play" className="lp-start" /><Icon id="pause" className="lp-pause" /></span>
      <span className="lp-track"><Icon id="peaks" className="lp-rest" /><Icon id="peaks" className="lp-fill" /></span>
      <span className="lp-timer">{remaining(view.elapsed)}</span>
    </button>
  )
}

/** g44 · corner-light-4-band / dusk-orchid, 360 × 640 */
function Orchid({ copy, sound, prefix, allowed, returnMark }: { copy: LandingCopy; sound: LandingSound; prefix: string; allowed: boolean; returnMark?: boolean }) {
  return <>
    <div className="lp-bars" aria-hidden="true"><i /><i /><i /><i /><i /><i /></div>
    <Film id={`${prefix}-film`} sound={sound} copy={copy} allowed={allowed} />
    <div className="lp-breakfast lp-photo" /><div className="lp-couple lp-photo" /><div className="lp-fruit lp-photo" />
    <div className="lp-short"><span>{copy.oneMoreBridge}</span>{returnMark ? <Icon id="return" /> : null}</div>
    <div className="lp-sender"><span>{copy.from}</span> @luca</div>
    <div className="lp-masthead">Remanence</div>
    <Voice id={`${prefix}-voice`} sound={sound} copy={copy} allowed={allowed} />
  </>
}

/** The real card back (collage/CardBack.tsx): frame, engraving, the postmark under the stamp, imprint. */
function BackPrint({ stamp = 'rome', ink = '#1d3962', children }: { stamp?: string; ink?: string; children?: ReactNode }) {
  return <>
    <span className="lp-frame" />
    <svg aria-hidden="true" className="lp-etching" style={{ color: ink }}><use href={`#lp-etch-${stamp}`} /></svg>
    <Icon id={`${stamp}-mark`} className="lp-cancel" /><Icon id={stamp} className="lp-stamp" />
    <span className="lp-imprint">REMANENCE</span>
    {children}
  </>
}

/** The address block of a back without a letter: four ruled lines, one thing to a line, the last left empty. */
function BackForm({ from, place }: { from: string; place: string }) {
  return (
    <span className="lp-form">
      <span className="lp-field"><small>{from}</small><span>@luca</span></span>
      <span className="lp-field"><span>{place}</span></span>
      <span className="lp-field"><span>13.06.2026</span></span>
      <span className="lp-field" />
    </span>
  )
}

function Hero({ copy, sound, actions }: { copy: LandingCopy; sound: LandingSound; actions: ReactNode }) {
  const [face, setFace] = useState<Face>('living')
  const mount = useRef<HTMLDivElement>(null)
  const tilt = useRef<HTMLDivElement>(null)
  const reduce = useMedia('(prefers-reduced-motion: reduce)')
  const lean = useRef<(x: number, y: number) => void>(() => undefined)
  const faceRef = useRef(face)
  faceRef.current = face

  const show = (next: Face) => {
    if (sound.activeId()?.startsWith('hero-')) sound.silence()
    lean.current(0, 0)
    setFace(next)
  }
  const showRef = useRef(show)
  showRef.current = show

  // The whole sheet answers a pointer with damped rotation about its centre.
  useEffect(() => {
    const box = mount.current
    const sheet = tilt.current
    if (!box || !sheet) return
    let pitch = 0, yaw = 0, goalX = 0, goalY = 0, dx = 0, dy = 0
    let frame = 0, last = 0
    let drag: { x: number; y: number } | null = null
    let suppressClick = false
    const limit = (x: number) => Math.max(-1, Math.min(1, x))
    const spring = (time: number) => {
      const dt = Math.min((time - last) / 1000, .032)
      last = time
      const friction = Math.exp(-19 * dt)
      dx = (dx + (goalX - pitch) * 210 * dt) * friction
      dy = (dy + (goalY - yaw) * 210 * dt) * friction
      pitch += dx * dt
      yaw += dy * dt
      const resting = Math.abs(goalX - pitch) + Math.abs(goalY - yaw) + Math.abs(dx) + Math.abs(dy) < .02
      if (resting) { pitch = goalX; yaw = goalY; dx = dy = 0 }
      sheet.style.transform = `rotateX(${pitch}deg) rotateY(${yaw}deg)`
      sheet.style.setProperty('--light-x', `${35 + yaw * 5}%`)
      sheet.style.setProperty('--light-y', `${18 - pitch * 7}%`)
      sheet.style.setProperty('--light', String(.07 + .009 * Math.hypot(yaw, pitch)))
      frame = resting ? 0 : requestAnimationFrame(spring)
    }
    const goTo = (x: number, y: number) => {
      goalX = x; goalY = y
      if (!frame) { last = performance.now(); frame = requestAnimationFrame(spring) }
    }
    lean.current = goTo
    const follow = (e: PointerEvent) => {
      if (reduce || !e.isPrimary || (e.pointerType === 'touch' && !drag)) return
      const rect = box.getBoundingClientRect()
      const x = limit((e.clientX - rect.left) * 2 / rect.width - 1)
      const y = limit((e.clientY - rect.top) * 2 / rect.height - 1)
      goTo(-y * (drag ? 11 : 6), x * (drag ? 15 : 8))
      if (drag && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 9) suppressClick = true
    }
    const down = (e: PointerEvent) => {
      if (!e.isPrimary || e.button !== 0) return
      suppressClick = false
      drag = { x: e.clientX, y: e.clientY }
      const target = (e.target as Element | null)?.closest?.('button') ?? box
      try { target.setPointerCapture(e.pointerId) } catch { /* pointer already gone */ }
      follow(e)
    }
    const leave = () => { if (!drag) goTo(0, 0) }
    const cancel = () => { drag = null; goTo(0, 0) }
    const up = (e: PointerEvent) => {
      if (!drag || !e.isPrimary) return
      const travel = e.clientX - drag.x
      if (Math.abs(travel) > box.clientWidth * .31 && Math.abs(e.clientY - drag.y) < Math.abs(travel)) {
        suppressClick = true
        showRef.current(faceRef.current === 'paper' ? 'living' : 'paper')
      }
      drag = null
      goTo(0, 0)
    }
    const swallow = (e: globalThis.MouseEvent) => {
      if (suppressClick && e.detail) { e.stopPropagation(); e.preventDefault(); suppressClick = false }
    }
    const click = (e: globalThis.MouseEvent) => {
      if (!(e.target as Element | null)?.closest?.('button')) showRef.current(faceRef.current === 'back' ? 'living' : 'back')
    }
    box.addEventListener('pointerdown', down)
    box.addEventListener('pointermove', follow)
    box.addEventListener('pointerleave', leave)
    box.addEventListener('pointercancel', cancel)
    box.addEventListener('pointerup', up)
    box.addEventListener('click', swallow, true)
    box.addEventListener('click', click)
    goTo(0, 0)
    return () => {
      cancelAnimationFrame(frame)
      lean.current = () => undefined
      box.removeEventListener('pointerdown', down)
      box.removeEventListener('pointermove', follow)
      box.removeEventListener('pointerleave', leave)
      box.removeEventListener('pointercancel', cancel)
      box.removeEventListener('pointerup', up)
      box.removeEventListener('click', swallow, true)
      box.removeEventListener('click', click)
    }
  }, [reduce])

  const living = face === 'living'
  return (
    <section className="lp-hero lp-bounds" aria-labelledby="lp-headline">
      <div className="lp-intro">
        <Icon id="waves" className="lp-waves" />
        <h1 id="lp-headline"><span>{copy.headlineA}</span><em>{copy.headlineB}</em></h1>
        <p>{copy.description}</p>
      </div>

      <div className="lp-experience">
        <div className="lp-stage" data-face={face}>
          <button className="lp-under lp-stock" type="button" aria-label={copy.readLetter} inert={!living} onClick={() => show('back')}>
            <BackPrint><BackForm from={copy.from} place={copy.rome} /></BackPrint>
          </button>
          <div className="lp-mount" ref={mount}>
            <div className="lp-tilt" ref={tilt}>
              <div className="lp-turntable">
                <div className="lp-edge lp-edge-l" /><div className="lp-edge lp-edge-r" />
                <div className="lp-edge lp-edge-t" /><div className="lp-edge lp-edge-b" />
                <div className="lp-face lp-front">
                  <div className="lp-plate lp-orchid" inert={!living}>
                    <Orchid copy={copy} sound={sound} prefix="hero" allowed={living} returnMark />
                  </div>
                  <button className="lp-paper" type="button" aria-label={copy.bringToLife} inert={face !== 'paper'} onClick={() => show('living')}>
                    <span className="lp-print" />
                  </button>
                  <div className="lp-crease" />
                </div>
                <div className="lp-face lp-back lp-stock" inert={face !== 'back'}>
                  <BackPrint>
                    <div className="lp-letter">{copy.letter.map((line) => <p key={line}>{line}</p>)}</div>
                    <div className="lp-signature"><small>{copy.from}</small> <span>@luca</span></div>
                  </BackPrint>
                </div>
              </div>
            </div>
          </div>
        </div>
        <div className="lp-controls">
          <button type="button" className="lp-flip" aria-pressed={face === 'back'} onClick={() => show(face === 'back' ? 'living' : 'back')}>
            <Icon id="turn" /><span>{copy.flip}</span>
          </button>
          <button type="button" className="lp-peek" aria-pressed={face === 'paper'} onClick={() => show(face === 'paper' ? 'living' : 'paper')}>
            <span className="lp-swatch" aria-hidden="true" />
            <span>{copy.paper}</span><span>{copy.alive}</span>
          </button>
        </div>
      </div>
      {actions}
    </section>
  )
}

/** [stamp, accent, ink]: the app's own stamps, engravings and palettes. */
const CITIES = [
  ['rome', '#305d99', '#1d3962'], ['paris', '#842d47', '#501e32'],
  ['kyoto', '#8a5a18', '#583912'], ['venice', '#3d6a4e', '#243f2e'],
] as const

function Collection({ copy, sound }: { copy: LandingCopy; sound: LandingSound }) {
  const rail = useRef<HTMLDivElement>(null)
  const sampler = useRef<HTMLButtonElement>(null)
  const [city, setCity] = useState(0)
  const [stops, setStops] = useState<number[]>([])
  const [current, setCurrent] = useState(0)
  const reduce = useMedia('(prefers-reduced-motion: reduce)')

  // Snap points stay aligned when several prints are visible at once.
  useLayoutEffect(() => {
    const node = rail.current
    if (!node) return
    let positions: number[] = []
    const mark = () => {
      const delta = (pos: number) => Math.abs(pos - node.scrollLeft)
      const nearest = positions.reduce((best, pos) => delta(pos) < delta(best) ? pos : best, 0)
      setCurrent(Math.max(0, positions.indexOf(nearest)))
    }
    const measure = () => {
      const max = node.scrollWidth - node.clientWidth
      const left = node.getBoundingClientRect().left
      const mids = Array.from(node.children, (card) => {
        const mid = card.getBoundingClientRect().left - left + node.scrollLeft + (card as HTMLElement).offsetWidth / 2
        return Math.max(0, Math.min(max, Math.round(mid - node.clientWidth / 2)))
      })
      positions = max < 2 ? [] : [...new Set(mids)]
      setStops(positions)
      mark()
    }
    node.addEventListener('scroll', mark, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(node)
    measure()
    return () => { node.removeEventListener('scroll', mark); observer?.disconnect() }
  }, [])

  const [stamp, accent, ink] = CITIES[city]!
  const name = copy.cities[city]!
  const restamp = () => {
    setCity((city + 1) % CITIES.length)
    const art = sampler.current?.querySelector('.lp-stamp')
    if (!reduce && art && typeof art.animate === 'function') {
      art.animate([{ transform: 'translateY(-6%) rotate(-4deg)', opacity: .6 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'ease-out' })
    }
  }
  const [lacquer, butter, orchid, cinema] = copy.styleNames
  return (
    <section className="lp-collection" aria-labelledby="lp-styles">
      <h2 id="lp-styles"><span>{copy.stylesA}</span> <em>{copy.stylesB}</em></h2>
      <div className="lp-rail" ref={rail} tabIndex={0} role="group" aria-label={copy.collection}>
        {/* g38 · monolith-cut / lacquer-cut */}
        <article className="lp-plate lp-lacquer" aria-label={lacquer}>
          <div className="lp-couple lp-photo" /><div className="lp-fruit lp-photo" />
          <Film id="lacquer-film" sound={sound} copy={copy} allowed />
          <div className="lp-masthead">REMANENCE</div>
          <div className="lp-short">{copy.firstMorning}</div>
          <div className="lp-sender"><span>{copy.from}</span> @luca</div>
          <Voice id="lacquer-voice" sound={sound} copy={copy} allowed />
        </article>
        {/* g36 · salon-four / sunlit-travertine */}
        <article className="lp-plate lp-butter" aria-label={butter}>
          <div className="lp-masthead">Remanence</div>
          <div className="lp-amalfi lp-photo" /><div className="lp-breakfast lp-photo" /><div className="lp-fruit lp-photo" /><div className="lp-arena lp-photo" />
          <div className="lp-short">{copy.littleSun}</div>
          <div className="lp-sender"><span>{copy.from}</span> @luca</div>
        </article>
        {/* g44 · corner-light-4-band / dusk-orchid */}
        <article className="lp-plate lp-orchid" aria-label={orchid}>
          <Orchid copy={copy} sound={sound} prefix="orchid" allowed />
        </article>
        {/* g33 · coast-silent / porto-petrol */}
        <article className="lp-plate lp-cinema" aria-label={cinema}>
          <div className="lp-masthead">Remanence</div>
          <div className="lp-sender"><span>{copy.from}</span> @luca</div>
          <div className="lp-still lp-photo" /><div className="lp-couple lp-photo" /><div className="lp-amalfi lp-photo" />
          <div className="lp-short">{copy.romeToSea}</div>
        </article>
        <button ref={sampler} className="lp-sampler lp-stock" type="button" aria-live="polite" aria-label={`${name}. ${copy.changeStamp}`}
          style={{ '--cancel': accent } as CSSProperties} onClick={restamp}>
          <BackPrint stamp={stamp} ink={ink}><BackForm from={copy.from} place={name} /></BackPrint>
        </button>
      </div>
      <div className="lp-index">
        {stops.map((pos, i) => (
          <button key={pos} type="button" aria-current={i === current} aria-label={fill(copy.position, { index: i + 1, total: stops.length })}
            onClick={() => rail.current?.scrollTo({ left: pos })} />
        ))}
      </div>
      <button type="button" className="lp-restamp" onClick={() => {
        sampler.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest', inline: 'center' })
        restamp()
      }}>
        <Icon id="turn" /><span>{copy.changeStamp}</span><span className="lp-now">· {name}</span>
      </button>
    </section>
  )
}

function Step({ number, step, scene, children }: { number: string; step: LandingStep; scene: string; children: ReactNode }) {
  return (
    <li>
      <div className={`lp-vignette lp-${scene}`} aria-hidden="true"><div className="lp-scene">{children}</div></div>
      <div className="lp-step"><span aria-hidden="true">{number}</span><h3>{step.title}</h3><p>{step.text}</p></div>
    </li>
  )
}

/** Plain left clicks go through the app swap; new-tab clicks follow the real href. */
function entryClick(entry: LandingEntry, onEnter: (entry: LandingEntry) => void) {
  return (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    onEnter(entry)
  }
}

/** The words on screen, with their language. A new choice keeps the old words until its own have arrived. */
function useLandingCopy(language: Language): { language: Language; copy: LandingCopy } {
  const now = landingCopyNow(language)
  const [shown, setShown] = useState(() => ({ language, copy: now ?? landingCopyNow('en')! }))
  useEffect(() => {
    let current = true
    void loadLandingCopy(language).then((copy) => { if (current) setShown({ language, copy }) })
    return () => { current = false }
  }, [language])
  return now ? { language, copy: now } : shown
}

export function Landing({ language: chosen, onLanguage, onEnter }: LandingProps) {
  const { language, copy } = useLandingCopy(chosen)
  const [sound] = useState(() => new LandingSound())
  useEffect(() => () => sound.dispose(), [sound])

  useEffect(() => {
    document.documentElement.dataset.remanenceBoot = 'ready'
  }, [])
  useEffect(() => {
    document.title = copy.title
    let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]')
    const before = meta?.content
    if (!meta) {
      meta = document.createElement('meta')
      meta.name = 'description'
      document.head.append(meta)
    }
    meta.content = copy.description
    return () => {
      document.title = 'Remanence'
      if (before === undefined) meta.remove()
      else meta.content = before
    }
  }, [copy])

  const toTop = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    window.scrollTo({ top: 0, behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }
  const cta = (entry: LandingEntry, kind: 'primary' | 'secondary', icon: string, label: string) => (
    <a className={`lp-cta lp-${kind}`} href={LANDING_ENTRIES[entry]} onClick={entryClick(entry, onEnter)}>
      <Icon id={icon} /><span>{label}</span>
    </a>
  )
  const play = (label: string) => (
    <a className="lp-cta lp-primary" href={PLAY_URL} rel="noopener"><Icon id="play-store" /><span>{label}</span></a>
  )

  return (
    <div className="lp" lang={language}>
      <svg xmlns="http://www.w3.org/2000/svg" width="0" height="0" className="lp-library" aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: LANDING_SPRITE }} />
      <div className="lp-opening">
        <div className="lp-sun" aria-hidden="true"><svg><use href="#lp-shade" /></svg><svg><use href="#lp-shade" /></svg></div>
        <header className="lp-bounds">
          <a className="lp-wordmark" href="/" aria-label={copy.home} onClick={toTop}><Icon id="brand" />Remanence</a>
          <div className="lp-languages"><LanguageMenu language={language} onSelect={onLanguage} label={copy.languageGroup} compact /></div>
          <a className="lp-sign-in" href={LANDING_ENTRIES.signIn} onClick={entryClick('signIn', onEnter)}>{copy.signIn}</a>
        </header>
        <Hero copy={copy} sound={sound} actions={
          <div className="lp-actions">
            {PLAY_LISTED ? play(copy.getOnPlay) : cta('create', 'primary', 'make', copy.makePostcard)}
            {cta('scan', 'secondary', 'scan', copy.gotPostcard)}
          </div>
        } />
      </div>

      <main>
        <section className="lp-how lp-bounds" aria-labelledby="lp-how">
          <h2 id="lp-how"><span>{copy.howA}</span> <em>{copy.howB}</em></h2>
          <ol>
            <Step number="01" step={copy.steps[0]} scene="choose">
              <i className="lp-souvenir lp-italia" /><i className="lp-souvenir lp-roma" />
            </Step>
            <Step number="02" step={copy.steps[1]} scene="add">
              <div className="lp-stationery lp-stock"><Icon id="rome" className="lp-stamp" /><Icon id="rome-mark" className="lp-cancel" /><i /></div>
              <i className="lp-snapshot" />
              <i className="lp-mini-voice"><svg><use href="#lp-play" /></svg><svg><use href="#lp-peaks" /></svg></i>
            </Step>
            {/* The paper picture, and the same place moving on the phone held over it. */}
            <Step number="03" step={copy.steps[2]} scene="arrive">
              <i className="lp-souvenir lp-roma" />
              <div className="lp-phone"><i className="lp-mini-film"><svg><use href="#lp-finder" /></svg></i><i className="lp-snapshot" /><i className="lp-mini-voice"><svg><use href="#lp-play" /></svg><svg><use href="#lp-peaks" /></svg></i></div>
            </Step>
          </ol>
        </section>

        <Collection copy={copy} sound={sound} />

        <section className="lp-closing" aria-labelledby="lp-close">
          <div className="lp-farewell">
          <Icon id="waves" className="lp-waves" />
          <h2 id="lp-close">{copy.closing}</h2>
          <div className="lp-actions">
            {PLAY_LISTED ? play('Google Play') : cta('create', 'primary', 'make', copy.makePostcard)}
            {PLAY_LISTED ? cta('create', 'secondary', 'browser', copy.openWebApp) : cta('code', 'secondary', 'code', copy.haveCode)}
          </div>
          </div>
          <div className="lp-keepsakes" aria-hidden="true"><i className="lp-souvenir lp-italia" /><i className="lp-souvenir lp-roma" /></div>
        </section>
      </main>
      <footer className="lp-bounds">
        <div>
          <a href="/" onClick={toTop}>remanence.to</a><span>·</span>
          <a href={PRIVACY_PATH}>{copy.privacy}</a><span>·</span>
          <a href={CONTACT_MAIL}>{copy.contact}</a>
          {PLAY_LISTED ? <><span>·</span><a href={LANDING_ENTRIES.code} onClick={entryClick('code', onEnter)}>{copy.haveCode}</a></> : null}
        </div>
        <p>{copy.inBrowser}</p>
      </footer>
    </div>
  )
}

export { loadLandingCopy }
export default Landing
