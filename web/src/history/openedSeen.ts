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
 * The openings this account has not been told about on this device, and marks
 * them told. The first look only sets the baseline: older openings stay quiet.
 * Without working storage every look is the first one, so nothing repeats.
 */
export function takeNewlyOpened(preferences: PreferencePort, accountId: string, events: readonly OpenedEvent[]): OpenedEvent[] {
  const seen = readSeen(preferences, accountId)
  const fresh = seen === null ? [] : events.filter((event) => !seen.has(event.capsuleId))
  // The feed is the newest openings, and an opening never becomes new again: what fell out of it can be forgotten.
  if (seen === null || fresh.length > 0) preferences.set(seenKey(accountId), JSON.stringify(events.map((event) => event.capsuleId)))
  return fresh
}
