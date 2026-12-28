import type { PreferencePort } from '../preferences/language'
import { isCanonicalUuid } from '../protocol/uuid'
import type { OpenedEvent } from './api'

const seenKey = (accountId: string) => `remanence.opened-seen.${accountId}`

function readSeen(preferences: PreferencePort, accountId: string): Set<string> | null {
  try {
    const held: unknown = JSON.parse(preferences.get(seenKey(accountId)) ?? 'null')
    return Array.isArray(held) ? new Set(held.filter((id): id is string => typeof id === 'string' && isCanonicalUuid(id))) : null
  } catch {
    return null
  }
}

/**
 * The openings this account has not looked at on this device; they stay new
 * until History is opened (`markOpenedSeen`). The first look only sets the
 * baseline: older openings stay quiet. Without working storage every look is
 * the first one, so nothing repeats.
 */
export function newlyOpened(preferences: PreferencePort, accountId: string, events: readonly OpenedEvent[]): OpenedEvent[] {
  const seen = readSeen(preferences, accountId)
  if (seen === null) {
    markOpenedSeen(preferences, accountId, events)
    return []
  }
  return events.filter((event) => !seen.has(event.capsuleId))
}

/** History was opened: everything in the feed is seen. The feed is the newest openings, so what fell out of it can be forgotten. */
export function markOpenedSeen(preferences: PreferencePort, accountId: string, events: readonly OpenedEvent[]): void {
  preferences.set(seenKey(accountId), JSON.stringify(events.map((event) => event.capsuleId)))
}
