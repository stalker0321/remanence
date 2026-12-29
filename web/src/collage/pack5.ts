import { NO_TURNS, turnPoint, type ArtInk, type ArtShape, type ArtSyllable, type CardArt } from './cardArt'
import type { Plan, PlanMark, PlanRect, PlanTile } from './planGrammars'

/**
 * Postcard pack 5 (22 December 2026), Android `Pack5.kt` line for line: five
 * grammars drawn by hand on the 360 × 640 canvas for three or four media,
 * note and sound optional.
 *
 * g46 leporello: a folded paper strip whose faces are the photos.
 * g47 slant: every cut, the word, the note and the band lie at 14°.
 * g48 syllables: Re-ma-nen-ce set in the photo rows; the video sits beside "nen".
 * g49 slides: mounted slides on a light table; the video is the 6 × 6 hero.
 * g50 pinwheel: four blades around a square; the video is the axis.
 *
 * g46 and g47 have no square, so they never seat video. A branch name fixes
 * its geometry for good: recipients look the drawing up by that name.
 */

type Box = [number, number, number, number]

/** One hand-drawn layout before the content decides which of its regions it keeps; packs 6 and 7 draw on it too. */
export interface Sheet {
  slug: string
  tiles: Array<Omit<PlanTile, 'photoId' | 'zooms'>>
  brand: PlanRect
  sender: PlanRect
  note: PlanRect
  band: PlanRect
  brandAxis?: string
  brandAlign?: string
  senderAlign: string
  senderAxis?: string
  art: Partial<CardArt>
}

export function r(x: number, y: number, width: number, height: number): PlanRect {
  return { x, y, width, height }
}

export function box(x: number, y: number, width: number, height: number): Sheet['tiles'][number] {
  return { rect: r(x, y, width, height), shape: 'rect' }
}

/** A photo cut to a polygon: its whole-unit bounding box and the outline inside it. */
function cutTile(points: number[]): Sheet['tiles'][number] {
  const xs = points.filter((_, i) => i % 2 === 0)
  const ys = points.filter((_, i) => i % 2 === 1)
  const x = Math.floor(Math.min(...xs))
  const y = Math.floor(Math.min(...ys))
  const width = Math.ceil(Math.max(...xs)) - x
  const height = Math.ceil(Math.max(...ys)) - y
  return { rect: r(x, y, width, height), shape: 'rect', clip: points.map((v, i) => (i % 2 === 0 ? (v - x) / width : (v - y) / height)) }
}

const polygon = (points: number[], fill: ArtInk, alpha = 1): ArtShape => ({ kind: 'polygon', points, fill, alpha })
export const plane = (x: number, y: number, w: number, h: number, fill: ArtInk, alpha = 1): ArtShape => polygon([x, y, x + w, y, x + w, y + h, x, y + h], fill, alpha)

export function pack5(gid: number, n: number, hasNote: boolean, hasSound: boolean, video: boolean): Plan | null {
  if ((n !== 3 && n !== 4) || (video && gid < 48)) return null
  const four = n === 4
  const sheet = gid === 46 ? leporello(four, hasNote, hasSound)
    : gid === 47 ? slant(four, hasNote, hasSound)
    : gid === 48 ? syllables(four, hasNote, hasSound, video)
    : gid === 49 ? slides(four, hasNote, hasSound)
    : gid === 50 ? pinwheel(four, hasNote, hasSound)
    : null
  return sheet === null ? null : sheetPlan(gid, sheet, n, hasNote, hasSound, video)
}

/** The plan of a sheet; its branch names the content shape, and with it the drawing. */
export function sheetPlan(gid: number, sheet: Sheet, n: number, hasNote: boolean, hasSound: boolean, video: boolean): Plan {
  const mark = (role: string, rect: PlanRect, size: number, orientation: string, align: string, weight: number): PlanMark =>
    ({ role, rect, size, orientation, align, italic: false, weight, font: 'StudySans' })
  return {
    grammarId: gid,
    branch: `${sheet.slug}-${n}${hasNote ? '-note' : ''}${hasSound ? '-band' : ''}${video ? '-video' : ''}`,
    tiles: sheet.tiles.map((tile, index) => ({ photoId: String(index), zooms: [1], ...tile })),
    note: hasNote ? { rect: sheet.note, state: 'short', size: 0, line: 0 } : null,
    music: hasSound ? { rect: sheet.band, mode: 'plate' } : null,
    provenance: [
      mark('Remanence', sheet.brand, 26, sheet.brandAxis ?? 'horizontal', sheet.brandAlign ?? 'center', 700),
      mark('sender', sheet.sender, 14, sheet.senderAxis ?? 'horizontal', sheet.senderAlign, 400),
    ],
    decor: [],
    art: {
      under: [], over: [], turns: NO_TURNS, noteAlign: 'left', noteStand: 'middle',
      brandInk: null, senderInk: null, noteGround: null, syllables: [], bandRadius: 0,
      ...sheet.art,
    },
  }
}

// ----------------------------------------------------------------- g46

const HEAD = 104

function leporello(four: boolean, hasNote: boolean, hasSound: boolean): Sheet {
  const end = (hasSound ? 576 : 640) - 14
  const tail = end - (hasNote ? 92 : 50)
  const run = tail - HEAD
  // Four photos share three faces: the middle one is split.
  const second = HEAD + Math.round(run * (four ? 0.35 : 0.38))
  const third = HEAD + Math.round(run * (four ? 0.68 : 0.66))
  const folds = [-30, HEAD, second, third, tail, end]
  /** Fold `i` as left x, left y, right x, right y: the strip leans one way, then the other. */
  const fold = (i: number): Box => i % 2 === 1 ? [8, folds[i]! + 10, 352, folds[i]! - 10] : [42, folds[i]! - 9, 322, folds[i]! + 9]
  const face = (i: number): number[] => {
    const a = fold(i)
    const b = fold(i + 1)
    return [a[0], a[1], a[2], a[3], b[2], b[3], b[0], b[1]]
  }
  /** The strip's outline, grown by `k` and moved: also its soft shadow, in steps. */
  const strip = (k: number, dx: number, dy: number): number[] => {
    const left: number[][] = []
    const right: number[][] = []
    for (let i = 0; i < 6; i++) {
      const [lx, ly, rx, ry] = fold(i)
      const low = i === 5 ? k : 0
      left.push([lx - k + dx, ly + dy + low])
      right.unshift([rx + k + dx, ry + dy + low])
    }
    return [...left, ...right].flat()
  }
  const under: ArtShape[] = [12, 9, 6, 3, 0].map((k) => polygon(strip(k, 7, 9), 'black', 0.08))
  under.push(polygon(strip(0, 0, 0), 'surface'))
  const middle = face(2)
  const tiles = [cutTile(face(1))]
  if (four) {
    const top = (middle[1]! + middle[3]!) / 2
    const bottom = (middle[5]! + middle[7]!) / 2
    tiles.push(
      cutTile([middle[0]!, middle[1]!, 177, top, 177, bottom, middle[6]!, middle[7]!]),
      cutTile([183, top, middle[2]!, middle[3]!, middle[4]!, middle[5]!, 183, bottom]),
    )
  } else tiles.push(cutTile(middle))
  tiles.push(cutTile(face(3)))
  const over: ArtShape[] = [1, 2, 3].map((i): ArtShape => ({ kind: 'fold', points: face(i), lit: i % 2 === 1 }))
  for (let i = 1; i < 5; i++) {
    const [lx, ly, rx, ry] = fold(i)
    over.push(polygon([lx, ly - 0.6, rx, ry - 0.6, rx, ry + 0.6, lx, ly + 0.6], i % 2 === 1 ? 'white' : 'black', i % 2 === 1 ? 0.55 : 0.4))
  }
  const mid = (tail + end) / 2
  return {
    slug: 'leporello',
    tiles,
    brand: r(34, 13, 292, 84),
    sender: r(60, hasNote ? mid + 15 : mid - 10, 240, 18),
    note: r(46, mid - 37, 268, 46),
    band: r(0, 576, 360, 64),
    senderAlign: 'center',
    art: { under, over, turns: { ...NO_TURNS, brand: -3.3 }, noteAlign: 'center', noteGround: 'surface' },
  }
}

// ----------------------------------------------------------------- g47

/** Every line of the sheet is y = c − x / 4. */
const SLOPE = 0.25
const SLANT = -14.036

/** The part of a convex polygon where a·x + b·y ≤ c. */
function cut(points: number[], a: number, b: number, c: number): number[] {
  const out: number[] = []
  for (let i = 0; i < points.length; i += 2) {
    const j = (i + 2) % points.length
    const x0 = points[i]!
    const y0 = points[i + 1]!
    const x1 = points[j]!
    const y1 = points[j + 1]!
    const d0 = a * x0 + b * y0 - c
    const d1 = a * x1 + b * y1 - c
    if (d0 <= 0) out.push(x0, y0)
    if ((d0 < 0 && d1 > 0) || (d0 > 0 && d1 < 0)) {
      const t = d0 / (d0 - d1)
      out.push(x0 + t * (x1 - x0), y0 + t * (y1 - y0))
    }
  }
  return out
}

/** Hundredths of a unit: finer than any screen shows, and the same number everywhere. */
function snap(points: number[]): number[] {
  return points.map((v) => Math.round(v * 100) / 100)
}

function slant(four: boolean, hasNote: boolean, hasSound: boolean): Sheet {
  const end = hasNote ? 632 : hasSound ? 642 : 662
  const low = hasSound ? end - 69 : end
  const c1 = Math.round((low - 100) * (four ? 0.6 : 0.565))
  const c2 = c1 + 100
  const zone = (from: number, to: number) => cut(cut([0, 0, 360, 0, 360, 640, 0, 640], -SLOPE, -1, -from), SLOPE, 1, to)
  /** Cuts a zone in two across the slant, 7 units apart, through (x0, y0). */
  const split = (points: number[], x0: number, y0: number) => {
    const at = x0 - SLOPE * y0
    return [cutTile(snap(cut(points, 1, -SLOPE, at - 3.5))), cutTile(snap(cut(points, -1, SLOPE, -(at + 3.5))))]
  }
  const top = zone(-200, c1 - 7)
  const under = [polygon(snap(zone(c1, c2)), 'surface')]
  if (hasSound) under.push(polygon(snap(zone(end - 62, end)), 'sound'))
  return {
    slug: 'slant',
    tiles: [...(four ? split(top, 212, 120) : [cutTile(snap(top))]), ...split(zone(c2 + 7, low), four ? 196 : 172, (c2 + low) / 2 - 45)],
    brand: r(16, c1 - 41, 328, 92),
    sender: hasNote ? r(193, 599, 150, 20) : r(213, 605, 130, 20),
    note: r(92, 584, 252, 22),
    band: r(0, end - 106, 360, 60),
    senderAlign: 'right',
    art: { under, turns: { brand: SLANT, sender: SLANT, note: SLANT, music: SLANT }, noteAlign: 'right' },
  }
}

// ----------------------------------------------------------------- g48

function syllables(four: boolean, hasNote: boolean, hasSound: boolean, video: boolean): Sheet {
  const height = hasSound ? 568 : 626
  /** The text column beside each photo: wide enough for the syllable in every style. */
  const columns = four ? [122, 146, 160, 128] : [228, 157, 128]
  const letters = four ? [0, 2, 4, 7, 9] : [0, 4, 7, 9]
  const free = height - 8 * (columns.length - 1)
  let rows: number[]
  if (four) {
    const lead = video ? 172 : hasNote ? 164 : Math.floor(free / 4)
    const rest = Math.floor((free - lead) / 3)
    rows = [rest, rest, free - 3 * rest, rest]
  } else {
    const lead = video ? 203 : Math.round(free * 0.34)
    const first = Math.round((free - lead) * (hasNote ? 0.54 : 0.47))
    rows = [first, lead, free - lead - first]
  }
  const tiles: Sheet['tiles'] = []
  const parts: ArtSyllable[] = []
  let note = r(0, 0, 1, 1)
  let sender = note
  let y = 0
  columns.forEach((column, i) => {
    const h = rows[i]!
    const left = i % 2 === 0
    const nen = i === columns.length - 2
    const width = video && nen ? h : 360 - column
    tiles.push(box(left ? 360 - width : 0, y, width, h))
    const x = left ? 14 : 360 - column + 12
    parts.push({ from: letters[i]!, to: letters[i + 1]!, rect: r(x, y + h - 74, column - 26, 74), align: left ? 'left' : 'right', accent: four || i === 0 ? i : i + 1 })
    if (i === (four ? 2 : 0)) {
      const pad = four ? 4 : 16
      note = r(x, y + pad, column - 26, h - 74 - pad - 6)
    }
    if (i === columns.length - 1) sender = r(x, y + 3, column - 26, 18)
    y += h + 8
  })
  return {
    slug: 'syllables',
    tiles,
    brand: { ...parts[0]!.rect },
    sender,
    note,
    band: r(0, 576, 360, 64),
    brandAlign: 'left',
    senderAlign: four ? 'right' : 'left',
    art: { noteStand: 'top', syllables: parts },
  }
}

// ----------------------------------------------------------------- g49

function slides(four: boolean, hasNote: boolean, hasSound: boolean): Sheet {
  const floor = (hasSound ? 562 : 628) - (hasNote ? 46 : 0)
  const under: ArtShape[] = [{ kind: 'glow', fill: 'accent0' }]
  const tiles: Sheet['tiles'] = []
  /**
   * One slide: the mount `[x, y, w, h]` turned about its middle, its window
   * `side` in from the edges with `label` under it. The window lands on whole
   * units and the rest of the slide follows it. Returns where a box of the
   * unturned slide ends up.
   */
  const mount = ([x, y, w, h]: Box, turn: number, side: number, label: number, spot: boolean, dash: boolean) => {
    const ww = w - 2 * side
    const wh = h - side - label
    const [cx, cy] = turnPoint(x + side + ww / 2, y + side + wh / 2, x + w / 2, y + h / 2, turn)
    const window = r(Math.round(cx - ww / 2), Math.round(cy - wh / 2), ww, wh)
    const dx = window.x - x - side
    const dy = window.y - y - side
    const pivot = [window.x + ww / 2, window.y + wh / 2]
    const slab = (bx: number, by: number, bw: number, bh: number, radius: number, fill: ArtInk, alpha = 1) => {
      under.push({ kind: 'slab', box: [bx + dx, by + dy, bw, bh], radius, turn, pivot, fill, alpha })
    }
    for (const k of [10, 7.5, 5, 2.5, 0]) slab(x + 3 - k, y + 6 - k, w + 2 * k, h + 2 * k, 9 + k, 'black', 0.1)
    slab(x, y, w, h, 9, 'edge')
    slab(x + 1.6, y + 1.6, w - 3.2, h - 3.2, 7.4, 'surface')
    slab(x + side - 0.7, y + side - 0.7, ww + 1.4, wh + 1.4, 6.7, 'black', 0.4)
    if (spot) slab(x + side + 0.6, y + h - label / 2 - 4.4, 8.8, 8.8, 4.4, 'accent2')
    if (dash) slab(x + w - side - 26, y + h - label / 2 - 0.7, 26, 1.4, 0, 'accent1', 0.55)
    tiles.push({ rect: window, shape: 'round', rotationDeg: turn })
    return (bx: number, by: number, bw: number, bh: number): PlanRect => {
      const [mx, my] = turnPoint(bx + dx + bw / 2, by + dy + bh / 2, pivot[0]!, pivot[1]!, turn)
      return r(Math.round(mx - bw / 2), Math.round(my - bh / 2), bw, bh)
    }
  }
  const shared = { slug: 'slides', tiles, note: r(19, floor + 5, 322, 40), band: r(12, 568, 336, 60), senderAlign: 'right' }
  if (!four) {
    const window = Math.floor(Math.min(286, Math.max(238, (floor - 16) * 0.6 - 56)))
    const w = window + 24
    const h = window + 56
    const x = Math.round((360 - w) / 2 + (320 - w) * 0.3)
    const place = mount([x, 16, w, h], -2.2, 12, 44, false, false)
    const y = h + 34
    const rest = floor - y - 6
    mount([16, y, 170, rest - 6], 2.6, 11, 20, true, true)
    mount([200, y + 8, 146, rest - 10], -2.4, 11, 20, true, true)
    return {
      ...shared,
      brand: place(x + 13, h - 26, window - 109, 40),
      sender: place(x + w - 113, h - 16, 100, 20),
      brandAlign: 'left',
      art: { under, turns: { ...NO_TURNS, brand: -2.2, sender: -2.2 }, noteAlign: 'center', brandInk: 'accent1', senderInk: 'accent1', bandRadius: 9 },
    }
  }
  // Four slides: the word leaves the mount and runs across the glass.
  const room = floor - (hasNote ? 4 : 8) - 46 - 18 - 14 - 234
  const rest = Math.min(232, room - 18)
  const gap = (room - rest) / 2
  const y1 = Math.round(14 + gap * 0.35)
  const y2 = Math.round(y1 + 234 + gap * 1.1)
  const place = mount([11, y1, 220, 234], -2, 12, 26, true, false)
  mount([243, y1 + 16, 106, 228], 2.4, 11, 20, true, true)
  mount([14, y2, 178, rest - 8], 2, 11, 20, true, true)
  mount([208, y2 + 12, 138, rest - 16], -2.6, 11, 20, true, true)
  return {
    ...shared,
    brand: r(17, floor - 69, 326, 74),
    sender: place(56, y1 + 211, 161, 20),
    art: { under, turns: { ...NO_TURNS, sender: -2 }, noteAlign: 'center', senderInk: 'accent1', bandRadius: 9 },
  }
}

// ----------------------------------------------------------------- g50

function pinwheel(four: boolean, hasNote: boolean, hasSound: boolean): Sheet {
  const foot = !four ? 0 : hasNote ? 76 : 36
  const under = (foot > 0 ? foot + 8 : 0) + (hasSound ? 72 : 0)
  const free = 640 - 174 - 16 - under
  const top = Math.round(free * (four ? 0.55 : 0.5))
  const axis = top + 8
  const low = axis + 182
  const drop = free - top
  // Without a note the colour blade stops beside the square and the last photo runs full width.
  const wide = !four && !hasNote
  const x = wide ? 0 : 112
  const tiles = [box(112, axis, 174, 174), box(0, 0, 286, top), box(x, low, 360 - x, drop)]
  if (four) tiles.push(box(0, axis, 104, 640 - axis))
  const footY = low + drop + 8
  return {
    slug: 'pinwheel',
    tiles,
    brand: r(294, 12, 66, axis + 150),
    sender: four ? r(126, hasNote ? footY + 51 : footY + 8, 220, 20) : wide ? r(12, axis + 146, 86, 20) : r(12, 610, 86, 20),
    note: four ? r(126, footY + 7, 220, 40) : r(12, axis + 14, 86, 640 - axis - 58),
    band: r(x, 576, 360 - x, 64),
    brandAxis: 'vertical-down',
    senderAlign: 'left',
    art: {
      under: [
        plane(294, 0, 66, axis + 174, 'edge'),
        four ? plane(112, footY, 248, foot, 'surface') : plane(0, axis, 104, wide ? 174 : 640 - axis, 'surface'),
      ],
      noteStand: 'top',
      noteGround: 'surface',
    },
  }
}
