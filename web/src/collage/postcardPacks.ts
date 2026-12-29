import { polygonArea } from './cardArt'
import { pack5 } from './pack5'
import { pack6 } from './pack6'
import { pack7 } from './pack7'
import { CANVAS_HEIGHT, CANVAS_WIDTH, anyCollision, applicability, type GrammarDef, type Plan, type PlanDecor, type PlanInput, type PlanMark, type PlanRect, type PlanTile } from './planGrammars'

/**
 * The founder-approved postcard packs (12 December 2026, the fifth 22 December, the sixth 24 December, the seventh 29 December): Android
 * `PostcardPacks` line for line, each layout at fixed print coordinates on
 * the 360 × 640 canvas. All are checked against
 * `test/postcard-packs-reference.json`, generated from the founder's specs.
 *
 * Pack 1 (g28–g32): contact sheet, passe-partout, diptych with a song spine,
 * affiche, diary. 3–5 photos (g28: 3–4), note and sound optional, the video
 * square in tile 0. Its typographic marks have no wire form and are not drawn;
 * its planes are decor. A layout is offered only where it passes
 * {@link validatePackPlan}; the passe-partout keeps a 33% photo floor.
 *
 * Pack 2 (g33–g37): film strip, video stage, cover duet, salon, after rain.
 * Specialist layouts: a note is required and each grammar asks for its own
 * photo shapes, sound and video. g34 needs the video square; g36 can seat it
 * in its own `-video` branches.
 *
 * Pack 3 (g38–g42): monolith, pillars, steps, disc cover, contact proof.
 * Bold specialists at the spec's fixed coordinates: a note is required and
 * only the production layouts of three or four media are offered (the spec's
 * one- and two-photo studies of g38 and g41 are not). g38 and g41 need the
 * video square and sound; g39 never seats video; g40 and g42 are silent and
 * can seat the video square (g42 only among four).
 *
 * Pack 4 (g43–g45): headland, corner light, twin lens. Only three or four
 * media; note and sound optional (a band, or the photos take its 64 px). g44
 * needs the video square in its 258 × 258 top-right tile; g43 and g45 never
 * seat video. g45's two upper frames are ellipses.
 *
 * Pack 5 (g46–g50): leporello, slant, syllables, slides, pinwheel, in
 * `pack5.ts`. Three or four media; note and sound optional. Photos may be cut
 * to polygons or turned, and {@link cardLayout} finds that drawing again from a
 * sealed card. g48, g49 and g50 can seat the video square; the slide floor is
 * 38% (its mounts take the rest).
 *
 * Pack 6 (g51–g52): signs, trail, in `pack6.ts`. Three or four media, note and
 * sound optional, the video square in tile 0; drawn as pack 5 is. The trail's
 * floor is 38% too (its card sheets take the rest).
 *
 * Pack 7 (g53–g59): alfama, gracht, vltava, koto, marmo, matinee, pause, in
 * `pack7.ts`. Three or four media, note and sound optional, the video square in
 * its own `-video` branches. The matinee asks for lying photos and the
 * four-photo gracht for an upright one; the pause keeps margins, so its floor is 36%.
 *
 * Old receivers cannot open these styles, so senders see them only when
 * offered (`POSTCARD_PACKS_OFFERED` in `styles.ts`, Android `PostcardPacks.enabled`).
 */

export const PACK1_GRAMMAR_IDS = [28, 29, 30, 31, 32] as const
export const PACK2_GRAMMAR_IDS = [33, 34, 35, 36, 37] as const
export const PACK3_GRAMMAR_IDS = [38, 39, 40, 41, 42] as const
export const PACK4_GRAMMAR_IDS = [43, 44, 45] as const
export const PACK5_GRAMMAR_IDS = [46, 47, 48, 49, 50] as const
export const PACK6_GRAMMAR_IDS = [51, 52] as const
export const PACK7_GRAMMAR_IDS = [53, 54, 55, 56, 57, 58, 59] as const
/** The grammars that draw beyond their sealed rectangles. */
const ART_GRAMMAR_IDS: number[] = [...PACK7_GRAMMAR_IDS, ...PACK6_GRAMMAR_IDS, ...PACK5_GRAMMAR_IDS]
/** Pack 7, pack 6, pack 5, pack 4, pack 3, the pack-2 specialists, then pack 1, as Android enumerates them. */
export const PACK_GRAMMAR_IDS: number[] = [...PACK7_GRAMMAR_IDS, ...PACK6_GRAMMAR_IDS, ...PACK5_GRAMMAR_IDS, ...PACK4_GRAMMAR_IDS, ...PACK3_GRAMMAR_IDS, ...PACK2_GRAMMAR_IDS, ...PACK1_GRAMMAR_IDS]

export const PACK_DEFS: GrammarDef[] = [
  { id: 28, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4] },
  { id: 29, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4, 5] },
  { id: 30, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4, 5] },
  { id: 31, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4, 5] },
  { id: 32, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4, 5] },
  { id: 33, music: 'optional', artwork: 'optional', note: 'optional', counts: [3] },
  { id: 34, music: 'unsupported', artwork: 'ignored', note: 'optional', counts: [3, 4] },
  { id: 35, music: 'required', artwork: 'optional', note: 'required', counts: [3] },
  { id: 36, music: 'unsupported', artwork: 'ignored', note: 'optional', counts: [3, 4] },
  { id: 37, music: 'unsupported', artwork: 'ignored', note: 'optional', counts: [3, 4] },
  { id: 38, music: 'required', artwork: 'optional', note: 'optional', counts: [3] },
  { id: 39, music: 'optional', artwork: 'optional', note: 'optional', counts: [3] },
  { id: 40, music: 'unsupported', artwork: 'ignored', note: 'optional', counts: [3] },
  { id: 41, music: 'required', artwork: 'optional', note: 'optional', counts: [3] },
  { id: 42, music: 'unsupported', artwork: 'ignored', note: 'optional', counts: [3, 4] },
  { id: 43, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4] },
  { id: 44, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4] },
  { id: 45, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4] },
  { id: 46, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4] },
  { id: 47, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4] },
  { id: 48, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4] },
  { id: 49, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4] },
  { id: 50, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4] },
  { id: 51, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4] },
  { id: 52, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4] },
  { id: 53, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4] },
  { id: 54, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4] },
  { id: 55, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4] },
  { id: 56, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4] },
  { id: 57, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4] },
  { id: 58, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4] },
  { id: 59, music: 'optional', artwork: 'optional', note: 'optional', counts: [3, 4] },
]

/** Android `FrozenResolve.MIN_PHOTO_SHARE`. */
export const MIN_PHOTO_SHARE = 0.42

/** The photo floor each grammar's layouts must clear (frozen 42%, the passe-partout 33%, the slides and the trail 38%, the pause 36%). */
export function minPhotoShare(gid: number): number {
  return gid === 29 ? 0.33 : gid === 49 || gid === 52 ? 0.38 : gid === 59 ? 0.36 : MIN_PHOTO_SHARE
}

export function isPackGrammar(gid: number): boolean {
  return PACK_GRAMMAR_IDS.includes(gid)
}

export function packDef(gid: number): GrammarDef | null {
  return PACK_DEFS.find((def) => def.id === gid) ?? null
}

function hasText(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.trim() !== ''
}

/**
 * Grammars that apply to `d` with `posterId` as the video square's frame:
 * pack 7, pack 6, pack 5, pack 4, pack 3, the pack-2 specialists, then pack 1.
 */
export function packEligible(d: PlanInput, posterId: string | null): number[] {
  const photos = d.photos
  if (photos.some((photo) => !(photo.width > 0) || !(photo.height > 0))) return []
  // The video square's frame: g34 and g36 seat it only when it is exactly square.
  const video = posterId !== null && photos.some((photo) => photo.id === posterId && photo.width === photo.height)
  const a = photos.filter((photo) => photo.id !== posterId).map((photo) => photo.width / photo.height)
  // Pack 3 sorts the ratios for admission only; the solver still matches photos to tiles.
  const s = [...a].sort((x, y) => x - y)
  // Packs 3, 5, 6 and 7 seat a poster only when it is the exactly square video frame.
  const seat = posterId === null || video
  const within = (x: number, lo: number, hi: number) => x >= lo && x <= hi
  const note = hasText(d.note) ? d.note : null
  const music = d.music ?? null
  const normal: PlanInput = { ...d, note, music }
  return PACK_GRAMMAR_IDS.filter((gid) => {
    if (!applicability(normal, packDef(gid)!).ok) return false
    if (packGeometry(gid, photos.length, note !== null, music !== null, posterId !== null) === null) return false
    if (gid <= 32) return true
    // Pack 4 keeps the note and the sender optional, as pack 1 does.
    if (gid === 43 || gid === 45) return posterId === null
    if (gid === 44) return video
    // Wide screens: a lying photo for each, or one beside the video, or two among four.
    if (gid === 58) return seat && a.filter((x) => x >= 1.2).length >= (video ? 1 : photos.length === 4 ? 2 : 3)
    // Three narrow houses in a row want at least one photo that is not lying.
    if (gid === 54) return seat && (photos.length === 3 || s[0]! <= 1.05)
    if (gid >= 53) return seat
    if (gid === 46 || gid === 47) return posterId === null
    if (gid === 48 || gid === 52) return seat
    // The signs' left photo is always narrow; of three photos the right one is tall as well.
    if (gid === 51) return seat && s[0]! <= 0.8 && (photos.length === 4 || s[1]! <= 1.05)
    // The four-photo slides and pinwheel each hold one narrow frame: without an upright photo it would cut a face or a subject.
    if (gid === 49 || gid === 50) return seat && (photos.length === 3 || s[0]! <= 0.8)
    if (d.sender.trim() === '') return false
    switch (gid) {
      case 33: return posterId === null && a.every((x) => x >= 1.5 && x <= 2.8)
      case 34: return video && a.filter((x) => x >= 1.5).length >= (a.length === 2 ? 2 : 1)
      case 35: return posterId === null && a.filter((x) => x >= 0.45 && x <= 1.05).length >= 2
      case 36: return posterId === null ? a.some((x) => x < 0.95) && a.some((x) => x > 1.05) : video && a.some((x) => x < 0.95)
      case 37: return posterId === null && (a.length === 4 || a.some((x) => x > 1.05))
      case 38: return video && within(s[0]!, 0.55, 0.88) && within(s[1]!, 0.9, 1.5)
      case 39: return posterId === null && a.every((x) => within(x, 0.24, 0.56))
      case 40: return seat && a.every((x) => within(x, 0.9, 1.65)) && a.filter((x) => x >= 1.08).length >= 2
      case 41: return video && within(s[0]!, 0.6, 0.92) && within(s[1]!, 0.94, 1.25)
      case 42: return seat && within(s[0]!, 0.33, 0.68) &&
        s.slice(1).every((x) => photos.length === 3 ? within(x, 0.4, 0.88) : within(x, 0.58, 1.3))
      default: return false
    }
  })
}

/** The layout of `gid` for `d`, its tiles in authored order; empty when the grammar does not apply. */
export function packPlans(gid: number, d: PlanInput, posterId: string | null): Plan[] {
  if (!packEligible(d, posterId).includes(gid)) return []
  const plan = packGeometry(gid, d.photos.length, hasText(d.note), (d.music ?? null) !== null, posterId !== null)
  if (plan === null) return []
  return [{ ...plan, tiles: plan.tiles.map((tile, index) => ({ ...tile, photoId: d.photos[index]!.id })) }]
}

/**
 * Android `FrozenResolve.validate`: every region on the canvas and none over
 * another by more than 0.8 px, readable tiles, marks that hold their line,
 * and the photos covering `minShare` of the canvas.
 */
export function validatePackPlan(plan: Plan, minShare = MIN_PHOTO_SHARE): boolean {
  const regions: PlanRect[] = plan.tiles.map((tile) => tile.rect)
  if (plan.note) regions.push(plan.note.rect)
  if (plan.music) regions.push(plan.music.rect)
  for (const mark of plan.provenance) regions.push(mark.rect)
  for (const r of regions) {
    if (r.x < -0.01 || r.y < -0.01 || r.x + r.width > CANVAS_WIDTH + 0.01 || r.y + r.height > CANVAS_HEIGHT + 0.01 || r.width <= 0 || r.height <= 0) return false
  }
  if (anyCollision(plan)) return false
  if (plan.music && plan.music.mode.startsWith('tile') && plan.music.rect.height < 142) return false
  for (const tile of plan.tiles) {
    if (Math.min(tile.rect.width, tile.rect.height) < 84 || tile.rect.width * tile.rect.height * (tile.clip ? polygonArea(tile.clip) : 1) < 9500) return false
  }
  for (const mark of plan.provenance) {
    const horizontal = mark.orientation === 'horizontal'
    if ((horizontal ? mark.rect.width : mark.rect.height) <= 0) return false
    if (Math.ceil(Math.ceil(mark.size * 1.02)) > (horizontal ? mark.rect.height : mark.rect.width) + 1) return false
  }
  const area = plan.tiles.reduce((sum, tile) => sum + tileArea(tile), 0) / (CANVAS_WIDTH * CANVAS_HEIGHT)
  return area >= minShare
}

/** What a tile shows of its photo, in square units. */
function tileArea(tile: PlanTile): number {
  return tile.rect.width * tile.rect.height * (tile.clip ? polygonArea(tile.clip) : tile.shape === 'ellipse' ? Math.PI / 4 : 1)
}

let layouts: Map<string, Plan> | null = null

/**
 * The drawn layout behind a sealed card of packs 5 to 7, by its grammar and branch
 * names; null for a branch this build does not know. The art of a card is
 * never on the wire, so this is where a recipient finds it.
 */
export function cardLayout(grammarId: string, branch: string): Plan | null {
  if (layouts === null) {
    layouts = new Map()
    for (const gid of ART_GRAMMAR_IDS) for (const count of [3, 4]) {
      for (const note of [true, false]) for (const sound of [true, false]) for (const video of [true, false]) {
        const plan = packGeometry(gid, count, note, sound, video)
        if (plan !== null) layouts.set(`g${gid}/${plan.branch}`, plan)
      }
    }
  }
  return layouts.get(`${grammarId}/${branch}`) ?? null
}

/** Whether a grammar draws beyond its sealed rectangles, so its cards need {@link cardLayout}. */
export function hasCardArt(grammarId: string): boolean {
  return ART_GRAMMAR_IDS.includes(Number(grammarId.slice(1)))
}

/**
 * The verified layout of `gid` for one content shape, tiles named by their
 * index; null where the grammar has no readable layout for it.
 */
export function packGeometry(gid: number, count: number, hasNote: boolean, hasSound: boolean, video: boolean): Plan | null {
  const def = packDef(gid)
  if (def === null || !def.counts.includes(count)) return null
  if ((def.music === 'required' && !hasSound) || (def.music === 'unsupported' && hasSound)) return null
  if (def.note === 'required' && !hasNote) return null
  let plan: Plan | null
  if (gid <= 32) {
    plan = pack1(gid, count, hasNote, hasSound)
  } else if (gid >= 46) {
    plan = (gid >= 53 ? pack7 : gid >= 51 ? pack6 : pack5)(gid, count, hasNote, hasSound, video)
    // A video layout holds exactly one video-square tile.
    if (plan !== null && video && plan.tiles.filter((tile) => videoTile(tile.rect.width, tile.rect.height)).length !== 1) return null
  } else if (gid >= 43) {
    plan = pack4(gid, count, hasNote, hasSound, video)
  } else if (gid >= 38) {
    plan = pack3(gid, count, hasNote, hasSound, video)
  } else {
    if ((gid === 34 && !video) || (gid !== 34 && gid !== 36 && video)) return null
    plan = pack2(gid, count, hasNote, hasSound, video)
  }
  return plan !== null && validatePackPlan(plan, minPhotoShare(gid)) ? plan : null
}

// ------------------------------------------------------------------ pack 1

const ACID = 'acid-ribbon' as const
const CARRIER = 'carrier' as const
const PRINT = 'print-plane' as const

function r(x: number, y: number, width: number, height: number): PlanRect {
  return { x, y, width, height }
}

function brandMark(rect: PlanRect, size: number, orientation: string, align: string): PlanMark {
  return { role: 'Remanence', rect, size, orientation, align, italic: false, weight: 700, font: 'StudySans' }
}

function senderMark(rect: PlanRect, size: number, align: string): PlanMark {
  return { role: 'sender', rect, size, orientation: 'horizontal', align, italic: false, weight: 400, font: 'StudySans' }
}

function pack1(gid: number, n: number, hasNote: boolean, hasSound: boolean): Plan | null {
  const tiles: Array<{ rect: PlanRect; shape: string }> = []
  const tile = (x: number, y: number, w: number, h = w, shape = 'rect') => { tiles.push({ rect: r(x, y, w, h), shape }) }
  const strip = (x: number, y: number, width: number, height: number, count: number, gap: number) => {
    const w = (width - gap * (count - 1)) / count
    for (let i = 0; i < count; i++) tile(x + i * (w + gap), y, w, height)
  }
  const decor: PlanDecor[] = []
  const plane = (kind: PlanDecor['kind'], x: number, y: number, w: number, h: number) => { decor.push({ kind, rect: r(x, y, w, h) }) }
  const spare = (hasNote ? 0 : 64) + (hasSound ? 0 : 74)
  let brand: PlanRect
  let sender: PlanRect
  let note: PlanRect
  let music: PlanRect
  let mode = 'plate'
  let branch: string
  switch (gid) {
    case 28: {
      branch = 'contact-sheet'
      brand = r(18, 9, 174, 36)
      sender = r(198, 11, 144, 31)
      const y = 52 + Math.round(spare * 0.18)
      const h = (n === 3 ? 96 : n === 4 ? 92 : 88) + Math.round(spare * 0.38)
      tile(18, y, 324)
      strip(18, y + 330, 324, h, n - 1, 6)
      plane(ACID, 5, y + 46, 3, 18)
      note = r(18, 493 + (hasSound ? 0 : 49), 324, 55)
      music = r(18, 558, 324, 64)
      break
    }
    case 29: {
      branch = 'passe-partout'
      plane(CARRIER, 12, 12, 336, 616)
      brand = r(34, 27, 166, 35)
      sender = r(208, 29, 118, 31)
      const y = 86 + Math.floor(spare * 0.22)
      const dy = Math.floor(spare * 0.22)
      tile(34, y, 190)
      tile(236, y + 57, 90, 133)
      const b = y + 202
      if (n === 3) tile(122, b, 204, 141 + dy)
      else if (n === 4) {
        tile(57, b + 24, 111, 117 + dy)
        tile(180, b, 146, 141 + dy)
      } else {
        tile(34, b + 31, 84, 108 + dy)
        tile(130, b, 94, 124 + dy)
        tile(236, b + 13, 90, 126 + dy)
      }
      plane(PRINT, 27, y - 7, 204, 204)
      note = r(34, 451 + (hasSound ? 0 : 46), 292, 76)
      music = r(34, 545, 292, 60)
      mode = 'caption'
      break
    }
    case 30: {
      branch = 'diptych-spine'
      const w = hasSound ? 254 : 328
      const s = hasSound ? 214 : 268
      const extra = hasSound && !hasNote && n < 5 ? 22 : 0
      const b = 26 + s + extra * 2
      brand = r(16, 18 + extra, 36, s)
      sender = r(16, 590, w, 32)
      tile(16 + w - s, 18 + extra, s)
      const bh = Math.min((hasNote ? 466 : 574) - b, extra !== 0 ? 254 : 340)
      const lw = Math.floor((w - 8) * 0.53)
      const rw = w - lw - 8
      if (n === 3) {
        tile(16, b, lw, bh)
        tile(24 + lw, b + 34, rw, bh - 34)
      } else if (n === 4) {
        tile(16, b, lw, bh)
        for (let i = 0; i < 2; i++) tile(24 + lw, b + (i * (bh + 8)) / 2, rw, (bh - 8) / 2)
      } else {
        for (let j = 0; j < 2; j++) strip(16, b + (j * (bh + 8)) / 2, w, (bh - 8) / 2, 2, 8)
      }
      note = r(16, 480, w, 97)
      music = r(282, 16, 62, 608)
      mode = 'card'
      plane(ACID, 16, 584, w, 2)
      break
    }
    case 31: {
      branch = 'affiche'
      brand = r(18, 18, 201, 45)
      sender = r(225, 26, 117, 30)
      const y = 78 + Math.round(spare * (n === 5 ? 0.38 : 0.15))
      const b = y + 186
      const h = 184 + Math.round(spare * (n === 5 ? 0.1 : 0.49))
      tile(18, y, 178)
      tile(204, y, 138, 178, 'ellipse')
      if (n === 3) tile(18, b, 324, h, 'round')
      else if (n === 4) {
        tile(18, b, 138, h, 'ellipse')
        tile(164, b, 178, h, 'round')
      } else {
        tile(18, b, 104, h, 'round')
        tile(130, b, 100, h)
        tile(238, b, 104, h, 'round')
      }
      plane(ACID, 18, 65, 324, 2)
      note = r(18, 466 + (hasSound ? 0 : 56), 324, 70)
      music = r(18, 557, 324, 60)
      mode = 'caption'
      break
    }
    case 32: {
      branch = 'diary'
      plane(CARRIER, 9, 9, 342, 622)
      brand = r(22, 16, 170, 34)
      sender = r(201, 16, 137, 34)
      const y = 72 + (hasSound ? 0 : 16)
      const b = y + (hasNote ? 308 : 240)
      const h = Math.min(144 + (hasNote ? 0 : 32) + (hasSound ? 0 : 33), n === 5 ? 198 : 220)
      plane(PRINT, 104, y - 10, 230, hasNote ? 287 : 224)
      plane(PRINT, 15, y + 35, 96, 153)
      plane(ACID, 148, y - 15, 71, 10)
      tile(115, y, 208)
      tile(20, y + 42, 84, 127)
      const bx = n === 3 ? 55 : 22
      const bw = n === 3 ? 250 : 316
      plane(PRINT, bx - 6, b - 7, bw + 12, h + 15)
      if (n === 3) tile(bx, b, bw, h)
      else if (n === 4) {
        tile(22, b, 178, h)
        tile(207, b, 131, h)
      } else strip(22, b, bw, h, 3, 8)
      note = r(115, y + 214, 208, 59)
      music = r(19, 556, 322, 64)
      break
    }
    default:
      return null
  }
  branch += `-${n}${hasNote ? '-note' : ''}${hasSound ? '-sound' : ''}`
  return {
    grammarId: gid,
    branch,
    tiles: tiles.map((entry, index) => ({ photoId: String(index), rect: entry.rect, shape: entry.shape, zooms: [1] })),
    note: hasNote ? { rect: note, state: 'short', size: 0, line: 0 } : null,
    music: hasSound ? { rect: music, mode } : null,
    provenance: [brandMark(brand, 24, gid === 30 ? 'vertical-up' : 'horizontal', 'left'), senderMark(sender, 14, 'right')],
    decor,
  }
}

// ------------------------------------------------------------------ pack 2

type Cell = [number, number, number, number]

function rr([x, y, w, h]: Cell): PlanRect {
  return r(x, y, w, h)
}

function pack2(gid: number, n: number, hasNote: boolean, hasSound: boolean, video: boolean): Plan | null {
  const layout = (
    branch: string, cells: Cell[], brand: Cell, sender: Cell, note: Cell, band: Cell | null,
    align: string, signature: string, planes: Array<[PlanDecor['kind'], ...Cell]>,
  ): Plan => ({
    grammarId: gid,
    branch,
    tiles: cells.map((cell, index) => ({ photoId: String(index), rect: rr(cell), shape: 'rect', zooms: [1] })),
    note: hasNote ? { rect: rr(note), state: 'short', size: 0, line: 0 } : null,
    music: band === null ? null : { rect: rr(band), mode: 'plate' },
    provenance: [brandMark(rr(brand), 26, 'horizontal', align), senderMark(rr(sender), 14, signature)],
    decor: planes.map(([kind, x, y, w, h]) => ({ kind, rect: r(x, y, w, h) })),
  })
  const coast = (y: number): Array<[PlanDecor['kind'], ...Cell]> => [[ACID, 8, y, 5, 12], [ACID, 347, y, 5, 12]]
  const stage: Array<[PlanDecor['kind'], ...Cell]> = [[CARRIER, 30, 168, 300, 300], [ACID, 12, 292, 4, 52], [ACID, 344, 292, 4, 52]]
  const salon: Array<[PlanDecor['kind'], ...Cell]> = [[ACID, 199, 114, 48, 3], [ACID, 31, 601, 52, 2]]
  const rain: Array<[PlanDecor['kind'], ...Cell]> = [
    [CARRIER, 10, 15, 340, 226], [CARRIER, 10, 313, 340, 232],
    [ACID, 18, 601, 24, 7], [ACID, 47, 601, 8, 7], [ACID, 60, 601, 3, 7],
  ]
  if (gid === 33 && hasSound) {
    return layout('coast-sound', [[22, 65, 316, 138], [22, 214, 316, 138], [22, 363, 316, 138]],
      [21, 14, 205, 41], [228, 25, 110, 24], [22, 516, 316, 34], [22, 556, 316, 64], 'left', 'right',
      [...coast(128), ...coast(277), ...coast(426)])
  }
  if (gid === 33) {
    return layout('coast-silent', [[22, 65, 316, 158], [22, 234, 316, 158], [22, 403, 316, 158]],
      [21, 14, 205, 41], [228, 25, 110, 24], [22, 581, 316, 34], null, 'left', 'right',
      [...coast(138), ...coast(307), ...coast(476)])
  }
  if (gid === 34 && n === 3) {
    return layout('stage-duo', [[38, 176, 284, 284], [0, 0, 360, 114], [0, 518, 360, 122]],
      [30, 128, 195, 39], [228, 137, 102, 24], [30, 480, 306, 30], null, 'left', 'right', stage)
  }
  if (gid === 34 && n === 4) {
    return layout('stage-trio', [[38, 176, 284, 284], [0, 0, 360, 114], [0, 518, 176, 122], [184, 518, 176, 122]],
      [30, 128, 195, 39], [228, 137, 102, 24], [30, 480, 306, 30], null, 'left', 'right', stage)
  }
  if (gid === 35) {
    return layout('cover-duet', [[0, 99, 176, 276], [184, 99, 176, 276], [216, 398, 126, 126]],
      [6, 16, 348, 78], [19, 523, 190, 33], [18, 400, 187, 120], [0, 576, 360, 64], 'center', 'left',
      [[ACID, 18, 385, 40, 4], [ACID, 216, 537, 126, 2]])
  }
  if (gid === 36 && n === 3) {
    // The video square takes the top right of three: the right column widens to 140 and moves 6 px in.
    return video
      ? layout('salon-three-video', [[31, 94, 150, 336], [189, 130, 140, 140], [189, 284, 140, 251]],
        [30, 33, 288, 48], [171, 588, 158, 26], [31, 462, 150, 90], null, 'left', 'right', salon)
      : layout('salon-three', [[31, 94, 150, 336], [195, 130, 134, 116], [195, 260, 134, 275]],
        [30, 33, 288, 48], [171, 588, 158, 26], [31, 462, 150, 90], null, 'left', 'right', salon)
  }
  if (gid === 36 && n === 4) {
    // The video square takes the bottom left of four, 7 px taller; nothing else moves.
    return layout(video ? 'salon-four-video' : 'salon-four',
      [[31, 94, 152, 214], [31, 322, 152, video ? 150 : 143], [197, 138, 130, 156], [197, 308, 130, 220]],
      [30, 33, 288, 48], [171, 588, 158, 26], [31, 549, 298, 34], null, 'left', 'right', salon)
  }
  if (gid === 37 && n === 4) {
    return layout('after-rain-four', [[17, 22, 159, 212], [184, 22, 159, 212], [17, 320, 159, 218], [184, 320, 159, 218]],
      [12, 246, 336, 69], [166, 593, 177, 28], [18, 557, 324, 30], null, 'center', 'right', rain)
  }
  if (gid === 37 && n === 3) {
    return layout('after-rain-three', [[17, 22, 326, 212], [17, 320, 159, 218], [184, 320, 159, 218]],
      [12, 246, 336, 69], [166, 593, 177, 28], [18, 557, 324, 30], null, 'center', 'right', rain)
  }
  return null
}

// ------------------------------------------------------------------ pack 3

/** Android `videoTile`: square within 5% and at least 140 units on its short side. */
function videoTile(width: number, height: number): boolean {
  return Math.min(width, height) >= 140 && Math.abs(width - height) <= 0.05 * Math.max(width, height)
}

/** The spec's production layouts, branch names unsuffixed; a video layout holds exactly one video-square tile. */
function pack3(gid: number, n: number, hasNote: boolean, hasSound: boolean, video: boolean): Plan | null {
  const layout = (
    branch: string, cells: Cell[], brand: Cell, sender: Cell, note: Cell, band: Cell | null,
    signature: string, brandAxis: string, senderAxis: string, planes: Array<[PlanDecor['kind'], ...Cell]>, ellipse = -1,
  ): Plan => ({
    grammarId: gid,
    branch,
    tiles: cells.map((cell, index) => ({ photoId: String(index), rect: rr(cell), shape: index === ellipse ? 'ellipse' : 'rect', zooms: [1] })),
    note: hasNote ? { rect: rr(note), state: 'short', size: 0, line: 0 } : null,
    music: band === null ? null : { rect: rr(band), mode: 'plate' },
    provenance: [
      { role: 'Remanence', rect: rr(brand), size: 26, orientation: brandAxis, align: 'left', italic: false, weight: 700, font: 'StudySans' },
      { role: 'sender', rect: rr(sender), size: 14, orientation: senderAxis, align: signature, italic: false, weight: 400, font: 'StudySans' },
    ],
    decor: planes.map(([kind, x, y, w, h]) => ({ kind, rect: r(x, y, w, h) })),
  })
  const pillars = (y: number): Array<[PlanDecor['kind'], ...Cell]> => [[ACID, 306, y, 39, 7], [ACID, 297, y, 4, 7]]
  const steps: Array<[PlanDecor['kind'], ...Cell]> = [[ACID, 232, 0, 54, 10], [ACID, 318, 193, 42, 188], [ACID, 0, 371, 37, 10]]
  const proof: Array<[PlanDecor['kind'], ...Cell]> = [
    [CARRIER, 8, 8, 344, 456], [CARRIER, 14, 15, 332, 438],
    [ACID, 23, 472, 48, 5], [ACID, 76, 472, 12, 5], [ACID, 93, 472, 7, 5], [ACID, 328, 470, 9, 9],
  ]
  let plan: Plan | null = null
  if (gid === 38 && n === 3 && video) {
    plan = layout('monolith-cut', [[0, 0, 278, 388], [0, 400, 112, 100], [124, 400, 156, 156]],
      [282, 9, 77, 432], [314, 452, 25, 109], [12, 512, 108, 58], [0, 576, 360, 64],
      'left', 'vertical-down', 'vertical-down', [])
  } else if (gid === 39 && n === 3 && !video && hasSound) {
    plan = layout('pillars-score', [[0, 0, 112, 389], [119, 0, 122, 389], [248, 0, 112, 389]],
      [11, 406, 338, 69], [205, 490, 141, 31], [15, 488, 186, 68], [15, 559, 330, 64],
      'right', 'horizontal', 'horizontal', pillars(532))
  } else if (gid === 39 && n === 3 && !video) {
    plan = layout('pillars-silent', [[0, 0, 112, 451], [119, 0, 122, 451], [248, 0, 112, 451]],
      [11, 468, 338, 69], [205, 552, 141, 31], [15, 550, 186, 68], null,
      'right', 'horizontal', 'horizontal', pillars(594))
  } else if (gid === 40 && n === 3) {
    plan = layout(video ? 'steps-motion' : 'steps-still',
      [[0, 0, 222, 180], video ? [86, 193, 188, 188] : [62, 193, 236, 188], [138, 394, 222, 177]],
      [13, 581, 334, 55], [232, 27, 118, 27], [15, 426, 112, 105], null,
      'left', 'horizontal', 'horizontal', steps)
  } else if (gid === 41 && n === 3 && video) {
    plan = layout('disc-live', [[48, 10, 264, 244], [0, 409, 186, 231], [200, 409, 160, 160]],
      [10, 262, 340, 66], [13, 19, 23, 222], [201, 581, 153, 57], [0, 333, 360, 64],
      'left', 'horizontal', 'vertical-up',
      [[ACID, 329, 18, 14, 147], [ACID, 329, 169, 14, 13], [ACID, 329, 186, 14, 6]], 0)
  } else if (gid === 42 && n === 3 && !video) {
    plan = layout('proof-pair', [[22, 24, 202, 419], [234, 24, 104, 205], [234, 238, 104, 205]],
      [23, 490, 314, 65], [195, 588, 139, 25], [26, 563, 163, 60], null,
      'right', 'horizontal', 'horizontal', proof)
  } else if (gid === 42 && n === 4) {
    plan = video
      ? layout('proof-motion', [[22, 24, 174, 419], [204, 24, 140, 140], [204, 173, 140, 132], [204, 314, 140, 129]],
        [23, 490, 314, 65], [195, 588, 139, 25], [26, 563, 163, 60], null,
        'right', 'horizontal', 'horizontal', proof)
      : layout('proof-trio', [[22, 24, 202, 419], [234, 24, 104, 133], [234, 167, 104, 133], [234, 310, 104, 133]],
        [23, 490, 314, 65], [195, 588, 139, 25], [26, 563, 163, 60], null,
        'right', 'horizontal', 'horizontal', proof)
  }
  if (plan === null) return null
  return !video || plan.tiles.filter((tile) => videoTile(tile.rect.width, tile.rect.height)).length === 1 ? plan : null
}

// ------------------------------------------------------------------ pack 4

/**
 * The spec's twelve layouts (`Pack4Plans.geometry`): three grammars, three or
 * four media, with a band or quiet. Quiet layouts give the band's 64 px to the
 * photos. The video square is tile 0 of g44.
 */
function pack4(gid: number, n: number, hasNote: boolean, hasSound: boolean, video: boolean): Plan | null {
  if ((n !== 3 && n !== 4) || video !== (gid === 44)) return null
  const four = n === 4
  const extra = hasSound ? 0 : 64
  const layout = (
    slug: string, cells: Cell[], brand: Cell, sender: Cell, note: Cell, band: Cell,
    axis: string, signature: string, planes: Cell[],
  ): Plan => ({
    grammarId: gid,
    branch: `${slug}-${n}-${hasSound ? 'band' : 'quiet'}`,
    tiles: cells.map((cell, index) => ({ photoId: String(index), rect: rr(cell), shape: gid === 45 && index < 2 ? 'ellipse' : 'rect', zooms: [1] })),
    note: hasNote ? { rect: rr(note), state: 'short', size: 0, line: 0 } : null,
    music: hasSound ? { rect: rr(band), mode: 'plate' } : null,
    provenance: [
      { role: 'Remanence', rect: rr(brand), size: 26, orientation: axis, align: 'center', italic: false, weight: 700, font: 'StudySans' },
      { role: 'sender', rect: rr(sender), size: 14, orientation: 'horizontal', align: signature, italic: false, weight: 400, font: 'StudySans' },
    ],
    decor: planes.map((cell) => ({ kind: ACID, rect: rr(cell) })),
  })
  let plan: Plan | null = null
  if (gid === 43) {
    const y = 338 + extra
    plan = layout('headland',
      [[88, 0, 272, 332 + extra], ...(four ? [[0, y, 139, 142], [145, y, 105, 142], [256, y, 104, 142]] as Cell[] : [[0, y, 204, 142], [210, y, 150, 142]] as Cell[])],
      [6, 10, 74, 312 + extra], [20, 532 + extra, 318, 24], [19, 490 + extra, 324, 38], [0, 576, 360, 64],
      'vertical-up', 'left', [[303, 543 + extra, 36, 3]])
  } else if (gid === 44) {
    const h = 144 + extra
    plan = layout('corner-light',
      [[102, 0, 258, 258], [0, 104, 96, 226], ...(four ? [[0, 336, 202, h], [208, 336, 152, h]] as Cell[] : [[0, 336, 360, h]] as Cell[])],
      [10, 482 + extra, 340, 78], [116, 301, 228, 22], [115, 267, 238, 32], [16, 562, 328, 64],
      'horizontal', 'left', Array.from({ length: 6 }, (_, i): Cell => [20 + i * 11, 21 + 4 * i, 6, 56 - 4 * i]))
  } else if (gid === 45) {
    plan = layout('twin-lens',
      [[12, 88, 164, 230], [184, 88, 164, 230], ...(four ? [[12, 406 - extra, 206, 156 + extra], [226, 406 - extra, 122, 156 + extra]] as Cell[] : [[12, 406 - extra, 336, 156 + extra]] as Cell[])],
      [12, 4, 336, 76], [12, 604, 336, 24], [12, 569, 336, 34], [0, 330, 360, 64],
      'horizontal', 'center', hasSound ? [] : [[12, 329, 336, 2]])
  }
  if (plan === null) return null
  // Slot 0 is the video square; the quiet four's 202 × 208 lower tile also qualifies, and `seatPoster` takes the largest.
  return !video || videoTile(plan.tiles[0]!.rect.width, plan.tiles[0]!.rect.height) ? plan : null
}
