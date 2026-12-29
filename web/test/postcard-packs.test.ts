import { describe, expect, it } from 'vitest'
import reference from './postcard-packs-reference.json'
import { creatorChoices, creatorScene, type CreatorCandidateView } from '../src/collage/creatorPreview'
import { fontFile } from '../src/collage/fonts'
import { applicability, type PlanInput } from '../src/collage/planGrammars'
import {
  MIN_PHOTO_SHARE,
  PACK7_GRAMMAR_IDS,
  PACK_GRAMMAR_IDS,
  minPhotoShare,
  packDef,
  packEligible,
  packGeometry,
  packPlans,
  cardLayout,
  validatePackPlan,
} from '../src/collage/postcardPacks'
import { PACK1_VERSION, PACK2_VERSION, PACK3_VERSION, PACK4_VERSION, PACK5_VERSION, PACK6_VERSION, PACK7_VERSION, POSTCARD_PACKS_OFFERED, offeredToSenders, styleById, styleDigestHex, styleIds, type CollageStyle } from '../src/collage/styles'
import { bestPalettes } from '../src/collage/photoMood'
import { videoTile } from '../src/collage/creatorPreview'
import { recordedArt } from './packArt'
import { NOTE, SENDER, TRACK, measurer, photos, sealAndOpen } from './packSeal'

/**
 * The postcard packs (g28–g59, 116 styles) on the site, against the same
 * reference Android's `PostcardPacksTest` reads: identical geometry, the
 * same styles and digests, the same activation rules, and every offered
 * layout seals to an expression the recipient's own `prepare` opens.
 */

type Case = (typeof reference.cases)[number]

describe('postcard pack geometry', () => {
  it('matches the reference generated from the founder specs', () => {
    expect(reference.cases).toHaveLength(768)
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
      expect(plan!.art === undefined, at).toBe(entry.grammar < 46)
      if (plan!.art) {
        expect(recordedArt(plan!), at).toEqual((e as unknown as { art: unknown }).art)
        // The recipient finds the same drawing by the sealed names alone.
        expect(cardLayout(`g${entry.grammar}`, plan!.branch), at).toEqual(plan)
      }
    }
    // Pack 3 offers only its nine production layouts of three or four media; pack 4 its twelve, with or without a note.
    // 148 drawn layouts plus the 19 note-free layouts of g33–g42 (not g35), 13 December 2026.
    // Pack 5 adds 8 layouts to g46 and g47, and 16 to g48, g49 and g50, with and without video;
    // pack 6 16 each to g51 and g52; pack 7 16 each to g53–g59.
    expect(offered).toBe(375)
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
        if (video) expect(plan.tiles.some((tile) => tile.shape !== 'ellipse' && videoTile(tile.rect)), at).toBe(true)
        expect(plan.music === null, at).toBe(!sound)
      }
      expect(layouts, `g${gid}`).toBeGreaterThan(0)
    }
    expect(MIN_PHOTO_SHARE).toBe(0.42)
    expect(PACK_GRAMMAR_IDS.filter((gid) => minPhotoShare(gid) !== 0.42)).toEqual([59, 52, 49, 29])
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
    38: ['lacquer-cut', 'polar-cut', 'sumi-cut'],
    39: ['celluloid-ink', 'neon-reel'],
    40: ['pistachio-step', 'pool-step'],
    41: ['mint-vinyl', 'radio-iris', 'rose-vinyl'],
    42: ['iris-proof', 'volcanic-proof'],
    43: ['amalfi-spritz', 'fondente', 'marina-signal'],
    44: ['camellia-screen', 'dusk-orchid', 'station-sodium'],
    45: ['arnica-lens', 'glacier-rust'],
    46: ['fuchsia-line', 'limoncello', 'malachite'],
    47: ['rain-check', 'vermilion-press'],
    48: ['fig-serif', 'four-inks', 'lipstick'],
    49: ['lightbox', 'safelight'],
    50: ['cherry-sky', 'lilac-axis'],
    51: ['midnight-chrome', 'petrol-pink', 'soot-orange', 'street-lamp', 'violet-lime'],
    52: ['black-white', 'burgundy-brass', 'pine-mint', 'soot-orange-trail', 'violet-lime-trail'],
    53: ['alfama-atlantic', 'alfama-cobalt', 'alfama-graphite', 'alfama-green-tile', 'alfama-miradouro', 'alfama-night-tejo', 'alfama-pink-facade'],
    54: ['gracht-brick', 'gracht-delft', 'gracht-gable-paper', 'gracht-green-shutters', 'gracht-night-canal', 'gracht-tulip', 'gracht-wet-cobble'],
    55: ['vltava-danube-morning', 'vltava-evening-sky', 'vltava-golden-roofs', 'vltava-graphite', 'vltava-secession', 'vltava-theatre-green', 'vltava-velvet-box'],
    56: ['koto-indigo', 'koto-matcha', 'koto-morning-mist', 'koto-persimmon', 'koto-rice-paper', 'koto-sumi', 'koto-temple-red'],
    57: ['marmo-carrara-sea', 'marmo-green-marble', 'marmo-lapis', 'marmo-night-duomo', 'marmo-pietra-serena', 'marmo-siena-sunset', 'marmo-verona-rose'],
    58: ['matinee-developing', 'matinee-golden-hour', 'matinee-olive-velvet', 'matinee-pool', 'matinee-red-title', 'matinee-silver-screen', 'matinee-white-screen', 'matinee-yellow-title'],
    59: ['pause-apricot', 'pause-butter', 'pause-graphite', 'pause-paper', 'pause-plum', 'pause-sage', 'pause-sea-morning'],
  }
  const packStyles = (): CollageStyle[] => styleIds().map((id) => styleById(id)!).filter((style) => [PACK1_VERSION, PACK2_VERSION, PACK3_VERSION, PACK4_VERSION, PACK5_VERSION, PACK6_VERSION, PACK7_VERSION].includes(style.version))

  it('registers a hundred and sixteen styles, seven or eight per grammar of pack 7, in bundled faces', () => {
    const styles = packStyles()
    expect(styles).toHaveLength(116)
    expect(styles.filter((style) => style.version === PACK7_VERSION)).toHaveLength(50)
    expect(styles.filter((style) => style.version === PACK6_VERSION)).toHaveLength(10)
    expect(styles.filter((style) => style.version === PACK5_VERSION)).toHaveLength(12)
    expect(styles.every((style) => style.id.length <= 32 && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(style.id))).toBe(true)
    expect(styles.filter((style) => style.version === PACK4_VERSION)).toHaveLength(8)
    // 33 frozen, 29 character, 12 refined, 116 pack styles.
    expect(styleIds()).toHaveLength(190)
    expect(styles.filter((style) => style.version === PACK1_VERSION)).toHaveLength(12)
    expect(styles.filter((style) => style.version === PACK3_VERSION)).toHaveLength(12)
    const grouped: Record<number, string[]> = {}
    for (const style of styles) (grouped[style.grammar] ??= []).push(style.id)
    for (const key of Object.keys(grouped)) grouped[Number(key)]!.sort()
    expect(grouped).toEqual(perGrammar)
    for (const style of styles) {
      expect(style.version === PACK1_VERSION, style.id).toBe(style.grammar <= 32)
      expect(style.version === PACK3_VERSION, style.id).toBe(style.grammar >= 38 && style.grammar <= 42)
      expect(style.version === PACK4_VERSION, style.id).toBe(style.grammar >= 43 && style.grammar <= 45)
      expect(style.version === PACK5_VERSION, style.id).toBe(style.grammar >= 46 && style.grammar <= 50)
      expect(style.version === PACK6_VERSION, style.id).toBe(style.grammar === 51 || style.grammar === 52)
      expect(style.version === PACK7_VERSION, style.id).toBe(style.grammar >= 53)
      expect(style.back !== undefined, style.id).toBe(style.grammar === 51 || style.grammar === 52)
      for (const accent of style.accents ?? []) expect(accent).toMatch(/^#[0-9a-f]{6}$/)
      for (const role of [style.brand, style.sender, style.note, style.music]) {
        expect(fontFile(role.font, role.weight, role.italic), `${style.id} ${role.font}/${role.weight}/${role.italic}`).not.toBeNull()
        expect(Number.isInteger(role.size)).toBe(true)
      }
      for (const value of Object.values(style.palette)) expect(value).toMatch(/^#[0-9a-f]{6}$/)
      expect(style.tracking).toBeGreaterThanOrEqual(-0.1)
      expect(style.tracking).toBeLessThanOrEqual(0.1)
      expect(['flat', 'soft', 'edge', 'raised', 'mono']).toContain(style.surfaceMode)
      expect(style.wordmark!.ink).toMatch(/^#[0-9a-f]{6}$/)
      expect(style.wordmark!.orientation).toBe(style.grammar === 30 || style.grammar === 43 ? 'VERTICAL_UP' : [38, 50, 51, 56].includes(style.grammar) ? 'VERTICAL_DOWN' : null)
      // Live for senders, like every Android build; still switchable off.
      expect(POSTCARD_PACKS_OFFERED).toBe(true)
      expect(offeredToSenders(style)).toBe(true)
      expect(offeredToSenders(style, false, false)).toBe(false)
    }
  })

  it('digests Pack 3 exactly as the pack published', async () => {
    const published: Record<string, string> = {
      'lacquer-cut': '3afb1904e7a49f4fae09cf4ecad3231f175b880fe6115f15142ffebae56b5695',
      'polar-cut': '4680d74ef2bec903be287314f8d80fd922f7681853567cabcac31ad96696ddc9',
      'sumi-cut': '9d8fd22628bfc01115d5bf07f6026112cc611bd1a20f6f06c220d9c78c8bfa6d',
      'celluloid-ink': '233237aafbf44601e28c2d1a50eb7da1e4660f118cb3c7bee2ad2a6e5f6bf11a',
      'neon-reel': 'b01fd7247d13d9cd3f5c40fb3ac377546cf06bc47c92eba4510e2e7e7d2e317a',
      'pool-step': '49afda6a05dc5cab2293757b173c2e3203cf09a61d5adca88bef6a8c60f78490',
      'pistachio-step': 'ca15d6022efe67155c97c796bf7317b67261683d63075f78e6be30a5dff53309',
      'radio-iris': '6d0bff17ba451a2c2e2cf89815f3cf3a396d32c28f84c96eb3454403e2800b97',
      'mint-vinyl': 'bdee7e49faad4b77bcc6d63e988ce8471d4097fb924ac2fd4b8641cf5a4cf56d',
      'rose-vinyl': 'c37301bf9458405b30789b23dd332641a9e0dc30aa81bba8907b997163b34d79',
      'volcanic-proof': 'ec6cd5785c101ae668151bc0e0d339a911ebef84b089798aadde78385c16cedf',
      'iris-proof': '68489161cbf8d47be6457df3385cf412353baf5961b50dc0dde752a284e50422',
    }
    for (const [id, hex] of Object.entries(published)) expect(await styleDigestHex(id), id).toBe(hex)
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
    // A note is optional in g33–g42 (owner, 13 December 2026): no text keeps the layout.
    expect(packEligible(d(wide, null), null)).toContain(33)
    expect(packEligible(d(wide, '   '), null)).toContain(33)
    expect(packPlans(33, d(wide, null), null)[0]!.note).toBeNull()
    expect(packEligible(d(mixed), null)).not.toContain(33)
    expect(packEligible(d([poster, ...wide.slice(0, 2)]), 'v')).toContain(34)
    expect(packEligible(d([poster, wide[0]!, photo('p', 1000, 1500), wide[1]!]), 'v')).toContain(34)
    expect(packEligible(d([poster, ...wide.slice(0, 2)]), null)).not.toContain(34)
    expect(packEligible(d([photo('v', 1080, 1000), ...wide.slice(0, 2)]), 'v')).not.toContain(34)
    expect(packEligible(d([poster, ...wide.slice(0, 2)], 'n', true), 'v')).not.toContain(34)
    expect(packEligible(d([poster, ...wide.slice(0, 2)]), 'v')).toEqual([53, 54, 55, 56, 57, 58, 59, 52, 48, 49, 50, 44, 34, 28, 29, 30, 31, 32])
    const duet = [photo('a', 1000, 1400), photo('b', 1000, 1300), photo('c', 1500, 1000)]
    expect(packEligible(d(duet, 'n', true), null)).toContain(35)
    expect(packEligible(d(duet), null)).not.toContain(35)
    // The Diptych's text block is half its composition: without a note it is not offered.
    expect(packEligible(d(duet, null, true), null)).not.toContain(35)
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
    expect(packEligible({ ...d(mixed), sender: ' ' }, null).some((gid) => gid >= 33 && gid <= 42)).toBe(false)
    expect(packPlans(33, d(wide), null)[0]!.tiles.map((tile) => tile.photoId)).toEqual(['a', 'b', 'c'])
  })

  it('activates pack 3 only for its three or four media (Android parity)', () => {
    const portrait = photo('p', 1000, 1400)
    const landscape = photo('l', 1200, 1000)
    const live = d([poster, portrait, landscape], 'n', true)
    expect(packEligible(live, 'v')).toContain(38)
    expect(packEligible(live, 'v')).toContain(41)
    expect(packPlans(38, live, 'v')[0]!.branch).toBe('monolith-cut')
    expect(packPlans(41, live, 'v')[0]!.branch).toBe('disc-live')
    expect(packEligible(live, null)).not.toContain(38)
    expect(packEligible(d([poster, portrait, landscape]), 'v')).not.toContain(38)
    expect(packEligible(d([photo('v', 1080, 1000), portrait, landscape], 'n', true), 'v')).not.toContain(41)
    const slim = [photo('a', 400, 1000), photo('b', 500, 1000), photo('c', 300, 1000)]
    expect(packPlans(39, d(slim), null)[0]!.branch).toBe('pillars-silent')
    expect(packPlans(39, d(slim, 'n', true), null)[0]!.branch).toBe('pillars-score')
    expect(packEligible(d([poster, ...slim.slice(0, 2)]), 'v')).not.toContain(39)
    expect(packEligible(d(mixed), null)).not.toContain(39)
    const steps = [photo('a', 1500, 1000), photo('b', 1300, 1000), photo('c', 1000, 1000)]
    expect(packPlans(40, d(steps), null)[0]!.branch).toBe('steps-still')
    expect(packPlans(40, d([poster, ...steps.slice(0, 2)]), 'v')[0]!.branch).toBe('steps-motion')
    expect(packEligible(d(steps, 'n', true), null)).not.toContain(40)
    expect(packEligible(d(wide), null)).not.toContain(40)
    const proof = [photo('a', 500, 1000), photo('b', 700, 1000), photo('c', 800, 1000)]
    expect(packPlans(42, d(proof), null)[0]!.branch).toBe('proof-pair')
    expect(packPlans(42, d([...proof, photo('d', 1200, 1000)]), null)[0]!.branch).toBe('proof-trio')
    expect(packPlans(42, d([poster, ...proof]), 'v')[0]!.branch).toBe('proof-motion')
    expect(packEligible(d([poster, ...proof.slice(0, 2)]), 'v')).not.toContain(42)
    expect(packEligible(d(proof, 'n', true), null)).not.toContain(42)
    expect(packEligible(d(slim, null), null)).toContain(39)
    expect(packPlans(39, d(slim, null), null)[0]!.note).toBeNull()
    expect(packEligible({ ...d(slim), sender: ' ' }, null).some((gid) => gid >= 38 && gid <= 42)).toBe(false)
    expect(packEligible(d([...proof, photo('d', 1200, 1000), photo('e', 1000, 1000)]), null).some((gid) => gid >= 38)).toBe(false)
    expect(packEligible(live, 'v').filter((gid) => gid < 43)[0]).toBe(38)
  })

  it('activates pack 4 only for three or four media, g44 only with the video square (Android parity)', () => {
    const three = [photo('a', 1000, 1400), photo('b', 1500, 1000), photo('c', 1200, 1000)]
    // g43 and g45: any three or four photos, note and sound optional; never a poster.
    for (const content of [d(three), d(three, null), d(three, 'n', true), d([...three, photo('d', 1000, 1000)], null, true)]) {
      expect(packEligible(content, null).filter((gid) => gid >= 43 && gid <= 45)).toEqual([43, 45])
    }
    expect(packPlans(43, d(three), null)[0]!.branch).toBe('headland-3-quiet')
    expect(packPlans(43, d([...three, photo('d', 1000, 1000)], 'n', true), null)[0]!.branch).toBe('headland-4-band')
    expect(packPlans(45, d(three, null, true), null)[0]!.branch).toBe('twin-lens-3-band')
    expect(packPlans(45, d(three, null), null)[0]!.note).toBeNull()
    expect(packPlans(45, d(three), null)[0]!.tiles.map((tile) => tile.shape)).toEqual(['ellipse', 'ellipse', 'rect'])
    // g44: the exactly square video frame in its 258 × 258 tile; g43 and g45 step aside.
    const corner = d([poster, ...three.slice(0, 2)], 'n', true)
    expect(packEligible(corner, 'v').filter((gid) => gid < 46)[0]).toBe(44)
    expect(packEligible(corner, 'v')).not.toContain(43)
    expect(packEligible(corner, 'v')).not.toContain(45)
    expect(packPlans(44, corner, 'v')[0]!.branch).toBe('corner-light-3-band')
    expect(packPlans(44, d([poster, ...three], null), 'v')[0]!.branch).toBe('corner-light-4-quiet')
    expect(packEligible(d(three), null)).not.toContain(44)
    expect(packEligible(d([photo('v', 1080, 1000), ...three.slice(0, 2)]), 'v')).not.toContain(44)
    // Five media never apply; the sender may be blank.
    expect(packEligible(d([...three, photo('d', 1, 1), photo('e', 1, 1)]), null).some((gid) => gid >= 43)).toBe(false)
    expect(packEligible({ ...d(three), sender: ' ' }, null)).toContain(43)
  })

  it('activates pack 5 for three or four media, its square grammars with the video (Android parity)', () => {
    const pack5 = (content: PlanInput, video: string | null) => packEligible(content, video).filter((gid) => gid >= 46 && gid <= 50)
    const three = [photo('a', 1500, 1000), photo('b', 1500, 1000), photo('c', 1200, 1000)]
    for (const content of [d(three), d(three, null), d(three, 'n', true), { ...d(three), sender: ' ' }]) {
      expect(pack5(content, null)).toEqual([46, 47, 48, 49, 50])
    }
    // Four photos: the narrow slide and the narrow blade need an upright photo beside the video's frame.
    expect(pack5(d([...three, photo('d', 1000, 1000)]), null)).toEqual([46, 47, 48])
    expect(pack5(d([...three, photo('d', 800, 1000)]), null)).toEqual([46, 47, 48, 49, 50])
    expect(pack5(d([poster, ...three]), 'v')).toEqual([48])
    expect(pack5(d([poster, ...three.slice(0, 2), photo('d', 800, 1000)]), 'v')).toEqual([48, 49, 50])
    expect(pack5(d([poster, ...three.slice(0, 2)]), 'v')).toEqual([48, 49, 50])
    expect(pack5(d([photo('v', 1080, 1000), ...three.slice(0, 2)]), 'v')).toEqual([])
    expect(pack5(d([...three, photo('d', 1, 1), photo('e', 1, 1)]), null)).toEqual([])
    expect(packPlans(50, d([poster, ...three.slice(0, 2)], 'n', true), 'v')[0]!.branch).toBe('pinwheel-3-note-band-video')
    expect(cardLayout('g50', 'pinwheel-9')).toBeNull()
    expect(cardLayout('g45', 'twin-lens-3-band')).toBeNull()
  })

  it('activates pack 6 for three or four media, the video always in tile 0 (Android parity)', () => {
    const pack6 = (content: PlanInput, video: string | null) => packEligible(content, video).filter((gid) => gid === 51 || gid === 52)
    const upright = [photo('a', 1000, 1400), photo('b', 1000, 1000), photo('c', 1500, 1000)]
    for (const content of [d(upright), d(upright, null), d(upright, 'n', true), { ...d(upright), sender: ' ' }]) {
      expect(pack6(content, null)).toEqual([51, 52])
    }
    // The signs hold narrow photos: lying ones would be cut to a slit.
    expect(pack6(d(wide), null)).toEqual([52])
    expect(pack6(d([photo('a', 1000, 1400), ...wide.slice(0, 2)]), null)).toEqual([52])
    expect(pack6(d([photo('a', 1000, 1400), ...wide]), null)).toEqual([51, 52])
    expect(pack6(d([poster, ...upright]), 'v')).toEqual([51, 52])
    expect(pack6(d([poster, ...wide.slice(0, 2)]), 'v')).toEqual([52])
    expect(pack6(d([photo('v', 1080, 1000), ...upright]), 'v')).toEqual([])
    expect(pack6(d([...upright, photo('d', 1, 1), photo('e', 1, 1)]), null)).toEqual([])
    for (const gid of [51, 52]) {
      for (const count of [3, 4]) for (const note of [true, false]) for (const sound of [true, false]) {
        const plan = packGeometry(gid, count, note, sound, true)!
        expect(plan.tiles.map((tile) => videoTile(tile.rect)), plan.branch).toEqual([true, ...Array(count - 1).fill(false)])
        // Nothing is ever drawn over the photos.
        expect(plan.art!.over, plan.branch).toEqual([])
      }
    }
    expect(packPlans(51, d([poster, ...upright.slice(0, 2)], 'n', true), 'v')[0]!.branch).toBe('signs-3-note-band-video')
    expect(packPlans(52, d(upright, null), null)[0]!.branch).toBe('trail-3')
    expect(cardLayout('g52', 'trail-9')).toBeNull()
  })
})

describe('postcard pack 7', () => {
  const photo = (id: string, width: number, height: number) => ({ id, width, height })
  const content = (photos: PlanInput['photos'], note: string | null = 'n', music = false): PlanInput =>
    ({ id: 'pack', sender: 'mila', photos, note, music: music ? { artwork: false } : null })
  const pack7 = (d: PlanInput, video: string | null) => packEligible(d, video).filter((gid) => gid >= 53)
  const poster = photo('v', 1080, 1080)
  const upright = [photo('a', 1000, 1400), photo('b', 1000, 1000), photo('c', 1000, 1300)]
  const wide = [photo('a', 1500, 1000), photo('b', 1600, 1000), photo('c', 1200, 1000)]

  it('is offered for three or four media, matinee only where enough photos lie down (Android parity)', () => {
    expect(pack7(content(upright), null)).toEqual([53, 54, 55, 56, 57, 59])
    expect(pack7(content(wide), null)).toEqual([53, 54, 55, 56, 57, 58, 59])
    expect(pack7(content([...upright, wide[0]!].map((p, i) => ({ ...p, id: `p${i}` }))), null)).toEqual([53, 54, 55, 56, 57, 59])
    // Four lying photos have none for a canal house.
    expect(pack7(content([...wide, photo('d', 1300, 1000)]), null)).toEqual([53, 55, 56, 57, 58, 59])
    expect(pack7(content([poster, upright[0]!, wide[0]!].map((p, i) => ({ ...p, id: i === 0 ? 'v' : `p${i}` }))), 'v')).toEqual([53, 54, 55, 56, 57, 58, 59])
    expect(pack7(content([poster, ...upright]), 'v')).toEqual([53, 54, 55, 56, 57, 59])
    // A video that is not square, or five media, never.
    expect(pack7(content([photo('v', 1080, 1000), ...upright.slice(0, 2)]), 'v')).toEqual([])
    expect(pack7(content([...upright, photo('d', 1, 1), photo('e', 1, 1)]), null)).toEqual([])
  })

  for (const gid of PACK7_GRAMMAR_IDS) it(`g${gid} holds every composition, with voice, song and silence, REMANENCE on it and no place or date`, async () => {
    const grammar = `g${gid}`
    const lying: Array<[number, number]> = [[1500, 1000], [1600, 1000], [1000, 1300], [1400, 1000]]
    const three: Array<[number, number]> = [[1500, 1000], [1600, 1000], [1400, 1000]]
    const compositions: Array<[string, Array<[number, number]>, boolean]> = [
      ['3 photos', three, false], ['2 photos and the video', [[1080, 1080], ...three.slice(0, 2)], true],
      ['4 photos', lying, false], ['3 photos and the video', [[1080, 1080], lying[0]!, lying[2]!, lying[1]!], true],
    ]
    const palettes = styleIds().filter((id) => styleById(id)!.grammar === gid)
    expect(palettes.length).toBeGreaterThanOrEqual(6)
    expect(palettes.length).toBeLessThanOrEqual(8)
    for (const [name, sizes, video] of compositions) for (const sound of ['silent', 'song', 'voice'] as const) for (const note of [NOTE, null]) {
      const at = `${grammar} ${name}, ${sound}, ${note === null ? 'no note' : 'note'}`
      const source = photos(sizes, video)
      const voice = sound === 'voice' ? { durationMs: 12_000, peaks: new Uint8Array(48).fill(90) } : null
      const input = {
        preview: { id: 'c', sender: SENDER, photos: source, note, music: sound === 'silent' ? null : { artwork: false } },
        measurer, track: sound === 'song' ? TRACK : null, voice, seed: at, posterContentId: video ? 'v' : null,
      }
      const views = creatorChoices(input).filter((view) => view.grammarId === grammar)
      // Three or four palettes reach the sender, never all eight.
      expect(views.length, at).toBe(4)
      for (const view of views) {
        expect(view.provenance.map((mark) => mark.kind), at).toEqual(['brand', 'sender'])
        expect(view.provenance[0]!.text, at).toBe('Remanence')
        const scene = creatorScene({
          view, styleId: view.styleId, senderHandle: SENDER, noteText: note, measurer, cover: null, track: sound === 'song' ? TRACK : null, voice,
          photos: new Map(source.map((entry) => [entry.contentId, { width: entry.width, height: entry.height }])),
        })
        // Every word on the front: the wordmark, the sender, the sender's note and the sound's own line.
        expect(scene.provenance.map((mark) => mark.text.toUpperCase()), at).toEqual(['REMANENCE', `FROM ${SENDER.toUpperCase()}`])
        expect(scene.note?.text ?? null, at).toBe(note)
        expect(view.slots.length, at).toBe(sizes.length)
        if (video) expect(videoTile(view.slots.find((slot) => slot.photoId === 'v')!.destination), at).toBe(true)
      }
    }
    // Every palette seals and opens, not only the ones shown first.
    const source = photos(three, false)
    const all = creatorChoices({ preview: { id: 'c', sender: SENDER, photos: source, note: NOTE, music: { artwork: false } }, measurer, track: TRACK, seed: 'all', styleIds: palettes })
    expect(all.map((view) => view.styleId).sort()).toEqual([...palettes].sort())
    for (const view of all) expect((await sealAndOpen(view, source, true)).opened.kind, view.styleId).toBe('ready')
  })
})

// ---------------------------------------------------------------- end to end

describe('a note longer than a layout holds (owner, 13 December 2026)', () => {
  const LONG = 'Ещё один тоннель, и снова море. Мы ехали весь день, и солнце садилось прямо в воду за окном.'
  const wide = photos([[2000, 1000], [2100, 1000], [1800, 1000]], false)
  const choices = (wholeText: string | null) => creatorChoices({
    preview: { id: 'c', sender: SENDER, photos: wide, note: LONG, music: { artwork: false } },
    measurer, track: TRACK, seed: 'long', packsOffered: true, wholeText,
  })

  it('drops the layout without the letter', () => {
    expect(choices(null).some((view) => view.grammarId === 'g33')).toBe(false)
  })

  it('prints as much as fits and sends the rest to the back', () => {
    const views = choices(LONG)
    const coast = views.find((view) => view.grammarId === 'g33')!
    expect(coast.noteText).toBeDefined()
    expect(LONG.startsWith(coast.noteText!.replace(/…$/u, ''))).toBe(true)
    // The whole-text layouts come first.
    const firstCut = views.findIndex((view) => view.noteText !== undefined)
    expect(views.slice(firstCut).every((view) => view.noteText !== undefined)).toBe(true)
    expect(views.slice(0, firstCut).length).toBeGreaterThan(0)
    // A layout that holds the whole text prints it as it is.
    expect(views[0]!.noteText).toBeUndefined()
  })
})

describe('postcard packs in the sender pool', () => {
  const contents: Array<[string, Array<[number, number]>, boolean, boolean, number[]]> = [
    ['pack 1 with note and song', [[1000, 1500], [1500, 1000], [1000, 1000]], true, false, [28, 29, 30, 31, 35, 43, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 59]],
    ['four photos, note, no sound', [[1000, 1500], [1500, 1000], [1000, 1000], [1200, 1000]], false, false, [28, 29, 31, 32, 36, 37, 43, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59]],
    ['three panoramas and a song', [[2000, 1000], [2100, 1000], [1800, 1000]], true, false, [28, 29, 30, 31, 33, 43, 45, 46, 47, 48, 49, 50, 52, 53, 54, 55, 56, 57, 58, 59]],
    ['the video stage', [[1080, 1080], [2000, 1000], [2100, 1000]], false, true, [28, 29, 30, 31, 32, 34, 44, 48, 49, 50, 52, 53, 54, 55, 56, 57, 58, 59]],
    ['a portrait duet and a song', [[1000, 1400], [1000, 1300], [1500, 1000]], true, false, [28, 29, 30, 31, 35, 43, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 59]],
    ['a silent salon', [[1000, 1500], [1500, 1000], [1000, 1400]], false, false, [28, 29, 30, 31, 32, 36, 37, 43, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 59]],
    ['the salon with its video square', [[1080, 1080], [1000, 1500], [1500, 1000], [1000, 1400]], false, true, [28, 29, 31, 32, 34, 36, 44, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59]],
    ['pack 3: monolith and disc with the video square and a song', [[1080, 1080], [1000, 1400], [1200, 1000]], true, true, [28, 29, 30, 31, 38, 41, 44, 48, 49, 50, 52, 53, 54, 55, 56, 57, 58, 59]],
    // Slim verticals: Android's envelope-50 solver drops g28, g29, g31 and g32 here (it offers 30 and 39); the
    // site's matcher crops them, as with g34 above. The pack-3 grammar is the same on both.
    ['pack 3: silent pillars', [[400, 1000], [500, 1000], [300, 1000]], false, false, [28, 29, 30, 31, 32, 39, 43, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 59]],
    ['pack 3: scored pillars', [[400, 1000], [500, 1000], [300, 1000]], true, false, [28, 29, 30, 31, 39, 43, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 59]],
    ['pack 3: still steps', [[1500, 1000], [1300, 1000], [1000, 1000]], false, false, [28, 29, 30, 31, 32, 37, 40, 43, 45, 46, 47, 48, 49, 50, 52, 53, 54, 55, 56, 57, 59]],
    ['pack 3: steps with the video square', [[1080, 1080], [1500, 1000], [1300, 1000]], false, true, [28, 29, 30, 31, 32, 40, 44, 48, 49, 50, 52, 53, 54, 55, 56, 57, 58, 59]],
    ['pack 3: proof of three', [[500, 1000], [700, 1000], [800, 1000]], false, false, [28, 29, 30, 31, 32, 42, 43, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 59]],
    ['pack 3: proof of four', [[500, 1000], [700, 1000], [800, 1000], [1200, 1000]], false, false, [28, 29, 31, 32, 36, 37, 42, 43, 45, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 59]],
    ['pack 3: proof with the video square', [[1080, 1080], [500, 1000], [700, 1000], [800, 1000]], false, true, [28, 29, 31, 32, 36, 42, 44, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 59]],
  ]

  it('is offered by default and can still be hidden', () => {
    const source = photos([[1000, 1500], [1500, 1000], [1000, 1400]], false)
    const preview = { id: 'c', sender: SENDER, photos: source, note: NOTE }
    const hidden = creatorChoices({ preview, measurer, track: null, seed: 's', packsOffered: false })
    expect(hidden.some((view) => Number(view.grammarId.slice(1)) >= 28)).toBe(false)
    const offered = creatorChoices({ preview, measurer, track: null, seed: 's' })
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
        if (withTrack) {
          // The packs keep the band they were drawn with; the 9 November caption rule is for g1–g27 only.
          const designed = gid === 29 || gid === 31 ? 'caption' : gid === 30 ? 'card' : 'plate'
          expect(expression.musicRegion?.mode, at).toBe(designed)
        }
        expect(opened.kind, `${at}: ${opened.kind === 'rejected' ? opened.reason : ''}`).toBe('ready')
      }
      // Every style of every offered pack grammar is drawn; of pack 7 the four that suit the photos.
      const drawn = (gid: number) => {
        const ids = styleIds().filter((id) => styleById(id)!.grammar === gid)
        return (gid >= 53 ? bestPalettes(ids, null) : ids).sort()
      }
      for (const gid of expected) {
        expect(packViews.filter((view) => view.grammarId === `g${gid}`).map((view) => view.styleId).sort(), `g${gid}`)
          .toEqual(drawn(gid))
      }
    })
  }
})
