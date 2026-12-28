/** The real stamps ledger (`/stamps/v1`, server/src/remanence/api/stamps.py). Android: `StampsRepository.kt`. */
import type { ApiRequest, ApiTransport } from '../auth/http'
import { isCanonicalUuid } from '../protocol/uuid'
import type { SessionStore } from '../session/session'

export interface LedgerEntry { readonly delta: number; readonly reason: string; readonly refId: string }
export interface StampsBalance { readonly balance: number; readonly recentEntries: readonly LedgerEntry[] }
export interface StampsMove { readonly balance: number; readonly delta: number }
export interface AttachedVoucher { readonly voucherId: string; readonly balance: number }
export type VoucherStatus = 'pending' | 'claimed' | 'cancelled' | 'expired'
export interface Voucher { readonly voucherId: string; readonly status: VoucherStatus }

/** The refusals the ledger itself gives; any other answer says nothing about stamps. */
const REFUSALS = ['INSUFFICIENT_STAMPS', 'PROMO_CODE_INVALID', 'REPLY_VOUCHER_NOT_FOUND', 'REPLY_VOUCHER_SELF_SEND', 'REPLY_VOUCHER_EXISTS',
  'REPLY_VOUCHER_NOT_PENDING', 'CAPSULE_NOT_FOUND', 'CAPSULE_STATE_INVALID', 'IDEMPOTENCY_CONFLICT', 'VALIDATION_FAILED'] as const
export type StampsRefusal = typeof REFUSALS[number]

export type StampsResult<T> =
  | { readonly kind: 'ok'; readonly value: T }
  /** The server answered and said no. */
  | { readonly kind: 'refused'; readonly code: StampsRefusal }
  | { readonly kind: 'rate-limited' }
  /** This server has no stamps ledger yet. */
  | { readonly kind: 'missing' }
  /** No usable answer: it may or may not have happened. */
  | { readonly kind: 'unreachable' }

export interface StampsApi {
  /** Whose stamps these are; null when signed out. */
  account(): string | null
  balance(): Promise<StampsResult<StampsBalance>>
  redeem(code: string): Promise<StampsResult<StampsMove>>
  attach(capsuleId: string, idempotencyKey: string): Promise<StampsResult<AttachedVoucher>>
  cancel(voucherId: string): Promise<StampsResult<StampsMove>>
  forCapsule(capsuleId: string): Promise<StampsResult<Voucher | null>>
  claim(voucherId: string): Promise<StampsResult<StampsMove>>
}

class BadAnswer extends Error {}
const bad = (): never => { throw new BadAnswer() }
function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : bad()
}
const whole = (value: unknown): number => typeof value === 'number' && Number.isSafeInteger(value) ? value : bad()
const count = (value: unknown): number => { const n = whole(value); return n >= 0 ? n : bad() }
const uuid = (value: unknown): string => typeof value === 'string' && isCanonicalUuid(value) ? value : bad()
const text = (value: unknown): string => typeof value === 'string' ? value : bad()

export function readBalance(body: unknown): StampsBalance {
  const data = record(body)
  if (!Array.isArray(data.recentEntries)) return bad()
  return {
    balance: count(data.balance),
    recentEntries: data.recentEntries.map((value: unknown) => {
      const row = record(value)
      return { delta: whole(row.delta), reason: text(row.reason), refId: text(row.refId) }
    }),
  }
}

function readVoucher(body: unknown): Voucher {
  const data = record(body)
  const status = text(data.status) as VoucherStatus
  if (!['pending', 'claimed', 'cancelled', 'expired'].includes(status)) return bad()
  return { voucherId: uuid(data.voucherId), status }
}

export function serverStampsApi(store: SessionStore, transport: ApiTransport): StampsApi {
  const account = () => store.getSnapshot().phase === 'signed-out' ? null : store.getSnapshot().accountId
  async function call<T>(input: ApiRequest, read: (body: unknown, status: number) => T): Promise<StampsResult<T>> {
    const owner = account()
    const token = store.secretsFor(store.getSnapshot().generation)?.accessToken
    if (owner === null || !token) return { kind: 'unreachable' }
    try {
      const { status, body } = await transport.request({ ...input, token })
      // Another account's answer is nobody's answer.
      if (account() !== owner) return { kind: 'unreachable' }
      if (status === 200 || status === 204) return { kind: 'ok', value: read(body, status) }
      if (status === 429) return { kind: 'rate-limited' }
      const code = body !== null && typeof body === 'object' ? (body as { code?: unknown }).code : undefined
      const refusal = REFUSALS.find((known) => known === code)
      if (refusal && status >= 400 && status < 500) return { kind: 'refused', code: refusal }
      return { kind: status === 404 || status === 405 || status === 501 ? 'missing' : 'unreachable' }
    } catch {
      return { kind: 'unreachable' }
    }
  }
  const move = (field: string) => (body: unknown): StampsMove => { const data = record(body); return { balance: count(data.balance), delta: count(data[field]) } }
  return {
    account,
    balance: () => call({ path: '/stamps/v1/balance', method: 'GET' }, readBalance),
    redeem: (code) => call({ path: '/stamps/v1/promo/redeem', method: 'POST', body: { code } }, move('stampsAdded')),
    attach: (capsuleId, idempotencyKey) => call({ path: '/stamps/v1/reply-vouchers', method: 'POST', body: { capsuleId, idempotencyKey } }, (body) => {
      const data = record(body)
      return { voucherId: uuid(data.voucherId), balance: count(data.balance) }
    }),
    cancel: (voucherId) => call({ path: `/stamps/v1/reply-vouchers/${voucherId}/cancel`, method: 'POST' }, move('stampsRefunded')),
    forCapsule: (capsuleId) => call({ path: `/stamps/v1/reply-vouchers/for-capsule/${capsuleId}`, method: 'GET' }, (body, status) => status === 204 ? null : readVoucher(body)),
    claim: (voucherId) => call({ path: `/stamps/v1/reply-vouchers/${voucherId}/claim`, method: 'POST' }, move('stampsAdded')),
  }
}
