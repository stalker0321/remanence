import { b64 } from '../../../server/src/remanence/recovery/web/crypto.mjs'
import { arrayBuffer, concat, utf8 } from '../protocol/bytes'
import { protoBytes, protoVarint, zigzag32 } from '../protocol/proto'
import { uuidToBytes } from '../protocol/uuid'
import type { IncomingBlob } from '../sync/incoming'

/** Hand-rolled delivery_v2 wire, field order as in delivery_v2.proto. */
const KIND = { 1: 'RECOGNITION_MANIFEST', 2: 'CONTENT_MANIFEST', 3: 'PHOTO', 4: 'MEDIA', 5: 'VIDEO' } as const
const KIND_VALUE = { RECOGNITION_MANIFEST: 1, CONTENT_MANIFEST: 2, PHOTO: 3, MEDIA: 4, VIDEO: 5 } as const

/** The pending API speaks standard base64, unlike the recovery helpers' base64url. */
export function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (ch) => ch.charCodeAt(0))
}

export function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

export function domainInput(name: string, message: Uint8Array): Uint8Array {
  return concat([utf8(name), Uint8Array.of(0), message])
}

async function sha256(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', arrayBuffer(bytes)))
}

export const statementHash = sha256

const MAX_PROTO_BYTES = 65536
const KIND_MAX_BYTES: Record<keyof typeof KIND_VALUE, number> = {
  RECOGNITION_MANIFEST: 1_048_576,
  CONTENT_MANIFEST: 65_536,
  PHOTO: 8_388_641,
  MEDIA: 1_048_609,
  VIDEO: 6_291_489,
}
const TOTAL_CAPSULE_MAX_BYTES = 44_040_192

export function uuidText(bytes: Uint8Array): string {
  if (bytes.length !== 16) throw new Error('PROTO_REJECTED')
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

interface RawField { field: number; value: number | Uint8Array }

/**
 * Strict canonical delivery_v2 wire parser:
 * - bounded size (<= 64 KiB)
 * - rejects unknown fields
 * - rejects duplicate singular fields (only `repeated` fields may appear more than once)
 * - rejects non-minimal (overlong) varints
 * - supports 10-byte int64 varints while keeping safe JS integer range
 */
function parseProto(
  bytes: Uint8Array,
  allowed: readonly number[],
  repeated: readonly number[] = [],
): RawField[] {
  if (bytes.length > MAX_PROTO_BYTES) throw new Error('PROTO_REJECTED')
  const fields: RawField[] = []
  const seen = new Set<number>()
  let pos = 0
  const varint = (): number => {
    let value = 0n
    let shift = 0n
    for (let i = 0; i < 10; i++) {
      if (pos >= bytes.length) throw new Error('PROTO_REJECTED')
      const piece = bytes[pos++] as number
      if (i > 0 && piece === 0) throw new Error('PROTO_REJECTED')
      if (i === 9 && piece > 1) throw new Error('PROTO_REJECTED')
      value |= BigInt(piece & 127) << shift
      if ((piece & 128) === 0) {
        // Convert two's complement 64-bit if sign bit is set.
        const signed = value >= (1n << 63n) ? value - (1n << 64n) : value
        const asNumber = Number(signed)
        if (!Number.isSafeInteger(asNumber)) throw new Error('PROTO_REJECTED')
        return asNumber
      }
      shift += 7n
    }
    throw new Error('PROTO_REJECTED')
  }
  while (pos < bytes.length) {
    const tag = varint()
    if (tag <= 0) throw new Error('PROTO_REJECTED')
    const field = Math.floor(tag / 8)
    const wire = tag % 8
    if (!allowed.includes(field)) throw new Error('PROTO_REJECTED')
    if (!repeated.includes(field)) {
      if (seen.has(field)) throw new Error('PROTO_REJECTED')
      seen.add(field)
    }
    if (wire === 0) fields.push({ field, value: varint() })
    else if (wire === 2) {
      const length = varint()
      if (length < 0 || length > bytes.length - pos) throw new Error('PROTO_REJECTED')
      fields.push({ field, value: bytes.slice(pos, pos + length) })
      pos += length
    } else throw new Error('PROTO_REJECTED')
  }
  return fields
}

function bytesOf(fields: RawField[], field: number, expectedLength?: number): Uint8Array {
  const found = fields.find((item) => item.field === field)?.value
  if (!(found instanceof Uint8Array)) throw new Error('PROTO_REJECTED')
  if (expectedLength !== undefined && found.length !== expectedLength) throw new Error('PROTO_REJECTED')
  return found
}

function numberOf(fields: RawField[], field: number, fallback = 0): number {
  const found = fields.find((item) => item.field === field)?.value
  if (found === undefined) return fallback
  if (typeof found !== 'number') throw new Error('PROTO_REJECTED')
  return found
}

export interface PendingStatement {
  capsuleId: string
  senderUserId: string
  senderKeyBundleId: string
  deliveryTargetId: string
  addressCommitment: Uint8Array
  keyCommitment: Uint8Array
  serviceKeyId: string
  createdAt: number
  claimExpiresAt: number
  blobs: IncomingBlob[]
}

export function parseStatement(raw: Uint8Array): PendingStatement {
  const fields = parseProto(raw, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], [12])
  if (numberOf(fields, 1) !== 2 || numberOf(fields, 10) !== 1) throw new Error('PROTO_REJECTED')
  const createdAt = numberOf(fields, 8)
  const claimExpiresAt = numberOf(fields, 9)
  if (createdAt < 0 || claimExpiresAt <= 0 || claimExpiresAt <= createdAt) throw new Error('PROTO_REJECTED')
  const blobFields = fields.filter((item) => item.field === 12)
  if (blobFields.length === 0 || blobFields.length > 9) throw new Error('PROTO_REJECTED')
  const seenBlobIds = new Set<string>()
  const photoOrdinals: number[] = []
  let recognitionCount = 0
  let contentCount = 0
  let mediaCount = 0
  let videoCount = 0
  let totalSize = 0
  let prevSortKey: [number, number, string] | null = null
  const blobs: IncomingBlob[] = blobFields.map((item) => {
    if (!(item.value instanceof Uint8Array)) throw new Error('PROTO_REJECTED')
    const artifact = parseProto(item.value, [1, 2, 3, 4, 5])
    const kindNum = numberOf(artifact, 2)
    const kind = KIND[kindNum as keyof typeof KIND]
    if (!kind) throw new Error('PROTO_REJECTED')
    const zig = numberOf(artifact, 3)
    if (zig < 0 || zig > 0xffffffff) throw new Error('PROTO_REJECTED')
    const ordinal = (zig >>> 1) ^ -(zig & 1)
    if (kind === 'PHOTO') {
      if (ordinal < 0 || ordinal > 4) throw new Error('PROTO_REJECTED')
      photoOrdinals.push(ordinal)
    } else {
      if (ordinal !== -1) throw new Error('PROTO_REJECTED')
      if (kind === 'RECOGNITION_MANIFEST') recognitionCount += 1
      else if (kind === 'CONTENT_MANIFEST') contentCount += 1
      else if (kind === 'MEDIA') mediaCount += 1
      else if (kind === 'VIDEO') videoCount += 1
    }
    const blobIdBytes = bytesOf(artifact, 1, 16)
    const blobId = uuidText(blobIdBytes)
    if (seenBlobIds.has(blobId)) throw new Error('PROTO_REJECTED')
    seenBlobIds.add(blobId)
    const ciphertextSize = numberOf(artifact, 4)
    if (ciphertextSize <= 0 || ciphertextSize > KIND_MAX_BYTES[kind]) throw new Error('PROTO_REJECTED')
    totalSize += ciphertextSize
    if (totalSize > TOTAL_CAPSULE_MAX_BYTES) throw new Error('PROTO_REJECTED')
    const sortKey: [number, number, string] = [kindNum, ordinal, blobId]
    if (prevSortKey !== null) {
      const [pk, po, pb] = prevSortKey
      if (sortKey[0] < pk || (sortKey[0] === pk && (sortKey[1] < po || (sortKey[1] === po && sortKey[2] <= pb)))) {
        throw new Error('PROTO_REJECTED')
      }
    }
    prevSortKey = sortKey
    return {
      blobId,
      kind,
      ordinal: kind === 'PHOTO' ? ordinal : null,
      ciphertextSize,
      // Base64url without padding, matching incoming.ts decode().
      ciphertextSha256: b64(bytesOf(artifact, 5, 32)),
    }
  })
  if (recognitionCount > 1 || contentCount > 1 || mediaCount > 1 || videoCount > 1 || photoOrdinals.length > 5) {
    throw new Error('PROTO_REJECTED')
  }
  const sortedPhotos = [...photoOrdinals].sort((a, b) => a - b)
  if (sortedPhotos.some((ord, idx) => ord !== idx)) throw new Error('PROTO_REJECTED')
  return {
    capsuleId: uuidText(bytesOf(fields, 2, 16)),
    senderUserId: uuidText(bytesOf(fields, 3, 16)),
    senderKeyBundleId: uuidText(bytesOf(fields, 4, 16)),
    deliveryTargetId: uuidText(bytesOf(fields, 5, 16)),
    addressCommitment: bytesOf(fields, 6, 32),
    keyCommitment: bytesOf(fields, 7, 32),
    createdAt,
    claimExpiresAt,
    serviceKeyId: uuidText(bytesOf(fields, 11, 16)),
    blobs,
  }
}

export interface ClaimBinding {
  capsuleId: string
  deliveryTargetId: string
  statementSha256: Uint8Array
  addressCommitment: Uint8Array
  recipientUserId: string
  recipientKeyBundleId: string
  recipientKeysetSha256: Uint8Array
  claimId: string
  claimedAt: number
  serviceKeyId: string
}

export function parseBinding(raw: Uint8Array): ClaimBinding {
  const fields = parseProto(raw, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])
  if (numberOf(fields, 1) !== 1 || numberOf(fields, 2) !== 2 || numberOf(fields, 12) !== 1) {
    throw new Error('PROTO_REJECTED')
  }
  const claimedAt = numberOf(fields, 11)
  if (claimedAt <= 0) throw new Error('PROTO_REJECTED')
  return {
    capsuleId: uuidText(bytesOf(fields, 3, 16)),
    deliveryTargetId: uuidText(bytesOf(fields, 4, 16)),
    statementSha256: bytesOf(fields, 5, 32),
    addressCommitment: bytesOf(fields, 6, 32),
    recipientUserId: uuidText(bytesOf(fields, 7, 16)),
    recipientKeyBundleId: uuidText(bytesOf(fields, 8, 16)),
    recipientKeysetSha256: bytesOf(fields, 9, 32),
    claimId: uuidText(bytesOf(fields, 10, 16)),
    claimedAt,
    serviceKeyId: uuidText(bytesOf(fields, 13, 16)),
  }
}

export interface ChallengeContext {
  challengeId: Uint8Array
  capsuleId: string
  deliveryTargetId: string
  recipientUserId: string
  recipientKeyBundleId: string
  sessionId: Uint8Array
  nonceSha256: Uint8Array
  expiresAt: number
}

export function parseChallenge(raw: Uint8Array): ChallengeContext {
  const fields = parseProto(raw, [1, 2, 3, 4, 5, 6, 7, 8])
  const expiresAt = numberOf(fields, 8)
  if (expiresAt <= 0) throw new Error('PROTO_REJECTED')
  return {
    challengeId: bytesOf(fields, 1, 16),
    capsuleId: uuidText(bytesOf(fields, 2, 16)),
    deliveryTargetId: uuidText(bytesOf(fields, 3, 16)),
    recipientUserId: uuidText(bytesOf(fields, 4, 16)),
    recipientKeyBundleId: uuidText(bytesOf(fields, 5, 16)),
    sessionId: bytesOf(fields, 6, 16),
    nonceSha256: bytesOf(fields, 7, 32),
    expiresAt,
  }
}

export function claimIntent(input: {
  operationId: string; capsuleId: string; deliveryTargetId: string; statementSha256: Uint8Array; proofId: string
  challenge: ChallengeContext; nonce: Uint8Array; nonceSha256: Uint8Array
}): Uint8Array {
  return concat([
    protoVarint(1, 1),
    protoBytes(2, uuidToBytes(input.operationId)),
    protoBytes(3, uuidToBytes(input.capsuleId)),
    protoBytes(4, uuidToBytes(input.deliveryTargetId)),
    protoBytes(5, input.statementSha256),
    protoBytes(6, uuidToBytes(input.proofId)),
    protoBytes(7, input.challenge.challengeId),
    protoBytes(8, uuidToBytes(input.challenge.recipientUserId)),
    protoBytes(9, uuidToBytes(input.challenge.recipientKeyBundleId)),
    protoBytes(10, input.challenge.sessionId),
    protoBytes(11, input.nonce),
    protoBytes(12, input.nonceSha256),
    // ADR-020: proving the number links it, so later postcards skip all of this.
    protoVarint(13, 1),
  ])
}

export function envelopeContext(input: {
  capsuleId: string; deliveryTargetId: string; senderUserId: string; recipientUserId: string; recipientKeyBundleId: string
  statementSha256: Uint8Array; bindingSha256: Uint8Array
}): Uint8Array {
  return concat([
    protoVarint(1, 2),
    protoBytes(2, uuidToBytes(input.capsuleId)),
    protoBytes(3, uuidToBytes(input.deliveryTargetId)),
    protoBytes(4, uuidToBytes(input.senderUserId)),
    protoBytes(5, uuidToBytes(input.recipientUserId)),
    protoBytes(6, uuidToBytes(input.recipientKeyBundleId)),
    protoBytes(7, input.statementSha256),
    protoBytes(8, input.bindingSha256),
  ])
}

export function envelopePlaintext(context: Uint8Array, keyset: Uint8Array, opening: Uint8Array): Uint8Array {
  return concat([protoBytes(1, context), protoBytes(2, keyset), protoBytes(3, opening)])
}

export function parseEnvelopePlaintext(raw: Uint8Array): { context: Uint8Array; keyset: Uint8Array; opening: Uint8Array } {
  const fields = parseProto(raw, [1, 2, 3])
  return { context: bytesOf(fields, 1), keyset: bytesOf(fields, 2), opening: bytesOf(fields, 3) }
}

export const CLAIMED_ENVELOPE_DOMAIN = 'postmark/claimed-envelope/v2'
export const CLAIM_CHALLENGE_DOMAIN = 'postmark/claim-challenge/v1'
export const CLAIM_INTENT_DOMAIN = 'postmark/claim-intent/v2'
export const CLAIM_BINDING_DOMAIN = 'postmark/claim-binding/v1'
export const PENDING_PUBLISH_DOMAIN = 'postmark/pending-publish/v2'
const DELIVERY_KEY_DOMAIN = 'postmark/delivery-key/v1'
const DELIVERY_ADDRESS_DOMAIN = 'postmark/delivery-address/v1'
const ARTIFACT_V2_DOMAIN = 'postmark/artifact/v2'

export function keyCommitment(capsuleId: string, deliveryTargetId: string, keyset: Uint8Array): Promise<Uint8Array> {
  return sha256(domainInput(DELIVERY_KEY_DOMAIN, concat([
    protoVarint(1, 1),
    protoBytes(2, uuidToBytes(capsuleId)),
    protoBytes(3, uuidToBytes(deliveryTargetId)),
    protoBytes(4, keyset),
  ])))
}

export function addressCommitment(opening: Uint8Array): Promise<Uint8Array> {
  return sha256(domainInput(DELIVERY_ADDRESS_DOMAIN, opening))
}

export function artifactAadV2(input: {
  capsuleId: string; blobId: string; kind: keyof typeof KIND_VALUE; ordinal: number; senderUserId: string; deliveryTargetId: string
}): Uint8Array {
  return domainInput(ARTIFACT_V2_DOMAIN, concat([
    protoVarint(1, 2),
    protoBytes(2, uuidToBytes(input.capsuleId)),
    protoBytes(3, uuidToBytes(input.blobId)),
    protoVarint(4, KIND_VALUE[input.kind]),
    // proto3, as Android encodes it: a zero ordinal is left out.
    input.ordinal === 0 ? new Uint8Array(0) : protoVarint(5, zigzag32(input.ordinal)),
    protoBytes(6, uuidToBytes(input.senderUserId)),
    protoBytes(7, uuidToBytes(input.deliveryTargetId)),
  ]))
}
