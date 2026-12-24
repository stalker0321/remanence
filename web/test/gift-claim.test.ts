import { beforeAll, describe, expect, it } from 'vitest'
import vector from '../../protocol/fixtures/card-seal-v1.json'
import { b64 } from '../../server/src/remanence/recovery/web/crypto.mjs'
import { AuthError } from '../src/auth/errors'
import { claimCardGift, type ClaimHold, verifyDomainSignature, type GiftDto } from '../src/gift/claim'
import { parseSeal } from '../src/gift/cardSeal'
import {
  CLAIM_BINDING_DOMAIN, CLAIM_CHALLENGE_DOMAIN, CLAIMED_ENVELOPE_DOMAIN, PENDING_PUBLISH_DOMAIN,
  addressCommitment, domainInput, keyCommitment, parseBinding, parseStatement, statementHash, toBase64,
} from '../src/gift/wire'
import { generateLocalIdentity } from '../src/crypto/identity'
import { sealRecipientEnvelope } from '../src/crypto/hpkeSeal'
import { openHpke } from '../src/crypto/hpke'
import { DhkemX25519HkdfSha256 } from '@hpke/core'
import { protoBytes, protoVarint, zigzag32 } from '../src/protocol/proto'
import { arrayBuffer, concat } from '../src/protocol/bytes'
import { uuidToBytes } from '../src/protocol/uuid'
import { fetchPendingIncoming } from '../src/sync/pendingIncoming'
import type { ApiRequest, ApiTransport } from '../src/auth/http'
import type { MemoryKeys } from '../src/auth/memoryKeys'
import type { SessionStore } from '../src/session/session'

const raw = (value: string) => Uint8Array.from(atob(value), (ch) => ch.charCodeAt(0))
const account = '05050505-0505-0505-0505-050505050505'
const bundle = '06060606-0606-0606-0606-060606060606'

function fakeSession(): SessionStore {
  const view = { phase: 'keys-unlocked', accountId: account, bundleId: bundle, generation: 1 }
  return { getSnapshot: () => view, bind: () => () => undefined, secretsFor: () => ({ accessToken: 'token' }) } as unknown as SessionStore
}

async function ed25519Keyset() {
  const pair = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']) as CryptoKeyPair
  const publicRaw = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))
  // Minimal Tink public keyset: single ENABLED Ed25519 key, TINK prefix, key id 7.
  const inner = new Uint8Array([0x12, 0x20, ...publicRaw])
  const type = new TextEncoder().encode('type.googleapis.com/google.crypto.tink.Ed25519PublicKey')
  const keyData = new Uint8Array([0x0a, type.length, ...type, 0x12, inner.length, ...inner, 0x18, 0x03])
  const key = new Uint8Array([0x0a, keyData.length, ...keyData, 0x10, 0x01, 0x18, 0x07, 0x20, 0x01])
  return { keyset: new Uint8Array([0x08, 0x07, 0x12, key.length, ...key]), pair }
}

async function sign69(pair: CryptoKeyPair, domain: string, message: Uint8Array): Promise<Uint8Array> {
  const input = new Uint8Array([...new TextEncoder().encode(domain), 0, ...message])
  const signature = new Uint8Array(await crypto.subtle.sign('Ed25519', pair.privateKey, input))
  return new Uint8Array([1, 0, 0, 0, 7, ...signature])
}

describe('claimCardGift', () => {
  let sender: Awaited<ReturnType<typeof ed25519Keyset>>
  beforeAll(async () => { sender = await ed25519Keyset() })

  it('finds no match with a wrong code and asks the server nothing', async () => {
    const calls: ApiRequest[] = []
    const transport: ApiTransport = { request: async (input) => { calls.push(input); return { status: 500, body: null } } }
    const keys = { capabilities: () => ({ accountId: account, bundleId: bundle }) } as unknown as MemoryKeys
    const gift: GiftDto = {
      delivery_id: 'd', capsule_id: 'c', delivery_target_id: 't', proof_id: 'p', claim_expires_at: 0,
      publish_statement_b64: '', publish_signature_69_b64: '', card_seal_b64: vector.seal_b64,
    }
    const outcome = await claimCardGift({
      session: fakeSession(), keys, transport, pin: { keyId: 'k', publicKeysetB64: '' }, secret: '0000000', gifts: [gift],
    })
    expect(outcome).toBe('wrong-code')
    expect(calls).toEqual([])
    // The code never appears anywhere near a request.
    expect(JSON.stringify(calls)).not.toContain('0000000')
  }, 30000)

  it('verifies Tink-framed signatures under their own domain only', async () => {
    const message = new TextEncoder().encode('statement')
    const signature = await sign69(sender.pair, 'postmark/pending-publish/v2', message)
    expect(await verifyDomainSignature(sender.keyset, 'postmark/pending-publish/v2', message, signature)).toBe(true)
    expect(await verifyDomainSignature(sender.keyset, 'postmark/claim-binding/v1', message, signature)).toBe(false)
    expect(await verifyDomainSignature(sender.keyset, 'postmark/pending-publish/v2', new Uint8Array(3), signature)).toBe(false)
    expect(b64(signature).length).toBeGreaterThan(0)
    expect(parseSeal(raw(vector.seal_b64)).serverHalf.length).toBe(32)
  })

  it('C-1: refuses server-substituted HPKE key during claim (both with local public keyset and legacy fallback)', async () => {
    const kem = new DhkemX25519HkdfSha256()
    const recipientId = await generateLocalIdentity()
    const attackerId = await generateLocalIdentity()
    const service = await ed25519Keyset()
    const serviceKeyId = '08080808-0808-0808-0808-080808080808'
    const recipientSeeds = recipientId.copySeeds()
    const recipientPriv = await kem.importKey('raw', recipientSeeds.encryption.slice().buffer, false)
    const recipientPub = recipientId.publicBundle()
    const attackerPub = attackerId.publicBundle()
    const recipientEncBytes = raw(recipientPub.encryption_public_keyset.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(recipientPub.encryption_public_keyset.length / 4) * 4, '='))
    const attackerEncBytes = raw(attackerPub.encryption_public_keyset.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(attackerPub.encryption_public_keyset.length / 4) * 4, '='))

    const seal = parseSeal(raw(vector.seal_b64))
    const senderUserId = seal.aad.senderUserId
    const senderBundleId = '07070707-0707-0707-0707-070707070707'
    // Build a valid statement matching the vector's CardSealAadV1
    const blob = concat([
      protoBytes(1, uuidToBytes('09090909-0909-0909-0909-090909090909')),
      protoVarint(2, 1),
      protoVarint(3, zigzag32(-1)),
      protoVarint(4, 128),
      protoBytes(5, new Uint8Array(32).fill(0xaa)),
    ])
    const statementRaw = concat([
      protoVarint(1, 2),
      protoBytes(2, uuidToBytes(seal.aad.capsuleId)),
      protoBytes(3, uuidToBytes(senderUserId)),
      protoBytes(4, uuidToBytes(senderBundleId)),
      protoBytes(5, uuidToBytes(seal.aad.deliveryTargetId)),
      protoBytes(6, seal.aad.addressCommitment),
      protoBytes(7, seal.aad.keyCommitment),
      protoVarint(8, 1700000000),
      protoVarint(9, seal.aad.claimExpiresAt),
      protoVarint(10, 1),
      protoBytes(11, uuidToBytes(serviceKeyId)),
      protoBytes(12, blob),
    ])
    // Note: vector.seal_b64 has its own statementSha256; test both mismatch rejection AND server key substitution
    const h = await statementHash(statementRaw)
    const senderSig = await sign69(sender.pair, PENDING_PUBLISH_DOMAIN, statementRaw)

    // 1. Mismatched CardSealAadV1 statementSha256 is refused before contacting /claim/options
    const calls1: ApiRequest[] = []
    const transport1: ApiTransport = { request: async (req) => { calls1.push(req); return { status: 404, body: null } } }
    const view = { phase: 'keys-unlocked', accountId: account, bundleId: recipientId.bundleId, generation: 1 }
    const session = { getSnapshot: () => view, bind: () => () => undefined, secretsFor: () => ({ accessToken: 'tok' }) } as unknown as SessionStore
    const keysWithPub = {
      capabilities: () => ({
        accountId: account,
        bundleId: recipientId.bundleId,
        encryptionPublicKeyset: recipientEncBytes,
        openEnvelope: (info: Uint8Array, ct: Uint8Array) => openHpke(recipientPriv, recipientId.encryptionKeyId, info, ct),
        signClaimIntent: async () => new Uint8Array(69),
      }),
    } as unknown as MemoryKeys
    const mismatchGift: GiftDto = {
      delivery_id: '11111111-1111-1111-1111-111111111111',
      capsule_id: seal.aad.capsuleId,
      delivery_target_id: seal.aad.deliveryTargetId,
      proof_id: '22222222-2222-2222-2222-222222222222',
      claim_expires_at: seal.aad.claimExpiresAt,
      publish_statement_b64: toBase64(statementRaw),
      publish_signature_69_b64: toBase64(senderSig),
      card_seal_b64: vector.seal_b64,
    }
    const mismatchOutcome = await claimCardGift({
      session, keys: keysWithPub, transport: transport1,
      pin: { keyId: serviceKeyId, publicKeysetB64: toBase64(service.keyset) },
      secret: vector.secret, gifts: [mismatchGift],
    })
    expect(mismatchOutcome).toBe('refused')
    expect(calls1).toEqual([])

    // 2. Build a matching card seal whose AAD matches statementRaw, then have malicious server return attacker's HPKE key
    const { deriveKeys } = await import('../src/gift/cardSeal')
    const fakeK = new Uint8Array(40).fill(0x42)
    const fakeOpening = new Uint8Array([0x08, 0x01, 0x10, 0x02, 0x1a, 0x04, 0x2b, 0x31, 0x32, 0x33])
    const realKc = await keyCommitment(seal.aad.capsuleId, seal.aad.deliveryTargetId, fakeK)
    const realAc = await addressCommitment(fakeOpening)
    const stmt2 = concat([
      protoVarint(1, 2),
      protoBytes(2, uuidToBytes(seal.aad.capsuleId)),
      protoBytes(3, uuidToBytes(senderUserId)),
      protoBytes(4, uuidToBytes(senderBundleId)),
      protoBytes(5, uuidToBytes(seal.aad.deliveryTargetId)),
      protoBytes(6, realAc),
      protoBytes(7, realKc),
      protoVarint(8, 1700000000),
      protoVarint(9, Math.floor(Date.now() / 1000) + 3600),
      protoVarint(10, 1),
      protoBytes(11, uuidToBytes(serviceKeyId)),
      protoBytes(12, blob),
    ])
    const h2 = await statementHash(stmt2)
    const expiresAt = Math.floor(Date.now() / 1000) + 3600
    const aad2 = concat([
      protoVarint(1, 1),
      protoBytes(2, uuidToBytes(seal.aad.capsuleId)),
      protoBytes(3, uuidToBytes(seal.aad.deliveryTargetId)),
      protoBytes(4, uuidToBytes(senderUserId)),
      protoBytes(5, h2),
      protoBytes(6, realAc),
      protoBytes(7, realKc),
      protoVarint(8, expiresAt),
    ])
    const salt = new Uint8Array(32).fill(0x11)
    const serverHalf = new Uint8Array(32).fill(0x22)
    const { kek, proof } = await deriveKeys(vector.secret, salt, serverHalf, h2)
    const verifier = await statementHash(proof)
    const nonce12 = new Uint8Array(12).fill(0x33)
    const plainSeal = concat([protoVarint(1, 1), protoBytes(2, fakeK), protoBytes(3, fakeOpening)])
    const aesKey = await crypto.subtle.importKey('raw', kek.slice().buffer, 'AES-GCM', false, ['encrypt'])
    const ct = new Uint8Array(await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: arrayBuffer(nonce12), additionalData: arrayBuffer(domainInput('remanence/card-seal/aad/v1', aad2)), tagLength: 128 },
      aesKey,
      arrayBuffer(plainSeal),
    ))
    const kdfProto = concat([protoVarint(1, 1), protoVarint(2, 3), protoVarint(3, 65536), protoVarint(4, 1), protoBytes(5, salt)])
    const cardSeal2 = concat([
      protoVarint(1, 1), protoBytes(2, aad2), protoBytes(3, kdfProto),
      protoBytes(4, serverHalf), protoBytes(5, concat([nonce12, ct])), protoBytes(6, verifier),
    ])
    const senderSig2 = await sign69(sender.pair, PENDING_PUBLISH_DOMAIN, stmt2)

    const challengeNonce = new Uint8Array(32).fill(0x55)
    const challengeNonceSha = await statementHash(challengeNonce)
    const challengeRaw = concat([
      protoBytes(1, uuidToBytes('33333333-3333-3333-3333-333333333333')),
      protoBytes(2, uuidToBytes(seal.aad.capsuleId)),
      protoBytes(3, uuidToBytes(seal.aad.deliveryTargetId)),
      protoBytes(4, uuidToBytes(account)),
      protoBytes(5, uuidToBytes(recipientId.bundleId)),
      protoBytes(6, uuidToBytes('44444444-4444-4444-4444-444444444444')),
      protoBytes(7, challengeNonceSha),
      protoVarint(8, Math.floor(Date.now() / 1000) + 600),
    ])
    const hpkeChallenge = await sealRecipientEnvelope(recipientEncBytes, domainInput(CLAIM_CHALLENGE_DOMAIN, challengeRaw), challengeNonce)
    const attackerBindingRaw = concat([
      protoVarint(1, 1), protoVarint(2, 2),
      protoBytes(3, uuidToBytes(seal.aad.capsuleId)),
      protoBytes(4, uuidToBytes(seal.aad.deliveryTargetId)),
      protoBytes(5, h2),
      protoBytes(6, realAc),
      protoBytes(7, uuidToBytes(account)),
      protoBytes(8, uuidToBytes(recipientId.bundleId)),
      protoBytes(9, await statementHash(attackerEncBytes)),
      protoBytes(10, uuidToBytes('55555555-5555-5555-5555-555555555555')),
      protoVarint(11, Math.floor(Date.now() / 1000)),
      protoVarint(12, 1),
      protoBytes(13, uuidToBytes(serviceKeyId)),
    ])
    const maliciousCalls: ApiRequest[] = []
    const maliciousTransport: ApiTransport = {
      request: async (req) => {
        maliciousCalls.push(req)
        if (req.path === `/v1/directory/key-bundles/${senderBundleId}`) {
          return { status: 200, body: { key_bundle_id: senderBundleId, user_id: senderUserId, signing_public_keyset: b64(sender.keyset), encryption_public_keyset: recipientPub.encryption_public_keyset } }
        }
        if (req.path === `/v1/directory/key-bundles/${recipientId.bundleId}`) {
          // Malicious server substitutes attacker's HPKE key for recipient's own bundle!
          return { status: 200, body: { key_bundle_id: recipientId.bundleId, user_id: account, signing_public_keyset: recipientPub.signing_public_keyset, encryption_public_keyset: attackerPub.encryption_public_keyset } }
        }
        if (req.path.endsWith('/claim/options')) {
          return {
            status: 200,
            body: {
              claim_challenge_b64: toBase64(challengeRaw),
              hpke_challenge_b64: toBase64(hpkeChallenge),
              claim_binding_b64: toBase64(attackerBindingRaw),
            },
          }
        }
        return { status: 500, body: null }
      },
    }
    const gift2: GiftDto = {
      delivery_id: '11111111-1111-1111-1111-111111111111',
      capsule_id: seal.aad.capsuleId,
      delivery_target_id: seal.aad.deliveryTargetId,
      proof_id: '22222222-2222-2222-2222-222222222222',
      claim_expires_at: expiresAt,
      publish_statement_b64: toBase64(stmt2),
      publish_signature_69_b64: toBase64(senderSig2),
      card_seal_b64: toBase64(cardSeal2),
    }

    // With local encryptionPublicKeyset: refused AND never calls /claim or /directory/key-bundles/{own}
    const resLocal = await claimCardGift({
      session, keys: keysWithPub, transport: maliciousTransport,
      pin: { keyId: serviceKeyId, publicKeysetB64: toBase64(service.keyset) },
      secret: vector.secret, gifts: [gift2],
    })
    expect(resLocal).toBe('refused')
    expect(maliciousCalls.some((c) => c.path.endsWith('/claim'))).toBe(false)
    expect(maliciousCalls.some((c) => c.path === `/v1/directory/key-bundles/${recipientId.bundleId}`)).toBe(false)

    // Without local encryptionPublicKeyset (legacy IndexedDB session): proveLocalHpkeOwnership catches attacker key!
    const keysLegacy = {
      capabilities: () => ({
        accountId: account,
        bundleId: recipientId.bundleId,
        openEnvelope: (info: Uint8Array, ct: Uint8Array) => openHpke(recipientPriv, recipientId.encryptionKeyId, info, ct),
        signClaimIntent: async () => new Uint8Array(69),
      }),
    } as unknown as MemoryKeys
    maliciousCalls.length = 0
    const resLegacy = await claimCardGift({
      session, keys: keysLegacy, transport: maliciousTransport,
      pin: { keyId: serviceKeyId, publicKeysetB64: toBase64(service.keyset) },
      secret: vector.secret, gifts: [gift2],
    })
    expect(resLegacy).toBe('refused')
    expect(maliciousCalls.some((c) => c.path.endsWith('/claim'))).toBe(false)
    expect(h.length).toBe(32)

    // 3. An honest server whose claim replies are lost on the way: the same claim is sent again, never a new one.
    const honestBinding = concat([
      protoVarint(1, 1), protoVarint(2, 2),
      protoBytes(3, uuidToBytes(seal.aad.capsuleId)),
      protoBytes(4, uuidToBytes(seal.aad.deliveryTargetId)),
      protoBytes(5, h2), protoBytes(6, realAc),
      protoBytes(7, uuidToBytes(account)),
      protoBytes(8, uuidToBytes(recipientId.bundleId)),
      protoBytes(9, await statementHash(recipientEncBytes)),
      protoBytes(10, uuidToBytes('55555555-5555-5555-5555-555555555555')),
      protoVarint(11, Math.floor(Date.now() / 1000)), protoVarint(12, 1),
      protoBytes(13, uuidToBytes(serviceKeyId)),
    ])
    const bindingSignature = await sign69(service.pair, CLAIM_BINDING_DOMAIN, honestBinding)
    let lost = 3
    let accepted: string | null = null
    const claims: string[] = []
    let options = 0
    const flaky: ApiTransport = {
      request: async (req) => {
        if (req.path.endsWith('/claim/options')) {
          // Once claimed, the server hands out no new challenge.
          if (accepted !== null) return { status: 404, body: { code: 'GIFT_UNAVAILABLE' } }
          options += 1
          return { status: 200, body: { claim_challenge_b64: toBase64(challengeRaw), hpke_challenge_b64: toBase64(hpkeChallenge), claim_binding_b64: toBase64(honestBinding) } }
        }
        if (req.path.endsWith('/claim')) {
          const sent = JSON.stringify(req.body)
          claims.push(sent)
          accepted ??= sent
          if (lost-- > 0) throw new AuthError('TRANSPORT_FAILED')
          if (sent !== accepted) return { status: 409, body: { code: 'IDEMPOTENCY_CONFLICT' } }
          return { status: 200, body: { claim_binding_b64: toBase64(honestBinding), claim_signature_69_b64: toBase64(bindingSignature) } }
        }
        return maliciousTransport.request(req)
      },
    }
    const held: ClaimHold = { claim: null }
    const claimIt = () => claimCardGift({
      session, keys: keysWithPub, transport: flaky, pin: { keyId: serviceKeyId, publicKeysetB64: toBase64(service.keyset) },
      secret: vector.secret, gifts: [gift2], held,
    })
    await expect(claimIt()).rejects.toMatchObject({ code: 'TRANSPORT_FAILED' })
    expect(held.claim).not.toBeNull()
    expect(await claimIt()).toBe('claimed')
    expect(held.claim).toBeNull()
    expect(options).toBe(1)
    expect(claims).toHaveLength(4)
    expect(new Set(claims).size).toBe(1)
    recipientId.wipe()
    attackerId.wipe()
    recipientSeeds.encryption.fill(0)
    recipientSeeds.signing.fill(0)
  }, 30000)

  it('H-Crypto-3: strict delivery_v2 parser rejects unknown fields, duplicate singular fields, non-minimal varints, and oversized blobs', () => {
    const validBlob = concat([
      protoBytes(1, uuidToBytes('09090909-0909-0909-0909-090909090909')),
      protoVarint(2, 2),
      protoVarint(3, zigzag32(-1)),
      protoVarint(4, 128),
      protoBytes(5, new Uint8Array(32).fill(0xaa)),
    ])
    const baseStmt = concat([
      protoVarint(1, 2),
      protoBytes(2, uuidToBytes('01010101-0101-0101-0101-010101010101')),
      protoBytes(3, uuidToBytes('02020202-0202-0202-0202-020202020202')),
      protoBytes(4, uuidToBytes('03030303-0303-0303-0303-030303030303')),
      protoBytes(5, uuidToBytes('04040404-0404-0404-0404-040404040404')),
      protoBytes(6, new Uint8Array(32).fill(1)),
      protoBytes(7, new Uint8Array(32).fill(2)),
      protoVarint(8, 1700000000),
      protoVarint(9, 1800000000),
      protoVarint(10, 1),
      protoBytes(11, uuidToBytes('05050505-0505-0505-0505-050505050505')),
      protoBytes(12, validBlob),
    ])
    expect(parseStatement(baseStmt).blobs).toHaveLength(1)
    // Unknown field 99
    expect(() => parseStatement(concat([baseStmt, protoVarint(99, 1)]))).toThrow('PROTO_REJECTED')
    // Duplicate singular field 1
    expect(() => parseStatement(concat([baseStmt, protoVarint(1, 2)]))).toThrow('PROTO_REJECTED')
    // Non-minimal varint: field 1 = 2 encoded as 0x08 0x82 0x00
    const nonMinimal = concat([new Uint8Array([0x08, 0x82, 0x00]), baseStmt.subarray(2)])
    expect(() => parseStatement(nonMinimal)).toThrow('PROTO_REJECTED')
    // Oversized CONTENT_MANIFEST (> 65536 bytes)
    const hugeBlob = concat([
      protoBytes(1, uuidToBytes('09090909-0909-0909-0909-090909090909')),
      protoVarint(2, 2),
      protoVarint(3, zigzag32(-1)),
      protoVarint(4, 65537),
      protoBytes(5, new Uint8Array(32).fill(0xaa)),
    ])
    expect(() => parseStatement(concat([baseStmt.subarray(0, baseStmt.length - validBlob.length - 2), protoBytes(12, hugeBlob)]))).toThrow('PROTO_REJECTED')

    // ClaimBinding rejects unknown fields and missing claimedAt
    const validBinding = concat([
      protoVarint(1, 1), protoVarint(2, 2),
      protoBytes(3, uuidToBytes('01010101-0101-0101-0101-010101010101')),
      protoBytes(4, uuidToBytes('04040404-0404-0404-0404-040404040404')),
      protoBytes(5, new Uint8Array(32).fill(3)),
      protoBytes(6, new Uint8Array(32).fill(1)),
      protoBytes(7, uuidToBytes(account)),
      protoBytes(8, uuidToBytes(bundle)),
      protoBytes(9, new Uint8Array(32).fill(4)),
      protoBytes(10, uuidToBytes('07070707-0707-0707-0707-070707070707')),
      protoVarint(11, 1700000001),
      protoVarint(12, 1),
      protoBytes(13, uuidToBytes('05050505-0505-0505-0505-050505050505')),
    ])
    expect(parseBinding(validBinding).claimedAt).toBe(1700000001)
    expect(() => parseBinding(concat([validBinding, protoVarint(14, 1)]))).toThrow('PROTO_REJECTED')
    // fetchPendingIncoming type/export smoke
    expect(typeof fetchPendingIncoming).toBe('function')
    expect(CLAIMED_ENVELOPE_DOMAIN).toBe('postmark/claimed-envelope/v2')
    expect(CLAIM_BINDING_DOMAIN).toBe('postmark/claim-binding/v1')
  })
})
