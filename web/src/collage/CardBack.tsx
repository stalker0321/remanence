import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { css } from './paint'
import type { Scene, SceneText } from './prepare'
import type { PostcardBackStamp } from './postcardBackStamp'
import {
  BACK_TEXT,
  STAMP_ART,
  STOCK,
  backFace,
  inkOf,
  paletteFor,
  paletteOf,
  placeLine,
  senderHandle,
  type ArtLayer,
  type BackFace,
  type Lang,
  type Palette,
  type Plate,
} from './postcardStamps'

/**
 * The back of the card. Every postcard has one: crisp white cardstock with a
 * hairline frame, a colour stamp and a wavy postmark top right, inked in the
 * front style's palette. With a letter (ADR-021 §2) the back holds the whole
 * text under that header; without one it is Composition A: the sender and the
 * place and date upright over a quiet engraving of the city, or over the large
 * Remanence mark (V4) for every other place. The front keeps the start of a
 * letter and a small turn mark at its end. Android `PostcardBack` is the same
 * card; nothing here is drawn into the sealed front.
 */

/** The mark's square in canvas px; `backed` when it sits over the end of a full line. */
export interface LetterMarkPlace {
  x: number
  y: number
  size: number
  backed: boolean
}

/**
 * The layouts leave 7 to 17 px between their elements, so the mark has no
 * room of its own: it lives inside the note region, right after the last
 * word. When the last line is full it takes the end of that line on a patch
 * of paper. Android's `letterMarkPlace` is the same rule.
 */
export function letterMarkPlace(note: SceneText): LetterMarkPlace {
  const region = note.region
  const size = Math.min(18, Math.max(12, Math.round(note.size * 1.1)))
  const gap = Math.max(4, Math.round(note.size * 0.3))
  const rows = note.noteLayout?.lines.filter((row) => row.text !== '') ?? []
  const last = rows.length > 0 ? rows[rows.length - 1]! : null
  const right = region.x + region.width
  const lineEnd = last === null ? right : region.x + last.width
  const baseline = last === null ? region.y + note.size : last.baseline
  const backed = lineEnd + gap + size > right
  const x = backed ? right - size : lineEnd + gap
  const centre = baseline - note.size * 0.3
  const y = Math.min(Math.max(centre - size / 2, region.y), Math.max(region.y, region.y + region.height - size))
  return { x, y, size, backed }
}

/**
 * The colour the note is written on. Some layouts lay the note on a plane of
 * their own (a mount, a printed panel), painted over the paper; the last such
 * plane under the middle of the note is its ground. Android's `noteGround` is
 * the same rule.
 */
export function noteGround(scene: Scene): number {
  const region = scene.note?.region
  if (!region) return scene.paper
  const x = region.x + region.width / 2
  const y = region.y + region.height / 2
  let ground = scene.paper
  for (const decor of scene.decor) {
    const plane = decor.region
    if (x >= plane.x && x < plane.x + plane.width && y >= plane.y && y < plane.y + plane.height) ground = decor.background
  }
  return ground
}

/** The whole note turns the card; the mark at its end says so. */
export function LetterMark({ scene, label, onTurn }: { scene: Scene; label: string; onTurn: () => void }) {
  const note = scene.note
  if (note === null) return null
  const region = note.region
  const place = letterMarkPlace(note)
  const hit: CSSProperties = {
    left: `${(region.x / scene.canvasWidth) * 100}%`,
    top: `${(region.y / scene.canvasHeight) * 100}%`,
    width: `${(region.width / scene.canvasWidth) * 100}%`,
    height: `${(region.height / scene.canvasHeight) * 100}%`,
    color: css(note.color),
  }
  const mark: CSSProperties = {
    left: `${((place.x - region.x) / region.width) * 100}%`,
    top: `${((place.y - region.y) / region.height) * 100}%`,
    width: `${(place.size / region.width) * 100}%`,
    height: `${(place.size / region.height) * 100}%`,
    background: place.backed ? css(noteGround(scene)) : undefined,
    boxShadow: place.backed ? `-0.9cqw 0 0.9cqw 0.5cqw ${css(noteGround(scene))}` : undefined,
  }
  return (
    <button type="button" className="letter-mark" style={hit} aria-label={label} title={label} onClick={onTurn}>
      <svg style={mark} viewBox="0 0 24 24" aria-hidden="true">
        <path d="M2.5 18a9 9 0 0 1 18 0" />
        <path d="M15.5 14l5 4 3-5.5" />
      </svg>
    </button>
  )
}

/**
 * The letter's type steps, in card widths (cqw): a longer letter is set
 * smaller, as a hand writes smaller towards the edge of a card (owner,
 * 13 December 2026). The sender's 600 characters fit at 4 in most faces;
 * 3.6 is the reserve for paragraphs and the wider faces. Android
 * `PostcardBack.LETTER_STEPS` is the same.
 */
export const LETTER_STEPS: readonly number[] = [5, 4.5, 4, 3.6]

/** The engraving's line tone (the V4 mark at nine tenths of it); Android `PostcardBack.PLATE_TONE` is the same. */
export const PLATE_TONE = 0.08
export const PLATE_MARK_TONE = 0.072

/** The largest step at which the letter fits its box; the smallest when none does (the box then scrolls). */
function useLetterStep(text: string | null): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement | null>(null)
  const steps = LETTER_STEPS
  const [step, setStep] = useState(steps[0]!)
  useLayoutEffect(() => {
    const box = ref.current
    if (box === null || text === null) return
    let chosen = steps[steps.length - 1]!
    for (const size of steps) {
      box.style.fontSize = `${size}cqw`
      if (box.scrollHeight <= box.clientHeight + 1) { chosen = size; break }
    }
    box.style.fontSize = `${chosen}cqw`
    setStep(chosen)
  }, [text, steps])
  return [ref, step]
}

/** A horizontal swipe of at least 48 px that is clearly sideways turns the card over (owner, 12 December 2026). */
export function isFlipSwipe(dx: number, dy: number): boolean {
  return Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.5
}

/** Pointer handlers that call [onSwipe] for a sideways swipe across the card, either way. */
export function swipeFlip(onSwipe: () => void) {
  let start: { x: number; y: number; id: number } | null = null
  return {
    onPointerDown: (event: { clientX: number; clientY: number; pointerId: number }) => {
      start = { x: event.clientX, y: event.clientY, id: event.pointerId }
    },
    onPointerUp: (event: { clientX: number; clientY: number; pointerId: number }) => {
      if (start !== null && start.id === event.pointerId && isFlipSwipe(event.clientX - start.x, event.clientY - start.y)) onSwipe()
      start = null
    },
    onPointerCancel: () => { start = null },
  }
}

/** The reader's copy for the back; the creator adds the two taps. */
export interface BackCopy {
  title: string
  from: string
  /** In the sender's place on a card to oneself. */
  self: string
  stamp: (name: string, index: number, count: number) => string
  /** The postmark as a button, in the creator only. */
  postmark?: string
}

/** The front's paints, from which the back takes its palette. */
export function frontColors(scene: Scene): number[] {
  return [scene.paper, scene.ink, scene.sound, scene.soundInk, scene.note?.color ?? 0, ...scene.decor.map((plane) => plane.background)]
}

export function CardBack({ scene, letter, stamp, lang, copy, onStampTap, onPostmarkTap, selfAddressed = false }: {
  scene: Scene
  letter: string | null
  stamp: PostcardBackStamp | null | undefined
  lang: Lang
  copy: BackCopy
  /** Creator only: a tap on the stamp shows its next print. */
  onStampTap?: () => void
  /** Creator only: a tap on the postmark opens the place and date. */
  onPostmarkTap?: () => void
  /** Sent to oneself: "to myself" in the sender's place, never "from @me". */
  selfAddressed?: boolean
}) {
  const face = backFace(stamp, lang)
  const palette = paletteOf(paletteFor(frontColors(scene)))
  const handle = senderHandle(scene.provenance)
  const where = placeLine(face)
  const rule = `color-mix(in srgb, ${palette.accent} 35%, transparent)`
  const stampLabel = copy.stamp(face.art.names[lang], face.variant + 1, face.count)
  const style: CSSProperties = { background: STOCK, color: BACK_TEXT }
  const [letterBox, letterStep] = useLetterStep(letter)
  return (
    <section className="card-back" data-layout={letter ? 'letter' : 'composition-a'} data-plate={face.engraving ? face.city!.id : 'remanence'}
      style={style} aria-label={copy.title}>
      <div className="card-back-frame" style={{ borderColor: rule }} aria-hidden="true"><span style={{ borderColor: rule }} /></div>
      {/* Every back carries its plate in one place, letter or not, at one quiet tone (owner, 13 December 2026). */}
      {face.engraving
        ? <Engraving plate={face.engraving} ink={palette.ink} className="card-back-plate card-back-engraving" tone={PLATE_TONE} />
        : <Engraving plate={STAMP_ART.mark} ink="#323536" depth="#212322" className="card-back-plate card-back-mark" tone={PLATE_MARK_TONE} mark />}
      {onStampTap ? (
        <button type="button" className="card-back-stamp" aria-label={stampLabel} title={stampLabel} onClick={onStampTap}>
          <StampPrint face={face} palette={palette} />
        </button>
      ) : (
        <div className="card-back-stamp" role="img" aria-label={stampLabel}><StampPrint face={face} palette={palette} /></div>
      )}
      {onPostmarkTap ? (
        <button type="button" className="card-back-post" aria-label={copy.postmark} title={copy.postmark} onClick={onPostmarkTap}
          style={{ color: palette.accent }}>
          <Postmark face={face} />
        </button>
      ) : (
        <div className="card-back-post" aria-hidden="true" style={{ color: palette.accent }}><Postmark face={face} /></div>
      )}
      {letter !== null ? (
        <>
          <div className="card-back-text" tabIndex={0} ref={letterBox} data-step={letterStep} style={{
            fontSize: `${letterStep}cqw`,
            // Every letter is set in the italic serif, the card's handwriting, whatever the front's face.
            fontFamily: 'StudySerif, serif',
            fontStyle: 'italic',
          }}>{letter}</div>
          {selfAddressed ? <p className="card-back-sender"><span>{copy.self}</span></p>
            : handle !== null ? (
              <p className="card-back-sender"><small style={{ color: palette.accent }}>{copy.from}</small> <span>{handle}</span></p>
            ) : null}
        </>
      ) : (
        <div className="card-back-form">
          {selfAddressed ? (
            <p className="card-back-field" style={{ ['--rule' as string]: rule }}><small /> <span>{copy.self}</span></p>
          ) : handle !== null ? (
            <p className="card-back-field" style={{ ['--rule' as string]: rule }}><small style={{ color: palette.accent }}>{copy.from}</small> <span>{handle}</span></p>
          ) : null}
          {where !== null ? <p className="card-back-field card-back-where" style={{ ['--rule' as string]: rule }}><span>{where}</span></p> : null}
        </div>
      )}
      <div className="card-back-imprint" aria-hidden="true" style={{ color: `color-mix(in srgb, ${STOCK} 61%, ${palette.accent})` }}>REMANENCE</div>
    </section>
  )
}

function transform(layer: ArtLayer): string | undefined {
  return layer.t ? `matrix(${layer.t.join(' ')})` : undefined
}

function Layers({ layers, palette }: { layers: readonly ArtLayer[]; palette: Palette }) {
  return <>{layers.map((layer, index) => (
    <path key={index} d={layer.d} transform={transform(layer)}
      fill={layer.fill ? inkOf(palette, layer.fill) : 'none'}
      stroke={layer.stroke ? inkOf(palette, layer.stroke) : undefined}
      strokeWidth={layer.stroke ? layer.w ?? 1 : undefined}
      strokeLinejoin={layer.stroke ? 'round' : undefined}
      opacity={layer.o} />
  ))}</>
}

/** One small colour print in its perforated frame, the study's 90 x 108 stamp. */
export function StampPrint({ face, palette }: { face: BackFace; palette: Palette }) {
  const id = useId().replace(/:/g, '')
  const frame = STAMP_ART.frame
  const [wx, wy, ww, wh] = frame.window as [number, number, number, number]
  return (
    <svg viewBox={`0 0 ${frame.width} ${frame.height}`} aria-hidden="true" data-motif={face.art.motif}>
      <defs><clipPath id={`${id}-w`}><rect width={ww} height={wh} /></clipPath></defs>
      <path d={frame.edge} fill="#fffefa" stroke="#1b2c450d" strokeWidth={0.7} />
      <rect x={4.3} y={4.3} width={81.4} height={99.4} fill="none" stroke={palette.accent} strokeOpacity={0.53} strokeWidth={0.6} />
      <g transform={`translate(${wx} ${wy})`}>
        <g clipPath={`url(#${id}-w)`}>
          <Layers layers={face.art.layers} palette={palette} />
          <path d={frame.screen} stroke={palette.ink} strokeWidth={0.55} opacity={0.3} fill="none" />
        </g>
        <rect width={ww} height={wh} fill="none" stroke={palette.ink} strokeWidth={0.85} />
      </g>
      <g fill={palette.ink} fontFamily="StudySerif, serif" fontWeight={700}>
        <text x={7.5} y={93.8} fontSize={stampTitleSize(face.stampTitle)} letterSpacing={0.6}>{face.stampTitle}</text>
        <text x={82.5} y={93.8} textAnchor="end" fill={palette.accent} fontSize={8.5}>{face.stampValue}</text>
      </g>
      <text x={7.5} y={100} fill={palette.ink} fontFamily="StudySans, sans-serif" letterSpacing={0.65} fontSize={4.15}>{face.stampLine}</text>
    </svg>
  )
}

/**
 * The stamp's name gives way to its value: 9.5 up to six letters, then 8, then
 * 6.8; from ten letters it shrinks with its length (MONTPELLIER, PALMA DE
 * MALLORCA), never below 3.6. Android `PostcardBack.stampTitleSize` is the same rule.
 */
export function stampTitleSize(title: string): number {
  const length = [...title].length
  if (length <= 6) return 9.5
  if (length <= 8) return 8
  if (length <= 9) return 6.8
  return Math.max(3.6, Math.round((64 / length) * 10) / 10)
}

/**
 * The postmark's top line shrinks to its ring; very long places end in an
 * ellipsis. Android `PostcardBack.inscriptionSize` is the same rule.
 */
export function inscriptionSize(text: string): { text: string; size: number; tracking: number } {
  const chars = [...text]
  const clipped = chars.length > 22 ? `${chars.slice(0, 21).join('').trimEnd()}…` : text
  const length = [...clipped].length
  if (length <= 5) return { text: clipped, size: 12, tracking: 1.7 }
  if (length <= 6) return { text: clipped, size: 11, tracking: 1.7 }
  if (length <= 8) return { text: clipped, size: 9.5, tracking: 1.2 }
  return { text: clipped, size: Math.max(5.2, Math.min(8.4, 70 / (length * 0.7))), tracking: 0.5 }
}

/** The round cancel with its five waves, in the front's accent. */
export function Postmark({ face }: { face: BackFace }) {
  const id = useId().replace(/:/g, '')
  const top = inscriptionSize(face.inscription)
  const post = STAMP_ART.postmark
  return (
    <svg viewBox={`0 0 ${post.width} ${post.height}`} aria-hidden="true">
      <defs>
        <filter id={`${id}-tooth`} x="-4%" y="-5%" width="108%" height="110%" colorInterpolationFilters="sRGB">
          <feTurbulence baseFrequency=".67" numOctaves={2} seed={3} type="fractalNoise" result="fibers" />
          <feColorMatrix in="fibers" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -2.35 0 0 0 2.06" result="grain" />
          <feComposite in="SourceGraphic" in2="grain" operator="in" result="ink" />
          <feDisplacementMap in="ink" in2="fibers" xChannelSelector="R" yChannelSelector="G" scale={1.25} />
        </filter>
      </defs>
      <g filter={`url(#${id}-tooth)`}>
        <g fill="none" stroke="currentColor">
          <path d={post.waves} strokeWidth={1.42} opacity={0.88} />
          <circle cx={46} cy={50} r={44} strokeWidth={2.15} />
          <circle cx={46} cy={50} r={39.5} strokeWidth={0.86} />
          <path d="M8 39H84M8 61H84" strokeWidth={1.15} />
        </g>
        <g textAnchor="middle" fill="currentColor" fontFamily="StudySans, sans-serif">
          <text x={46} y={31.7} letterSpacing={top.tracking} fontSize={top.size} fontWeight={700}>{top.text}</text>
          {face.date !== '' ? <text x={46} y={54} letterSpacing={1} fontSize={11.4}>{face.date}</text> : null}
          {face.nation !== '' ? (
            <text x={46} y={75.6} fontSize={face.nation.length > 6 ? 7.3 : 8.6} letterSpacing={face.nation.length > 6 ? 1 : 1.75}>{face.nation}</text>
          ) : null}
        </g>
      </g>
    </svg>
  )
}

/**
 * A blind-pressed plate: the same strokes three times, a white lip below, a
 * shadow above, the line itself at the given tone (about a tenth of ink).
 */
function Engraving({ plate, ink, depth = '#34393e', tone, className, mark = false }: {
  plate: Plate
  ink: string
  depth?: string
  tone: number
  className: string
  mark?: boolean
}) {
  const unit = mark ? 1.06 : 1
  const pass = (color: string, opacity: number, dy: number, key: string) => (
    <g key={key} transform={`translate(0 ${dy})`} stroke={color} opacity={opacity} fill="none"
      strokeLinecap="round" strokeLinejoin={mark ? 'miter' : 'round'}>
      {plate.layers.map((layer, index) => (
        <path key={index} d={layer.d} transform={transform(layer)} strokeWidth={layer.w ?? 1.75} />
      ))}
    </g>
  )
  return (
    <svg className={className} viewBox={`0 0 ${plate.width} ${plate.height}`} aria-hidden="true" data-tone={tone}>
      {pass('#ffffff', 1, 0.95 * unit, 'light')}
      {pass(depth, tone * (mark ? 0.49 : 0.54), -0.64 * unit, 'depth')}
      {pass(ink, tone, 0, 'line')}
    </svg>
  )
}

