import { creatorScene, sceneNoteLayout, type CreatorCandidateView } from '../src/collage/creatorPreview'
import { buildFrozenExpression } from '../src/collage/frozenExpression'
import { captureFrozenRenderedPlan } from '../src/collage/frozenRenderedPlan'
import { encodeContentManifest } from '../src/collage/manifest'
import { prepare, type TextMeasurer } from '../src/collage/prepare'
import { styleById } from '../src/collage/styles'
import { parseContentManifest } from '../src/collage/wire'
import { freezeSelection } from '../src/create/creatorFreeze'

/** Seals a pack layout the way the site sends it, and opens it the way the recipient does. */

export const SENDER = 'mila'
const RECIPIENT = { userId: 'u-1', keyBundleId: 'b-1', directoryVersion: 'd-1' }
export const TRACK = { trackId: '0198f0a0-1111-7000-8000-000000000001', title: 'Luce d’agosto', artistDisplay: 'Porto Lento' }
export const NOTE = 'Утро на море.'

/** Proportional glyphs, one line box per wrapped line (as `creator-choices.test.ts`). */
export const measurer: TextMeasurer = {
  measure(request) {
    const glyph = request.size * 0.5
    const lines = request.text.split('\n')
    const spacing = (request.tracking ?? 0) * request.size
    const width = Math.max(...lines.map((line) => line.length * (glyph + spacing)))
    if (request.softWrap === false || width <= request.maxWidth) {
      const height = lines.length * request.line
      return { width, height, hasVisualOverflow: height > request.maxHeight }
    }
    const perLine = Math.max(1, Math.floor(request.maxWidth / glyph))
    const count = lines.reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / perLine)), 0)
    const height = count * request.line
    return { width: Math.min(width, perLine * glyph), height, hasVisualOverflow: height > request.maxHeight }
  },
}

export function photos(sizes: Array<[number, number]>, poster: boolean) {
  return sizes.map(([width, height], index) => ({
    contentId: poster && index === 0 ? 'v' : `p${index}`,
    width,
    height,
    contentHash: `${(index + 1).toString(16).padStart(2, '0')}`.repeat(32),
  }))
}

export async function sealAndOpen(view: CreatorCandidateView, source: ReturnType<typeof photos>, withTrack: boolean) {
  const style = styleById(view.styleId)!
  const scene = creatorScene({
    view,
    styleId: view.styleId,
    senderHandle: SENDER,
    noteText: NOTE,
    photos: new Map(source.map((photo) => [photo.contentId, { width: photo.width, height: photo.height }])),
    track: withTrack ? TRACK : null,
    measurer,
    cover: null,
  })
  const noteLayout = sceneNoteLayout(scene, measurer)?.layout ?? null
  const renderedPlan = captureFrozenRenderedPlan({ scene, noteLayout, branchId: view.branch, styleId: view.styleId, styleVersion: style.version, cover: null })
  const byId = new Map(source.map((photo) => [photo.contentId, photo]))
  const frozen = freezeSelection({
    branchId: view.branch,
    styleId: view.styleId,
    styleVersion: style.version,
    senderHandle: SENDER,
    slots: view.slots.map((slot, index) => ({
      contentId: slot.photoId,
      ordinal: index,
      contentHash: byId.get(slot.photoId)!.contentHash,
      widthPx: byId.get(slot.photoId)!.width,
      heightPx: byId.get(slot.photoId)!.height,
      crop: { ...slot.crop },
    })),
    note: NOTE,
    noteRegion: scene.note ? { ...scene.note.region } : null,
    noteFits: true,
    track: withTrack ? { ...TRACK, version: null, durationMs: null } : null,
    ownerId: 'owner-1',
    sessionGeneration: 1,
    recipient: RECIPIENT,
    renderedKey: 'rk',
    renderedPlan,
  })
  if (!frozen.ok) throw new Error(`freeze: ${frozen.reason}`)
  const sealed = await buildFrozenExpression(frozen.frozen, 3n)
  if (!sealed.ok) throw new Error(`${view.grammarId}/${view.styleId}/${view.branch}: ${sealed.reason} ${sealed.detail ?? ''}`)
  const encoded = await encodeContentManifest({
    expression: sealed.expression,
    capsuleId: Uint8Array.from({ length: 16 }, (_value, index) => 0xa0 + index),
    candidateId: 'cand-1',
    blobIdByContentId: new Map(source.map((photo, index) => [photo.contentId, Uint8Array.from({ length: 16 }, () => index + 1)])),
    ...(withTrack ? { track: { ...TRACK, version: null, durationMs: null } } : {}),
  })
  if (!encoded.ok) throw new Error(`manifest: ${encoded.reason} ${encoded.detail ?? ''}`)
  const parsed = await parseContentManifest(encoded.bytes)
  const opened = await prepare(
    parsed.expression,
    parsed.note,
    parsed.track,
    new Map(source.map((photo) => [photo.contentId, { width: photo.width, height: photo.height }])),
    measurer,
  )
  return { expression: parsed.expression, opened, bytes: encoded.bytes }
}
