import type { ReactNode } from 'react'

/*
 * The drawn postcards of the quiet screens (nothing found, nothing sent yet, a
 * postcard that would not open), the same drawings as Android `PostcardArt`.
 * All decorative: the words beside them say everything.
 */

function Art({ name, viewBox, children }: { name: string; viewBox: string; children: ReactNode }) {
  return <svg className={`postcard-art postcard-art--${name}`} viewBox={viewBox} fill="none" aria-hidden="true" focusable="false">{children}</svg>
}

/** The back of a postcard nobody has written on: a place for the stamp and three address lines. */
export function BlankPostcard() {
  return <Art name="blank" viewBox="0 0 176 132">
    <g transform="rotate(-4 88 66)">
      <rect className="art-edge" x="9" y="15" width="158" height="110" rx="8" opacity=".45" />
      <rect className="art-sheet" x="9" y="11" width="158" height="110" rx="8" />
      <rect className="art-dash" x="123" y="25" width="30" height="38" rx="2" />
      <path className="art-line" d="M88 25v82M102 79h51M102 93h51M102 107h32" />
    </g>
  </Art>
}

/** A postcard still under its veil, looking out of an open envelope: it is there, only not visible yet. */
export function VeiledPostcard() {
  return <Art name="veiled" viewBox="0 0 176 132">
    <rect className="art-edge" x="10" y="55" width="156" height="69" rx="6" />
    <g transform="rotate(-3 88 66)">
      <rect className="art-lilac" x="26" y="8" width="124" height="92" rx="6" />
      <circle className="art-paper" cx="63" cy="34" r="12" opacity=".8" />
      <path className="art-hills" d="M26 66C60 40 88 74 150 48V94q0 6-6 6H32q-6 0-6-6Z" />
      <rect className="art-sheet" x="26" y="8" width="124" height="92" rx="6" fillOpacity=".55" />
      <rect className="art-paper" x="126" y="15" width="17" height="22" rx="2" />
      <rect className="art-accent" x="128" y="17" width="13" height="18" rx="1" opacity=".7" />
    </g>
    <path className="art-pocket" d="M10 55l78 37 78-37v63q0 6-6 6H16q-6 0-6-6Z" />
    <path className="art-line" d="M12 122l65-35M164 122 99 87" />
  </Art>
}

/** What a postmark says about a postcard: cancelled in ink on a day, still waiting for its ink, or faded. */
export type PostmarkKind = 'inked' | 'waiting' | 'faded'

/** The day and month are part of the drawing, so the same date must also stand in words beside it. */
export function Postmark({ kind, day, month }: { kind: PostmarkKind; day?: string; month?: string }) {
  return <svg className={`postmark postmark--${kind}`} viewBox="0 0 66 44" fill="none" aria-hidden="true" focusable="false">
    <g transform="rotate(-8 22 22)">
      <circle cx="22" cy="22" r="20" strokeWidth="1.25" strokeDasharray={kind === 'waiting' ? '4 3' : undefined} />
      {kind === 'waiting' ? null : <circle cx="22" cy="22" r="16.4" strokeWidth=".75" />}
      {kind === 'faded' ? <path d="M12 22h20" strokeWidth="1.25" /> : null}
      {kind === 'inked' ? <>
        <path d="M44 14q2.5-4 5 0t5 0 5 0 5 0M44 22q2.5-4 5 0t5 0 5 0 5 0M44 30q2.5-4 5 0t5 0 5 0 5 0" />
        {day ? <text x="22" y="23.5" fontSize="13">{day}</text> : null}
        {month ? <text x="22" y="32.5" fontSize="7.5" textLength={month.length > 5 ? 25 : undefined} lengthAdjust="spacingAndGlyphs">{month}</text> : null}
      </> : null}
    </g>
  </svg>
}
