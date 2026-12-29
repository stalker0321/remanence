import type { ParsedCode } from './cardSeal'

// Survives the trip from signed-out to sign-in and back for one flow only;
// bound to the account (or null when entered while signed-out) and cleared on
// sign-out, account switch, completion, or failure. Never written to storage; a /c/<code> address is cleaned at once.
// Lives apart from GiftPage so the app shell can clear it without loading the page.
export type HeldGiftCode = { parsed: ParsedCode; ownerAccountId: string | null }
export const heldGift: { code: HeldGiftCode | null } = { code: null }

export function clearHeldGiftCode(): void {
  heldGift.code = null
}

/**
 * A session change drops the held code only on sign-out or when a different
 * account takes over. Signing in to an existing account (null -> account, or
 * a keys-only step on the same account) keeps the nine symbols the person has
 * already typed from the postcard.
 */
export function shouldClearHeldGiftCode(
  previous: { phase: string; accountId: string | null },
  next: { phase: string; accountId: string | null },
): boolean {
  if (next.phase === 'signed-out') return true
  return previous.accountId !== null && next.accountId !== null && previous.accountId !== next.accountId
}
