import { describe, expect, it } from 'vitest'
import { layoutCreatorNote } from '../src/collage/creatorNote'
import { creatorScene, plannerFromTextMeasurer, previewCandidates } from '../src/collage/creatorPreview'
import { projectionBytes, projectionHash } from '../src/collage/codec'
import { captureFrozenRenderedPlan } from '../src/collage/frozenRenderedPlan'
import { buildFrozenExpression } from '../src/collage/frozenExpression'
import { encodeContentManifest, type ContentManifestRefusal } from '../src/collage/manifest'
import { prepare } from '../src/collage/prepare'
import { parseContentManifest } from '../src/collage/wire'
import { VOICE_PEAKS } from '../src/collage/songBand'
import { protoBytes, protoVarint } from '../src/protocol/proto'
import { clipLetter } from '../src/create/letter'
import { styleById } from '../src/collage/styles'
import { freezeSelection } from '../src/create/creatorFreeze'
import { validateResolved, type ResolvedExpression } from '../src/collage/model'
import type { TextMeasurer } from '../src/collage/prepare'

const SENDER = 'sergio'
const RECIPIENT = { userId: 'u-1', keyBundleId: 'b-1', directoryVersion: 'd-1' }
const CANDIDATE = 'cand-1'
const CAPSULE = Uint8Array.from({ length: 16 }, (_value, index) => 0xa0 + index)

/** Deterministic 10px/glyph measurer: the shared softWrap:false wrap primitive. */
const measurer: TextMeasurer = {
  measure(request) {
    return { width: request.text.length * 10, height: request.line, hasVisualOverflow: false }
  },
}

function hexHash(index: number): string {
  return `${(index + 1).toString(16).padStart(2, '0')}`.repeat(32)
}

function photos(count = 3) {
  return Array.from({ length: count }, (_, index) => ({
    contentId: `p${index}`,
    width: 1000,
    height: 1000,
    contentHash: hexHash(index),
  }))
}

const TRACK = {
  trackId: '0198f0a0-1111-7000-8000-000000000001',
  title: 'Probe song',
  artistDisplay: 'Probe singer',
  version: 'live',
  durationMs: 201_000,
}

function frozenFor(note: string | null, count = 3, track: typeof TRACK | null = null) {
  const source = photos(count)
  const style = styleById('press')!
  const view = previewCandidates(
    { id: 'creator', sender: SENDER, photos: source, note, music: track === null ? null : { artwork: false } },
    undefined,
    plannerFromTextMeasurer(measurer, 640, 640, style.note),
  )[0]!
  const scene = creatorScene({
    view,
    styleId: 'press',
    senderHandle: SENDER,
    noteText: note,
    photos: new Map(source.map((photo) => [photo.contentId, { width: photo.width, height: photo.height }])),
    track: track === null ? null : { title: track.title, artistDisplay: track.artistDisplay },
    measurer,
  })
  const noteLayout = scene.note
    ? layoutCreatorNote(
        scene.note.text,
        { font: scene.note.family, weight: scene.note.weight, italic: scene.note.italic, size: scene.note.size, line: scene.note.line },
        scene.note.region,
        (line) =>
          measurer.measure({
            text: line,
            family: scene.note!.family,
            size: scene.note!.size,
            weight: scene.note!.weight,
            italic: scene.note!.italic,
            line: scene.note!.line,
            maxWidth: Number.POSITIVE_INFINITY,
            maxHeight: Number.POSITIVE_INFINITY,
            softWrap: false,
          }).width,
      )
    : null
  const renderedPlan = captureFrozenRenderedPlan({ scene, noteLayout, branchId: view.branch, styleId: 'press', styleVersion: style.version })
  const result = freezeSelection({
    branchId: view.branch,
    styleId: 'press',
    styleVersion: style.version,
    senderHandle: SENDER,
    slots: view.slots.map((slot, index) => ({
      contentId: slot.photoId,
      ordinal: index,
      contentHash: hexHash(index),
      widthPx: source[index]!.width,
      heightPx: source[index]!.height,
      crop: { ...slot.crop },
    })),
    note,
    noteRegion: scene.note ? { ...scene.note.region } : null,
    noteFits: true,
    track,
    ownerId: 'owner-1',
    sessionGeneration: 7,
    recipient: RECIPIENT,
    renderedKey: 'rk-1',
    renderedPlan,
    createdAtMs: 1,
  })
  if (!result.ok) throw new Error('freeze failed')
  return result.frozen
}

async function expressionFor(note: string | null, count = 3, track: typeof TRACK | null = null): Promise<ResolvedExpression> {
  const built = await buildFrozenExpression(frozenFor(note, count, track), 17n)
  if (!built.ok) throw new Error(`adapter failed: ${built.reason}`)
  return built.expression
}

function blobsFor(expression: ResolvedExpression): Map<string, Uint8Array> {
  return new Map(expression.input.photos.map((photo, index) => [photo.contentId, Uint8Array.from({ length: 16 }, () => index + 1)]))
}

function clone<T>(value: T): T {
  return structuredClone(value)
}

/** BigInt-safe serialization for mutation assertions (the epoch is a bigint). */
function ser(value: unknown): string {
  return JSON.stringify(value, (_key, item) => (typeof item === 'bigint' ? `${item}n` : item))
}

function findSubsequence(haystack: Uint8Array, needle: Uint8Array): number {
  for (let start = 0; start <= haystack.length - needle.length; start++) {
    let match = true
    for (let offset = 0; offset < needle.length; offset++) {
      if (haystack[start + offset] !== needle[offset]) {
        match = false
        break
      }
    }
    if (match) return start
  }
  return -1
}

async function refusalReason(expression: ResolvedExpression, capsuleId: Uint8Array, candidateId: string, blobs: ReadonlyMap<string, Uint8Array>): Promise<ContentManifestRefusal | 'ok'> {
  const result = await encodeContentManifest({ expression, capsuleId, candidateId, blobIdByContentId: blobs })
  return result.ok ? 'ok' : result.reason
}

describe('content manifest encoder', () => {
  it('emits a plaintext v2 manifest the existing parser + prepare accept with no sidecar', async () => {
    const expression = await expressionFor('Probe note text.')
    const blobs = blobsFor(expression)
    const before = ser(expression)
    const result = await encodeContentManifest({ expression, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: blobs })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(ser(expression)).toBe(before)

    const parsed = await parseContentManifest(result.bytes)
    expect(parsed.capsuleId).toEqual(CAPSULE)
    expect(parsed.candidateId).toBe(CANDIDATE)
    expect(parsed.expressionHash).toBe(await projectionHash(expression, CANDIDATE, blobs))
    expect(parsed.note).toBe('Probe note text.')
    expect(parsed.track).toBeNull()

    // Root photo entries derive from the SAME expression input photos.
    expect(parsed.photos.map((photo) => ({ ordinal: photo.ordinal, mediaType: photo.mediaType, width: photo.width, height: photo.height }))).toEqual(
      expression.input.photos.map((photo, index) => ({ ordinal: index, mediaType: 'image/jpeg', width: photo.widthPx, height: photo.heightPx })),
    )
    expect(parsed.photos.map((photo) => Array.from(photo.blobId))).toEqual(blobs.size === 0 ? [] : expression.input.photos.map((photo) => Array.from(blobs.get(photo.contentId)!)))

    // No sidecar: the note region is carried by the manifest itself.
    expect(parsed.expression.noteRegion).toEqual(expression.noteRegion)
    expect(parsed.expression.noteRegion).not.toBeNull()
    expect(parsed.expression.placements).toEqual(expression.placements)
    expect(parsed.expression.noteType).toEqual(expression.noteType)
    expect(parsed.expression.style).toEqual(expression.style)
    expect(parsed.expression.provenance).toEqual(expression.provenance)
    expect(parsed.expression.input.ownerId).toBe('receiver') // existing receiver placeholder
    expect(parsed.expression.input.epoch).toBe(0n) // existing receiver placeholder, not a sender policy

    const sources = new Map(expression.input.photos.map((photo) => [photo.contentId, { width: photo.widthPx, height: photo.heightPx }]))
    const prepared = await prepare(parsed.expression, parsed.note, null, sources, measurer)
    expect(prepared.kind).toBe('ready')
    if (prepared.kind === 'ready') {
      expect(prepared.scene.note?.region).toEqual(expression.noteRegion)
      expect(prepared.scene.photos.map((photo) => photo.contentId)).toEqual(expression.placements.map((placement) => placement.contentId))
    }
  })

  it('supports 3..5 photos and note present/absent, deterministically', async () => {
    for (const count of [3, 4, 5]) {
      for (const note of ['Probe note text.', null]) {
        const expression = await expressionFor(note, count)
        const blobs = blobsFor(expression)
        const first = await encodeContentManifest({ expression, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: blobs })
        expect(first.ok).toBe(true)
        if (!first.ok) continue
        for (let run = 0; run < 10; run++) {
          const again = await encodeContentManifest({ expression, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: blobs })
          expect(again.ok && JSON.stringify(Array.from(again.bytes)) === JSON.stringify(Array.from(first.bytes))).toBe(true)
        }
        const parsed = await parseContentManifest(first.bytes)
        expect(parsed.photos.length).toBe(count)
        expect(parsed.note).toBe(note)
        expect(parsed.expression.noteRegion === null).toBe(note === null)
        const sources = new Map(expression.input.photos.map((photo) => [photo.contentId, { width: photo.widthPx, height: photo.heightPx }]))
        const prepared = await prepare(parsed.expression, parsed.note, null, sources, measurer)
        expect(prepared.kind).toBe('ready')
      }
    }
  })

  it('refuses bad capsule/candidate IDs and photo counts', async () => {
    const expression = await expressionFor('Probe note text.')
    const blobs = blobsFor(expression)
    expect(await refusalReason(expression, new Uint8Array(15), CANDIDATE, blobs)).toBe('capsule-id')
    expect(await refusalReason(expression, CAPSULE, '   ', blobs)).toBe('candidate-id')
    expect(await refusalReason(expression, CAPSULE, 'c'.repeat(257), blobs)).toBe('candidate-id')
  })

  it('refuses missing/extra/duplicate/short blob map entries', async () => {
    const expression = await expressionFor('Probe note text.')
    const good = blobsFor(expression)
    const missing = new Map(good)
    missing.delete('p1')
    expect(await refusalReason(expression, CAPSULE, CANDIDATE, missing)).toBe('blob-map')
    const extra = new Map(good)
    extra.set('ghost', Uint8Array.from({ length: 16 }, () => 9))
    expect(await refusalReason(expression, CAPSULE, CANDIDATE, extra)).toBe('blob-map')
    const duplicate = new Map(good)
    duplicate.set('p1', good.get('p0')!.slice())
    expect(await refusalReason(expression, CAPSULE, CANDIDATE, duplicate)).toBe('blob-map')
    const short = new Map(good)
    short.set('p2', new Uint8Array(15))
    expect(await refusalReason(expression, CAPSULE, CANDIDATE, short)).toBe('blob-map')
  })

  it('refuses out-of-contract dimensions, note size, and fractional wire geometry', async () => {
    const expression = await expressionFor('Probe note text.')
    const blobs = blobsFor(expression)
    const zeroDim = clone(expression)
    zeroDim.input.photos[0]!.widthPx = 0
    expect(await refusalReason(zeroDim, CAPSULE, CANDIDATE, blobs)).toBe('photo-dimensions')
    const hugeDim = clone(expression)
    hugeDim.input.photos[1]!.heightPx = 10001
    expect(await refusalReason(hugeDim, CAPSULE, CANDIDATE, blobs)).toBe('photo-dimensions')
    const longNote = clone(expression)
    longNote.input.note = 'x'.repeat(1001)
    expect(await refusalReason(longNote, CAPSULE, CANDIDATE, blobs)).toBe('note-size')
    const fractional = clone(expression)
    fractional.placements[0]!.x = 1.5
    expect(await refusalReason(fractional, CAPSULE, CANDIDATE, blobs)).toBe('fraction')
  })

  it('seals a chosen song as a 64 px band the recipient can open', async () => {
    const expression = await expressionFor('Probe note text.', 3, TRACK)
    // A short title and artist fit one line, so the plate is sealed as a caption.
    expect(expression.musicRegion).toMatchObject({ x: 16, width: 328, height: 64, mode: 'caption', artwork: null })
    expect(expression.input.music).toEqual({ trackId: TRACK.trackId, artworkId: null })
    const blobs = blobsFor(expression)
    const encoded = await encodeContentManifest({ expression, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: blobs, track: TRACK })
    if (!encoded.ok) throw new Error(`encode failed: ${encoded.reason} ${encoded.detail ?? ''}`)
    const parsed = await parseContentManifest(encoded.bytes)
    expect(parsed.track).toEqual({ title: TRACK.title, artistDisplay: TRACK.artistDisplay })
    expect(parsed.expression.musicRegion).toEqual(expression.musicRegion)
    const sources = new Map(expression.input.photos.map((photo) => [photo.contentId, { width: photo.widthPx, height: photo.heightPx }]))
    const scene = await prepare(parsed.expression, parsed.note, parsed.track, sources, measurer)
    if (scene.kind !== 'ready') throw new Error(`prepare refused: ${scene.reason}`)
    expect(scene.scene.music).toMatchObject({ title: TRACK.title, artist: TRACK.artistDisplay, mode: 'caption' })
    expect(scene.scene.music?.band?.runs.map((run) => run.text)).toEqual([TRACK.title, TRACK.artistDisplay])
    // The song band lifts the photo field: the last row ends 8 px above it.
    const bottom = Math.max(...expression.placements.map((placement) => placement.y + placement.height))
    expect(bottom).toBeLessThanOrEqual(expression.musicRegion!.y - 8)
  })

  it('carries a letter beside the sheet and refuses one out of bounds', async () => {
    const expression = await expressionFor('Probe note text.')
    const blobs = blobsFor(expression)
    // The longest letter a sender can write: 600 characters.
    const letter = 'Дорогая мама,\n\n' + 'длинное письмо. '.repeat(36) + 'Целую!!!!'
    expect([...letter].length).toBe(600)
    const encoded = await encodeContentManifest({ expression, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: blobs, letter })
    if (!encoded.ok) throw new Error(`encode failed: ${encoded.reason}`)
    expect((await parseContentManifest(encoded.bytes)).letter).toBe(letter)
    const plain = await encodeContentManifest({ expression, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: blobs })
    if (!plain.ok) throw new Error('plain encode failed')
    expect((await parseContentManifest(plain.bytes)).letter).toBeNull()
    for (const bad of ['   ', 'x'.repeat(601), 'ж'.repeat(601), '😀'.repeat(601)]) {
      expect(await encodeContentManifest({ expression, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: blobs, letter: bad })).toMatchObject({ ok: false, reason: 'letter' })
    }
    // A blank letter written by another client fails closed on parse.
    const forged = new Uint8Array([...plain.bytes, 0x42, 0x01, 0x20])
    await expect(parseContentManifest(forged)).rejects.toThrow()
    expect(clipLetter('ж'.repeat(5000)).length).toBe(600)
    expect(clipLetter('a' + '😀'.repeat(2500))).toBe('a' + '😀'.repeat(599))
  })

  it('writes and reads the video square in field 10 over a square poster', async () => {
    const expression = await expressionFor('Probe note text.')
    const blobs = blobsFor(expression)
    const poster = expression.input.photos[1]!.contentId
    const blobId = Uint8Array.from({ length: 16 }, (_, index) => 0x50 + index)
    const video = { blobId, durationMs: 12_300, size: 480, posterContentId: poster }
    const encoded = await encodeContentManifest({ expression, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: blobs, video })
    if (!encoded.ok) throw new Error(`encode failed: ${encoded.reason}`)
    const parsed = await parseContentManifest(encoded.bytes)
    expect(parsed.video).toEqual({ blobId, mimeType: 'video/mp4', durationMs: 12_300, size: 480, posterContentId: poster, posterSide: 1000 })
    expect(parsed.voice).toBeNull()
    for (const bad of [
      { ...video, durationMs: 30_001 },
      { ...video, durationMs: 0 },
      { ...video, size: 100 },
      { ...video, posterContentId: 'nobody' },
      { ...video, blobId: blobId.slice(1) },
    ]) {
      expect(await encodeContentManifest({ expression, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: blobs, video: bad })).toMatchObject({ ok: false, reason: 'video' })
    }
    const plain = await encodeContentManifest({ expression, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: blobs })
    if (!plain.ok) throw new Error('plain encode failed')
    const entry = (fields: Uint8Array[]) => protoBytes(10, Uint8Array.from(fields.flatMap((field) => [...field])))
    const forged = (over: { kind?: number; mime?: string; width?: number; height?: number; poster?: string; extra?: Uint8Array[] }) => entry([
      protoVarint(1, over.kind ?? 2),
      protoBytes(2, blobId),
      protoBytes(3, new TextEncoder().encode(over.mime ?? 'video/mp4')),
      protoVarint(4, 9_000),
      protoVarint(5, over.width ?? 480),
      protoVarint(6, over.height ?? 480),
      protoBytes(7, new TextEncoder().encode(over.poster ?? poster)),
      ...(over.extra ?? []),
    ])
    expect((await parseContentManifest(new Uint8Array([...plain.bytes, ...forged({})]))).video?.durationMs).toBe(9_000)
    for (const bad of [
      forged({ kind: 1 }),
      forged({ mime: 'video/webm' }),
      forged({ height: 640 }),
      forged({ poster: 'nobody' }),
      forged({ extra: [protoBytes(8, new Uint8Array(48))] }),
    ]) {
      await expect(parseContentManifest(new Uint8Array([...plain.bytes, ...bad]))).rejects.toThrow()
    }
  })

  it('reads a voice note from field 9 and draws it in the band instead of a song', async () => {
    const peaks = Uint8Array.from({ length: VOICE_PEAKS }, (_, index) => (index * 53) % 256)
    const blobId = Uint8Array.from({ length: 16 }, (_, index) => 0x30 + index)
    const entry = (fields: Uint8Array[]) => protoBytes(9, Uint8Array.from(fields.flatMap((field) => [...field])))
    const voiceEntry = (over: { kind?: number; mime?: string; ms?: number; peaks?: Uint8Array; extra?: Uint8Array[] } = {}) => entry([
      protoVarint(1, over.kind ?? 1),
      protoBytes(2, blobId),
      protoBytes(3, new TextEncoder().encode(over.mime ?? 'audio/mp4')),
      protoVarint(4, over.ms ?? 42_400),
      ...(over.extra ?? []),
      protoBytes(8, over.peaks ?? peaks),
    ])
    const plainExpression = await expressionFor('Probe note text.')
    const plain = await encodeContentManifest({ expression: plainExpression, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: blobsFor(plainExpression) })
    if (!plain.ok) throw new Error('plain encode failed')
    const parsed = await parseContentManifest(new Uint8Array([...plain.bytes, ...voiceEntry()]))
    expect(parsed.voice).toEqual({ blobId, mimeType: 'audio/mp4', durationMs: 42_400, peaks })
    expect((await parseContentManifest(plain.bytes)).voice).toBeNull()
    for (const bad of [
      voiceEntry({ mime: 'audio/webm' }),
      voiceEntry({ ms: 0 }),
      voiceEntry({ ms: 60_001 }),
      voiceEntry({ peaks: peaks.slice(1) }),
      voiceEntry({ extra: [protoVarint(5, 480)] }),
    ]) {
      await expect(parseContentManifest(new Uint8Array([...plain.bytes, ...bad]))).rejects.toThrow()
    }
    // Field 9 holds only a voice note; the video square has its own field.
    await expect(parseContentManifest(new Uint8Array([...plain.bytes, ...voiceEntry({ kind: 2 })]))).rejects.toMatchObject({ code: 'INVALID_ENCODING' })
    // A song and a voice note never share one card.
    const songExpression = await expressionFor('Probe note text.', 3, TRACK)
    const song = await encodeContentManifest({ expression: songExpression, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: blobsFor(songExpression), track: TRACK })
    if (!song.ok) throw new Error('song encode failed')
    await expect(parseContentManifest(new Uint8Array([...song.bytes, ...voiceEntry()]))).rejects.toThrow()

    const voiceExpression = clone(songExpression)
    voiceExpression.musicRegion = { ...voiceExpression.musicRegion!, mode: 'voice-plate' }
    expect(validateResolved(voiceExpression).ok).toBe(true)
    const sources = new Map(voiceExpression.input.photos.map((photo) => [photo.contentId, { width: photo.widthPx, height: photo.heightPx }]))
    const voice = parsed.voice!
    const ready = await prepare(voiceExpression, voiceExpression.input.note, null, sources, measurer, null, voice)
    if (ready.kind !== 'ready') throw new Error(`prepare refused: ${ready.reason}`)
    expect(ready.scene.music?.band?.bars).toHaveLength(VOICE_PEAKS)
    expect(ready.scene.music?.band?.runs.map((run) => run.text)).toEqual(['0:42'])
    expect(ready.scene.music?.band?.mic).not.toBeNull()
    // The band and the sound must agree both ways.
    expect((await prepare(voiceExpression, voiceExpression.input.note, TRACK, sources, measurer, null, voice)).kind).toBe('rejected')
    expect((await prepare(voiceExpression, voiceExpression.input.note, null, sources, measurer)).kind).toBe('rejected')
    expect((await prepare(songExpression, songExpression.input.note, TRACK, sources, measurer, null, voice)).kind).toBe('rejected')
    const caption = clone(voiceExpression)
    caption.musicRegion = { ...caption.musicRegion!, mode: 'voice-caption' }
    const captionScene = await prepare(caption, caption.input.note, null, sources, measurer, null, voice)
    expect(captionScene.kind === 'ready' && captionScene.scene.music?.band?.mode).toBe('caption')
  })

  it('refuses a song band and a track snapshot that disagree', async () => {
    const plain = await expressionFor('Probe note text.')
    const withSong = await expressionFor('Probe note text.', 3, TRACK)
    const blobs = blobsFor(plain)
    const encode = (expression: ResolvedExpression, track: typeof TRACK | null) =>
      encodeContentManifest({ expression, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: blobsFor(expression), track })
    expect(await encode(plain, TRACK)).toMatchObject({ ok: false, reason: 'music' })
    expect(await encode(withSong, null)).toMatchObject({ ok: false, reason: 'music' })
    expect(await encode(withSong, { ...TRACK, trackId: '0198f0a0-1111-7000-8000-000000000002' })).toMatchObject({ ok: false, reason: 'music' })
    expect(await encode(withSong, { ...TRACK, title: 'x'.repeat(101) })).toMatchObject({ ok: false, reason: 'music' })
    expect(blobs.size).toBe(3)
  })

  it('refuses a non-V4 / music expression', async () => {
    const expression = await expressionFor('Probe note text.')
    const blobs = blobsFor(expression)
    const v3 = clone(expression)
    ;(v3 as { expressionContractVersion: number }).expressionContractVersion = 3
    expect(await refusalReason(v3, CAPSULE, CANDIDATE, blobs)).toBe('unsupported')
    const music = clone(expression)
    music.musicRegion = { x: 16, y: 480, width: 328, height: 64, mode: 'text', type: music.noteType!, artwork: null }
    expect(await refusalReason(music, CAPSULE, CANDIDATE, blobs)).toBe('music')
  })

  it('snapshots caller inputs before the async digest (mutation during await cannot desync)', async () => {
    const expression = await expressionFor('Probe note text.')
    const blobs = blobsFor(expression)
    const originalX = expression.placements[0]!.x
    const originalBlob = Array.from(blobs.get('p0')!)
    const pending = encodeContentManifest({ expression, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: blobs })
    // Mutate the caller's inputs immediately after the synchronous prologue,
    // while the SHA-256 digest is still awaited.
    expression.placements[0]!.x = originalX + 999
    blobs.get('p0')![0] = 0xff
    const result = await pending
    expect(result.ok).toBe(true)
    if (!result.ok) return
    const parsed = await parseContentManifest(result.bytes)
    expect(parsed.expression.placements[0]!.x).toBe(originalX)
    expect(Array.from(parsed.photos[0]!.blobId)).toEqual(originalBlob)
    expect(parsed.expressionHash).toBe(await projectionHash(parsed.expression, CANDIDATE, new Map(parsed.photos.map((photo, index) => [`p${index}`, photo.blobId]))))
  })

  it('rejects a tampered expression hash and a tampered note region as INTEGRITY', async () => {
    const expression = await expressionFor('Probe note text.')
    const blobs = blobsFor(expression)
    const result = await encodeContentManifest({ expression, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: blobs })
    if (!result.ok) throw new Error('encode failed')
    const hashAscii = new TextEncoder().encode(await projectionHash(expression, CANDIDATE, blobs))
    const hashAt = findSubsequence(result.bytes, hashAscii)
    expect(hashAt).toBeGreaterThan(-1)
    const badHash = result.bytes.slice()
    badHash[hashAt] = badHash[hashAt] === 0x30 ? 0x31 : 0x30
    await expect(parseContentManifest(badHash)).rejects.toMatchObject({ code: 'INTEGRITY' })

    // noteRegion x is field 12 (tag 0x60) = zigzag32(16) = 0x20, right after has_note_region.
    const noteAt = findSubsequence(result.bytes, Uint8Array.of(0x58, 0x01, 0x60, 0x20))
    expect(noteAt).toBeGreaterThan(-1)
    const badRegion = result.bytes.slice()
    badRegion[noteAt + 3] = 0x22 // zigzag32(17) -> region x changed, hash no longer matches
    await expect(parseContentManifest(badRegion)).rejects.toMatchObject({ code: 'INTEGRITY' })
  })

  it('rejects a tampered root photo blob mapping and an over-bounded frame', async () => {
    const expression = await expressionFor('Probe note text.')
    const blobs = blobsFor(expression)
    const result = await encodeContentManifest({ expression, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: blobs })
    if (!result.ok) throw new Error('encode failed')
    // The first root PhotoEntry blobId is `0a 10` + 16x0x01; flip one byte so it
    // no longer matches the expression source blob id.
    const blobAt = findSubsequence(result.bytes, Uint8Array.of(0x0a, 0x10, ...new Array(16).fill(0x01)))
    expect(blobAt).toBeGreaterThan(-1)
    const badBlob = result.bytes.slice()
    badBlob[blobAt + 2] = 0x02
    await expect(parseContentManifest(badBlob)).rejects.toMatchObject({ code: 'INVALID_ENCODING' })

    // Existing parser frame limit: a >65536-byte buffer refuses OVERSIZED.
    await expect(parseContentManifest(new Uint8Array(65537))).rejects.toMatchObject({ code: 'OVERSIZED' })
  })

  it('refuses a contract-valid manifest whose final plaintext exceeds 65536', async () => {
    const varintLength = (value: number): number => {
      let rest = value
      let length = 1
      while (rest > 127) {
        rest = Math.floor(rest / 128)
        length += 1
      }
      return length
    }
    const withLongId = (expression: ResolvedExpression, index: number, id: string): ResolvedExpression => {
      const next = clone(expression)
      const previous = next.input.photos[index]!.contentId
      next.input.photos[index]!.contentId = id
      const placement = next.placements.find((item) => item.contentId === previous)
      if (!placement) throw new Error('missing placement for long-id counterexample')
      placement.contentId = id
      return next
    }
    const blobsOf = (expression: ResolvedExpression): Map<string, Uint8Array> =>
      new Map(expression.input.photos.map((photo, index) => [photo.contentId, Uint8Array.from({ length: 16 }, () => index + 1)]))

    const base = await expressionFor(null)
    // One probe (long opaque contentId, no note) derives the over-cap case from
    // real bytes: both BEXPR03 and the manifest grow by exactly 2 bytes per id
    // character (the contentId appears in source + placement), so a single
    // fixed-width measurement is enough — no fuzz, no tuning loop.
    const probeLength = 20000
    const probe = withLongId(base, 0, 'a'.repeat(probeLength))
    const probeBlobs = blobsOf(probe)
    expect(validateResolved(probe).ok).toBe(true)
    const probeProjection = projectionBytes(probe, CANDIDATE, probeBlobs).length
    expect(probeProjection).toBeLessThanOrEqual(65536)
    const probeEncode = await encodeContentManifest({ expression: probe, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: probeBlobs })
    expect(probeEncode.ok).toBe(true)
    if (!probeEncode.ok) return
    const probeManifest = probeEncode.bytes.length
    expect(probeManifest).toBeLessThanOrEqual(65536)

    // Put the projection just under the parser cap (same parity, same varint
    // bucket) and add a near-limit note (the manifest carries the note text;
    // BEXPR03 never does). Exactly 65536 is inside the plaintext cap.
    const target = probeProjection % 2 === 0 ? 65536 : 65535
    const step = (target - probeProjection) / 2
    const over = withLongId(base, 0, 'a'.repeat(probeLength + step))
    const note = 'n'.repeat(1000)
    over.input.note = note
    const overBlobs = blobsOf(over)
    const noteField = 1 + varintLength(note.length) + note.length
    const derivedManifest = probeManifest + 2 * step + noteField
    expect(validateResolved(over).ok).toBe(true)
    expect(projectionBytes(over, CANDIDATE, overBlobs).length).toBe(target)
    expect(projectionBytes(over, CANDIDATE, overBlobs).length).toBeLessThanOrEqual(65536)
    expect(derivedManifest).toBeGreaterThan(65536)

    const refused = await encodeContentManifest({ expression: over, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: overBlobs })
    expect(refused.ok).toBe(false)
    if (refused.ok) return
    expect(refused.reason).toBe('manifest-size')
    expect(Number(refused.detail?.split(' ')[0])).toBeGreaterThan(65536)

    // Near-edge WITHIN-bound variant is not bogusly rejected.
    const okStep = Math.floor((65536 - 8 - probeManifest) / 2)
    const within = withLongId(base, 0, 'a'.repeat(probeLength + okStep))
    const withinBlobs = blobsOf(within)
    expect(projectionBytes(within, CANDIDATE, withinBlobs).length).toBeLessThanOrEqual(65536)
    const withinResult = await encodeContentManifest({ expression: within, capsuleId: CAPSULE, candidateId: CANDIDATE, blobIdByContentId: withinBlobs })
    expect(withinResult.ok).toBe(true)
    if (withinResult.ok) expect(withinResult.bytes.length).toBeLessThanOrEqual(65536)
  })
})

describe('content manifest from a protobuf encoder', () => {
  // test/fixtures/manifest-proto3.bin: the song-band manifest this file encodes
  // ('Probe note text.', 3 photos, TRACK), parsed and re-serialized by Python
  // protobuf. Like Android's protobuf-java it leaves zero scalars out, so the
  // first photo and source carry no ordinal field.
  it('opens with a zero ordinal left out of the bytes', async () => {
    const { readFileSync } = await import('node:fs')
    const bytes = new Uint8Array(readFileSync(new URL('./fixtures/manifest-proto3.bin', import.meta.url)))
    const parsed = await parseContentManifest(bytes)
    expect(parsed.photos.map((photo) => photo.ordinal)).toEqual([0, 1, 2])
    expect(parsed.note).toBe('Probe note text.')
    expect(parsed.track).toEqual({ title: TRACK.title, artistDisplay: TRACK.artistDisplay })
  })
})
