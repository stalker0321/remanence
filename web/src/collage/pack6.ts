import type { ArtInk, ArtShape } from './cardArt'
import { box, plane, r, sheetPlan, type Sheet } from './pack5'
import type { Plan } from './planGrammars'

/**
 * Postcard pack 6 (24 December 2026), Android `Pack6.kt` line for line: two
 * night grammars for three or four media, note and sound optional, the video
 * square always in tile 0.
 *
 * g51 signs («Вывески»): lit boxes hung on both sides of a mast that carries the word.
 * g52 trail («Шлейф»): five sheets of coloured card fanned out behind the hero.
 *
 * Nothing here is ever drawn over a photo: every shape lies under them, and
 * the trail's sheets are plain card, not copies of the picture. A branch name
 * fixes its geometry for good, as in pack 5.
 */
export function pack6(gid: number, n: number, hasNote: boolean, hasSound: boolean, video: boolean): Plan | null {
  if (n !== 3 && n !== 4) return null
  const sheet = gid === 51 ? signs(n === 4, hasNote, hasSound) : gid === 52 ? trail(n === 4, hasNote, hasSound) : null
  return sheet === null ? null : sheetPlan(gid, sheet, n, hasNote, hasSound, video)
}

const slab = (x: number, y: number, w: number, h: number, radius: number, fill: ArtInk, alpha = 1): ArtShape =>
  ({ kind: 'slab', box: [x, y, w, h], radius, turn: 0, pivot: [0, 0], fill, alpha })

// ----------------------------------------------------------------- g51

const MAST = 121
const MAST_WIDTH = 54
const SIGN_GAP = 11

/** Soft light or shade around a box, in eight translucent steps. */
function halo(x: number, y: number, w: number, h: number, radius: number, fill: ArtInk, top: number, reach: number): ArtShape[] {
  return Array.from({ length: 8 }, (_, i) => {
    const g = reach * (1 - i / 8)
    return slab(x - g, y - g, w + 2 * g, h + 2 * g, radius + g, fill, Math.round((top * (i + 1) * 1000) / 28) / 1000)
  })
}

function signs(four: boolean, hasNote: boolean, hasSound: boolean): Sheet {
  const end = hasSound ? 552 : 622
  const light: ArtShape[] = []
  const boxes: ArtShape[] = []
  /** A lit box and the two arms that hold it to the mast. */
  const plate = (x: number, y: number, w: number, h: number) => {
    const left = x < MAST
    const from = left ? x + w : MAST + MAST_WIDTH
    const arm = (left ? MAST : x) - from
    light.push(...halo(x, y, w, h, 5, 'edge', 0.42, 11))
    boxes.push(plane(from, y + 14, arm, 4, 'edge'), plane(from, y + h - 18, arm, 4, 'edge'), slab(x, y, w, h, 5, 'surface'))
  }
  const sign = (x: number, y: number, w: number, h: number) => {
    plate(x, y, w, h)
    return box(x + 4, y + 4, w - 8, h - 8)
  }
  const hero = sign(182, 18, 170, 170)
  const top = 18 + 170 + SIGN_GAP
  const rest = end - top
  // Without a note the left signs hang in the middle: a taller photo would be a slit.
  const noteHeight = hasSound ? 148 : 188
  const tall = hasNote ? end - 87 - SIGN_GAP - noteHeight : hasSound ? 330 : 345
  const head = hasNote ? 40 : Math.round((end - 47 - tall) / 2)
  plate(8, head, 106, 36)
  const tiles = [hero, sign(8, head + 47, 106, tall)]
  if (four) {
    const upper = Math.round((rest - SIGN_GAP) * 0.55)
    tiles.push(sign(182, top, 170, upper), sign(182, top + upper + SIGN_GAP, 170, rest - upper - SIGN_GAP))
  } else tiles.push(sign(182, top, 170, rest))
  const noteTop = end - noteHeight
  if (hasNote) plate(8, noteTop, 106, noteHeight)
  if (hasSound) light.push(...halo(10, 564, 340, 62, 7, 'sound', 0.42, 11))
  return {
    slug: 'signs',
    tiles,
    brand: r(MAST, 20, MAST_WIDTH, end - 40),
    sender: r(10, head + 8, 102, 20),
    note: r(18, noteTop + 12, 90, noteHeight - 24),
    band: r(10, 564, 340, 62),
    brandAxis: 'vertical-down',
    brandAlign: 'left',
    senderAlign: 'center',
    art: {
      under: [
        ...light,
        ...halo(MAST + 2, -20, MAST_WIDTH, 680, 0, 'black', 0.3, 7),
        plane(MAST, 0, MAST_WIDTH, 640, 'edge'),
        plane(MAST + 3, 0, 1, 640, 'accent0', 0.35),
        plane(MAST + MAST_WIDTH - 4, 0, 1, 640, 'accent0', 0.35),
        ...boxes,
      ],
      noteGround: 'surface',
      bandRadius: 7,
    },
  }
}

// ----------------------------------------------------------------- g52

const HERO = 240
const STEP = 16
/** The sheets from the farthest to the nearest. */
const SHEETS: ArtInk[] = ['accent3', 'accent2', 'accent1', 'accent0', 'edge']

function trail(four: boolean, hasNote: boolean, hasSound: boolean): Sheet {
  const x = 14
  const y = 14 + SHEETS.length * STEP
  const under: ArtShape[] = []
  SHEETS.forEach((fill, i) => {
    const k = (SHEETS.length - i) * STEP
    // Each sheet keeps a thin line of paper around it; `surface` is the paper here.
    under.push(plane(x + k - 1.3, y - k - 1.3, HERO + 2.6, HERO + 2.6, 'surface'), plane(x + k + 1.3, y - k + 1.3, HERO - 2.6, HERO - 2.6, fill))
  })
  under.push(plane(x - 1.3, y - 1.3, HERO + 2.6, HERO + 2.6, 'surface'))
  const foot = y + HERO
  const end = hasSound ? 560 : 626
  const row = foot + 78
  const tall = Math.min((hasNote ? end - 53 : end) - row, four ? 205 : 214)
  const tiles = [box(x, y, HERO, HERO)]
  if (four) tiles.push(box(14, row, 105, tall), box(127, row, 106, tall), box(241, row, 105, tall))
  else tiles.push(box(14, row, 200, tall), box(222, row, 124, tall))
  return {
    slug: 'trail',
    tiles,
    brand: r(14, foot + 6, 332, 64),
    sender: r(335, y, 20, HERO),
    note: r(14, end - 41, 332, 41),
    band: r(0, 574, 360, 66),
    brandAlign: 'left',
    senderAlign: 'left',
    senderAxis: 'vertical-up',
    art: { under },
  }
}
