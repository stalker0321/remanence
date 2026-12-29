import type { ArtInk, ArtShape } from './cardArt'
import { box, plane, r, sheetPlan, type Sheet } from './pack5'
import type { Plan } from './planGrammars'

/**
 * Postcard pack 7 (29 December 2026), Android `Pack7.kt` line for line: seven
 * grammars for three or four media, note and sound optional, the video square
 * always in tile 0 of a `-video` branch.
 *
 * g53 alfama: a belt of azulejo tiles under the main frame.
 * g54 gracht: canal houses side by side, each photo under its gable.
 * g55 vltava: an opera programme, the word on top and a fine check under it.
 * g56 koto: rice paper, the word top to bottom with one red dot after it.
 * g57 marmo: two arches and a thin line of marble lozenges.
 * g58 matinee: wide screens with the title between the scenes.
 * g59 pause: a quiet magazine page whose photos never touch the edge.
 *
 * The front never names a city or a date; those live on the back. `surface` is
 * the word's colour, `edge` the second colour, `accent0` the tile. Every frame
 * is in whole units, and a branch name fixes its geometry for good, as in pack 5.
 */
export function pack7(gid: number, n: number, hasNote: boolean, hasSound: boolean, video: boolean): Plan | null {
  if (n !== 3 && n !== 4) return null
  const shape: Shape = { four: n === 4, note: hasNote, video, end: hasSound ? 576 : 640, silent: !hasSound }
  const sheet = gid === 53 ? alfama(shape)
    : gid === 54 ? gracht(shape)
    : gid === 55 ? vltava(shape)
    : gid === 56 ? koto(shape)
    : gid === 57 ? marmo(shape)
    : gid === 58 ? matinee(shape)
    : gid === 59 ? pause(shape)
    : null
  return sheet === null ? null : sheetPlan(gid, sheet, n, hasNote, hasSound, video)
}

/** What the layout has to hold; `end` is where the photos' part of the card stops. */
interface Shape {
  four: boolean
  note: boolean
  video: boolean
  end: number
  silent: boolean
}

const BAND = r(0, 576, 360, 64)

const cents = (value: number): number => Math.round(value * 100) / 100
const polygon = (points: number[], fill: ArtInk, alpha = 1): ArtShape => ({ kind: 'polygon', points: points.map(cents), fill, alpha })
const disc = (x: number, y: number, radius: number, fill: ArtInk): ArtShape =>
  ({ kind: 'slab', box: [cents(x - radius), cents(y - radius), cents(2 * radius), cents(2 * radius)], radius: cents(radius), turn: 0, pivot: [0, 0], fill, alpha: 1 })

/** Three frames across the card with 4 units between them. */
const three = (y: number, h: number): Sheet['tiles'] => [box(0, y, 117, h), box(121, y, 118, h), box(243, y, 117, h)]

// ----------------------------------------------------------------- g53

const TILE = 24

/** Half a disc hanging from the belt's top edge (`side` 1) or standing on its bottom edge (-1). */
function halfDisc(x: number, y: number, radius: number, side: number, fill: ArtInk): ArtShape {
  const points: number[] = []
  for (let i = 0; i <= 8; i++) {
    const angle = (Math.PI * i) / 8
    points.push(x + radius * Math.cos(angle), y + side * radius * Math.sin(angle))
  }
  return polygon(points, fill)
}

/** One row of azulejo tiles: rosettes at the corners, four petals in the middle. */
function azulejo(y: number): ArtShape[] {
  const out: ArtShape[] = [plane(0, y, 360, TILE, 'accent0')]
  for (let i = 0; i <= 15; i++) for (const side of [1, -1]) {
    const edge = side === 1 ? y : y + TILE
    out.push(halfDisc(i * TILE, edge, 8.8, side, 'surface'), halfDisc(i * TILE, edge, 6.6, side, 'accent0'), halfDisc(i * TILE, edge, 3.4, side, 'edge'))
  }
  const petal = [[0, 0], [1.7, -2.7], [2.3, -5.4], [1.7, -8], [0, -10.5], [-1.7, -8], [-2.3, -5.4], [-1.7, -2.7]]
  for (let i = 0; i < 15; i++) {
    const cx = i * TILE + TILE / 2
    const cy = y + TILE / 2
    for (let turn = 0; turn < 4; turn++) {
      out.push(polygon(petal.flatMap(([px, py]) => {
        const [dx, dy] = turn === 0 ? [px!, py!] : turn === 1 ? [-py!, px!] : turn === 2 ? [-px!, -py!] : [py!, -px!]
        return [cx + dx, cy + dy]
      }), 'surface'))
    }
    out.push(disc(cx, cy, 1.8, 'accent0'))
  }
  return out
}

function alfama({ four, note, video, end, silent }: Shape): Sheet {
  const low = video ? (silent && !note ? 184 : 172) : silent ? 200 : 174
  const floor = end - (note ? 64 : 26)
  const y = floor - low
  const hero = y - 106
  const tiles = [box(0, 0, 360, hero)]
  if (video) {
    tiles.unshift(box(0, y, low, low))
    const x = low + 4
    const half = (low - 4) / 2
    if (four) tiles.push(box(x, y, 360 - x, half), box(x, y + half + 4, 360 - x, half))
    else tiles.push(box(x, y, 360 - x, low))
  } else if (four) tiles.push(...three(y, low))
  else tiles.push(box(0, y, 178, low), box(182, y, 178, low))
  return {
    slug: 'alfama',
    tiles,
    brand: r(11, hero + 24, 338, 81),
    sender: r(16, end - 20, 328, 14),
    note: r(16, floor + 3, 328, 41),
    band: BAND,
    senderAlign: 'left',
    art: { under: azulejo(hero) },
  }
}

// ----------------------------------------------------------------- g54

/** A photo under a gable: `pitch` units of slope, the ridge `flat` of the width to each side of the middle. */
function house(x: number, y: number, w: number, h: number, pitch: number, flat: number): Sheet['tiles'][number] {
  const eave = pitch / h
  return { rect: r(x, y, w, h), shape: 'rect', clip: [0, 1, 0, eave, 0.5 - flat, 0, 0.5 + flat, 0, 1, eave, 1, 1] }
}

function gracht({ four, note, video, end, silent }: Shape): Sheet {
  const quay = (silent ? 350 : 292) - (video && !note ? 40 : 0)
  const y = quay + 74
  const houses = four
    ? [house(14, 48, 106, quay - 48, 30, 0.16), house(126, 16, 108, quay - 16, 30, 0.06), house(240, 34, 106, quay - 34, 30, 0.2)]
    : [house(14, 46, 163, quay - 46, 40, 0.16), house(183, 16, 163, quay - 16, 40, 0.06)]
  const square = end - y
  const floor = end - (note ? 62 : 26)
  return {
    slug: 'gracht',
    tiles: video ? [box(0, y, square, square), ...houses] : [...houses, box(0, y, 360, floor - y)],
    brand: r(14, quay + 3, 332, 68),
    sender: video ? r(square + 14, end - 22, 332 - square, 14) : r(14, end - 20, 332, 14),
    note: video ? r(square + 14, y, 332 - square, square - 30) : r(14, floor + 2, 332, 40),
    band: BAND,
    senderAlign: 'left',
    art: { noteStand: video ? 'top' : 'middle' },
  }
}

// ----------------------------------------------------------------- g55

function vltava({ four, note, video, end, silent }: Shape): Sheet {
  const y = note ? 148 : 110
  const tall = (video ? 224 : silent ? 336 : 296) + (note ? 0 : 20)
  const wide = video ? tall : 218
  const x = wide + 4
  const half = (tall - 4) / 2
  const row = y + tall + 4
  const under: ArtShape[] = []
  for (let i = 0; i < 83; i++) under.push(plane(14 + i * 4, 78 + (i % 2) * 4, 4, 4, 'surface'))
  return {
    slug: 'vltava',
    tiles: [
      box(0, y, wide, tall),
      ...(four ? [box(x, y, 360 - x, half), box(x, y + half + 4, 360 - x, half)] : [box(x, y, 360 - x, tall)]),
      box(0, row, 360, end - row),
    ],
    brand: r(14, 0, 332, 75),
    sender: r(14, y - 18, 332, 14),
    note: r(14, 88, 332, 41),
    band: BAND,
    senderAlign: 'left',
    art: { under },
  }
}

// ----------------------------------------------------------------- g56

/** Advance of the whole word in `StudySerif` 400 with the styles' tracking, per unit of size. */
const KOTO_ADVANCE = 4.73
const KOTO_SIZE = 64

function koto({ four, note, video, end, silent }: Shape): Sheet {
  const hero = (video ? (silent ? 342 : 298) : silent ? 372 : 330) + (note ? 0 : 44)
  const y = hero + 4
  const low = video ? 188 : silent ? 160 : 150
  const tiles = [box(0, 0, 276, hero)]
  if (video) {
    tiles.unshift(box(172, y, 188, 188))
    if (four) tiles.push(box(0, y, 168, 92), box(0, y + 96, 168, 92))
    else tiles.push(box(0, y, 168, 188))
  } else if (four) tiles.push(...three(y, low))
  else tiles.push(box(0, y, 150, low), box(154, y, 206, low))
  const foot = y + low
  const reach = hero - 46
  const size = Math.min(KOTO_SIZE, Math.floor(reach / KOTO_ADVANCE))
  return {
    slug: 'koto',
    tiles,
    brand: r(286, 16, 66, reach),
    sender: r(20, note ? foot + 58 : foot + 14, 320, 14),
    note: r(20, foot + 12, 320, 42),
    band: BAND,
    brandAxis: 'vertical-down',
    brandAlign: 'left',
    senderAlign: 'left',
    art: { under: [disc(304, 16 + Math.round(size * KOTO_ADVANCE) + 13, 5, 'edge'), ...(silent ? [] : [plane(20, end - 1, 320, 1, 'ink')])] },
  }
}

// ----------------------------------------------------------------- g57

/** The half circle over an arch as unit steps, left springing to right. */
const ARCH_STEPS = 16

/** A photo under a round arch. */
function arch(x: number, y: number, w: number, h: number): Sheet['tiles'][number] {
  const clip = [0, 1]
  for (let i = 0; i <= ARCH_STEPS; i++) {
    const angle = (Math.PI * i) / ARCH_STEPS
    clip.push(0.5 - 0.5 * Math.cos(angle), ((w / 2) * (1 - Math.sin(angle))) / h)
  }
  clip.push(1, 1)
  return { rect: r(x, y, w, h), shape: 'rect', clip }
}

/** A thread of stone one unit wide, 4 units outside the arch. */
function thread(x: number, y: number, w: number, h: number): ArtShape[] {
  const inner = 3.6
  const outer = 4.4
  const springing = y + w / 2
  const base = y + h
  const out = [
    plane(x - outer, springing, outer - inner, base + outer - springing, 'surface', 0.7),
    plane(x + w + inner, springing, outer - inner, base + outer - springing, 'surface', 0.7),
    plane(x - inner, base + inner, w + 2 * inner, outer - inner, 'surface', 0.7),
  ]
  const at = (i: number, grow: number): [number, number] => {
    const angle = (Math.PI * i) / ARCH_STEPS
    return [x + w / 2 - (w / 2 + grow) * Math.cos(angle), springing - (w / 2 + grow) * Math.sin(angle)]
  }
  for (let i = 0; i < ARCH_STEPS; i++) out.push(polygon([...at(i, outer), ...at(i + 1, outer), ...at(i + 1, inner), ...at(i, inner)], 'surface', 0.7))
  return out
}

function marmo({ four, note, video, end, silent }: Shape): Sheet {
  const y = 104
  const floor = end - (note ? 62 : 28)
  const under: ArtShape[] = []
  // Lozenges of two marbles in one fine line.
  for (let i = 0; i < 18; i++) {
    const x = 18 + i * 18
    under.push(polygon([x, 86.5, x + 9, 83, x + 18, 86.5, x + 9, 90], i % 2 === 0 ? 'surface' : 'edge'))
  }
  let tiles: Sheet['tiles']
  if (video) {
    const square = silent ? 214 : 200
    const row = y + square + 12
    const x = 18 + square + 11
    const w = 324 - square - 16
    tiles = [box(18, y, square, square), arch(x, y, w, square)]
    under.push(...thread(x, y, w, square))
    if (four) tiles.push(box(18, row, 160, floor - row), box(182, row, 160, floor - row))
    else tiles.push(box(18, row, 324, floor - row))
  } else {
    const tall = (silent ? 270 : 226) + (note ? 0 : 14)
    const row = y + tall + 12
    tiles = [arch(23, y, 150, tall), arch(187, y, 150, tall)]
    under.push(...thread(23, y, 150, tall), ...thread(187, y, 150, tall))
    if (four) tiles.push(box(18, row, 122, floor - row), box(144, row, 198, floor - row))
    else tiles.push(box(18, row, 324, floor - row))
  }
  return {
    slug: 'marmo',
    tiles,
    brand: r(18, 2, 324, 74),
    sender: r(18, end - 20, 324, 14),
    note: r(18, floor + 2, 324, 40),
    band: BAND,
    senderAlign: 'left',
    art: { under },
  }
}

// ----------------------------------------------------------------- g58

/** The title's own strip between two scenes. */
const TITLE = 72

function matinee({ four, note, video, end, silent }: Shape): Sheet {
  const floor = end - (note ? 62 : 24)
  const screens = floor - TITLE
  let first: number
  let tiles: Sheet['tiles']
  if (video) {
    const square = 212
    first = screens - square
    const y = first + TITLE
    tiles = [box(0, y, square, square), box(0, 0, 360, first)]
    if (four) tiles.push(box(216, y, 144, 104), box(216, y + 108, 144, 104))
    else tiles.push(box(216, y, 144, square))
  } else if (four) {
    const pair = silent ? 130 : 118
    first = Math.floor((screens - 4 - pair) / 2)
    const y = first + TITLE
    const last = y + pair + 4
    tiles = [box(0, 0, 360, first), box(0, y, 178, pair), box(182, y, 178, pair), box(0, last, 360, floor - last)]
  } else {
    first = Math.floor((screens - 4) / 3)
    const y = first + TITLE
    const last = y + first + 4
    tiles = [box(0, 0, 360, first), box(0, y, 360, first), box(0, last, 360, floor - last)]
  }
  return {
    slug: 'matinee',
    tiles,
    brand: r(8, first + 2, 344, 69),
    sender: r(12, end - 19, 336, 14),
    note: r(12, floor + 2, 336, 40),
    band: BAND,
    senderAlign: 'center',
    art: { noteAlign: 'center' },
  }
}

// ----------------------------------------------------------------- g59

function pause({ four, note, video, end, silent }: Shape): Sheet {
  const y = silent ? 42 : 26
  const spare = note ? 0 : 40
  let tiles: Sheet['tiles']
  let foot: number
  if (four && video) {
    const h = (silent ? 204 : 158) + spare
    foot = y + 190 + h
    tiles = [box(28, y, 186, 186), box(218, y, 114, 186), box(28, y + 190, 114, h), box(146, y + 190, 186, h)]
  } else if (four) {
    const a = (silent ? 230 : 200) + spare / 2
    const b = (silent ? 190 : 166) + spare / 2
    foot = y + a + 4 + b
    tiles = [box(28, y, 172, a), box(204, y, 128, a), box(28, y + a + 4, 128, b), box(160, y + a + 4, 172, b)]
  } else {
    const hero = video ? 240 : (silent ? 290 : 256) + spare
    const low = video ? (silent ? 166 : 122) + spare : silent ? 140 : 122
    foot = y + hero + 4 + low
    tiles = [box(60, y, 240, hero), box(60, y + hero + 4, 118, low), box(182, y + hero + 4, 118, low)]
  }
  const x = four ? 28 : 60
  const w = 360 - 2 * x
  const word = foot + 4
  return {
    slug: 'pause',
    tiles,
    brand: r(x, word, w, 66),
    sender: r(x, note ? end - 28 : word + 72, w, 14),
    note: r(x, word + 68, w, end - 32 - word - 68),
    band: BAND,
    brandAlign: 'left',
    senderAlign: 'left',
    art: { noteStand: 'top', under: silent ? [] : [plane(20, end - 1, 320, 1, 'ink')] },
  }
}
