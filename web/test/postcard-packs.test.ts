import { describe, expect, it } from 'vitest'
import reference from './postcard-packs-reference.json'
import { creatorChoices, creatorScene, sceneNoteLayout, type CreatorCandidateView } from '../src/collage/creatorPreview'
import { encodeContentManifest } from '../src/collage/manifest'
import { parseContentManifest } from '../src/collage/wire'
import { captureFrozenRenderedPlan } from '../src/collage/frozenRenderedPlan'
import { buildFrozenExpression } from '../src/collage/frozenExpression'
import { prepare, type TextMeasurer } from '../src/collage/prepare'
import { fontFile } from '../src/collage/fonts'
import { applicability, type PlanInput } from '../src/collage/planGrammars'
import {
  MIN_PHOTO_SHARE,
  PACK_GRAMMAR_IDS,
  minPhotoShare,
  packDef,
  packEligible,
  packGeometry,
  packPlans,
  validatePackPlan,
} from '../src/collage/postcardPacks'
import { PACK1_VERSION, PACK2_VERSION, offeredToSenders, styleById, styleDigestHex, styleIds, type CollageStyle } from '../src/collage/styles'
import { videoTile } from '../src/collage/creatorPreview'
import { freezeSelection } from '../src/create/creatorFreeze'

/**
 * The postcard packs (g28–g37, 24 styles) on the site, against the same
 * reference Android's `PostcardPacksTest` reads: identical geometry, the
 * same styles and digests, the same activation rules, and every offered
 * layout seals to an expression the recipient's own `prepare` opens.
 */

type Case = (typeof reference.cases)[number]

describe('postcard pack geometry', () => {
  it('matches the reference generated from the founder specs', () => {
    expect(reference.cases).toHaveLength(240)
    let offered = 0
    for (const entry of reference.cases as Case[]) {
      const at = `g${entry.grammar}/${entry.count}/note=${entry.note}/sound=${entry.sound}/video=${entry.video}`
      const plan = packGeometry(entry.grammar, entry.count, entry.note, entry.sound, entry.video)
      if (entry.plan === null) {
        expect(plan, at).toBeNull()
        continue
      }
      offered++
      const e = entry.plan
      expect(plan, at).not.toBeNull()
      expect(plan!.branch, at).toBe(e.branch)
      expect(plan!.tiles.map((tile) => [tile.rect.x, tile.rect.y, tile.rect.width, tile.rect.height, tile.shape]), at).toEqual(e.tiles)
      expect(plan!.note && [plan!.note.rect.x, plan!.note.rect.y, plan!.note.rect.width, plan!.note.rect.height], at).toEqual(e.note)
      expect(plan!.music && [plan!.music.rect.x, plan!.music.rect.y, plan!.music.rect.width, plan!.music.rect.height, plan!.music.mode], at).toEqual(e.music)
      const mark = (index: number) => {
        const m = plan!.provenance[index]!
        return [m.rect.x, m.rect.y, m.rect.width, m.rect.height, m.size, m.orientation, m.align, m.font, m.weight]
      }
      expect(mark(0), at).toEqual(e.brand)
      expect(mark(1), at).toEqual(e.sender)
      expect(plan!.provenance[1]!.role).toBe('sender')
      expect(plan!.decor.map((d) => [d.kind, d.rect.x, d.rect.y, d.rect.width, d.rect.height]), at).toEqual(e.decor)
    }
    expect(offered).toBe(115)
  })

  it('offers readable, non-overlapping layouts that hold the video square', () => {
    for (const gid of PACK_GRAMMAR_IDS) {
      let layouts = 0
      for (const count of [3, 4, 5]) for (const note of [true, false]) for (const sound of [true, false]) for (const video of [true, false]) {
        const plan = packGeometry(gid, count, note, sound, video)
        if (plan === null) continue
        layouts++
        const at = `g${gid} ${plan.branch} video=${video}`
        expect(plan.tiles, at).toHaveLength(count)
        expect(validatePackPlan(plan, minPhotoShare(gid)), at).toBe(true)
        for (const d of plan.decor) {
          expect(d.rect.x >= 0 && d.rect.y >= 0 && d.rect.x + d.rect.width <= 360 && d.rect.y + d.rect.height <= 640, at).toBe(true)
        }
        if (video) expect(plan.tiles.some((tile) => tile.shape === 'rect' && videoTile(tile.rect)), at).toBe(true)
        expect(plan.music === null, at).toBe(!sound)
      }
      expect(layouts, `g${gid}`).toBeGreaterThan(0)
    }
    expect(MIN_PHOTO_SHARE).toBe(0.42)
    expect(PACK_GRAMMAR_IDS.filter((gid) => minPhotoShare(gid) !== 0.42)).toEqual([29])
  })

  it('keeps silent grammars silent', () => {
    const d: PlanInput = { id: 'x', sender: 'mila', photos: [{ id: 'a', width: 2, height: 1 }, { id: 'b', width: 2, height: 1 }, { id: 'c', width: 2, height: 1 }], note: 'n', music: { artwork: false } }
    expect(applicability(d, packDef(36)!).ok).toBe(false)
    expect(applicability({ ...d, music: null }, packDef(36)!).ok).toBe(true)
  })
})

describe('postcard pack styles', () => {
  const perGrammar: Record<number, string[]> = {
    28: ['aegean', 'carbon-print', 'salt-linen'],
    29: ['celadon-mist', 'clay-veil'],
    30: ['kyoto-cedar', 'violet-fog'],
    31: ['fig-leaf', 'red-sun', 'silver-tide'],
    32: ['olive-stone', 'persimmon'],
    33: ['daylight-blue', 'porto-petrol', 'turmeric-reel'],
    34: ['pink-guava', 'reflex-blue'],
    35: ['apricot-press', 'opera-wine'],
    36: ['pine-velvet', 'sunlit-travertine', 'willow-chalk'],
    37: ['coffee-flash', 'violet-smoke'],
  }
  const packStyles = (): CollageStyle[] => styleIds().map((id) => styleById(id)!).filter((style) => style.version === PACK1_VERSION || style.version === PACK2_VERSION)

  it('registers twenty-four styles, two or three per grammar, in bundled faces', () => {
    const styles = packStyles()
    expect(styles).toHaveLength(24)
    expect(styles.filter((style) => style.version === PACK1_VERSION)).toHaveLength(12)
    const grouped: Record<number, string[]> = {}
    for (const style of styles) (grouped[style.grammar] ??= []).push(style.id)
    for (const key of Object.keys(grouped)) grouped[Number(key)]!.sort()
    expect(grouped).toEqual(perGrammar)
    for (const style of styles) {
      expect(style.version === PACK1_VERSION, style.id).toBe(style.grammar <= 32)
      for (const role of [style.brand, style.sender, style.note, style.music]) {
        expect(fontFile(role.font, role.weight, role.italic), `${style.id} ${role.font}/${role.weight}/${role.italic}`).not.toBeNull()
        expect(Number.isInteger(role.size)).toBe(true)
      }
      for (const value of Object.values(style.palette)) expect(value).toMatch(/^#[0-9a-f]{6}$/)
      expect(style.tracking).toBeGreaterThanOrEqual(-0.1)
      expect(style.tracking).toBeLessThanOrEqual(0.1)
      expect(['flat', 'soft', 'edge', 'raised']).toContain(style.surfaceMode)
      expect(style.wordmark!.ink).toMatch(/^#[0-9a-f]{6}$/)
      expect(style.wordmark!.orientation).toBe(style.grammar === 30 ? 'VERTICAL_UP' : null)
      // Hidden from senders until offered, like Android release builds.
      expect(offeredToSenders(style)).toBe(false)
      expect(offeredToSenders(style, false, true)).toBe(true)
    }
  })

  it('digests Pack 2 exactly as the pack published', async () => {
    const published: Record<string, string> = {
      'porto-petrol': 'a45768503e0829326a0fe888f4773c0030bf3a5ed9ca313d0c4cb37d80bdb88f',
      'turmeric-reel': '9100916954326c19baa23df53061f084e12d4bccd672838e36f9570d49c8ad50',
      'daylight-blue': 'a38b46f45192ae854265302d9de41396418e97360f3a490486852977a38abacd',
      'reflex-blue': 'a31c35af27c9ed0212043ed60995a94319c02f229ff71c72267c3d455fce6316',
      'pink-guava': 'fa03db564c82b3c445934dc4da4cf676b4e22ae38f01d70056aeeb968fa8ac39',
      'opera-wine': 'be769406ba85e17f6f19915021276e059551957a6e6985bbc0f583f7da9ba489',
      'apricot-press': '93d72bdb7662c840f29555c7dee243da17b56364e69f818d5e2c24e0f1b7d8af',
      'willow-chalk': '2e60bfbf06cc5ba83f1340b157e49df59c957281174fd57bb87ffc70639d9637',
      'sunlit-travertine': 'ff3a0c64b7525355aee229de234e8cfe271c62cb4d2c49ff04a3b4d9da5254e6',
      'pine-velvet': 'b72bf3448ed2f00681c87dfd1db052ee26145e629592360d1ee917f38a964c24',
      'coffee-flash': 'cb4b27157b69bbd757c740475b09c5c1f236d1b6adbdf2efe43320e4d1f53d54',
      'violet-smoke': '5ea482529cd9f714bf4353e2f7de0b66fb195f915d2bd482215e5e9b2f90024d',
    }
    for (const [id, hex] of Object.entries(published)) expect(await styleDigestHex(id), id).toBe(hex)
  })
})

describe('postcard pack activation', () => {
  const photo = (id: string, width: number, height: number) => ({ id, width, height })
  const d = (photos: PlanInput['photos'], note: string | null = 'Утро на море', music = false): PlanInput =>
    ({ id: 'pack', sender: 'mila', photos, note, music: music ? { artwork: false } : null })
  const wide = [photo('a', 2000, 1000), photo('b', 2100, 1000), photo('c', 1800, 1000)]
  const mixed = [photo('a', 1000, 1500), photo('b', 1500, 1000), photo('c', 1000, 1400)]
  const poster = photo('v', 1080, 1080)

  it('activates each grammar only for the content it was drawn for (Android parity)', () => {
    expect(packEligible(d(mixed, null), null).filter((gid) => gid <= 32)).toEqual([28, 29, 30, 31, 32])
    expect(packEligible(d([...mixed, photo('d', 1, 1), photo('e', 1, 1)], null), null)).toEqual([29, 30, 31, 32])
    expect(packEligible(d(wide), null)).toContain(33)
    expect(packEligible(d(wide, 'n', true), null)).toContain(33)
    expect(packEligible(d(wide, null), null)).not.toContain(33)
    expect(packEligible(d(wide, '   '), null)).not.toContain(33)
    expect(packEligible(d(mixed), null)).not.toContain(33)
    expect(packEligible(d([poster, ...wide.slice(0, 2)]), 'v')).toContain(34)
    expect(packEligible(d([poster, wide[0]!, photo('p', 1000, 1500), wide[1]!]), 'v')).toContain(34)
    expect(packEligible(d([poster, ...wide.slice(0, 2)]), null)).not.toContain(34)
    expect(packEligible(d([photo('v', 1080, 1000), ...wide.slice(0, 2)]), 'v')).not.toContain(34)
    expect(packEligible(d([poster, ...wide.slice(0, 2)], 'n', true), 'v')).not.toContain(34)
    expect(packEligible(d([poster, ...wide.slice(0, 2)]), 'v')).toEqual([34, 28, 29, 30, 31, 32])
    const duet = [photo('a', 1000, 1400), photo('b', 1000, 1300), photo('c', 1500, 1000)]
    expect(packEligible(d(duet, 'n', true), null)).toContain(35)
    expect(packEligible(d(duet), null)).not.toContain(35)
    expect(packEligible(d(wide, 'n', true), null)).not.toContain(35)
    expect(packEligible(d(mixed), null)).toContain(36)
    expect(packEligible(d(mixed, 'n', true), null)).not.toContain(36)
    expect(packEligible(d(wide), null)).not.toContain(36)
    expect(packEligible(d([poster, ...mixed.slice(0, 2)]), 'v')).toContain(36)
    expect(packPlans(36, d([poster, ...mixed.slice(0, 2)]), 'v')[0]!.branch).toBe('salon-three-video')
    expect(packPlans(36, d([poster, ...mixed]), 'v')[0]!.branch).toBe('salon-four-video')
    expect(packPlans(36, d(mixed), null)[0]!.branch).toBe('salon-three')
    expect(packEligible(d(mixed), null)).toContain(37)
    expect(packEligible(d([...mixed, photo('d', 1000, 1500)]), null)).toContain(37)
    expect(packEligible(d([photo('a', 1000, 1500), photo('b', 1000, 1400), photo('c', 1000, 1300)]), null)).not.toContain(37)
    expect(packEligible(d(mixed, 'n', true), null)).not.toContain(37)
    expect(packEligible({ ...d(mixed), sender: ' ' }, null).some((gid) => gid >= 33)).toBe(false)
    expect(packPlans(33, d(wide), null)[0]!.tiles.map((tile) => tile.photoId)).toEqual(['a', 'b', 'c'])
  })
})

// ---------------------------------------------------------------- end to end

const SENDER = 'mila'
const RECIPIENT = { userId: 'u-1', keyBundleId: 'b-1', directoryVersion: 'd-1' }
const TRACK = { trackId: '0198f0a0-1111-7000-8000-000000000001', title: 'Luce d’agosto', artistDisplay: 'Porto Lento' }
const NOTE = 'Утро на море.'

/** Proportional glyphs, one line box per wrapped line (as `creator-choices.test.ts`). */
const measurer: TextMeasurer = {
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

function photos(sizes: Array<[number, number]>, poster: boolean) {
  return sizes.map(([width, height], index) => ({
    contentId: poster && index === 0 ? 'v' : `p${index}`,
    width,
    height,
    contentHash: `${(index + 1).toString(16).padStart(2, '0')}`.repeat(32),
  }))
}

async function sealAndOpen(view: CreatorCandidateView, source: ReturnType<typeof photos>, withTrack: boolean) {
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
  return { expression: parsed.expression, opened }
}

describe('postcard packs in the sender pool', () => {
  const contents: Array<[string, Array<[number, number]>, boolean, boolean, number[]]> = [
    ['pack 1 with note and song', [[1000, 1500], [1500, 1000], [1000, 1000]], true, false, [28, 29, 30, 31, 35]],
    ['four photos, note, no sound', [[1000, 1500], [1500, 1000], [1000, 1000], [1200, 1000]], false, false, [28, 29, 31, 32, 36, 37]],
    ['three panoramas and a song', [[2000, 1000], [2100, 1000], [1800, 1000]], true, false, [28, 29, 30, 31, 33]],
    ['the video stage', [[1080, 1080], [2000, 1000], [2100, 1000]], false, true, [28, 29, 30, 31, 32, 34]],
    ['a portrait duet and a song', [[1000, 1400], [1000, 1300], [1500, 1000]], true, false, [28, 29, 30, 31, 35]],
    ['a silent salon', [[1000, 1500], [1500, 1000], [1000, 1400]], false, false, [28, 29, 30, 31, 32, 36, 37]],
    ['the salon with its video square', [[1080, 1080], [1000, 1500], [1500, 1000], [1000, 1400]], false, true, [28, 29, 31, 32, 34, 36]],
  ]

  it('stays hidden until offered', () => {
    const source = photos([[1000, 1500], [1500, 1000], [1000, 1400]], false)
    const preview = { id: 'c', sender: SENDER, photos: source, note: NOTE }
    const hidden = creatorChoices({ preview, measurer, track: null, seed: 's' })
    expect(hidden.some((view) => Number(view.grammarId.slice(1)) >= 28)).toBe(false)
    const offered = creatorChoices({ preview, measurer, track: null, seed: 's', packsOffered: true })
    expect(offered.some((view) => Number(view.grammarId.slice(1)) >= 28)).toBe(true)
    // The frozen grammars' own pool is unchanged.
    const frozen = (views: CreatorCandidateView[]) => views.filter((view) => Number(view.grammarId.slice(1)) < 28).map((view) => `${view.grammarId}/${view.styleId}/${view.branch}`).sort()
    expect(frozen(offered)).toEqual(frozen(hidden))
  })

  for (const [label, sizes, withTrack, poster, expected] of contents) {
    it(`offers, seals and opens every pack style: ${label}`, async () => {
      const source = photos(sizes, poster)
      const views = creatorChoices({
        preview: { id: 'c', sender: SENDER, photos: source, note: NOTE, music: withTrack ? { artwork: false } : null },
        measurer,
        track: withTrack ? TRACK : null,
        seed: label,
        packsOffered: true,
        posterContentId: poster ? 'v' : null,
      })
      const packViews = views.filter((view) => PACK_GRAMMAR_IDS.includes(Number(view.grammarId.slice(1))))
      expect([...new Set(packViews.map((view) => Number(view.grammarId.slice(1))))].sort((a, b) => a - b)).toEqual(expected)
      for (const view of packViews) {
        const gid = Number(view.grammarId.slice(1))
        const style = styleById(view.styleId)!
        expect(style.grammar).toBe(gid)
        if (poster) {
          const seat = view.slots.find((slot) => slot.photoId === 'v')!
          expect(videoTile(seat.destination), `${view.branch} seats the video`).toBe(true)
        }
        const at = `${view.grammarId}/${view.styleId}/${view.branch}`
        const { expression, opened } = await sealAndOpen(view, source, withTrack)
        expect(expression.grammarId, at).toBe(view.grammarId)
        expect(opened.kind, `${at}: ${opened.kind === 'rejected' ? opened.reason : ''}`).toBe('ready')
      }
      // Every style of every offered pack grammar is drawn.
      for (const gid of expected) {
        expect(packViews.filter((view) => view.grammarId === `g${gid}`).map((view) => view.styleId).sort(), `g${gid}`)
          .toEqual(styleIds().filter((id) => styleById(id)!.grammar === gid).sort())
      }
    })
  }
})
