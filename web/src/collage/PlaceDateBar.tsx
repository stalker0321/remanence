import { useRef, useState } from 'react'
import { PlaceDateEditor } from './PlaceDateEditor'
import { composerCopy } from './composerCopy'
import type { PostcardBackStamp } from './postcardBackStamp'
import { backFace } from './postcardStamps'
import { translate } from '../i18n/translate'
import type { Language } from '../i18n/catalog'
import { Icon } from '../ui/Primitives'
import './creatorComposer.css'

/** What the bar says: the chosen city and date, or null where nothing was chosen. */
export function placeDateWords(stamp: PostcardBackStamp | null, lang: Language): { city: string | null; date: string | null } {
  const face = backFace(stamp, lang, null)
  return { city: face.place, date: face.date === '' ? null : face.date }
}

/**
 * City and date on the content step: one quiet matte bar under the cards,
 * never required. It writes the very stamp the back prints, so both places
 * always say the same, and the layouts read the city from it. Android
 * `PlaceDateBar` is the same control.
 */
export function PlaceDateBar({ stamp, lang, disabled = false, onChange }: {
  stamp: PostcardBackStamp | null
  lang: Language
  disabled?: boolean
  onChange: (stamp: PostcardBackStamp | null) => void
}) {
  const [editing, setEditing] = useState(false)
  const bar = useRef<HTMLButtonElement>(null)
  const copy = composerCopy(lang).placeDate
  const { city, date } = placeDateWords(stamp, lang)
  const words = [city, date].filter((word): word is string => word !== null)
  function close(): void {
    setEditing(false)
    bar.current?.focus({ preventScroll: true })
  }
  return (
    <>
      <button ref={bar} type="button" className="place-date-bar" data-filled={words.length > 0 || undefined} data-testid="content-place-date"
        aria-haspopup="dialog" aria-expanded={editing} aria-label={words.length > 0 ? `${copy.title}: ${words.join(' · ')}` : copy.title}
        disabled={disabled} onClick={() => setEditing((open) => !open)}>
        <span data-set={city !== null || undefined}><Icon name="place" /><span>{city ?? translate(lang, 'contentCity')}</span></span>
        <span data-set={date !== null || undefined}><Icon name="date" /><span>{date ?? copy.date}</span></span>
      </button>
      {editing && !disabled ? (
        <PlaceDateEditor stamp={stamp} lang={lang} copy={copy} onCancel={close}
          onDone={(next) => { onChange(next); close() }} />
      ) : null}
    </>
  )
}
