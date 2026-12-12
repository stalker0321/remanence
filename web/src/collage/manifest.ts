import { bytesToHex, concat } from '../protocol/bytes'
import { ProtocolError } from '../protocol/errors'
import { protoBytes, protoVarint, zigzag32 } from '../protocol/proto'
import { projectionHash } from './codec'
import { CollageError } from './errors'
import type { TrackSnapshot } from '../create/music'
import { VOICE_PEAKS } from './songBand'
import { backStampEmpty, backStampField, backStampValid, type PostcardBackStamp } from './postcardBackStamp'
import { letterValid, VIDEO_MAX_MS, VIDEO_MAX_SIZE, VIDEO_MIN_SIZE, VOICE_MAX_MS } from './wire'
import {
  EXPRESSION_CONTRACT_V4,
  MUSIC_VOICE_MODES_V4,
  type ProvenanceMark,
  type ResolvedExpression,
  type TextType,
  validateResolved,
} from './model'

/**
 * T259 — pure plaintext `ContentManifest` (protocol_version 2) encoder.
 *
 * Serializes the SAME existing fields the accepted Android
 * `ContentManifestCodec.toProtoExpression`/`build` write (schema
 * `remanence_v1.proto:79-85,110-186,223-282`, `ContentManifestCodec.kt:122-178,
 * 285-417`) from ONE `buildFrozenExpression` (T255) result, using the existing
 * `proto.ts` primitives and the existing BEXPR03 `projectionHash`. It performs
 * NO encryption, auth, grant, epoch/capsule/blob producer policy, no codec/
 * parser/model change, and no plan/crop/measurer reconstruction.
 *
 * Caller inputs are explicit: `capsuleId` (16 bytes), `candidateId` (1..256
 * chars incl. blank rejection), and `blobIdByContentId` (each 16 bytes) — never
 * defaulted, random, or derived from the branch/epoch. Root photo entries are
 * derived from the SAME expression input photo list (ordinal/dims/content), not
 * a second configurable list. `media_type` is the fixed `image/jpeg` label of
 * the already-normalized pipeline (a PRECONDITION of this metadata encoder: it
 * receives no image bytes and cannot validate/transcode JPEG).
 *
 * `expression_hash` is the existing BEXPR03 `projectionHash` over the exact
 * captured data + blob IDs that are serialized (not a GENEX04 hash). Plaintext
 * only; the later ciphertext budget (framing/AEAD overhead) is NOT proven here.
 */

export interface ContentManifestInput {
  expression: ResolvedExpression
  capsuleId: Uint8Array
  candidateId: string
  blobIdByContentId: ReadonlyMap<string, Uint8Array>
  /** The chosen song (root field 7); required exactly when the expression has a song band. */
  track?: TrackSnapshot | null
  /** Long note read beside the sheet (root field 8), or null. */
  letter?: string | null
  /** The voice note in the band (root field 9); required exactly when the band is a voice band. */
  voice?: ManifestVoiceInput | null
  /** The video square (root field 10); its poster is one of the expression's photos. */
  video?: ManifestVideoInput | null
  /** Place, date and stamp on the white back (root field 11); nothing is written when empty. */
  backStamp?: PostcardBackStamp | null
}

/** The video square's VIDEO blob, length, square size and the photo holding its first frame. */
export interface ManifestVideoInput {
  blobId: Uint8Array
  durationMs: number
  size: number
  posterContentId: string
}

/** A voice note's MEDIA blob and what the sender measured of it (ADR-021). */
export interface ManifestVoiceInput {
  blobId: Uint8Array
  durationMs: number
  /** VOICE_PEAKS amplitudes, 0..255. */
  peaks: Uint8Array
}

export type ContentManifestRefusal =
  | 'unsupported'
  | 'music'
  | 'letter'
  | 'video'
  | 'back-stamp'
  | 'expression-invalid'
  | 'capsule-id'
  | 'candidate-id'
  | 'blob-map'
  | 'photo-count'
  | 'photo-dimensions'
  | 'note-size'
  | 'fraction'
  | 'manifest-size'
  | 'contract'

export type ContentManifestResult =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; reason: ContentManifestRefusal; detail?: string }

/** Manifest contract limits (existing Android `ContentManifestCodec.kt:750-766`). */
const MIN_PHOTOS = 3
const MAX_PHOTOS = 5
const MAX_DIMENSION_PX = 10_000
const MAX_NOTE_BYTES = 1000
const MAX_CANDIDATE_ID_CHARS = 256
const BLOB_ID_BYTES = 16
const MEDIA_TYPE_JPEG = 'image/jpeg'
const ARTIFACT_V4 = 3
/** Existing parser `MAX_BYTES` / manifest plaintext contract limit (inclusive). */
const MANIFEST_MAX_BYTES = 65536

const textEncoder = new TextEncoder()

function refuse(reason: ContentManifestRefusal, detail?: string): ContentManifestResult {
  return detail === undefined ? { ok: false, reason } : { ok: false, reason, detail }
}

function utf8(value: string): Uint8Array {
  return textEncoder.encode(value)
}

function int32(value: number): boolean {
  return Number.isInteger(value) && value >= -0x80000000 && value <= 0x7fffffff
}

function uint32(value: number): boolean {
  return Number.isInteger(value) && value >= 0 && value <= 0xffffffff
}

function intRect(rect: { x: number; y: number; width: number; height: number }): boolean {
  return int32(rect.x) && int32(rect.y) && int32(rect.width) && int32(rect.height)
}

function textTypeIntegral(type: TextType): boolean {
  return uint32(type.size) && uint32(type.weight) && uint32(type.line)
}

function sint(field: number, value: number): Uint8Array {
  return protoVarint(field, zigzag32(value))
}

function photoEntry(blobId: Uint8Array, ordinal: number, width: number, height: number): Uint8Array {
  return concat([
    protoBytes(1, blobId),
    protoVarint(2, ordinal),
    protoBytes(3, utf8(MEDIA_TYPE_JPEG)),
    protoVarint(4, width),
    protoVarint(5, height),
  ])
}

function sourceMessage(ordinal: number, blobId: Uint8Array, contentId: string, contentHash: string, width: number, height: number): Uint8Array {
  return concat([
    protoVarint(1, ordinal),
    protoBytes(2, blobId),
    protoBytes(3, utf8(contentId)),
    protoBytes(4, utf8(contentHash)),
    protoVarint(5, width),
    protoVarint(6, height),
  ])
}

function cropMessage(crop: { x: number; y: number; width: number; height: number }): Uint8Array {
  return concat([protoVarint(1, crop.x), protoVarint(2, crop.y), protoVarint(3, crop.width), protoVarint(4, crop.height)])
}

function placementMessage(placement: ResolvedExpression['placements'][number]): Uint8Array {
  const parts: Uint8Array[] = [
    protoBytes(1, utf8(placement.contentId)),
    sint(2, placement.x),
    sint(3, placement.y),
    sint(4, placement.width),
    sint(5, placement.height),
  ]
  if (placement.contentRect) {
    parts.push(protoVarint(6, 1), sint(7, placement.contentRect.x), sint(8, placement.contentRect.y), sint(9, placement.contentRect.width), sint(10, placement.contentRect.height))
  }
  if (placement.crop) parts.push(protoBytes(11, cropMessage(placement.crop)))
  if (placement.maskId !== null) parts.push(protoBytes(12, utf8(placement.maskId)))
  parts.push(protoBytes(13, utf8(placement.shape)))
  return concat(parts)
}

function textTypeMessage(type: TextType): Uint8Array {
  return concat([
    protoBytes(1, utf8(type.family)),
    protoVarint(2, type.size),
    protoVarint(3, type.weight),
    protoVarint(4, type.italic ? 1 : 0),
    protoVarint(5, type.line),
  ])
}

function provenanceMessage(mark: ProvenanceMark): Uint8Array {
  return concat([
    protoBytes(1, utf8(mark.kind)),
    protoBytes(2, utf8(mark.text)),
    sint(3, mark.x),
    sint(4, mark.y),
    sint(5, mark.width),
    sint(6, mark.height),
    protoBytes(7, utf8(mark.family)),
    protoVarint(8, mark.size),
    protoVarint(9, mark.weight),
    protoVarint(10, mark.italic ? 1 : 0),
    protoVarint(11, mark.line),
    protoBytes(12, utf8(mark.orientation)),
    protoBytes(13, utf8(mark.align)),
  ])
}

function musicMessage(music: NonNullable<ResolvedExpression['musicRegion']>): Uint8Array {
  const parts = [
    sint(1, music.x),
    sint(2, music.y),
    sint(3, music.width),
    sint(4, music.height),
    protoBytes(5, utf8(music.mode)),
    protoBytes(6, textTypeMessage(music.type)),
  ]
  if (music.artwork) {
    parts.push(protoBytes(7, concat([
      protoBytes(1, utf8(music.artwork.provider)),
      protoBytes(2, utf8(music.artwork.url)),
      protoBytes(3, music.artwork.sha256),
      protoBytes(4, utf8(music.artwork.mimeType)),
      protoVarint(5, music.artwork.width),
      protoVarint(6, music.artwork.height),
    ])))
  }
  return concat(parts)
}

/** `CapsuleTrackSnapshotV1`, snapshot_version 1. */
function trackMessage(track: TrackSnapshot): Uint8Array {
  const parts = [
    protoVarint(1, 1),
    protoBytes(2, utf8(track.trackId)),
    protoBytes(3, utf8(track.title)),
    protoBytes(4, utf8(track.artistDisplay)),
  ]
  if (track.version !== null) parts.push(protoBytes(5, utf8(track.version)))
  if (track.durationMs !== null) parts.push(protoVarint(6, track.durationMs))
  return concat(parts)
}

/** `MediaEntry` kind VOICE: the MEDIA blob, audio/mp4, the length and the peaks. */
function voiceMessage(voice: ManifestVoiceInput): Uint8Array {
  return concat([
    protoVarint(1, 1),
    protoBytes(2, voice.blobId),
    protoBytes(3, utf8('audio/mp4')),
    protoVarint(4, voice.durationMs),
    protoBytes(8, voice.peaks),
  ])
}

/** `MediaEntry` kind VIDEO: the VIDEO blob, video/mp4, the length, the square and its poster. */
function videoMessage(video: ManifestVideoInput): Uint8Array {
  return concat([
    protoVarint(1, 2),
    protoBytes(2, video.blobId),
    protoBytes(3, utf8('video/mp4')),
    protoVarint(4, video.durationMs),
    protoVarint(5, video.size),
    protoVarint(6, video.size),
    protoBytes(7, utf8(video.posterContentId)),
  ])
}

function videoValid(video: ManifestVideoInput, expression: ResolvedExpression): boolean {
  return video.blobId instanceof Uint8Array && video.blobId.length === BLOB_ID_BYTES
    && Number.isInteger(video.durationMs) && video.durationMs >= 1 && video.durationMs <= VIDEO_MAX_MS
    && Number.isInteger(video.size) && video.size >= VIDEO_MIN_SIZE && video.size <= VIDEO_MAX_SIZE
    && expression.input.photos.some((photo) => photo.contentId === video.posterContentId)
}

function voiceValid(voice: ManifestVoiceInput): boolean {
  return voice.blobId instanceof Uint8Array && voice.blobId.length === BLOB_ID_BYTES
    && Number.isInteger(voice.durationMs) && voice.durationMs >= 1 && voice.durationMs <= VOICE_MAX_MS
    && voice.peaks instanceof Uint8Array && voice.peaks.length === VOICE_PEAKS
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

function trackValid(track: TrackSnapshot): boolean {
  return UUID.test(track.trackId)
    && track.title.trim() !== '' && track.title.length <= 100
    && track.artistDisplay.trim() !== '' && track.artistDisplay.length <= 200
    && (track.version === null || (track.version.trim() !== '' && track.version.length <= 100))
    && (track.durationMs === null || (Number.isInteger(track.durationMs) && track.durationMs >= 1 && track.durationMs <= 86_400_000))
}

function decorMessage(plane: NonNullable<ResolvedExpression['decor']>[number]): Uint8Array {
  return concat([protoBytes(1, utf8(plane.kind)), sint(2, plane.x), sint(3, plane.y), sint(4, plane.width), sint(5, plane.height)])
}

function expressionMessage(expression: ResolvedExpression, candidateId: string, expressionHash: string, blobIdByContentId: ReadonlyMap<string, Uint8Array>): Uint8Array {
  const parts: Uint8Array[] = [
    protoVarint(1, ARTIFACT_V4),
    protoBytes(2, utf8(candidateId)),
    protoBytes(3, utf8(expressionHash)),
    protoVarint(4, expression.canvasVersion),
    protoBytes(5, utf8(expression.grammarId)),
    protoVarint(6, expression.grammarVersion),
    protoBytes(7, utf8(expression.branchId)),
    protoBytes(8, utf8(expression.noteTreatment)),
    protoVarint(9, expression.fontVersion),
    protoVarint(10, expression.paletteVersion),
  ]
  if (expression.noteRegion) {
    parts.push(protoVarint(11, 1), sint(12, expression.noteRegion.x), sint(13, expression.noteRegion.y), sint(14, expression.noteRegion.width), sint(15, expression.noteRegion.height))
  }
  for (const photo of expression.input.photos) {
    const blob = blobIdByContentId.get(photo.contentId)
    if (!blob) throw new ProtocolError('INVALID_ENCODING')
    parts.push(protoBytes(16, sourceMessage(photo.ordinal, blob, photo.contentId, photo.contentHash, photo.widthPx, photo.heightPx)))
  }
  for (const placement of expression.placements) parts.push(protoBytes(17, placementMessage(placement)))
  const style = expression.style
  const noteType = expression.noteType
  if (!style || !noteType) throw new ProtocolError('INVALID_ENCODING')
  parts.push(protoBytes(18, concat([protoBytes(1, utf8(style.styleId)), protoBytes(2, utf8(style.styleVersion)), protoBytes(3, style.digest)])))
  parts.push(protoBytes(19, textTypeMessage(noteType)))
  if (expression.musicRegion) parts.push(protoBytes(20, musicMessage(expression.musicRegion)))
  for (const mark of expression.provenance ?? []) parts.push(protoBytes(21, provenanceMessage(mark)))
  for (const plane of expression.decor ?? []) parts.push(protoBytes(22, decorMessage(plane)))
  return concat(parts)
}

export async function encodeContentManifest(input: ContentManifestInput): Promise<ContentManifestResult> {
  const { expression, capsuleId, candidateId, blobIdByContentId } = input
  if (expression.expressionContractVersion !== EXPRESSION_CONTRACT_V4) {
    return refuse('unsupported', `only the V4/GENEX04 (artifact 3) manifest is supported, got ${expression.expressionContractVersion}`)
  }
  const track = input.track ?? null
  const letter = input.letter ?? null
  if (letter !== null && !letterValid(letter)) return refuse('letter', 'letter must be 1..8000 UTF-8 bytes and not blank')
  const voice = input.voice ?? null
  const voiceBand = expression.musicRegion !== null && (MUSIC_VOICE_MODES_V4 as readonly string[]).includes(expression.musicRegion.mode)
  if (voice !== null || voiceBand) {
    // One sound per card: the voice note fills the band and there is no song.
    if (voice === null || !voiceBand) return refuse('music', 'voice band and voice note must match')
    if (track !== null || expression.input.music !== null) return refuse('music', 'a card carries a song or a voice note, not both')
    if (!voiceValid(voice)) return refuse('music', 'voice note is invalid')
  } else {
    if ((track === null) !== (expression.musicRegion === null)) return refuse('music', 'song band and track snapshot must match')
    if ((track === null) !== (expression.input.music === null)) return refuse('music', 'generator input song and track snapshot must match')
    if (track !== null && (!trackValid(track) || expression.input.music?.trackId !== track.trackId)) return refuse('music', 'track snapshot is invalid')
  }
  const video = input.video ?? null
  if (video !== null && !videoValid(video, expression)) return refuse('video', 'video square is invalid')
  const backStamp = backStampEmpty(input.backStamp) ? null : { ...input.backStamp! }
  if (backStamp !== null && !backStampValid(backStamp)) return refuse('back-stamp', 'place, date or stamp is invalid')
  // Manifest contract limits first (existing Android bounds), so a bad
  // dimension/note reports its own typed reason rather than a generic one.
  if (!(capsuleId instanceof Uint8Array) || capsuleId.length !== BLOB_ID_BYTES) return refuse('capsule-id', 'capsuleId must be a 16-byte array')
  if (typeof candidateId !== 'string' || candidateId.trim() === '' || candidateId.length > MAX_CANDIDATE_ID_CHARS) {
    return refuse('candidate-id', 'candidateId must be non-blank and <= 256 chars')
  }
  const photos = expression.input.photos
  if (photos.length < MIN_PHOTOS || photos.length > MAX_PHOTOS) return refuse('photo-count', `${photos.length} photos`)
  for (const photo of photos) {
    if (
      !Number.isInteger(photo.widthPx) || !Number.isInteger(photo.heightPx) ||
      photo.widthPx < 1 || photo.heightPx < 1 ||
      photo.widthPx > MAX_DIMENSION_PX || photo.heightPx > MAX_DIMENSION_PX
    ) {
      return refuse('photo-dimensions', `${photo.contentId} ${photo.widthPx}x${photo.heightPx}`)
    }
  }
  const rawNote = expression.input.note
  const note = rawNote === null || rawNote === '' ? null : rawNote
  if (note !== null && utf8(note).length > MAX_NOTE_BYTES) return refuse('note-size', `${utf8(note).length} utf8 bytes`)
  const validation = validateResolved(expression)
  if (!validation.ok) return refuse('expression-invalid', validation.reasons.join('; '))

  // Blob map must cover EXACTLY the authored sources, each 16 bytes and unique.
  const authored = new Set(photos.map((photo) => photo.contentId))
  if (blobIdByContentId.size !== authored.size) return refuse('blob-map', `map has ${blobIdByContentId.size} entries for ${authored.size} photos`)
  const snapshotBlobs = new Map<string, Uint8Array>()
  const seen = new Set<string>()
  for (const photo of photos) {
    const blob = blobIdByContentId.get(photo.contentId)
    if (!blob || !(blob instanceof Uint8Array) || blob.length !== BLOB_ID_BYTES) return refuse('blob-map', `missing/invalid blob id for ${photo.contentId}`)
    const hex = bytesToHex(blob)
    if (seen.has(hex)) return refuse('blob-map', `duplicate blob id for ${photo.contentId}`)
    seen.add(hex)
    snapshotBlobs.set(photo.contentId, blob.slice())
  }
  for (const key of blobIdByContentId.keys()) {
    if (!authored.has(key)) return refuse('blob-map', `unexpected blob id entry ${key}`)
  }

  // Fractional wire geometry is refused, never floored at encode time.
  for (const placement of expression.placements) {
    if (!intRect(placement)) return refuse('fraction', `placement ${placement.contentId}`)
    if (placement.contentRect && !intRect(placement.contentRect)) return refuse('fraction', `placement contentRect ${placement.contentId}`)
    if (placement.crop && !(uint32(placement.crop.x) && uint32(placement.crop.y) && uint32(placement.crop.width) && uint32(placement.crop.height))) {
      return refuse('fraction', `placement crop ${placement.contentId}`)
    }
    if (placement.maskId !== null && typeof placement.maskId !== 'string') return refuse('contract', 'mask id type')
  }
  if (expression.noteRegion && !intRect(expression.noteRegion)) return refuse('fraction', 'note region')
  if (expression.musicRegion && (!intRect(expression.musicRegion) || !textTypeIntegral(expression.musicRegion.type))) return refuse('fraction', 'music region')
  for (const mark of expression.provenance ?? []) {
    if (!intRect(mark) || !textTypeIntegral(mark)) return refuse('fraction', `provenance ${mark.kind}`)
  }
  if (expression.noteType && !textTypeIntegral(expression.noteType)) return refuse('fraction', 'note type')
  if (!expression.style || expression.style.digest.length !== 32) return refuse('contract', 'style digest')

  // Snapshot the mutable caller inputs BEFORE the async digest so a caller
  // mutation during `await` cannot desync the hash from the serialized fields
  // or alias the returned/output bytes.
  const snapshotExpression = structuredClone(expression)
  const snapshotCapsule = capsuleId.slice()
  const snapshotTrack = track === null ? null : { ...track }
  const snapshotVoice = voice === null ? null : { blobId: voice.blobId.slice(), durationMs: voice.durationMs, peaks: voice.peaks.slice() }
  const snapshotVideo = video === null ? null : { ...video, blobId: video.blobId.slice() }

  let expressionHash: string
  try {
    expressionHash = await projectionHash(snapshotExpression, candidateId, snapshotBlobs)
  } catch (error) {
    if (error instanceof ProtocolError) return refuse('contract', error.code)
    if (error instanceof CollageError) return refuse('contract', error.code)
    throw error
  }

  try {
    const chunks: Uint8Array[] = [
      protoVarint(1, 2),
      protoBytes(2, snapshotCapsule),
    ]
    for (const photo of snapshotExpression.input.photos) {
      const blob = snapshotBlobs.get(photo.contentId)
      if (!blob) throw new ProtocolError('INVALID_ENCODING')
      chunks.push(protoBytes(3, photoEntry(blob, photo.ordinal, photo.widthPx, photo.heightPx)))
    }
    if (note !== null) chunks.push(protoBytes(4, utf8(note)))
    chunks.push(protoBytes(6, expressionMessage(snapshotExpression, candidateId, expressionHash, snapshotBlobs)))
    if (snapshotTrack !== null) chunks.push(protoBytes(7, trackMessage(snapshotTrack)))
    if (letter !== null) chunks.push(protoBytes(8, utf8(letter)))
    if (snapshotVoice !== null) chunks.push(protoBytes(9, voiceMessage(snapshotVoice)))
    if (snapshotVideo !== null) chunks.push(protoBytes(10, videoMessage(snapshotVideo)))
    // Field 11 only when the sender chose a place, a date or a stamp: zero bytes otherwise.
    if (backStamp !== null) chunks.push(backStampField(backStamp))
    const bytes = concat(chunks)
    // Explicit plaintext-output bound: the existing parser's `MAX_BYTES` (and
    // the manifest contract) cap the FINAL manifest at 65536. The projection
    // cap does not bound this serialization (it omits the root note/capsule/
    // PhotoEntry framing), so refuse rather than emit unparseable bytes.
    if (bytes.length > MANIFEST_MAX_BYTES) return refuse('manifest-size', `${bytes.length} bytes`)
    return { ok: true, bytes }
  } catch (error) {
    if (error instanceof ProtocolError) return refuse('contract', error.code)
    if (error instanceof CollageError) return refuse('contract', error.code)
    throw error
  }
}
