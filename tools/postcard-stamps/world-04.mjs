/**
 * World postage, batch 04: Spain and Porto. Madrid, Seville, Valencia,
 * Granada, Málaga, Bilbao, San Sebastián, Toledo, Palma de Mallorca and
 * Porto, three colour prints each in the 76 x 76 window and one landmark
 * plate (200 x 140, open line work) per city. Landmarks, streets, water and
 * local details only: no flags, emblems or anything military.
 */
import {
  accent, arcade, arch, box, brick, circle, cypress, disc, dusk, flat, group, gulls, ink, lancet,
  n, names, pen, repeat, row, sand, sky, skyPrint, solid, stamp, sun, water, white, windows,
} from './kit.mjs'

// ---- shared drawing for this sheet -----------------------------------------------

/** A palm on the ground at (x, y), its crown h above, leaning by lean. */
function palm(x, y, h, lean = 0, s = 1, crown = ink) {
  const tx = n(x + lean), ty = n(y - h)
  const frond = (dx, dy, bend) => {
    const ex = n(tx + dx * s), ey = n(ty + dy * s)
    const mx = n(tx + dx * s * 0.5), my = n(ty + dy * s * 0.5 - bend * s)
    const len = Math.hypot(dx, dy) || 1
    const ox = n((-dy / len) * 1.3 * s), oy = n((dx / len) * 1.3 * s)
    return `M${tx} ${ty}Q${n(mx + ox)} ${n(my + oy)} ${ex} ${ey}Q${n(mx - ox)} ${n(my - oy)} ${tx} ${ty}Z`
  }
  return flat(
    pen(`M${x} ${y}Q${n(x + lean * 0.15)} ${n(y - h * 0.55)} ${tx} ${ty}`, crown, n(1.5 * s)),
    solid(frond(-10, 4, 4) + frond(10, 4, 4) + frond(-8, -3, 2) + frond(8, -3, 2) + frond(-2, -8, 0.5) + frond(3, -7.5, -0.5) + frond(-5, 8, 2) + frond(5, 8, 2), crown),
  )
}

/** An orange tree: a round crown with its fruit, standing on y. */
function orangeTree(x, y, r, crown = accent) {
  const fruit = [[-0.45, -0.35], [0.3, -0.55], [0.55, 0.05], [-0.1, 0.2], [-0.6, 0.25], [0.15, -0.05], [0.35, 0.45], [-0.3, 0.6]]
  return flat(
    pen(`M${x} ${y}V${n(y - r * 0.9)}`, ink, n(r * 0.22)),
    solid(`M${n(x - r)} ${n(y - r * 1.5)}a${r} ${n(r * 0.9)} 0 1 0 ${n(2 * r)} 0a${r} ${n(r * 0.9)} 0 1 0 ${n(-2 * r)} 0Z`, crown),
    solid(fruit.map(([a, b]) => circle(n(x + a * r), n(y - r * 1.5 + b * r * 0.9), n(r * 0.13))).join(''), sun),
  )
}

/** Battlements along y from x0 to x1: merlons of width w with gaps g, h high. */
const merlons = (x0, x1, y, w = 2, g = 1.6, h = 2) => repeat(Math.floor((x1 - x0 + g) / (w + g)), (i) => box(n(x0 + i * (w + g)), n(y - h), w, h))

/** Rotation by a (radians) about the origin, then a move to (x, y). */
const turn = (a, x, y) => [n(Math.cos(a)), n(Math.sin(a)), n(-Math.sin(a)), n(Math.cos(a)), x, y]

// ---- plate helpers (the engravings' line work, 200 x 140) -------------------------
const line = (d, w = 1.75) => ({ d, w })
const rect = (x, y, w, h) => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`
const ring = (x, y, r) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`
/** A round-headed opening standing on y, open at the sill. */
const opening = (x, y, w, h) => `M${n(x)} ${n(y)}V${n(y - h + w / 2)}a${n(w / 2)} ${n(w / 2)} 0 0 1 ${n(w)} 0V${n(y)}`
/** A pointed (gothic) opening standing on y. */
const pointed = (x, y, w, h) => `M${n(x)} ${n(y)}V${n(y - h + w * 0.8)}Q${n(x)} ${n(y - h + w * 0.15)} ${n(x + w / 2)} ${n(y - h)}Q${n(x + w)} ${n(y - h + w * 0.15)} ${n(x + w)} ${n(y - h + w * 0.8)}V${n(y)}`
const openings = (count, x, y, pitch, w, h, shape = opening) => row(count, x, pitch, (a) => shape(a, y, w, h))
const panes = (count, x, y, pitch, w, h) => row(count, x, pitch, (a) => rect(a, y, w, h))
const crenels = (x0, x1, y, w = 4, g = 3, h = 4) => repeat(Math.floor((x1 - x0 + g) / (w + g)), (i) => `M${n(x0 + i * (w + g))} ${y}v${-h}h${w}v${h}`)
const ground = (y = 127) => line(`M2 ${y}H198M32 ${y + 6}H168`, 1.25)
const river = (y = 118) => line(`M3 ${y}H197M17 ${y + 6}H66M91 ${y + 6}H118M147 ${y + 6}H186M54 ${y + 12}H101M123 ${y + 12}H154M84 ${y + 18}H140`, 1.3)

// ==== Madrid • the Metrópolis on Gran Vía, the Plaza Mayor, the Retiro's glass palace ====
function metropolis() {
  return flat(
    skyPrint(62, 16, 8, 'M0 24H16M4 27H22M50 33H76'),
    gulls(6, 9, 0.75),
    // Gran Vía behind: the Telefónica tower and the high blocks
    solid('M0 52V24H5V18H8V12H11V18H14V52ZM62 52V30H67V26H76V52Z', dusk),
    pen('M9.5 12V7', dusk, 0.9),
    // the two wings either side of the corner
    solid('M0 64V41H25V64ZM51 64V41H76V64Z', sand),
    solid('M0 41 2 37H25V41ZM51 37H74L76 41H51Z'),
    solid(windows(4, 2.5, 44, 5.6, 2.4, 4) + windows(4, 2.5, 51, 5.6, 2.4, 4) + windows(4, 53, 44, 5.6, 2.4, 4) + windows(4, 53, 51, 5.6, 2.4, 4)),
    pen('M0 48.6H25M51 48.6H76', brick, 0.8),
    // the rotunda: paired columns and the cornice
    solid('M25 64V33H51V64Z', white),
    solid(box(26.6, 39, 1.6, 17) + box(29.2, 39, 1.6, 17) + box(45.2, 39, 1.6, 17) + box(47.8, 39, 1.6, 17), sand),
    solid(arcade(3, 32.2, 55, 4.4, 2.8, 14)),
    pen('M24.5 33H51.5M25 39H51M25 56H51', ink, 1),
    // the drum, the slate dome and its gilding
    solid('M28 33V27.5H48V33Z', white),
    solid(circle(32, 30.3, 1.2) + circle(38, 30.3, 1.2) + circle(44, 30.3, 1.2)),
    solid('M27 28C27 19 31.5 13.6 38 12.8C44.5 13.6 49 19 49 28Z'),
    pen('M28.4 24.2Q38 21.6 47.6 24.2M33.4 27.4Q32.4 19.4 36.4 14M42.6 27.4Q43.6 19.4 39.6 14', sun, 0.9),
    disc(30.4, 22.4, 0.9), disc(38, 18.6, 1.1), disc(45.6, 22.4, 0.9),
    solid('M35.8 13.2V10H40.2V13.2Z'),
    // the winged Victory on top
    solid('M36.6 10 37.6 4h0.8l1 6Z', sun),
    solid('M37.9 5.2Q34 1.6 31 3Q33.6 4.4 37.6 7ZM38.1 5.2Q42 1.6 45 3Q42.4 4.4 38.4 7Z', sun),
    disc(38, 3, 0.9, sun),
    pen('M38.6 4.4 40.6 0.6', sun, 0.7),
    // the pavement, two lamps and the street
    solid('M0 64H76V67H0Z', white),
    solid('M0 67H76V76H0Z'),
    pen('M6 71.5h7m6 0h7m6 0h7m6 0h7m6 0h7', white, 1.4),
    pen('M13 64V48M63 64V48', ink, 1),
    disc(13, 47, 1.5, sun), disc(63, 47, 1.5, sun),
    pen('M11.4 47H14.6M61.4 47H64.6', ink, 0.6),
  )
}

function plazaMayor() {
  const tower = (x) => flat(
    solid(box(x - 4, 21, 8, 37), brick),
    solid(`M${x - 4.6} 21.4 ${x} 5.4 ${x + 4.6} 21.4Z`),
    pen(`M${x} 5.4V1.4`, ink, 0.9),
    disc(x, 2.6, 1, sun),
    solid(box(x - 1.3, 26, 2.6, 4.6) + box(x - 1.3, 34, 2.6, 4.6) + box(x - 1.3, 42, 2.6, 4.6)),
    pen(`M${x - 4} 21.4H${x + 4}`, white, 1),
  )
  const balcony = (x, y) => flat(solid(box(x, y, 3, 5)), pen(`M${n(x - 0.6)} ${n(y + 5.2)}h4.2`, white, 1))
  return flat(
    skyPrint(28, 12, 7, 'M0 20H14M44 8H66M52 11H72'),
    gulls(48, 15, 0.75),
    // the slate roof and its dormers
    solid('M6 27 9 23H67L70 27Z'),
    solid(row(7, 16, 7.4, (x) => `M${x} 26.4v-2.4l1.4-1.6 1.4 1.6v2.4Z`), white),
    // the square's red fronts, the Casa de la Panadería between the towers
    solid('M4 58V27H72V58Z', brick),
    solid('M18 50V27H58V50Z', sand),
    // its painted walls: figures and garlands between the balconies
    solid([22.4, 28.8, 41.6, 48, 54.4].map((x) => lancet(x, 37.4, 1.8, 5.4) + lancet(x, 45.4, 1.8, 5.4)).join(''), accent),
    solid([22.4, 28.8, 41.6, 48, 54.4].map((x) => circle(n(x + 0.9), 30.6, 0.9)).join(''), brick),
    pen('M19 29.4Q38 32.6 57 29.4', sun, 0.9),
    ...[18.6, 25, 31.4, 44.8, 51.2].flatMap((x) => [balcony(x, 31), balcony(x, 39)]).flat(),
    solid('M35.6 30V36H40.4V30Z'),
    pen('M34.6 36.4H41.4', sun, 1.2),
    ...[6, 59].flatMap((x) => [balcony(x + 0.2, 31), balcony(x + 6.4, 31), balcony(x + 0.2, 39), balcony(x + 6.4, 39), balcony(x + 0.2, 47), balcony(x + 6.4, 47)]).flat(),
    pen('M4 50H72', white, 1.2),
    tower(16),
    tower(60),
    // the arcade along the ground
    solid('M4 58V51H72V58Z', sand),
    solid(arcade(11, 5.6, 58, 6.2, 3.8, 6.4)),
    // the square, its cobbles and a café's umbrellas
    solid('M0 58H76V76H0Z', sand),
    pen('M0 58H76', ink, 1.2),
    pen('M38 58 4 76M38 58 20 76M38 58 56 76M38 58 72 76M0 64H76M0 70H76', white, 0.7),
    solid('M3 67Q12 60 21 67ZM55 67Q64 60 73 67Z', white),
    solid('M9 67Q10.4 61.6 12 61.4Q13.6 61.6 15 67ZM61 67Q62.4 61.6 64 61.4Q65.6 61.6 67 67Z', brick),
    pen('M12 61V73M64 61V73M7 70.4H17M59 70.4H69', ink, 1),
  )
}

function retiro() {
  const glass = (d) => flat(solid(d, sky), pen(d, white, 1.4))
  return flat(
    skyPrint(14, 13, 8, 'M0 24H14M36 7H58M44 10H68'),
    gulls(56, 18, 0.75),
    // the park's trees behind the palace
    solid('M0 54V30Q2 22 10 24Q14 16 22 20Q28 18 30 26V54ZM46 54V26Q48 18 56 20Q62 15 68 21Q76 21 76 30V54Z', accent),
    pen('M6 30Q10 27 14 29M18 25Q22 22 26 25M52 25Q56 22 60 24M64 28Q68 25 72 28', dusk, 1),
    // the glass palace: wings, nave and cupola on a tiled plinth
    glass('M11 47V34H26V47ZM50 47V34H65V47Z'),
    pen('M14.6 34V47M18.4 34V47M22.2 34V47M53.8 34V47M57.6 34V47M61.4 34V47M11 40.5H26M50 40.5H65', white, 0.7),
    glass('M24 47V29H52V47Z'),
    glass('M27 29Q27 14.4 38 12.6Q49 14.4 49 29Z'),
    pen('M31.4 29Q31 18 38 13M44.6 29Q45 18 38 13M38 13V29M28 23H48M27.4 26.4H48.6', white, 0.7),
    solid('M36.6 12.8V9.6H39.4V12.8Z', white),
    pen('M38 9.6V7', ink, 0.9),
    pen('M28 47V29M33 47V29M43 47V29M48 47V29M24 35H52', white, 0.7),
    // the portico and its arch
    solid('M31 47V38Q31 31 38 31Q45 31 45 38V47Z', white),
    solid('M33.4 47V38.6Q33.4 34 38 34Q42.6 34 42.6 38.6V47Z', sky),
    pen('M35.8 34.6V47M40.2 34.6V47M33.4 40.6H42.6', white, 0.7),
    pen('M11 34H26M50 34H65M24 29H52', ink, 0.8),
    solid('M9 47H67V51H9Z', brick),
    pen(row(14, 10.6, 4, (x) => `M${x} 49h1.6`), white, 1.2),
    // the steps down into the pond
    solid('M30 51H46L49 56H27Z', sand),
    pen('M29 52.8H47M28 54.6H48', brick, 0.7),
    water(55),
    pen('M27 56H49', ink, 1.2),
    // the palace in the water, a jet, the swamp cypresses and ducks
    pen('M14 60H24M52 60H62M30 60H46M33 63H43', white, 0.9),
    pen('M38 70V62M38 62Q35 63.6 34 67M38 62Q41 63.6 42 67', white, 1),
    solid('M5 70Q-1 56 5 40Q11 56 7 70ZM71 70Q65 56 71 40Q77 56 73 70Z'),
    solid('M18 71q1.4-2.4 3.4-1.2l1.2-1.2 0.6 1.4q-0.4 1.6-2.4 1.6ZM52 68q1.4-2.4 3.4-1.2l1.2-1.2 0.6 1.4q-0.4 1.6-2.4 1.6Z'),
  )
}

function puertaDeAlcala() {
  const column = (x) => `M${x - 2.4} 116V59M${x + 2.4} 116V59M${x - 3.8} 59h7.6M${x - 3.4} 61.6h6.8M${x - 3.6} 116h7.2`
  const urn = (x) => `M${x - 3} 50v-3h6v3M${x - 2.2} 47Q${x - 5} 43 ${x - 2} 40H${x + 2}Q${x + 5} 43 ${x + 2.2} 47M${x} 40v-4`
  return [
    // the sculpture group over the attic: two reclining figures either side of a globe
    line('M82 30V25H118V30', 1.4),
    line('M95 25V15H105V25' + ring(100, 11, 3.6), 1.3),
    line('M85 25Q85 18 92 16.4L95 18M115 25Q115 18 108 16.4L105 18', 1.25),
    line(ring(89.6, 13.4, 2) + ring(110.4, 13.4, 2), 1.1),
    // the attic and its inscription panel
    line('M68 50V30H132V50M66 30H134'),
    line(rect(78, 35.4, 44, 9.6), 1.15),
    line(urn(30) + urn(62) + urn(138) + urn(170), 1.2),
    // the entablature over the five bays
    line('M14 50H186M16 55H184'),
    line('M18 120V55M182 120V55'),
    // three arches between the columns, square-headed gates outside them
    line(opening(87, 120, 26, 56) + opening(56, 120, 18, 42) + opening(126, 120, 18, 42), 1.6),
    line('M100 64v-5M65 78v-5M135 78v-5', 1.2),
    line('M26 120V88H42V120M158 120V88H174V120M24 88H44M156 88H176', 1.5),
    line(rect(28, 66, 12, 13) + rect(160, 66, 12, 13), 1.1),
    line(column(50) + column(80) + column(120) + column(150), 1.2),
    line('M14 120H186', 1.6),
    ground(126),
  ]
}

// ==== Seville • the Giralda over the orange trees, the Plaza de España, the Torre del Oro ====
function giralda() {
  const sebka = repeat(4, (i) => `M31.4 ${37 + i * 4}l1.6 2 1.6-2 1.6 2 1.6-2 1.6 2 1.6-2 1.6 2 1.6-2M31.4 ${39 + i * 4}l1.6-2 1.6 2 1.6-2 1.6 2 1.6-2 1.6 2 1.6-2 1.6 2`)
  return flat(
    skyPrint(60, 15, 9, 'M0 9H22M6 12H26M48 31H76'),
    gulls(4, 22, 0.8),
    // the cathedral's pinnacles either side
    solid('M0 60V40L3 31 6 40V36H12L14.5 28 17 36H24V60ZM52 60V36H58L60.5 28 63 36H68L71 30 74 36H76V60Z', dusk),
    solid(lancet(4.6, 52, 2.4, 9) + lancet(10.6, 52, 2.4, 9) + lancet(16.6, 52, 2.4, 9) + lancet(56.6, 52, 2.4, 9) + lancet(62.6, 52, 2.4, 9) + lancet(68.6, 52, 2.4, 9), sky),
    // the Almohad shaft: brick lattice, twin windows
    solid('M30 74V30H46V74Z', sand),
    solid('M43 30H46V74H43Z', brick),
    pen(sebka, brick, 0.75),
    solid(arch(34.6, 59, 2.4, 4.6) + arch(37.8, 59, 2.4, 4.6) + arch(34.6, 68, 2.4, 4.6) + arch(37.8, 68, 2.4, 4.6) + arch(36.6, 32.8, 2.8, 3.4)),
    pen('M30 52.6H43M30 30H46', ink, 1),
    // the belfry and its stages to the Giraldillo
    solid('M31 30V20H45V30Z', white),
    solid(arcade(3, 32.4, 29.4, 4.2, 2.8, 7)),
    disc(33.8, 24.6, 0.8, sun), disc(38, 24.6, 0.8, sun), disc(42.2, 24.6, 0.8, sun),
    solid('M33 20V14.6H43V20Z', sand),
    solid('M34.6 14.6V10H41.4V14.6Z', white),
    solid('M35 10Q38 4.2 41 10Z', sun),
    solid(box(35.8, 16.2, 1.6, 2.6) + box(38.4, 16.2, 1.6, 2.6) + box(37, 11.4, 2, 2.4)),
    pen('M31 20H45M33 14.6H43M34.6 10H41.4', ink, 0.9),
    disc(30.6, 28.6, 0.9, sun), disc(45.4, 28.6, 0.9, sun),
    pen('M38 5V3.8', ink, 0.9),
    solid('M37.2 4 38 1.4 38.8 4Z', sun),
    disc(38, 1.2, 0.6, sun),
    pen('M38.5 2.4 40 0.6', sun, 0.5),
    // the Patio de los Naranjos in front
    solid('M0 76V66H76V76Z', sand),
    pen('M0 66H76M4 71H30M44 72H72', brick, 0.9),
    orangeTree(10, 67, 7.6),
    orangeTree(24, 70, 5.4),
    orangeTree(66, 67, 7.6),
    orangeTree(53, 70, 5.4),
  )
}

function plazaDeEspana() {
  const tower = (x) => flat(
    solid(box(x - 5, 24, 10, 34), brick),
    pen(`M${x - 5} 30H${x + 5}M${x - 5} 42H${x + 5}`, sand, 1.2),
    solid(box(x - 4, 15, 8, 9), sand),
    solid(arch(x - 1.6, 23, 3.2, 6) + box(x - 1, 34, 2, 4) + box(x - 1, 46, 2, 4)),
    solid(`M${x - 4.6} 15.4Q${x - 4} 9 ${x} 7.4Q${x + 4} 9 ${x + 4.6} 15.4Z`, accent),
    solid(box(x - 1.2, 4.4, 2.4, 3.2), sand),
    solid(`M${x - 1.6} 4.6 ${x} 0.6 ${x + 1.6} 4.6Z`, accent),
    pen(`M${x - 5.4} 24H${x + 5.4}M${x - 4.4} 15.2H${x + 4.4}`, ink, 1),
    disc(x - 4.8, 22.6, 0.8, sun), disc(x + 4.8, 22.6, 0.8, sun),
  )
  const tiles = (y) => row(19, 0.4, 4, (x, i) => box(x, y, 3.2, 3.2))
  return flat(
    skyPrint(38, 12, 7, 'M0 8H6M16 6H30M46 22H58M48 25H60'),
    gulls(20, 18, 0.75),
    // the long curved front: brick, windows, the gallery over the arcade
    solid('M8 56V32H68V56Z', brick),
    solid('M7 32.6 9 30H67L69 32.6Z'),
    solid('M29 31V25H47V31Z', brick),
    solid('M28 25.4 38 20 48 25.4Z', sand),
    pen('M28 25.4H48', ink, 1),
    solid(windows(8, 12.4, 35, 7, 2.6, 4) + arch(36.4, 30.4, 3.2, 4)),
    solid('M8 45V41H68V45Z', white),
    pen(row(20, 9.4, 3, (x) => `M${x} 41.6v2.8`), brick, 0.7),
    solid('M8 56V45H68V56Z', sand),
    solid(arcade(10, 10.2, 56, 5.8, 3.6, 8.6)),
    pen('M8 41H68M8 45H68', ink, 0.8),
    tower(8),
    tower(68),
    // the canal and its tiled bridge
    solid('M0 56H76V66H0Z', accent),
    pen('M2 59h12m42 0h12M4 63h12m44 0h12', sky, 0.9),
    solid('M22 66V57H54V66H50Q49 60.6 38 60.6Q27 60.6 26 66Z', brick),
    pen('M26.6 66Q27.6 61.6 38 61.6Q48.4 61.6 49.4 66', sand, 0.8),
    pen('M31 64.6H45M34 63H42', sky, 0.8),
    solid('M21 57V53H55V57Z', white),
    solid(row(8, 22.6, 4.1, (x) => box(x, 54, 2.2, 2.2)), accent),
    pen('M21 53H55', ink, 0.9),
    pen('M21 57H55', sun, 0.9),
    solid('M4 61H16L14 64H6Z', brick),
    pen('M6.4 61.6 1.4 64.4M13.6 61.6 18.6 64.4', ink, 0.8),
    // a tiled bench along the front
    solid('M0 66H76V76H0Z', brick),
    solid(tiles(67.6) + tiles(71.8), white),
    solid(row(19, 1.4, 4, (x, i) => (i % 2 ? circle(n(x + 0.6), 69.2, 0.9) : box(x, 72.8, 1.2, 1.2))), accent),
    solid(row(19, 0.4, 4, (x, i) => (i % 2 ? box(n(x + 1), 72.8, 1.2, 1.2) : circle(n(x + 1.6), 69.2, 0.8))), sun),
  )
}

function torreDelOro() {
  return flat(
    skyPrint(56, 20, 10, 'M0 10H20M6 13H28M30 34H48'),
    gulls(36, 9, 0.8),
    // Triana across the river
    solid('M40 60V48H46V44H52V48H58V42H62V36L64 33 66 36V42H70V48H76V60Z', dusk),
    solid(windows(3, 42, 51, 4, 1.6, 2.4) + windows(2, 58.6, 45, 4, 1.6, 2.4), sky),
    // the twelve-sided tower: battlements, three stages, the golden cupola
    solid('M10 64V36H34V64Z', sand),
    solid('M28 36H34V64H28Z', brick),
    pen('M16 36V64M22 36V64', brick, 0.7),
    solid(merlons(10, 34, 36, 2.2, 1.6, 2.4), sand),
    solid(merlons(28.4, 34, 36, 2.2, 1.6, 2.4), brick),
    solid(arch(14.2, 48, 2.6, 5) + arch(23, 48, 2.6, 5) + arch(19, 64, 4.4, 7)),
    solid('M14 36V23H30V36Z', sand),
    solid('M26 23H30V36H26Z', brick),
    solid(merlons(14, 30, 23, 2, 1.4, 2.2), sand),
    solid(arch(17.4, 31, 2.2, 4) + arch(22.2, 31, 2.2, 4)),
    solid('M17.6 21V14H26.4V21Z', sand),
    solid('M24 14H26.4V21H24Z', brick),
    solid('M17 14.4Q22 4.6 27 14.4Z', sun),
    pen('M22 9.8V6.4M17 14.4H27M10 36H34M14 23H30', ink, 0.9),
    // the quay, palms and the river
    solid('M0 64H76V67H0Z', brick),
    palm(44, 64, 30, -2, 0.95),
    palm(58, 64, 26, 3, 0.85),
    water(67),
    solid('M42 70H66L62 74H46Z'),
    solid('M46 70V67.4H60L62 70Z', white),
    pen('M6 70H22M10 73H30', sun, 1.2),
  )
}

function giraldaPlate() {
  const panel = (x0) => repeat(4, (i) => `M${x0} ${60 + i * 8}l3 4-3 4M${x0 + 6} ${60 + i * 8}l-3 4 3 4`) + `M${x0 + 3} 60V92`
  const almenas = (x0, x1, y) => repeat(Math.floor((x1 - x0) / 7), (i) => `M${x0 + i * 7} ${y}v-3l2.5-3 2.5 3v3`)
  return [
    // the Almohad shaft: lattice panels either side of the twin windows
    line('M85 120V46H115V120M83 46H117'),
    line(rect(87.5, 58, 8, 36) + rect(104.5, 58, 8, 36), 1.15),
    line(panel(88.5) + panel(105.5), 0.95),
    line(openings(2, 96.8, 70, 3, 3.4, 9) + openings(2, 96.8, 90, 3, 3.4, 9) + openings(2, 96, 116, 4, 3.4, 12) + openings(2, 96.8, 55, 3, 3.4, 6), 1.15),
    line('M85 100H115', 1.2),
    line(ring(83.4, 43.2, 1.6) + ring(116.6, 43.2, 1.6), 1.1),
    // the belfry and its stages to the Giraldillo
    line('M88 46V30H112V46M87 30H113'),
    line(openings(3, 90.6, 45, 7, 4.8, 12), 1.25),
    line('M92 30V22H108V30M91 22H109', 1.5),
    line(panes(2, 95.6, 24.2, 5.6, 3.2, 4), 1.1),
    line('M94.6 22V16H105.4V22M94 16H106', 1.4),
    line('M95.6 16Q100 8 104.4 16M100 9.6V7.6', 1.3),
    // the weathervane: Faith with her palm
    line('M98.6 7.6 100 3.2 101.4 7.6' + ring(100, 2.2, 1) + 'M101.2 5.2 102.4 1', 0.95),
    // the cathedral: clerestory and pinnacles, aisle, the great windows
    line('M115 120V64H196V120'),
    line('M115 82H196', 1.3),
    line(row(6, 120, 13.2, (x) => `M${x} 64V58L${x + 2} 52L${x + 4} 58V64`), 1.3),
    line(openings(6, 123.6, 79, 13.2, 3.6, 11, pointed), 1.1),
    line(openings(6, 116.6, 116, 13.2, 7, 28, pointed), 1.25),
    // the Patio de los Naranjos: stepped merlons, the Puerta del Perdón, the orange trees over the wall
    line('M4 120V96H34M58 96H85', 1.5),
    line(almenas(4, 32, 96) + almenas(60, 85, 96), 1.15),
    line('M34 120V84H58V120', 1.5),
    line(almenas(34, 58, 84), 1.15),
    line('M39 120V100Q39 92 46 90Q53 92 53 100V120', 1.3),
    line('M10 89Q8 79 16 77Q22 71 30 76Q34 80 32 89M62 89Q60 80 67 77Q73 72 79 77Q83 81 81 89', 1.3),
    ground(124),
  ]
}

// ==== València • the Hemisfèric's eye on its pool, the Torres de Serrans, a barraca on the Albufera ====
function hemisferic() {
  return flat(
    skyPrint(60, 13, 8, 'M0 10H20M6 13H26M34 22H46'),
    gulls(30, 8, 0.75),
    // the science museum behind: glass between its white branching ribs
    solid('M0 49V28H76V49Z', dusk),
    solid(row(9, 0, 8.6, (x) => `M${x} 49V33L${n(x + 3)} 27H${n(x + 5.6)}L${n(x + 8.6)} 33V49H${n(x + 7.4)}V33.6L${n(x + 5)} 29.4H${n(x + 3.6)}L${n(x + 1.2)} 33.6V49Z`), white),
    pen('M0 28H76', white, 1.2),
    // the eye: its shell, the glazed lid, the planetarium's iris
    solid('M5 51Q38 17 71 51Z', white),
    pen('M5 51Q38 17 71 51', ink, 0.9),
    solid('M13 51Q38 27 63 51Z', dusk),
    pen('M20 51 18.2 45M26.6 51 25.6 39.4M33 51 32.6 36M43 51 43.4 36M49.4 51 50.4 39.4M56 51 57.8 45', white, 0.8),
    solid('M28 51Q28 40 38 40Q48 40 48 51Z', sand),
    pen('M30.4 46.6Q38 43.4 45.6 46.6', brick, 0.8),
    // the pool and the eye's reflection
    water(51),
    solid('M5 51Q38 83 71 51Z', white),
    solid('M13 51Q38 73 63 51Z', dusk),
    solid('M28 51Q28 60 38 60Q48 60 48 51Z', sand),
    pen('M0 54.2H76M0 57.8H76M0 61.4H76M0 65H76', accent, 1),
    pen('M5 51H71', ink, 1),
    solid('M0 68H76V76H0Z', white),
    pen('M0 68H76', ink, 0.9),
    pen('M4 72H28M36 72H72', sky, 1),
  )
}

function serrans() {
  const tower = (x0, x1) => flat(
    solid(`M${x0} 64V22H${x1}V64Z`, sand),
    solid(`M${x0 - 1} 22V17H${x1 + 1}V22Z`, sand),
    solid(merlons(x0 - 1, x1 + 1, 17, 2.2, 1.6, 2.6), sand),
    pen(row(Math.floor((x1 - x0) / 3.2), x0 + 0.6, 3.2, (x) => `M${x} 22v1.6`), ink, 0.9),
    pen(`M${x0 - 1} 22H${x1 + 1}`, ink, 1),
  )
  return flat(
    skyPrint(15, 13, 8, 'M0 24H12M36 6H58M44 9H66'),
    gulls(60, 10, 0.75),
    tower(10, 28),
    tower(48, 66),
    solid('M24 64V22H28V64ZM62 64V22H66V64Z', brick),
    solid('M27 22V17H29V22ZM65 22V17H67V22Z', brick),
    solid(lancet(18, 38, 2.2, 6) + lancet(56, 38, 2.2, 6) + lancet(18, 52, 2.2, 6) + lancet(56, 52, 2.2, 6)),
    // the gate between them and its gothic gallery
    solid('M28 64V27H48V64Z', sand),
    solid(merlons(28, 48, 27, 2, 1.6, 2.4), sand),
    solid('M28 31H48V40H28Z', white),
    solid(arcade(5, 29.4, 39.4, 3.8, 2.4, 6.6, lancet)),
    pen('M28 31H48M28 40H48', ink, 0.9),
    solid('M32 64V52Q32 45 38 44Q44 45 44 52V64Z'),
    pen('M30.6 64V51Q30.6 43 38 42Q45.4 43 45.4 51V64', brick, 1),
    // the old riverbed's garden: lawn, path and palms
    solid('M0 64H76V76H0Z', accent),
    solid('M30 64H46L52 76H24Z', sand),
    pen('M0 64H76', ink, 1.2),
    pen('M4 69H18M8 73H22M56 69H70M58 73H72', sky, 0.9),
    palm(5, 70, 30, 2, 0.9),
    palm(71, 70, 32, -2, 0.9),
  )
}

function albufera() {
  return flat(
    skyPrint(54, 30, 10, 'M0 10H22M6 13H30M46 8H76'),
    gulls(30, 18, 0.75),
    // the far shore and the lagoon
    solid('M0 46V43L8 41 16 42 26 40 40 42 54 41 66 42 76 40V46Z', dusk),
    water(46),
    pen('M40 49H68M44 52H64M47 55H61', sun, 1.3),
    // the barraca: whitewashed walls under a steep thatch
    solid('M0 58V50Q14 47 30 50L32 58Z'),
    solid('M6 50V38H24V50Z', white),
    solid('M4 39 15 20 26 39Z', sand),
    pen('M4 39 15 20 26 39Z', ink, 0.9),
    pen('M8 34 15 22M11 36 15.6 27M19 36 15 27M22 34 15 22', brick, 0.7),
    solid(arch(12.6, 50, 4.8, 8) + box(8.4, 42, 2.4, 2.6) + box(20, 42, 2.4, 2.6)),
    pen('M15 20V17', ink, 1),
    // a boat under its lateen sail
    solid('M40 63H70L66 67H44Z'),
    pen('M55 63V36', ink, 1),
    pen('M42 52 68 30', ink, 1),
    solid('M42.6 52.2 67.4 30.6 64 60.6Z', white),
    pen('M42.6 52.2 64 60.6M55 40V58', ink, 0.6),
    pen('M44 70H64M48 73H60', sky, 1),
    // reeds along the shore
    pen('M2 76V62M5 76V60M8 76V63M34 76V65M37 76V63', ink, 0.8),
    solid(box(4.4, 59, 1.2, 3.4) + box(36.4, 62, 1.2, 3.4), brick),
  )
}

function artsCiencies() {
  const W = 92
  // the eye's shell and lid: quadratics standing on the waterline W
  const arc = (x0, x1, top) => (x) => { const t = (x - x0) / (x1 - x0); return t <= 0 || t >= 1 ? W : n(W - 2 * t * (1 - t) * (W - top)) }
  const shell = arc(24, 176, 26)
  const lid = arc(44, 156, 50)
  const columns = Array.from({ length: 22 }, (_, i) => 8 + i * 8.8)
  const louvers = [58, 70, 84, 116, 130, 142].map((x) => `M${x} ${W}L${n(x - (100 - x) * 0.05)} ${n(lid(x) + 1)}`).join('')
  return [
    // the science museum behind: its row of white branching ribs
    line(columns.slice(0, -1).map((x) => `M${n(x)} 50Q${n(x + 4.4)} 38 ${n(x + 8.8)} 50`).join(''), 1.3),
    line(columns.map((x) => `M${n(x)} 50V${shell(x)}`).join(''), 1.15),
    line('M4 34H196', 1.3),
    line(columns.map((x) => `M${n(x)} 34V38`).join(''), 1),
    // the Hemisfèric: shell, glazed lid, the iris
    line(`M24 ${W}Q100 26 176 ${W}`, 2.1),
    line(`M44 ${W}Q100 50 156 ${W}`, 1.6),
    line(louvers, 1.1),
    line(`M84 ${W}Q84 76 100 76Q116 76 116 ${W}`, 1.5),
    // the pool and the reflection that closes the eye
    line(`M2 ${W}H198`, 1.6),
    line(`M24 ${W}Q100 158 176 ${W}M44 ${W}Q100 134 156 ${W}M84 ${W}Q84 108 100 108Q116 108 116 ${W}`, 1.05),
    line('M2 99H20M180 99H198M8 106H22M178 106H192M2 132H198M40 138H160', 1.1),
  ]
}

// ==== Granada • the Alhambra under the Sierra Nevada, the Court of the Lions, the Generalife ====
function alhambra() {
  return flat(
    skyPrint(16, 12, 7, 'M0 24H12M40 6H62M48 9H70'),
    gulls(34, 10, 0.75),
    // the Sierra Nevada and its snow
    solid('M0 40V30L10 24 18 28 30 16 40 22 50 13 60 21 68 17 76 22V40Z', dusk),
    solid('M26.4 19.4 30 16 33.6 19.6 31 19 29.4 20.6ZM46 16.4 50 13 54 16.8 51.4 16.2 50 17.6 48 16ZM65 19 68 17 71 19.4 68.6 19.2Z', white),
    // the hill and its woods
    solid('M0 76V46Q20 40 40 44T76 42V76Z', accent),
    // the walls: Torre de la Vela, the Alcazaba, Charles V's palace, Comares and the long curtain
    solid('M0 50V42H4V30H14V38H26V42H46V26H56V38H62V33H68V38H76V50Z', brick),
    solid(merlons(4, 14, 30, 1.8, 1.4, 2) + merlons(14, 26, 38, 1.8, 1.4, 1.8) + merlons(46, 56, 26, 1.8, 1.4, 2) + merlons(62, 68, 33, 1.6, 1.2, 1.8), brick),
    solid('M28 42V35H42V42Z', sand),
    pen('M28 35H42', ink, 0.8),
    solid(windows(3, 30, 37, 4.4, 1.8, 2.4)),
    solid('M4 30H6V50H4ZM46 26H48V50H46ZM62 33H63.6V50H62Z', sand),
    solid(arch(8, 38, 2.4, 4) + arch(49.4, 33, 2, 3.6) + arch(52.4, 33, 2, 3.6) + arch(16, 46, 2, 3.4) + arch(66, 46, 2, 3.4)),
    pen('M0 50H76', ink, 1),
    solid('M0 54Q8 48 16 53Q24 48 32 53Q40 49 48 53Q56 48 64 53Q70 49 76 52V58H0Z', ink),
    cypress(22, 54, 0.62),
    cypress(58, 54, 0.7),
    cypress(66, 55, 0.5),
    // the Albaicín's white houses below
    solid('M0 76V64H12V62H24V66H36V61H50V65H62V62H76V76Z', white),
    solid('M-1 64 6 60 13 64ZM11 62 18 58 25 62ZM35 61 43 57 51 61ZM61 62 69 58 77 62Z', brick),
    solid(windows(2, 3, 67, 5, 2, 2.6) + windows(2, 15, 66, 5, 2, 2.6) + windows(3, 38, 65, 5, 2, 2.6) + windows(2, 64, 66, 5, 2, 2.6)),
    pen('M0 72H76', sand, 1),
    cypress(30, 72, 0.5),
  )
}

function leones() {
  // a marble lion in profile, facing right (dir 1) or left (-1), its paws on y
  const lion = (x, y, dir, k = 1.6) => group([n(dir * k), 0, 0, k, x, y], flat(
    pen('M-5.5 -5Q-7.6-5.6 -7.2-8.4', sand, 1),
    solid('M-5.5 0V-4.6Q-5.5-6.6-3.5-6.6H2.6V0H1.2V-3H-3.8V0Z', sand),
    pen('M-5.5 0V-4.6Q-5.5-6.6-3.5-6.6H1', ink, 0.45),
    disc(2.8, -6.8, 3.2, brick),
    pen('M0.6 -9.2Q2.8 -7 1.6 -4M2.4 -9.8Q4.2 -7.4 3.2 -4.2', sand, 0.5),
    solid('M3.6 -8.8h2.4q1 0 1 1v2.4q0 1-1 1h-2.4Z', sand),
    disc(5.4, -7.5, 0.4, ink),
  ))
  // a lion facing out of the fountain towards us
  const front = (x) => flat(
    solid(box(n(x - 3.2), 58, 2.6, 8) + box(n(x + 0.6), 58, 2.6, 8), sand),
    pen(`M${x} 59V66`, ink, 0.45),
    disc(x, 55.4, 4.2, brick),
    pen(`M${n(x - 2.6)} 52.6Q${n(x - 4.6)} 55.4 ${n(x - 2.8)} 58.6M${n(x + 2.6)} 52.6Q${n(x + 4.6)} 55.4 ${n(x + 2.8)} 58.6`, sand, 0.5),
    disc(x, 56, 2.5, sand),
    solid(circle(n(x - 0.9), 55.2, 0.38) + circle(n(x + 0.9), 55.2, 0.38) + circle(x, 57.4, 0.6)),
  )
  return flat(
    solid('M0 0H76V10H0Z', sky),
    disc(64, 3.6, 3.4),
    // the tiled eaves and the arcade on its slender columns
    solid('M0 9H76V13H0Z', brick),
    pen('M0 13H76', ink, 1.1),
    solid('M0 13H76V40H0Z', sand),
    solid(arcade(8, 1.2, 40, 9.6, 6.6, 23)),
    pen(row(8, 1.2, 9.6, (x) => `M${n(x + 0.4)} 22.4Q${n(x + 3.3)} 18.8 ${n(x + 6.2)} 22.4M${n(x + 0.4)} 25Q${n(x + 3.3)} 22 ${n(x + 6.2)} 25`), sand, 0.7),
    pen(row(9, 0, 9.6, (x) => `M${n(x + 0.6)} 25V40`), white, 1),
    // the pavilion jutting into the court
    solid('M24 7 38 1 52 7Z', brick),
    solid('M27 8H49V40H27Z', sand),
    pen('M24 7H52M27 8.6H49', ink, 1),
    solid(arch(30.4, 40, 4, 20) + arch(36, 40, 4, 23) + arch(41.6, 40, 4, 20)),
    pen('M35.2 40V21M40.8 40V21', white, 1),
    // the marble court and the fountain carried on its lions
    solid('M0 40H76V76H0Z', white),
    pen('M0 40H76', ink, 1),
    pen('M38 66V76M0 70H14M62 70H76', sky, 1.8),
    pen('M4 44H22M54 44H72M4 74H28M48 74H72', sand, 1),
    pen('M38 38V33M38 33.6Q35 34.6 33.6 38.4M38 33.6Q41 34.6 42.4 38.4', sky, 1),
    solid('M31 40.6H45L43.4 38.6H32.6Z', white),
    pen('M31 40.6H45', ink, 0.8),
    solid('M36.4 47V40.6H39.6V47Z', white),
    pen('M36.4 47V40.6M39.6 47V40.6', ink, 0.6),
    solid('M10 46.6H66L62.4 51.4H13.6Z', white),
    pen('M10 46.6H66L62.4 51.4H13.6Z', ink, 0.8),
    lion(19, 66, -1), lion(57, 66, 1),
    front(31.6), front(44.4),
    pen('M8 66H68', ink, 1),
    pen('M6.6 58.6Q5 60 5 63M69.4 58.6Q71 60 71 63', sky, 0.9),
  )
}

function generalife() {
  const jets = [[72, 1], [62, 0.82], [55, 0.66], [50, 0.52], [46.4, 0.42], [43.6, 0.33]].map(([y, k]) => {
    const half = n(2 + 10 * k)
    const lift = n(7 * k)
    return `M${n(38 - half - 1)} ${y}Q${n(38 - half / 2)} ${n(y - lift)} 37.6 ${n(y + 0.6 * k)}M${n(38 + half + 1)} ${y}Q${n(38 + half / 2)} ${n(y - lift)} 38.4 ${n(y + 0.6 * k)}`
  }).join('')
  return flat(
    skyPrint(62, 9, 6, 'M0 6H18M6 9H24'),
    // the pavilion at the end of the water garden and its tower
    solid('M46 20V9H54V20Z', white),
    solid('M45 9.4 50 6 55 9.4Z', brick),
    solid(arch(48.4, 17, 1.4, 4) + arch(50.4, 17, 1.4, 4)),
    solid('M20 20 23 16H53L56 20Z', brick),
    solid('M22 38V20H54V38Z', white),
    solid(arcade(5, 24.4, 36, 6, 3.6, 10)),
    solid(windows(4, 26, 22.6, 7, 2, 2.6)),
    pen('M22 20H54', ink, 1),
    // the side galleries and clipped cypress hedges in perspective
    solid('M0 18L22 30V40L0 56Z', white),
    solid(arcade(3, 2, 50, 6.4, 3, 12), dusk),
    solid('M76 18L54 30V40L76 56Z', white),
    solid('M0 34 22 38 22 42 0 52ZM76 34 54 38 54 42 76 52Z', accent),
    cypress(6, 36, 0.5, accent),
    cypress(14, 38, 0.38, accent),
    cypress(70, 36, 0.5, accent),
    cypress(62, 38, 0.38, accent),
    // the flower beds, the long pool and its arching jets
    solid('M0 52L22 42H34.6L24 76H0Z', accent),
    solid('M76 52 54 42H41.4L52 76H76Z', accent),
    solid([[6, 62], [12, 70], [16, 58], [20, 52], [4, 72], [10, 56], [26, 46], [18, 66]].map(([x, y]) => circle(x, y, 1.2) + circle(76 - x, y, 1.2)).join(''), sun),
    solid([[8, 66], [14, 62], [22, 56], [4, 58], [28, 44], [18, 72]].map(([x, y]) => circle(x, y, 1.1) + circle(76 - x, y, 1.1)).join(''), brick),
    solid('M34.6 42H41.4L46 76H30Z', sand),
    solid('M36.2 42H39.8L42.6 76H33.4Z', sky),
    pen(jets, white, 0.9),
    pen('M38 44V76', white, 0.5),
  )
}

function alhambraPlate() {
  const cyp = (x, y, h) => `M${x} ${y}Q${n(x - h * 0.17)} ${n(y - h * 0.45)} ${x} ${y - h}Q${n(x + h * 0.17)} ${n(y - h * 0.45)} ${x} ${y}`
  return [
    // the Sierra Nevada behind, its snowline
    line('M2 50 18 40 30 44 48 26 62 34 80 18 98 30 116 22 132 32 150 20 166 30 184 26 198 34', 1.3),
    line('M44 30 48 26 52 30M76 22 80 18 84 22M146 24 150 20 154 24', 1.05),
    // Torre de la Vela, the Alcazaba, Charles V's palace, Comares and the curtain wall
    line('M10 96V60H34V78H58V88', 1.6),
    line(crenels(10, 34, 60, 4, 2.6, 4) + crenels(34, 58, 78, 3.6, 2.4, 3.4) + openings(2, 16, 76, 7, 3.6, 8), 1.2),
    line('M62 88V70H96V88M60 70H98', 1.5),
    line(panes(4, 66, 75, 8, 3.4, 5), 1.1),
    line('M100 88V48H126V88', 1.75),
    line(crenels(100, 126, 48, 4, 3, 4) + openings(2, 107, 62, 7, 4, 9) + openings(3, 104, 80, 7, 3.6, 8), 1.2),
    line('M126 80H198M140 80V64H154V80M174 80V68H186V80', 1.5),
    line(crenels(126, 140, 80, 3.4, 2.4, 3) + crenels(154, 174, 80, 3.4, 2.4, 3) + crenels(186, 198, 80, 3.4, 2.4, 3) + crenels(140, 154, 64, 3.4, 2.4, 3) + crenels(174, 186, 68, 3.4, 2.4, 3), 1.15),
    line('M2 96H10M58 88H62M96 88H100', 1.4),
    // the wooded hill under the walls and the cypresses rising from it
    line('M2 104Q6 96 13 100Q18 93 26 98Q32 91 40 97Q47 90 54 96Q61 89 68 95Q75 89 82 95Q90 88 97 95Q104 88 111 94Q118 87 125 93Q132 87 139 92Q146 86 153 91Q160 85 167 90Q174 84 181 90Q188 85 198 90', 1.3),
    line(cyp(30, 112, 30) + cyp(36, 110, 22) + cyp(86, 112, 32) + cyp(140, 110, 28) + cyp(147, 111, 20) + cyp(178, 108, 26), 1.3),
    line('M2 114Q60 108 100 112T198 110', 1.3),
    ground(124),
  ]
}

// ==== Málaga • the Alcazaba over the Roman theatre, espetos on the beach, the coloured cube on the quay ====
function alcazaba() {
  return flat(
    skyPrint(17, 13, 8, 'M0 26H12M36 7H58M44 10H66'),
    gulls(36, 16, 0.75),
    // the hill, Gibralfaro's walls on top
    solid('M0 76V54Q14 48 24 42Q36 30 52 24Q64 18 76 20V76Z', accent),
    solid('M50 26V20H54V17H60V21H66V15H72V19H76V30H50Z', brick),
    solid(merlons(50, 76, 20, 1.6, 1.2, 1.6) + merlons(54, 60, 17, 1.6, 1.2, 1.6) + merlons(66, 72, 15, 1.6, 1.2, 1.6), brick),
    // the Alcazaba climbing in two rings of walls
    solid('M6 58V50H14V46H24V50H40V44H46V58Z', sand),
    solid(merlons(6, 14, 50, 1.6, 1.2, 1.8) + merlons(14, 24, 46, 1.6, 1.2, 1.8) + merlons(24, 40, 50, 1.6, 1.2, 1.8) + merlons(40, 46, 44, 1.6, 1.2, 1.8), sand),
    solid('M20 46V38H28V34H34V38H44V32H50V46Z', brick),
    solid(merlons(20, 28, 38, 1.6, 1.2, 1.8) + merlons(28, 34, 34, 1.6, 1.2, 1.8) + merlons(34, 44, 38, 1.6, 1.2, 1.8) + merlons(44, 50, 32, 1.6, 1.2, 1.8), brick),
    solid(arch(9, 58, 2.4, 4) + arch(42, 58, 2.4, 5) + arch(30.4, 46, 2, 4) + arch(46, 46, 2, 4) + box(17, 50, 2, 2.6)),
    pen('M14 46V58M40 44V58M28 34V46M44 32V46', ink, 0.7),
    solid('M0 62Q10 56 20 60Q30 56 40 60L48 58V64H0Z', ink),
    // the Roman theatre at its foot, rows of seats round the stage
    solid('M8 76Q10 60 38 58Q66 60 68 76Z', sand),
    pen('M12 76Q14 63 38 61.6Q62 63 64 76M17 76Q19 66.6 38 65.4Q57 66.6 59 76M22 76Q24 70 38 69.2Q52 70 54 76', white, 1),
    pen('M38 58V62M26 59.6 27 63M50 59.6 49 63', brick, 0.8),
    solid('M27 76Q29 72.6 38 72.4Q47 72.6 49 76Z', white),
    palm(5, 76, 30, 1, 0.9),
    palm(71, 76, 26, -2, 0.85),
  )
}

function espetos() {
  const sardine = (x, y, a) => group(turn(a, x, y), flat(
    solid('M-5.4 0Q-1.2-2.5 3.6-1L5.8-2.6 5.1 0 5.8 2.6 3.6 1Q-1.2 2.5-5.4 0Z', white),
    pen('M-4.2-0.9Q-0.6-2.1 3.2-0.9', sky, 0.8),
    disc(-3.9, 0, 0.5, ink),
  ))
  const espeto = (x0, y0, x1, y1) => {
    const a = Math.atan2(y1 - y0, x1 - x0)
    return flat(
      pen(`M${x0} ${y0}L${x1} ${y1}`, sand, 0.9),
      ...[0.52, 0.68, 0.84, 1].map((t) => sardine(n(x0 + (x1 - x0) * t), n(y0 + (y1 - y0) * t), n(a + Math.PI / 2))),
    )
  }
  return flat(
    skyPrint(60, 12, 8, 'M0 8H20M6 11H26M30 20H44'),
    gulls(24, 18, 0.75),
    // the sea and a sail out on it
    water(28),
    solid('M8 37H18L16 39H10Z'),
    solid('M13 36.4V29.4L18 36.4Z', white),
    // the beach and the boat full of sand where the fire burns
    solid('M0 50Q38 46 76 50V76H0Z', sand),
    pen('M0 49.6Q38 45.6 76 49.6', white, 1.2),
    solid('M6 60H70Q68 70 60 71H16Q8 70 6 60Z', white),
    solid('M6.6 63H69.4L68.6 65.4H7.4Z', accent),
    solid('M5 58H71V60.4H5Z', brick),
    pen('M5 58H71', ink, 0.9),
    pen('M16 71V73M60 71V73', ink, 1),
    solid('M34 58Q35 52 37 56Q38 49 41 55Q43 47 45 54Q48 48 49 55Q52 50 53 56Q55 52 56 58Z', sun),
    solid('M38 58Q39 54 41 56.6Q43 52 45 56Q47 52.6 49 56.6Q51 54 52 58Z', brick),
    // three canes leaning over the embers, sardines across them
    espeto(12, 58, 40, 33),
    espeto(22, 58, 54, 35),
    pen('M4 74H22M50 74H72', brick, 0.9),
  )
}

function cubo() {
  const tint = [sun, brick, accent, white, sky, sand]
  const cells = (cols, rows, w, h, pick) => Array.from({ length: cols * rows }, (_, i) => {
    const cx = i % cols, cy = Math.floor(i / cols)
    return { d: box(n(cx * w), n(cy * h), w, h), fill: tint[pick(cx, cy) % tint.length] }
  })
  return flat(
    skyPrint(16, 13, 8, 'M0 24H12M36 7H56M44 10H64'),
    gulls(36, 16, 0.75),
    // La Farola on the harbour mole
    solid('M60 50V40H72V50Z', white),
    solid('M62 40V22H70V40Z', white),
    solid('M61 22H71V23.6H61Z'),
    solid('M63 22V17.6H69V22Z', sun),
    solid('M62.6 17.8Q66 13 69.4 17.8Z'),
    pen('M66 13.6V11.6M62 30H70M60 44H72', ink, 0.9),
    pen('M62 40V22M70 40V22M60 50V40M72 50V40', ink, 0.6),
    // the Pompidou cube: a skin of coloured glass
    ...group([1, 0, 0, 1, 18, 24], cells(4, 4, 5.5, 5.5, (x, y) => x * 2 + y * 3 + 1)),
    ...group([1, -0.5, 0, 1, 40, 24], cells(2, 4, 4, 5.5, (x, y) => x * 3 + y * 2 + 4)),
    solid('M18 24 26 20H48L40 24Z', white),
    pen('M18 24H40V46H18ZM40 24 48 20V42L40 46M18 24 26 20H48', ink, 0.9),
    pen('M23.5 24V46M29 24V46M34.5 24V46M18 29.5H40M18 35H40M18 40.5H40M44 22V44M40 29.5 48 25.5M40 35 48 31M40 40.5 48 36.5', ink, 0.5),
    // the white wave of the palm promenade over the quay
    solid('M0 52V50H76V52Z', sand),
    pen('M0 46Q6 42 12 46T24 46T36 46T48 46T60 46T72 46T84 46', white, 2.2),
    pen(row(7, 6, 12, (x) => `M${x} 46.6V51`), ink, 0.8),
    palm(8, 51, 22, 1, 0.8),
    palm(54, 51, 20, -1, 0.75),
    solid('M0 52H76V55H0Z', ink),
    water(55),
    solid('M8 64H30L27 68H11Z', white),
    solid('M14 64V61H24L26 64Z', white),
    pen('M8 64H30', ink, 0.8),
    pen('M40 66H60M46 70H70', sun, 1.2),
  )
}

function manquita() {
  const pilasters = (x0, count, pitch, y0, y1) => row(count, x0, pitch, (x) => `M${x} ${y0}V${y1}M${n(x + 3)} ${y0}V${y1}`)
  return [
    // the finished north tower: shaft, belfry, lantern and cupola
    line('M40 120V54H76V120'),
    line('M38 54H78M42 54V34H74V54M40 34H76'),
    line(openings(2, 46.4, 52, 13, 10, 14) + opening(53, 82, 10, 16) + openings(2, 44, 116, 22, 6, 14), 1.25),
    line('M46 34V22H70V34M45 22H71', 1.5),
    line(openings(3, 49.6, 32, 6, 4, 8), 1.15),
    line('M50 22Q50 10 58 8Q66 10 66 22', 1.5),
    line('M56 8V4H60V8M58 4V0.8', 1.2),
    // the west front between the towers: three portals, columns, the pediment
    line('M76 120V50H140V120'),
    line('M74 50H142M76 56H140', 1.4),
    line('M86 50 108 38 130 50', 1.5),
    line(opening(100, 120, 16, 34) + opening(82, 120, 10, 24) + opening(124, 120, 10, 24), 1.4),
    line(pilasters(94, 1, 0, 60, 118) + pilasters(119, 1, 0, 60, 118) + pilasters(78, 1, 0, 60, 118) + pilasters(135, 1, 0, 60, 118), 1.05),
    line(opening(103, 78, 10, 14) + ring(108, 46.4, 2.6), 1.2),
    line('M96 86 108 80 120 86M78 92H94M122 92H138', 1.2),
    // the south tower left unfinished at the roofline
    line('M140 120V54H176V120'),
    line('M138 54H178M140 48H176', 1.5),
    line(row(9, 142, 4, (x) => `M${x} 48v6`), 1),
    line(openings(2, 146.4, 116, 13, 10, 18) + openings(2, 146.4, 82, 13, 10, 14), 1.25),
    // a palm on the square
    line('M20 124Q24 100 18 78', 1.6),
    line('M18 78Q8 72 2 80M18 78Q10 66 4 66M18 78Q20 64 28 62M18 78Q28 70 34 78M18 78Q14 68 14 60M18 78Q26 76 30 86', 1.3),
    line('M180 120H198M2 120H12', 1.3),
    ground(124),
  ]
}

// ==== Bilbao • the Guggenheim's titanium on the Nervión, the Zubizuri, the miradores of the Casco Viejo ====
function guggenheim() {
  // a titanium form: silver skin, the seams of its panels, ink edge
  const metal = (d, seams) => flat(solid(d, dusk), pen(seams, sky, 0.7), pen(d, ink, 0.8))
  const glass = (d, grid) => flat(solid(d, white), pen(grid, sky, 0.7), pen(d, ink, 0.7))
  return flat(
    skyPrint(14, 11, 7, 'M0 22H8M28 5H46M34 8H52'),
    gulls(26, 18, 0.7),
    // the green hills over the city
    solid('M0 40Q12 30 24 34Q38 26 52 32Q64 26 76 30V54H0Z', accent),
    pen('M30 31Q36 28 42 30M58 29Q64 27 70 29', dusk, 0.9),
    // the stone tower and La Salve bridge under its red arch
    solid('M58 54V14H66V54Z', sand),
    solid('M63.4 14H66V54H63.4Z', brick),
    solid(windows(2, 59.4, 18, 2.2, 1.2, 9)),
    solid('M46 35H76V38.4H46Z'),
    pen('M52 35V24Q52 19 57 19H71Q76 19 76 24V35', brick, 2.6),
    solid('M70 38.4H73V54H70Z'),
    // the museum along the river: limestone, curling titanium, glass between
    solid('M0 54V40H9V54Z', sand),
    pen('M0 44H9M0 49H9', brick, 0.6),
    glass('M24 54V28H38V54Z', 'M27.6 54V28M31.2 54V28M34.8 54V28M24 35H38M24 42H38M24 49H38'),
    metal('M6 54V38Q6 27 14 22.6L20 20.6Q15 28 17 38Q19 46 19 54Z', 'M8 48Q12 46.6 18 47.4M8 42Q11.6 40 17 41M9 35Q12 32 16.4 32.6M11 29Q14 25.6 17.4 25'),
    metal('M20 30Q22 18 34 13.6Q42 11.6 46 15.4Q37 17 33 24Q29 30 26 30Z', 'M23 27Q26 21 32 18M28 27.6Q32 21 38 17.6'),
    metal('M36 54V39Q40 30 50 29.6Q58 30 58 38Q51 38 49 45V54Z', 'M38 50Q42 48.6 48 49.4M38 44Q42 41.6 48 42.4M40 38Q44 34 50 33.6M50 33Q54 33 56 36'),
    metal('M42 54Q50 45.6 60 47Q68 48 76 51.6V54Z', 'M50 52Q56 49.6 64 50.4M64 50Q68 50.4 72 52'),
    // the Nervión and the museum in it
    water(54),
    pen('M6 57H20M24 57H38M42 58H62M8 60.6H18M26 60.6H36M46 61.4H58', dusk, 1.1),
    pen('M52 57.4H74M54 60.4H72', brick, 0.9),
    pen('M8 66H26M34 69H58M14 72H30', white, 0.9),
  )
}

function zubizuri() {
  const P = [[8, 53], [34, 2], [66, 50]]
  const at = (t) => [0, 1].map((k) => (1 - t) ** 2 * P[0][k] + 2 * t * (1 - t) * P[1][k] + t * t * P[2][k])
  const deckY = (x) => { const u = x / 76; return 54 * (1 - u) ** 2 + 2 * u * (1 - u) * 45 + 52 * u * u }
  const cables = repeat(11, (i) => {
    const [x, y] = at(0.12 + i * 0.076)
    return `M${n(x)} ${n(y)}L${n(x + 3)} ${n(deckY(x + 3) - 1)}`
  })
  const arcPath = `M${P[0][0]} ${P[0][1]}Q${P[1][0]} ${P[1][1]} ${P[2][0]} ${P[2][1]}`
  return flat(
    skyPrint(16, 13, 8, 'M0 26H12M30 6H48M38 9H56'),
    gulls(30, 18, 0.75),
    // the green hills and the twin towers on the far bank
    solid('M0 44Q14 34 28 38Q42 32 56 36Q66 32 76 34V56H0Z', accent),
    solid('M48 50V10H55V50ZM58 50V10H65V50Z', white),
    solid(repeat(9, (i) => box(49.6, 13 + i * 4, 3.8, 1.6) + box(59.6, 13 + i * 4, 3.8, 1.6)), sky),
    pen('M48 10H55M58 10H65', ink, 0.9),
    solid('M0 50V44H10V40H18V50ZM68 50V40H76V50Z', dusk),
    // the white arch leaning over the curved deck, its fan of cables
    pen(cables, ink, 0.55),
    pen(arcPath, ink, 3.8),
    pen(arcPath, white, 2.4),
    pen('M0 54Q38 44 76 52', ink, 3.8),
    pen('M0 53.6Q38 43.6 76 51.6', white, 2),
    pen('M0 50.6Q38 40.6 76 48.6', ink, 0.6),
    pen(repeat(15, (i) => { const x = 3 + i * 5; return `M${x} ${n(deckY(x) - 3.2)}V${n(deckY(x) - 1)}` }), ink, 0.5),
    // the quays and the river
    solid('M0 56V53H8V56ZM66 56V50H76V56Z'),
    water(56),
    pen('M18 60H38M24 63H34M44 60H58', white, 0.9),
    pen('M8 68H30M40 71H66', sun, 1.1),
  )
}

function cascoViejo() {
  // a street receding to (38, 42): the left wall's height fraction f at x, and the right wall mirrored
  const yAt = (x, f) => { const top = -4 + (46 * x) / 38, bottom = 76 - (34 * x) / 38; return n(top + f * (bottom - top)) }
  const quad = (x0, x1, f0, f1, side = 1) => {
    const X = (x) => (side > 0 ? x : n(76 - x))
    return `M${X(x0)} ${yAt(x0, f0)}L${X(x1)} ${yAt(x1, f0)}L${X(x1)} ${yAt(x1, f1)}L${X(x0)} ${yAt(x0, f1)}Z`
  }
  const cols = [[1.6, 8.4], [11.6, 16.6], [19.2, 22.8]]
  const rows = [[0.14, 0.3], [0.36, 0.52], [0.58, 0.74]]
  const miradores = (side) => cols.flatMap(([a, b]) => rows.map(([f0, f1]) => quad(a, b, f0, f1, side))).join('')
  const glass = (side) => cols.flatMap(([a, b]) => rows.map(([f0, f1]) => quad(n(a + 0.6), n(b - 0.6), n(f0 + 0.03), n(f1 - 0.03), side))).join('')
  const shops = (side) => cols.map(([a, b]) => quad(a, b, 0.82, 1, side)).join('')
  return flat(
    skyPrint(52, 10, 6, 'M24 4H40M30 7H44'),
    // the cathedral's spire at the end of the street
    solid('M34 32V18H42V32Z', sand),
    solid('M33 18.4 38 2 43 18.4Z'),
    pen('M33.6 14 31.6 8M42.4 14 44.4 8M38 2V-1', ink, 0.9),
    solid(lancet(37, 28, 2, 6), ink),
    // the houses facing up the street
    solid('M27 52V28H49V52Z', white),
    solid('M26 28.6 28 26H48L50 28.6Z', brick),
    solid(windows(3, 29.4, 31, 6.6, 3, 4) + windows(3, 29.4, 38, 6.6, 3, 4) + box(31, 45, 14, 7)),
    // the two walls of tall houses and their glazed balconies
    solid(quad(0, 27, 0, 1), sand),
    solid(quad(0, 27, 0, 1, -1), brick),
    pen(`M14 ${yAt(14, 0)}L14 ${yAt(14, 1)}M62 ${yAt(14, 0)}L62 ${yAt(14, 1)}`, ink, 0.8),
    solid(miradores(1) + miradores(-1), white),
    solid(glass(1) + glass(-1), sky),
    solid(shops(1) + shops(-1)),
    pen(`M0 ${yAt(0, 0.82)}L27 ${yAt(27, 0.82)}M76 ${yAt(0, 0.82)}L49 ${yAt(27, 0.82)}`, ink, 0.9),
    // the cobbled street
    solid('M0 76L27 51.8H49L76 76Z', dusk),
    pen('M38 52V76M32 52 22 76M44 52 54 76M8 70H68M18 61H58M24 56H52', sand, 0.7),
    pen('M27 51.8H49', ink, 0.9),
  )
}

function guggenheimPlate() {
  const scales = (x0, x1, ys) => ys.map((y) => `M${x0} ${y}Q${n((x0 + x1) / 2)} ${y - 4} ${x1} ${y}`).join('')
  return [
    // the limestone block, the curling titanium, the glass atrium
    line('M4 106V78H32V106M4 90H32', 1.6),
    line('M32 106V68Q32 54 46 52Q60 50 62 62V106'),
    line(scales(36, 58, [66, 76, 86, 96]), 1.05),
    line('M62 106V44H84V106'),
    line(row(4, 66.4, 4.4, (x) => `M${n(x)} 106V44`) + 'M62 56H84M62 68H84M62 80H84M62 92H84', 1),
    line('M58 46Q60 26 78 20Q94 16 98 28Q90 26 84 34', 1.75),
    line('M66 30Q74 24 84 24', 1.05),
    line('M84 106V58Q86 42 104 40Q122 40 122 56Q114 54 110 62V106'),
    line(scales(88, 108, [70, 80, 90, 100]) + 'M96 48Q104 44 114 46', 1.05),
    // the long gallery running under the bridge
    line('M110 106Q116 84 136 84Q156 86 172 100L176 106'),
    line(scales(122, 140, [94, 102]) + scales(144, 160, [96, 103]), 1.05),
    // the stone tower and La Salve bridge with its arch
    line('M146 84V30H160V84'),
    line(panes(2, 149, 36, 5, 3, 12) + 'M146 50H160', 1.1),
    line('M136 56H198M136 61H198', 1.6),
    line('M166 56Q176 30 188 56', 2),
    line('M180 61V106M184 61V106', 1.5),
    line('M2 106H198', 1.6),
    river(114),
  ]
}

// ==== San Sebastián • La Concha behind its white railing, a counter of pintxos, the Igueldo funicular ====
function concha() {
  const rings = row(12, 3, 6.4, (x) => circle(x, 67.4, 2.2))
  return flat(
    skyPrint(58, 12, 7, 'M0 8H18M6 11H24M30 20H44'),
    gulls(34, 10, 0.75),
    // Urgull and Igueldo either side of the bay, Santa Clara between
    solid('M0 40V24Q8 20 16 26Q24 32 28 40Z', dusk),
    solid('M48 40Q56 26 68 25Q74 25 76 27V40Z', dusk),
    solid('M66 26V19H71V26Z', white),
    solid(merlons(66, 71, 19, 1.4, 0.8, 1.4), white),
    water(38),
    solid('M30 42Q37 33 46 42Z', dusk),
    solid('M36.4 36V32.4H38.6V36Z', white),
    pen('M8 44H22M50 45H66', white, 0.9),
    // the beach's curve and its striped tents
    solid('M0 56Q38 46 76 56V76H0Z', sand),
    pen('M0 55.6Q38 45.6 76 55.6', white, 1.4),
    solid('M10 55V51.6H15V55ZM24 52V48.6H29V52ZM50 52V48.6H55V52Z', white),
    pen('M11.6 51.6V55M13.4 51.6V55M25.6 48.6V52M27.4 48.6V52M51.6 48.6V52M53.4 48.6V52', accent, 0.8),
    // the white railing of the paseo, ink-edged, and one of its lamps
    pen('M0 62H76M0 72.6H76', ink, 2.6),
    pen('M0 62H76M0 72.6H76', white, 1.4),
    pen(rings, ink, 1.6),
    pen(rings, white, 0.8),
    pen(row(6, 6.2, 12.8, (x) => `M${x} 62.6V72`), ink, 1.4),
    pen(row(6, 6.2, 12.8, (x) => `M${x} 62.6V72`), white, 0.6),
    solid('M0 73.6H76V76H0Z', white),
    pen('M64 76V30', ink, 1.4),
    pen('M64 34Q58 32 57 37M64 34Q70 32 71 37', ink, 0.9),
    disc(57, 38.6, 1.8, white), disc(71, 38.6, 1.8, white), disc(64, 28.6, 2, white),
    pen(circle(57, 38.6, 1.8) + circle(71, 38.6, 1.8) + circle(64, 28.6, 2), ink, 0.6),
    pen('M61 76V73M67 76V73M60 73H68', ink, 1),
  )
}

function pintxos() {
  // a slice of bread with its topping and a toothpick
  const pintxo = (x, y, top) => flat(
    solid(`M${x - 3.4} ${y}V${y - 2.2}Q${x - 3.4} ${y - 3.4} ${x - 2.2} ${y - 3.4}H${x + 2.2}Q${x + 3.4} ${y - 3.4} ${x + 3.4} ${y - 2.2}V${y}Z`, sand),
    solid(`M${x - 3} ${y - 3.2}Q${x} ${y - 6} ${x + 3} ${y - 3.2}Z`, top),
    pen(`M${x + 0.4} ${y - 2.6}V${y - 9}`, ink, 0.6),
  )
  const ham = (x) => flat(
    pen(`M${x} 0V5`, ink, 0.7),
    solid(`M${x - 1} 5H${x + 1}L${x + 3} 13Q${x + 4} 18 ${x} 19Q${x - 4} 18 ${x - 3} 13Z`, brick),
    pen(`M${x - 1.6} 13Q${x} 16 ${x + 1.6} 13`, sand, 0.7),
  )
  return flat(
    // the bar's tiled wall, its shelf of bottles and the hams hung from the beams
    solid('M0 0H76V46H0Z', white),
    pen(row(10, 0, 8, (x) => `M${x} 0V46`) + 'M0 8H76M0 16H76M0 24H76M0 32H76M0 40H76', sky, 0.6),
    solid('M0 0H76V3H0Z'),
    ham(7), ham(16), ham(25),
    solid('M32 26H56V28H32Z', brick),
    solid('M34 26V18Q34 16 35.4 15.4V12H37V15.4Q38.4 16 38.4 18V26ZM40 26V20Q40 18 41.4 17.6V14H43V17.6Q44.4 18 44.4 20V26ZM46 26V18Q46 16 47.4 15.4V12H49V15.4Q50.4 16 50.4 18V26Z', accent),
    solid('M52 26V21H55V26Z', sun),
    // txakoli poured from high over the glass
    group(turn(-0.9, 72, 24), solid('M-2.2 0V-8Q-2.2-10 -1-10.6V-14H1V-10.6Q2.2-10 2.2-8V0Z', accent)),
    pen('M62 17Q62.6 30 63 40', sun, 0.9),
    // the counter and its plates
    solid('M0 46H76V50H0Z', white),
    pen('M0 46H76M0 50H76', ink, 0.9),
    solid('M0 50H76V76H0Z', brick),
    pen('M12 54V76M38 54V76M64 54V76M2 54H74', sand, 0.8),
    solid('M60 46V38H66V46Z', white),
    solid('M60.6 46V41H65.4V46Z', sun),
    pen('M60 46V38M66 46V38', ink, 0.6),
    solid('M4 46Q4 44 8 43.4H46Q50 44 50 46Z', white),
    pen('M4 46Q4 44 8 43.4H46Q50 44 50 46', ink, 0.7),
    pintxo(10, 43.6, accent), pintxo(19, 43.6, sun), pintxo(28, 43.6, brick), pintxo(37, 43.6, dusk), pintxo(45, 43.6, accent),
    // a Gilda: olive, anchovy, a green chilli on a stick
    pen('M71 46V33', ink, 0.6),
    disc(71, 35, 1.6, accent),
    solid('M69.6 37.6H72.4L72 41.6H70Z', sand),
    solid('M70 42H72L71.4 45.6H70.6Z', sun),
  )
}

function igueldo() {
  const slope = -0.5
  const railY = (x) => n(72 + slope * x)
  return flat(
    skyPrint(14, 12, 7, 'M0 24H10M30 6H48M38 9H54'),
    gulls(26, 18, 0.75),
    // the bay below: Urgull, Santa Clara and the city's front
    water(30),
    solid('M0 34V30Q6 24 14 26Q20 28 22 34Z', dusk),
    solid('M24 34Q30 28 36 34Z', dusk),
    pen('M2 38H16M8 42H22M28 40H40', white, 0.9),
    solid('M0 46V40H6V38H12V41H18V39H24V44H30V46Z', white),
    solid(windows(4, 1.6, 42, 6, 1.4, 1.8), dusk),
    // the hillside, the old tower at the top, the track
    solid('M0 76V58L76 24V76Z', accent),
    solid('M58 34V18H70V34Z', white),
    solid(merlons(58, 70, 18, 1.8, 1.2, 1.8), white),
    solid(arch(62.6, 34, 2.8, 5) + box(63, 22, 2, 3)),
    pen('M58 18H70', ink, 0.8),
    pen(`M0 ${railY(0)}L76 ${railY(76)}M0 ${n(railY(0) + 3)}L76 ${n(railY(76) + 3)}`, ink, 0.9),
    pen(repeat(16, (i) => { const x = i * 5; return `M${x} ${railY(x)}l0.6 3` }), ink, 0.7),
    // the wooden car climbing in steps
    group([1, slope, 0, 1, 24, railY(24)], flat(
      solid('M0 0V-9H22V0Z', brick),
      solid('M-0.6-9H22.6V-10.6H-0.6Z'),
      solid(windows(5, 1.4, -7.6, 4.2, 2.8, 4), white),
      pen('M0-2.4H22', sand, 0.9),
      disc(4, 0.8, 1.2, ink), disc(18, 0.8, 1.2, ink),
    )),
    pen('M4 70H18M8 74H22', white, 0.6),
    solid('M2 76Q1 68 7 66Q13 68 12 76ZM46 76Q44 66 51 63Q58 65 57 76Z'),
  )
}

function conchaPlate() {
  const rings = row(15, 8, 13, (x) => ring(x, 105, 4.6))
  return [
    // Urgull, Santa Clara with its lighthouse, Igueldo and its tower
    line('M2 56Q16 46 30 50Q44 56 54 72', 1.5),
    line('M86 72Q100 54 118 72', 1.6),
    line('M101 60V52H105V60M100 52H106', 1.2),
    line('M140 72Q156 46 178 44Q190 44 198 48', 1.5),
    line('M168 45V32H178V45M168 32' + crenels(168, 178, 32, 2.4, 1.4, 2.6).slice(0), 1.3),
    line(crenels(168, 178, 32, 2.4, 1.4, 2.6), 1.1),
    line('M2 72H198', 1.3),
    line('M12 77H40M60 78H84M128 78H160M176 77H196', 1.05),
    // the beach's shell curve
    line('M40 88Q110 76 198 86', 1.4),
    // the railing: rails, rings, posts
    line('M2 96H198M2 114H198', 1.9),
    line(rings, 1.3),
    line(row(5, 14.5, 39, (x) => `M${x} 96V114`) + 'M2 98.6H198', 1.1),
    // the paseo's lamp
    line('M30 120V42'),
    line('M24 120H36M26 116H34', 1.5),
    line('M18 46H42M18 46Q15 46 15 49M42 46Q45 46 45 49M24 46Q30 50 36 46', 1.3),
    line('M12 50H18L17 58H13ZM42 50H48L47 58H43ZM26.6 32H33.4L32.4 40H27.6Z', 1.2),
    line('M15 58V60M45 58V60M30 32V28M30 40V42', 1.1),
    line('M2 120H198', 1.6),
    line('M32 126H168', 1.25),
  ]
}

// ==== Toledo • the cathedral's tower and its crowns, San Martín's bridge over the Tagus, the Puerta de Bisagra ====
function catedral() {
  const crown = (y, w) => `M${n(21 - w)} ${y}` + repeat(4, () => `l${n(w / 4)}-1.8 ${n(w / 4)} 1.8`)
  return flat(
    skyPrint(60, 13, 8, 'M0 32H10M36 6H56M44 9H64'),
    gulls(42, 18, 0.75),
    // the west front: buttresses, rose, three portals
    solid('M28 66V34L45 26 62 34V66Z', sand),
    solid('M55 66V30H62V66Z', brick),
    solid('M30 34V28H33V34ZM56 34V28H59V34Z', sand),
    solid('M29.6 28.4 31.5 22 33.4 28.4ZM55.6 28.4 57.5 22 59.4 28.4Z'),
    disc(45, 38, 4.4, white),
    pen(circle(45, 38, 4.4) + 'M45 33.6V42.4M40.6 38H49.4M41.9 34.9 48.1 41.1M48.1 34.9 41.9 41.1', ink, 0.6),
    solid(lancet(40.6, 66, 8.8, 16) + lancet(31.6, 66, 5.4, 12) + lancet(51, 66, 5.4, 12)),
    pen('M28 48H62', brick, 1.1),
    // the Mozarabic chapel's dome on the stump of the south tower
    solid('M62 66V40H74V66Z', sand),
    solid('M62 40Q62 30 68 29Q74 30 74 40Z', accent),
    solid('M66.8 29.4V26.6H69.2V29.4Z', sand),
    pen('M68 26.6V24M62 40H74', ink, 0.9),
    solid(lancet(66.4, 52, 3.2, 7)),
    // the tower: square stages, the octagon, the spire and its three crowns
    solid('M14 66V28H28V66Z', sand),
    solid('M24 28H28V66H24Z', brick),
    solid(lancet(17, 44, 3, 8) + lancet(17, 58, 3, 8) + lancet(17.4, 36, 2.2, 6) + lancet(20.6, 36, 2.2, 6)),
    pen('M14 28H28M14 46H28', ink, 1),
    solid('M15.6 28V19H26.4V28Z', white),
    solid(lancet(17.4, 27, 2, 6) + lancet(20, 27, 2, 6) + lancet(22.6, 27, 2, 6)),
    solid('M16.4 19.4 21 1.6 25.6 19.4Z'),
    pen(crown(17.6, 4.4) + crown(12.4, 3.2) + crown(7.6, 2), sun, 0.8),
    pen('M21 1.6V-1M15.6 19.4H26.4', ink, 0.9),
    // the square in front
    solid('M0 66H76V76H0Z', sand),
    pen('M0 66H76', ink, 1.1),
    pen('M4 70H30M38 72H70M10 74H28', brick, 0.9),
    solid('M0 66V50H8V66Z', white),
    solid('M-1 50.4 4 47 9 50.4Z', brick),
    solid(box(2, 54, 3, 4) + box(2, 60, 3, 4)),
  )
}

function sanMartin() {
  return flat(
    skyPrint(16, 12, 7, 'M0 22H10M32 6H52M40 9H60'),
    gulls(48, 16, 0.75),
    // the city on its hill over the gorge, San Juan de los Reyes among the roofs
    solid('M0 46V30Q18 22 38 24Q58 20 76 26V46Z', dusk),
    solid('M18 42V31H27V42ZM28 42V26H38V42ZM52 42V29H63V42ZM64 42V33H76V42Z', white),
    solid('M17 31.4 22.5 27 28 31.4ZM27 26.4 33 22 39 26.4ZM51 29.4 57.5 25 64 29.4ZM63 33.4 69.5 29 76 33.4Z', brick),
    solid('M39 42V22H51V42Z', sand),
    solid('M41.6 22V16H48.4V22Z', sand),
    solid('M41.2 16.4 45 12 48.8 16.4Z'),
    solid(merlons(39, 51, 22, 1.4, 1, 1.4), sand),
    solid(windows(2, 20, 34, 3.6, 1.6, 2.4) + windows(2, 30, 30, 4, 1.6, 2.4) + windows(2, 55, 32, 4, 1.6, 2.4) + windows(2, 67, 36, 4, 1.6, 2.4) + lancet(42.4, 32, 1.8, 6) + lancet(46, 32, 1.8, 6) + lancet(44.2, 21, 1.6, 3.6)),
    // the rocky banks of the gorge
    solid('M0 60V40H14L20 46 22 60ZM56 60 58 46 64 40H76V60Z', dusk),
    solid('M60 60 62 52 68 48 76 50V60Z', ink),
    // the bridge: gate tower, the great arch and its smaller ones
    solid('M6 56V38H62V56Z', sand),
    solid('M2 56V26H16V56Z', sand),
    solid('M12.6 26H16V56H12.6Z', brick),
    solid(merlons(2, 16, 26, 2, 1.6, 2.4) + merlons(16, 62, 38, 2, 1.4, 1.6), sand),
    solid(arch(5.6, 46, 4.4, 9) + box(7.6, 30, 1.6, 3.4)),
    solid('M20 60V52Q20 41 33 40Q46 41 46 52V60Z', accent),
    solid('M50 60V54Q50 49 55 49Q60 49 60 54V60Z', accent),
    pen('M20 52Q20 41 33 40Q46 41 46 52M50 54Q50 49 55 49Q60 49 60 54', brick, 1),
    pen('M16 38H62', ink, 1),
    water(56),
    pen('M24 58H42M28 61H38M50 58H60', sky, 0.9),
    pen('M33 66H50M38 70H58M8 64H20', sun, 1.1),
  )
}

function bisagra() {
  const tiles = (x0, y0) => repeat(4, (j) => repeat(4 - j, (i) => box(n(x0 + 0.6 + i * 2.4 + j * 1.2), n(y0 - 2.2 - j * 2.6), 1.2, 1.2)))
  const tiled = (x) => flat(
    solid(`M${x} 30V22H${x + 10}V30Z`, sand),
    solid(`M${x - 0.6} 22.4 ${x + 5} 10 ${x + 10.6} 22.4Z`, accent),
    solid(tiles(x, 22.4), white),
    pen(`M${x + 5} 10V7M${x - 0.6} 22.4H${x + 10.6}`, ink, 0.9),
    disc(x + 5, 6.4, 0.8, sun),
  )
  const round = (x) => flat(
    solid(`M${x} 64V34H${x + 16}V64Z`, sand),
    solid(`M${x + 11} 34H${x + 16}V64H${x + 11}Z`, brick),
    solid(merlons(x - 1, x + 17, 34, 2, 1.6, 2.6), sand),
    pen(`M${x - 1} 34H${x + 17}`, ink, 1),
    solid(box(x + 6.6, 42, 2, 4) + box(x + 6.6, 52, 2, 4)),
  )
  return flat(
    skyPrint(38, 11, 6, 'M0 8H20M6 11H24M52 6H76'),
    // the inner gate's towers and their glazed tile roofs behind
    tiled(14),
    tiled(52),
    solid('M24 38V24H52V38Z', sand),
    solid(merlons(24, 52, 24, 2, 1.6, 2), sand),
    // the outer gate: two round towers and the great arch between
    solid('M22 64V32H54V64Z', sand),
    solid(merlons(22, 54, 32, 2.2, 1.6, 2.6), sand),
    pen('M22 32H54M22 40H54', ink, 0.9),
    solid('M29 64V50Q29 41 38 41Q47 41 47 50V64Z'),
    pen('M27 64V50Q27 39 38 39Q49 39 49 50V64', brick, 1),
    solid(box(30, 34, 16, 4.2), white),
    pen('M33 36.2H43', brick, 1),
    round(6),
    round(54),
    // the road through it
    solid('M0 64H76V76H0Z', dusk),
    solid('M0 64H76V67H0Z', sand),
    pen('M6 71.5h8m6 0h8m6 0h8m6 0h8m6 0h8', white, 1.1),
  )
}

function toledoPlate() {
  const crown = (y, w) => `M${n(57 - w)} ${y}` + repeat(4, () => `l${n(w / 4)}-3 ${n(w / 4)} 3`)
  // a house's gabled top, fading into the roofs below it
  const house = ([x0, x1, top]) => `M${x0} ${top + 9}V${top}L${n((x0 + x1) / 2)} ${top - 4}L${x1} ${top}V${top + 9}`
  const back = [[8, 22, 92], [22, 38, 88], [38, 52, 94], [62, 78, 90], [78, 96, 86], [96, 112, 92], [172, 186, 90], [186, 198, 94]]
  const front = [[2, 16, 102], [16, 32, 100], [66, 84, 100], [84, 100, 102], [100, 116, 99], [116, 132, 102], [154, 170, 100], [170, 186, 102], [186, 198, 100]]
  return [
    // the Alcázar on the crown of the hill, its four spired corners
    line('M112 84V48H172V84'),
    line('M110 48H174'),
    line('M112 48V36H122V48M162 48V36H172V48M140 48V40H144V48', 1.6),
    line('M111 36.6 117 22 123 36.6M161 36.6 167 22 173 36.6M117 22V17M167 22V17', 1.4),
    line(panes(6, 126, 54, 6.4, 3, 5) + panes(6, 126, 66, 6.4, 3, 5) + panes(6, 126, 76, 6.4, 3, 4), 1.05),
    // the cathedral's tower and its crowned spire
    line('M52 98V48H62V98'),
    line('M53 48V38H61V48M52 48H62', 1.5),
    line('M53 38 57 6 61 38M57 6V1', 1.5),
    line(crown(31, 6.2) + crown(22, 4.6) + crown(14, 3), 1.05),
    line(pointed(55, 62, 4, 10) + pointed(55, 82, 4, 12), 1.15),
    // the roofs tumbling down the hill
    line(back.map(house).join('') + 'M112 84V92M172 84V90', 1.3),
    line(front.map(house).join(''), 1.4),
    line([...back, ...front].map(([x0, x1, top]) => rect(n((x0 + x1) / 2 - 2.6), top + 2, 2, 3) + rect(n((x0 + x1) / 2 + 0.6), top + 2, 2, 3)).join(''), 0.95),
    line('M2 111H28M150 111Q176 110 198 114', 1.4),
    // the Tagus and the Alcántara bridge with its gate tower
    line('M30 130V108H50V130M28 108H52', 1.6),
    line(crenels(30, 50, 108, 3, 2.4, 3.4) + opening(35, 130, 10, 14), 1.2),
    line('M50 113H150M50 117H150', 1.5),
    line('M58 130Q80 100 102 130M110 130Q122 112 134 130M150 117V130', 1.5),
    line('M2 130H198M14 136H60M130 136H186', 1.2),
  ]
}

// ==== Palma • La Seu over the Parc de la Mar, Bellver's round castle, the Sóller train ====
function laSeu() {
  const buttress = (x, top) => flat(
    solid(box(x, top, 3.2, 52 - top), sand),
    solid(box(n(x + 2), top, 1.2, 52 - top), brick),
    solid(`M${x} ${top}l1.6-6 1.6 6Z`, sand),
    pen(`M${n(x + 1.6)} ${top - 6}v-1.6`, ink, 0.7),
  )
  return flat(
    skyPrint(16, 12, 7, 'M0 24H10M34 6H54M42 9H62'),
    gulls(30, 10, 0.7),
    // the nave's high walls and great windows
    solid('M8 52V22H62V52Z', sand),
    solid(lancet(13.6, 40, 3.2, 14) + lancet(21.6, 40, 3.2, 14) + lancet(29.6, 40, 3.2, 14) + lancet(37.6, 40, 3.2, 14) + lancet(45.6, 40, 3.2, 14) + lancet(53.6, 40, 3.2, 14)),
    pen('M8 22H62', ink, 0.9),
    // the east gable and its rose
    solid('M58 52V22L66 12 74 22V52Z', sand),
    solid('M71 22V52H74V22Z', brick),
    disc(66, 27, 4, white),
    pen(circle(66, 27, 4) + 'M66 23V31M62 27H70M63.2 24.2 68.8 29.8M68.8 24.2 63.2 29.8', ink, 0.6),
    solid(lancet(64.4, 46, 3.2, 10)),
    // the buttresses and their pinnacles
    buttress(9, 18), buttress(17, 16), buttress(25, 16), buttress(33, 16), buttress(41, 16), buttress(49, 16), buttress(56, 18),
    // the chapels along the aisle
    solid('M8 52V42H62V52Z', sand),
    solid(arcade(7, 10.6, 52, 7.6, 3, 6, lancet)),
    pen('M8 42H62', brick, 1.1),
    // the bell tower
    solid('M0 52V20H8V52Z', sand),
    solid('M5.6 20H8V52H5.6Z', brick),
    solid(merlons(0, 8, 20, 1.6, 1.2, 1.6), sand),
    solid(arch(1.6, 28, 2.4, 5) + arch(1.6, 40, 2.4, 5)),
    // the sea wall, its palms, and the lake below
    solid('M0 52H76V58H0Z', sand),
    pen('M0 52H76', ink, 1),
    pen('M0 55H76', brick, 0.8),
    palm(4, 53, 16, 1, 0.75),
    palm(70, 53, 18, -1, 0.8),
    water(58),
    pen('M12 61H22M28 61H40M46 61H58M16 64.4H54M24 68H46', sand, 1),
    pen('M4 72H20M54 72H72', white, 0.9),
  )
}

function bellver() {
  // a stone pine: a leaning trunk under a lumpy, flat-topped crown
  const pine = (x, y, r) => flat(
    pen(`M${x} ${y}Q${n(x + r * 0.1)} ${n(y - r * 0.8)} ${n(x + r * 0.3)} ${n(y - r * 1.4)}`, ink, 0.9),
    solid(circle(n(x - r * 0.7), n(y - r * 1.6), n(r * 0.75)) + circle(n(x + r * 0.3), n(y - r * 1.9), n(r * 0.85)) + circle(n(x + r * 1.1), n(y - r * 1.5), n(r * 0.7))),
    solid(box(n(x - r * 1.4), n(y - r * 1.6), n(r * 3.2), n(r * 0.42))),
  )
  return flat(
    skyPrint(14, 12, 7, 'M0 24H8M30 5H50M38 8H58'),
    gulls(66, 30, 0.7),
    // the bay of Palma below the hill, La Seu far off
    solid('M0 46H76V56H0Z', accent),
    pen('M2 49H14M46 50H60M62 53H74', sky, 0.9),
    solid('M0 48V44H4V40H6L7 38 8 40H11V44H16V48Z', dusk),
    solid('M64 50.6H70L69 52H65Z'),
    solid('M67 50.6V47L69 50.6Z', white),
    // the wooded hill
    solid('M0 76V54Q10 50 14 44Q24 43 40 44Q54 44 62 48Q70 52 76 52V76Z', dusk),
    // the castle: round towers on a round wall, the keep on its bridge
    solid('M16 44V27H52V44Q34 48 16 44Z', sand),
    solid('M43 27H52V44Q48 45.4 43 45.6Z', brick),
    solid(merlons(16, 52, 27, 1.8, 1.2, 2), sand),
    solid('M12 44V22H20V44Q16 45.4 12 44Z', sand),
    solid(merlons(12, 20, 22, 1.6, 1, 1.8), sand),
    solid('M30 45V24H38V45.6Z', sand),
    solid(merlons(30, 38, 24, 1.6, 1, 1.8), sand),
    solid('M35.4 24H38V45.6H35.4Z', brick),
    solid('M58 44V8H68V44Z', sand),
    solid('M64.6 8H68V44H64.6Z', brick),
    solid(merlons(58, 68, 8, 1.8, 1.2, 2), sand),
    solid('M52 22H58V25.4Q55 23.6 52 25.4Z', sand),
    pen('M52 22H58', ink, 0.8),
    solid(arch(15, 36, 2, 4) + arch(33, 34, 2, 4) + arch(25, 38, 2.4, 5) + arch(46, 38, 2.4, 5) + arch(61.6, 18, 2.4, 4) + arch(61.6, 32, 2.4, 4)),
    pen('M16 30H52M12 26H20M30 28H38M58 12H68', ink, 0.6),
    // umbrella pines down the slope
    pine(6, 60, 4), pine(17, 56, 3.4), pine(52, 56, 3.6), pine(68, 62, 4.4), pine(30, 64, 4.6), pine(44, 70, 4), pine(12, 72, 3.8), pine(60, 76, 3.8), pine(24, 76, 3.4),
  )
}

function tren() {
  const car = (x, w, motor) => flat(
    solid(box(x, 48, w, 12), brick),
    solid(`M${x - 0.6} 48.6 ${x + 1} 46H${x + w - 1}L${x + w + 0.6} 48.6Z`),
    solid(windows(Math.floor((w - 3) / 4.6), x + 2, 50, 4.6, 3, 4.4), white),
    pen(`M${x} 56.6H${x + w}`, sand, 0.9),
    disc(x + 5, 61, 1.6, ink), disc(x + w - 5, 61, 1.6, ink),
    ...(motor ? [pen(`M${x + w / 2 - 3} 46 ${x + w / 2} 41.4 ${x + w / 2 + 3} 46M${x + w / 2 - 2} 41.4H${x + w / 2 + 2}`, ink, 0.7)] : []),
  )
  return flat(
    skyPrint(62, 12, 7, 'M0 8H18M6 11H24M30 20H44'),
    gulls(36, 10, 0.7),
    // the Serra de Tramuntana
    solid('M0 42V30L8 22 14 26 24 12 32 22 40 16 50 26 58 18 66 24 76 20V42Z', dusk),
    solid('M21.4 15.4 24 12 26.6 15.6 24.6 15ZM56 20.4 58 18 60 20.6Z', white),
    // terraces of orange trees
    solid('M0 46V38Q38 34 76 38V46Z', accent),
    pen('M0 42Q38 38 76 42', sand, 0.9),
    solid(row(9, 4, 8.6, (x, i) => circle(x, i % 2 ? 37.4 : 39, 3)), accent),
    solid(row(9, 4, 8.6, (x, i) => circle(n(x - 1), i % 2 ? 36.6 : 38.2, 0.6) + circle(n(x + 1.2), i % 2 ? 38 : 39.6, 0.6)), sun),
    // the overhead wire and its poles
    pen('M0 41.4H76', ink, 0.5),
    pen('M8 41V46M44 41V46', ink, 0.8),
    // the wooden train
    solid('M0 46H76V62H0Z', sand),
    car(4, 32, true),
    car(39, 32, false),
    pen('M36 54H39', ink, 1),
    // the track and the orange trees in front
    solid('M0 62H76V65H0Z'),
    pen(row(15, 2, 5, (x) => `M${x} 65v1.4`), ink, 1),
    solid('M0 66H76V76H0Z', sand),
    orangeTree(6, 76, 6.4),
    orangeTree(70, 76, 6.4),
    pen('M18 70H58M24 73H52', brick, 0.9),
  )
}

function laSeuPlate() {
  const buttresses = [44, 62, 80, 98, 116, 134]
  return [
    // the bell tower
    line('M10 98V30H32V98M8 30H34'),
    line(crenels(10, 32, 30, 3, 1.8, 3) + openings(2, 14, 50, 9, 5, 12) + openings(2, 14, 76, 9, 5, 12), 1.2),
    // the nave between its buttresses and pinnacles
    line('M32 98V44H150V98'),
    line(buttresses.map((x) => `M${x} 98V34L${x + 3} 22L${x + 6} 34V98`).join(''), 1.4),
    line(buttresses.map((x) => `M${x + 3} 22V17`).join(''), 1.1),
    line(buttresses.slice(0, -1).map((x) => pointed(x + 8, 80, 8, 30)).join(''), 1.25),
    line('M32 84H150', 1.3),
    line(buttresses.slice(0, -1).map((x) => pointed(x + 9.5, 96, 5, 9)).join(''), 1.1),
    // the east gable and the great rose
    line('M150 98V44L168 22 186 44V98'),
    line(ring(168, 52, 9) + ring(168, 52, 3.4), 1.3),
    line(repeat(8, (i) => { const a = (i * Math.PI) / 4; return `M${n(168 + 3.4 * Math.cos(a))} ${n(52 + 3.4 * Math.sin(a))}L${n(168 + 9 * Math.cos(a))} ${n(52 + 9 * Math.sin(a))}` }) + pointed(164, 92, 8, 22), 1.05),
    line('M168 22V16', 1.2),
    // the sea wall and the lake with the cathedral in it
    line('M2 98H198M2 106H198', 1.6),
    line('M190 98Q192 86 188 74M188 74Q182 70 176 74M188 74Q186 66 180 64M188 74Q194 68 198 72M188 74Q192 64 196 62', 1.2),
    line('M40 114H150M50 120H140M60 126H130M2 114H30M160 114H198M14 120H40M150 120H190', 1.15),
    line('M70 132H120', 1.1),
  ]
}

// ==== Porto • the Ribeira under the iron bridge, a rabelo with its barrels, the Clérigos tower ====
function ribeira() {
  const house = (x, w, top, wall, frame) => flat(
    solid(box(x, top, w, 62 - top), wall),
    solid(`M${x - 0.4} ${top + 0.4}L${n(x + w / 2)} ${top - 3.4}L${x + w + 0.4} ${top + 0.4}Z`, brick),
    solid(row(2, n(x + w * 0.2), n(w * 0.36), (a) => repeat(4, (i) => box(a, top + 3 + i * 6.4, n(w * 0.24), 4))), frame),
    pen(row(2, n(x + w * 0.16), n(w * 0.36), (a) => repeat(4, (i) => `M${a} ${n(top + 7.6 + i * 6.4)}h${n(w * 0.32)}`)), ink, 0.6),
  )
  return flat(
    skyPrint(16, 10, 6, 'M0 20H10M26 5H40'),
    // the Sé on the hill above
    solid('M0 26V18H4V12H8V18H12V12H16V18H20V26Z', dusk),
    // the Dom Luís I: its iron arch, the upper deck, the struts
    pen('M38 64Q62 -8 92 64M44 64Q64 4 86 64', ink, 1.2),
    pen(repeat(8, (i) => { const x = 46 + i * 4; return `M${x} 13V${n(12 + Math.abs(x - 64) ** 2 * 0.03 + 2)}` }), ink, 0.6),
    pen('M30 12H76', ink, 2.4),
    pen('M30 13.4H76', white, 0.6),
    solid('M30 12V40H34V12Z'),
    // the narrow houses stacked along the quay
    house(0, 9, 30, sun, white),
    house(9, 9, 26, white, ink),
    house(18, 8, 32, accent, white),
    house(26, 9, 28, brick, white),
    house(35, 8, 34, sand, ink),
    house(43, 9, 30, white, ink),
    pen('M0 62H52', ink, 1),
    // the quay, its arcade and the river
    solid('M0 56V62H52V56Z', sand),
    solid(arcade(8, 1.6, 62, 6.4, 3.6, 5)),
    solid('M0 62H76V65H0Z', sand),
    pen('M0 65H76', ink, 0.9),
    water(65),
    // a rabelo moored below
    solid('M44 69H66Q68 69 70 66L68 71H46Z'),
    solid('M48 69V66.6H62V69Z', brick),
    pen('M56 66V58', ink, 0.8),
  )
}

function rabelo() {
  const barrel = (x, y) => flat(
    solid(`M${x - 2.6} ${y}V${y - 4.6}Q${x} ${y - 5.6} ${x + 2.6} ${y - 4.6}V${y}Q${x} ${y + 1} ${x - 2.6} ${y}Z`, brick),
    pen(`M${x - 2.6} ${y - 1.6}Q${x} ${y - 0.8} ${x + 2.6} ${y - 1.6}M${x - 2.6} ${y - 3.4}Q${x} ${y - 2.6} ${x + 2.6} ${y - 3.4}`, ink, 0.5),
  )
  return flat(
    skyPrint(16, 12, 7, 'M0 22H10M30 5H50M38 8H58'),
    gulls(40, 14, 0.7),
    // Gaia's bank: the port lodges, their long roofs and blank boards
    solid('M0 46V30Q20 24 40 28Q60 22 76 26V46Z', dusk),
    solid('M2 46V36H22V46ZM26 46V34H48V46ZM52 46V32H74V46Z', white),
    solid('M1 36.4 4 33H20L23 36.4ZM25 34.4 28 31H46L49 34.4ZM51 32.4 54 29H72L75 32.4Z', brick),
    solid('M5 39H19V41H5ZM29 37H45V39H29ZM55 35H71V37H55Z', accent),
    solid(windows(4, 4, 43, 4.4, 1.6, 2.4) + windows(5, 27.6, 42, 4.2, 1.6, 2.6) + windows(5, 53.6, 40, 4.2, 1.6, 3)),
    water(46),
    // the rabelo: square sail, barrels, the steering platform and its long oar
    pen('M30 60V14', ink, 1.2),
    pen('M14 16H46', ink, 1.1),
    solid('M15 16.6H45L43 44H17Z', white),
    solid('M15.6 24H44.4L44 28H15.8Z', brick),
    pen('M15 16.6H45L43 44H17Z', ink, 0.6),
    barrel(16, 60), barrel(22, 60), barrel(28, 60), barrel(34, 60), barrel(40, 60),
    barrel(19, 55.6), barrel(25, 55.6), barrel(31, 55.6), barrel(37, 55.6),
    solid('M54 54H70V56H54Z'),
    pen('M56 56V60M68 56V60', ink, 0.9),
    pen('M66 54 74 74', ink, 1.3),
    solid('M4 58Q8 60 14 60H58Q66 60 72 54L70 62Q66 66 58 66H16Q8 66 4 58Z'),
    pen('M8 60.6Q12 62.4 16 62.4H58Q64 62.4 69 58', sand, 0.8),
    pen('M10 70H40M18 73H46', sky, 1),
  )
}

function clerigos() {
  const tiles = (x0, x1, y0, y1) => repeat(Math.floor((y1 - y0) / 3), (j) => repeat(Math.floor((x1 - x0) / 3), (i) => `M${n(x0 + 1.5 + i * 3)} ${n(y0 + j * 3)}l1 1.5-1 1.5-1-1.5Z`))
  return flat(
    skyPrint(60, 12, 7, 'M0 8H16M4 11H22M44 26H56'),
    gulls(18, 18, 0.7),
    // the tower: its stages, the bell storey, the lantern and cupola
    solid('M31 66V30H45V66Z', sand),
    solid('M42 30H45V66H42Z', brick),
    pen('M30.4 30H45.6M31 42H45M31 54H45', ink, 1),
    solid(arch(36, 41, 4, 6) + arch(36, 52, 4, 7) + circle(38, 33.2, 1.3)),
    solid('M32 30V19H44V30Z', white),
    solid(arcade(2, 33.6, 29, 5, 3.6, 8)),
    pen('M31 19H45M31.6 24H44.4', ink, 0.9),
    solid('M33.8 19V13H42.2V19Z', sand),
    solid(arch(36.6, 18, 2.8, 4)),
    solid('M33.4 13.4Q38 4 42.6 13.4Z', sand),
    pen('M33.4 13.4Q38 4 42.6 13.4M33.4 13.4H42.6', ink, 0.8),
    pen('M38 6.2V3', ink, 0.9),
    disc(38, 2.4, 1, sun),
    disc(30.6, 18.4, 0.9, sun), disc(45.4, 18.4, 0.9, sun), disc(30.6, 29.4, 0.8, sun), disc(45.4, 29.4, 0.8, sun),
    // the church's baroque front at its foot
    solid('M14 68V48Q14 44 18 44Q20 38 24 38Q28 38 30 44Q34 44 34 48V68Z', sand),
    pen('M14 48Q14 44 18 44Q20 38 24 38Q28 38 30 44Q34 44 34 48', ink, 0.9),
    solid(arch(21.6, 68, 4.8, 10) + arch(16.4, 58, 2.4, 5) + arch(29.2, 58, 2.4, 5) + circle(24, 45, 1.6)),
    // houses dressed in blue-and-white tiles either side
    solid('M48 70V36H76V70Z', white),
    solid(tiles(48, 76, 36, 70), accent),
    solid('M47 36.6 50 33H74L77 36.6Z', brick),
    solid(windows(3, 51, 40, 8.6, 4, 6) + windows(3, 51, 52, 8.6, 4, 6) + box(52, 62, 6, 8), ink),
    pen(row(3, 50.4, 8.6, (x) => `M${x} 46.6h5.2M${x} 58.6h5.2`), ink, 0.9),
    solid('M0 70V38H12V70Z', white),
    solid(tiles(0, 12, 38, 70), sky),
    solid(windows(2, 1.4, 42, 5.6, 3.4, 5) + windows(2, 1.4, 54, 5.6, 3.4, 5)),
    // the steep street
    solid('M0 70L76 64V76H0Z', dusk),
    pen('M0 73.4 76 67.4', sand, 0.9),
  )
}

function domLuis() {
  // the arch's chords: quadratics from the banks to just under the upper deck
  const outer = (x) => { const t = (x - 30) / 140; return n((1 - t) ** 2 * 122 + 2 * t * (1 - t) * -62 + t * t * 122) }
  const inner = (x) => { const t = (x - 42) / 116; return n((1 - t) ** 2 * 122 + 2 * t * (1 - t) * -34 + t * t * 122) }
  return [
    // the upper deck and its piers on both banks
    line('M2 26H198M2 31H198', 1.75),
    line('M18 31V122M24 31V122M176 31V122M182 31V122', 1.5),
    line('M18 52H24M18 76H24M18 100H24M176 52H182M176 76H182M176 100H182', 1.1),
    // the iron arch, its two chords and their lattice
    line('M30 122Q100 -62 170 122', 2),
    line('M42 122Q100 -34 158 122', 1.5),
    line(repeat(12, (i) => { const x = 44 + i * 10; return `M${x} ${inner(x)}L${x + 5} ${outer(x + 5)}` }), 1),
    // posts up to the upper deck, hangers down to the lower one
    line(repeat(13, (i) => { const x = 52 + i * 8; return outer(x) > 33 ? `M${x} 31V${outer(x)}` : '' }), 1.05),
    line('M30 100H170M30 104H170', 1.6),
    line(repeat(11, (i) => { const x = 56 + i * 8.8; return inner(x) < 98 ? `M${n(x)} ${inner(n(x))}V100` : '' }), 1),
    // the Serra do Pilar's round church over the left bank
    line('M4 26V16H22V26M3 16H23M5 16Q13 4 21 16M12 8V4M10 6H14', 1.25),
    // the river
    line('M2 122H198', 1.5),
    line('M17 128H66M91 128H118M147 128H186M54 134H101M123 134H154', 1.2),
  ]
}

export const world04 = [
  {
    id: 'madrid',
    names: names('Madrid', 'Мадрид', 'Мадрид'),
    aliases: ['madrid', 'мадрид', 'madri', 'madryt'],
    latin: 'MADRID',
    nation: 'ESPAÑA',
    value: '€1,75',
    engraving: { width: 200, height: 140, layers: puertaDeAlcala() },
    stamps: [
      stamp('METRÓPOLIS', names('Metrópolis on Gran Vía', 'Здание Метрополис на Гран-Виа', 'Будинок Метрополіс на Гран-Віа'), metropolis()),
      stamp('PLAZA MAYOR', names('Plaza Mayor', 'Пласа-Майор', 'Пласа-Майор'), plazaMayor()),
      stamp('RETIRO', names('Crystal Palace in the Retiro', 'Хрустальный дворец в Ретиро', 'Кришталевий палац у Ретіро'), retiro()),
    ],
  },
  {
    id: 'seville',
    names: names('Seville', 'Севилья', 'Севілья'),
    aliases: ['sevilla', 'seville', 'севилья', 'севілья', 'séville', 'siviglia', 'sevilha', 'sewilla'],
    latin: 'SEVILLA',
    nation: 'ESPAÑA',
    value: '€1,75',
    engraving: { width: 200, height: 140, layers: giraldaPlate() },
    stamps: [
      stamp('GIRALDA', names('The Giralda and orange trees', 'Хиральда и апельсиновые деревья', 'Хіральда й апельсинові дерева'), giralda()),
      stamp('PLAZA DE ESPAÑA', names('Plaza de España', 'Площадь Испании', 'Площа Іспанії'), plazaDeEspana()),
      stamp('TORRE DEL ORO', names('Torre del Oro on the river', 'Золотая башня у реки', 'Золота вежа біля річки'), torreDelOro()),
    ],
  },
  {
    id: 'valencia',
    names: names('Valencia', 'Валенсия', 'Валенсія'),
    aliases: ['valencia', 'valència', 'валенсия', 'валенсія', 'valenza', 'walencja', 'valência'],
    latin: 'VALÈNCIA',
    nation: 'ESPAÑA',
    value: '€1,75',
    engraving: { width: 200, height: 140, layers: artsCiencies() },
    stamps: [
      stamp('HEMISFÈRIC', names('L’Hemisfèric', 'Планетарий Эмисферик', 'Планетарій Емісферик'), hemisferic()),
      stamp('TORRES SERRANS', names('Serranos Towers', 'Башни Серранос', 'Вежі Серранос'), serrans()),
      stamp('ALBUFERA', names('Barraca on the Albufera', 'Хижина-баррака на Альбуфере', 'Хатина-баррака на Альбуфері'), albufera()),
    ],
  },
  {
    id: 'granada',
    names: names('Granada', 'Гранада', 'Гранада'),
    aliases: ['granada', 'гранада'],
    latin: 'GRANADA',
    nation: 'ESPAÑA',
    value: '€1,75',
    engraving: { width: 200, height: 140, layers: alhambraPlate() },
    stamps: [
      stamp('ALHAMBRA', names('The Alhambra and the Sierra Nevada', 'Альгамбра и Сьерра-Невада', 'Альгамбра й Сьєрра-Невада'), alhambra()),
      stamp('LEONES', names('Court of the Lions', 'Львиный дворик', 'Дворик левів'), leones()),
      stamp('GENERALIFE', names('Generalife water garden', 'Сады Хенералифе', 'Сади Генераліфе'), generalife()),
    ],
  },
  {
    id: 'malaga',
    names: names('Málaga', 'Малага', 'Малага'),
    aliases: ['málaga', 'malaga', 'малага'],
    latin: 'MÁLAGA',
    nation: 'ESPAÑA',
    value: '€1,75',
    engraving: { width: 200, height: 140, layers: manquita() },
    stamps: [
      stamp('ALCAZABA', names('Alcazaba & Roman theatre', 'Алькасаба и римский театр', 'Алькасаба й римський театр'), alcazaba()),
      stamp('ESPETOS', names('Sardines grilled on the beach', 'Сардины на шпажках на пляже', 'Сардини на шпажках на пляжі'), espetos()),
      stamp('EL CUBO', names('The Pompidou cube on the port', 'Куб Центра Помпиду в порту', 'Куб Центру Помпіду в порту'), cubo()),
    ],
  },
  {
    id: 'bilbao',
    names: names('Bilbao', 'Бильбао', 'Більбао'),
    aliases: ['bilbao', 'bilbo', 'бильбао', 'більбао'],
    latin: 'BILBAO',
    nation: 'ESPAÑA',
    value: '€1,75',
    engraving: { width: 200, height: 140, layers: guggenheimPlate() },
    stamps: [
      stamp('GUGGENHEIM', names('Guggenheim on the Nervión', 'Гуггенхайм на реке Нервьон', 'Ґуґґенгайм на річці Нервіон'), guggenheim()),
      stamp('ZUBIZURI', names('Zubizuri footbridge', 'Мост Субисури', 'Міст Субісурі'), zubizuri()),
      stamp('CASCO VIEJO', names('Old town balconies', 'Балконы Старого города', 'Балкони Старого міста'), cascoViejo()),
    ],
  },
  {
    id: 'san-sebastian',
    names: names('San Sebastián', 'Сан-Себастьян', 'Сан-Себастьян'),
    aliases: ['san sebastián', 'san sebastian', 'donostia', 'donostia-san sebastián', 'donostia-san sebastian', 'donosti', 'сан-себастьян', 'сан себастьян', 'доностия', 'доностія', 'saint-sébastien'],
    latin: 'DONOSTIA',
    nation: 'ESPAÑA',
    value: '€1,75',
    engraving: { width: 200, height: 140, layers: conchaPlate() },
    stamps: [
      stamp('LA CONCHA', names('La Concha bay and railing', 'Бухта Ла-Конча и её ограда', 'Затока Ла-Конча та її огорожа'), concha()),
      stamp('PINTXOS', names('Pintxos on the bar', 'Пинчос на стойке бара', 'Пінчос на барній стійці'), pintxos()),
      stamp('IGUELDO', names('Monte Igueldo funicular', 'Фуникулёр на гору Игельдо', 'Фунікулер на гору Ігельдо'), igueldo()),
    ],
  },
  {
    id: 'toledo',
    names: names('Toledo', 'Толедо', 'Толедо'),
    aliases: ['toledo', 'толедо', 'tolède'],
    latin: 'TOLEDO',
    nation: 'ESPAÑA',
    value: '€1,75',
    engraving: { width: 200, height: 140, layers: toledoPlate() },
    stamps: [
      stamp('CATEDRAL', names('Toledo Cathedral', 'Толедский собор', 'Толедський собор'), catedral()),
      stamp('SAN MARTÍN', names('San Martín bridge over the Tagus', 'Мост Сан-Мартин через Тахо', 'Міст Сан-Мартін через Тахо'), sanMartin()),
      stamp('BISAGRA', names('Puerta de Bisagra', 'Ворота Бисагра', 'Ворота Бісагра'), bisagra()),
    ],
  },
  {
    id: 'palma-de-mallorca',
    names: names('Palma de Mallorca', 'Пальма-де-Майорка', 'Пальма-де-Мальорка'),
    aliases: ['palma', 'palma de mallorca', 'palma de majorca', 'mallorca', 'majorca', 'пальма', 'пальма-де-майорка', 'пальма де майорка', 'пальма-де-мальорка', 'пальма де мальорка', 'майорка', 'мальорка', 'ciutat de mallorca'],
    latin: 'PALMA',
    nation: 'ESPAÑA',
    value: '€1,75',
    engraving: { width: 200, height: 140, layers: laSeuPlate() },
    stamps: [
      stamp('LA SEU', names('La Seu over the sea wall', 'Собор Ла-Сеу над морской стеной', 'Собор Ла-Сеу над морським муром'), laSeu()),
      stamp('BELLVER', names('Bellver Castle', 'Замок Бельвер', 'Замок Бельвер'), bellver()),
      stamp('TREN DE SÓLLER', names('The Sóller train', 'Поезд в Сольер', 'Потяг до Сольєра'), tren()),
    ],
  },
  {
    id: 'porto',
    names: names('Porto', 'Порту', 'Порту'),
    aliases: ['porto', 'oporto', 'порту', 'опорто', 'порто'],
    latin: 'PORTO',
    nation: 'PORTUGAL',
    value: '€0,95',
    engraving: { width: 200, height: 140, layers: domLuis() },
    stamps: [
      stamp('RIBEIRA', names('Ribeira under the Dom Luís I', 'Рибейра под мостом Луиша I', 'Рібейра під мостом Луїша I'), ribeira()),
      stamp('RABELO', names('Rabelo boat with port barrels', 'Лодка рабелу с бочками портвейна', 'Човен рабелу з бочками портвейну'), rabelo()),
      stamp('CLÉRIGOS', names('Clérigos Tower', 'Башня Клеригуш', 'Вежа Клерігуш'), clerigos()),
    ],
  },
]
