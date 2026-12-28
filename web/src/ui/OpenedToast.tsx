import { useEffect, useState } from 'react'
import type { ApiTransport } from '../auth/http'
import { openedEvents, type OpenedEvent } from '../history/api'
import { takeNewlyOpened } from '../history/openedSeen'
import type { MessageKey } from '../i18n/catalog'
import { fill } from '../i18n/plural'
import type { PreferencePort } from '../preferences/language'
import { href } from '../router/route'
import type { SessionStore } from '../session/session'
import { Icon } from './Primitives'

const SHOWN_MS = 6000
/** Matches `opened-toast-out` in tokens.css. */
const FADE_MS = 400

export function openedText(events: readonly OpenedEvent[], t: (key: MessageKey) => string): string {
  if (events.length > 1) return fill(t('openedToastCount'), { n: events.length })
  const handle = events[0]?.recipientHandle
  return handle ? fill(t('openedToastBy'), { handle }) : t('openedToastSomeone')
}

/** Home's quiet note that sent postcards were opened. Asks once per visit to Home; a failure says nothing. */
export function OpenedToast({ accountId, store, transport, preferences, t }: {
  accountId: string
  store: SessionStore
  transport: ApiTransport
  preferences: PreferencePort
  t: (key: MessageKey) => string
}) {
  const { generation } = store.getSnapshot()
  const [events, setEvents] = useState<OpenedEvent[]>([])
  const [leaving, setLeaving] = useState(false)
  // Being read or reached by keyboard: it does not leave from under the person.
  const [held, setHeld] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    openedEvents(store, transport, controller.signal).then((rows) => {
      if (controller.signal.aborted) return
      const fresh = takeNewlyOpened(preferences, accountId, rows)
      if (fresh.length > 0) { setLeaving(false); setEvents(fresh) }
    }).catch(() => undefined)
    return () => controller.abort()
  }, [accountId, generation, store, transport, preferences])
  useEffect(() => {
    if (events.length === 0 || (held && !leaving)) return
    const timer = setTimeout(() => { if (leaving) { setEvents([]); setHeld(false) } else setLeaving(true) }, leaving ? FADE_MS : SHOWN_MS)
    return () => clearTimeout(timer)
  }, [events, held, leaving])
  return <div className="opened-toast-region" role="status">
    {events.length > 0 ? <OpenedCard text={openedText(events, t)} close={t('closeSheet')} leaving={leaving} onHold={setHeld} onClose={() => setLeaving(true)} /> : null}
  </div>
}

export function OpenedCard({ text, close, leaving, onHold, onClose }: { text: string; close: string; leaving: boolean; onHold: (held: boolean) => void; onClose: () => void }) {
  return <div className="opened-toast" data-leaving={leaving || undefined}
    onPointerEnter={(event) => { if (event.pointerType === 'mouse') onHold(true) }} onPointerLeave={() => onHold(false)}
    onFocus={() => onHold(true)} onBlur={() => onHold(false)}>
    <a href={href('history')}>
      <svg className="opened-toast-mark" viewBox="0 0 44 28" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" aria-hidden="true" focusable="false">
        <circle cx="14" cy="14" r="11.5" /><circle cx="14" cy="14" r="7.5" /><path d="m10.5 14 2.5 2.5 4.5-5M28 8q3.5-3 7 0t7 0M29 14q3.25-3 6.5 0t6.5 0M28 20q3.5-3 7 0t7 0" />
      </svg>
      <span>{text}</span>
    </a>
    <button type="button" className="quiet" aria-label={close} onClick={onClose}><Icon name="close" /></button>
  </div>
}
