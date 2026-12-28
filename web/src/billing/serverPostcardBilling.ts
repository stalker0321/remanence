import type { LabStorage, LocalLabPostcardBilling } from './localLabPostcardBilling'
import type {
  PostcardBilling, PostcardBillingLabControls, PostcardEntitlements, PrintOrderRequest, PrintOrderResult, PrintedPack, PromoResult,
  PurchaseResult, ReceivedReplyStamp, ReplyStamp, ReplyStampAttach,
} from './postcardBilling'
import { LAB_PROMO_CODES } from './localLabPostcardBilling'
import type { LedgerEntry, StampsApi, StampsBalance, StampsMove, StampsResult } from './stampsApi'

/**
 * What this device knows of a voucher:
 *  - as its sender: `waiting` behind the postcard, `returning` (its refund is owed
 *    to us and is retried), `settled` for good (taken by the finder, refunded, or
 *    refused: the server allows one voucher per postcard, ever);
 *  - as its finder: `claiming` (taken here, the credit is retried).
 */
type VoucherState = 'waiting' | 'returning' | 'settled' | 'claiming'
const STATES: readonly string[] = ['waiting', 'returning', 'settled', 'claiming']
interface Held { readonly id: string; readonly voucherId: string | null; readonly state: VoucherState }
/** `balance` is the server's last word; null until it has answered this account. */
interface Stored { readonly balance: number | null; readonly vouchers: readonly Held[] }
const EMPTY: Stored = { balance: null, vouchers: [] }
const MAX_SETTLED = 64

export const stampsStorageKey = (accountId: string) => `remanence.stamps.v1.${accountId}`
/** The same on every device of the sender, so any of them finds the voucher again. Android: `replyStampKey`. */
export const replyStampKey = (capsuleId: string) => `reply-stamp-${capsuleId.toLowerCase()}`

function parse(raw: string | null): Stored {
  try {
    const data = JSON.parse(raw ?? 'null') as { balance?: unknown; vouchers?: unknown } | null
    if (data === null || typeof data !== 'object') return EMPTY
    const balance = typeof data.balance === 'number' && Number.isSafeInteger(data.balance) && data.balance >= 0 ? data.balance : null
    const vouchers = (Array.isArray(data.vouchers) ? data.vouchers : []).flatMap((value: unknown): Held[] => {
      if (value === null || typeof value !== 'object') return []
      const { id, voucherId, state } = value as Record<string, unknown>
      if (typeof id !== 'string' || typeof state !== 'string' || !STATES.includes(state) || (voucherId !== null && typeof voucherId !== 'string')) return []
      return [{ id, voucherId, state: state as VoucherState }]
    })
    return { balance, vouchers }
  } catch { return EMPTY }
}

/**
 * Real stamps from `/stamps/v1` over the free lab (Android `ServerPostcardBilling`).
 * Once the server has answered an account, its balance is the only one shown and
 * lab stamps stay out of sight. While it never has (no such route yet, offline
 * from the start, signed out) this is exactly the lab. The trial, the full
 * version and print orders are the lab's in both cases: the server has no such ledgers.
 */
export class ServerPostcardBilling implements PostcardBilling, PostcardBillingLabControls {
  readonly isLab = true
  private account: string | null = null
  private data: Stored = EMPTY
  private snapshot: PostcardEntitlements
  private readonly listeners = new Set<() => void>()
  /** Moves with every stamp movement: a balance asked for before one is out of date after it. */
  private revision = 0
  private refreshing: { owner: string; done: Promise<void> } | null = null
  /** Vouchers found behind postcards opened in this visit. */
  private readonly found = new Map<string, Promise<string | null>>()

  constructor(private readonly lab: LocalLabPostcardBilling, private readonly api: StampsApi, private readonly storage: LabStorage | null) {
    this.snapshot = lab.getSnapshot()
    lab.subscribe(() => this.publish())
    this.adopt()
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  readonly getSnapshot = (): PostcardEntitlements => this.snapshot

  async refresh(): Promise<void> {
    const owner = this.adopt()
    if (owner === null) return
    if (this.refreshing?.owner === owner) return this.refreshing.done
    const done = this.pull(owner).then(() => this.settleOwed(owner))
    const running = { owner, done }
    this.refreshing = running
    try { await done } finally { if (this.refreshing === running) this.refreshing = null }
  }

  async redeemPromo(code: string): Promise<PromoResult> {
    const normalized = code.trim().toUpperCase()
    if (normalized === '') return { kind: 'empty' }
    const owner = this.adopt()
    if (owner === null) return this.lab.redeemPromo(code)
    const before = await this.pull(owner)
    if (this.data.balance === null) {
      // No ledger here, or it was never reached: only the lab's own codes can work.
      return before.kind === 'missing' || LAB_PROMO_CODES.has(normalized) ? this.lab.redeemPromo(code) : { kind: 'offline' }
    }
    const result = await this.moving(() => this.api.redeem(normalized))
    if (result.kind === 'rate-limited') return { kind: 'rate-limited' }
    if (result.kind === 'refused') return { kind: 'unknown' }
    if (result.kind !== 'ok') return { kind: 'offline' }
    // The server answers a repeated code with the first answer again, and its old balance. The ledger tells them apart.
    const redeemed = (e: LedgerEntry) => e.reason === 'promo_redeem' && e.refId === normalized
    const after = await this.pull(owner)
    if ((before.kind === 'ok' && before.value.recentEntries.some(redeemed)) || (after.kind === 'ok' && !after.value.recentEntries.some(redeemed))) return { kind: 'already-used' }
    if (after.kind !== 'ok') this.settle(owner, { balance: result.value.balance })
    return { kind: 'applied', credited: result.value.delta, entitlements: this.snapshot }
  }

  async attachReplyStamp(sendId: string, from: string | null): Promise<ReplyStampAttach> {
    const id = sendId.toLowerCase()
    const owner = this.adopt()
    if (owner !== null && this.data.balance === null) await this.refresh()
    if (owner === null || this.data.balance === null) return this.lab.attachReplyStamp(sendId, from)
    this.reload(owner)
    const held = this.held(id)
    if (held) return held.state === 'waiting' ? 'attached' : 'not-allowed'
    const result = await this.moving(() => this.api.attach(id, replyStampKey(id)))
    if (result.kind === 'refused') {
      if (result.code === 'INSUFFICIENT_STAMPS') { await this.pull(owner); return 'no-stamps' }
      this.hold(owner, { id, voucherId: null, state: 'settled' })
      return 'not-allowed'
    }
    if (result.kind !== 'ok') return 'failed'
    const { voucherId, balance } = result.value
    // A repeated key gets the first answer again, even when that voucher was taken back since (on another device).
    const now = await this.pull(owner)
    const refunded = now.kind === 'ok' && now.value.recentEntries.some((e) => e.reason === 'reply_voucher_refund' && e.refId === voucherId)
    this.hold(owner, { id, voucherId, state: refunded ? 'settled' : 'waiting' }, now.kind === 'ok' ? undefined : balance)
    return refunded ? 'not-allowed' : 'attached'
  }

  async detachReplyStamp(sendId: string): Promise<boolean> {
    const id = sendId.toLowerCase()
    const owner = this.adopt()
    if (owner !== null) this.reload(owner)
    const held = this.held(id)
    if (owner === null || !held) return this.data.balance === null && this.lab.detachReplyStamp(sendId)
    return held.state === 'waiting' && this.giveBack(owner, held)
  }

  async postcardCancelled(sendId: string): Promise<boolean> {
    const id = sendId.toLowerCase()
    const owner = this.adopt()
    if (owner !== null) this.reload(owner)
    const held = this.held(id)
    if (owner !== null && held) {
      if (held.state !== 'waiting' && held.state !== 'returning') return false
      // Written down first: whatever happens to this page, the refund is asked for again.
      const owed: Held = { ...held, state: 'returning' }
      this.hold(owner, owed)
      return this.giveBack(owner, owed)
    }
    if (owner === null || this.data.balance === null) return this.lab.detachReplyStamp(sendId)
    // Perhaps put there from another device. The postcard is cancelled, so this key can only find a voucher, never make one.
    const before = this.data.balance
    const found = await this.moving(() => this.api.attach(id, replyStampKey(id)))
    if (found.kind !== 'ok') return false
    const owed: Held = { id, voucherId: found.value.voucherId, state: 'returning' }
    this.hold(owner, owed)
    return await this.giveBack(owner, owed) && (this.data.balance ?? 0) > before
  }

  replyStamp(sendId: string): ReplyStamp | null {
    const held = this.held(sendId.toLowerCase())
    if (held) return { from: null, state: held.state === 'waiting' ? 'waiting' : 'received' }
    return this.data.balance === null ? this.lab.replyStamp(sendId) : null
  }

  async findReplyStamp(capsuleId: string): Promise<boolean> {
    const id = capsuleId.toLowerCase()
    const owner = this.adopt()
    if (owner !== null) {
      const looking = this.api.forCapsule(id).then((result) => result.kind === 'ok' && result.value?.status === 'pending' ? result.value.voucherId : null)
      this.found.set(id, looking)
      if (await looking !== null) return this.held(id)?.state !== 'claiming'
    }
    return this.data.balance === null && this.lab.findReplyStamp(capsuleId)
  }

  async receiveReplyStamp(capsuleId: string): Promise<ReceivedReplyStamp | null> {
    const id = capsuleId.toLowerCase()
    const owner = this.adopt()
    const looking = this.found.get(id)
    this.found.delete(id)
    // Closed before the answer came: the stamp behind it still counts.
    const voucherId = owner === null ? null : await looking ?? null
    if (owner === null || voucherId === null) return this.data.balance === null ? this.lab.receiveReplyStamp(capsuleId) : null
    if (this.api.account() !== owner) return null
    this.reload(owner)
    if (this.held(id)?.state === 'claiming') return null
    const owed: Held = { id, voucherId, state: 'claiming' }
    this.hold(owner, owed)
    const credited = await this.claim(owner, owed)
    return credited === null ? null : { from: null, balanceBefore: credited.balance - credited.delta }
  }

  async buyPrintedPack(pack: PrintedPack): Promise<PurchaseResult> {
    // Free lab stamps never mix with real ones.
    return this.data.balance === null ? this.lab.buyPrintedPack(pack) : { kind: 'failed', reason: 'no checkout for real stamps yet' }
  }

  async placePrintOrder(order: PrintOrderRequest): Promise<PrintOrderResult> {
    // The ledger has no print debit yet, so a real stamp is never said to be spent.
    return this.data.balance === null ? this.lab.placePrintOrder(order) : { kind: 'placed', paidFromBalance: false, entitlements: this.snapshot }
  }

  unlockFullVersion(): Promise<PurchaseResult> { return this.lab.unlockFullVersion() }
  recordOwnCardSend(sendId: string): PostcardEntitlements { this.lab.recordOwnCardSend(sendId); return this.snapshot }
  setOwnCardTrial(remaining: number): void { this.lab.setOwnCardTrial(remaining) }
  setFullVersion(unlocked: boolean): void { this.lab.setFullVersion(unlocked) }
  setPrintedBalance(balance: number): void { this.lab.setPrintedBalance(balance) }
  resetPromoCodes(): void { this.lab.resetPromoCodes() }

  /** Runs one stamp movement; balances asked for before it ended are not believed. */
  private async moving<T>(run: () => Promise<StampsResult<T>>): Promise<StampsResult<T>> {
    this.revision += 1
    try { return await run() } finally { this.revision += 1 }
  }

  private async pull(owner: string): Promise<StampsResult<StampsBalance>> {
    for (;;) {
      const asked = this.revision
      const result = await this.api.balance()
      if (this.account !== owner) return { kind: 'unreachable' }
      if (result.kind === 'ok' && asked !== this.revision) continue
      if (result.kind === 'ok') this.settle(owner, { balance: result.value.balance })
      else if (result.kind === 'missing') this.settle(owner, { balance: null })
      return result
    }
  }

  /** Refunds and credits an earlier try did not hear back about. Both are exactly-once on the server. */
  private async settleOwed(owner: string): Promise<void> {
    if (this.account !== owner || this.data.balance === null) return
    for (const held of this.data.vouchers) {
      if (held.state === 'returning') await this.giveBack(owner, held)
      else if (held.state === 'claiming') await this.claim(owner, held)
    }
  }

  private async giveBack(owner: string, held: Held): Promise<boolean> {
    const result = await this.moving(() => this.api.cancel(held.voucherId!))
    return this.finish(owner, held, result) !== null
  }

  private claim(owner: string, held: Held): Promise<StampsMove | null> {
    return this.moving(() => this.api.claim(held.voucherId!)).then((result) => this.finish(owner, held, result))
  }

  /** A settled answer ends the voucher here; anything else leaves it to be asked again. */
  private finish(owner: string, held: Held, result: StampsResult<StampsMove>): StampsMove | null {
    if (result.kind !== 'ok' && result.kind !== 'refused') return null
    this.hold(owner, { ...held, state: 'settled' }, result.kind === 'ok' ? result.value.balance : undefined)
    // A repeated request is answered with the balance of the first one.
    void this.pull(owner)
    return result.kind === 'ok' ? result.value : null
  }

  private held(id: string): Held | undefined { return this.data.vouchers.find((v) => v.id === id) }

  private hold(owner: string, next: Held, balance?: number): void {
    this.reload(owner)
    const all = [...this.data.vouchers.filter((v) => v.id !== next.id), next]
    let spare = all.filter((v) => v.state === 'settled').length - MAX_SETTLED
    this.settle(owner, { vouchers: all.filter((v) => v.state !== 'settled' || spare-- <= 0), ...(balance === undefined ? {} : { balance }) })
  }

  /** Follows the session: another account has its own balance and vouchers. */
  private adopt(): string | null {
    const account = this.api.account()
    if (account !== this.account) {
      this.account = account
      this.found.clear()
      this.data = EMPTY
      if (account !== null) this.reload(account)
      this.publish()
    }
    return account
  }

  /** Another tab may have moved a voucher since; unreadable storage keeps what this page knows. */
  private reload(owner: string): void {
    if (this.account !== owner) return
    let raw: string | null = null
    try { raw = this.storage?.getItem(stampsStorageKey(owner)) ?? null } catch { return }
    if (raw !== null) this.data = { ...parse(raw), ...(this.data.balance === null ? {} : { balance: this.data.balance }) }
  }

  private settle(owner: string, change: Partial<Stored>): void {
    const mine = this.account === owner
    let base = this.data
    if (!mine) { try { base = parse(this.storage?.getItem(stampsStorageKey(owner)) ?? null) } catch { return } }
    const next = { ...base, ...change }
    try { this.storage?.setItem(stampsStorageKey(owner), JSON.stringify(next)) } catch { /* memory-only for this page */ }
    if (mine) { this.data = next; this.publish() }
  }

  private publish(): void {
    const lab = this.lab.getSnapshot()
    this.snapshot = this.data.balance === null ? { ...lab } : { ...lab, printedBalance: this.data.balance, serverStamps: true }
    for (const listener of [...this.listeners]) listener()
  }
}
