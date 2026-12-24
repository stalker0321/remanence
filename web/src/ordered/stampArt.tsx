import { useMemo } from 'react'

/**
 * The remanence postage stamp, drawn once for the web (Android `StampArt.kt`):
 * a perforated paper with one ink and the logo. `LogoStamp` is the small one
 * for the counter, with its own teeth rather than a shrunken big one;
 * `BigStamp` is the engraved one in the booklet and behind a postcard.
 */

/** Perforated edge: round bites of radius `r` between `nx` × `ny` teeth. */
export function perforation(w: number, h: number, nx: number, ny: number, r: number): string {
  const px = w / nx
  const py = h / ny
  const bite = (x: number, y: number) => `A${r} ${r} 0 0 0 ${x.toFixed(2)} ${y.toFixed(2)}`
  let d = 'M0 0'
  for (let i = 1; i < nx; i++) d += `H${(px * i - r).toFixed(2)}${bite(px * i + r, 0)}`
  d += `H${w}`
  for (let i = 1; i < ny; i++) d += `V${(py * i - r).toFixed(2)}${bite(w, py * i + r)}`
  d += `V${h}`
  for (let i = nx - 1; i > 0; i--) d += `H${(px * i + r).toFixed(2)}${bite(px * i - r, h)}`
  d += 'H0'
  for (let i = ny - 1; i > 0; i--) d += `V${(py * i + r).toFixed(2)}${bite(0, py * i - r)}`
  return `${d}Z`
}

/** The logo's own paths (public/favicon.svg, android remainder_foreground.xml). */
const LOGO = 'M15,14H35V47C35,57 39,61 49,61H65V81H46C25,81 15,70 15,50V14ZM47,14H67C76,14 82,20 82,29V48H63V36C63,33 61,31 58,31H47V14Z'

function Logo({ cx, cy, width, fill }: { cx: number; cy: number; width: number; fill: string }) {
  return <path fill={fill} transform={`translate(${cx - width / 2} ${cy - width / 2}) scale(${width / 67}) translate(-15 -14)`} d={LOGO} />
}

function rosette(cx: number, cy: number, radius: number, wave: number, count: number, petals: number): string {
  let d = ''
  for (let i = 0; i < count; i++) {
    for (let t = 0; t <= 150; t++) {
      const a = t / 150 * 2 * Math.PI
      const q = radius + wave * Math.sin(petals * a + i * 2 * Math.PI / count)
      d += `${t ? 'L' : 'M'}${(cx + q * Math.cos(a)).toFixed(1)} ${(cy + q * Math.sin(a)).toFixed(1)}`
    }
    d += 'Z'
  }
  return d
}

const PAPER = '#fdfbf4'
const INK = '#535e94'
const PALE_INK = '#b4b8cf'
const LINE = '#dcd9ee'

const SMALL_EDGE = perforation(24, 32, 5, 7, 1.25)

/** One small stamp with the logo; `muted` is the counter at 0. */
export function LogoStamp({ muted = false, className }: { muted?: boolean; className?: string }) {
  return <svg className={`logo-stamp${muted ? ' is-muted' : ''}${className ? ` ${className}` : ''}`} viewBox="0 0 24 32" aria-hidden="true" focusable="false">
    <path d={SMALL_EDGE} fill={PAPER} stroke="#333951" strokeOpacity=".19" strokeWidth=".5" />
    <rect x="3.2" y="3.2" width="17.6" height="25.6" fill={muted ? PALE_INK : INK} />
    <Logo cx={12} cy={16} width={11} fill={PAPER} />
  </svg>
}

/** An empty place in the booklet. */
export function StampSlot() {
  return <svg className="stamp-slot" viewBox="0 0 24 32" aria-hidden="true" focusable="false">
    <rect x=".8" y=".8" width="22.4" height="30.4" rx="1.5" fill={PAPER} stroke="#a5a08f" strokeWidth="1" strokeDasharray="2.6 2" />
  </svg>
}

const BIG_EDGE = perforation(90, 120, 12, 16, 2.35)
let roseCache: string | null = null

/** The engraved stamp. `word` is the small word by the numeral; `reply` prints "for a reply" on a gifted one. */
export function BigStamp({ word, reply, className }: { word: string; reply?: string; className?: string }) {
  const rose = useMemo(() => (roseCache ??= rosette(45, 49, 23, 5.5, 6, 9)), [])
  return <svg className={`big-stamp${className ? ` ${className}` : ''}`} viewBox="0 0 90 120" aria-hidden="true" focusable="false">
    <path d={BIG_EDGE} fill={PAPER} />
    <rect x="6.5" y="6.5" width="77" height="107" fill={INK} />
    <rect x="8.7" y="8.7" width="72.6" height="102.6" fill="none" stroke={LINE} strokeWidth=".55" opacity=".75" />
    <path d={rose} fill="none" stroke={LINE} strokeWidth=".42" opacity=".72" />
    <circle cx="45" cy="49" r="17" fill={INK} stroke={LINE} strokeWidth=".6" />
    <Logo cx={45} cy={49} width={18} fill={PAPER} />
    <text x="45" y="16.8" textAnchor="middle" fontFamily="HoldSans" fontSize="6.4" letterSpacing=".5" fill={PAPER}>remanence</text>
    {reply ? <text x="45" y="87.5" textAnchor="middle" fontFamily="StudySerif" fontStyle="italic" fontSize={reply.length > 9 ? 12 : 14} fill="#f0bd74">{reply}</text> : null}
    <path d="M12 91.5H78" stroke={LINE} strokeWidth=".5" opacity=".75" />
    <text x="12.5" y="107.6" fontFamily="StudySerif" fontWeight="700" fontSize="19" fill={PAPER}>1</text>
    <text x="77.5" y="106.3" textAnchor="end" fontFamily="StudySerif" fontStyle="italic" fontSize="11.3" fill={PAPER}>{word}</text>
  </svg>
}
