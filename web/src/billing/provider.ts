import type { PostcardBilling } from './postcardBilling'
import { LocalLabPostcardBilling, type LabStorage } from './localLabPostcardBilling'
import { ServerPostcardBilling } from './serverPostcardBilling'
import type { StampsApi } from './stampsApi'

/**
 * The single switch for ordered printed postcards + the own-card trial
 * (Android `OrderedPostcardsFeature` + `PostcardBillingProvider`). On for the
 * beta web app: real server stamps (given `stamps`) over the free local lab.
 * Off → no counter pill, no tabs, no trial: the unchanged own-card flow. When
 * real payments land, return the real implementation here; nothing else changes.
 */
export const ORDERED_POSTCARDS_ENABLED = true

function browserStorage(): LabStorage | null {
  try { return typeof window !== 'undefined' ? window.localStorage : null } catch { return null }
}

export function postcardBillingForBuild(enabled: boolean = ORDERED_POSTCARDS_ENABLED, storage: LabStorage | null = browserStorage(), stamps: StampsApi | null = null): PostcardBilling | null {
  if (!enabled) return null
  const lab = new LocalLabPostcardBilling(storage)
  return stamps === null ? lab : new ServerPostcardBilling(lab, stamps, storage)
}
