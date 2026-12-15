/**
 * World issue, batch 08 (December 2026): Odesa, Kharkiv, Zaporizhzhia,
 * Chernivtsi, Kamianets-Podilskyi, Uzhhorod, Ivano-Frankivsk, Tbilisi,
 * Batumi and Yerevan. Three colour prints a city in the 76 x 76 window and
 * one landmark plate (200 x 140, open line work) for the back. Historic
 * buildings, water and street scenes only: no flags, emblems, war or
 * anything military.
 */
import {
  accent, arcade, arch, box, brick, circle, clock, disc, dusk, flat, gulls, ink, lancet,
  n, names, pen, repeat, row, sand, sky, skyPrint, solid, stamp, sun, water, white, windows,
} from './kit.mjs'

const UA = 'UKRAЇNA'
const GE = 'SAKARTVELO'
const AM = 'HAYASTAN'

// ---- stamp helpers --------------------------------------------------------------
/** A closed polygon through the points. */
const poly = (...pts) => `M${pts.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z`
/** An onion dome standing on the line y, r its half-width at the waist. */
function onion(cx, y, r) {
  return `M${n(cx - r * 0.72)} ${n(y)}C${n(cx - r * 1.3)} ${n(y - r * 0.55)} ${n(cx - r * 1.05)} ${n(y - r * 1.5)} ${n(cx)} ${n(y - r * 2.4)}C${n(cx + r * 1.05)} ${n(y - r * 1.5)} ${n(cx + r * 1.3)} ${n(y - r * 0.55)} ${n(cx + r * 0.72)} ${n(y)}Z`
}
/** A round dome standing on y, from x, w wide and h high. */
const dome = (x, y, w, h) => `M${n(x)} ${n(y)}Q${n(x)} ${n(y - h)} ${n(x + w / 2)} ${n(y - h)}Q${n(x + w)} ${n(y - h)} ${n(x + w)} ${n(y)}Z`
/** A tree's crown: three overlapping rounds about (x, y). */
const crown = (x, y, r) => circle(x, y, r) + circle(n(x - r * 0.72), n(y + r * 0.42), n(r * 0.74)) + circle(n(x + r * 0.72), n(y + r * 0.42), n(r * 0.74))
/** A street lamp standing on y: its post and one white globe. */
const lamp = (x, y, h, s = 1) => flat(pen(`M${n(x)} ${n(y)}V${n(y - h)}`, ink, n(0.9 * s)), disc(n(x), n(y - h - 1.1 * s), n(1.3 * s), white))
/** A round tree on the ground line y. */
const tree = (x, y, r, color = accent) => flat(pen(`M${x} ${y}V${n(y - r * 1.4)}`, ink, n(Math.max(0.9, r * 0.17))), solid(crown(x, n(y - r * 1.9), r), color))
/** Horizontal stripes over a wall, the brickwork of Kharkiv's and Uzhhorod's façades. */
const stripes = (x0, x1, y0, y1, step = 2.4, color = white, w = 0.8) =>
  pen(repeat(Math.max(0, Math.floor((y1 - y0) / step)), (i) => `M${n(x0)} ${n(y0 + step * (i + 0.7))}H${n(x1)}`), color, w)
/** A small diamond tile centred on (x, y). */
const diamond = (x, y, s) => `M${n(x)} ${n(y - s)}l${s} ${s}l${-s} ${s}l${-s} ${-s}Z`
/** A palm on the ground at (x, y): the trunk leaning by lean, a crown of fronds h above. */
function palm(x, y, h, lean = 0, s = 1, color = ink) {
  const tx = n(x + lean), ty = n(y - h)
  const fronds = [[-10, 3.5], [-8.5, -2.5], [-4, -6.5], [2.5, -7], [7.5, -3], [10, 3], [5.5, 7], [-5, 7]]
  return flat(
    pen(`M${x} ${y}Q${n(x + lean * 0.15)} ${n(y - h * 0.55)} ${tx} ${ty}`, color, n(1.5 * s)),
    solid(fronds.map(([dx, dy]) => `M${tx} ${ty}q${n(dx * 0.45 * s)} ${n((dy * 0.3 - 2.6) * s)} ${n(dx * s)} ${n(dy * s)}q${n(-dx * 0.62 * s)} ${n((-dy * 0.4 - 0.6) * s)} ${n(-dx * s)} ${n(-dy * s)}Z`).join(''), color),
  )
}
/** A town house with a carved wooden balcony along its upper floor (old Tbilisi). */
function balconyHouse(x, w, top, base, wall, wood) {
  const posts = repeat(Math.floor(w / 1.8), (i) => `M${n(x - 0.4 + 1.8 * (i + 0.6))} ${n(top + 3.2)}v4.2`)
  return flat(
    solid(box(x, top, w, base - top), wall),
    solid(poly([x - 0.8, top + 0.6], [x + w / 2, top - 2.8], [x + w + 0.8, top + 0.6]), brick),
    solid(box(x - 1, n(top + 2.8), w + 2, 5), wood),
    pen(`${posts}M${n(x - 1)} ${n(top + 5.3)}H${n(x + w + 1)}`, white, 0.5),
    pen(`M${n(x - 1)} ${n(top + 7.8)}H${n(x + w + 1)}`, ink, 0.8),
    solid(windows(Math.max(1, Math.floor(w / 4.6)), n(x + 1.4), n(top + 10.6), 4.6, 2, 3.4)),
  )
}

// ---- plate helpers (strokes only, as engravings.mjs draws them) -----------------
const line = (d, w = 1.75) => ({ d, w })
/** A round-headed opening standing on y, open at the sill. */
const opening = (x, y, w, h) => `M${n(x)} ${n(y)}V${n(y - h + w / 2)}a${n(w / 2)} ${n(w / 2)} 0 0 1 ${n(w)} 0V${n(y)}`
/** A pointed (gothic) opening standing on y. */
const pointed = (x, y, w, h) => `M${n(x)} ${n(y)}V${n(y - h + w * 0.8)}Q${n(x)} ${n(y - h + w * 0.15)} ${n(x + w / 2)} ${n(y - h)}Q${n(x + w)} ${n(y - h + w * 0.15)} ${n(x + w)} ${n(y - h + w * 0.8)}V${n(y)}`
const openings = (count, x, y, pitch, w, h, shape = opening) => row(count, x, pitch, (a) => shape(a, y, w, h))
const panes = (count, x, y, pitch, w, h) => row(count, x, pitch, (a) => box(a, y, w, h))
/** The plate's ground: a long rule and a shorter one under it. */
const ground = (y = 120) => line(`M2 ${y}H198M32 ${y + 6}H168`, 1.25)
/** Water under a quay, the study's broken lines. */
const river = (y = 118) =>
  line(`M3 ${y}H197M17 ${y + 6}H66M91 ${y + 6}H118M147 ${y + 6}H186M54 ${y + 12}H101M123 ${y + 12}H154`, 1.3)
/** An onion dome's outline for the plates, open at its foot. */
const onionLine = (cx, y, r) => onion(cx, y, r).slice(0, -1)
/** A plate tree: round crown and trunk on the line y. */
const plateTree = (x, y, r) => `M${n(x)} ${n(y)}V${n(y - r * 1.2)}M${n(x - r * 0.5)} ${n(y - r * 1.1)}Q${n(x - r * 1.3)} ${n(y - r * 1.2)} ${n(x - r)} ${n(y - r * 2)}Q${n(x - r * 0.9)} ${n(y - r * 3)} ${n(x)} ${n(y - r * 3)}Q${n(x + r * 0.9)} ${n(y - r * 3)} ${n(x + r)} ${n(y - r * 2)}Q${n(x + r * 1.3)} ${n(y - r * 1.2)} ${n(x + r * 0.5)} ${n(y - r * 1.1)}`

// =================================================================================
// Odesa • the Opera under its great roof, the Steps up from the port, the lighthouse on the mole.
function opernyi() {
  const statue = (x, y) => solid(`M${n(x - 1.6)} ${y}v-2.4h.7v-2.3a.9 .9 0 0 1 1.8 0v2.3h.7V${y}Z`)
  return flat(
    skyPrint(62, 12, 8, 'M0 8H22M6 11H28M50 27H76'),
    gulls(5, 20, 0.8),
    // the great roof over the horseshoe, its ribs and round dormers
    solid('M9 35.5Q11 15 38 13Q65 15 67 35.5Z', accent),
    pen('M20 35Q22 21 38 14.6M56 35Q54 21 38 14.6', white, 0.8),
    solid(arch(13.6, 35, 3.4, 4.6) + arch(22, 33.6, 3.4, 4.6) + arch(50.6, 33.6, 3.4, 4.6) + arch(59, 35, 3.4, 4.6), white),
    // the wings: two tiers of arched windows between pilasters
    solid('M5 62V35H71V62Z', sand),
    pen('M4 35.2H72', ink, 1.6),
    pen('M5 47H71', white, 1.1),
    solid(arcade(4, 7.6, 45, 5.4, 2.8, 6.4) + arcade(4, 50.6, 45, 5.4, 2.8, 6.4) + arcade(4, 7.6, 59, 5.4, 2.8, 8.4) + arcade(4, 50.6, 59, 5.4, 2.8, 8.4)),
    pen([6.2, 11.7, 17.1, 22.5, 26.6, 49.4, 54.7, 60.1, 65.5, 69.8].map((x) => `M${x} 36.6V61`).join(''), white, 0.9),
    statue(8, 34.4),
    statue(68, 34.4),
    // the portal: its loggia, the group on the pediment, three doors
    solid('M28 62V30H48V62Z', white),
    solid('M26.5 30.6 38 24.4 49.5 30.6Z', sand),
    pen('M26.5 30.6 38 24.4 49.5 30.6ZM28 49H48', ink, 0.8),
    solid('M34.2 24.8 35.2 21.4H36.6L37.2 19.2A.9 .9 0 0 1 38.8 19.2L39.4 21.4H40.8L41.8 24.8Z'),
    pen('M29.6 31.4V61M46.4 31.4V61', sand, 1.4),
    solid(arch(31.5, 46, 13, 13.4)),
    pen('M31.5 42.6H44.5M34.75 42.6V46M38 42.6V46M41.25 42.6V46', white, 0.7),
    solid(arcade(3, 30.6, 61.4, 5.4, 3.6, 8)),
    // Theatre Square: the steps, lamps and the plane trees at its corners
    solid('M0 62H76V76H0Z'),
    pen('M24 63H52M21 65.4H55', sand, 1),
    pen('M4 71H20M30 73H48M56 71H72', sand, 0.9),
    lamp(17, 69, 11),
    lamp(59, 69, 11),
    tree(1.5, 72, 6.4, dusk),
    tree(74.5, 72, 6.4, dusk),
  )
}

function skhody() {
  const top = 31, bottom = 76
  const left = (y) => n(31 - (y - top) * 0.52)
  const right = (y) => n(45 + (y - top) * 0.52)
  const at = (t) => n(top + (bottom - top) * t ** 1.5)
  const steps = Array.from({ length: 36 }, (_, k) => at((k + 1) / 37))
  const landings = Array.from({ length: 9 }, (_, j) => at((j + 1) / 10))
  const band = (y) => box(left(y), y, n(right(y) - left(y)), n(0.4 + 1.6 * ((y - top) / (bottom - top))))
  const lampAt = (y, side) => {
    const k = 0.5 + (y - top) / (bottom - top)
    return lamp(side < 0 ? n(left(y) - 2.2 * k) : n(right(y) + 2.2 * k), y, n(6 * k), n(0.62 * k))
  }
  return flat(
    skyPrint(60, 12, 7, 'M0 7H20M6 10H24M54 24H76'),
    gulls(20, 5, 0.7),
    // the half-round houses of the boulevard either side of the Duke
    solid('M-1 32V16H30V32ZM46 32V16H77V32Z', sand),
    solid('M-1 16 1 12.6H28L30 16ZM46 16 48 12.6H75L77 16Z', white),
    pen('M-1 16.2H30M46 16.2H77', ink, 1.3),
    pen(row(6, 1.6, 5, (x) => `M${x} 18V31`) + row(6, 49.6, 5, (x) => `M${x} 18V31`), white, 0.9),
    solid(windows(5, 3.1, 19.6, 5, 2.2, 3.6) + windows(5, 3.1, 25.6, 5, 2.2, 3.6) + windows(5, 51.1, 19.6, 5, 2.2, 3.6) + windows(5, 51.1, 25.6, 5, 2.2, 3.6)),
    // the Duke on his pedestal at the head of the stairs
    solid(box(36.1, 24.6, 3.8, 6.4), white),
    pen('M35.6 24.8H40.4', ink, 0.8),
    solid('M36.9 24.6 37.3 19.6 36.5 18.4 37.4 17.3H38.6L39.5 18.4 38.7 19.6 39.1 24.6Z'),
    disc(38, 16.3, 0.95, ink),
    pen('M38.9 18.4 41.2 16.8', ink, 0.6),
    // greenery down the slopes either side
    solid('M-1 32H31L8 76H-1ZM45 32H77V76H68Z', accent),
    solid(crown(3, 40, 5) + crown(15, 36, 3.6) + crown(73, 40, 5) + crown(61, 36, 3.6) + crown(1, 60, 6.4) + crown(75, 60, 6.4), dusk),
    // the flights: treads, landings and the parapets
    solid(poly([31, top], [45, top], [right(bottom), bottom], [left(bottom), bottom]), sand),
    pen(steps.map((y) => `M${left(y)} ${y}H${right(y)}`).join(''), ink, 0.45),
    solid(landings.map(band).join(''), white),
    solid(poly([29.6, top], [31, top], [left(bottom), bottom], [left(bottom) - 4.6, bottom]) + poly([45, top], [46.4, top], [right(bottom) + 4.6, bottom], [right(bottom), bottom]), brick),
    pen(`M31 ${top}L${left(bottom)} ${bottom}M45 ${top}L${right(bottom)} ${bottom}`, ink, 0.8),
    ...[42, 54, 68].flatMap((y) => [...lampAt(y, -1), ...lampAt(y, 1)]),
  )
}

function mayak() {
  return flat(
    skyPrint(18, 24, 10, 'M0 9H24M30 7H50M54 18H76'),
    gulls(32, 14, 0.8),
    gulls(66, 5, 0.6),
    // the city along the far shore, the Opera's roof among it
    solid('M0 46V42H5V39H9V42H15V37H18V42H22V41Q22 35.6 28 35.4Q34 35.6 34 41V42H40V44H46V46Z', dusk),
    water(46),
    pen('M9 49H27M12 52H24M14 55H22M16 58H20', sun, 1.3),
    // the mole running out to the light
    solid('M20 59.5 26 55H76V59.5Z'),
    pen('M26 55.6H76', white, 0.8),
    pen('M32 56.2V59M40 56.2V59M48 56.2V59M64 56.2V59M72 56.2V59', accent, 0.6),
    // the lighthouse: white tower, its gallery and the lit lantern
    solid('M50.6 55.4V51.6H61.4V55.4Z', sand),
    solid('M52.6 51.6 53.8 25H58.2L59.4 51.6Z', white),
    solid('M56.8 25H58.2L59.4 51.6H57.4Z', sand),
    solid(arch(55, 51.6, 2, 4) + box(55.2, 33, 1.6, 2.6) + box(55.2, 41, 1.6, 2.6)),
    solid('M51.8 25H60.2V27H51.8Z'),
    pen('M52.4 25V22.4H59.6V25', ink, 0.6),
    solid('M53.8 22.4V17.4H58.2V22.4Z', sun),
    pen('M55.3 17.4V22.4M56.7 17.4V22.4', ink, 0.6),
    solid('M53.2 17.6Q56 12.4 58.8 17.6Z', brick),
    pen('M56 13V10.4', ink, 0.8),
    // a sail coming home
    solid('M24 66H46L43 70H27Z'),
    solid('M36 65.4V48L45 65.4Z', white),
    solid('M35 65.4V52L27 65.4Z', brick),
    pen('M35.5 66V46.6', ink, 0.9),
    pen('M46 70H62M50 73H70M4 73H22', sky, 1),
  )
}

// Kharkiv • Derzhprom over Freedom Square, the striped Annunciation Cathedral, the Mirror Stream.
function derzhprom() {
  const block = (x, w, top, base = 60) => {
    const rows = []
    for (let y = top + 2.6; y + 1.6 <= base - 2; y += 3.1) rows.push(n(y))
    const mull = Math.floor((w - 2) / 2.3)
    return flat(
      solid(box(x, top, w, base - top), sand),
      solid(rows.map((y) => box(x + 1, y, w - 2, 1.6)).join('')),
      pen(repeat(mull - 1, (i) => `M${n(x + 1 + ((w - 2) * (i + 1)) / mull)} ${top + 2}V${base - 2}`), sand, 0.55),
      pen(`M${x} ${n(top + 0.4)}H${x + w}`, white, 0.9),
      pen(`M${n(x + w - 0.5)} ${top}V${base}`, dusk, 1),
    )
  }
  const bridge = (x, y, h) => flat(solid(box(x, y, 3, h), white), solid(box(x, n(y + h / 2 - 0.8), 3, 1.6)), pen(`M${x} ${y}h3M${x} ${y + h}h3`, ink, 0.6))
  return flat(
    skyPrint(64, 13, 7, 'M0 8H20M4 11H24M44 4H56'),
    gulls(50, 8, 0.7),
    // the mast over the middle block
    pen('M35.4 11.4 38 0 40.6 11.4M36 8.6H40M36.8 5H39.2M35.9 10.6 39.7 7.2M40.1 10.6 36.3 7.2', ink, 0.7),
    // three stepped groups of blocks, the streets passing between under high bridges
    block(0, 7, 40),
    block(7, 12, 30),
    block(22, 8, 22),
    block(46, 8, 22),
    block(30, 16, 11.4),
    block(57, 12, 30),
    block(69, 7, 40),
    bridge(19, 33, 5),
    bridge(54, 33, 5),
    bridge(19, 45, 4),
    bridge(54, 45, 4),
    // Freedom Square in front: the lawns and the long walk
    solid('M0 60H76V63H0Z'),
    solid('M0 63H76V76H0Z', accent),
    solid('M31 63H45L58 76H18Z', sand),
    pen('M30 66H46M28 70H48M26 74H50', white, 0.7),
    pen('M4 66H24M52 66H72M2 71H20M56 71H74', dusk, 0.9),
    lamp(14, 70, 10),
    lamp(62, 70, 10),
  )
}

function blahovishchennia() {
  return flat(
    skyPrint(62, 13, 8, 'M0 26H12M28 6H48M40 9H58'),
    gulls(26, 22, 0.75),
    // the bell tower, tier on tier, striped like the church
    solid(box(9, 36, 14, 23) + box(10.5, 26, 11, 10) + box(12, 18.4, 8, 7.6), brick),
    stripes(9, 23, 36, 59),
    stripes(10.5, 21.5, 26, 36),
    stripes(12, 20, 18.4, 26),
    solid('M12.4 18.6 16 7.4 19.6 18.6Z', accent),
    solid(onion(16, 7.8, 1.5), sun),
    pen('M16 4.2V1.4', ink, 0.8),
    pen('M8.4 36H23.6M9.9 26H22.1M11.4 18.4H20.6', ink, 1.2),
    solid(arch(12.4, 33.6, 2.8, 5.6) + arch(16.8, 33.6, 2.8, 5.6) + arch(14.4, 24.4, 3.2, 4.8) + arch(14.6, 52, 2.8, 8)),
    // the church: striped walls, four gilded domes and the great one on its drum
    solid(box(26, 36, 45, 23), brick),
    stripes(26, 71, 36, 59),
    solid(box(28, 29.4, 6, 6.6) + box(63, 29.4, 6, 6.6), brick),
    solid(onion(31, 29.6, 3.2) + onion(66, 29.6, 3.2), sun),
    pen('M31 22V19.6M66 22V19.6', ink, 0.7),
    solid(box(40.5, 24, 15, 12), brick),
    stripes(40.5, 55.5, 24, 36),
    solid(arcade(3, 42.6, 34.4, 4.4, 2.2, 5.4)),
    solid(onion(48, 24.4, 7.4), accent),
    pen('M44.4 23.8Q42.6 14 48 6.8M51.6 23.8Q53.4 14 48 6.8', white, 0.6),
    solid(onion(48, 8, 1.6), sun),
    pen('M48 4.2V1.2', ink, 0.8),
    pen('M25.4 36H71.6M40 24H56M27.4 29.4H34.6M62.4 29.4H69.6', ink, 1.2),
    solid(arcade(4, 29, 56, 11.2, 3.4, 10) + arcade(4, 32.8, 44, 11.2, 2.4, 5)),
    // the embankment and the river below
    solid('M0 59H76V62H0Z', sand),
    pen('M0 59H76', ink, 1),
    water(62),
    pen('M10 65h12m-9 3h6M30 65h40m-30 3h20', brick, 1.3),
  )
}

function strumin() {
  const pool = 'M14 61a24 5.6 0 1 0 48 0a24 5.6 0 1 0 -48 0Z'
  return flat(
    skyPrint(16, 13, 8, 'M0 24H12M30 6H50M44 9H64'),
    gulls(54, 14, 0.75),
    // the chestnuts round the hollow
    solid(crown(6, 32, 10) + crown(70, 30, 10), accent),
    // the rotunda: dark inside, white columns, its dome
    solid(box(26.6, 24, 22.8, 13)),
    pen(row(6, 28, 4, (x) => `M${x} 24V37`), white, 1.4),
    solid(box(25.4, 21.4, 25.2, 3), white),
    solid('M27 21.6Q27 12 38 11Q49 12 49 21.6Z', accent),
    pen('M32 21Q32 14 38 12', white, 0.7),
    pen('M38 11V7.6', ink, 0.9),
    disc(38, 7, 1.1, sun),
    solid(box(23.6, 37, 28.8, 3), sand),
    pen('M23.6 37H52.4', ink, 0.9),
    // the cascade and the stairs either side
    solid('M24 40H33L30.4 56H16ZM43 40H52L60 56H45.6Z', sand),
    pen('M22.6 44H32.4M21 48H31.8M19.4 52H31.2M43.6 44H53.4M44.2 48H55M44.8 52H56.6', ink, 0.6),
    solid('M33 40H43L45.6 56H30.4Z', sky),
    pen('M32.6 43H43.4M32 46.4H44M31.4 49.8H44.6M30.8 53.2H45.2', white, 1),
    // the lawn, the mirror pool and its jet
    solid('M0 55Q20 53 38 54T76 55V76H0Z', accent),
    solid('M11 61a27 7.2 0 1 0 54 0a27 7.2 0 1 0 -54 0Z', sand),
    solid(pool, sky),
    pen('M24 61H34M42 61H52M30 64H46', white, 0.8),
    pen('M38 60V44.6', white, 1.3),
    pen('M38 45.6Q34 46.6 32.4 53M38 45.6Q42 46.6 43.6 53M38 48.6Q35.6 49.6 35 55M38 48.6Q40.4 49.6 41 55', white, 0.8),
    pen('M8 72Q20 70 30 76M68 72Q56 70 46 76', sand, 1.4),
    tree(3, 70, 6.4, dusk),
    tree(73, 70, 6.4, dusk),
  )
}

// Zaporizhzhia • the arched dam of DniproHES, the arch bridge over Khortytsia's cliffs, a little Zaporozhets.
function dniprohes() {
  // the dam bends away to the left: each bay a little smaller, its foot a little higher
  const bays = []
  for (let x = 56, w = 7.6; x > -4; x -= w, w *= 0.92) bays.push([n(x - w), n(w)])
  const t = (x) => Math.max(0, Math.min(1, x / 56))
  const k = (x) => 0.5 + 0.5 * t(x)
  const foot = (x) => n(44 + 12 * t(x))
  const head = (x) => n(foot(x) - 22 * k(x))
  const deck = (x) => n(head(x) - 5 * k(x))
  const xs = [56, ...bays.map(([x]) => x)]
  const band = (a, b) => `M${xs.map((x) => `${n(x)} ${a(x)}`).join('L')}L${[...xs].reverse().map((x) => `${n(x)} ${b(x)}`).join('L')}Z`
  const mid = (x, w) => n(x + w / 2)
  const bayGap = ([x, w]) => { const c = mid(x, w), ow = n(w * 0.6); return [c, ow] }
  return flat(
    skyPrint(18, 14, 8, 'M0 26H12M32 6H54M42 9H64'),
    gulls(40, 14, 0.75),
    solid('M-1 40Q12 33 26 36T56 30L77 32V50H-1Z', dusk),
    solid('M-1 44 56 56H77V77H-1Z', accent),
    pen('M4 62h12m9 1h9M2 67h17m11 1h14m7-1h14M6 72h12m14-1h10m10 1h18', sky, 0.95),
    // the dam: piers and arches under the deck
    solid(band(deck, foot), sand),
    solid(band(deck, head)),
    pen(`M${xs.map((x) => `${n(x)} ${n(deck(x) + 0.6)}`).join('L')}`, white, 0.5),
    solid(bays.map((b) => { const [c, ow] = bayGap(b); return arch(n(c - ow / 2), foot(c), ow, n(foot(c) - head(c) - 1.6 * k(c))) }).join(''), dusk),
    // the water pouring out of every bay into foam
    solid(bays.map((b) => { const [c, ow] = bayGap(b); return box(n(c - ow / 2), n(foot(c) - 8 * k(c)), ow, n(9.6 * k(c))) }).join(''), white),
    pen(bays.map((b) => { const [c, ow] = bayGap(b); return `M${n(c - ow * 0.2)} ${n(foot(c) - 7 * k(c))}v${n(8 * k(c))}M${n(c + ow * 0.2)} ${n(foot(c) - 7 * k(c))}v${n(8 * k(c))}` }).join(''), sky, 0.5),
    solid(`M-1 ${foot(-1)}L56 ${foot(56)}V${n(foot(56) + 5)}Q46 ${n(foot(46) + 3)} 40 ${n(foot(40) + 5)}T20 ${n(foot(20) + 4)}T-1 ${n(foot(-1) + 2.4)}Z`, white),
    pen('M30 61.6q4-1.6 8 0t8 0M12 55q3-1.2 6 0t6 0M44 65q3-1.2 6 0', white, 0.8),
    // a gantry crane on the deck
    pen(`M30 ${deck(30)}V${n(deck(30) - 9)}M38 ${deck(38)}V${n(deck(38) - 9)}M27.6 ${n(deck(30) - 9)}H40.4`, ink, 1.1),
    solid(box(32.4, n(deck(34) - 8.4), 3.2, 2.6)),
    // the powerhouse at the near end
    solid('M56 58V22H77V58Z', sand),
    pen('M55.4 22.2H77', ink, 1.6),
    solid(windows(4, 58.4, 26, 4.6, 2.4, 22)),
    pen('M56 51H77', white, 1),
    solid('M56 54H77V58H56Z'),
  )
}

function khortytsia() {
  const archY = (x) => { const t = (x - 8) / 60; return n(47 - 2 * t * (1 - t) * 27) }
  return flat(
    skyPrint(54, 28, 12, 'M0 10H24M6 13H30M52 6H76'),
    gulls(18, 20, 0.8),
    solid('M0 42Q16 37 34 40T76 38V48H0Z', dusk),
    water(46),
    pen('M44 50H64M47 53H61M50 56H58', sun, 1.3),
    // the arch bridge over the Old Dnipro
    pen(repeat(13, (i) => { const x = 12.6 + i * 4.2; return `M${n(x)} 34V${archY(x)}` }), ink, 0.8),
    pen('M8 47Q38 20 68 47', ink, 2.2),
    solid('M5 34H10V48H5ZM66 34H71V48H66Z'),
    pen('M0 33.4H76', ink, 2.4),
    pen('M0 31.2H76M4 31.2V33M12 31.2V33M20 31.2V33M28 31.2V33M36 31.2V33M44 31.2V33M52 31.2V33M60 31.2V33M68 31.2V33', ink, 0.5),
    pen('M1 34V46M75 34V46', ink, 1.2),
    // the granite cliffs of the island, grass on their crowns
    solid('M-1 76V50L5 46.6 11 49 16 47.6 22 53.6 27 52.6 32 59.6 38 64 43 76Z'),
    pen('M5 47.4 8 54 4 60M11 49.4 10 56M16.4 48.4 15 55 19 61M22 54.4 21 60M27.4 53.6 26 60 30 67M2 66 8 64 12 70M16 66 20 72M30 70 34 76', accent, 0.8),
    pen('M-1 50.4 5 47.4 11 49.8 16 48.4 22 54.4 27 53.4 32 60.4 38 64.8', sand, 1.1),
    pen('M3 47q1-4 3-6M8 48q0-4 2-6M14 47q1-3 3-5M20 52q1-4 3-5M30 57q1-3 3-4', sand, 0.6),
    // rocks in the river
    solid('M54 70q4-4 9-2 3 1.6 2.6 4H53.6ZM66 64q2-2 4-1 2 1 1.6 2.4H65.6Z'),
    pen('M50 72H68M58 66H74', sky, 0.8),
  )
}

function zaporozhets() {
  return flat(
    skyPrint(64, 12, 7, 'M0 8H18M6 11H24M44 22H56'),
    gulls(46, 8, 0.75),
    // the avenue: a block with its corner tower and spire, and one across the way
    solid('M-1 60V24H30V60Z', sand),
    solid('M22 24V13H31V24Z', sand),
    solid('M21.4 13.4 26.5 2.4 31.6 13.4Z', brick),
    pen('M26.5 2.4V0', ink, 0.8),
    pen('M-1 24.2H31M21.6 13.4H31.4', ink, 1.2),
    solid(windows(5, 1.4, 28, 5, 2.4, 4) + windows(5, 1.4, 35, 5, 2.4, 4) + windows(5, 1.4, 42, 5, 2.4, 4) + windows(5, 1.4, 49, 5, 2.4, 4) + windows(2, 23.8, 16, 3.6, 1.8, 4)),
    pen('M-1 33H30M-1 40H30', white, 0.8),
    solid('M46 60V28H77V60Z', white),
    pen('M45.4 28.2H77', ink, 1.2),
    solid(windows(5, 48.4, 32, 5.6, 2.6, 4.2) + windows(5, 48.4, 39.6, 5.6, 2.6, 4.2) + windows(5, 48.4, 47.2, 5.6, 2.6, 4.2)),
    pen('M38 60V44', ink, 1.4),
    solid(crown(38, 38, 7.4), accent),
    // the pavement and the road
    solid('M0 58H76V61H0Z', sand),
    solid('M0 61H76V76H0Z'),
    pen('M2 74.8h7m5 0h7m5 0h7m5 0h7m5 0h7m5 0h7', sand, 0.9),
    lamp(68, 61, 14),
    // the little humpbacked car
    solid('M12 69.6V63.4Q12 58.6 16.4 57.8L22.2 56.6Q25.6 47.6 34 47H38.6Q46.6 47.4 50.2 55.8L55.6 57.4Q60 58.6 60 63.4V69.6Z', brick),
    solid('M24.4 56.2Q27.4 49.4 33.6 48.8H35.4V56.2ZM37.2 48.8H38.4Q44.4 49.4 47.6 56.2H37.2Z', sky),
    pen('M36.3 56.2V67M12.4 62.8H59.6', white, 0.7),
    pen('M38.6 58.8h2.4M15 59.8h4M14.8 61.4h4.4', ink, 0.7),
    disc(58.2, 60.8, 1.3, white),
    pen('M10.8 66.2h3M58 66.2h3.2', white, 1.3),
    solid('M15.6 69.6a5.4 5.4 0 0 1 10.8 0ZM45.6 69.6a5.4 5.4 0 0 1 10.8 0Z'),
    disc(21, 69.6, 4.4, ink),
    disc(51, 69.6, 4.4, ink),
    disc(21, 69.6, 1.9, white),
    disc(51, 69.6, 1.9, white),
  )
}

// Chernivtsi • the Residence and its tiled roofs, Kobylianska Street, the Ship House at the fork.
function rezydentsiia() {
  const zig = (x0, x1, y, h = 1.8, step = 2.8) => `M${n(x0)} ${n(y)}` + repeat(Math.floor((x1 - x0) / step), () => `l${n(step / 2)} ${-h}l${n(step / 2)} ${h}`)
  const twin = (x, y) => arch(x, y, 1.6, 4.6) + arch(n(x + 2.2), y, 1.6, 4.6)
  const tiles = [[14.6, 31.4, 44.6], [18.4, 30, 46], [22, 28.6, 47.4]].map(([y, x0, x1]) => { const k = Math.floor((x1 - x0) / 3.2), x = x0 + (x1 - x0 - k * 3.2) / 2; return repeat(k, (i) => diamond(n(x + 1.6 + i * 3.2), y, 1.1)) }).join('')
  return flat(
    skyPrint(62, 12, 7, 'M0 8H20M6 11H26M50 27H76'),
    gulls(8, 20, 0.8),
    solid(crown(2, 40, 7) + crown(74, 40, 7), dusk),
    // the wings under their patterned roofs
    solid('M4 62V38H72V62Z', brick),
    solid('M2.6 38.4 9 28H30V38.4ZM73.4 38.4 67 28H46V38.4Z', accent),
    pen(zig(7.4, 29.6, 32.2) + zig(5, 29.6, 36) + zig(46.4, 68.6, 32.2) + zig(46.4, 71, 36), sun, 0.8),
    pen('M3 38.6H30M46 38.6H73', ink, 1.2),
    pen('M4 45H72M4 54H72', white, 1),
    solid([5.6, 12.6, 19.6, 50.2, 57.2, 64.2].map((x) => twin(x, 52.4) + twin(x, 61.4)).join('')),
    // small corner turrets
    solid(box(3, 34, 4, 28) + box(69, 34, 4, 28), brick),
    solid(dome(2.6, 34.4, 4.8, 4.4) + dome(68.6, 34.4, 4.8, 4.4), accent),
    pen('M5 30V27.6M71 30V27.6', ink, 0.8),
    // the gate tower: tiled roof, lantern and gate
    solid(box(29, 24, 18, 38), brick),
    solid('M27.4 24.4 32 11H44L48.6 24.4Z', accent),
    solid(tiles, sun),
    solid(box(35, 7, 6, 4.4), brick),
    solid(dome(34.4, 7.4, 7.2, 4.4), accent),
    pen('M38 3V0.4', ink, 0.8),
    pen('M28.4 24.6H47.6', ink, 1.2),
    pen('M29 31H47M29 45H47', white, 1),
    solid(twin(32.8, 30.2) + twin(38.6, 30.2) + twin(35.7, 41.8)),
    solid(arch(33, 62, 10, 13.6)),
    pen('M32.2 62V53.2a5.8 5.8 0 0 1 11.6 0V62', white, 0.9),
    // the forecourt and the drive up to the gate
    solid('M0 62H76V76H0Z'),
    solid('M33 62H43L52 76H24Z', sand),
    pen('M4 66H24M52 66H72M2 71H22M54 71H74', sand, 0.9),
  )
}

function kobylianska() {
  const V = [38, 40]
  const q = (X, s, Y) => [n(V[0] + (X - V[0]) * s), n(V[1] + (Y - V[1]) * s)]
  const facade = (X, s0, s1, top, wall, frame) => {
    const win = []
    for (let j = 0; j < 2; j++) {
      const a = s0 + ((s1 - s0) * (j + 0.26)) / 2, b = s0 + ((s1 - s0) * (j + 0.74)) / 2
      for (let Y = top + 7; Y + 8 <= 62; Y += 12) win.push(poly(q(X, a, Y), q(X, b, Y), q(X, b, Y + 8), q(X, a, Y + 8)))
      win.push(poly(q(X, a, 64.4), q(X, b, 64.4), q(X, b, 74), q(X, a, 74)))
    }
    return flat(
      solid(poly(q(X, s0, top), q(X, s1, top), q(X, s1, 74), q(X, s0, 74)), wall),
      solid(win.join(''), frame),
      pen(`M${q(X, s0, top).join(' ')}L${q(X, s1, top).join(' ')}`, ink, n(1.6 * s0)),
      pen(`M${q(X, s1, top).join(' ')}L${q(X, s1, 74).join(' ')}`, ink, 0.5),
    )
  }
  const lampOn = (X, s) => { const [x, y] = q(X, s, 74); return lamp(x, y, n(26 * s), n(Math.max(0.45, s))) }
  const far = 0.32
  return flat(
    skyPrint(53, 12, 5, 'M22 6H38M28 9H42M52 22H64'),
    gulls(25, 17, 0.6),
    // the building that closes the street, its dome
    solid(box(22, 30, 32, 22), white),
    solid(box(34.4, 21, 7.2, 9), sand),
    solid(dome(33.6, 21.4, 8.8, 7), accent),
    pen('M38 14.4V11.6M22 30.2H54', ink, 0.8),
    solid(windows(5, 24.4, 34, 5.8, 2, 3.4) + windows(5, 24.4, 41, 5.8, 2, 3.4) + windows(2, 35.8, 24, 2.8, 1.4, 3)),
    // the street, its paving running away
    solid(`${poly(q(-8, 1.05, 74), q(84, 1.05, 74), q(84, far, 74), q(-8, far, 74))}M-1 74H77V77H-1Z`),
    pen([0.36, 0.42, 0.5, 0.6, 0.74, 0.92].map((s) => `M${q(-8, s, 74).join(' ')}L${q(84, s, 74).join(' ')}`).join('') +
      [6, 22, 38, 54, 70].map((X) => `M${q(X, far, 74).join(' ')}L${q(X, 1.05, 74).join(' ')}`).join(''), dusk, 0.5),
    // Viennese fronts down both sides
    facade(-8, 0.42, far, 12, sand, ink),
    facade(-8, 0.55, 0.42, 6, brick, white),
    facade(-8, 0.74, 0.55, 10, white, ink),
    facade(-8, 1.05, 0.74, 3, sand, ink),
    facade(84, 0.44, far, 6, white, ink),
    facade(84, 0.58, 0.44, 12, sand, ink),
    facade(84, 0.78, 0.58, 2, brick, white),
    facade(84, 1.05, 0.78, 8, white, ink),
    lampOn(-2, 0.95), lampOn(78, 0.95), lampOn(-2, 0.62), lampOn(78, 0.62), lampOn(-2, 0.45), lampOn(78, 0.45),
  )
}

function korabel() {
  // the left side runs from x 10 (far) to 35 (the prow), the right from 66 to 41
  const L = (u, v) => [n(10 + 25 * u), n((30 - 8 * u) + v * (32 + 12 * u))]
  const R = (u, v) => [n(66 - 25 * u), n((30 - 8 * u) + v * (32 + 12 * u))]
  const sideWins = (P) => [0.1, 0.38, 0.66].flatMap((u0) => [0.12, 0.36, 0.6].map((v0) => poly(P(u0, v0), P(u0 + 0.16, v0), P(u0 + 0.16, v0 + 0.12), P(u0, v0 + 0.12)))).join('')
  const floors = (P) => [0.31, 0.55, 0.79].map((v) => `M${P(0, v).join(' ')}L${P(1, v).join(' ')}`).join('')
  return flat(
    skyPrint(14, 15, 8, 'M0 27H10M26 6H50M52 20H76'),
    gulls(56, 10, 0.75),
    solid('M0 60V38H8V33H14V60ZM62 60V34H68V39H77V60Z', dusk),
    // the two sides running back from the prow
    solid(poly(L(0, 0), L(1, 0), L(1, 1), L(0, 1)), sand),
    solid(poly(R(0, 0), R(1, 0), R(1, 1), R(0, 1)), white),
    pen(`M${L(0, 0).join(' ')}L${L(1, 0).join(' ')}M${R(0, 0).join(' ')}L${R(1, 0).join(' ')}`, brick, 2),
    pen(floors(L) + floors(R), white, 0.7),
    pen(floors(R), sand, 0.7),
    solid(sideWins(L) + sideWins(R)),
    // the prow: rounded bay, balconies like decks, the bridge on the roof with its mast
    solid('M34 66V21Q38 18.6 42 21V66Z', white),
    solid('M38.8 21V66H42V21Q40.6 19.8 38.8 19.6Z', sand),
    pen('M33.4 21.4Q38 18.4 42.6 21.4', brick, 1.8),
    solid(circle(38, 26.6, 1.5) + circle(38, 37.6, 1.5) + circle(38, 48.6, 1.5) + arch(36.2, 66, 3.6, 7)),
    pen('M32.6 31.6H43.4M32.6 42.6H43.4M32.6 53.6H43.4', ink, 1.2),
    pen('M33 30.2V31.6M35 30.2V31.6M37 30.2V31.6M39 30.2V31.6M41 30.2V31.6M43 30.2V31.6M33 41.2V42.6M35 41.2V42.6M37 41.2V42.6M39 41.2V42.6M41 41.2V42.6M43 41.2V42.6M33 52.2V53.6M35 52.2V53.6M37 52.2V53.6M39 52.2V53.6M41 52.2V53.6M43 52.2V53.6', ink, 0.5),
    pen('M32.8 30.2H43.2M32.8 41.2H43.2M32.8 52.2H43.2', ink, 0.6),
    solid(box(35.4, 13.6, 5.2, 6.4), white),
    pen('M35.4 13.6h5.2v6.4h-5.2Z', ink, 0.6),
    solid(box(36.4, 15.4, 3.2, 2.4)),
    solid(dome(35, 14, 6, 3.6), accent),
    pen('M38 10.4V1.6M38 3.6 34.6 10.2M38 3.6 41.4 10.2', ink, 0.6),
    solid(box(36.6, 4.8, 2.8, 1.6)),
    // the two streets parting round the bow
    solid('M-1 60H10L35 66H41L66 60H77V77H-1Z'),
    solid('M34 66H42L47 77H29Z', sand),
    pen('M30 70Q34 68 35 66M46 70Q42 68 41 66M26 74Q32 71 33.6 68M50 74Q44 71 42.4 68', white, 0.8),
    pen('M4 68H22M54 68H72M2 73H18M58 73H74', sand, 0.8),
  )
}

// Kamianets-Podilskyi • the Old Fortress over the Smotrych, balloons above the canyon, the minaret with the Virgin.
function fortetsia() {
  const tower = (x, w, top, cone, base = 52) => flat(
    solid(box(x, top, w, base - top), white),
    solid(box(n(x + w * 0.64), top, n(w * 0.36), base - top), sand),
    solid(poly([x - w * 0.14, top + 0.8], [x + w / 2, top - cone], [x + w * 1.14, top + 0.8]), brick),
    solid(poly([x + w / 2, top - cone], [x + w * 1.14, top + 0.8], [x + w * 0.64, top + 0.8]), ink),
    pen(`M${n(x + w / 2)} ${n(top - cone)}v-2.2`, ink, 0.8),
    solid(box(n(x + w * 0.3), n(top + 4), 1.2, 3) + box(n(x + w * 0.3), n(top + 12), 1.2, 3)),
  )
  return flat(
    skyPrint(14, 13, 8, 'M0 24H8M24 6H44M34 9H52'),
    gulls(66, 14, 0.75),
    solid('M0 44Q10 40 20 42L34 40 50 42 64 38 76 40V60H0Z', dusk),
    water(66),
    // the rock under the walls, its ledges and green
    solid('M-1 77V52L8 50 20 52 34 51 50 53 58 56 60 77Z', brick),
    pen('M2 58q8-2 14 0t14 0 12 1M4 64q8-2 14 0t16 0 10 2M6 70q10-2 20 0t18 1', ink, 0.6),
    solid(crown(10, 72, 4) + crown(40, 70, 4.6), accent),
    // the curtain wall and its covered gallery
    solid('M3 52V41H58V52Z', white),
    solid('M2 41.4 4 38.6H57L59 41.4Z', brick),
    solid(windows(9, 5, 45, 6, 1.2, 2.4)),
    tower(6, 8, 33, 12),
    tower(20, 10, 28, 14),
    tower(38, 12, 21, 16),
    tower(52, 8, 31, 9),
    solid(arch(54.4, 52, 3.2, 6)),
    // the bridge across the gorge to the town
    solid('M56 51H77V66H56Z', sand),
    solid(arch(58.6, 66, 6, 11) + arch(68.4, 66, 6, 11), dusk),
    pen('M56 51H77', ink, 1.2),
    pen('M56 49.4H77M58 49.4V51M62 49.4V51M66 49.4V51M70 49.4V51M74 49.4V51', ink, 0.6),
  )
}

function smotrych() {
  const balloon = (x, y, r, body, stripe) => flat(
    solid(`M${n(x - r)} ${y}a${r} ${r} 0 0 1 ${n(2 * r)} 0Q${n(x + r)} ${n(y + r * 0.7)} ${n(x + r * 0.28)} ${n(y + r * 1.25)}H${n(x - r * 0.28)}Q${n(x - r)} ${n(y + r * 0.7)} ${n(x - r)} ${y}Z`, body),
    pen(`M${x} ${n(y - r)}V${n(y + r * 1.25)}M${n(x - r * 0.08)} ${n(y - r)}Q${n(x - r * 0.95)} ${n(y + r * 0.1)} ${n(x - r * 0.28)} ${n(y + r * 1.25)}M${n(x + r * 0.08)} ${n(y - r)}Q${n(x + r * 0.95)} ${n(y + r * 0.1)} ${n(x + r * 0.28)} ${n(y + r * 1.25)}`, stripe, n(r * 0.16)),
    pen(`M${n(x - r * 0.28)} ${n(y + r * 1.25)}L${n(x - r * 0.2)} ${n(y + r * 1.6)}M${n(x + r * 0.28)} ${n(y + r * 1.25)}L${n(x + r * 0.2)} ${n(y + r * 1.6)}`, ink, n(Math.max(0.4, r * 0.07))),
    solid(box(n(x - r * 0.22), n(y + r * 1.6), n(r * 0.44), n(r * 0.34))),
  )
  return flat(
    skyPrint(40, 11, 6, 'M0 30H12M50 6H66M56 9H74'),
    solid('M0 40Q20 34 38 38T76 36V60H0Z', dusk),
    // the old town on both rims: the minaret, roofs, a church dome
    solid('M-1 34.6V29H3V26.6H12V30H16V34.6ZM58 39V34H62V31H71V33.6H77V39Z', white),
    solid('M-1 29.4 1 27.6 3 29.4ZM3 27 7.5 24 12 27ZM12 30.4 14 28.6 16 30.4ZM58 34.4 60 32.6 62 34.4ZM71 34 74 31.6 77 34Z', brick),
    solid(dome(62.4, 31.4, 8.6, 5.6), accent),
    pen('M66.7 25.8V23.4', ink, 0.8),
    solid(windows(3, 1, 31, 4.6, 1.4, 1.8) + windows(3, 60, 35.4, 5.2, 1.4, 1.8)),
    pen('M8.4 27V14.4', white, 1.5),
    pen('M7.2 18H9.6', ink, 0.8),
    disc(8.4, 13.2, 0.8, sun),
    // the canyon walls falling to the river
    solid('M-1 77V34Q8 32 16 34L22 40 26 52 30 62 33 77Z', brick),
    solid('M77 77V36Q66 35 58 40L52 48 48 60 45 77Z', sand),
    solid('M-1 34Q8 32 16 34L18 36.4Q8 35 -1 37ZM77 36Q66 35 58 40L56.6 42.4Q66 37.4 77 38.6Z', accent),
    pen('M2 44q6-2 12 0t8 2M1 52q8-2 14 0t10 3M3 62q8-2 14 0t10 2M4 70q8-1 16 0', ink, 0.6),
    pen('M74 46q-6-2-12 0t-6 2M75 54q-8-2-14 0t-8 3M73 64q-8-2-14 0t-10 2', brick, 0.7),
    solid('M30 77Q32 66 38 64Q46 62 46 56Q46 52 52 48L50 60Q44 68 45 77Z', accent),
    solid('M34 77Q36 70 40 68Q46 66 47 60L48 62Q46 70 42 77Z', sky),
    // balloons over it
    balloon(20, 20, 7, brick, sun),
    balloon(54, 24, 4.8, sun, brick),
    balloon(67, 9, 3, white, accent),
  )
}

function minaret() {
  return flat(
    skyPrint(62, 13, 8, 'M0 8H18M4 11H24M50 27H76'),
    gulls(34, 8, 0.75),
    // the nave, its roof and tall windows
    solid('M38 62V34H72V62Z', white),
    solid('M36.4 34.6 41 25H67L72.6 34.6Z', brick),
    solid(lancet(44, 54, 3.4, 13) + lancet(52.4, 54, 3.4, 13) + lancet(60.8, 54, 3.4, 13)),
    pen('M38 34.6H72M38 57H72', ink, 1),
    // the baroque front with its portal
    solid('M24 62V28Q24 22 31 21L35 15.6 39 21Q46 22 46 28V62Z', sand),
    pen('M24 28Q24 22 31 21L35 15.6 39 21Q46 22 46 28M24 40H46', ink, 0.9),
    solid(arch(30.4, 62, 9.2, 14) + circle(35, 30, 2.6) + lancet(27, 52, 2.4, 7) + lancet(40.6, 52, 2.4, 7)),
    pen('M35 15.6V12.6M33.6 13.8H36.4', ink, 0.8),
    // the minaret, its gallery, the gilded Virgin on top
    solid('M12.6 62 13.6 25H18.4L19.4 62Z', white),
    solid('M16.6 25H18.4L19.4 62H17.4Z', sand),
    solid('M11.4 25H20.6V27.4H11.4Z'),
    pen('M12 25V22.8H20V25M14 22.8V25M16 22.8V25M18 22.8V25', ink, 0.6),
    solid(box(14.3, 14.6, 3.4, 8.2), white),
    solid('M13.8 14.8H18.2V16.2H13.8Z'),
    solid(lancet(15.3, 21, 1.4, 4) + lancet(15.3, 33, 1.4, 4) + lancet(15.3, 45, 1.4, 4)),
    solid('M15.1 14.8 15.6 9.4Q15.4 7.8 16 7.6Q16.6 7.8 16.4 9.4L16.9 14.8Z', sun),
    disc(16, 6.6, 0.9, sun),
    pen(circle(16, 6.6, 1.8), sun, 0.4),
    // the square and lindens
    tree(6, 66, 5.4, accent),
    solid('M0 62H76V76H0Z'),
    pen('M4 66H30M40 68H72M10 72H40', sand, 0.9),
  )
}

// Uzhhorod • the castle on its hill, sakura along the Uzh, the Moorish Philharmonic.
function zamok() {
  return flat(
    skyPrint(62, 12, 7, 'M0 8H20M6 11H26M46 24H60'),
    gulls(8, 20, 0.8),
    solid('M-1 54Q12 46 30 47T77 50V77H-1Z', accent),
    solid(crown(6, 46, 6) + crown(70, 46, 6), dusk),
    // the palace block under its high roof
    solid(box(16, 30, 44, 19), white),
    solid('M14 31 21 19.6H55L62 31Z', brick),
    solid('M25 26.6h3.4l-1.7-3.4ZM36.3 26.6h3.4l-1.7-3.4ZM47.6 26.6h3.4l-1.7-3.4Z', white),
    pen('M14 31H62', ink, 1),
    solid(windows(8, 18.6, 34, 5.2, 2.4, 3.6) + windows(8, 18.6, 41, 5.2, 2.4, 3.6)),
    solid('M58 49V30H60V49Z', sand),
    // the bastions round it
    solid('M3 62 9.6 48H66.4L73 62Z', sand),
    pen('M3 62 9.6 48H66.4L73 62', ink, 0.9),
    pen('M9.6 48 6 55M66.4 48 70 55', ink, 0.6),
    solid('M3 62 6 55H14L18 62ZM73 62 70 55H62L58 62Z', white),
    // the gate and its bridge over the ditch
    solid(box(31, 40, 14, 22), sand),
    solid('M30 40.4 38 34.6 46 40.4Z', brick),
    pen('M31 40.6H45', ink, 1),
    solid(arch(34.6, 61, 6.8, 11) + box(36.4, 44, 3.2, 3.2)),
    solid('M27 61H49V65H27Z', white),
    solid(arch(30, 69, 5, 4) + arch(41, 69, 5, 4), dusk),
    solid('M27 65H49V69H27Z', sand),
    pen('M27 61H49', ink, 0.9),
    solid('M-1 69H77V77H-1Z'),
    pen('M4 72H26M50 72H72M14 75H62', sand, 0.9),
  )
}

function sakura() {
  const bloom = (pts, r) => pts.map(([x, y]) => circle(x, y, r)).join('')
  const left = [[4, 30], [10, 26], [16, 30], [6, 37], [13, 35], [20, 26], [24, 32], [2, 22], [18, 38]]
  const right = [[60, 34], [66, 28], [72, 32], [56, 40], [64, 38], [74, 24], [70, 40], [52, 32]]
  return flat(
    skyPrint(38, 12, 7, 'M0 8H20M48 6H64M54 9H72'),
    gulls(46, 20, 0.7),
    // the old town across the Uzh, the cathedral's two towers on its hill
    solid('M0 46Q14 38 30 40T76 38V52H0Z', dusk),
    solid('M30 46V34H33V30.6L34.5 28.6 36 30.6V34H40V30.6L41.5 28.6 43 30.6V34H46V46Z', dusk),
    water(50),
    // the footbridge across
    pen('M0 55Q38 47 76 55', white, 1.6),
    pen(repeat(15, (i) => { const x = 3 + i * 5, t = x / 76; return `M${x} ${n(55 - 16 * t * (1 - t))}v-2.4` }) + 'M0 52.6Q38 44.6 76 52.6', white, 0.6),
    pen('M18 51V56M58 51V56', white, 1.2),
    pen('M30 60H46M24 64H36M44 64H54', sky, 0.9),
    // the embankment walk
    solid('M0 66H76V76H0Z', sand),
    pen('M0 66H76', ink, 1),
    pen('M6 70H30M40 72H70', brick, 0.8),
    // sakura on the near bank
    pen('M10 76Q12 58 10 44M10 54Q4 46 4 38M11 48Q18 42 20 32M10 44Q12 36 8 28', ink, 1.6),
    pen('M66 76Q64 60 66 48M66 56Q72 48 72 40M65 50Q58 44 56 36M66 48Q64 40 68 32', ink, 1.6),
    solid(crown(12, 30, 9) + crown(65, 36, 9), white),
    solid(bloom(left, 1.4) + bloom(right, 1.4), brick),
    solid(bloom([[8, 32], [14, 28], [20, 34], [0, 30], [62, 32], [70, 36], [58, 36], [68, 30]], 1), sand),
    solid(bloom([[28, 44], [34, 56], [46, 60], [24, 62], [52, 46]], 0.7), white),
  )
}

function filarmoniia() {
  const turret = (x) => flat(
    solid(box(x, 18, 8, 44), brick),
    stripes(x, x + 8, 18, 62, 2.4),
    solid(box(x - 0.6, 16, 9.2, 2.6), white),
    solid(row(4, x - 0.4, 2.4, (a) => box(a, 13.6, 1.4, 2.4)), white),
    solid(onion(x + 4, 13.6, 3), accent),
    pen(`M${x + 4} ${n(13.6 - 7.2)}v-2.4`, ink, 0.8),
    solid(arch(x + 2.8, 30, 2.4, 6) + arch(x + 2.8, 44, 2.4, 6)),
  )
  return flat(
    skyPrint(62, 12, 7, 'M0 8H18M30 6H44M46 24H56'),
    gulls(36, 8, 0.75),
    // the hall between the towers, striped like a synagogue of Vienna's school
    solid(box(22, 25, 32, 37), brick),
    stripes(22, 54, 25, 62, 2.4),
    solid(box(21.4, 23, 33.2, 2.6), white),
    solid(row(8, 22.4, 4, (a) => `M${a} 23l1-2.6 1 2.6Z`), white),
    // the great horseshoe window and the door under it
    solid('M30.4 50V39A8.2 8.2 0 1 1 45.6 39V50Z', white),
    solid('M32.2 49V39.4A6.6 6.6 0 1 1 43.8 39.4V49Z', ink),
    pen('M38 31.6V49M32.4 41H43.6M33.4 36H42.6', sky, 0.6),
    pen(circle(38, 37.2, 2.4), sun, 0.7),
    solid('M33.6 62V57.4A4.4 4.4 0 1 1 42.4 57.4V62Z', white),
    solid('M34.8 62V57.8A3.2 3.2 0 1 1 41.2 57.8V62Z', ink),
    turret(14),
    turret(54),
    solid('M0 62H76V76H0Z'),
    pen('M28 64H48M4 68H26M50 70H72', sand, 0.9),
    tree(4, 70, 5, accent),
    tree(72, 70, 5, accent),
  )
}

// Ivano-Frankivsk • the Ratusha over Rynok Square, the Resurrection Cathedral, the city lake.
function ratusha() {
  const tier = (x, y, w, h, wins, pitch, ww, wh) => flat(
    solid(box(x, y, w, h), white),
    solid(box(n(x + w * 0.72), y, n(w * 0.28), h), sand),
    pen(`M${n(x - 0.6)} ${y}H${n(x + w + 0.6)}`, ink, 1.1),
    solid(windows(wins, n(x + (w - (wins - 1) * pitch - ww) / 2), n(y + (h - wh) / 2), pitch, ww, wh)),
  )
  const house = (x, w, top, wall) => flat(
    solid(box(x, top, w, 64 - top), wall),
    solid(poly([x - 0.6, top + 0.4], [x + w / 2, top - 5], [x + w + 0.6, top + 0.4]), wall === brick ? ink : brick),
    solid(windows(2, n(x + w * 0.2), top + 4, n(w * 0.38), n(w * 0.22), 3.6) + windows(2, n(x + w * 0.2), top + 11, n(w * 0.38), n(w * 0.22), 3.6)),
  )
  return flat(
    skyPrint(61, 13, 8, 'M0 9H22M6 12H26M48 28H76'),
    gulls(9, 20, 0.8),
    // the Rynok houses round the square
    house(-2, 11, 38, brick),
    house(9, 9, 44, sand),
    house(58, 9, 42, sand),
    house(67, 11, 36, brick),
    // the town hall: wide base, setbacks, the clock stage, the lantern and spire
    tier(14, 50, 48, 14, 7, 6.4, 2.6, 6),
    tier(20, 38, 36, 12, 5, 6.4, 2.6, 5.4),
    tier(26, 27, 24, 11, 3, 6.4, 2.6, 5),
    solid(box(31, 15, 14, 12), white),
    solid(box(41, 15, 4, 12), sand),
    pen('M30.4 15H45.6', ink, 1.1),
    clock(38, 21, 3.4),
    solid(box(34, 9.4, 8, 5.6), white),
    solid(arcade(3, 34.9, 14.4, 2.4, 1.4, 3.6)),
    pen('M33.4 9.4H42.6', ink, 1),
    solid(dome(33.8, 9.6, 8.4, 5), accent),
    pen('M38 4.6V0', ink, 0.9),
    solid(arch(35, 64, 6, 9)),
    // the paved square
    solid('M0 64H76V76H0Z'),
    pen('M6 67H30M46 67H70M2 71H24M30 71H46M52 71H74', sand, 0.8),
  )
}

function voskresenskyi() {
  const towerTop = (x) => flat(
    solid(onion(x, 25, 5), accent),
    solid(box(x - 1.6, 13.6, 3.2, 2.8), white),
    solid(onion(x, 13.8, 1.8), accent),
    pen(`M${x} ${n(13.8 - 4.3)}v-2.4M${n(x - 0.9)} ${n(13.8 - 5.6)}h1.8`, ink, 0.7),
  )
  return flat(
    skyPrint(14, 13, 8, 'M0 26H10M28 7H50M52 20H76'),
    gulls(58, 9, 0.75),
    // the dome behind the front
    solid(dome(30, 32, 16, 14), dusk),
    pen('M38 18V15', dusk, 1),
    // the two towers and their baroque helmets
    solid(box(14, 25, 11, 37) + box(51, 25, 11, 37), sand),
    towerTop(19.5),
    towerTop(56.5),
    pen('M13.4 25.2H25.6M50.4 25.2H62.6M14 40H25M51 40H62', ink, 1),
    solid(arch(17.6, 36, 3.8, 7) + arch(54.6, 36, 3.8, 7) + arch(17.6, 52, 3.8, 8) + arch(54.6, 52, 3.8, 8)),
    // the front between them: curling gable, cornices, portal
    solid('M25 62V30Q25 25 31 24.4L38 19 45 24.4Q51 25 51 30V62Z', sand),
    pen('M25 30Q25 25 31 24.4L38 19 45 24.4Q51 25 51 30', ink, 1),
    pen('M25 36H51M25 48H51', white, 1.2),
    pen('M27 37V61M49 37V61', white, 1),
    solid(circle(38, 29.6, 2.6) + arch(31, 46, 4, 8) + arch(41, 46, 4, 8) + arch(33.4, 62, 9.2, 12)),
    pen('M38 19V15.6M36.8 16.6H39.2', ink, 0.8),
    // the steps and square
    solid('M0 62H76V76H0Z'),
    pen('M24 63.4H52M21 65.6H55', sand, 1),
    pen('M4 70H30M44 72H72', sand, 0.9),
  )
}

function ozero() {
  return flat(
    skyPrint(56, 14, 8, 'M0 9H22M6 12H28M40 28H52'),
    gulls(30, 16, 0.8),
    // trees round the far shore, the embankment under them
    solid(crown(16, 34, 6) + crown(31, 32, 7) + crown(46, 35, 6) + crown(62, 32, 7) + crown(76, 35, 6), dusk),
    solid('M-1 38H77V44H-1Z', dusk),
    pen('M-1 43.6H77', white, 1),
    water(44),
    // the island, its trees and the footbridge out to it
    solid('M50 54.6Q57 49.6 68 50Q77 50.6 77 54.6Z', sand),
    pen('M60 51V47M70 51V46', ink, 0.9),
    solid(crown(60, 44, 4) + crown(70, 42, 4.6), dusk),
    pen('M32 60Q42 50 52 54', white, 1.4),
    pen('M35 57.4V55M39 54.4V52M43 52.4V50M47 52V49.6M51 53.4V51M32 57.6Q42 47.6 52 51.6', white, 0.6),
    // the fountain
    pen('M20 60V42', white, 1.4),
    pen('M20 43Q15 45 13 55M20 43Q25 45 27 55M20 47Q17 49 16.4 57M20 47Q23 49 23.6 57', white, 0.8),
    pen('M12 60H28M15 62.6H25', white, 0.9),
    // a swan pedalo
    solid('M38 68Q38 64 44 64H54L56 61Q56 56.6 53 56.6Q50.6 56.6 50.6 59.6L52 61.6V64H48Q42 64 40 68Z', white),
    solid('M36 68H58L56 70.6H38Z'),
    solid('M56 57.2l2.2 .8-2.2.8Z', sun),
    pen('M44 64V66M48 64V66', ink, 0.7),
    // the promenade along the near bank
    solid('M-1 71H77V77H-1Z', sand),
    pen('M-1 71H77', ink, 1),
    pen(repeat(20, (i) => `M${1 + i * 4} 71v-3.4`) + 'M-1 67.6H77', ink, 0.7),
    // a willow over the water
    pen('M5 77Q7 62 11 46', ink, 1.8),
    solid('M-2 30Q10 22 24 32Q27 40 24 56L22 48 20 60 18 48 16 62 14 48 12 60 10 48 8 62 6 48 4 58 2 46 -2 54Z'),
    pen('M2 34V44M6 32V46M10 30V44M14 30V46M18 32V44M22 36V44', dusk, 0.6),
  )
}

// Tbilisi • Narikala's walls above balconied houses, the bath domes and the blue Chreli Abano, Metekhi on its cliff.
function narikala() {
  const ridge = [[0, 48], [14, 43], [28, 34], [42, 26], [56, 21], [76, 18]]
  const yAt = (x) => { for (let i = 1; i < ridge.length; i++) { const [x0, y0] = ridge[i - 1], [x1, y1] = ridge[i]; if (x <= x1) return n(y0 + ((y1 - y0) * (x - x0)) / (x1 - x0)) } return 18 }
  const tower = (x, w, h) => { const y = yAt(x + w / 2); return flat(
    solid(box(x, n(y - h), w, h + 2), sand),
    solid(row(Math.floor(w / 2), x + 0.2, 2, (a) => box(a, n(y - h - 1.6), 1.2, 1.8)), sand),
    solid(box(n(x + w * 0.66), n(y - h), n(w * 0.34), h + 2), white),
    solid(box(n(x + w / 2 - 0.5), n(y - h + 3), 1, 2.6)),
  ) }
  return flat(
    skyPrint(14, 15, 8, 'M0 28H8M26 8H46M38 11H58'),
    gulls(26, 22, 0.75),
    // Sololaki ridge, the wall along it
    solid('M-1 50 14 43 28 34 42 26 56 21 77 18V77H-1Z', dusk),
    pen('M-1 47 14 40 28 31 42 23 56 18 77 15', sand, 2.6),
    pen(repeat(26, (i) => { const x = 1 + i * 3; return `M${x} ${n(yAt(x) - 4.4)}v-1.4` }), sand, 1.2),
    tower(20, 6, 9),
    tower(38, 7, 11),
    tower(60, 7, 10),
    // St Nicholas inside the walls
    solid(box(46, 18.6, 8, 6), white),
    solid(box(48.8, 14, 2.4, 4.6), white),
    solid('M48.4 14.2 50 10.6 51.6 14.2ZM45.4 18.8 47 17H53L54.6 18.8Z', brick),
    // old houses stacked down the slope, carved balconies on every one
    balconyHouse(1, 12, 47, 68, white, accent),
    balconyHouse(14, 11, 43, 68, sand, brick),
    balconyHouse(26, 12, 48, 68, white, accent),
    balconyHouse(39, 11, 45, 68, sand, accent),
    balconyHouse(51, 12, 41, 68, white, brick),
    balconyHouse(64, 12, 46, 68, sand, accent),
    solid('M-1 68H77V77H-1Z'),
    pen('M4 71H30M40 73H72', sand, 0.9),
  )
}

function abanotubani() {
  const bath = (x, y, r) => flat(
    solid(dome(x - r, y, 2 * r, r * 1.05), brick),
    pen(`M${n(x - r * 0.55)} ${n(y - r * 0.6)}Q${x} ${n(y - r * 0.95)} ${n(x + r * 0.55)} ${n(y - r * 0.6)}`, sand, 0.7),
    solid(box(n(x - 1), n(y - r * 1.05 - 1.6), 2, 1.8), brick),
    disc(x, n(y - r * 1.05 - 1.8), 1.2, white),
    pen(`M${x} ${n(y - r * 1.05 - 3.6)}q-1.6-2 0-4 1.6-2 0-4`, white, 0.8),
  )
  const portal = 'M27.4 62V36.6Q27.4 27 38 22Q48.6 27 48.6 36.6V62Z'
  return flat(
    skyPrint(62, 12, 7, 'M0 8H20M6 11H26M48 26H60'),
    // Narikala's towers far up on the ridge
    solid('M-1 30Q20 22 40 18T77 14V40H-1Z', dusk),
    solid('M5 28V21.6H11V27ZM5 21.6v-1.4h1.6v1.4ZM9.4 21.6v-1.4H11v1.4ZM25 22V15.6H31V21ZM25 15.6v-1.4h1.6v1.4ZM29.4 15.6v-1.4H31v1.4Z', accent),
    // the Chreli Abano front: blue tiles, the pointed portal, two slim towers
    solid(box(20, 22, 36, 40), accent),
    pen(repeat(9, (i) => `M${20 + i * 4} 22l8 8M${20 + i * 4} 30l8 8M${20 + i * 4} 38l8 8M${20 + i * 4} 46l8 8M${20 + i * 4} 54l8 8`), sky, 0.45),
    solid(portal, white),
    solid('M29.8 62V37.2Q29.8 30 38 25.6Q46.2 30 46.2 37.2V62Z'),
    solid('M33.2 47V39Q33.2 34.8 38 32.6Q42.8 34.8 42.8 39V47Z', sky),
    pen('M38 32.6V47M33.2 41H42.8', ink, 0.6),
    solid('M34.4 62V54.4Q34.4 51 38 50Q41.6 51 41.6 54.4V62Z', brick),
    solid('M16.8 62V18H21.2V62ZM54.8 62V18H59.2V62Z', white),
    solid('M16.2 18.4 19 12 21.8 18.4ZM54.2 18.4 57 12 59.8 18.4Z', sand),
    pen('M16.4 26H21.6M54.4 26H59.6M19 12V9.6M57 12V9.6', ink, 0.9),
    pen('M20 22H56', ink, 1),
    // the brick domes of the baths, steam over their lanterns
    solid('M-1 64H77V77H-1Z', sand),
    pen('M0 68H76M0 72.6H76M6 64v4M18 64v4M30 68v4.6M44 68v4.6M58 64v4M70 68v4.6', white, 0.6),
    bath(7, 66, 9),
    bath(69, 66, 9),
    bath(52, 71, 5.4),
  )
}

function metekhi() {
  return flat(
    skyPrint(62, 12, 7, 'M0 8H18M28 6H46M46 26H60'),
    gulls(30, 18, 0.75),
    // Narikala across the river
    solid('M36 46Q48 30 60 27Q68 25 77 26V58H36Z', dusk),
    solid('M53 29V22.6H58V28ZM65 27V20.6H70V26.6ZM53 22.6v-1.4h1.4v1.4ZM56.6 22.6v-1.4H58v1.4ZM65 20.6v-1.4h1.4v1.4ZM68.6 20.6v-1.4H70v1.4Z', accent),
    // the cliff and the church on it
    solid('M-1 77V41H32L36 47 37 56 41 63 44 77Z', brick),
    pen('M2 48q8-2 14 0t14 0M2 56q10-2 18 0t14 1M4 64q10-2 18 0t14 1M6 72q10-2 18 0', ink, 0.6),
    solid(box(4, 27, 27, 14), sand),
    solid('M3 27.4 9.6 22.4 16.2 27.4ZM18.8 27.4 25.4 22.4 32 27.4Z', brick),
    solid(box(14.6, 16, 6.8, 11.4), sand),
    solid('M14 16.4 18 8.6 22 16.4Z', accent),
    pen('M18 8.6V6.4', ink, 0.8),
    pen('M3 27.4H32M14.4 16.4H21.6', ink, 0.9),
    solid(lancet(17.4, 25, 1.2, 5) + lancet(8.4, 37, 1.6, 6.4) + lancet(25, 37, 1.6, 6.4) + arch(15.4, 41, 5, 7)),
    solid(box(20, 27.4, 1.4, 13.6), white),
    // balconies hanging over the far bank
    balconyHouse(46, 10, 38, 58, white, accent),
    balconyHouse(57, 9, 34, 58, sand, brick),
    balconyHouse(67, 10, 40, 58, white, accent),
    pen('M44 58H77', ink, 1.4),
    // the Mtkvari below
    solid('M39 58H77V77H44Z', accent),
    pen('M48 62h14m4 0h8M50 67h10m4 0h10M46 72h22', sky, 0.95),
    pen('M50 61h6M60 61h4', brick, 1.2),
  )
}

// Batumi • the old lighthouse on the seafront, the twin-spired cathedral, the Botanical Garden over the sea.
function shukura() {
  return flat(
    skyPrint(20, 26, 10, 'M0 10H24M30 6H48M56 14H76'),
    gulls(34, 12, 0.8),
    // the mountains round the bay
    solid('M-1 46 8 40 16 42 26 34 36 40 44 38 52 44V48H-1Z', dusk),
    water(46),
    pen('M11 49H29M14 52H26M17 55H23', sun, 1.3),
    // the lighthouse on its quay
    solid('M46 60V56H64V60Z', sand),
    solid('M51.6 56 53 24H57L58.4 56Z', white),
    solid('M55.4 24H57L58.4 56H56.4Z', sand),
    solid('M52.8 30H57.2V33.4H52.6ZM52.2 42H57.8V45.4H52Z', brick),
    solid('M50.8 24H59.2V26H50.8Z'),
    pen('M51.4 24V21.6H58.6V24', ink, 0.6),
    solid('M53 21.6V17H57V21.6Z', sun),
    pen('M55 17V21.6', ink, 0.6),
    solid('M52.4 17.2Q55 12.4 57.6 17.2Z', brick),
    pen('M55 13V10.6', ink, 0.8),
    solid(arch(54, 56, 2, 4) + box(54.3, 36.6, 1.4, 2.6) + box(54.3, 48.6, 1.4, 2.6)),
    // pebbles, the boulevard and its palms
    solid('M-1 62Q30 58 77 60V77H-1Z', sand),
    pen('M4 63.4h2M12 62.4h2M22 62h2M34 61.6h2M48 61.8h2M60 62.2h2M70 62.6h2M8 65.4h2M28 64.6h2M44 64.6h2M66 65h2', ink, 0.6),
    solid('M-1 67H77V70H-1Z', white),
    solid('M-1 70H77V77H-1Z'),
    pen('M4 73H30M40 73H72', sand, 0.9),
    palm(8, 70, 34, -2),
    palm(28, 70, 26, 3, 0.8),
    palm(70, 70, 30, -3, 0.9),
    lamp(42, 68, 12),
  )
}

function tadzari() {
  const tower = (x) => flat(
    solid(box(x, 22, 10, 40), sand),
    pen(`M${x} 22V62M${x + 10} 22V62`, brick, 1.2),
    solid(poly([x - 0.6, 22.4], [x + 5, 2], [x + 10.6, 22.4]), accent),
    pen(`M${x + 5} 2V0M${x - 0.6} 22.4H${x + 10.6}`, ink, 0.9),
    solid(lancet(x + 3.4, 34, 3.2, 8) + lancet(x + 3.4, 50, 3.2, 8)),
    solid(poly([x - 1.6, 23], [x - 0.4, 17], [x + 0.8, 23]) + poly([x + 9.2, 23], [x + 10.4, 17], [x + 11.6, 23]), accent),
  )
  return flat(
    skyPrint(62, 30, 7, 'M0 9H22M6 12H28M46 6H76'),
    gulls(34, 8, 0.75),
    // the front between the towers: gable, rose window, portal
    solid('M22 62V30L38 17L54 30V62Z', sand),
    pen('M22 30 38 17 54 30', brick, 1.2),
    disc(38, 31, 5.4, white),
    pen(circle(38, 31, 5.4) + 'M38 25.6V36.4M32.6 31H43.4M34.2 27.2 41.8 34.8M41.8 27.2 34.2 34.8', ink, 0.7),
    disc(38, 31, 1.4, accent),
    pen('M22 40H54', brick, 1.2),
    solid(lancet(32.6, 62, 10.8, 18)),
    pen('M31.4 62V51Q31.4 45 38 42.4Q44.6 45 44.6 51V62', white, 0.9),
    solid(lancet(25.6, 54, 2.6, 8) + lancet(47.8, 54, 2.6, 8)),
    tower(12),
    tower(54),
    // palms and the square
    solid('M0 62H76V76H0Z'),
    pen('M28 64.4H48M4 68H26M50 70H72', sand, 0.9),
    palm(4, 72, 22, 2, 0.8),
    palm(72, 72, 22, -2, 0.8),
  )
}

function botanikuri() {
  const fan = (x, y, h) => flat(
    pen(`M${x} ${y}V${y - h}`, ink, 1.1),
    solid(`M${x} ${y - h}l-5 -3.6 1.4 -2.4ZM${x} ${y - h}l-3 -5.6 2.6 -1ZM${x} ${y - h}l1 -6.4 2.4 1.2ZM${x} ${y - h}l4.2 -4.4 1.6 2.2ZM${x} ${y - h}l5.6 -1 .2 2.6Z`, ink),
  )
  return flat(
    skyPrint(16, 14, 8, 'M0 26H10M26 6H46M38 9H56'),
    gulls(30, 22, 0.75),
    solid('M-1 40 10 34 20 38 30 30 40 36V44H-1Z', dusk),
    water(42),
    pen('M8 46H24M12 49H22', sun, 1.2),
    // the Green Cape: terraces of the garden above the sea
    solid('M26 62Q30 50 36 44Q44 32 58 26Q68 22 77 22V62Z', accent),
    pen('M38 48Q50 42 77 40M33 56Q50 49 77 50', dusk, 0.9),
    pen('M58 27Q52 34 62 38T50 47Q44 52 54 56T36 61', sand, 1.4),
    // what grows there: fan palms, bamboo, a magnolia in flower
    fan(46, 45, 8),
    fan(68, 34, 9),
    fan(36, 56, 6),
    pen('M71 60V42M73.4 60V40M75.8 60V43M72 44l-2.4-2M74.4 46l2.4-2', ink, 0.8),
    solid(crown(62, 50, 5.4), dusk),
    pen('M62 58V54', ink, 1),
    solid(circle(58.4, 48.6, 1) + circle(62, 46.4, 1) + circle(65.4, 49.4, 1) + circle(60, 52.4, 1) + circle(64, 53, 1), white),
    // the shore, the coast railway and a train along it
    solid('M-1 60H77V77H-1Z', sand),
    pen('M-1 60.2H26', white, 1),
    solid('M6 64H17V59.2H6ZM18 64H29V59.2H18ZM30 64H41V59.2Q41 58.4 39.6 58.4H30Z', white),
    solid('M30 64H41V59.2Q41 58.4 39.6 58.4H30Z', brick),
    solid(windows(3, 7.4, 60, 3.2, 1.8, 1.6) + windows(3, 19.4, 60, 3.2, 1.8, 1.6) + windows(2, 31.4, 60, 3.2, 1.8, 1.6)),
    pen('M-1 64.8H77', ink, 1.2),
    pen(repeat(26, (i) => `M${i * 3} 65.4v1.4`), ink, 0.6),
    pen('M4 70H22M30 72H48M54 70H72M12 74H30', brick, 0.8),
  )
}

// Yerevan • the clock tower of Republic Square, Ararat over the pink city, the round Opera.
function hraparak() {
  const jet = (x, h) => `M${x} 66V${66 - h}M${x} ${66 - h}q-3 2-4 6M${x} ${66 - h}q3 2 4 6`
  return flat(
    skyPrint(62, 13, 8, 'M0 9H18M44 6H62M50 28H76'),
    gulls(50, 20, 0.75),
    // Government House: the tuff front, its arcade and window bays
    solid('M-1 62V33H77V62Z', sand),
    solid(box(-1, 33, 78, 3), brick),
    pen('M-1 33H77M-1 45H77', ink, 1),
    solid(windows(5, 1, 38.4, 4.6, 2.2, 4.6) + windows(6, 42, 38.4, 5.6, 2.4, 4.6)),
    solid(arcade(11, 1.2, 62, 7, 4.4, 13)),
    pen(row(11, 0.4, 7, (x) => `M${x} 48V62`), brick, 1),
    // the clock tower with its open belvedere
    solid(box(21, 10, 14, 23), sand),
    solid(box(31, 10, 4, 23), brick),
    clock(28, 20.4, 3.6),
    pen('M20.4 26.6H35.6M20.4 10H35.6', ink, 1),
    solid(box(22.4, 4, 11.2, 6), sand),
    solid(arcade(3, 23.4, 9.6, 3.6, 2.2, 4.6)),
    solid('M21.6 4.4 28 0 34.4 4.4Z', brick),
    pen('M21.6 4.4H34.4', ink, 0.8),
    // the fountains in front
    solid('M-1 62H77V77H-1Z', accent),
    solid('M4 66H72V72H4Z', sky),
    pen('M4 66H72', white, 1),
    pen(jet(12, 9) + jet(24, 12) + jet(38, 15) + jet(52, 12) + jet(64, 9), white, 0.9),
    pen('M8 69H20M28 70H48M56 69H68', white, 0.7),
    solid('M-1 72H77V77H-1Z'),
  )
}

function ararat() {
  const house = (x, w, top, wall) => flat(
    solid(box(x, top, w, 70 - top), wall),
    solid(windows(Math.max(1, Math.floor(w / 3.4)), n(x + 1), top + 2, 3.4, 1.4, 2.2)),
  )
  return flat(
    solid('M0 0H76V76H0Z', sky),
    disc(66, 14, 6, sun),
    pen('M44 8H60M50 11H64M2 30H14', white, 0.85),
    // Masis and Sis
    solid('M-2 62 30 18Q34 14.6 38 18L77 56V62Z', dusk),
    solid('M42 62 59 40Q61 38.4 63 40L77 52V62Z', accent),
    solid('M22.6 28 30 18Q34 14.6 38 18L47 28 43 26.4 40 29.6 36.6 25.4 33 29.2 29.2 25.4 26 29Z', white),
    solid('M55.2 45 59 40Q61 38.4 63 40L66.4 43.4 64 42.8 61.6 45 59.4 42.6Z', white),
    // the pink city at its feet, poplars among the roofs
    house(-1, 10, 58, brick),
    house(9, 8, 61, sand),
    house(17, 12, 56, white),
    house(29, 9, 60, brick),
    house(38, 11, 57, sand),
    house(49, 9, 61, white),
    house(58, 10, 56, brick),
    house(68, 9, 60, sand),
    solid('M14 70Q12 58 15 50Q18 58 16 70ZM46 70Q44 60 47 52Q50 60 48 70ZM66 70Q64 60 67 53Q70 60 68 70Z', accent),
    solid('M-1 70H77V77H-1Z'),
    pen('M4 73H30M40 73H72', sand, 0.9),
    // an apricot bough
    pen('M-1 4Q12 6 22 4T34 8M12 5.6Q16 10 15 14M24 5Q28 8 27 12', ink, 1.3),
    solid('M3 6q3-5 8-3-2 5-8 3ZM17 3q4-4 8-1-4 4-8 1ZM28 6q5-2 7 2-5 2-7-2ZM8 9q2 4-1 7-3-4 1-7ZM20 8q4 2 3 6-4-2-3-6Z', accent),
    disc(15, 15.6, 2.4, sun),
    disc(27, 13.6, 2.2, sun),
    disc(11, 11.6, 2, sun),
    pen('M14.2 14.6q.8-.6 1.6 0M26.3 12.6q.8-.6 1.6 0', brick, 0.6),
  )
}

function operaYerevan() {
  return flat(
    skyPrint(14, 14, 8, 'M0 26H10M28 7H48M52 20H76'),
    gulls(58, 10, 0.75),
    // the round hall rising behind the front
    solid('M18 33V21Q38 14 58 21V33Z', brick),
    solid(arcade(6, 21.4, 31, 6.4, 2.6, 6)),
    pen('M18 21.4Q38 14.4 58 21.4', ink, 1),
    pen('M38 16V12.6', ink, 0.9),
    // the curved front: its tall arches between pilasters
    solid('M5 62V33Q38 25 71 33V62Z', sand),
    pen('M4.4 33.2Q38 25.2 71.6 33.2', ink, 1.4),
    pen('M5 37Q38 29 71 37', brick, 2.2),
    solid(arcade(8, 8.4, 58, 8.2, 4.6, 17)),
    pen(row(9, 6.5, 8.2, (x) => `M${x} 40V60`), white, 1),
    pen('M5 60H71', white, 1),
    // the little Swan Lake in front, a swan on it
    solid('M-1 62H77V77H-1Z', accent),
    solid('M6 66Q38 62 70 66Q74 70 70 74Q38 77 6 74Q2 70 6 66Z', sky),
    pen('M12 69h12m6 1h10m8-1h14M16 72h14', white, 0.8),
    solid('M40 71Q40 68 44 68H48Q48 64 50 63.6Q51.6 63.6 51.6 65.4L50.4 66.4V68Q50 71 46 71Z', white),
    solid('M51.6 64.6l1.4 .6-1.4.6Z', sun),
    tree(3, 64, 5, dusk),
    tree(73, 64, 5, dusk),
  )
}

// =================================================================================
// Plates (200 x 140)

/**
 * Mirrors path data across the vertical axis x = c: absolute x becomes 2c - x,
 * relative dx becomes -dx, and arcs swap their sweep. Symmetric buildings are
 * drawn as their left half and mirrored, so both sides match exactly.
 */
function mirror(d, c = 100) {
  const arity = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }
  const tokens = d.match(/[A-Za-z]|-?(?:\d+\.?\d*|\.\d+)/g) ?? []
  const out = []
  let cmd = 'M'
  for (let i = 0; i < tokens.length;) {
    if (/[A-Za-z]/.test(tokens[i])) {
      cmd = tokens[i++]
      out.push(cmd)
      if (/z/i.test(cmd)) continue
    }
    const k = arity[cmd.toUpperCase()]
    const a = tokens.slice(i, i + k).map(Number)
    i += k
    const fx = (v) => (cmd === cmd.toUpperCase() ? 2 * c - v : -v)
    if (/h/i.test(cmd)) a[0] = fx(a[0])
    else if (/a/i.test(cmd)) { a[4] = 1 - a[4]; a[5] = fx(a[5]) }
    else if (!/v/i.test(cmd)) for (let j = 0; j < k; j += 2) a[j] = fx(a[j])
    out.push(...a.map(n))
  }
  return out.join(' ').replace(/ ([A-Za-z])/g, '$1').replace(/([A-Za-z]) /g, '$1')
}
/** The path and its mirror image across x = c. */
const sym = (d, c = 100) => d + mirror(d, c)
/** Window panes / round-headed openings in a row centred on cx. */
const panesAt = (count, cx, y, pitch, w, h) => panes(count, n(cx - ((count - 1) * pitch + w) / 2), y, pitch, w, h)
const openingsAt = (count, cx, y, pitch, w, h, shape = opening) => openings(count, n(cx - ((count - 1) * pitch + w) / 2), y, pitch, w, h, shape)

// ---- Odesa: the Steps from below, the Duke between the half-round houses ------------
function skhodyPlate() {
  const top = 60, bottom = 126
  const L = (y) => n(84 - (y - top) * (52 / 66)), R = (y) => n(200 - L(y))
  const at = (t) => n(top + (bottom - top) * t ** 1.45)
  const treads = Array.from({ length: 24 }, (_, k) => at((k + 1) / 25))
  const landings = [0.16, 0.32, 0.48, 0.64, 0.8].map((t) => at(t))
  const lampAt = (y) => { const k = 0.5 + ((y - top) / (bottom - top)) * 0.7, x = n(L(y) - 6 * k); return `M${x} ${y}v${n(-12 * k)}` + circle(x, n(y - 14 * k), n(2 * k)) }
  return [
    // the half-round houses on the boulevard, each centred on its own front
    line(sym('M6 60V30H80V60M4 30H82')),
    line(sym('M6 30V25H80V30'), 1.4),
    line(sym(row(8, 9.4, 9.6, (x) => `M${x} 34V58`)), 1),
    line(sym(panesAt(7, 43, 38, 9.6, 3.6, 7) + panesAt(7, 43, 49, 9.6, 3.6, 7)), 1.05),
    // the Duke on his pedestal
    line('M93 60V44H107V60M91 44H109', 1.5),
    line('M96.5 44 97.4 33Q96.6 29.6 100 28.6Q103.4 29.6 102.6 33L103.5 44M102.4 33.4 107.6 30.4M97.4 34 95.6 40' + circle(100, 25.4, 2.6), 1.3),
    // the flights, their treads and landings
    line(sym(`M84 ${top}L${L(bottom)} ${bottom}M80 ${top}L${n(L(bottom) - 8)} ${bottom}`)),
    line(treads.map((y) => `M${L(y)} ${y}H${R(y)}`).join(''), 0.95),
    line(landings.map((y) => `M${L(y)} ${n(y + 1.6)}H${R(y)}`).join(''), 1.45),
    line(sym(lampAt(80) + lampAt(102) + lampAt(122)), 1.1),
    // trees down the slopes
    line(sym(plateTree(12, 126, 8.5) + plateTree(31, 100, 6.5)), 1.3),
    line('M2 126H198M32 132H168', 1.25),
  ]
}

// ---- Kharkiv: Derzhprom, its blocks and the bridges between them ---------------------
function derzhpromPlate() {
  const block = (x, w, top, base = 116) => {
    const floors = []
    for (let y = top + 8; y < base - 4; y += 8) floors.push(`M${x} ${y}H${x + w}`)
    const cols = repeat(Math.floor(w / 6) - 1, (i) => `M${n(x + (w * (i + 1)) / Math.floor(w / 6))} ${top + 4}V${base - 4}`)
    return [line(`M${x} ${base}V${top}H${x + w}V${base}`), line(floors.join(''), 1.05), line(cols, 0.85)]
  }
  const bridge = (x, y, h) => line(`M${x} ${y}H${x + 6}M${x} ${y + h}H${x + 6}M${x} ${n(y + h / 2)}H${x + 6}`, 1.3)
  return [
    ...block(4, 18, 76),
    ...block(22, 31, 56),
    ...block(59, 20, 40),
    ...block(121, 20, 40),
    ...block(79, 42, 20),
    ...block(147, 31, 56),
    ...block(178, 18, 76),
    bridge(53, 62, 10), bridge(141, 62, 10),
    bridge(53, 86, 8), bridge(141, 86, 8),
    line('M93 20 100 3 107 20M95 14H105M97.4 8.4H102.6M94 18 104 10M106 18 96 10', 1.15),
    line('M2 116H198', 1.6),
    line('M40 124H160M64 130H136', 1.25),
  ]
}

// ---- Zaporizhzhia: DniproHES face-on, its arches, the spillways and the powerhouse ----
function dniproPlate() {
  const x0 = 4, pitch = 16, bays = 9
  const piers = Array.from({ length: bays + 1 }, (_, i) => x0 + i * pitch)
  const mids = piers.slice(0, -1).map((x) => x + pitch / 2)
  return [
    // the crest road, its railing and the deck
    line('M2 56H150M2 61H150'),
    line('M2 50H150' + row(19, 4, 8, (x) => `M${x} 50V56`), 1.05),
    // the piers and the arches between them under the road
    line(piers.map((x) => `M${x} 61V112`).join(''), 1.5),
    line(mids.map((c) => opening(n(c - 5.5), 82, 11, 18)).join('') + 'M2 82H150', 1.3),
    // the water pouring off the spillways, foam along the foot
    line(mids.map((c) => `M${n(c - 2.6)} 86q1.2 4 0 8t0 8M${n(c + 2.6)} 86q1.2 4 0 8t0 8`).join(''), 1.05),
    line(mids.map((c) => `M${n(c - 6)} 109q3-3.4 6 0q3-3.4 6 0`).join(''), 1.1),
    // a gantry crane on the road
    line('M54 50 58 32M74 50 70 32M52 32H76M60 32V26H68V32M56 41H72', 1.4),
    // the powerhouse at the near end
    line('M150 112V40H196V112M148 40H198'),
    line(openingsAt(4, 173, 104, 10, 5, 54), 1.25),
    line('M150 48H196M150 104H196', 1.2),
    line('M2 112H198', 1.6),
    line('M3 120H197M17 126H66M91 126H118M147 126H186M54 132H101M123 132H154', 1.3),
  ]
}

// ---- Chernivtsi: the Residence, its gate tower and patterned roofs --------------------
function rezydentsiiaPlate() {
  const zig = (x0, x1, y, step = 8, h = 4) => `M${n(x0)} ${y}` + repeat(Math.floor((x1 - x0) / step), () => `l${step / 2} ${-h}l${step / 2} ${h}`)
  const twin = (cx, y, h) => opening(n(cx - 5), y, 4, h) + opening(n(cx + 1), y, 4, h)
  return [
    // the wings under their patterned roofs (left half, mirrored)
    line(sym('M18 120V70H86M16 70 30 48H86')),
    line(sym(zig(26, 82, 64) + zig(34, 82, 56)), 1.1),
    line(sym('M18 86H86'), 1.2),
    line(sym([31, 52, 73].map((cx) => twin(cx, 82, 9) + twin(cx, 112, 16)).join('')), 1.2),
    // the corner turrets and their domes
    line(sym('M6 120V62H18M5 62Q5 50 12 50Q19 50 19 62M12 50V44'), 1.5),
    line(sym('M12 74v8M12 96v10'), 1.2),
    // the gate tower, its tiled roof, lantern and gate
    line(sym('M86 120V48H100M82 48 92 20H100')),
    line(sym('M88 42 96 26M94 46 100 22M88 34H100'), 1.1),
    line(sym('M93 20V12H100M91 12Q91 5 100 4.5'), 1.45),
    line('M100 4.5V1.5', 1.45),
    line(twin(100, 82, 9) + opening(92, 120, 16, 30) + circle(100, 65, 3.4), 1.3),
    line('M86 58H114M86 86H114', 1.2),
    ground(120),
  ]
}

// ---- Kamianets-Podilskyi: the Old Fortress on its rock, the bridge to the town ----------
function fortetsiaPlate() {
  const base = 96
  // a round tower seen face-on: straight sides, a cornice, the tall cone and its spike
  const tower = (cx, hw, top, apex, floor = base - 6) => [
    line(`M${cx - hw} ${base}V${top}M${cx + hw} ${base}V${top}M${n(cx - hw - 2.6)} ${top}L${cx} ${apex}L${n(cx + hw + 2.6)} ${top}Z`),
    line(`M${cx} ${apex}v-5M${cx - hw} ${top + 5}H${cx + hw}` + repeat(Math.floor((floor - top - 12) / 13) + 1, (i) => `M${cx} ${top + 12 + i * 13}v6`), 1.2),
  ]
  // the curtain wall between two towers and the covered gallery along its top
  const wall = (x0, x1) => line(`M${x0} 70H${x1}M${x0} 76H${x1}` + repeat(Math.round((x1 - x0) / 4) - 1, (i) => `M${n(x0 + ((x1 - x0) * (i + 1)) / Math.round((x1 - x0) / 4))} 70V76`) + `M${n((x0 + x1) / 2)} 84v5`, 1.2)
  return [
    ...tower(22, 9, 62, 38),
    ...tower(58, 11, 54, 24),
    ...tower(98, 12, 44, 10),
    ...tower(135, 9, 60, 36, 78),
    wall(31, 47), wall(69, 86), wall(110, 126),
    line(opening(130, base, 10, 15), 1.3),
    // the rock under the walls, level on top, its ledges
    line(`M6 ${base}H144M6 ${base}L2 126M144 ${base}L148 126`, 1.6),
    line('M12 105H50M64 105H112M124 105H140M8 115H36M50 115H96M110 115H142', 1.1),
    // the bridge across the gorge to the town
    line('M144 90H198M144 96H198M144 101H198'),
    line(row(7, 148, 8, (x) => `M${x} 90V96`), 1.1),
    line(opening(150, 126, 20, 22) + opening(176, 126, 20, 22), 1.4),
    line('M2 126H198', 1.4),
    line('M18 132H70M96 132H140M160 132H190', 1.2),
  ]
}

// ---- Uzhhorod: the castle, its bastions and the gate bridge --------------------------
function zamokPlate() {
  return [
    // the palace and its high roof
    line(sym('M42 82V54H100M36 54 54 30H100')),
    line(sym(panesAt(3, 61, 60, 10.6, 5, 8) + panesAt(3, 61, 71, 10.6, 5, 7)), 1.1),
    line(sym('M72 46 76 38 80 46Z') + 'M96 46 100 38 104 46Z', 1.1),
    // the bastions
    line(sym('M2 128 24 82H82')),
    line(sym('M30 92v6M48 92v6M66 92v6'), 1.1),
    // the gate and its bridge
    line(sym('M82 112V74H100M78 74 100 60')),
    line(opening(90, 112, 20, 24) + 'M95 78h10v7H95Z', 1.3),
    line(sym('M68 112H90M68 118H100M68 118V128'), 1.5),
    line(sym(opening(76, 128, 18, 8)), 1.2),
    line('M2 128H198M32 134H168', 1.25),
  ]
}

// ---- Ivano-Frankivsk: the Ratusha, tier on tier to its spire ---------------------------
function ratushaPlate() {
  const tier = (x, y, w, h) => `M${x} ${y + h}V${y}H${x + w}V${y + h}M${x - 2} ${y}H${x + w + 2}`
  return [
    line(tier(50, 92, 100, 28) + tier(64, 68, 72, 24) + tier(76, 46, 48, 22) + tier(86, 26, 28, 20)),
    line(sym(panesAt(4, 72, 99, 9.4, 5, 11)) + panesAt(6, 100, 74, 10.8, 5, 11) + panesAt(4, 100, 51, 9.6, 4, 10), 1.1),
    line(circle(100, 36, 6) + 'M100 32V36H103', 1.3),
    line('M92 26V16H108V26M90 16H110', 1.5),
    line(openingsAt(3, 100, 25, 4.6, 3, 7), 1.1),
    line(sym('M90 16Q90 6 100 5') + 'M100 5V1.5', 1.5),
    line(opening(92, 120, 16, 18), 1.3),
    // the Rynok houses either side
    line(sym('M4 120V78L18 62 32 78V120M32 120V90L40 80 48 90'), 1.5),
    line(sym(panesAt(2, 18, 84, 9, 5, 8) + panesAt(2, 18, 100, 9, 5, 8) + panesAt(1, 40, 96, 0, 4, 8)), 1.05),
    ground(120),
  ]
}

// ---- Tbilisi: Metekhi on its cliff over the Mtkvari, Narikala on the ridge behind ------
function metekhiPlate() {
  // the church face-on: the gable of the west arm, the lower corner bays, the faceted drum and its cone
  const gable = (x) => n(70 - ((x - 78) * 14) / 22)
  return [
    line(sym(`M58 96V78L78 71M78 96V70M75.6 71.5L100 56M87 ${gable(87)}V38M84.4 38.4L100 22M84.4 38.4H100`)),
    line('M100 22V15M97.6 17.4H102.4', 1.3),
    line(sym(`M95.6 ${gable(95.6)}V39`) + openingsAt(3, 100, 56, 8.7, 3, 11) + 'M87 42H113', 1.1),
    line(sym(opening(65.5, 91, 5, 11)) + opening(94, 96, 12, 14) + opening(97, 78, 6, 8) + 'M100 60.6v6.4M97.4 63H102.6', 1.25),
    // the cliff under it, level on top, its rock falling away to the river
    line('M52 96H148M52 96 46 102 48 108 38 114 40 120 32 126M148 96 155 103 152 109 162 115 160 121 168 126', 1.6),
    line('M56 102 52 110M66 100v9M76 100l-2 14M88 100v7M98 100l1 18M112 100v8M124 100l2 13M136 100v9M146 102l4 8M48 116l-4 6M60 114l-2 8M84 112l-1 8M118 114l1 7M140 116l2 6M156 116l3 6', 1.1),
    // old balconied houses at the water's edge, to the left
    line('M4 126V98H24V126M2 98 14 90 26 98', 1.4),
    line('M2 104H26V110H2ZM6 104V110M10 104V110M14 104V110M18 104V110M22 104V110', 1.05),
    line(panes(2, 8, 114, 8, 4, 6), 1.05),
    // Narikala's wall and towers on the ridge behind, to the right
    line('M142 76 160 64 178 56 198 52', 1.3),
    line('M156 66V52H164V61M180 55V40H188V53M164 58 180 51M156 52v-3h2.6v3M161.4 52v-3H164v3M180 40v-3h2.6v3M185.4 40v-3H188v3', 1.2),
    line('M2 126H198', 1.4),
    line('M10 132H70M92 132H118M134 132H190', 1.2),
  ]
}

// ---- Batumi: the old lighthouse on the seafront, palms and the sea ---------------------
function shukuraPlate() {
  const palmLine = (x, y, h, lean) => {
    const tx = x + lean, ty = y - h
    return `M${x} ${y}Q${n(x + lean * 0.2)} ${n(y - h * 0.55)} ${tx} ${ty}` +
      [[-22, 8], [-18, -6], [-8, -14], [6, -15], [17, -7], [22, 7], [12, 16], [-12, 15]].map(([dx, dy]) => `M${tx} ${ty}q${n(dx * 0.5)} ${n(dy * 0.3 - 6)} ${dx} ${dy}`).join('')
  }
  const side = (y) => n(136 + ((112 - y) * 4) / 80)
  const band = (y) => `M${side(y)} ${y}H${n(296 - side(y))}`
  return [
    // the lighthouse on its plinth: the tapering tower, gallery, lantern and cap
    line('M136 112 140 32H156L160 112'),
    line('M134 32H162M136 32V26H160V32M139 26V14H157V26M137 14Q137 6 148 5Q159 6 159 14M148 5V1.5', 1.5),
    line('M144 14V26M152 14V26', 1.1),
    line(band(52) + band(62) + band(78) + band(88), 1.2),
    line(opening(144, 104, 8, 12) + 'M146 40h4v6h-4Z', 1.2),
    line('M130 120V112H166V120', 1.4),
    // palms and a lamp on the boulevard
    line(palmLine(32, 120, 64, -4) + palmLine(82, 120, 50, 6), 1.5),
    line('M112 120V100' + circle(112, 97, 3), 1.3),
    // the sea, broken where the trunks and the tower stand in front of it, the hills beyond
    line('M2 88H26M36 88H78M88 88H134M162 88H198', 1.3),
    line('M162 88 172 80 180 83 190 75 198 79', 1.2),
    line('M8 96H24M40 96H76M90 96H108M116 96H132M166 96H194M14 104H26M38 104H58M92 104H108M116 104H128M170 104H190M44 112H72M118 112H128', 1.15),
    ground(120),
  ]
}

// ---- Yerevan: Government House and its clock tower on Republic Square -----------------
function hraparakPlate() {
  return [
    // the tower, its clock and belvedere
    line(sym('M84 70V22H100')),
    line(circle(100, 40, 8) + 'M100 34V40H105', 1.4),
    line(sym('M82 22H100M82 54H100'), 1.5),
    line(sym('M86 22V10H100M84 10H100'), 1.5),
    line(openingsAt(3, 100, 20, 8.6, 4.6, 9), 1.2),
    line(sym('M84 10 100 1.5'), 1.4),
    // the long front, its windows and arcade
    line('M2 118V70H198V118'),
    line('M2 76H198M2 92H198', 1.2),
    line(panesAt(14, 100, 80, 14, 5, 8), 1.05),
    line(openingsAt(14, 100, 118, 14, 8, 22), 1.3),
    ground(118),
  ]
}

// =================================================================================
export const world08 = [
  {
    id: 'odesa',
    names: names('Odesa', 'Одесса', 'Одеса'),
    aliases: ['odessa', 'odessza', 'одесса', 'одеса', 'адэса', 'odesa'],
    latin: 'ODESA',
    nation: UA,
    value: '23,00',
    engraving: { width: 200, height: 140, layers: skhodyPlate() },
    stamps: [
      stamp('OPERNYI TEATR', names('Opera and Ballet Theatre', 'Оперный театр', 'Оперний театр'), opernyi()),
      stamp('SKHODY', names('The Odesa Steps', 'Потёмкинская лестница', 'Потьомкінські сходи'), skhody()),
      stamp('MAYAK', names('Lighthouse on the mole', 'Маяк на молу', 'Маяк на молу'), mayak()),
    ],
  },
  {
    id: 'kharkiv',
    names: names('Kharkiv', 'Харьков', 'Харків'),
    aliases: ['kharkov', 'kharkiv', 'харьков', 'харків', 'charkiw', 'charków', 'charkow', 'charkov', 'járkov', 'kharkof', 'harkiv', 'harkov'],
    latin: 'KHARKIV',
    nation: UA,
    value: '23,00',
    engraving: { width: 200, height: 140, layers: derzhpromPlate() },
    stamps: [
      stamp('DERZHPROM', names('Derzhprom on Freedom Square', 'Госпром на площади Свободы', 'Держпром на майдані Свободи'), derzhprom()),
      stamp('SOBOR', names('Annunciation Cathedral', 'Благовещенский собор', 'Благовіщенський собор'), blahovishchennia()),
      stamp('SAD SHEVCHENKA', names('Mirror Stream fountain', 'Фонтан «Зеркальная струя»', 'Фонтан «Дзеркальний струмінь»'), strumin()),
    ],
  },
  {
    id: 'zaporizhzhia',
    names: names('Zaporizhzhia', 'Запорожье', 'Запоріжжя'),
    aliases: ['zaporozhye', 'zaporizhia', 'zaporizhzhya', 'zaporizhzhja', 'zaporizhzhe', 'zaporozhie', 'zaporozhe', 'zaporijia', 'zaporiyia', 'saporischschja', 'zaporoże', 'zaporoze', 'запорожье', 'запоріжжя'],
    latin: 'ZAPORIZHZHIA',
    nation: UA,
    value: '23,00',
    engraving: { width: 200, height: 140, layers: dniproPlate() },
    stamps: [
      stamp('DNIPROHES', names('DniproHES dam', 'Плотина ДнепроГЭС', 'Гребля ДніпроГЕС'), dniprohes()),
      stamp('KHORTYTSIA', names('Khortytsia cliffs and bridge', 'Скалы Хортицы и мост', 'Скелі Хортиці й міст'), khortytsia()),
      stamp('ZAPOROZHETS', names('A Zaporozhets on the avenue', 'Запорожец на проспекте', 'Запорожець на проспекті'), zaporozhets()),
    ],
  },
  {
    id: 'chernivtsi',
    names: names('Chernivtsi', 'Черновцы', 'Чернівці'),
    aliases: ['chernovtsy', 'chernivtsi', 'chernovtsi', 'chernivtsy', 'tchernivtsi', 'czerniowce', 'czernowitz', 'tschernowitz', 'cernăuți', 'cernauti', 'черновцы', 'чернівці'],
    latin: 'CHERNIVTSI',
    nation: UA,
    value: '23,00',
    engraving: { width: 200, height: 140, layers: rezydentsiiaPlate() },
    stamps: [
      stamp('REZYDENTSIIA', names('Residence of the Metropolitans', 'Резиденция митрополитов', 'Резиденція митрополитів'), rezydentsiia()),
      stamp('KOBYLIANSKA', names('Kobylianska Street', 'Улица Кобылянской', 'Вулиця Кобилянської'), kobylianska()),
      stamp('DIM-KORABEL', names('The Ship House', 'Дом-корабль', 'Будинок-корабель'), korabel()),
    ],
  },
  {
    id: 'kamianets-podilskyi',
    names: names('Kamianets-Podilskyi', 'Каменец-Подольский', 'Кам’янець-Подільський'),
    aliases: [
      'kamianets-podilskyi', 'kamianets podilskyi', 'kamyanets-podilsky', 'kamyanets-podilskyi', 'kamyanets-podilskyy', 'kamianets-podilskyy',
      'kamenets-podolsky', 'kamenets-podolskiy', 'kamenets-podolskii', 'kamieniec podolski', 'kamieniec', 'kamianets', 'kamyanets', 'kamenets',
      'каменец-подольский', 'каменец', "кам'янець-подільський", 'кам’янець-подільський', 'камʼянець-подільський', 'камянець-подільський',
      "кам'янець", 'кам’янець', 'камʼянець', 'камянець',
    ],
    latin: 'KAMIANETS-PODILSKYI',
    nation: UA,
    value: '23,00',
    engraving: { width: 200, height: 140, layers: fortetsiaPlate() },
    stamps: [
      stamp('FORTETSIA', names('The Old Fortress', 'Старая крепость', 'Стара фортеця'), fortetsia()),
      stamp('SMOTRYCH', names('Balloons over the Smotrych canyon', 'Воздушные шары над каньоном Смотрича', 'Повітряні кулі над каньйоном Смотрича'), smotrych()),
      stamp('MINARET', names('Cathedral minaret', 'Минарет кафедрального собора', 'Мінарет кафедрального собору'), minaret()),
    ],
  },
  {
    id: 'uzhhorod',
    names: names('Uzhhorod', 'Ужгород', 'Ужгород'),
    aliases: ['uzhgorod', 'uzhorod', 'užhorod', 'ungvár', 'ungvar', 'ungwar', 'ujgorod', 'ужгород'],
    latin: 'UZHHOROD',
    nation: UA,
    value: '23,00',
    engraving: { width: 200, height: 140, layers: zamokPlate() },
    stamps: [
      stamp('ZAMOK', names('Uzhhorod Castle', 'Ужгородский замок', 'Ужгородський замок'), zamok()),
      stamp('SAKURA', names('Sakura along the Uzh', 'Сакура над Ужем', 'Сакура над Ужем'), sakura()),
      stamp('FILARMONIIA', names('The Philharmonic', 'Филармония', 'Філармонія'), filarmoniia()),
    ],
  },
  {
    id: 'ivano-frankivsk',
    names: names('Ivano-Frankivsk', 'Ивано-Франковск', 'Івано-Франківськ'),
    aliases: ['ivano-frankovsk', 'ivano frankivsk', 'ivanofrankivsk', 'ivano-frankiwsk', 'iwano-frankiwsk', 'ivano-frankivs’k', 'stanislaviv', 'stanyslaviv', 'stanisławów', 'stanislawow', 'stanislau', 'станиславов', 'станиславів', 'ивано-франковск', 'івано-франківськ', 'франик'],
    latin: 'IVANO-FRANKIVSK',
    nation: UA,
    value: '23,00',
    engraving: { width: 200, height: 140, layers: ratushaPlate() },
    stamps: [
      stamp('RATUSHA', names('Town Hall on Rynok Square', 'Ратуша на площади Рынок', 'Ратуша на площі Ринок'), ratusha()),
      stamp('VOSKRESENSKYI', names('Resurrection Cathedral', 'Воскресенский собор', 'Воскресенський собор'), voskresenskyi()),
      stamp('OZERO', names('The city lake', 'Городское озеро', 'Міське озеро'), ozero()),
    ],
  },
  {
    id: 'tbilisi',
    names: names('Tbilisi', 'Тбилиси', 'Тбілісі'),
    aliases: ['tiflis', 'tbilissi', 'tiflisi', 'тифлис', 'тбилиси', 'тбілісі', 'თბილისი'],
    latin: 'TBILISI',
    nation: GE,
    value: '2,40',
    engraving: { width: 200, height: 140, layers: metekhiPlate() },
    stamps: [
      stamp('NARIKALA', names('Narikala over the old town', 'Нарикала над Старым городом', 'Нарикала над Старим містом'), narikala()),
      stamp('ABANOTUBANI', names('Sulphur baths', 'Серные бани', 'Сірчані лазні'), abanotubani()),
      stamp('METEKHI', names('Metekhi above the Mtkvari', 'Метехи над Курой', 'Метехі над Курою'), metekhi()),
    ],
  },
  {
    id: 'batumi',
    names: names('Batumi', 'Батуми', 'Батумі'),
    aliases: ['batum', 'batoumi', 'батум', 'батуми', 'батумі', 'ბათუმი'],
    latin: 'BATUMI',
    nation: GE,
    value: '2,40',
    engraving: { width: 200, height: 140, layers: shukuraPlate() },
    stamps: [
      stamp('SHUKURA', names('Lighthouse on the seafront', 'Маяк на набережной', 'Маяк на набережній'), shukura()),
      stamp('TADZARI', names('Cathedral of the Mother of God', 'Собор Богородицы', 'Собор Богородиці'), tadzari()),
      stamp('BOTANIKURI', names('Botanical Garden on the Green Cape', 'Ботанический сад на Зелёном мысе', 'Ботанічний сад на Зеленому мисі'), botanikuri()),
    ],
  },
  {
    id: 'yerevan',
    names: names('Yerevan', 'Ереван', 'Єреван'),
    aliases: ['erevan', 'eriwan', 'erivan', 'jerewan', 'ereván', 'ереван', 'єреван', 'երևան', 'երեւան'],
    latin: 'YEREVAN',
    nation: AM,
    value: '350',
    engraving: { width: 200, height: 140, layers: hraparakPlate() },
    stamps: [
      stamp('HRAPARAK', names('Republic Square', 'Площадь Республики', 'Площа Республіки'), hraparak()),
      stamp('ARARAT', names('Ararat over the city', 'Арарат над городом', 'Арарат над містом'), ararat()),
      stamp('OPERA', names('Opera House', 'Оперный театр', 'Оперний театр'), operaYerevan()),
    ],
  },
]
