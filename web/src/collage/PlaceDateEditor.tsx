import { useEffect, useId, useRef, useState } from 'react'
import { PLACE_MAX_CHARS, dateIsoValid, placeValid, todayIso, type PostcardBackStamp } from './postcardBackStamp'
import { cityById, localName, matchCity, searchCities, type Lang } from './postcardStamps'
import { haptics } from '../ui/haptics'

export interface PlaceDateCopy {
  title: string
  place: string
  placeHint: string
  suggestions: string
  ownPlace: (place: string) => string
  date: string
  today: string
  pickDate: string
  reset: string
  done: string
  cancel: string
}

/**
 * "Place and date": one field that finds a curated city (in any of its
 * spellings) or keeps whatever the sender typed as their own place, and a date
 * that starts at today. Done writes the stamp; reset clears it, so the back
 * shows the Remanence postmark again. The stamp picture itself is chosen by
 * tapping the stamp on the card, never here.
 */
export function PlaceDateEditor({ stamp, lang, copy, onDone, onCancel, today = todayIso() }: {
  stamp: PostcardBackStamp | null
  lang: Lang
  copy: PlaceDateCopy
  onDone: (stamp: PostcardBackStamp | null) => void
  onCancel: () => void
  today?: string
}) {
  const id = useId()
  const field = useRef<HTMLInputElement>(null)
  const initialCity = cityById(stamp?.cityId)
  const [query, setQuery] = useState(stamp?.place ?? (initialCity ? localName(initialCity.names, lang) : ''))
  const [dateIso, setDateIso] = useState(stamp?.dateIso ?? today)
  const [picking, setPicking] = useState(stamp?.dateIso !== undefined && stamp?.dateIso !== null && stamp.dateIso !== today)
  const trimmed = query.trim()
  const matched = matchCity(trimmed)
  const results = searchCities(trimmed).slice(0, 8)
  const own = trimmed !== '' && matched === null && placeValid(trimmed)

  useEffect(() => { field.current?.focus({ preventScroll: true }) }, [])

  function finish(): void {
    const city = matchCity(trimmed)
    const place = city === null && trimmed !== '' ? [...trimmed].slice(0, PLACE_MAX_CHARS).join('').trim() : null
    const date = dateIsoValid(dateIso) ? dateIso : today
    // Another city starts at its first stamp; the same city keeps the one tapped to.
    const variant = (city?.id ?? null) === (stamp?.cityId ?? null) ? stamp?.variant ?? 0 : 0
    onDone({ cityId: city?.id ?? null, place: place !== null && placeValid(place) ? place : null, dateIso: date, variant })
  }

  return (
    <div className="place-date" role="dialog" aria-modal="false" aria-labelledby={`${id}-title`} data-testid="place-date-editor"
      onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onCancel() } }}>
      <div className="place-date-head">
        <h3 id={`${id}-title`}>{copy.title}</h3>
        <button type="button" className="place-date-close" aria-label={copy.cancel} data-testid="place-date-cancel" onClick={onCancel}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>
        </button>
      </div>
      <label htmlFor={`${id}-place`}>{copy.place}</label>
      <input id={`${id}-place`} ref={field} value={query} maxLength={PLACE_MAX_CHARS} autoComplete="off" spellCheck={false}
        placeholder={copy.placeHint} data-testid="place-date-input"
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); finish() } }} />
      {/* Cities are suggested only for what is being typed, never as a ready-made list to pick from. */}
      {trimmed !== '' && matched === null && results.length > 0 ? (
        <div className="place-date-cities" role="group" aria-label={copy.suggestions}>
          {results.map((city) => (
            <button key={city.id} type="button" data-city={city.id}
              onClick={() => { haptics.tick(); setQuery(localName(city.names, lang)) }}>{localName(city.names, lang)}</button>
          ))}
        </div>
      ) : null}
      {own ? <p className="place-date-own" data-testid="place-date-own">{copy.ownPlace(trimmed)}</p> : null}
      <p className="place-date-legend">{copy.date}</p>
      <div className="place-date-when">
        <button type="button" aria-pressed={!picking && dateIso === today} data-testid="place-date-today"
          onClick={() => { if (dateIso !== today) haptics.tick(); setDateIso(today); setPicking(false) }}>{copy.today}</button>
        <button type="button" aria-pressed={picking} aria-expanded={picking} onClick={() => setPicking(true)}>{copy.pickDate}</button>
        {picking ? (
          <input type="date" aria-label={copy.pickDate} value={dateIso} min="1900-01-01" max="2199-12-31" data-testid="place-date-date"
            onChange={(event) => { if (dateIsoValid(event.target.value) && event.target.value !== dateIso) { haptics.tick(); setDateIso(event.target.value) } }} />
        ) : null}
      </div>
      <div className="place-date-actions">
        <button type="button" className="quiet" data-testid="place-date-reset" onClick={() => onDone(null)}>{copy.reset}</button>
        <button type="button" className="primary" data-testid="place-date-done" onClick={finish}>{copy.done}</button>
      </div>
    </div>
  )
}
