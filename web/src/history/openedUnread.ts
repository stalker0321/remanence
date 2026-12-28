import { useLayoutEffect, useRef, useState } from 'react'
import type { ApiTransport } from '../auth/http'
import type { MessageKey } from '../i18n/catalog'
import { fill } from '../i18n/plural'
import type { PreferencePort } from '../preferences/language'
import type { RouteName } from '../router/route'
import type { SessionStore } from '../session/session'
import { openedEvents, type OpenedEvent } from './api'
import { markOpenedSeen, newlyOpened } from './openedSeen'

/** What the dot on the History icon says to a screen reader. */
export function openedText(events: readonly OpenedEvent[], t: (key: MessageKey) => string): string {
  if (events.length > 1) return fill(t('openedToastCount'), { n: events.length })
  const handle = events[0]?.recipientHandle
  return handle ? fill(t('openedToastBy'), { handle }) : t('openedToastSomeone')
}

const NONE: readonly OpenedEvent[] = []

/**
 * Sent postcards opened since History was last looked at. Home shows them as a
 * dot on the History icon; History shows them highlighted and, by being open,
 * makes them seen. Asks once per visit to either screen; a failure says nothing.
 */
export function useOpenedUnread({ accountId, generation, route, store, transport, preferences }: {
  accountId: string | null
  generation: number
  route: RouteName
  store: SessionStore
  transport: ApiTransport
  preferences: PreferencePort
}): readonly OpenedEvent[] {
  const [held, setHeld] = useState<{ accountId: string | null; events: readonly OpenedEvent[] }>({ accountId: null, events: NONE })
  /** The last feed read for this account: enough to clear the dot when History opens offline. */
  const feed = useRef<{ accountId: string; events: readonly OpenedEvent[] } | null>(null)
  const place = route === 'home' || route === 'history' ? route : null
  // Layout effects, so that a dot already read in History is gone before Home is painted again.
  useLayoutEffect(() => {
    if (accountId === null || place === null) return
    if (place === 'history' && feed.current?.accountId === accountId) markOpenedSeen(preferences, accountId, feed.current.events)
    const controller = new AbortController()
    openedEvents(store, transport, controller.signal).then((events) => {
      if (controller.signal.aborted) return
      const fresh = newlyOpened(preferences, accountId, events)
      feed.current = { accountId, events }
      if (place === 'history') {
        markOpenedSeen(preferences, accountId, events)
        // What Home already announced stays highlighted for this visit.
        setHeld((before) => ({ accountId, events: [...(before.accountId === accountId ? before.events : NONE).filter((old) => !fresh.some((event) => event.capsuleId === old.capsuleId)), ...fresh] }))
      } else setHeld({ accountId, events: fresh })
    }).catch(() => undefined)
    return () => {
      controller.abort()
      if (place === 'history') setHeld({ accountId: null, events: NONE })
    }
  }, [accountId, generation, place, store, transport, preferences])
  return held.accountId !== null && held.accountId === accountId ? held.events : NONE
}
