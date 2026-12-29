import type { Language } from '../i18n/catalog'
import { regionOf } from '../i18n/plural'

/**
 * What the account holds right now (Android `PostcardEntitlements`): its
 * stamps. 1 stamp = 1 printed postcard, mailed. A remanence on your own paper
 * postcard is free, needs no stamp and is never counted here.
 */
export interface PostcardEntitlements {
  readonly printedBalance: number
  /** `printedBalance` is the server's ledger: no lab stamps are in it, and packs and print orders do not move it yet. */
  readonly serverStamps?: true
}

export const DEFAULT_ENTITLEMENTS: PostcardEntitlements = { printedBalance: 0 }

/** The packs on offer in the counter sheet, in euro cents. The only place on the web that knows a price (Android `PrintedPack`). */
export interface PrintedPack { readonly count: 1 | 3 | 5 | 10; readonly cents: number }
export const PRINTED_PACKS: readonly PrintedPack[] = [
  { count: 1, cents: 449 },
  { count: 3, cents: 1199 },
  { count: 5, cents: 1899 },
  { count: 10, cents: 3499 },
]
export const SINGLE_POSTCARD_CENTS = PRINTED_PACKS[0]!.cents

/** Euro the way the reader's language writes it: "€4.49", "4,49 €". Always the sign: some languages would say "EUR". */
export function priceText(language: Language, cents: number): string {
  return new Intl.NumberFormat(regionOf(language), { style: 'currency', currency: 'EUR', currencyDisplay: 'narrowSymbol' }).format(cents / 100)
}

export type PurchaseResult =
  | { readonly kind: 'granted'; readonly entitlements: PostcardEntitlements }
  | { readonly kind: 'cancelled' }
  | { readonly kind: 'failed'; readonly reason: string }

export type PromoResult =
  | { readonly kind: 'applied'; readonly credited: number; readonly entitlements: PostcardEntitlements }
  | { readonly kind: 'already-used' }
  | { readonly kind: 'unknown' }
  | { readonly kind: 'empty' }
  | { readonly kind: 'rate-limited' }
  | { readonly kind: 'offline' }

/** A stamp put behind a sent postcard for the reply. `waiting` until it is taken, then `received` for good: no other can follow it. */
export interface ReplyStamp { readonly from: string | null; readonly state: 'waiting' | 'received' }

/** `not-allowed`: this postcard can carry no (other) stamp. `failed`: no answer, asking again is safe. */
export type ReplyStampAttach = 'attached' | 'no-stamps' | 'not-allowed' | 'failed'

export type MaybePromise<T> = T | Promise<T>

/** The lab answers at once and the server later; an answer that is already here is used without a pause. */
export function whenAnswered<T>(answer: MaybePromise<T>, use: (value: T) => void): void {
  if (answer instanceof Promise) void answer.then(use)
  else use(answer)
}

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
 * The UI only talks to this interface. `ServerPostcardBilling` keeps the real
 * stamps (balance, promo codes, reply stamps) over `LocalLabPostcardBilling`,
 * which is everything else and the whole of it where there is no server ledger.
 *
 * Still to come, with no UI change:
 *  - `buyPrintedPack` → a checkout, then server-side verification returning entitlements;
 *  - `placePrintOrder` → the print-order API (balance spend or checkout).
 */
export interface PostcardBilling {
  /** `useSyncExternalStore` pair; the snapshot is a stable object until something changes. */
  readonly subscribe: (listener: () => void) => () => void
  readonly getSnapshot: () => PostcardEntitlements
  /** True when nothing is charged (the local lab); the UI may show a quiet "test mode" note. */
  readonly isLab: boolean
  /** Asks the server for the balance and finishes what an earlier failure left owed. Never throws. */
  refresh(): Promise<void>
  buyPrintedPack(pack: PrintedPack): Promise<PurchaseResult>
  redeemPromo(code: string): Promise<PromoResult>
  /** Spends 1 printed postcard when the balance has one; otherwise checks out (free in the lab). */
  placePrintOrder(order: PrintOrderRequest): Promise<PrintOrderResult>
  /**
   * Takes one stamp and puts it behind the sent postcard `sendId` (its capsule
   * id, or the order id). One per postcard: a second call changes nothing.
   * Nothing about it is in the sealed postcard.
   */
  attachReplyStamp(sendId: string, from: string | null): MaybePromise<ReplyStampAttach>
  /** Takes a stamp that still waits back into the balance; false when it did not come back (now). */
  detachReplyStamp(sendId: string): MaybePromise<boolean>
  /** The postcard was cancelled: its stamp comes back, later if not now. True when it is back already. */
  postcardCancelled(sendId: string): MaybePromise<boolean>
  replyStamp(sendId: string): ReplyStamp | null
  /** Whether a stamp waits behind this opened postcard. */
  findReplyStamp(capsuleId: string): MaybePromise<boolean>
  /** The opened postcard was closed: credits its waiting stamp exactly once, else null. */
  receiveReplyStamp(capsuleId: string): MaybePromise<ReceivedReplyStamp | null>
}

/** QA-only controls for in-browser testing. Only lab implementations offer it. */
export interface PostcardBillingLabControls {
  setPrintedBalance(balance: number): void
  resetPromoCodes(): void
}

export function hasLabControls(billing: PostcardBilling): billing is PostcardBilling & PostcardBillingLabControls {
  return billing.isLab && typeof (billing as Partial<PostcardBillingLabControls>).setPrintedBalance === 'function'
}
