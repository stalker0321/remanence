/**
 * World issue, batch 07 (December 2026): Warsaw, Gdańsk, Wrocław, Vilnius,
 * Riga, Tallinn, Bratislava, Ljubljana, Zagreb and Dubrovnik. Three colour
 * prints a city in the 76 x 76 window and one landmark plate (200 x 140,
 * open line work) for the back. Historic buildings, water and street scenes
 * only: no flags, emblems or anything military.
 */
import {
  accent, arch, arcade, box, brick, circle, clock, disc, dusk, flat, gulls, ink, lancet,
  n, names, pen, place, repeat, row, sand, sky, skyPrint, solid, stamp, sun, water, white, windows,
} from './kit.mjs'

// ---- symmetry ---------------------------------------------------------------------
/**
 * Rewrites path data with every absolute x through fx; relative x steps are
 * negated when the map flips, and an arc's sweep flips with it.
 */
function remapX(d, fx, flip) {
  const dx = (v) => (flip ? n(-v) : v)
  return [...d.matchAll(/([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g)].map(([, cmd, args]) => {
    const v = (args.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number)
    const abs = cmd === cmd.toUpperCase()
    const x = (a) => (abs ? n(fx(a)) : dx(a))
    const k = cmd.toUpperCase()
    const out = k === 'H' ? v.map(x)
      : k === 'V' || k === 'Z' ? v
        : k === 'A' ? v.map((a, i) => [a, a, flip ? n(-a) : a, a, flip ? 1 - a : a, x(a), a][i % 7])
          : v.map((a, i) => (i % 2 ? a : x(a)))
    return cmd + out.join(' ')
  }).join('')
}
/** Path data reflected across the vertical x = c. */
const mirror = (d, c) => remapX(d, (x) => 2 * c - x, true)
/** One side drawn and its reflection across x = c: symmetric things are drawn this way only. */
const sym = (d, c) => d + mirror(d, c)
/** Plate layers moved sideways by dx. */
const shift = (layers, dx) => layers.map((l) => ({ ...l, d: remapX(l.d, (x) => x + dx, false) }))
/** Plate layers drawn on one side, each completed by its reflection across x = c. */
const both = (layers, c = 100) => layers.map((l) => ({ ...l, d: sym(l.d, c) }))

// ---- plate helpers (strokes only, as engravings.mjs draws them) ---------------
const line = (d, w = 1.75) => ({ d, w })
/** A round-headed opening standing on y, open at the sill. */
const opening = (x, y, w, h) => `M${n(x)} ${n(y)}V${n(y - h + w / 2)}a${n(w / 2)} ${n(w / 2)} 0 0 1 ${n(w)} 0V${n(y)}`
/** A pointed (gothic) opening standing on y. */
const pointed = (x, y, w, h) => `M${n(x)} ${n(y)}V${n(y - h + w * 0.8)}Q${n(x)} ${n(y - h + w * 0.15)} ${n(x + w / 2)} ${n(y - h)}Q${n(x + w)} ${n(y - h + w * 0.15)} ${n(x + w)} ${n(y - h + w * 0.8)}V${n(y)}`
const openings = (count, x, y, pitch, w, h, shape = opening) => row(count, x, pitch, (a) => shape(a, y, w, h))
const panes = (count, x, y, pitch, w, h) => row(count, x, pitch, (a) => box(a, y, w, h))
/** The plate's ground: a long rule and a shorter one under it. */
const ground = (y = 120) => line(`M2 ${y}H198M32 ${y + 6}H168`, 1.25)
/** Water under a quay, the study's broken lines (four rows from y). */
const river = (y = 118) =>
  line(`M3 ${y}H197M17 ${y + 6}H66M91 ${y + 6}H118M147 ${y + 6}H186M54 ${y + 12}H101M123 ${y + 12}H154`, 1.3)
/** A bulb cap standing on y between x0 and x1, rising h. */
const bulb = (x0, x1, y, h) => `M${n(x0)} ${n(y)}Q${n(x0)} ${n(y - h * 0.8)} ${n((x0 + x1) / 2)} ${n(y - h)}Q${n(x1)} ${n(y - h * 0.8)} ${n(x1)} ${n(y)}`

// ---- stamp helpers --------------------------------------------------------------
/** A crow-stepped gable outline: k steps a side from base up to top, the wall down to foot. */
function crowSteps(x, w, base, top, k, foot) {
  const dx = w / (2 * k + 1)
  const dy = (base - top) / (k + 1)
  let cx = x
  let cy = base
  let d = `M${n(x)} ${n(foot)}V${n(base)}`
  for (let i = 0; i < k; i++) { cy -= dy; d += `V${n(cy)}`; cx += dx; d += `H${n(cx)}` }
  cy -= dy; d += `V${n(cy)}`; cx += dx; d += `H${n(cx)}`; cy += dy; d += `V${n(cy)}`
  for (let i = 0; i < k; i++) { cx += dx; d += `H${n(cx)}`; cy += dy; d += `V${n(cy)}` }
  return `${d}V${n(foot)}Z`
}

/** A tall town house of the old market squares: its attic, three columns of windows, a door. */
function tenement(x, w, top, kind, wall, frame = white, base = 58, cols = 3) {
  const m = n(x + w / 2)
  const body = n(top + 6)
  const r = n(x + w)
  const shapes = {
    parapet: `M${x} ${base}V${body}H${n(x + w * 0.22)}V${n(top + 1.5)}H${n(x + w * 0.78)}V${body}H${r}V${base}Z`,
    scroll: `M${x} ${base}V${body}Q${n(x + w * 0.22)} ${body} ${n(x + w * 0.27)} ${n(top + 2.5)}Q${m} ${n(top - 1.5)} ${n(x + w * 0.73)} ${n(top + 2.5)}Q${n(x + w * 0.78)} ${body} ${r} ${body}V${base}Z`,
    pediment: `M${x} ${base}V${body}L${m} ${top}L${r} ${body}V${base}Z`,
    step: crowSteps(x, w, body, top - 1, 2, base),
    hip: `M${x} ${base}V${body}L${n(x + w * 0.22)} ${top}H${n(x + w * 0.78)}L${r} ${body}V${base}Z`,
  }
  const ww = n(Math.min(2.6, w * 0.18))
  const margin = n(w * 0.15)
  const pitch = cols > 1 ? n((w - 2 * margin - ww) / (cols - 1)) : 0
  const rows = []
  for (let y = n(body + 2.6); y + 4.4 < base - 6; y = n(y + 6.6)) rows.push(y)
  return flat(
    solid(shapes[kind], wall),
    pen(shapes[kind].replace(/V[\d.]+Z$/, ''), ink, 0.8),
    pen(`M${x} ${body}H${r}`, frame === ink ? brick : sand, 0.8),
    solid(rows.map((y) => windows(cols, n(x + margin), y, pitch, ww, 4.2)).join('') + arch(n(m - 1.8), base, 3.6, 5), frame),
  )
}

/** A house seen from the eave side: wall, a pitched roof, one or two rows of windows. */
function roofHouse(x, w, wallTop, roofTop, base, wall, roof = brick, glass = ink, rows = 2) {
  const k = Math.max(1, Math.floor((w - 2) / 5))
  const pitch = n((w - 2) / k)
  return flat(
    solid(`M${n(x - 0.6)} ${wallTop}L${n(x + w * 0.16)} ${roofTop}H${n(x + w * 0.84)}L${n(x + w + 0.6)} ${wallTop}Z`, roof),
    solid(box(x, wallTop, w, base - wallTop), wall),
    solid(Array.from({ length: rows }, (_, j) => windows(k, n(x + 1 + pitch / 2 - 1.1), n(wallTop + 2.4 + j * 6), pitch, 2.2, 3.4)).join(''), glass),
  )
}

/** A broad-leaved tree: a round crown on a short trunk standing on y. */
function tree(x, y, r, color = accent) {
  return flat(
    pen(`M${x} ${y}V${n(y - r * 1.1)}`, ink, 1.1),
    solid(`M${n(x - r)} ${n(y - r * 1.2)}Q${n(x - r)} ${n(y - r * 2.6)} ${x} ${n(y - r * 2.6)}Q${n(x + r)} ${n(y - r * 2.6)} ${n(x + r)} ${n(y - r * 1.2)}Q${n(x + r * 0.8)} ${n(y - r * 0.7)} ${x} ${n(y - r * 0.8)}Q${n(x - r * 0.8)} ${n(y - r * 0.7)} ${n(x - r)} ${n(y - r * 1.2)}Z`, color),
  )
}

/** A street lamp standing on y, its lantern lit. */
function lamp(x, y, h = 10) {
  return flat(
    pen(`M${x} ${y}V${n(y - h)}`, ink, 0.9),
    solid(`M${n(x - 1.5)} ${n(y - h)}h3l-0.6-3h-1.8Z`, sun),
    pen(`M${n(x - 1.7)} ${n(y - h - 3.2)}h3.4`, ink, 0.7),
  )
}

/** A swan on the water, facing left, its waterline on y. */
function swan(x, y, s = 1) {
  return place(x, y, flat(
    solid('M0 0Q-1-4 4-3.4L8-3Q7-8 8.6-9.6Q10.6-10.4 11-8.6L10-8Q9-7 10-3Q11 0 8 0Z', white),
    solid('M11-8.6 12.8-8.2 11-7.6Z', sun),
    pen('M3-1.4Q6-2.6 8.4-1.2', sky, 0.6),
  ), s)
}

/** A rowing or fishing boat, its waterline on y. */
function boat(x, y, w, hull = white, band = brick) {
  return flat(
    solid(`M${x} ${y - 3}H${n(x + w)}L${n(x + w - 3)} ${y}H${n(x + 2.4)}Z`, hull),
    pen(`M${n(x + 0.6)} ${n(y - 2.2)}H${n(x + w - 0.6)}`, band, 0.9),
    pen(`M${x} ${y - 3}H${n(x + w)}`, ink, 0.6),
  )
}

// ============================================================================
// Warsaw • the Royal Castle and its clock tower, the Old Town Market Square, the Palace on the Isle.
// ============================================================================
function zamek() {
  const dormers = [15, 21, 51, 57, 63, 69].map((x) => `M${x} 36.4l1.8-3.4 1.8 3.4Z`).join('')
  return flat(
    skyPrint(63, 13, 8, 'M0 8H18M5 11H24M48 25H76'),
    gulls(14, 18, 0.8),
    // the Władysław tower at the corner, its helm and needle
    solid('M1 62V28H10V62Z', brick),
    solid('M0 28.5Q0 21 5.5 20Q11 21 11 28.5Z'),
    solid('M4 20.2V16H7V20.2Z', sand),
    solid('M3.6 16.4 5.5 6 7.4 16.4Z'),
    pen('M1 28.6H10M1 41H10', sand, 1.2),
    solid(arch(4, 38, 3, 5) + arch(4, 51, 3, 5), white),
    // the wings: dark roof and dormers, terracotta walls, white windows
    solid('M10 37 13 31H76V37Z'),
    solid(dormers, white),
    solid('M10 62V37H76V62Z', brick),
    pen('M10 37.6H76M10 49.4H76', sand, 1.2),
    solid(windows(3, 13, 40.6, 5.6, 2.6, 6) + windows(5, 49, 40.6, 5.6, 2.6, 6) + windows(3, 13, 52.2, 5.6, 2.6, 6) + windows(5, 49, 52.2, 5.6, 2.6, 6), white),
    // the clock tower, its helm and lantern
    solid('M30 62V22H46V62Z', brick),
    pen('M30 22.6H46M30 37.6H46M30 49.4H46', sand, 1.4),
    solid('M28.6 23Q29.6 14.6 38 13.6Q46.4 14.6 47.4 23Z'),
    solid('M35 13.8V8.6H41V13.8Z', sand),
    solid(box(36.4, 9.6, 1.3, 3) + box(38.3, 9.6, 1.3, 3)),
    solid('M34.4 9Q38 1.6 41.6 9Z'),
    pen('M38 2.6V-1', ink, 1),
    clock(38, 30, 4.6),
    solid(arch(35.6, 47.6, 4.8, 7), white),
    solid(arch(33.5, 62, 9, 10)),
    // the square, its lamps
    solid('M0 62H76V76H0Z'),
    pen('M0 62.6H76', sand, 0.9),
    pen('M4 67H22M30 67H50M58 67H74M10 71.5H34M42 71.5H66', sand, 0.8),
  )
}

function starowka() {
  const umbrella = (x, y, c) => flat(
    pen(`M${x} ${y}V${y + 7}M${x - 3.6} ${y + 7}H${x + 3.6}`, ink, 0.9),
    solid(`M${x - 7} ${y + 0.4}Q${x} ${y - 6} ${x + 7} ${y + 0.4}Z`, c),
    pen(`M${x - 3.6} ${y - 0.2}L${x} ${y - 2.9}L${x + 3.6} ${y - 0.2}`, c === white ? brick : white, 0.6),
  )
  return flat(
    skyPrint(58, 10, 7, 'M0 6H16M4 9H20M30 4H46'),
    gulls(6, 9, 0.7),
    tenement(-2, 15, 17, 'scroll', sand, ink),
    tenement(13, 13, 10, 'parapet', brick, white),
    tenement(26, 14, 19, 'pediment', white, ink),
    tenement(40, 12, 12, 'scroll', accent, white),
    tenement(52, 12, 21, 'parapet', sun, ink),
    tenement(64, 14, 15, 'step', brick, white),
    solid('M0 58H76V76H0Z', sand),
    pen('M0 58.4H76', ink, 1),
    pen('M2 62.5H22M30 62.5H74M6 67.5H40M48 67.5H72M0 72.5H30M38 72.5H76', white, 0.9),
    umbrella(15, 64, brick),
    umbrella(38, 66, white),
    umbrella(61, 64, brick),
  )
}

function lazienki() {
  const statue = (x, y) => flat(solid(`M${n(x - 1)} ${y}l0.4-3.4h1.2l0.4 3.4Z`), disc(x, n(y - 4.2), 0.9, ink))
  return flat(
    skyPrint(17, 14, 9, 'M0 26H12M34 8H58M44 11H66'),
    gulls(52, 16, 0.8),
    // the park round the lake
    solid('M0 52V30Q3 24 8 26Q12 19 18 24Q21 28 19 34Q22 38 20 52Z', accent),
    solid('M76 52V28Q72 22 66 25Q60 22 58 30Q55 36 57 52Z', accent),
    solid('M0 52V40Q6 36 12 40Q16 38 18 44V52ZM76 52V38Q70 35 64 39Q60 40 59 46V52Z', dusk),
    // the palace: white walls, the balustraded attic and its statues
    solid('M13 52V29H63V52Z', white),
    pen(repeat(16, (i) => `M${n(14.4 + i * 3.1)} 29.4V31.6`), ink, 0.6),
    pen('M13 29.2H63M13 32H63M13 42H63', ink, 0.8),
    statue(15, 29), statue(22, 29), statue(54, 29), statue(61, 29),
    solid(windows(3, 15.6, 34.6, 4, 2.2, 5) + windows(3, 49.6, 34.6, 4, 2.2, 5) + windows(3, 15.6, 44.4, 4, 2.2, 6) + windows(3, 49.6, 44.4, 4, 2.2, 6)),
    // the portico: pediment over four columns
    solid('M28 52V30H48V52Z', sand),
    solid('M26.4 30.6 38 21.4 49.6 30.6Z', white),
    pen('M26.4 30.6 38 21.4 49.6 30.6Z', ink, 0.8),
    statue(38, 21.4),
    solid(repeat(4, (i) => box(n(29.4 + i * 4.7), 31, 2.2, 19.4)), white),
    pen('M28 31H48M27 50.6H49', ink, 0.8),
    solid(arch(36.6, 50.6, 2.8, 6)),
    // the lake and the palace mirrored in it
    water(52),
    pen('M13 54.6H63M28 57.4H48M30 60.2H46M34 63H42M18 57.4H24M52 57.4H58', white, 0.9),
    swan(8, 67, 0.9),
    pen('M44 67H60M50 70H66', sun, 1.1),
  )
}

// ============================================================================
// Gdańsk • the Crane on the Motława, Neptune on the Long Market, amber on the Baltic shore.
// ============================================================================
function zuraw() {
  // drawn about the axis x = 38: the brick towers mirror each other, the timber house sits between them
  const c = 38
  return flat(
    skyPrint(12, 10, 6, 'M0 22H8M44 4H58M50 7H66'),
    gulls(56, 12, 0.75),
    // the two brick towers under their low roofs
    solid(sym(box(3, 27, 18, 30), c), brick),
    solid(sym('M1.4 27.6 12 19.4 22.6 27.6Z', c)),
    pen(sym('M3 36.6H21M3 46.6H21', c), sand, 0.9),
    solid(sym(arch(10.8, 34.6, 2.4, 5) + arch(10.8, 44.6, 2.4, 5) + arch(10.4, 55, 3.2, 5.4), c)),
    // the dark timber crane house between them, its plank walls and beams, the steep roof
    solid('M21 47V19.6H55V47Z'),
    pen(sym('M24.4 20V46.6M27.8 20V46.6M31.2 20V46.6', c), dusk, 0.6),
    pen('M21 30.4H55M21 40H55', sand, 0.9),
    solid('M17.4 20.2 38 0.6 58.6 20.2Z'),
    pen('M17.4 20.2H58.6', sand, 1.1),
    solid(box(36.4, 8.6, 3.2, 4.4), sun),
    // the hoist door, the rope and a barrel on the hook
    solid(box(32.4, 22.4, 11.2, 13.6), sun),
    pen('M32.4 22.4H43.6', ink, 1.2),
    pen('M38 23V48', white, 0.8),
    solid('M34.8 48.2Q34 51 34.8 53.8H41.2Q42 51 41.2 48.2Z', sand),
    pen('M34.4 50.2H41.6M34.4 51.8H41.6', brick, 0.7),
    // the gate under it
    solid(box(21, 47, 34, 10), brick),
    pen('M21 47.2H55', ink, 0.8),
    solid(arch(31, 57, 14, 7.6)),
    // the quay and the Motława, the towers in it
    solid('M0 57H76V60H0Z'),
    water(60),
    pen(sym('M4 63.4H20M6 67H18', c), brick, 1.3),
    pen('M24 63.4H52M28 67H48', ink, 1.3),
  )
}

function dlugiTarg() {
  const turret = (x) => flat(solid(box(x - 1.3, 19.6, 2.6, 4), brick), solid(`M${n(x - 1.6)} 19.8 ${x} 16 ${n(x + 1.6)} 19.8Z`))
  return flat(
    skyPrint(17, 13, 8, 'M0 26H10M26 6H46M34 9H52'),
    gulls(32, 20, 0.75),
    // the Main Town Hall tower and its spire
    solid('M56 60V26H66V60Z', brick),
    solid('M55 26.4H67V23.4H55Z'),
    turret(56), turret(66),
    solid('M57.4 23.6Q57.4 18.4 61 17.4Q64.6 18.4 64.6 23.6Z', accent),
    solid('M59.6 17.6V13.4H62.4V17.6Z', sand),
    solid('M59 13.8Q61 9.4 63 13.8Z', accent),
    pen('M61 9.8V3.6', ink, 0.9),
    disc(61, 2.8, 1.1, sun),
    clock(61, 31.4, 3),
    pen('M56 38H66', sand, 1),
    solid(lancet(58.2, 54, 2.2, 10) + lancet(61.6, 54, 2.2, 10)),
    tenement(66, 12, 24, 'step', white, ink, 60, 2),
    // the houses of the Long Market
    tenement(-2, 13, 18, 'step', white, ink, 60),
    tenement(11, 13, 12, 'scroll', sun, ink, 60),
    // Artus Court
    solid('M24 60V20H50V60Z', white),
    solid('M23 20.4H51V17.6H23Z', white),
    pen('M23 20.4H51V17.6H23ZM24 30H50', ink, 0.8),
    pen('M26 17.6V14.6M37 17.6V13M48 17.6V14.6', ink, 0.9),
    disc(26, 14, 1, ink), disc(37, 12.4, 1.2, ink), disc(48, 14, 1, ink),
    solid(lancet(27, 28, 4, 7) + lancet(35, 28, 4, 7) + lancet(43, 28, 4, 7)),
    solid(lancet(36, 50, 4, 16) + lancet(43, 50, 4, 16)),
    solid(arch(40, 60, 6, 8)),
    // the square
    solid('M0 60H76V76H0Z', sand),
    pen('M0 60.4H76', ink, 1),
    pen('M2 70H12M44 70H74M8 74H20M40 74H66', white, 0.9),
    // Neptune's fountain: basin, pedestal, the god with his trident
    solid('M16 70V65H38V70Z'),
    pen('M16 65.6H38', sand, 0.8),
    solid('M24 65V55H30V65Z', sand),
    pen('M24 55H30M23 65H31', ink, 1),
    solid('M25.4 55 26 48.6 25 46.6Q24.8 43.6 26.6 43H28.2Q30 43.6 29.6 46.6L28.8 48.6 29.4 55Z'),
    disc(27.4, 41.4, 1.4, ink),
    pen('M29.2 44.6 32.4 40.6M32.4 34.6V48', ink, 0.9),
    pen('M31 36.2V34.2M33.8 36.2V34.2M31 36.2H33.8', ink, 0.8),
    pen('M24 57Q20 58 18.6 63.6M30 57Q34 58 35.4 63.6M25 60Q22.6 61 22 64M29 60Q31.4 61 32 64', white, 0.8),
  )
}

function bursztyn() {
  const nugget = (x, y, s, k = 0.8) => place(x, y, flat(
    solid('M-6 2Q-7.4-2.6-3.6-5Q0-7 3.4-5.6Q7.4-4 6.6 0.4Q6 4.6 1.4 5.6Q-4.4 6.6-6 2Z', sun),
    solid('M-4.6 3.6Q0 5.4 4.4 2.6Q6.4 0.6 6.6 0.4Q6 4.6 1.4 5.6Q-2.6 6.2-4.6 3.6Z', brick),
    pen('M-4.2-1.6Q-3.4-4 -0.6-4.8', white, 0.9),
    solid(circle(2.2, 0.6, 0.6) + circle(-1.4, 1.6, 0.4), brick),
  ), s, n(s * k))
  return flat(
    skyPrint(50, 28, 11, 'M0 10H24M6 13H30M56 8H76'),
    gulls(12, 16, 0.9),
    gulls(30, 6, 0.6),
    // the Baltic, the sun's path on it, a pier on its piles
    solid(box(0, 34, 76, 20), accent),
    pen('M42 37.4h16M45 40.6h10M48 43.8h4', sun, 1.3),
    pen('M4 40h12M20 45h10M62 47h10M8 49h12', sky, 0.9),
    pen('M0 38.4H22', ink, 1.6),
    pen(repeat(6, (i) => `M${2 + i * 4} 38.4V43`), ink, 0.9),
    // the beach and the white foam
    solid('M0 54Q20 49 40 52T76 50V76H0Z', sand),
    pen('M0 52.6Q20 47.6 40 50.6T76 48.6', white, 1.6),
    pen('M30 56Q46 52 60 54', white, 0.8),
    // dune grass
    pen('M62 76Q61 67 57 62M66 76Q66 66 68.6 60M70 76Q70 68 74.6 64M64 76Q63 70 61 66M74 76Q73.6 70 76 67', accent, 1.1),
    pen('M4 72H12M18 75H28M40 74H50', brick, 0.8),
    nugget(22, 64, 1.75),
    nugget(44, 68, 0.8, 0.7),
    nugget(51, 60, 0.6, 0.9),
    nugget(36, 73, 0.45),
  )
}

// ============================================================================
// Wrocław • the Old Town Hall, Cathedral Island over the Oder, the Centennial Hall.
// ============================================================================
function ratusz() {
  const edge = (x) => n(9 + Math.abs(x - 40) * 1.65)
  const spikes = [24.5, 29.5, 34.5, 45.5, 50.5, 55.5].map((x) => `M${n(x - 1.2)} ${n(edge(x) + 1.6)}L${x} ${n(edge(x) - 5.4)}L${n(x + 1.2)} ${n(edge(x) + 1.6)}Z`).join('')
  const tracery = [26, 30.5, 35, 45, 49.5, 54].map((x) => `M${x} 42V${n(edge(x) + 3.6)}`).join('')
  return flat(
    skyPrint(64, 14, 8, 'M0 30H8M46 4H62M52 7H70'),
    gulls(56, 26, 0.75),
    // the tower behind, its two lanterns
    solid('M8 62V21H19V62Z', sand),
    pen('M8 21.6H19M8 40H19', brick, 1.2),
    clock(13.5, 28.4, 2.8),
    solid('M7 21.8Q7 15.6 13.5 14.6Q20 15.6 20 21.8Z', accent),
    solid('M11.8 14.8V10.6H15.2V14.8Z', sand),
    solid('M11.2 11Q13.5 6 15.8 11Z', accent),
    solid('M12.8 6.8V4.6H14.2V6.8Z', sand),
    pen('M13.5 4.8V0.6', ink, 0.9),
    solid(lancet(11.8, 37, 3.4, 6) + lancet(11.8, 52, 3.4, 7)),
    // the east gable: pinnacles, blind tracery and the astronomical clock
    solid('M20 42L40 9L60 42Z', sand),
    solid(spikes),
    solid('M38.8 9.8 40 2 41.2 9.8Z'),
    pen(tracery, brick, 0.9),
    disc(40, 28, 5.8),
    disc(40, 28, 4.6, white),
    disc(40, 28, 2.4, sun),
    pen('M40 23.8V28L42.6 29.6', ink, 0.8),
    pen('M20 42L40 9L60 42', ink, 1),
    // the façade under it
    solid('M18 62V42H62V62Z', sand),
    pen('M18 42.6H62', brick, 1.6),
    solid(lancet(22.6, 59, 5.2, 13) + lancet(37.4, 59, 5.2, 13) + lancet(52.2, 59, 5.2, 13)),
    pen('M25.2 48V59M40 48V59M54.8 48V59', sand, 0.7),
    pen('M18 42V62M62 42V62', ink, 0.9),
    tenement(62, 15, 22, 'scroll', brick, white, 62, 2),
    // the market square
    solid('M0 62H76V76H0Z'),
    pen('M0 62.6H76', sand, 0.9),
    pen('M4 67H26M34 67H72M10 71.5H40M48 71.5H68', sand, 0.8),
  )
}

function ostrowTumski() {
  const under = (x) => n(64 - 20 * (x / 76) * (1 - x / 76))
  const truss = repeat(12, (i) => { const x = n(3.2 + i * 6.4); return `M${x} 55.4V${under(x)}M${x} 55.4L${n(x + 3.2)} ${under(x + 3.2)}` })
  const locks = repeat(9, (i) => circle(n(5 + i * 8.2), 50.6, 0.75))
  return flat(
    skyPrint(64, 16, 8, 'M0 10H16M4 13H20M46 28H76'),
    gulls(8, 22, 0.75),
    // the Holy Cross church behind, on the left
    solid('M3 50V24H11V50Z', dusk),
    solid('M2.6 24.4 7 7 11.4 24.4Z', dusk),
    solid('M11 50V32H22V50Z', dusk),
    // the cathedral: two brick towers under slender copper spires
    solid('M24 50V22H32V50ZM44 50V22H52V50Z', brick),
    solid('M23.4 22.6 28 1.4 32.6 22.6ZM43.4 22.6 48 1.4 52.6 22.6Z'),
    pen('M28 1.6V-1M48 1.6V-1', ink, 0.8),
    solid('M32 50V30H44V50Z', brick),
    solid('M31.6 30.4 38 21 44.4 30.4Z', brick),
    pen('M31.6 30.4 38 21 44.4 30.4', ink, 0.8),
    pen('M24 23H32M44 23H52M24 35H52', sand, 1),
    solid(lancet(26.6, 32, 2.8, 7) + lancet(46.6, 32, 2.8, 7) + lancet(26.6, 45, 2.8, 7) + lancet(46.6, 45, 2.8, 7) + lancet(35.6, 47, 4.8, 10)),
    disc(38, 29, 2, sun),
    // trees on the island's banks
    solid('M0 52V46Q4 40 10 43Q14 38 20 42Q24 44 24 52ZM52 52V44Q56 38 62 42Q66 37 72 41Q76 42 76 46V52Z', accent),
    // the green iron bridge, its gas lamps and padlocks
    water(54),
    solid('M0 55.4H76V64Q38 54 0 64Z', accent),
    pen(truss, white, 0.6),
    pen('M0 64Q38 54 76 64', ink, 0.9),
    solid('M0 51.6H76V55.4H0Z'),
    pen('M0 47.6H76', accent, 1.4),
    pen(repeat(19, (i) => `M${n(2 + i * 4)} 47.6V51.6`), accent, 0.7),
    solid(locks, sun),
    lamp(10, 51.6, 10), lamp(30, 51.6, 10), lamp(50, 51.6, 10), lamp(70, 51.6, 10),
    pen('M30 63H46M34 66H42M8 68H18M58 68H68', sun, 1.1),
  )
}

function halaStulecia() {
  const tier = (x0, x1, top, bottom, k) => {
    const pitch = (x1 - x0) / k
    const ww = n(pitch * 0.58)
    return flat(
      solid(box(x0, top, x1 - x0, bottom - top), sand),
      solid(windows(k, n(x0 + (pitch - ww) / 2), n(top + 1.6), n(pitch), ww, n(bottom - top - 2.6)), dusk),
      pen(`M${n(x0 - 1.2)} ${top}H${n(x1 + 1.2)}`, ink, 1.2),
    )
  }
  return flat(
    skyPrint(14, 14, 8, 'M0 26H10M40 6H60M48 9H70'),
    gulls(56, 18, 0.8),
    // the dome in four ribbon-windowed rings, the lantern on top
    tier(6, 70, 41, 58, 14),
    tier(14, 62, 31, 41, 11),
    tier(21, 55, 23, 31, 8),
    tier(27, 49, 17, 23, 5),
    solid('M31 17Q31 11.6 38 10.6Q45 11.6 45 17Z', sand),
    pen('M30 17H46M31 17Q31 11.6 38 10.6Q45 11.6 45 17', ink, 1),
    pen('M38 10.6V7.6', ink, 1),
    pen('M6 41V58M70 41V58', ink, 1),
    // the pergola round the pond, vines on its beams
    solid('M0 58H76V61H0Z', white),
    pen(repeat(13, (i) => `M${n(1.5 + i * 6.1)} 61V68`), white, 2.2),
    pen(repeat(13, (i) => `M${n(2.6 + i * 6.1)} 61V68`), sand, 0.6),
    pen('M0 58H76M0 61H76', ink, 0.8),
    solid('M0 58Q6 55 12 58Q18 55.4 24 58ZM44 58Q50 55 56 58Q62 55.4 68 58Q72 56 76 57.6V58Z', accent),
    water(68),
    pen('M8 71H22M30 71H46M54 71H68M18 74H30M44 74H58', sun, 1.1),
  )
}

// ============================================================================
// Vilnius • Gediminas' Tower with the balloons over it, St Anne's, the Gate of Dawn.
// ============================================================================
function balloon(x, y, r, c, stripe) {
  const env = `M${n(x - r)} ${y}A${r} ${r} 0 1 1 ${n(x + r)} ${y}Q${n(x + r)} ${n(y + r * 0.8)} ${n(x + r * 0.32)} ${n(y + r * 1.45)}H${n(x - r * 0.32)}Q${n(x - r)} ${n(y + r * 0.8)} ${n(x - r)} ${y}Z`
  return flat(
    solid(env, c),
    pen(`M${x} ${n(y - r)}V${n(y + r * 1.45)}M${n(x - r * 0.55)} ${n(y - r * 0.82)}Q${n(x - r * 0.7)} ${n(y + r * 0.6)} ${n(x - r * 0.22)} ${n(y + r * 1.45)}M${n(x + r * 0.55)} ${n(y - r * 0.82)}Q${n(x + r * 0.7)} ${n(y + r * 0.6)} ${n(x + r * 0.22)} ${n(y + r * 1.45)}`, stripe, n(r * 0.16)),
    pen(`M${n(x - r * 0.3)} ${n(y + r * 1.45)}L${n(x - r * 0.2)} ${n(y + r * 1.85)}M${n(x + r * 0.3)} ${n(y + r * 1.45)}L${n(x + r * 0.2)} ${n(y + r * 1.85)}`, ink, 0.5),
    solid(box(n(x - r * 0.22), n(y + r * 1.85), n(r * 0.44), n(r * 0.34)), ink),
  )
}

function gediminas() {
  const crowns = 'M0 60Q3 55 7 57Q10 52 15 54Q18 50 22 52Q24 48 28 48.6Q31 46 34 47H44Q47 46 50 48.6Q54 48 56 51Q60 50 63 53Q67 52 70 55Q73 54 76 56V60Z'
  return flat(
    skyPrint(58, 50, 9, 'M0 40H12M48 4H66M56 7H74'),
    balloon(58, 17, 7, sun, brick),
    balloon(14, 12, 4.4, brick, white),
    balloon(26, 30, 2.8, white, accent),
    // the castle hill, its wooded slopes
    solid('M0 76V58Q12 50 22 47Q30 44.6 38 45Q48 45 56 49Q66 53 76 52V76Z', accent),
    solid(crowns, dusk),
    // the tower: brick, arched windows, the railed top
    solid('M30 47V43H48V47Z', sand),
    solid('M32 43V17H46V43Z', brick),
    pen('M35.6 17.4V43M42.4 17.4V43', ink, 0.5),
    pen('M32 30H46', sand, 1),
    solid(arch(37.4, 27, 3.2, 6) + arch(37.4, 40, 3.2, 6) + arch(33.4, 26, 1.6, 4) + arch(43, 26, 1.6, 4) + arch(33.4, 39, 1.6, 4) + arch(43, 39, 1.6, 4)),
    pen('M31 17H47M31 14H47', ink, 1),
    pen('M31.6 17V14M35 17V14M38.4 17V14M41.8 17V14M45.2 17V14', ink, 0.7),
    // the old town's roofs below it
    roofHouse(-2, 16, 66, 60, 76, white, brick, ink, 1),
    roofHouse(14, 14, 68, 62.6, 76, sand, brick, ink, 1),
    roofHouse(28, 18, 66, 60, 76, white, brick, ink, 1),
    roofHouse(46, 13, 68, 63, 76, sun, brick, ink, 1),
    roofHouse(59, 18, 66, 60.4, 76, white, brick, ink, 1),
  )
}

function onos() {
  const pins = [14.4, 21.6, 54.4, 61.6].map((x) => `M${n(x - 0.8)} 19L${x} 13.6L${n(x + 0.8)} 19Z`).join('')
  return flat(
    skyPrint(64, 11, 7, 'M0 8H10M44 28H76M52 31H68'),
    gulls(4, 22, 0.7),
    // the Bernardine church behind, on the right
    solid('M50 62V30L63 14 76 30V62Z', dusk),
    // the side towers and their spires
    solid('M14 62V19H22V62ZM54 62V19H62V62Z', brick),
    solid('M14.6 19.4 18 3 21.4 19.4ZM54.6 19.4 58 3 61.4 19.4Z', brick),
    solid(pins, brick),
    pen('M18 3.4V0.4M58 3.4V0.4', ink, 0.9),
    pen('M14 19.4H22M54 19.4H62M14 31H22M54 31H62M14 45H22M54 45H62', ink, 0.8),
    solid(lancet(16.6, 29, 2.8, 7.4) + lancet(56.6, 29, 2.8, 7.4) + lancet(16.6, 43, 2.8, 9) + lancet(56.6, 43, 2.8, 9) + lancet(16.6, 59, 2.8, 10) + lancet(56.6, 59, 2.8, 10)),
    // the middle screen: a tall gable of ribs and niches, the central spire
    solid('M22 62V34L38 12L54 34V62Z', brick),
    solid('M35.8 14 38 -1 40.2 14Z', brick),
    pen('M22 34L38 12L54 34', ink, 0.9),
    solid(lancet(28.4, 33, 2.4, 9) + lancet(32.4, 33, 2.4, 13) + lancet(36.8, 33, 2.4, 17) + lancet(41.2, 33, 2.4, 13) + lancet(45.2, 33, 2.4, 9)),
    pen('M22 35.4H54M22 49.6H54', sand, 1),
    solid(lancet(24.4, 47, 2.4, 9) + lancet(28.6, 47, 2.4, 9) + lancet(45, 47, 2.4, 9) + lancet(49.2, 47, 2.4, 9)),
    solid('M32.6 62V55.4Q32.6 51.6 38 48.6Q43.4 51.6 43.4 55.4V62Z'),
    pen('M31 62V54.6Q31 50.4 38 46.6Q45 50.4 45 54.6V62', sand, 0.8),
    // the lawn and the path to the door
    solid('M0 62H76V76H0Z', accent),
    solid('M32 76 34.4 62H41.6L44 76Z', sand),
    tree(6, 70, 5, dusk),
    tree(70, 70, 5, dusk),
  )
}

function ausrosVartai() {
  const cobbles = 'M38 64 14 76M38 64 26 76M38 64 50 76M38 64 62 76M30 68H46M24 71.6H52M18 74.6H58'
  return flat(
    skyPrint(14, 11, 7, 'M0 22H10M40 5H58M48 8H68'),
    gulls(62, 14, 0.75),
    // houses down the street on either side
    solid('M-1 32 4 25H20V32Z', brick),
    solid('M0 64V32H20V64Z', sun),
    solid(windows(3, 2.4, 36, 5.8, 2.6, 5) + windows(3, 2.4, 46, 5.8, 2.6, 5) + arch(7.6, 64, 4, 7), white),
    solid('M56 30V23H72L77 30Z', brick),
    solid('M56 64V30H76V64Z', white),
    solid(windows(3, 58.4, 34, 5.8, 2.6, 5) + windows(3, 58.4, 44, 5.8, 2.6, 5) + arch(64.6, 64, 4, 7)),
    // the gate: its roof, the chapel window over the arch
    solid('M16 15 38 4 60 15Z', brick),
    solid('M19 64V14.6H57V64Z', sand),
    pen('M19 14.6V64M57 14.6V64M19 44H57', ink, 0.8),
    solid('M26 42V24H50V42Z', white),
    solid('M24.6 24.4 38 16.4 51.4 24.4Z', white),
    pen('M24.6 24.4 38 16.4 51.4 24.4Z', ink, 0.8),
    solid('M30 40V26H46V40Z', sun),
    pen('M34 26V40M38 26V40M42 26V40M30 33H46', brick, 0.6),
    pen('M27.6 25V41.6M48.4 25V41.6', ink, 1),
    pen('M26 42H50', ink, 1.2),
    // the archway through it
    solid(arch(28, 64, 20, 18)),
    solid('M33 64V58Q33 54.6 38 54.6Q43 54.6 43 58V64Z', dusk),
    // the street
    solid('M0 64H76V76H0Z', sand),
    pen('M0 64.4H76', ink, 0.9),
    pen(cobbles, white, 0.8),
  )
}

// ============================================================================
// Riga • the House of the Blackheads, the Three Brothers, Old Riga over the Daugava.
// ============================================================================
function melngalvji() {
  const pins = [[10.4, 38], [47.6, 38], [15.4, 30], [42.6, 30], [20.4, 22], [37.6, 22]].map(([x, y]) => `M${n(x - 0.8)} ${y}L${x} ${y - 5}L${n(x + 0.8)} ${y}Z`).join('')
  const schwab = crowSteps(48, 24, 34, 12, 4, 64)
  return flat(
    skyPrint(64, 9, 6, 'M44 22H62M50 25H70M0 46H6'),
    gulls(54, 14, 0.7),
    // the Schwab House beside it
    solid(schwab, white),
    pen(schwab.replace(/V64Z$/, ''), ink, 0.8),
    solid(windows(3, 51, 38, 7, 3, 6) + windows(3, 51, 48, 7, 3, 6) + windows(2, 54.6, 26, 7, 2.4, 4) + arch(58.4, 64, 3.2, 7)),
    solid('M72 64V30H76V64Z', sand),
    // the Blackheads' gable in four tiers, pinnacles and the clock
    solid('M10 38.4Q10 32 15 32V30H43V32Q48 32 48 38.4Z', brick),
    solid('M15 30.4Q15 25 19.4 25V22H38.6V25Q43 25 43 30.4Z', brick),
    solid('M20 22.4Q20 17 23.6 17V14H34.4V17Q38 17 38 22.4Z', brick),
    solid('M25.4 14.4V10L29 5.6 32.6 10V14.4Z', brick),
    pen('M29 5.8V1.4', ink, 0.9),
    disc(29, 1.6, 1, sun),
    solid(pins),
    pen('M10 38.4H48M15 30.4H43M20 22.4H38M25.4 14.4H32.6', white, 1),
    solid(arch(13.6, 37.4, 2.2, 4) + arch(42.2, 37.4, 2.2, 4) + arch(22.4, 20.6, 2, 3.6) + arch(33.6, 20.6, 2, 3.6)),
    clock(29, 26.4, 4.2),
    disc(29, 26.4, 0.9, sun),
    // the front: white-framed windows, the door
    solid('M10 64V38.4H48V64Z', brick),
    solid(windows(4, 12.4, 41.4, 9.6, 5, 7.4) + windows(4, 12.4, 51.4, 9.6, 5, 6.6), white),
    pen(repeat(4, (i) => `M${n(14.9 + i * 9.6)} 41.4V48.8M${n(14.9 + i * 9.6)} 51.4V58M${n(12.4 + i * 9.6)} 45.1h5M${n(12.4 + i * 9.6)} 54.7h5`), ink, 0.6),
    pen('M10 50H48', sand, 0.8),
    solid(arch(25.6, 64, 6.8, 6)),
    // the Town Hall Square
    solid('M0 64H76V76H0Z', sand),
    pen('M0 64.4H76', ink, 0.9),
    pen('M4 68.6H30M38 68.6H72M10 72.8H40M48 72.8H66', white, 0.9),
  )
}

function trisBrali() {
  const eldest = crowSteps(4, 22, 30, 9, 4, 66)
  const middle = 'M28 66V27Q28 22.4 32 21.6V15H42V21.6Q46 22.4 46 27V66Z'
  const youngest = 'M46 66V24Q46 20.4 49 19.6Q50.6 14 52 14Q53.4 14 55 19.6Q58 20.4 58 24V66Z'
  return flat(
    skyPrint(66, 13, 7, 'M0 7H18M4 10H22M48 4H58'),
    gulls(24, 4, 0.7),
    solid('M58 66V30H76V66Z', dusk),
    solid('M58 30 64 24H76V30Z'),
    // the eldest: white, crow-stepped, pointed niches in the gable
    solid(eldest, white),
    pen(eldest.replace(/V66Z$/, ''), ink, 0.8),
    solid(lancet(9.4, 28, 2, 6) + lancet(14, 24, 2, 8) + lancet(18, 28, 2, 6) + windows(3, 7.6, 36, 6.6, 3, 5) + windows(3, 7.6, 46, 6.6, 3, 5) + arch(12.6, 66, 6, 9)),
    // the middle brother: a mannerist gable with scrolls
    solid(middle, sun),
    pen(middle.replace(/V66Z$/, ''), ink, 0.8),
    pen('M28 27H46M32 21.6H42', white, 0.9),
    solid(windows(2, 33, 16.6, 5.6, 2.4, 3.6) + windows(3, 30.4, 30, 5.6, 2.6, 5) + windows(3, 30.4, 40, 5.6, 2.6, 5) + windows(3, 30.4, 50, 5.6, 2.6, 5), white),
    solid(arch(34.6, 66, 4.8, 7)),
    pen('M37 15V12', ink, 0.9),
    // the youngest: narrow and green
    solid(youngest, accent),
    pen(youngest.replace(/V66Z$/, ''), ink, 0.8),
    solid(windows(2, 48.4, 26, 4.8, 2.4, 4.4) + windows(2, 48.4, 34, 4.8, 2.4, 4.4) + windows(2, 48.4, 42, 4.8, 2.4, 4.4) + windows(2, 48.4, 50, 4.8, 2.4, 4.4) + box(50.8, 19.6, 2.4, 2.4), white),
    solid(arch(50.4, 66, 3.2, 6)),
    // the street
    solid('M0 66H76V76H0Z', sand),
    pen('M0 66.4H76', ink, 0.9),
    pen('M4 70.4H24M32 70.4H70M8 74H34M42 74H62', white, 0.9),
    lamp(70, 72, 12),
  )
}

function daugava() {
  return flat(
    skyPrint(61, 20, 9, 'M0 9H18M6 12H22M30 26H44'),
    gulls(20, 16, 0.7),
    // St Jacob's needle behind, on the right
    solid('M60 52V30H66V52Z', sand),
    solid('M59.4 30.4 63 9 66.6 30.4Z', accent),
    pen('M63 9.2V7', ink, 0.7),
    // the Dome Cathedral: the tower's baroque cap, the nave
    solid('M10 52V28H20V52Z', brick),
    solid('M9 28.4Q9 22 15 21Q21 22 21 28.4Z', accent),
    solid('M13.4 21.2V17H16.6V21.2Z', sand),
    solid('M12.8 17.4Q15 12.6 17.2 17.4Z', accent),
    pen('M15 12.8V9', ink, 0.8),
    pen('M10 28.4H20M10 38H20', sand, 1),
    solid(arch(13.6, 35, 2.8, 5) + arch(13.6, 46, 2.8, 5)),
    solid('M20 40 26 33H34V40Z'),
    solid('M20 52V40H34V52Z', brick),
    solid(windows(3, 22, 43, 4, 2, 5)),
    // St Peter's and its tiered spire with the rooster
    solid('M36 52V28H46V52Z', brick),
    pen('M36 28.4H46M36 38H46', sand, 1),
    solid('M35 28.6H47V26.4H35Z'),
    solid('M36.4 26.6Q36.4 21 41 20Q45.6 21 45.6 26.6Z', accent),
    solid('M39.4 20.2V16H42.6V20.2Z', sand),
    solid(box(40.4, 17, 1.2, 2.4)),
    solid('M38.8 16.4Q41 12.4 43.2 16.4Z', accent),
    solid('M40 12.8V10.8H42V12.8Z', sand),
    solid('M40 11 41 2 42 11Z', accent),
    solid('M40.2 2.2Q40.6 0.4 42 0.8L42.6 2Z', sun),
    clock(41, 32.8, 2.6),
    solid(lancet(39.6, 49, 2.8, 8)),
    // the houses along the quay
    roofHouse(-2, 12, 44, 38, 54, white, brick, ink, 1),
    roofHouse(46, 14, 42, 36, 54, sand, brick, ink, 2),
    roofHouse(66, 12, 44, 38, 54, white, ink, ink, 1),
    roofHouse(22, 13, 46, 41, 54, white, brick, ink, 1),
    // the quay and the river
    solid('M0 53H76V56H0Z'),
    water(56),
    pen('M38 59H44M39 62H43M57 59H69M60 62H66', sun, 1.2),
    pen('M12 59V60M15 59V60', sand, 1),
    boat(8, 70, 18, white, accent),
    pen('M13 67V63H21V67', ink, 0.8),
  )
}

// ============================================================================
// Tallinn • the Town Hall on its square, the walls and towers of the old town, Kadriorg.
// ============================================================================
function raekoda() {
  const merlons = repeat(13, (i) => box(n(4.4 + i * 3.9), 33.4, 2.2, 3))
  return flat(
    skyPrint(16, 13, 8, 'M0 26H10M30 6H46M36 9H52'),
    gulls(30, 18, 0.75),
    // the steep roof, the battlements, the gothic hall
    solid('M5 34 13 19H49L56 34Z'),
    solid(merlons, sand),
    solid('M4 62V36H56V62Z', sand),
    pen('M4 36.4H56', ink, 0.9),
    solid(repeat(5, (i) => lancet(n(7 + i * 9.2), 47, 2, 7) + lancet(n(9.8 + i * 9.2), 47, 2, 7))),
    pen('M4 49.4H56', brick, 1.2),
    solid(arcade(6, 6, 62, 8.4, 5.6, 10.4, lancet)),
    pen('M4 36V62', ink, 0.9),
    // the octagonal tower and its needle, Old Thomas on top
    solid('M52 62V24H60V62Z', sand),
    pen('M52 24V62M60 24V62M52 36.4H60', ink, 0.8),
    solid('M51 24.6H61V22.4H51Z'),
    solid('M52.6 22.6Q52.6 18 56 17Q59.4 18 59.4 22.6Z', accent),
    solid('M54.8 17.2V13.6H57.2V17.2Z', sand),
    solid('M54.4 13.8Q56 10.2 57.6 13.8Z', accent),
    solid('M55.2 10.6 56 2.4 56.8 10.6Z', accent),
    pen('M56 2.6V0.4', ink, 0.6),
    solid(lancet(54.8, 31, 2.4, 5) + lancet(54.8, 44, 2.4, 6) + lancet(54.8, 58, 2.4, 6)),
    // the houses of the square to the right
    roofHouse(61, 16, 34, 26, 62, brick, ink, white, 4),
    // the square
    solid('M0 62H76V76H0Z'),
    pen('M0 62.6H76', sand, 0.9),
    pen('M4 67H26M34 67H72M10 71.5H40M48 71.5H68', sand, 0.8),
  )
}

function vanalinn() {
  const tower = (x, top) => flat(
    solid(box(x, top, 11, 66 - top), white),
    pen(`M${n(x + 8.6)} ${top + 1}V66`, sand, 1.6),
    pen(`M${x} ${top}V66M${x + 11} ${top}V66`, ink, 0.6),
    solid(`M${n(x - 1)} ${n(top + 0.6)}L${n(x + 5.5)} ${n(top - 20)}L${n(x + 12)} ${n(top + 0.6)}Z`, brick),
    pen(`M${n(x - 1)} ${n(top + 0.6)}H${n(x + 12)}M${n(x + 5.5)} ${n(top - 20)}v-2.4`, ink, 0.8),
    solid(box(n(x + 4.7), n(top + 5), 1.6, 3.6) + box(n(x + 4.7), n(top + 15), 1.6, 3.6) + box(n(x + 1.6), n(top + 10), 1.4, 3) + box(n(x + 8), n(top + 10), 1.4, 3)),
  )
  return flat(
    skyPrint(17, 11, 7, 'M0 22H8M32 6H48M38 9H54'),
    gulls(40, 14, 0.7),
    // the sea beyond, a ferry
    solid('M0 30H76V42H0Z', accent),
    pen('M2 34H14M40 38H52M10 40H22', sky, 0.9),
    solid('M20 34H34L33 36H21Z', white),
    solid('M23 34V32.4H31V34Z', white),
    // St Olaf's spire, the roofs of the lower town
    solid('M58 52V22H66V52Z', sand),
    solid('M57.4 22.4 62 0 66.6 22.4Z', accent),
    pen('M58 22.4H66M58 34H66', ink, 0.9),
    solid(lancet(60.6, 32, 2.8, 7)),
    solid('M0 52V44L6 40L12 44H16L22 38L28 44H34L40 40L46 44H52L58 41V52ZM66 52V44L71 40L76 43V52Z', brick),
    solid('M20 44V30H24V44Z', dusk),
    solid('M19.4 30.4 22 20 24.6 30.4Z', dusk),
    // the town wall and its covered walk
    solid('M0 66V52H76V66Z', sand),
    solid('M-1 52.6 1.4 49H74.6L77 52.6Z', brick),
    pen('M0 52.6H76', ink, 0.8),
    solid(repeat(9, (i) => box(n(3 + i * 8.6), 57, 1.4, 3))),
    // the towers on it
    tower(5, 36),
    tower(28, 30),
    tower(49, 40),
    // the green below the walls
    solid('M0 66H76V76H0Z', accent),
    solid('M14 76Q24 70 40 68.4T76 66.6V69Q56 70 44 72T22 76Z', sand),
    tree(66, 76, 4, dusk),
  )
}

function kadriorg() {
  return flat(
    skyPrint(61, 12, 8, 'M0 8H18M4 11H24M38 22H52'),
    gulls(26, 10, 0.75),
    // the park's trees behind
    solid('M0 48V26Q4 20 10 23Q14 18 18 24V48ZM58 48V24Q62 18 68 21Q73 18 76 23V48Z', dusk),
    // the wings
    solid('M3 37 7 31H24V37ZM52 31H69L73 37H52Z'),
    solid('M3 54V37H24V54ZM52 54V37H73V54Z', brick),
    solid(windows(3, 6, 40, 6, 2.6, 5) + windows(3, 55, 40, 6, 2.6, 5) + windows(3, 6, 47, 6, 2.6, 5) + windows(3, 55, 47, 6, 2.6, 5), white),
    pen('M3 37.6H24M52 37.6H73', white, 0.9),
    // the palace: the high roof, white pilasters and cornices
    solid('M21.4 30 27.4 17H48.6L54.6 30Z'),
    solid('M32 18V14.4H44V18Z', brick),
    solid(windows(3, 34, 15.2, 3.6, 1.6, 2.2), white),
    solid('M22 54V30H54V54Z', brick),
    pen('M22.6 30V54M29.4 30V54M46.6 30V54M53.4 30V54', white, 1.1),
    pen('M21.4 30.6H54.6M22 42H54', white, 1.1),
    solid(windows(5, 30.6, 33, 3.4, 1.8, 6.6) + windows(2, 24.6, 33, 0, 2.4, 6.6) + windows(1, 49.2, 33, 0, 2.4, 6.6) + windows(2, 24.6, 45, 0, 2.4, 6.6) + windows(1, 49.2, 45, 0, 2.4, 6.6), white),
    solid(arch(35.6, 54, 4.8, 9), ink),
    solid(windows(2, 31, 45, 11.6, 2.4, 6.6), white),
    // the flower garden and its fountain
    solid('M0 54H76V76H0Z', accent),
    solid('M38 56Q76 58 76 70V76H0V70Q0 58 38 56Z', sand),
    solid('M38 59Q66 61 68 68Q66 74 38 75Q10 74 8 68Q10 61 38 59Z', accent),
    solid('M38 62.4Q54 63.4 55 67.4Q54 71.4 38 72Q22 71.4 21 67.4Q22 63.4 38 62.4Z', sky),
    solid(repeat(7, (i) => circle(n(13 + i * 8.3), n(i % 2 ? 61.4 : 60.6), 1)), brick),
    solid(repeat(6, (i) => circle(n(17 + i * 8.4), 73, 1)), sun),
    pen('M38 67.4V58.4M38 60.4Q35 61 33.6 66M38 60.4Q41 61 42.4 66', white, 0.9),
  )
}

// ============================================================================
// Bratislava • the castle over the Danube, St Michael's Gate, the Blue Church.
// ============================================================================
function hrad() {
  const tower = (x, top, c = white) => flat(
    solid(box(x, top, 10, 46 - top), c),
    solid(`M${x - 1} ${n(top + 0.6)}L${x + 5} ${top - 10}L${x + 11} ${n(top + 0.6)}Z`, brick),
    solid(windows(2, x + 2.2, top + 4, 3.8, 1.8, 2.8) + windows(2, x + 2.2, top + 11, 3.8, 1.8, 2.8) + windows(2, x + 2.2, top + 18, 3.8, 1.8, 2.8)),
    pen(`M${x} ${n(top + 0.6)}V46M${x + 10} ${n(top + 0.6)}V46`, ink, 0.7),
  )
  return flat(
    skyPrint(64, 12, 7, 'M0 8H16M4 11H22M40 4H56'),
    gulls(40, 10, 0.75),
    // St Martin's spire down at the left
    solid('M1 52V30H6V52Z', dusk),
    solid('M0.6 30.4 3.5 16 6.4 30.4Z', dusk),
    // the hill and its trees
    solid('M0 76V54Q8 50 14 47H62Q68 50 76 54V76Z', dusk),
    solid('M0 60Q3 55 7 57Q10 53 14 55Q17 52 21 54V60ZM56 54Q60 52 63 55Q67 53 70 56Q73 54 76 57V60H56Z', accent),
    // the two far towers behind the roof
    tower(21, 18, white), tower(45, 18, white),
    // the palace block and its roof
    solid('M15 25.4 20.6 18.6H55.4L61 25.4Z', brick),
    solid('M16 47V25H60V47Z', white),
    pen('M15 25.4H61', ink, 0.8),
    solid(windows(6, 22.4, 28.6, 5.6, 2.2, 3.4) + windows(6, 22.4, 35, 5.6, 2.2, 3.4) + windows(6, 22.4, 41.4, 5.6, 2.2, 3.4)),
    tower(10, 22), tower(56, 22),
    // the terraces and the walls under it
    solid('M8 50V46.6H68V50Z', sand),
    pen('M8 46.6H68', ink, 0.8),
    // the Danube
    water(60),
    solid('M0 59H76V61H0Z'),
    pen('M18 64H46M24 67H40', sun, 1.2),
    solid('M42 70H66L63 73.6H45Z', white),
    solid('M46 70V67H60L62 70Z', sand),
    solid(windows(4, 47.4, 67.8, 3.4, 1.8, 1.4)),
    pen('M52 67V64.4', ink, 0.9),
  )
}

function michalska() {
  return flat(
    skyPrint(14, 13, 8, 'M0 26H8M42 4H60M50 7H70'),
    gulls(58, 18, 0.75),
    // the houses of Michalská street on either side
    solid('M-1 30 3 23H22V30Z', brick),
    solid('M0 66V30H22V66Z', sun),
    solid(windows(3, 3, 34, 6.4, 2.6, 5) + windows(3, 3, 44, 6.4, 2.6, 5) + windows(3, 3, 54, 6.4, 2.6, 5), white),
    solid('M54 33V26H72L77 33Z', brick),
    solid('M54 66V33H76V66Z', white),
    solid(windows(3, 57, 37, 6.4, 2.6, 5) + windows(3, 57, 47, 6.4, 2.6, 5) + windows(3, 57, 57, 6.4, 2.6, 5)),
    // the tower: one tall shaft over the passage
    solid('M27 66V22H49V66Z', white),
    pen('M27 22V66M49 22V66M27 38H49M27 50H49', ink, 0.8),
    pen('M45.6 22.6V66', sand, 1.6),
    solid(arch(32, 66, 12, 13)),
    solid('M35 66V60.6Q35 57.6 38 57.6Q41 57.6 41 60.6V66Z', dusk),
    solid(arch(34.4, 35, 2.6, 6) + arch(39, 35, 2.6, 6) + arch(36.6, 47.6, 2.8, 5) + box(30, 42, 2, 4) + box(44, 42, 2, 4) + box(30, 28, 2, 4) + box(44, 28, 2, 4)),
    pen('M33.4 26.6H42.6', sand, 1),
    // the balcony and the green copper cap in tiers
    solid('M25.6 22.6H50.4V20.4H25.6Z'),
    pen('M26.6 20.4V17.6M30 20.4V17.6M33.4 20.4V17.6M36.8 20.4V17.6M39.2 20.4V17.6M42.6 20.4V17.6M46 20.4V17.6M49.4 20.4V17.6M26 17.8H50', ink, 0.6),
    solid('M28.4 20.6Q28.4 11.4 38 10Q47.6 11.4 47.6 20.6Z', accent),
    pen('M33.4 20Q33.4 12.6 38 10.4M42.6 20Q42.6 12.6 38 10.4', white, 0.7),
    solid('M35 10.2V6.2H41V10.2Z', white),
    solid('M36.2 9.6V7.2H37.4V9.6ZM38.6 9.6V7.2H39.8V9.6Z'),
    solid('M34.6 6.4Q38 1 41.4 6.4Z', accent),
    pen('M38 1.6V-1', ink, 0.9),
    // the little bridge over the old moat, and the street
    solid('M0 66H76V76H0Z', sand),
    pen('M0 66.4H76', ink, 0.9),
    solid('M22 70V66H30V70ZM46 70V66H54V70Z', white),
    pen('M22 66H30V70H22ZM46 66H54V70H46Z', ink, 0.7),
    pen('M30 70 20 76M46 70 56 76M31 72H45M28 74.6H48', white, 0.8),
  )
}

function modryKostol() {
  const bands = (x0, x1, ys) => ys.map((y) => `M${x0} ${y}H${x1}`).join('')
  return flat(
    skyPrint(62, 12, 7, 'M0 8H16M4 11H22M50 26H76'),
    gulls(30, 8, 0.7),
    tree(70, 64, 6, dusk),
    // the round tower and its blue dome
    solid('M11 62V16H24V62Z', white),
    pen(bands(11, 24, [22, 34, 46, 56]), accent, 1.6),
    pen('M14.4 16V62', sky, 1.2),
    solid('M10 16.6Q10 7 17.5 6Q25 7 25 16.6Z', accent),
    pen('M13 15.4Q13 9 17.5 7M22 15.4Q22 9 17.5 7', white, 0.7),
    pen('M10 16.6H25', ink, 1),
    pen('M17.5 6V2', ink, 0.9),
    disc(17.5, 1.8, 1, sun),
    solid(arch(16.2, 31, 2.6, 6) + arch(16.2, 43, 2.6, 6) + arch(16.2, 53, 2.6, 5)),
    // the front: a round-arched gable, its gold mosaic, the blue bands
    solid('M24 62V34Q24 17 43 17Q62 17 62 34V62Z', white),
    pen('M24.6 34Q24.6 17.6 43 17.6Q61.4 17.6 61.4 34', accent, 1.6),
    solid('M33 34Q33 25 43 25Q53 25 53 34Z', sun),
    pen('M33 34Q33 25 43 25Q53 25 53 34Z', accent, 1),
    pen('M43 25V34M38 26.6 40 34M48 26.6 46 34', white, 0.6),
    pen(bands(24, 62, [36, 46.6]), accent, 1.6),
    solid(arcade(3, 28, 46, 5.2, 3, 7) + arcade(3, 47, 46, 5.2, 3, 7)),
    // the porch: three round arches on short columns
    solid(arcade(3, 31.6, 62, 8, 6, 12)),
    pen('M30 50Q34 47 38.6 50Q43 47 47.4 50Q52 47 56 50', accent, 1.2),
    pen('M24 62V34M62 62V34', ink, 0.8),
    // the lawn and the path
    solid('M0 62H76V76H0Z', accent),
    solid('M36 76 38.6 62H47.4L50 76Z', sand),
    pen('M0 62.4H76', ink, 0.8),
  )
}

// ============================================================================
// Ljubljana • the Triple Bridge before the Franciscan church, the Ljubljanica under the castle, the Dragon Bridge.
// ============================================================================
function tromostovje() {
  const rail = (x0, x1, y) => flat(
    pen(`M${x0} ${y}H${x1}`, ink, 0.8),
    pen(repeat(Math.floor((x1 - x0) / 2.6), (i) => `M${n(x0 + 1.3 + i * 2.6)} ${y}v3`), white, 1.1),
    pen(`M${x0} ${n(y + 3)}H${x1}`, ink, 0.6),
  )
  return flat(
    skyPrint(14, 12, 7, 'M0 22H10M54 4H70M60 7H76'),
    gulls(44, 6, 0.6),
    // the castle up on its hill, far behind
    solid('M48 36Q56 26 66 24Q72 24 76 26V36Z', dusk),
    solid('M58 26V20H70V26Z', dusk),
    solid('M66 20V14H70V20Z', dusk),
    // houses either side of the square
    roofHouse(0, 18, 30, 24, 50, white, brick, ink, 3),
    roofHouse(58, 18, 32, 26, 50, sand, brick, ink, 3),
    // the Franciscan church: pink front, white pilasters, the volutes and its pediment
    solid('M20 50V24H56V50Z', brick),
    solid('M26 24.4Q26 19 30 18V13H46V18Q50 19 50 24.4Z', brick),
    solid('M29 13.4 38 6 47 13.4Z', brick),
    pen('M29 13.4 38 6 47 13.4ZM30 18Q26 19 26 24.4M46 18Q50 19 50 24.4', white, 0.9),
    pen('M38 6V3M36.6 4.2H39.4', ink, 0.8),
    pen('M20 24.4H56M20 36H56M21 24V50M27 24V50M49 24V50M55 24V50M31 13V24M45 13V24', white, 1),
    solid(arch(35.4, 23, 5.2, 8) + arch(22.6, 34, 2.4, 6) + arch(51, 34, 2.4, 6) + arch(22.6, 47, 2.4, 6) + arch(51, 47, 2.4, 6)),
    solid(arch(34.6, 50, 6.8, 11)),
    solid(arch(36, 34, 4, 6), white),
    // the river, the stone bridge and the two footbridges fanning out from it
    water(57),
    pen('M30 70H46M34 73H42M6 68H16M60 68H70', sun, 1.1),
    solid('M12 53H64V63H56Q38 51 20 63H12Z', sand),
    solid('M20 63Q38 51 56 63Z'),
    pen('M12 53H64M12 53V63M64 53V63', ink, 0.8),
    solid('M12 50H64V53H12Z', white),
    rail(12, 64, 46.4),
    solid('M12 50 -4 58V61.4L12 53.4ZM64 50 80 58V61.4L64 53.4Z', white),
    pen(repeat(6, (i) => `M${n(10 - i * 2.6)} ${n(47.4 + i * 1.3)}v3.4M${n(66 + i * 2.6)} ${n(47.4 + i * 1.3)}v3.4`), white, 1.1),
    pen('M12 46.4-4 54.4M12 50-4 58M64 46.4 80 54.4M64 50 80 58M12 53.4-4 61.4M64 53.4 80 61.4', ink, 0.7),
  )
}

function ljubljanica() {
  return flat(
    skyPrint(64, 12, 7, 'M0 8H16M4 11H22M44 26H58'),
    // the castle on its wooded hill
    solid('M12 40Q16 24 30 20Q40 18 50 22Q62 28 64 40Z', dusk),
    solid('M14 40Q14 34 19 34Q21 30 25 32Q28 29 31 32V40ZM46 40V32Q50 29 53 32Q57 30 59 34Q63 34 63 40Z', accent),
    solid('M24 22V17H46V22Z', white),
    solid('M30 17V8H36V17Z', white),
    pen('M29.4 8H36.6M24 17H46M30 8V17M36 8V17', ink, 0.8),
    solid(windows(4, 26, 18.4, 5.4, 1.6, 2) + box(32.2, 10.4, 1.6, 3)),
    solid('M29.4 8.4V6.6H30.8V8.4ZM32.4 8.4V6.6H33.6V8.4ZM35.2 8.4V6.6H36.6V8.4Z'),
    solid('M40 17V12.6L42 10.6 44 12.6V17Z', white),
    // the houses along both banks
    roofHouse(-2, 13, 32, 26, 54, sand, brick, ink, 3),
    roofHouse(11, 10, 36, 31, 54, white, brick, ink, 3),
    roofHouse(21, 7, 40, 36, 52, sun, brick, ink, 2),
    roofHouse(48, 7, 40, 36, 52, white, brick, ink, 2),
    roofHouse(55, 10, 36, 31, 54, brick, ink, white, 3),
    roofHouse(65, 13, 32, 26, 54, white, brick, ink, 3),
    // the river narrowing away under a far bridge
    solid('M28 52H48L76 76H0Z', accent),
    solid('M27 50H49V52.6H27Z', white),
    pen('M27 50H49', ink, 0.8),
    pen('M30 56H46M26 60H38M42 60H52M18 66H32M44 66H60M8 72H26M50 72H70', sky, 0.9),
    // the quays, a café terrace, the willows
    solid('M0 54H28L0 76Z', sand),
    solid('M48 54H76V76Z', sand),
    pen('M28 54 0 76M48 54 76 76', ink, 0.9),
    solid('M6 58Q10 55 14 58ZM14 58Q18 55 22 58Z', brick),
    pen('M10 58V62M18 58V62', ink, 0.7),
    tree(9, 72, 4.6, dusk),
    tree(67, 72, 4.6, dusk),
    // a boat with its awning
    solid('M30 70H46L44 73H32Z', brick),
    solid('M32 70V67H44V70', white),
    pen('M32 67H44M32 67V70M44 67V70', ink, 0.6),
  )
}

function zmajskiMost() {
  const dragon = flat(
    // the tail curling down the plinth
    pen('M20 50Q8 50 7 41Q6.6 34 12 34Q16 34.6 15 39', accent, 2.6),
    pen('M20 50Q8 50 7 41Q6.6 34 12 34Q16 34.6 15 39', ink, 0.6),
    // the wings raised behind the back
    solid('M28 42 16 14Q22 20 24 18Q27 24 30 16Q33 25 37 22L36 40Z', dusk),
    pen('M28 42 16 14M30 40 30 16M34 40 37 22', ink, 0.7),
    // the crest along the back and neck
    solid([[25, 41], [30, 39.6], [35, 38.6], [44.6, 33], [46, 28.6], [47.4, 24.4], [49.4, 20.6]].map(([x, y]) => `M${n(x - 1.4)} ${n(y + 0.6)}L${n(x - 1.2)} ${n(y - 2.6)}L${n(x + 0.8)} ${n(y + 0.4)}Z`).join('')),
    // the body, the neck and the open jaws
    solid('M16 52Q15 44 22 41Q30 38 38 38Q44 37 46 30L48 24Q49 19.4 53 18.4L60 18.6 62 20.6L56.6 21 60.4 23.4 55 23.6Q53 26.4 52.6 30Q51 38 47 44Q45 48 46 52Z', accent),
    pen('M16 52Q15 44 22 41Q30 38 38 38Q44 37 46 30L48 24Q49 19.4 53 18.4L60 18.6 62 20.6L56.6 21 60.4 23.4 55 23.6Q53 26.4 52.6 30Q51 38 47 44Q45 48 46 52', ink, 0.8),
    pen('M49 24.6Q47.6 28 47.8 32M45 40Q38 42 30 42M24 44Q20 46 19.6 50', white, 0.7),
    pen(repeat(6, (i) => `M${n(44.6 + i * 1.6)} ${n(32 - i * 2)}l1.8 0.8`), ink, 0.6),
    disc(54.6, 20.6, 0.8, white),
    // the legs gripping the plinth
    solid('M20 52V46H24L25 52ZM40 52 41 45H45L44.6 52Z', accent),
    pen('M20 52V46M25 52 24 46M40 52 41 45M44.6 52 45 45', ink, 0.7),
  )
  return flat(
    skyPrint(16, 14, 8, 'M0 28H10M38 6H56M48 9H66'),
    gulls(64, 26, 0.75),
    // the town behind the bridge
    solid('M0 58V44L5 40H14V58ZM56 58V42L62 37H70L76 42V58Z', dusk),
    // the bridge's white parapet and its lamps
    solid('M0 58H76V64H0Z', white),
    pen('M0 58H76M0 64H76', ink, 0.8),
    pen(repeat(9, (i) => `M${n(4 + i * 8.6)} 58V64`), sand, 1.4),
    pen('M70 58V40', ink, 1.1),
    disc(70, 38.6, 2, sun),
    pen('M68 41.4H72', ink, 0.8),
    // the plinth and its dragon
    solid('M12 64V52H52V64Z', sand),
    pen('M12 52H52V64H12ZM14 55H50', ink, 0.8),
    dragon,
    // the river under it
    water(64),
    pen('M8 67H24M44 68H62M18 71H34', sun, 1.1),
  )
}

// ============================================================================
// Zagreb • St Mark's and its tiled roof, Dolac market under the cathedral, a licitar heart.
// ============================================================================
function svMarko() {
  // the long roof as a parallelogram, its tiles a lattice of diamonds
  const top = 22, eave = 42
  const left = (y) => n(16 + ((y - top) * 10) / (eave - top))
  const right = (y) => n(60 + ((y - top) * 8) / (eave - top))
  const diamonds = []
  for (let j = 0; j < 4; j++) {
    const y = top + 2.6 + j * 5
    for (let x = left(y) + 2 + (j % 2) * 3; x + 4 < right(y); x += 6) diamonds.push(`M${n(x)} ${n(y + 2)}l2-2 2 2-2 2Z`)
  }
  return flat(
    skyPrint(14, 12, 7, 'M0 24H10M30 6H48M36 9H54'),
    gulls(34, 14, 0.75),
    // the bell tower behind at the right
    solid('M60 62V18H70V62Z', white),
    solid('M59 18.6 65 6 71 18.6Z', accent),
    pen('M59 18.6H71M60 18V62M70 18V62', ink, 0.8),
    pen('M65 6V3', ink, 0.9),
    clock(65, 24, 2.6),
    solid(arch(63.4, 36, 3.2, 6) + arch(63.4, 48, 3.2, 6)),
    // the patterned roof
    solid(`M16 ${top}H60L68 ${eave}H26Z`, brick),
    solid(diamonds.join(''), white),
    pen(`M16 ${top}H60L68 ${eave}H26Z`, ink, 0.9),
    pen(`M${left(32)} 32H${right(32)}`, ink, 0.5),
    // the west gable and its portal
    solid(`M6 62V${eave}L16 ${top}L26 ${eave}V62Z`, white),
    pen(`M6 ${eave}L16 ${top}L26 ${eave}`, ink, 0.9),
    disc(16, 34, 2.6, sun),
    pen(circle(16, 34, 2.6), ink, 0.7),
    solid(lancet(12, 62, 8, 14)),
    solid('M13.4 62V55H18.6V62Z', dusk),
    // the long side: buttresses and windows
    solid(`M26 62V${eave}H68V62Z`, sand),
    pen('M26 42V62M68 42V62', ink, 0.8),
    solid(repeat(3, (i) => box(n(34 + i * 11), 42, 2.6, 20)), white),
    solid(lancet(29, 56, 3, 9) + lancet(40, 56, 3, 9) + lancet(51, 56, 3, 9) + lancet(61.4, 56, 3, 9)),
    // the cobbled square
    solid('M0 62H76V76H0Z'),
    pen('M0 62.6H76', sand, 0.9),
    pen('M4 67H26M34 67H72M10 71.5H40M48 71.5H68', sand, 0.8),
  )
}

function dolac() {
  const umbrella = (x, y, r) => {
    const h = n(r * 0.55)
    const scallops = repeat(4, () => `q${n(-r / 4)} ${n(r * 0.14)} ${n(-r / 2)} 0`)
    return flat(
      pen(`M${x} ${y}V${n(y + r * 0.9)}`, ink, 0.8),
      solid(`M${n(x - r)} ${y}Q${n(x - r)} ${n(y - h)} ${x} ${n(y - h)}Q${n(x + r)} ${n(y - h)} ${n(x + r)} ${y}${scallops}Z`, brick),
      pen(`M${x} ${n(y - h)}V${y}M${n(x - r * 0.5)} ${n(y - h * 0.6)}L${n(x - r * 0.55)} ${y}M${n(x + r * 0.5)} ${n(y - h * 0.6)}L${n(x + r * 0.55)} ${y}`, white, 0.5),
    )
  }
  const spire = (x) => flat(
    solid(box(x - 3, 20, 6, 22), dusk),
    solid(`M${x - 3.4} 20.4L${x} 1L${x + 3.4} 20.4Z`, dusk),
    pen(`M${x} 1V-1M${x - 3} 20.4H${x + 3}`, ink, 0.7),
    solid(lancet(x - 1, 32, 2, 7) + lancet(x - 0.8, 17, 1.6, 4), sky),
  )
  const stall = (x, y) => flat(
    solid(box(x - 7, y, 14, 4), white),
    solid(circle(x - 4.4, y - 0.4, 1.4) + circle(x - 1.4, y - 0.6, 1.4) + circle(x + 1.6, y - 0.4, 1.4), sun),
    solid(circle(x + 4.6, y - 0.6, 1.4) + circle(x - 3, y - 1.6, 1.1), brick),
    solid(circle(x + 0.2, y - 1.8, 1.1), accent),
    pen(`M${x - 7} ${y + 4}H${x + 7}`, ink, 0.8),
  )
  return flat(
    skyPrint(16, 14, 8, 'M0 26H10M28 6H40M64 30H76'),
    gulls(30, 14, 0.7),
    // the cathedral's spires over the market
    spire(52), spire(64),
    solid('M47 42V30L58 24 69 30V42Z', dusk),
    // the houses on the edge of the square
    roofHouse(-1, 16, 36, 30, 50, white, brick, ink, 2),
    roofHouse(15, 14, 38, 33, 50, sun, brick, ink, 2),
    roofHouse(29, 18, 38, 32, 50, sand, brick, ink, 2),
    roofHouse(47, 30, 42, 38, 50, white, brick, ink, 1),
    // the market: rows of red umbrellas, fruit on the stalls
    solid('M0 50H76V76H0Z', sand),
    pen('M0 50.4H76', ink, 0.8),
    umbrella(8, 50, 6), umbrella(22, 50, 6), umbrella(36, 50, 6), umbrella(50, 50, 6), umbrella(64, 50, 6),
    stall(16, 66), stall(38, 66), stall(60, 66),
    umbrella(16, 62, 10), umbrella(38, 62, 10), umbrella(60, 62, 10),
    pen('M4 74H28M34 74H72', brick, 0.8),
  )
}

/** The classic heart curve centred on (x, y), s units to the curve's 16. */
function heartAt(x, y, s, steps = 72) {
  const pts = Array.from({ length: steps }, (_, i) => {
    const t = (i / steps) * 2 * Math.PI
    return [n(x + s * 16 * Math.sin(t) ** 3), n(y - s * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)))]
  })
  return { d: `M${pts.map((p) => p.join(' ')).join('L')}Z`, pts }
}

function licitar() {
  const c = 38
  const big = heartAt(c, 41, 1.32)
  const beads = heartAt(c, 41.6, 1.1, 30).pts.filter((_, i) => i % 15).map(([x, y]) => circle(x, y, 0.85)).join('')
  const flower = (x, y, r, petals = sun) => flat(
    solid([0, 1, 2, 3, 4].map((i) => circle(n(x + r * Math.sin((i * 2 * Math.PI) / 5)), n(y - r * Math.cos((i * 2 * Math.PI) / 5)), n(r * 0.62))).join(''), petals),
    disc(x, y, n(r * 0.5), white),
  )
  return flat(
    skyPrint(64, 11, 6, 'M0 9H14M4 12H20M50 26H76'),
    // the upper town behind: Lotrščak tower, roofs and the cathedral spires
    solid('M0 76V66L5 61L10 66V58H20V64L26 59L32 64H44L50 59L56 64V60L59 52L62 60V64L65 52L68 60V64L72 61L76 64V76Z', dusk),
    solid('M10 58V52.4H20V58ZM9.4 52.6V50.6H11.4V51.6H13.4V50.6H15.4V51.6H17.4V50.6H20.6V52.6Z', dusk),
    // the ribbon it hangs by
    pen('M33.6 0 38 31M42.4 0 38 31', sun, 1.3),
    // the red honey-dough heart, its white icing and the little mirror
    solid(big.d, brick),
    pen(heartAt(c, 41.3, 1.18).d, white, 0.9),
    solid(beads, white),
    solid(sym('M38 31.4Q33.6 27 31 29.6Q30.2 31.8 34 32.6Z', c), accent),
    disc(c, 31.6, 1.4, sun),
    disc(c, 43, 6.2, white),
    disc(c, 43, 5, sky),
    pen('M35.2 41.6Q36 39.4 38.4 39', white, 0.9),
    flower(26.6, 41, 2.4), flower(49.4, 41, 2.4),
    flower(c, 54.2, 2, white),
    solid(sym('M29.6 47.4Q31.6 46.4 33.6 48.6Q31.4 49.4 29.6 47.4ZM27.8 35.2Q29.4 33.6 31.8 34.6Q30.2 36.4 27.8 35.2Z', c), accent),
    pen(sym('M23.6 47.4Q25.4 50.6 29 50.8', c), white, 0.7),
  )
}

// ============================================================================
// Dubrovnik • the walls and Minčeta from the sea, the Stradun, the old port.
// ============================================================================
function zidine() {
  const merlons = (x0, x1, y0, y1) => repeat(Math.floor((x1 - x0) / 3.6), (i) => {
    const x = x0 + 0.6 + i * 3.6
    return box(n(x), n(y0 + ((y1 - y0) * (x - x0)) / (x1 - x0) - 2.2), 1.8, 2.4)
  })
  return flat(
    skyPrint(15, 12, 7, 'M0 24H8M22 6H38M28 9H44'),
    gulls(28, 18, 0.75),
    // Srđ behind the town
    solid('M0 30Q16 22 34 27T76 20V50H0Z', dusk),
    // the town climbing behind the walls: roofs, the dome, the bell tower
    solid('M21.6 38V33H32.4V38Z', sand),
    solid('M21 33.4Q21 25.6 27 24.6Q33 25.6 33 33.4Z', accent),
    pen('M27 24.6V21.6', ink, 0.8),
    solid('M34 44V16H40V44Z', sand),
    solid('M33.4 16.4Q33.4 11 37 10Q40.6 11 40.6 16.4Z', accent),
    pen('M37 10V7.4M34 16.4H40', ink, 0.8),
    clock(37, 21, 1.8),
    solid(arch(35.8, 30, 2.4, 4.4)),
    roofHouse(-1, 12, 42, 36.4, 56, white, brick, ink, 1),
    roofHouse(10, 13, 40, 34.6, 56, sand, brick, ink, 1),
    roofHouse(22, 12, 40, 35, 56, white, brick, ink, 1),
    // the walls climbing to Minčeta
    solid('M0 64V51L46 41V64Z', sand),
    solid(merlons(0, 46, 51, 41)),
    pen('M0 51 46 41', ink, 0.9),
    pen('M0 56.4 46 47', white, 0.8),
    solid(box(10, 56, 1.4, 3) + box(24, 53, 1.4, 3) + box(38, 50, 1.4, 3)),
    // Minčeta: the round tower, its corbelled crown and the turret on it
    solid('M44 64V23H66V64Z', sand),
    pen('M48.6 23V64', white, 1.8),
    pen('M61.6 23V64', brick, 1.1),
    solid('M42 23.4V17H68V23.4Z', sand),
    solid(repeat(7, (i) => `M${n(42.8 + i * 3.6)} 23.4h2.2v1.4q-1.1 1.6-2.2 0Z`)),
    solid(merlons(42, 68, 17, 17)),
    pen('M42 17H68M42 23.4H68', ink, 0.9),
    solid('M48 17V11.4H62V17Z', sand),
    solid(merlons(48, 62, 11.4, 11.4)),
    pen('M48 11.4H62', ink, 0.8),
    solid(box(54.2, 31, 1.6, 4) + box(54.2, 44, 1.6, 4)),
    // the wall running on beyond it
    solid('M66 64V43H76V64Z', sand),
    solid(merlons(66, 76, 43, 43)),
    pen('M66 43H76', ink, 0.9),
    // the rocks, the foam and the Adriatic
    solid('M0 66Q8 61 16 64T34 63T52 65T76 62V68H0Z', dusk),
    water(66),
    pen('M0 66.6Q8 64.6 16 66.6T34 66T52 67T76 65.6', white, 1.1),
    boat(8, 73, 15, white, brick),
    pen('M15 70.6V62.6', ink, 0.8),
    solid('M15.4 63 20.6 70H15.4Z', white),
    pen('M40 70H56M46 73H62', sun, 1.1),
  )
}

function stradun() {
  // the street runs to a vanishing point under the bell tower
  const side = (k) => flat(
    solid(k < 0 ? 'M0 12L32 44V60L0 76Z' : 'M76 12L44 44V60L76 76Z', sand),
    pen(k < 0 ? 'M0 12 32 44M0 76 32 60' : 'M76 12 44 44M76 76 44 60', ink, 0.8),
    pen(k < 0 ? 'M0 10 32 42.4' : 'M76 10 44 42.4', brick, 2.4),
    solid(k < 0
      ? 'M3 22 9 27V35L3 31ZM13 31 18 35V42L13 39ZM21 38.6 24.6 41.6V47L21 45ZM3 45 9 47V53L3 52ZM13 48 18 49.6V54.6L13 54ZM21 50.6 24.6 51.6V55.6L21 55.4Z'
      : 'M73 22 67 27V35L73 31ZM63 31 58 35V42L63 39ZM55 38.6 51.4 41.6V47L55 45ZM73 45 67 47V53L73 52ZM63 48 58 49.6V54.6L63 54ZM55 50.6 51.4 51.6V55.6L55 55.4Z', accent),
    solid(k < 0 ? 'M3 76V66Q3 61 7 60.4Q11 61 11 66V72ZM16 70V64Q16 60.4 19 60Q22 60.4 22 64V67Z' : 'M73 76V66Q73 61 69 60.4Q65 61 65 66V72ZM60 70V64Q60 60.4 57 60Q54 60.4 54 64V67Z'),
  )
  return flat(
    solid('M0 0H76V76H0Z', sky),
    disc(58, 9, 6),
    pen('M0 6H16M4 9H22', white, 0.85),
    // the bell tower at the end of the street
    solid('M33 60V20H43V60Z', sand),
    pen('M33 20V60M43 20V60M33 30H43', ink, 0.8),
    clock(38, 25, 3.4),
    solid('M33.6 20.4V14H42.4V20.4Z', white),
    solid(arch(35, 20, 2.4, 4.6) + arch(38.6, 20, 2.4, 4.6)),
    solid('M33 14.4Q33 8.4 38 7.6Q43 8.4 43 14.4Z', accent),
    pen('M32.6 14.4H43.4M38 7.6V4.6', ink, 0.9),
    solid(arch(35.4, 50, 5.2, 9)),
    side(-1),
    side(1),
    // the polished limestone
    solid('M32 60H44L76 76H0Z', white),
    pen('M38 60V76M35 60 26 76M41 60 50 76M32 63H44M28 67H48M22 71.4H54', sand, 0.8),
    pen('M30 74H36M42 70H46', sun, 0.9),
  )
}

function staraLuka() {
  return flat(
    skyPrint(60, 12, 7, 'M0 8H18M4 11H24M40 22H54'),
    gulls(26, 14, 0.75),
    // Srđ above the town, the roofs and the bell tower
    solid('M0 30Q22 18 44 24T76 20V40H0Z', dusk),
    solid('M14 40V30L19 26L24 30V40ZM26 40V31L32 27L38 31V40ZM52 40V30L58 26L64 30V40Z', brick),
    solid('M40 40V18H46V40Z', sand),
    solid('M39.6 18.4Q39.6 13 43 12Q46.4 13 46.4 18.4Z', accent),
    pen('M43 12V9', ink, 0.8),
    clock(43, 23, 1.8),
    // St John's fortress at the harbour mouth
    solid('M0 56V28H14V56Z', sand),
    solid(repeat(4, (i) => box(n(0.6 + i * 3.6), 26, 1.8, 2))),
    pen('M0 28H14', ink, 0.9),
    solid(box(5.6, 34, 1.6, 4) + box(5.6, 44, 1.6, 4)),
    // the harbour wall and the arsenal's arches
    solid('M14 56V38H76V56Z', sand),
    pen('M14 38H76', ink, 0.9),
    solid(repeat(14, (i) => box(n(14.8 + i * 4.4), 36, 2.2, 2))),
    solid(arcade(3, 20, 56, 14, 10, 12)),
    solid(windows(3, 66, 42, 3.6, 1.6, 3)),
    pen('M14 44H18M30 44H34M44 44H48M58 44H76', white, 0.8),
    // the water, the moored boats
    solid('M0 56H76V58H0Z'),
    water(58),
    pen('M22 61H32M36 61H46M50 61H60', sun, 1),
    boat(4, 68, 18, white, brick),
    boat(28, 72, 20, white, accent),
    boat(54, 67, 16, sand, brick),
    pen('M62 64V54M38 69V58', ink, 0.8),
    solid('M62 55 67 62H62Z', brick),
    solid('M38 58.6 44 67H38Z', white),
  )
}

// ============================================================================
// Plates (200 x 140)
// ============================================================================

// Warsaw: the Royal Castle, its clock tower and the Władysław tower at the corner.
// The wings mirror each other about the clock tower's axis (x = 109); the
// Władysław tower at the left end brings the whole front to the plate's centre.
function zamekPlate() {
  const c = 109
  const dormers = [51, 67, 83].map((x) => `M${n(x - 3.5)} 66l3.5-6 3.5 6`).join('')
  return [
    // the wings, their hipped roof, dormers and two floors of windows
    ...both([
      line('M39 120V68L47 56H95M39 68H95'),
      line(dormers, 1.2),
      line(panes(4, 46.5, 76, 12, 5, 10) + panes(4, 46.5, 98, 12, 5, 10), 1.1),
      line('M39 92H95', 1.15),
    ], c),
    // the clock tower and its helm
    line('M95 120V40H123V120M93 40H125'),
    line(sym('M95 40Q96 24 109 21', c), 1.6),
    line(sym('M103 21V13H109M102 13Q104 6 109 3.4', c) + 'M109 3.4V0.8', 1.45),
    line(circle(c, 54, 7.5) + 'M109 49V54L113 56', 1.35),
    line(opening(103.5, 86, 11, 16) + opening(100, 120, 18, 20) + 'M95 68H123M95 94H123', 1.3),
    // the Władysław tower and its needle
    line('M21 120V48H39V120M19 48H41'),
    line(sym('M21 48Q21 36 30 33M26 33V27H30M27 27 30 12', 30), 1.45),
    line(opening(26.5, 70, 7, 12) + opening(26.5, 100, 7, 12), 1.2),
    ground(120),
  ]
}

// Gdańsk: the Crane between its two brick towers, the timber housing and its roof,
// drawn on one side and mirrored about the plate's axis.
function zurawPlate() {
  const house = (x, w, top) => [
    line(`M${x} 108V${top + 12}h${n(w * 0.2)}v-4h${n(w * 0.2)}v-4h${n(w * 0.2)}v4h${n(w * 0.2)}v4h${n(w * 0.2)}V108`, 1.5),
    line(panes(2, n(x + w * 0.22), top + 18, n(w * 0.36), n(w * 0.2), 7) + panes(2, n(x + w * 0.22), top + 32, n(w * 0.36), n(w * 0.2), 7) + panes(2, n(x + w * 0.22), top + 46, n(w * 0.36), n(w * 0.2), 7), 1.1),
  ]
  return [
    ...both([
      ...house(4, 22, 40), ...house(26, 20, 48),
      // the brick tower under its low roof, its slits
      line('M46 108V56H76M44 56 61 43 76 54.47'),
      line('M46 74H76M46 92H76' + panes(1, 59, 61, 0, 4, 8) + panes(1, 59, 79, 0, 4, 8) + panes(1, 59, 96, 0, 4, 8), 1.15),
      // the timber housing, its boards and the steep roof
      line('M76 90V36M70 36H100L70 36 100 3'),
      line('M82 38V88M88 38V88M94 62V88', 1),
      line('M76 90H100', 1.5),
    ]),
    // the hoist door, the rope and its hook
    line(panes(1, 90, 42, 0, 20, 18) + 'M100 44V80M100 80q-4 0-4 3.5t4 3.5', 1.3),
    // the gate, the quay and the Motława
    line(opening(88, 108, 24, 16), 1.5),
    line('M2 108H198', 1.6),
    river(114),
  ]
}

// Wrocław: the Old Town Hall's east gable, its clock, and the tower behind.
function ratuszPlate() {
  const edge = (x) => n(14 + Math.abs(x - 100) * 1.3)
  const spikes = [64, 76, 88].map((x) => `M${n(x - 2.4)} ${n(edge(x) + 2)}L${x} ${n(edge(x) - 11)}L${n(x + 2.4)} ${n(edge(x) + 2)}`).join('')
  const ribs = [66, 74, 82].map((x) => pointed(x - 2, 70, 4, n(70 - edge(x) - 6))).join('')
  return [
    // the tower and its two lanterns
    line('M20 120V42H40V120M18 42H42'),
    line(bulb(20, 40, 42, 13) + 'M26 29V22H34V29' + bulb(25, 35, 22, 9) + 'M30 13V4', 1.45),
    line(circle(30, 56, 5) + pointed(26, 86, 8, 16) + pointed(26, 112, 8, 16), 1.2),
    // the gable, its pinnacles, ribs and clock, mirrored about the hall's axis
    line(sym('M52 70L100 14', 100)),
    line(sym(spikes, 100) + 'M100 14V4', 1.3),
    line(sym(ribs, 100), 1.1),
    line(circle(100, 46, 10) + circle(100, 46, 6.5), 1.45),
    line('M100 39.5V46L105 49', 1.2),
    // the hall under it and the corner pinnacles
    line('M40 120V70H160V120M38 70H162'),
    line(sym(pointed(52, 112, 14, 32), 100) + pointed(93, 112, 14, 32), 1.4),
    line(sym('M59 84V112', 100) + 'M100 84V112', 1.05),
    line(sym('M44 70V56L47 44L50 56V70', 100), 1.3),
    // a house of the square to the right
    line('M160 120V88H184V120M158 88L172 74L186 88' + pointed(168, 114, 8, 16), 1.3),
    ground(120),
  ]
}

// Vilnius: St Anne's brick front, its three spires and the belfry beside it.
function onosPlate() {
  return [
    // the side towers and their spires
    line('M58 120V46H78V120M122 120V46H142V120'),
    line('M58 46 68 10 78 46M122 46 132 10 142 46M68 10V3M132 10V3', 1.6),
    line('M58 70H78M122 70H142M58 94H78M122 94H142', 1.2),
    line(pointed(64, 64, 8, 14) + pointed(128, 64, 8, 14) + pointed(64, 90, 8, 18) + pointed(128, 90, 8, 18) + pointed(64, 116, 8, 18) + pointed(128, 116, 8, 18), 1.15),
    // the screen between them, its ribs and the central needle
    line('M78 120V66L100 26L122 66V120'),
    line('M96 32 100 2 104 32', 1.5),
    line(pointed(86, 66, 5, 14) + pointed(93, 66, 5, 24) + pointed(102, 66, 5, 24) + pointed(109, 66, 5, 14), 1.15),
    line('M78 70H122', 1.3),
    line(pointed(82, 104, 6, 26) + pointed(112, 104, 6, 26), 1.15),
    line('M90 120V102Q90 92 100 84Q110 92 110 102V120', 1.45),
    // the belfry to the right
    line('M160 120V64H184V120M158 64H186M158 64 172 34 186 64'),
    line(pointed(167, 86, 10, 16) + pointed(167, 110, 10, 14), 1.2),
    // a tree to the left
    line('M26 120V96M26 100Q10 100 12 84Q8 70 22 66Q30 56 40 66Q50 72 44 86Q46 100 26 100', 1.4),
    ground(120),
  ]
}

// Riga: the House of the Blackheads' tiered gable and clock, the Schwab House
// beside it; each front symmetric about its own axis, the pair centred.
function melngalvjiPlate() {
  const pins = [[36, 66], [48, 52], [60, 40]].map(([x, y]) => `M${x} ${y}V${y - 8}`).join('')
  const schwab = 'M126 120V62H132V52H138V42H144V32H150V24H152'
  return shift([
    // the Blackheads: four tiers of gable over the front
    line('M34 120V66H126V120M32 66H128'),
    line(sym('M36 66Q36 54 48 54V52H80M48 52Q48 42 58 42V40H80M60 40Q60 30 68 30V28H80', 80), 1.6),
    line(sym('M70 28V20L80 10', 80) + 'M80 10V3', 1.5),
    line(sym(pins, 80) + circle(80, 3, 1.6), 1.2),
    line(circle(80, 45, 5.5) + 'M80 42V45L83 47', 1.3),
    line(sym(opening(52, 64, 6, 9) + opening(66, 50, 5, 8), 80) + opening(76, 26, 8, 10), 1.1),
    line(panes(4, 42, 72, 22, 10, 14) + panes(4, 42, 94, 22, 10, 12), 1.15),
    line(opening(74, 120, 12, 14), 1.4),
    // the Schwab House's stepped gable
    line(sym(schwab, 152), 1.6),
    line(panes(3, 134.5, 72, 14, 7, 12) + panes(3, 134.5, 94, 14, 7, 12) + panes(2, 142, 50, 14, 6, 8), 1.1),
  ], -5).concat([ground(120)])
}

// Tallinn: the Town Hall, its arcade and battlements, the tower with Old Thomas.
// The hall is symmetric about x = 85; the tower at its east end; all moved
// so the whole stands in the middle of the plate.
function raekodaPlate() {
  const merlons = repeat(15, (i) => `M${n(22.6 + i * 8.6)} 66v-6h4.4v6`)
  return shift([
    // the hall: arcade, the gothic upper floor, battlements and roof
    line('M20 120V66H150V120M18 66H152'),
    line(merlons, 1.25),
    line(sym('M22 60 34 34H85', 85), 1.6),
    line(openings(8, 25.4, 120, 15.6, 10, 22, pointed), 1.4),
    line('M20 96H150', 1.2),
    line(repeat(7, (i) => pointed(n(30.2 + i * 16.6), 90, 4, 16) + pointed(n(36.2 + i * 16.6), 90, 4, 16)), 1.1),
    // the octagonal tower and its needle
    line('M150 120V40H168V120M147 40H171'),
    line(bulb(150, 168, 40, 11) + 'M155 29V23H163V29' + bulb(155, 163, 23, 7) + 'M159 16L159 4', 1.45),
    line('M150 62H168M150 88H168', 1.2),
    line(pointed(156, 58, 6, 12) + pointed(156, 84, 6, 14) + pointed(156, 114, 6, 16), 1.15),
  ], 5.5).concat([ground(120)])
}

// Bratislava: the castle's four towers on its hill over the Danube.
function hradPlate() {
  const tower = (x, top) => [
    line(`M${x} 96V${top}H${x + 22}V96M${x - 2} ${top}L${x + 11} ${top - 22}L${x + 24} ${top}`, 1.75),
    line(panes(2, x + 5, top + 8, 8, 4, 6) + panes(2, x + 5, top + 22, 8, 4, 6) + panes(2, x + 5, top + 36, 8, 4, 6), 1.1),
  ]
  return [
    // the far towers peeking over the roof
    line('M70 30 81 12 92 30M108 30 119 12 130 30', 1.4),
    // the palace and its roof
    line('M58 44H142M58 44L66 30H134L142 44'),
    line(panes(6, 66, 52, 12.6, 5, 8) + panes(6, 66, 66, 12.6, 5, 8) + panes(6, 66, 80, 12.6, 5, 8), 1.1),
    ...tower(36, 40),
    ...tower(142, 40),
    // the terraces and the hill
    line('M22 104H178M30 96H170', 1.45),
    line('M2 122Q20 112 30 104M170 104Q180 112 198 122', 1.5),
    line('M38 104V112M162 104V112', 1.2),
    river(124),
  ]
}

// Ljubljana: the Franciscan church over the Triple Bridge, front-on: the pink
// front and its houses mirrored about the plate's axis, the bridge level.
function franciskaniPlate() {
  return [
    ...both([
      // the front's lower storey, pilasters, a niche in each side bay
      line('M64 98V60M62 60H100'),
      line('M72 60V98M86 60V98', 1.15),
      line(opening(75.5, 92, 7, 18), 1.2),
      // the upper storey, its volutes, the pediment
      line('M80 60V34M76 34H100M80 34 100 19', 1.5),
      line('M80 40Q80 48 73.4 50Q66 52.4 66 57Q66 60 69 60Q71.6 60 71.6 57.6Q71.6 55.6 69.6 55.6', 1.3),
      // the houses either side
      line('M8 98V54L16 44H64M8 54H64', 1.45),
      line(panes(3, 17, 62, 16, 6, 10) + panes(3, 17, 80, 16, 6, 10), 1.1),
      // a lamp post on the parapet
      line('M28 98V80M25 80H31' + circle(28, 76.6, 3), 1.2),
    ]),
    line(opening(92, 56, 16, 18) + opening(90, 98, 20, 26), 1.3),
    line('M100 19V9M96.4 12H103.6', 1.35),
    // the bridge: parapet, balusters, the stone arch and the Ljubljanica
    line('M2 98H198M2 108H198', 1.5),
    line(repeat(39, (i) => `M${5 + i * 5} 100v6`), 1),
    line('M54 132Q100 102 146 132', 1.6),
    line('M2 132H54M146 132H198M24 137H76M124 137H176M88 137H112', 1.2),
  ]
}

// Zagreb: St Mark's from the south, front-on: the tiled roof's diamond lattice,
// the portal under its gable, the bell tower at the east end. The nave is
// symmetric about x = 90; the tower brings the whole to the plate's centre.
function markoPlate() {
  const c = 90, x0 = 30, x1 = 150, top = 38, eave = 80
  const slope = 0.9, pitch = 14, m = 3.4
  // two families of diagonals x = c + o +- slope (y - top), cut to the roof inside the margin m
  const cut = (o, s) => {
    const ya = top + m, yb = eave - m
    const y0 = Math.max(ya, top + (s > 0 ? x0 + m - c - o : c + o - x1 + m) / Math.abs(slope))
    const y1 = Math.min(yb, top + (s > 0 ? x1 - m - c - o : c + o - x0 - m) / Math.abs(slope))
    if (y1 - y0 < 4) return ''
    const x = (y) => c + o + s * slope * (y - top)
    return `M${n(x(y0))} ${n(y0)}L${n(x(y1))} ${n(y1)}`
  }
  const lattice = []
  for (let o = -pitch * 8.5; o <= pitch * 8.5; o += pitch) lattice.push(cut(o, 1), cut(o, -1))
  return [
    // the roof: its eave, the west gable's end, the lattice of tiles
    line(`M26 ${eave}H150M${x0} ${eave}V${top}H${x1}`),
    line(lattice.join(''), 1.05),
    // the long south wall: buttresses, windows, the portal under its gable
    line(`M${x0} 120V${eave}`),
    line(sym(`M48 120V84H52V120M68 120V84H72V120` + pointed(37, 112, 6, 20) + pointed(57, 112, 6, 20) + `M77 120V88L75.6 84.6 77 81.6 78.4 84.6 77 88`, c), 1.2),
    line(sym('M78 93 90 82.4', c) + pointed(81, 120, 18, 26), 1.4),
    line(pointed(85, 120, 10, 18), 1.05),
    // the bell tower
    line('M150 120V34H172V120M148 34L161 8L174 34'),
    line(circle(161, 46, 5) + opening(157, 74, 8, 14) + opening(157, 102, 8, 14) + 'M161 8V2', 1.25),
    ground(120),
  ]
}

// Dubrovnik: Minčeta over the walls, front-on: the round tower, its corbelled
// crown and turret, the walls level either side with a tower at each end, the
// town's roofs, the cathedral dome and the bell tower over them, the sea below.
function zidinePlate() {
  const merlons = (x0, count, pitch, y) => repeat(count, (i) => `M${n(x0 + i * pitch)} ${y}v-5h4.4v5`)
  return [
    ...both([
      // Minčeta: the battered foot, the shaft, the crown, the turret
      line('M70 112L78 94V52M76 94H100M72 50V38H100M72 50H100M88 38V24H100'),
      // the wall running out to a square tower at the end
      line('M26 74H78M8 112V60H26V112', 1.6),
      line(merlons(31, 5, 9, 74) + merlons(9.5, 2, 10.6, 60), 1.2),
      line(panes(1, 15.5, 72, 0, 3, 8) + 'M26 84H78', 1.1),
      // a house over the wall
      line('M30 74V68L37 62L44 68V74', 1.2),
    ]),
    line(repeat(8, (i) => `M${n(73.5 + i * 7)} 50q2 4 4 0`) + merlons(74.3, 6, 9.4, 38) + merlons(90.2, 3, 7.6, 24), 1.2),
    line(panes(1, 98.5, 60, 0, 3, 9) + panes(1, 98.5, 78, 0, 3, 8), 1.1),
    // the cathedral's dome on the left, the bell tower on the right
    line('M48 74V64H60V74M48 64Q48 53 54 51Q60 53 60 64M54 51V46', 1.25),
    line('M140 74V46H150V74M140 46Q140 38 145 36Q150 38 150 46M145 36V31' + opening(142.8, 66, 4.4, 9), 1.25),
    // the rocks and the sea
    line('M2 112H198', 1.6),
    river(118),
  ]
}

export const world07 = [
  {
    id: 'warsaw',
    names: names('Warsaw', 'Варшава', 'Варшава'),
    aliases: ['warszawa', 'варшава', 'varsovie', 'varsovia', 'warschau', 'varšava', 'varsavia', 'varsó', 'varshava', 'varsova'],
    latin: 'WARSZAWA',
    nation: 'POLSKA',
    value: '4,90 zł',
    engraving: { width: 200, height: 140, layers: zamekPlate() },
    stamps: [
      stamp('ZAMEK', names('Royal Castle', 'Королевский замок', 'Королівський замок'), zamek()),
      stamp('STARÓWKA', names('Old Town Market Square', 'Рыночная площадь Старого города', 'Ринкова площа Старого міста'), starowka()),
      stamp('ŁAZIENKI', names('Palace on the Isle', 'Дворец на воде в Лазенках', 'Палац на воді в Лазєнках'), lazienki()),
    ],
  },
  {
    id: 'gdansk',
    names: names('Gdańsk', 'Гданьск', 'Гданськ'),
    aliases: ['gdańsk', 'gdansk', 'гданьск', 'гданськ', 'гданск', 'danzig', 'dantzig', 'danzica'],
    latin: 'GDAŃSK',
    nation: 'POLSKA',
    value: '4,90 zł',
    engraving: { width: 200, height: 140, layers: zurawPlate() },
    stamps: [
      stamp('ŻURAW', names('The Crane on the Motława', 'Журав на Мотлаве', 'Журав на Мотлаві'), zuraw()),
      stamp('DŁUGI TARG', names('Long Market & Neptune', 'Длинный рынок и Нептун', 'Довгий ринок і Нептун'), dlugiTarg()),
      stamp('BURSZTYN', names('Amber on the Baltic shore', 'Янтарь на балтийском берегу', 'Бурштин на балтійському березі'), bursztyn()),
    ],
  },
  {
    id: 'wroclaw',
    names: names('Wrocław', 'Вроцлав', 'Вроцлав'),
    aliases: ['wrocław', 'wroclaw', 'вроцлав', 'breslau', 'vratislav', 'vroclav', 'breslavia'],
    latin: 'WROCŁAW',
    nation: 'POLSKA',
    value: '4,90 zł',
    engraving: { width: 200, height: 140, layers: ratuszPlate() },
    stamps: [
      stamp('RATUSZ', names('Old Town Hall', 'Старая ратуша', 'Стара ратуша'), ratusz()),
      stamp('OSTRÓW TUMSKI', names('Cathedral Island', 'Тумский остров', 'Тумський острів'), ostrowTumski()),
      stamp('HALA STULECIA', names('Centennial Hall', 'Зал Столетия', 'Зала Сторіччя'), halaStulecia()),
    ],
  },
  {
    id: 'vilnius',
    names: names('Vilnius', 'Вильнюс', 'Вільнюс'),
    aliases: ['вильнюс', 'вільнюс', 'wilno', 'vilna', 'wilna', 'вильно', 'вільно', 'vilnyus'],
    latin: 'VILNIUS',
    nation: 'LIETUVA',
    value: '€1,25',
    engraving: { width: 200, height: 140, layers: onosPlate() },
    stamps: [
      stamp('GEDIMINAS', names('Gediminas Tower & balloons', 'Башня Гедимина и воздушные шары', 'Вежа Гедиміна й повітряні кулі'), gediminas()),
      stamp('ŠV. ONOS', names('St Anne’s Church', 'Костёл Святой Анны', 'Костел Святої Анни'), onos()),
      stamp('AUŠROS VARTAI', names('Gate of Dawn', 'Острая брама', 'Гостра брама'), ausrosVartai()),
    ],
  },
  {
    id: 'riga',
    names: names('Riga', 'Рига', 'Рига'),
    aliases: ['rīga', 'рига', 'ryga', 'riia'],
    latin: 'RĪGA',
    nation: 'LATVIJA',
    value: '€1,50',
    engraving: { width: 200, height: 140, layers: melngalvjiPlate() },
    stamps: [
      stamp('MELNGALVJI', names('House of the Blackheads', 'Дом Черноголовых', 'Будинок Чорноголових'), melngalvji()),
      stamp('TRĪS BRĀĻI', names('The Three Brothers', 'Три брата', 'Три брати'), trisBrali()),
      stamp('DAUGAVA', names('Old Riga over the Daugava', 'Старая Рига над Даугавой', 'Стара Рига над Даугавою'), daugava()),
    ],
  },
  {
    id: 'tallinn',
    names: names('Tallinn', 'Таллин', 'Таллінн'),
    aliases: ['таллин', 'таллинн', 'таллінн', 'таллін', 'tallin', 'reval', 'ревель'],
    latin: 'TALLINN',
    nation: 'EESTI',
    value: '€1,95',
    engraving: { width: 200, height: 140, layers: raekodaPlate() },
    stamps: [
      stamp('RAEKODA', names('Town Hall', 'Таллинская ратуша', 'Таллінська ратуша'), raekoda()),
      stamp('VANALINN', names('Old Town walls and towers', 'Стены и башни Старого города', 'Мури й вежі Старого міста'), vanalinn()),
      stamp('KADRIORG', names('Kadriorg Palace', 'Дворец Кадриорг', 'Палац Кадріорг'), kadriorg()),
    ],
  },
  {
    id: 'bratislava',
    names: names('Bratislava', 'Братислава', 'Братислава'),
    aliases: ['братислава', 'pressburg', 'pozsony', 'prešporok', 'presporok', 'bratysława'],
    latin: 'BRATISLAVA',
    nation: 'SLOVENSKO',
    value: '€1,30',
    engraving: { width: 200, height: 140, layers: hradPlate() },
    stamps: [
      stamp('HRAD', names('Bratislava Castle', 'Братиславский град', 'Братиславський град'), hrad()),
      stamp('MICHALSKÁ', names('St Michael’s Gate', 'Михайловские ворота', 'Михайлівська брама'), michalska()),
      stamp('MODRÝ KOSTOL', names('The Blue Church', 'Голубая церковь', 'Блакитний костел'), modryKostol()),
    ],
  },
  {
    id: 'ljubljana',
    names: names('Ljubljana', 'Любляна', 'Любляна'),
    aliases: ['любляна', 'laibach', 'lubiana', 'lublana', 'liubliana', 'lyublyana'],
    latin: 'LJUBLJANA',
    nation: 'SLOVENIJA',
    value: '€1,20',
    engraving: { width: 200, height: 140, layers: franciskaniPlate() },
    stamps: [
      stamp('TROMOSTOVJE', names('Triple Bridge', 'Тройной мост', 'Потрійний міст'), tromostovje()),
      stamp('LJUBLJANICA', names('The Ljubljanica under the castle', 'Любляница под замком', 'Любляниця під замком'), ljubljanica()),
      stamp('ZMAJSKI MOST', names('Dragon Bridge', 'Драконий мост', 'Драконів міст'), zmajskiMost()),
    ],
  },
  {
    id: 'zagreb',
    names: names('Zagreb', 'Загреб', 'Загреб'),
    aliases: ['загреб', 'agram', 'zágráb', 'zagabria'],
    latin: 'ZAGREB',
    nation: 'HRVATSKA',
    value: '€1,30',
    engraving: { width: 200, height: 140, layers: markoPlate() },
    stamps: [
      stamp('SV. MARKO', names('St Mark’s Church', 'Церковь Святого Марка', 'Церква Святого Марка'), svMarko()),
      stamp('DOLAC', names('Dolac market', 'Рынок Долац', 'Ринок Долац'), dolac()),
      stamp('LICITAR', names('Licitar heart', 'Лицитарское сердце', 'Ліцитарське серце'), licitar()),
    ],
  },
  {
    id: 'dubrovnik',
    names: names('Dubrovnik', 'Дубровник', 'Дубровник'),
    aliases: ['дубровник'],
    latin: 'DUBROVNIK',
    nation: 'HRVATSKA',
    value: '€1,30',
    engraving: { width: 200, height: 140, layers: zidinePlate() },
    stamps: [
      stamp('ZIDINE', names('City walls & Minčeta', 'Городские стены и Минчета', 'Міські мури й Мінчета'), zidine()),
      stamp('STRADUN', names('The Stradun', 'Улица Страдун', 'Вулиця Страдун'), stradun()),
      stamp('STARA LUKA', names('Old Port', 'Старая гавань', 'Стара гавань'), staraLuka()),
    ],
  },
]
