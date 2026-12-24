import { AuthError } from '../auth/errors'
import type { ApiTransport } from '../auth/http'
import { unreachedStatus } from '../auth/reach'
import { directoryBundle, verifyDomainSignature, type ServicePin } from '../gift/claim'
import { CLAIM_BINDING_DOMAIN, PENDING_PUBLISH_DOMAIN, fromBase64, parseBinding, parseStatement, statementHash } from '../gift/wire'
import type { IncomingCapsule } from './incoming'
import { PendingIncomingError } from './pendingIncomingError'

const MAX_ITEMS = 50

/** The server answered, but not for this gift; the next one may still load. */
class GiftBusy extends AuthError { constructor() { super('TRANSPORT_FAILED') } }

export { PendingIncomingError }

function same(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false
  let diff = 0
  for (let i = 0; i < left.length; i++) diff |= (left[i] as number) ^ (right[i] as number)
  return diff === 0
}

/**
 * ADR-020: claimed first gifts, shaped like ordinary incoming postcards so the
 * scan treats them the same. Every signature is checked before an item counts;
 * one bad item is dropped, it never blocks the rest.
 */
export async function fetchPendingIncoming(
  transport: ApiTransport,
  token: () => string,
  account: { accountId: string; bundleId: string; encryptionPublicKeyset?: Uint8Array },
  pin: ServicePin,
  signal?: AbortSignal,
  /** Some gifts could not be loaded: a scan without a match then proves nothing. */
  onUnreached?: () => void,
): Promise<IncomingCapsule[]> {
  // ADR-021: first gifts with a voice note or a video square are listed only to a client that reads them.
  let feed
  try {
    feed = await transport.request({ path: '/v2/pending-incoming', method: 'GET', query: { media: 'video' }, token: token(), signal })
  } catch (error) {
    if (signal?.aborted) throw error
    throw new PendingIncomingError()
  }
  // A server without the feature answers 404: there is simply nothing here.
  // Any other non-200 (5xx, 401, 429...) is a failure to load, not an empty list.
  if (feed.status === 404) return []
  if (feed.status !== 200) throw new PendingIncomingError(feed.status)
  const rows = (feed.body as { items?: unknown } | null)?.items
  // An explicit empty 200 (no `items` yet, or an empty array) is an empty list.
  if (rows === undefined || rows === null) return []
  if (!Array.isArray(rows)) throw new PendingIncomingError(feed.status)
  const items: IncomingCapsule[] = []
  for (const row of rows.slice(0, MAX_ITEMS) as { capsule_id?: unknown; delivery_id?: unknown }[]) {
    if (typeof row.delivery_id !== 'string' || typeof row.capsule_id !== 'string') continue
    try {
      const item = await loadOne(row.delivery_id, row.capsule_id)
      if (item) items.push(item)
    } catch (error) {
      if (signal?.aborted) throw error
      if (error instanceof AuthError && error.code === 'TRANSPORT_FAILED') {
        onUnreached?.()
        // The connection is gone: do not wait out the limit once per gift.
        if (!(error instanceof GiftBusy)) break
      }
    }
  }
  return items

  async function loadOne(deliveryId: string, capsuleId: string): Promise<IncomingCapsule | null> {
    const claim = await transport.request({ path: `/v2/pending-deliveries/${deliveryId}/claim`, method: 'GET', token: token(), signal })
    const control = await transport.request({ path: `/v2/pending-deliveries/${deliveryId}/control`, method: 'GET', token: token(), signal })
    if (unreachedStatus(claim.status) || unreachedStatus(control.status)) throw new GiftBusy()
    if (claim.status !== 200 || control.status !== 200) return null
    const claimBody = claim.body as Record<string, string>
    const controlBody = control.body as Record<string, string>
    const statementRaw = fromBase64(controlBody.publish_statement_b64 as string)
    const statement = parseStatement(statementRaw)
    const h = await statementHash(statementRaw)
    if (statement.capsuleId !== capsuleId || statement.serviceKeyId !== pin.keyId) return null
    const sender = await directoryBundle(transport, token(), statement.senderKeyBundleId, signal)
    if (!sender || sender.userId !== statement.senderUserId) return null
    if (!await verifyDomainSignature(sender.signing, PENDING_PUBLISH_DOMAIN, statementRaw, fromBase64(controlBody.publish_signature_69_b64 as string))) return null
    const bindingRaw = fromBase64(claimBody.claim_binding_b64 as string)
    if (!await verifyDomainSignature(fromBase64(pin.publicKeysetB64), CLAIM_BINDING_DOMAIN, bindingRaw, fromBase64(claimBody.claim_signature_69_b64 as string))) return null
    const binding = parseBinding(bindingRaw)
    if (binding.capsuleId !== capsuleId
      || binding.deliveryTargetId !== statement.deliveryTargetId
      || !same(binding.statementSha256, h)
      || !same(binding.addressCommitment, statement.addressCommitment)
      || binding.recipientUserId !== account.accountId
      || binding.recipientKeyBundleId !== account.bundleId
      || binding.serviceKeyId !== pin.keyId) return null
    if (account.encryptionPublicKeyset
      && !same(binding.recipientKeysetSha256, await statementHash(account.encryptionPublicKeyset))) return null
    return {
      capsuleId,
      senderUserId: statement.senderUserId,
      recipientUserId: account.accountId,
      senderKeyBundleId: statement.senderKeyBundleId,
      recipientKeyBundleId: binding.recipientKeyBundleId,
      envelopeCiphertext: fromBase64(claimBody.envelope_b64 as string),
      statementSha256: h,
      blobs: statement.blobs,
      pending: {
        deliveryId,
        deliveryTargetId: statement.deliveryTargetId,
        keyCommitment: statement.keyCommitment,
        addressCommitment: statement.addressCommitment,
        bindingSha256: await statementHash(bindingRaw),
      },
    }
  }
}
