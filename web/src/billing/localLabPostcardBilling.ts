import {
  DEFAULT_ENTITLEMENTS,
  OWN_CARD_TRIAL_SENDS,
  type PostcardBilling,
  type PostcardBillingLabControls,
  type PostcardEntitlements,
  type PrintOrderRequest,
  type PrintOrderResult,
  type PrintedPack,
  type PromoResult,
  type PurchaseResult,
  type ReceivedReplyStamp,
  type ReplyStamp,
} from './postcardBilling'

/** The slice of `Storage` the lab needs; every call may throw (private mode, quota, disabled storage). */
export interface LabStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** Test codes that credit +1 printed postcard, once each per browser. */
export const LAB_PROMO_CODES: ReadonlySet<string> = new Set(['REMANENCE', 'BETA'])
export const LAB_STORAGE_KEY = 'remanence.postcardBillingLab.v1'
const MAX_REMEMBERED_SENDS = 64

interface Stored {
  trial: number
  full: boolean
  balance: number
  usedCodes: string[]
  countedSends: string[]
  replyStamps: StoredReplyStamp[]
}

interface StoredReplyStamp extends ReplyStamp { readonly id: string }

const clampInt = (value: unknown, min: number, max: number, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, Math.trunc(value))) : fallback

/** Every waiting stamp is kept (it was paid for); only old received ones are forgotten. */
function trimReplyStamps(all: StoredReplyStamp[]): StoredReplyStamp[] {
  let spare = all.filter((s) => s.state === 'received').length - MAX_REMEMBERED_SENDS
  return spare <= 0 ? all : all.filter((s) => s.state === 'waiting' || spare-- <= 0)
}

function replyStamps(value: unknown): StoredReplyStamp[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry: unknown): StoredReplyStamp[] => {
    if (typeof entry !== 'object' || entry === null) return []
    const { id, from, state } = entry as Record<string, unknown>
    if (typeof id !== 'string' || (state !== 'waiting' && state !== 'received')) return []
    return [{ id, from: typeof from === 'string' ? from : null, state }]
  })
}

const strings = (value: unknown): string[] => Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []

/**
 * Beta lab (Android `LocalLabPostcardBilling`): every paid action is free and
 * fulfilled instantly, persisted in this browser so the founder can walk
 * every state. No payment SDK, no network. Storage failures never throw: the
 * lab keeps working in memory for the page's life.
 */
export class LocalLabPostcardBilling implements PostcardBilling, PostcardBillingLabControls {
  readonly isLab = true
  private data: Stored
  private snapshot: PostcardEntitlements
  private readonly listeners = new Set<() => void>()

  constructor(private readonly storage: LabStorage | null) {
    this.data = this.read()
    this.snapshot = this.entitlements()
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  readonly getSnapshot = (): PostcardEntitlements => this.snapshot

  async refresh(): Promise<void> { /* everything is already here */ }

  async buyPrintedPack(pack: PrintedPack): Promise<PurchaseResult> {
    return { kind: 'granted', entitlements: this.write({ balance: this.data.balance + pack.count }) }
  }

  async redeemPromo(code: string): Promise<PromoResult> {
    const normalized = code.trim().toUpperCase()
    if (normalized === '') return { kind: 'empty' }
    if (!LAB_PROMO_CODES.has(normalized)) return { kind: 'unknown' }
    if (this.data.usedCodes.includes(normalized)) return { kind: 'already-used' }
    const entitlements = this.write({ balance: this.data.balance + 1, usedCodes: [...this.data.usedCodes, normalized] })
    return { kind: 'applied', credited: 1, entitlements }
  }

  async unlockFullVersion(): Promise<PurchaseResult> {
    return { kind: 'granted', entitlements: this.write({ full: true }) }
  }

  recordOwnCardSend(sendId: string): PostcardEntitlements {
    if (this.data.countedSends.includes(sendId)) return this.snapshot
    const countedSends = [...this.data.countedSends, sendId].slice(-MAX_REMEMBERED_SENDS)
    if (this.data.full) return this.write({ countedSends })
    return this.write({ countedSends, trial: Math.max(0, this.data.trial - 1) })
  }

  async placePrintOrder(_order: PrintOrderRequest): Promise<PrintOrderResult> {
    const fromBalance = this.data.balance >= 1
    const entitlements = fromBalance ? this.write({ balance: this.data.balance - 1 }) : this.snapshot
    return { kind: 'placed', paidFromBalance: fromBalance, entitlements }
  }

  attachReplyStamp(sendId: string, from: string | null): 'attached' | 'no-stamps' {
    this.reload()
    const id = sendId.toLowerCase()
    if (this.data.replyStamps.some((s) => s.id === id)) return 'attached'
    if (this.data.balance < 1) return 'no-stamps'
    this.write({ balance: this.data.balance - 1, replyStamps: [...this.data.replyStamps, { id, from, state: 'waiting' }] })
    return 'attached'
  }

  detachReplyStamp(sendId: string): boolean {
    this.reload()
    const id = sendId.toLowerCase()
    if (!this.data.replyStamps.some((s) => s.id === id && s.state === 'waiting')) return false
    this.write({ balance: this.data.balance + 1, replyStamps: this.data.replyStamps.filter((s) => s.id !== id) })
    return true
  }

  postcardCancelled(sendId: string): boolean { return this.detachReplyStamp(sendId) }

  findReplyStamp(capsuleId: string): boolean { return this.replyStamp(capsuleId)?.state === 'waiting' }

  replyStamp(sendId: string): ReplyStamp | null {
    const found = this.data.replyStamps.find((s) => s.id === sendId.toLowerCase())
    return found ? { from: found.from, state: found.state } : null
  }

  receiveReplyStamp(sendId: string): ReceivedReplyStamp | null {
    this.reload()
    const id = sendId.toLowerCase()
    const found = this.data.replyStamps.find((s) => s.id === id && s.state === 'waiting')
    if (!found) return null
    const balanceBefore = this.data.balance
    // The credit and the "received" mark are one write: neither can happen without the other.
    this.write({
      balance: balanceBefore + 1,
      replyStamps: trimReplyStamps(this.data.replyStamps.map((s) => s.id === id ? { ...s, state: 'received' } : s)),
    })
    return { from: found.from, balanceBefore }
  }

  setOwnCardTrial(remaining: number): void {
    this.write({ trial: clampInt(remaining, 0, OWN_CARD_TRIAL_SENDS, OWN_CARD_TRIAL_SENDS) })
  }

  setFullVersion(unlocked: boolean): void {
    this.write({ full: unlocked })
  }

  setPrintedBalance(balance: number): void {
    this.write({ balance: clampInt(balance, 0, Number.MAX_SAFE_INTEGER, 0) })
  }

  resetPromoCodes(): void {
    this.write({ usedCodes: [] })
  }

  private entitlements(): PostcardEntitlements {
    return { ownCardTrialRemaining: this.data.trial, fullVersion: this.data.full, printedBalance: this.data.balance }
  }

  /** Another tab may have moved a stamp since; unreadable storage keeps what this page knows. */
  private reload(): void {
    let raw: string | null = null
    try { raw = this.storage?.getItem(LAB_STORAGE_KEY) ?? null } catch { return }
    if (raw !== null) this.data = this.parse(raw)
  }

  private read(): Stored {
    let raw: string | null = null
    try { raw = this.storage?.getItem(LAB_STORAGE_KEY) ?? null } catch { /* starts fresh */ }
    return this.parse(raw)
  }

  private parse(raw: string | null): Stored {
    const fresh: Stored = {
      trial: DEFAULT_ENTITLEMENTS.ownCardTrialRemaining, full: false, balance: 0, usedCodes: [], countedSends: [], replyStamps: [],
    }
    if (raw === null) return fresh
    try {
      const parsed = JSON.parse(raw) as Partial<Record<keyof Stored, unknown>> | null
      if (parsed === null || typeof parsed !== 'object') return fresh
      return {
        trial: clampInt(parsed.trial, 0, OWN_CARD_TRIAL_SENDS, fresh.trial),
        full: parsed.full === true,
        balance: clampInt(parsed.balance, 0, Number.MAX_SAFE_INTEGER, 0),
        usedCodes: strings(parsed.usedCodes),
        countedSends: strings(parsed.countedSends).slice(-MAX_REMEMBERED_SENDS),
        replyStamps: replyStamps(parsed.replyStamps),
      }
    } catch {
      return fresh
    }
  }

  private write(change: Partial<Stored>): PostcardEntitlements {
    this.data = { ...this.data, ...change }
    try { this.storage?.setItem(LAB_STORAGE_KEY, JSON.stringify(this.data)) } catch { /* memory-only for this page */ }
    const next = this.entitlements()
    const prev = this.snapshot
    if (prev.ownCardTrialRemaining !== next.ownCardTrialRemaining || prev.fullVersion !== next.fullVersion || prev.printedBalance !== next.printedBalance) {
      this.snapshot = next
      for (const listener of [...this.listeners]) listener()
    }
    return this.snapshot
  }
}
