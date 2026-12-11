import type { ParsedCode } from './cardSeal'

// Survives the trip from signed-out to sign-in and back for one flow only;
// bound to the account (or null when entered while signed-out) and cleared on
// sign-out, account switch, completion, or failure. Never written to URL/storage.
// Lives apart from GiftPage so the app shell can clear it without loading the page.
export type HeldGiftCode = { parsed: ParsedCode; ownerAccountId: string | null }
export const heldGift: { code: HeldGiftCode | null } = { code: null }

export function clearHeldGiftCode(): void {
  heldGift.code = null
}
