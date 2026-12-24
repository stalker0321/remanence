/**
 * What the account may do right now (Android `PostcardEntitlements`). Two
 * parallel, independent ledgers:
 *  - the own-card trial (`ownCardTrialRemaining` of `OWN_CARD_TRIAL_SENDS`) or the unlocked full version;
 *  - the stamps (`printedBalance`): 1 stamp = 1 printed postcard, mailed.
 * Spending one never touches the other.
 */
export interface PostcardEntitlements {
  readonly ownCardTrialRemaining: number
  readonly fullVersion: boolean
  readonly printedBalance: number
}

export const OWN_CARD_TRIAL_SENDS = 3

export const DEFAULT_ENTITLEMENTS: PostcardEntitlements = { ownCardTrialRemaining: OWN_CARD_TRIAL_SENDS, fullVersion: false, printedBalance: 0 }

/** Whether the own-card path may attach to a paper card right now. */
export function canSendOwnCard(e: PostcardEntitlements): boolean {
  return e.fullVersion || e.ownCardTrialRemaining > 0
}

/** The packs on offer in the counter sheet. `priceLabel` is display-only until a store supplies real prices. */
export interface PrintedPack { readonly count: 1 | 3 | 5; readonly priceLabel: string }
export const PRINTED_PACKS: readonly PrintedPack[] = [
  { count: 1, priceLabel: '~$5' },
  { count: 3, priceLabel: '~$13' },
  { count: 5, priceLabel: '~$20' },
]
export const SINGLE_POSTCARD_PRICE = PRINTED_PACKS[0]!.priceLabel

export type PurchaseResult =
  | { readonly kind: 'granted'; readonly entitlements: PostcardEntitlements }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'failed'; readonly reason: string }

export type PromoResult =
  | { readonly kind: 'applied'; readonly credited: number; readonly entitlements: PostcardEntitlements }
  | { readonly kind: 'already-used' }
  | { readonly kind: 'unknown' }
  | { readonly kind: 'empty' }

/** A stamp put behind a sent postcard for the reply. `waiting` until that postcard is opened, then `received` for good. */
export interface ReplyStamp { readonly from: string | null; readonly state: 'waiting' | 'received' }

/** One reply stamp credited just now; `balanceBefore` lets the reveal count N → N+1. */
export interface ReceivedReplyStamp { readonly from: string | null; readonly balanceBefore: number }

/** Everything the print service needs; the cover is referenced, never uploaded here. */
export interface PrintOrderRequest {
  readonly orderId: string
  readonly coverId: string
  readonly recipientName: string
  readonly street: string
  readonly city: string
  readonly postalCode: string
  readonly country: string
}

export type PrintOrderResult =
  /** `paidFromBalance`: one printed postcard was taken from the balance; false for a direct checkout (free in the lab). */
  | { readonly kind: 'placed'; readonly paidFromBalance: boolean; readonly entitlements: PostcardEntitlements }
  | { readonly kind: 'failed'; readonly reason: string }

/**
 * The one seam between the postcard UI and money (Android `PostcardBilling`).
 * The UI only talks to this interface; today `LocalLabPostcardBilling` backs
 * it in the beta web app (everything free, fulfilled instantly, persisted in
 * this browser).
 *
 * Swapping to production later means one new implementation, no UI change:
 *  - `buyPrintedPack` / `unlockFullVersion` → a checkout, then server-side verification returning entitlements;
 *  - `redeemPromo` → a backend redeem endpoint;
 *  - `placePrintOrder` → the print-order API (balance spend or checkout);
 *  - `recordOwnCardSend` → the server counting sends per capsule id;
 *  - `getSnapshot` / `subscribe` → entitlements cached from the server.
 */
export interface PostcardBilling {
  /** `useSyncExternalStore` pair; the snapshot is a stable object until something changes. */
  readonly subscribe: (listener: () => void) => () => void
  readonly getSnapshot: () => PostcardEntitlements
  /** True when nothing is charged (the local lab); the UI may show a quiet "test mode" note. */
  readonly isLab: boolean
  buyPrintedPack(pack: PrintedPack): Promise<PurchaseResult>
  redeemPromo(code: string): Promise<PromoResult>
  unlockFullVersion(): Promise<PurchaseResult>
  /**
   * One own-card send succeeded. Idempotent per `sendId` (the capsule id), so
   * a re-render or a reload never counts the same send twice. Returns the state after.
   */
  recordOwnCardSend(sendId: string): PostcardEntitlements
  /** Spends 1 printed postcard when the balance has one; otherwise checks out (free in the lab). Never touches the trial. */
  placePrintOrder(order: PrintOrderRequest): Promise<PrintOrderResult>
  /**
   * Takes one stamp and puts it behind the sent postcard `sendId` (its capsule
   * id, or the order id). One per postcard: a second call changes nothing.
   * Local to this device until the server carries reply stamps; nothing about
   * it is in the sealed postcard.
   */
  attachReplyStamp(sendId: string, from: string | null): 'attached' | 'no-stamps'
  /** Takes a stamp that still waits back into the balance; false when there is none to take. */
  detachReplyStamp(sendId: string): boolean
  replyStamp(sendId: string): ReplyStamp | null
  /** The postcard was opened: credits its waiting stamp exactly once, else null. */
  receiveReplyStamp(sendId: string): ReceivedReplyStamp | null
}

/** QA-only controls for in-browser testing. Only lab implementations offer it. */
export interface PostcardBillingLabControls {
  setOwnCardTrial(remaining: number): void
  setFullVersion(unlocked: boolean): void
  setPrintedBalance(balance: number): void
  resetPromoCodes(): void
}

export function hasLabControls(billing: PostcardBilling): billing is PostcardBilling & PostcardBillingLabControls {
  return billing.isLab && typeof (billing as Partial<PostcardBillingLabControls>).setOwnCardTrial === 'function'
}
