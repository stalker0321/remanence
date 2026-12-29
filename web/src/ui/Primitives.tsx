import type { Ref } from 'react'
import { GOOGLE_SLOT } from '../auth/googleBrowser'
import type { MessageKey } from '../i18n/catalog'

export type IconName = 'arrow' | 'key' | 'scan' | 'postcard' | 'back' | 'check' | 'history' | 'settings' | 'home' | 'close' | 'download' | 'previous' | 'next' | 'flip'
  | 'image' | 'video' | 'music' | 'mic' | 'share' | 'place' | 'date' | 'plus' | 'pencil'

export function Icon({ name }: { name: IconName }) {
  return <svg className="ui-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
    {name === 'arrow' ? <path d="M4 12h16m-6-6 6 6-6 6" /> : null}
    {name === 'back' ? <path d="M20 12H4m6-6-6 6 6 6" /> : null}
    {name === 'close' ? <path d="M6 6l12 12M18 6 6 18" /> : null}
    {name === 'download' ? <path d="M12 4v11m-5-5 5 5 5-5M5 20h14" /> : null}
    {name === 'previous' ? <path d="m15 5-7 7 7 7" /> : null}
    {name === 'next' ? <path d="m9 5 7 7-7 7" /> : null}
    {name === 'flip' ? <><path d="M4.27 9.93A8 8 0 0 1 18.93 8M19.73 14.07A8 8 0 0 1 5.07 16" /><path d="M20.02 3.94 18.93 8l-4.06-1.09M3.98 20.06 5.07 16l4.06 1.09" /></> : null}
    {name === 'key' ? <><circle cx="8" cy="9" r="4" /><path d="m11 12 9 9m-4-4 3-3m-6 0 3-3" /></> : null}
    {name === 'scan' ? <><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" /><rect x="7" y="7" width="10" height="10" rx="1" /><path d="m7 15 3-3 3 3 2-2 2 2" /></> : null}
    {name === 'postcard' ? <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M12 8v8m3-7h4m-4 4h4M5 15l2-3 3 3" /></> : null}
    {name === 'check' ? <path d="m5 12 4 4L19 6" /> : null}
    {name === 'home' ? <path d="M4 11 12 4l8 7v9h-5v-6H9v6H4z" /> : null}
    {name === 'history' ? <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></> : null}
    {/* Astra's content glyphs (Android `ContentGlyph`), drawn as they are. */}
    {name === 'image' ? <path d="M6 3.5h12q3 0 3 3v11q0 3-3 3H6q-3 0-3-3v-11q0-3 3-3ZM3 17l5-5 4 4 3-3 6 6M16 7a1.6 1.6 0 1 0 .01 3.2A1.6 1.6 0 0 0 16 7" /> : null}
    {name === 'video' ? <path d="M5 5.5h8q2.5 0 2.5 2.5v8q0 2.5-2.5 2.5H5q-2.5 0-2.5-2.5V8q0-2.5 2.5-2.5Zm10.5 5L21.5 7v10l-6-3.5" /> : null}
    {name === 'music' ? <path d="M9 17V6l11-3v11M9 9l11-3M9 17a3.5 2.7-15 1 1-7 1.6A3.5 2.7-15 1 1 9 17m11-3a3.5 2.7-15 1 1-7 1.6A3.5 2.7-15 1 1 20 14" /> : null}
    {name === 'mic' ? <path d="M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10v1a7 7 0 0 0 14 0v-1M12 18v4m-3 0h6" /> : null}
    {name === 'share' ? <path d="M12 3v12m-4.5-7.5L12 3l4.5 4.5M5 12v6q0 2 2 2h10q2 0 2-2v-6" /> : null}
    {name === 'place' ? <><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21Z" /><circle cx="12" cy="9.5" r="2.5" /></> : null}
    {name === 'date' ? <path d="M7 5h10q3 0 3 3v9q0 3-3 3H7q-3 0-3-3V8q0-3 3-3ZM4 10h16M8 3v4m8-4v4" /> : null}
    {name === 'plus' ? <path d="M12 5v14M5 12h14" /> : null}
    {name === 'pencil' ? <path d="m4 20 1-4L16 5l3 3L8 19ZM14 7l3 3" /> : null}
    {name === 'settings' ? <><path d="M4 7h10m4 0h2M4 17h4m4 0h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></> : null}
  </svg>
}

/** Presentation of existing state only. It never advances a controller. */
export function StepTrail({ labels, current, t }: { labels: readonly MessageKey[]; current: number; t: (key: MessageKey) => string }) {
  return <ol className="step-trail">{labels.map((label, index) => <li key={label} aria-current={index === current ? 'step' : undefined} data-complete={index < current || undefined}>
    <span className="step-number" aria-hidden="true">{index < current ? <Icon name="check" /> : index + 1}</span><span>{t(label)}</span>
  </li>)}</ol>
}

/**
 * Google's own sign-in button: white, grey outline, the four-colour G and
 * Google's approved wording. The brand rules allow no restyling into the
 * app's own buttons.
 *
 * It asks to continue; then Google draws its real button in the slot, which
 * takes this one's place (CSS) for as long as the slot is filled.
 */
export function GoogleButton({ label, busy, onClick, className, ref }: { label: string; busy?: boolean; onClick: () => void; className?: string; ref?: Ref<HTMLButtonElement> }) {
  return <><div className="google-slot" tabIndex={-1} {...{ [GOOGLE_SLOT]: '' }} /><button ref={ref} type="button" className={`google-button${className ? ` ${className}` : ''}`} aria-disabled={busy} onClick={onClick}>
    <svg className="google-g" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
    <span>{label}</span>
  </button></>
}
