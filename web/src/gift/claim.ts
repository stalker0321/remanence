import { AuthError } from '../auth/errors'
import type { ApiResult, ApiTransport } from '../auth/http'
import type { MemoryKeys } from '../auth/memoryKeys'
import { lostRequest, unreachedStatus } from '../auth/reach'
import { sealRecipientEnvelope } from '../crypto/hpkeSeal'
import { arrayBuffer } from '../protocol/bytes'
import { parseEd25519PublicKeyset, tinkPrefixKeyId } from '../crypto/tink'
import { SessionError, type SessionStore } from '../session/session'
import { openSeal, parseSeal, type CardSeal, type OpenedSeal } from './cardSeal'
import {
  CLAIM_BINDING_DOMAIN, CLAIM_CHALLENGE_DOMAIN, CLAIMED_ENVELOPE_DOMAIN, PENDING_PUBLISH_DOMAIN,
  addressCommitment, claimIntent, domainInput, envelopeContext, envelopePlaintext, keyCommitment, parseBinding,
  parseChallenge, fromBase64, parseStatement, statementHash, toBase64,
} from './wire'
import { nameUuidFromBytes } from '../protocol/uuid'

/** The directory speaks the recovery helpers' base64url. */
function directoryKeyset(value: string): Uint8Array {
  return fromBase64(value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '='))
}

export interface ServicePin { keyId: string; publicKeysetB64: string }

export interface GiftDto {
  delivery_id: string
  capsule_id: string
  delivery_target_id: string
  proof_id: string
  claim_expires_at: number
  publish_statement_b64: string
  publish_signature_69_b64: string
  card_seal_b64: string
}

export type ClaimOutcome = 'claimed' | 'wrong-code' | 'refused' | 'stale'

function same(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false
  let diff = 0
  for (let i = 0; i < left.length; i++) diff |= (left[i] as number) ^ (right[i] as number)
  return diff === 0
}

/** Verifies a 69-byte Tink-framed Ed25519 signature over domain || 0x00 || message. */
export async function verifyDomainSignature(publicKeyset: Uint8Array, domain: string, message: Uint8Array, signature: Uint8Array): Promise<boolean> {
  if (signature.length !== 69) return false
  const parsed = parseEd25519PublicKeyset(publicKeyset)
  if (tinkPrefixKeyId(signature) !== parsed.keyId) return false
  const key = await crypto.subtle.importKey('raw', arrayBuffer(parsed.raw), 'Ed25519', false, ['verify'])
  return crypto.subtle.verify('Ed25519', key, arrayBuffer(signature.subarray(5)), arrayBuffer(domainInput(domain, message)))
}

export async function directoryBundle(transport: ApiTransport, token: string, bundleId: string, signal?: AbortSignal): Promise<{ userId: string; signing: Uint8Array; encryption: Uint8Array } | null> {
  const response = await transport.request({ path: `/v1/directory/key-bundles/${bundleId}`, method: 'GET', token, signal })
  if (unreachedStatus(response.status)) throw new AuthError('TRANSPORT_FAILED')
  const root = response.status === 200 ? response.body as Record<string, unknown> | null : null
  if (!root || root.key_bundle_id !== bundleId || typeof root.user_id !== 'string'
    || root.status === 'REVOKED'
    || typeof root.signing_public_keyset !== 'string' || typeof root.encryption_public_keyset !== 'string') return null
  return { userId: root.user_id, signing: directoryKeyset(root.signing_public_keyset), encryption: directoryKeyset(root.encryption_public_keyset) }
}

const OWN_KEY_PROOF_DOMAIN = 'remanence/own-key-proof/v1'

/**
 * Cryptographically proves that an externally-fetched HPKE public keyset pairs
 * with this device's local private X25519 key before sealing any secret to it.
 */
async function proveLocalHpkeOwnership(
  candidatePublicKeyset: Uint8Array,
  openEnvelope: (info: Uint8Array, ciphertext: Uint8Array) => Promise<Uint8Array>,
): Promise<boolean> {
  const probe = crypto.getRandomValues(new Uint8Array(32))
  const info = domainInput(OWN_KEY_PROOF_DOMAIN, new Uint8Array(0))
  let opened: Uint8Array | null = null
  try {
    const sealed = await sealRecipientEnvelope(candidatePublicKeyset, info, probe)
    opened = await openEnvelope(info, sealed)
    return same(opened, probe)
  } catch {
    return false
  } finally {
    probe.fill(0)
    opened?.fill(0)
  }
}

/**
 * A claim that was sent and never answered. The server may have accepted it, and
 * then only the very same request gets the answer again; a new one is refused.
 */
export interface ClaimHold { claim: { accountId: string; deliveryId: string; body: Record<string, string>; bindingRaw: Uint8Array } | null }

/** Pauses before the same claim is sent again by itself. */
export const CLAIM_RESEND_DELAYS_MS: readonly number[] = [1_000, 3_000]

/**
 * Tries the code on every gift of the proven number. The server never learns
 * which postcard this is. On a match the device seals the ordinary envelope to
 * its own key, proves the code, and the server signs the claim.
 *
 * Throws `TRANSPORT_FAILED` when the server could not be reached: nothing is
 * lost, and the same call with the same `held` may be made again.
 */
export async function claimCardGift(deps: {
  session: SessionStore
  keys: MemoryKeys
  transport: ApiTransport
  pin: ServicePin
  secret: string
  gifts: readonly GiftDto[]
  signal?: AbortSignal
  /** Kept by the caller between tries of one visit. */
  held?: ClaimHold
}): Promise<ClaimOutcome> {
  const { session, keys, transport, pin, secret, gifts, signal, held = { claim: null } } = deps
  const view = session.getSnapshot()
  if (view.phase !== 'keys-unlocked' || view.accountId === null || view.bundleId === null) return 'stale'
  const generation = view.generation
  const caps = keys.capabilities(view)
  if (caps === null) return 'stale'
  const token = (): string => {
    try { session.bind(generation)() } catch (error) {
      if (error instanceof SessionError) throw new Error('STALE')
      throw error
    }
    const secrets = session.secretsFor(generation)
    if (!secrets) throw new Error('STALE')
    return secrets.accessToken
  }
  for (const gift of gifts) {
    const seal = parseSeal(fromBase64(gift.card_seal_b64))
    const opened: OpenedSeal | null = await openSeal(secret, seal)
    if (signal?.aborted) { opened?.keyset.fill(0); opened?.proof.fill(0); return 'stale' }
    if (!opened) continue
    try {
      return await claimOne(gift, seal, opened)
    } finally {
      opened.keyset.fill(0)
      opened.proof.fill(0)
    }
  }
  return 'wrong-code'

  async function claimOne(gift: GiftDto, seal: CardSeal, opened: OpenedSeal): Promise<ClaimOutcome> {
    const statementRaw = fromBase64(gift.publish_statement_b64)
    const statement = parseStatement(statementRaw)
    const h = await statementHash(statementRaw)
    if (statement.capsuleId !== gift.capsule_id || statement.deliveryTargetId !== gift.delivery_target_id || statement.serviceKeyId !== pin.keyId) return 'refused'
    // Every field of CardSealAadV1 must agree with the signed statement and its digest.
    if (!same(seal.statementSha256, h)
      || seal.aad.capsuleId !== statement.capsuleId
      || seal.aad.deliveryTargetId !== statement.deliveryTargetId
      || seal.aad.senderUserId !== statement.senderUserId
      || !same(seal.aad.addressCommitment, statement.addressCommitment)
      || !same(seal.aad.keyCommitment, statement.keyCommitment)
      || seal.aad.claimExpiresAt !== statement.claimExpiresAt) {
      return 'refused'
    }
    const sender = await directoryBundle(transport, token(), statement.senderKeyBundleId, signal)
    if (!sender || sender.userId !== statement.senderUserId) return 'refused'
    if (!await verifyDomainSignature(sender.signing, PENDING_PUBLISH_DOMAIN, statementRaw, fromBase64(gift.publish_signature_69_b64))) return 'refused'
    // What the sender signed must commit to exactly what the code opened (both K and address opening).
    if (!same(await keyCommitment(gift.capsule_id, gift.delivery_target_id, opened.keyset), statement.keyCommitment)) return 'refused'
    if (!same(await addressCommitment(opened.opening), statement.addressCommitment)) return 'refused'

    const waiting = held.claim
    if (waiting?.deliveryId === gift.delivery_id && waiting.accountId === caps!.accountId) {
      const outcome = await sendClaim()
      // Refused: the lost request never arrived, and its challenge is spent. Ask for a new one.
      if (outcome === 'claimed') return outcome
    }

    const options = await transport.request({ path: `/v2/pending-deliveries/${gift.delivery_id}/claim/options`, method: 'POST', token: token(), signal })
    if (unreachedStatus(options.status)) throw new AuthError('TRANSPORT_FAILED')
    const body = options.status === 200 ? options.body as Record<string, unknown> | null : null
    if (!body || typeof body.claim_challenge_b64 !== 'string' || typeof body.hpke_challenge_b64 !== 'string' || typeof body.claim_binding_b64 !== 'string') return 'refused'
    const challengeRaw = fromBase64(body.claim_challenge_b64)
    const challenge = parseChallenge(challengeRaw)
    const nowEpochSec = Math.floor(Date.now() / 1000)
    if (challenge.capsuleId !== gift.capsule_id || challenge.deliveryTargetId !== gift.delivery_target_id
      || challenge.recipientUserId !== caps!.accountId || challenge.recipientKeyBundleId !== caps!.bundleId
      || challenge.expiresAt <= nowEpochSec - 60) return 'refused'
    const nonce = await caps!.openEnvelope(domainInput(CLAIM_CHALLENGE_DOMAIN, challengeRaw), fromBase64(body.hpke_challenge_b64))
    let intent: Uint8Array | null = null
    try {
      const nonceSha256 = await statementHash(nonce)
      if (!same(nonceSha256, challenge.nonceSha256)) return 'refused'

      const bindingRaw = fromBase64(body.claim_binding_b64)
      const binding = parseBinding(bindingRaw)
      // ADR-020 C-1: never seal the unlocked capsule key to an unverified server-supplied key.
      // Prefer the locally verified HPKE public keyset held with the device keys; if absent
      // (legacy pre-upgrade session), prove mathematically that the directory key pairs with
      // our local private key via HPKE roundtrip before sealing any secret to it.
      let ownEncryption = caps!.encryptionPublicKeyset ?? null
      if (ownEncryption !== null) {
        if (nameUuidFromBytes(ownEncryption) !== caps!.bundleId) return 'refused'
      } else {
        const own = await directoryBundle(transport, token(), caps!.bundleId, signal)
        if (!own || own.userId !== caps!.accountId) return 'refused'
        if (!await proveLocalHpkeOwnership(own.encryption, (i, ct) => caps!.openEnvelope(i, ct))) return 'refused'
        ownEncryption = own.encryption
      }
      if (!same(binding.statementSha256, h)
        || binding.capsuleId !== gift.capsule_id
        || binding.deliveryTargetId !== gift.delivery_target_id
        || !same(binding.addressCommitment, statement.addressCommitment)
        || binding.recipientUserId !== caps!.accountId
        || binding.recipientKeyBundleId !== caps!.bundleId
        || binding.serviceKeyId !== pin.keyId
        || !same(binding.recipientKeysetSha256, await statementHash(ownEncryption))) return 'refused'

      const context = envelopeContext({
        capsuleId: gift.capsule_id,
        deliveryTargetId: gift.delivery_target_id,
        senderUserId: statement.senderUserId,
        recipientUserId: caps!.accountId,
        recipientKeyBundleId: caps!.bundleId,
        statementSha256: h,
        bindingSha256: await statementHash(bindingRaw),
      })
      const plaintext = envelopePlaintext(context, opened.keyset, opened.opening)
      let envelope: Uint8Array
      try {
        envelope = await sealRecipientEnvelope(ownEncryption, domainInput(CLAIMED_ENVELOPE_DOMAIN, context), plaintext)
      } finally {
        plaintext.fill(0)
      }
      const operationId = crypto.randomUUID()
      intent = claimIntent({
        operationId, capsuleId: gift.capsule_id, deliveryTargetId: gift.delivery_target_id, statementSha256: h,
        proofId: gift.proof_id, challenge, nonce, nonceSha256,
      })
      if (!caps!.signClaimIntent) return 'refused'
      const signature = await caps!.signClaimIntent(intent)
      held.claim = {
        accountId: caps!.accountId,
        deliveryId: gift.delivery_id,
        bindingRaw,
        body: {
          claim_intent_b64: toBase64(intent),
          claim_intent_signature_69_b64: toBase64(signature),
          idempotency_key: operationId,
          envelope_b64: toBase64(envelope),
          card_proof_b64: toBase64(opened.proof),
        },
      }
      return await sendClaim()
    } finally {
      nonce.fill(0)
      intent?.fill(0)
    }

    /** Sends the held claim, the same bytes every time, until the server answers it. */
    async function sendClaim(): Promise<ClaimOutcome> {
      const claim = held.claim!
      let claimed: ApiResult | null = null
      for (let attempt = 0; claimed === null; attempt++) {
        try {
          const answer = await transport.request({
            path: `/v2/pending-deliveries/${claim.deliveryId}/claim`, method: 'POST', token: token(), signal, body: claim.body,
          })
          if (!unreachedStatus(answer.status)) claimed = answer
        } catch (error) {
          if (!lostRequest(error)) throw error
        }
        if (claimed !== null) break
        const pause = CLAIM_RESEND_DELAYS_MS[attempt]
        if (pause === undefined || signal?.aborted) throw new AuthError('TRANSPORT_FAILED')
        await new Promise((resolve) => setTimeout(resolve, pause))
      }
      held.claim = null
      const result = claimed.status === 200 ? claimed.body as Record<string, unknown> | null : null
      if (!result || typeof result.claim_binding_b64 !== 'string' || typeof result.claim_signature_69_b64 !== 'string') return 'refused'
      const signedBinding = fromBase64(result.claim_binding_b64)
      if (!same(signedBinding, claim.bindingRaw)) return 'refused'
      const verified = await verifyDomainSignature(fromBase64(pin.publicKeysetB64), CLAIM_BINDING_DOMAIN, signedBinding, fromBase64(result.claim_signature_69_b64))
      return verified ? 'claimed' : 'refused'
    }
  }
}
