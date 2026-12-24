import type { CreatorFreeze } from '../create/creatorFreeze'
import { ProtocolError } from '../protocol/errors'
import { hexToBytes } from '../protocol/bytes'
import { CollageError } from './errors'
import { encodeExpression } from './codec'
import { FONT_VERSION } from './fonts'
import type { FrozenRenderedRect } from './frozenRenderedPlan'
import { ACTIVE_GRAMMAR_IDS } from './planGrammars'
import { PACK_GRAMMAR_IDS } from './postcardPacks'
import {
  BRAND_TEXT,
  EXPRESSION_CONTRACT_V4,
  MUSIC_MODES_V4,
  MUSIC_VOICE_MODES_V4,
  type GeneratorInput,
  type PhotoRef,
  type Placement,
  type ProvenanceMark,
  type ResolvedExpression,
  type TextType,
  validateResolved,
} from './model'
import { sourceRect } from './prepare'
import { brandDisplay, PALETTE_VERSION, roleTextType, styleById, styleDigest, type CollageStyle } from './styles'

/**
 * T255 — pure local adapter: ONE frozen creator snapshot -> the EXISTING V4
 * `ResolvedExpression` + `encodeExpression` bytes.
 *
 * Mirrors the accepted Android `AllFamilyV4Adapter.kt` mapping (canvasVersion
 * 1, the painted grammar id, grammarVersion 1, `noteTreatment 'regular-region'`,
 * `diagnostics []`, the bundled style binding + `styleDigest`, plan-state note
 * face, `noteType` from the bundled style ONLY when no note was painted, the
 * painted decor planes (null when none), authored-order placements/provenance) but reads the geometry
 * ONLY from the already-painted deep-immutable `CreatorFreeze` — never from
 * `creatorChoices`/`planGrammars`/live props/a measurer. Nothing is
 * floored, rounded, or regenerated here: T252 already mounted the producer to
 * integers, so any fractional wire value is an honest typed refusal.
 *
 * The `epoch` is a REQUIRED explicit caller value; there is no default, no
 * derivation from `renderedKey`/`SessionStore`, and no new Create-epoch policy.
 * The output bytes are an UNSIGNED local expression — not a seal, grant, or
 * send authorization. The input snapshot is never mutated.
 */

export type FrozenExpressionRefusal =
  | 'epoch-invalid'
  | 'style-unknown'
  | 'style-mismatch'
  | 'unsupported'
  | 'slot-mismatch'
  | 'render-mismatch'
  | 'content-mismatch'
  | 'fraction'
  | 'source-mismatch'
  | 'note-mismatch'
  | 'music-mismatch'
  | 'contract'

export interface FrozenExpressionOk {
  ok: true
  expression: ResolvedExpression
  bytes: Uint8Array
}

export interface FrozenExpressionRefused {
  ok: false
  reason: FrozenExpressionRefusal
  detail?: string
}

export type FrozenExpressionResult = FrozenExpressionOk | FrozenExpressionRefused

const INT64_MAX = (2n ** 63n) - 1n
/** The frozen families and every postcard-pack grammar (g28–g52). */
const SEALABLE_GRAMMARS = new Set([...ACTIVE_GRAMMAR_IDS, ...PACK_GRAMMAR_IDS].map((id) => `g${id}`))
/** Bands that cannot be drawn without a cover. */
const COVER_ONLY_MODES = new Set(['thumbnail', 'tile-art', 'sleeve'])
/** Max value `CanonicalWriter.int` accepts (signed int32). */
const INT32_MAX = 0x7fffffff

function refuse(reason: FrozenExpressionRefusal, detail?: string): FrozenExpressionRefused {
  return detail === undefined ? { ok: false, reason } : { ok: false, reason, detail }
}

function isInt(value: number): boolean {
  return Number.isInteger(value)
}

function intRect(rect: { x: number; y: number; width: number; height: number }): boolean {
  return isInt(rect.x) && isInt(rect.y) && isInt(rect.width) && isInt(rect.height)
}

function copyRect(rect: FrozenRenderedRect): { x: number; y: number; width: number; height: number } {
  return { x: rect.x, y: rect.y, width: rect.width, height: rect.height }
}

/**
 * The V4 note `TextType` for an ABSENT note: the Android adapter binds the
 * bundled style note face (`textType(style.note)`, `line = ceil(size * 1.12)`),
 * `noteRegion`/`input.note` stay null and nothing is painted from it.
 */
function absentNoteType(style: CollageStyle): TextType {
  return roleTextType(style.note)
}

export async function buildFrozenExpression(frozen: CreatorFreeze, epoch: bigint): Promise<FrozenExpressionResult> {
  // Explicit caller epoch. No default, no policy: reject wrong type, negative,
  // or anything outside signed int64 instead of letting the codec's
  // `setBigInt64` silently wrap.
  if (typeof epoch !== 'bigint') return refuse('epoch-invalid', 'epoch must be a bigint')
  if (epoch < 0n || epoch > INT64_MAX) return refuse('epoch-invalid', `epoch out of int64 range: ${epoch}`)

  if (!SEALABLE_GRAMMARS.has(frozen.grammarId) || frozen.renderedPlan.grammarId !== frozen.grammarId) {
    return refuse('unsupported', `grammar ${frozen.grammarId}`)
  }
  if (frozen.renderedPlan.branchId !== frozen.branchId) {
    return refuse('render-mismatch', `rendered plan branch ${frozen.renderedPlan.branchId} != ${frozen.branchId}`)
  }
  if (frozen.renderedPlan.decor.some((plane) => !intRect(plane.region))) return refuse('fraction', 'decor region is not integral')

  const style = styleById(frozen.styleId)
  if (!style) return refuse('style-unknown', frozen.styleId)
  if (style.version !== frozen.styleVersion) {
    return refuse('style-mismatch', `bundled ${style.version} != frozen ${frozen.styleVersion}`)
  }
  // The painted render carries the style it was actually painted with; the
  // outer freeze must name THAT style, never another legitimate bundled style.
  if (
    frozen.renderedPlan.style.styleId !== frozen.styleId ||
    frozen.renderedPlan.style.styleVersion !== frozen.styleVersion
  ) {
    return refuse(
      'render-mismatch',
      `rendered style ${frozen.renderedPlan.style.styleId}@${frozen.renderedPlan.style.styleVersion} != ${frozen.styleId}@${frozen.styleVersion}`,
    )
  }
  if (`g${style.grammar}` !== frozen.grammarId) return refuse('style-mismatch', `style ${style.id} belongs to g${style.grammar}`)
  const digest = await styleDigest(frozen.styleId)
  if (!digest || digest.length !== 32) return refuse('style-unknown', `${frozen.styleId} has no bundled digest`)

  const planSlots = frozen.renderedPlan.slots
  if (frozen.slots.length < 3 || frozen.slots.length > 5 || planSlots.length !== frozen.slots.length) {
    return refuse('slot-mismatch', `${frozen.slots.length} slots vs ${planSlots.length} plan slots`)
  }

  const seenIds = new Set<string>()
  const seenHashes = new Set<string>()
  const photos: PhotoRef[] = []
  const placements: Placement[] = []
  for (let index = 0; index < frozen.slots.length; index++) {
    const slot = frozen.slots[index]!
    const planSlot = planSlots[index]!
    if (slot.ordinal !== index) return refuse('slot-mismatch', `slot ${index} ordinal ${slot.ordinal}`)
    if (slot.contentId !== planSlot.contentId) return refuse('slot-mismatch', `slot ${index} id ${slot.contentId} != ${planSlot.contentId}`)
    if (typeof slot.contentId !== 'string' || slot.contentId.trim() === '') return refuse('content-mismatch', `slot ${index} blank id`)
    if (!/^[0-9a-f]{64}$/.test(slot.contentHash)) return refuse('content-mismatch', `slot ${index} hash`)
    // Dimensions are written by `CanonicalWriter.int`: positive signed int32,
    // not merely integral/positive (2147483648 would throw ProtocolError).
    if (!isInt(slot.widthPx) || !isInt(slot.heightPx) || slot.widthPx < 1 || slot.heightPx < 1 || slot.widthPx > INT32_MAX || slot.heightPx > INT32_MAX) {
      return refuse('content-mismatch', `slot ${index} dimensions out of int32 range`)
    }
    if (seenIds.has(slot.contentId)) return refuse('content-mismatch', `duplicate id ${slot.contentId}`)
    if (seenHashes.has(slot.contentHash)) return refuse('content-mismatch', `duplicate hash for ${slot.contentId}`)
    seenIds.add(slot.contentId)
    seenHashes.add(slot.contentHash)

    const destination = planSlot.destination
    if (!intRect(destination) || !intRect(slot.crop)) {
      return refuse('fraction', `slot ${index} has a non-integer destination/crop`)
    }
    // The frozen source pixel window must be exactly the existing sourceRect
    // math on the outer crop/dimensions — validation only, never recomputed.
    const expectedSource = sourceRect(slot.crop, slot.widthPx, slot.heightPx)
    if (
      expectedSource === null ||
      expectedSource.x !== planSlot.source.x ||
      expectedSource.y !== planSlot.source.y ||
      expectedSource.width !== planSlot.source.width ||
      expectedSource.height !== planSlot.source.height
    ) {
      return refuse('source-mismatch', `slot ${index} source window does not match the frozen render`)
    }

    photos.push({
      contentId: slot.contentId,
      ordinal: index,
      widthPx: slot.widthPx,
      heightPx: slot.heightPx,
      contentHash: slot.contentHash,
    })
    placements.push({
      contentId: slot.contentId,
      x: destination.x,
      y: destination.y,
      width: destination.width,
      height: destination.height,
      crop: { x: slot.crop.x, y: slot.crop.y, width: slot.crop.width, height: slot.crop.height },
      maskId: null,
      contentRect: null,
      shape: planSlot.shape,
    })
  }

  const frozenNote = frozen.renderedPlan.note
  let noteRegion: { x: number; y: number; width: number; height: number } | null = null
  let noteType: TextType
  if (frozen.note !== null) {
    if (frozen.noteRegion === null || frozenNote === null) return refuse('note-mismatch', 'note text without a frozen region/face')
    // The outer note text must be the text that was actually painted; never send
    // a different note than the captured render wrapped.
    if (frozen.note !== frozenNote.text) return refuse('note-mismatch', 'outer note text differs from the painted note')
    const planRegion = copyRect(frozenNote.region)
    if (!intRect(planRegion) || !intRect(frozen.noteRegion)) return refuse('fraction', 'note region is not integral')
    if (
      planRegion.x !== frozen.noteRegion.x ||
      planRegion.y !== frozen.noteRegion.y ||
      planRegion.width !== frozen.noteRegion.width ||
      planRegion.height !== frozen.noteRegion.height
    ) {
      return refuse('note-mismatch', 'note region differs from the frozen render')
    }
    noteRegion = planRegion
    // EXACT frozen painted face/density (16/20 or 27/30), never the nominal
    // style size.
    noteType = {
      family: frozenNote.family,
      size: frozenNote.size,
      weight: frozenNote.weight,
      italic: frozenNote.italic,
      line: frozenNote.line,
    }
  } else {
    if (frozen.noteRegion !== null || frozenNote !== null) return refuse('note-mismatch', 'frozen region/face without note text')
    noteType = absentNoteType(style)
  }

  const frozenMusic = frozen.renderedPlan.music
  let musicRegion: ResolvedExpression['musicRegion'] = null
  const voice = frozen.voice ?? null
  if (voice !== null) {
    // A voice note paints the band's voice form: no song, no cover, the style's music face.
    if (frozen.track !== null || frozenMusic === null) return refuse('music-mismatch', 'voice note without a painted band, or beside a song')
    if (!(MUSIC_VOICE_MODES_V4 as readonly string[]).includes(frozenMusic.mode) || frozenMusic.artwork !== null) {
      return refuse('music-mismatch', `voice band mode ${frozenMusic.mode}`)
    }
    if (!intRect(frozenMusic.region)) return refuse('fraction', 'voice band region is not integral')
    const type = roleTextType(style.music)
    if (
      type.family !== frozenMusic.family || type.size !== frozenMusic.size || type.weight !== frozenMusic.weight
      || type.italic !== frozenMusic.italic || type.line !== frozenMusic.line
    ) {
      return refuse('music-mismatch', 'painted voice band face differs from the style')
    }
    musicRegion = { ...copyRect(frozenMusic.region), mode: frozenMusic.mode, type, artwork: null }
  } else if ((frozen.track === null) !== (frozenMusic === null)) {
    return refuse('music-mismatch', 'song without a painted band, or a band without a song')
  } else if (frozen.track !== null && frozenMusic !== null) {
    if ((MUSIC_VOICE_MODES_V4 as readonly string[]).includes(frozenMusic.mode)) return refuse('music-mismatch', 'a song in a voice band')
    if (frozenMusic.title !== frozen.track.title || frozenMusic.artist !== frozen.track.artistDisplay) {
      return refuse('music-mismatch', 'painted song words differ from the chosen song')
    }
    // A band that needs a cover is sealed only with the checked cover it was painted with.
    if (!(MUSIC_MODES_V4 as readonly string[]).includes(frozenMusic.mode)
      || (COVER_ONLY_MODES.has(frozenMusic.mode) && frozenMusic.artwork === null)) {
      return refuse('unsupported', `song band mode ${frozenMusic.mode}`)
    }
    if (!intRect(frozenMusic.region)) return refuse('fraction', 'song band region is not integral')
    // Android seals the style's music role, the same type the band was painted in.
    const type = roleTextType(style.music)
    if (
      type.family !== frozenMusic.family || type.size !== frozenMusic.size || type.weight !== frozenMusic.weight
      || type.italic !== frozenMusic.italic || type.line !== frozenMusic.line
    ) {
      return refuse('music-mismatch', 'painted song face differs from the style')
    }
    const painted = frozenMusic.artwork
    musicRegion = {
      ...copyRect(frozenMusic.region),
      mode: frozenMusic.mode,
      type,
      artwork: painted === null
        ? null
        : { provider: painted.provider, url: painted.url, sha256: hexToBytes(painted.sha256Hex), mimeType: painted.mimeType, width: painted.width, height: painted.height },
    }
  }

  if (frozen.renderedPlan.provenance.length === 0) return refuse('unsupported', 'provenance is empty')
  if (frozen.renderedPlan.provenance.some((mark) => !intRect(mark.region))) {
    return refuse('fraction', 'provenance region is not integral')
  }
  // The brand was painted as the style shows the word; the sealed text stays the word itself.
  const brandShown = brandDisplay(style, BRAND_TEXT)
  if (frozen.renderedPlan.provenance.some((mark) => mark.kind === 'brand' && mark.text !== brandShown)) {
    return refuse('contract', 'brand provenance was not painted as the style shows it')
  }
  const provenance: ProvenanceMark[] = frozen.renderedPlan.provenance.map((mark) => ({
    kind: mark.kind,
    text: mark.kind === 'brand' ? BRAND_TEXT : mark.text,
    x: mark.region.x,
    y: mark.region.y,
    width: mark.region.width,
    height: mark.region.height,
    family: mark.family,
    size: mark.size,
    weight: mark.weight,
    italic: mark.italic,
    line: mark.line,
    orientation: mark.orientation,
    align: mark.align,
  }))
  const senderMark = provenance.find((mark) => mark.kind === 'sender')
  if (senderMark && senderMark.text !== `From ${frozen.senderHandle}`) {
    return refuse('contract', 'sender provenance does not bind the frozen sender handle')
  }

  const input: GeneratorInput = {
    ownerId: frozen.ownerId,
    epoch,
    photos,
    note: frozen.note,
    music: frozen.track === null ? null : { trackId: frozen.track.trackId, artworkId: null },
  }

  const expression: ResolvedExpression = {
    canvasVersion: 1,
    grammarId: frozen.grammarId,
    grammarVersion: 1,
    branchId: frozen.branchId,
    input,
    placements,
    noteTreatment: 'regular-region',
    diagnostics: [],
    fontVersion: FONT_VERSION,
    paletteVersion: PALETTE_VERSION,
    expressionContractVersion: EXPRESSION_CONTRACT_V4,
    noteRegion,
    style: { styleId: frozen.styleId, styleVersion: frozen.styleVersion, digest: digest.slice() },
    noteType,
    musicRegion,
    provenance,
    decor: frozen.renderedPlan.decor.length === 0
      ? null
      : frozen.renderedPlan.decor.map((plane) => ({ kind: plane.kind, ...copyRect(plane.region) })),
  }

  const validation = validateResolved(expression)
  if (!validation.ok) return refuse('contract', validation.reasons.join('; '))

  let bytes: Uint8Array
  try {
    bytes = encodeExpression(expression)
  } catch (error) {
    // Known typed encoding failures (a wire field outside its contract) become
    // a typed refusal; anything else is a programming error and still throws.
    if (error instanceof CollageError) return refuse('contract', error.code)
    if (error instanceof ProtocolError) return refuse('contract', error.code)
    throw error
  }
  return { ok: true, expression, bytes }
}
