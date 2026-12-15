/**
 * World city postage, batch 02 (December 2026): Bruges, Ghent, Luxembourg,
 * and seven French cities (Lyon, Marseille, Nice, Bordeaux, Strasbourg,
 * Toulouse, Montpellier). Three colour prints each in the 76 x 76 window and
 * one landmark plate (200 x 140, strokes only) per city. Landmarks, water and
 * street scenes only: no flags, emblems or anything military.
 * generate.mjs adds the cities to the registry.
 */
import {
  accent, arcade, arch, box, brick, circle, clock, cypress, disc, dusk, flat, gulls, ink, lancet,
  n, names, pen, place, repeat, row, sand, sky, skyPrint, solid, stamp, sun, water, white, windows,
} from './kit.mjs'

// ---- shared furniture for this sheet -------------------------------------------

/** Rotates layers by deg about (cx, cy). */
const turn = (cx, cy, deg, layers) => {
  const a = (deg * Math.PI) / 180
  const c = n(Math.cos(a)), s = n(Math.sin(a))
  return layers.map((layer) => ({ ...layer, t: [c, s, -s, c, cx, cy] }))
}

/** A Flemish step-gabled house standing on base; wall and glass by role. */
function stepHouse(x, w, top, wall, glass, base = 64, steps = 3) {
  const s = n(w / (2 * steps + 1))
  const body = n(top + steps * 3 + 2)
  const outline = `M${x} ${base}V${body}` + repeat(steps, () => `h${s}v-3`) + `v-2h${s}v2` + repeat(steps, () => `v3h${s}`) + `V${base}Z`
  const cols = [n(x + w * 0.2), n(x + w * 0.58)]
  const ww = n(w * 0.22)
  const rows = []
  for (let y = body + 3; y + 5 <= base - 2; y += 7.5) rows.push(n(y))
  return flat(
    solid(outline, wall),
    pen(outline.replace(/V[\d.]+Z$/, ''), ink, 0.8),
    solid(rows.map((y) => cols.map((cx) => box(cx, y, ww, 5)).join('')).join(''), glass),
    pen(rows.map((y) => cols.map((cx) => `M${cx} ${n(y + 2.5)}h${ww}`).join('')).join(''), glass === ink ? wall : ink, 0.5),
    solid(box(n(x + w / 2 - 1.2), n(top + 4), 2.4, 3), glass),
  )
}

/** A swan on the waterline y, facing left. */
function swan(x, y, s = 1) {
  return place(x, y, flat(
    solid('M9 -4.2Q8 0.6 2.5 0.6H-2.6Q-5.8 0.2-5 -2.6Q-3.4 -4.4 0 -3.6Q4 -2.6 9 -4.2Z', white),
    pen('M-4.2 -2.6Q-2 -6.2-3.8 -8.6Q-5 -10.2-3.4 -10.6', white, 1.5),
    solid('M-3.6 -11.2 -6.8 -9.6 -3 -9.8Z', sun),
    pen('M0 -1.8Q3 -1 6.4 -2.8', sky, 0.6),
  ), s)
}

/** A lattice windmill sail along +x from the hub. */
const sail = flat(
  pen('M2 0H27', ink, 1.1),
  solid(box(7, 0.4, 20, 4.4), white),
  pen(box(7, 0.4, 20, 4.4) + repeat(6, (i) => `M${10 + i * 3} 0.4v4.4`) + 'M7 2.6H27', ink, 0.5),
)

// ---- Bruges • the Belfort over the Markt, the reien with swans, a mill on the ramparts

function belfort() {
  const wing = (x0, x1) => flat(
    solid(`M${x0} 64V45H${x1}V64Z`, sand),
    solid(`M${x0} 45V43` + repeat(Math.floor((x1 - x0) / 3), () => 'h1.5v2h1.5v-2') + `V45Z`),
    solid(arcade3(x0, x1)),
    pen(`M${x0} 50H${x1}`, brick, 1),
  )
  function arcade3(x0, x1) {
    const k = Math.floor((x1 - x0 - 2) / 4.5)
    return repeat(k, (i) => lancet(n(x0 + 2 + i * 4.5), 61, 2.4, 6) + box(n(x0 + 2 + i * 4.5), 52.5, 2.4, 3.6))
  }
  return flat(
    skyPrint(62, 16, 9, 'M0 9H20M6 12H24M48 33H76'),
    gulls(6, 20, 0.8),
    // the octagon: three faces of light stone, tall lancets, the pinnacled parapet
    solid('M32 23V7H44V23Z', sand),
    solid('M41 7H44V23H41Z', brick),
    pen('M35 7V23M41 7V23', ink, 0.6),
    solid(lancet(36.4, 20, 3.2, 10)),
    solid('M31 7.6H45V5.4H31Z'),
    solid('M31.2 6 32.2 1.6 33.2 6ZM34.3 6 35.2 2.6 36.1 6ZM39.9 6 40.8 2.6 41.7 6ZM42.8 6 43.8 1.6 44.8 6Z'),
    pen('M38 5.4V0.6', ink, 0.8),
    // the square tower, its corner turrets and clock
    solid('M29 64V22H47V64Z', sand),
    solid('M43 22H47V64H43Z', brick),
    pen('M29 22.6H47M29 36H47', ink, 1.1),
    solid('M27.4 26V17H31.2V26ZM44.8 26V17H48.6V26Z', sand),
    solid('M27 17.4 29.3 10.4 31.6 17.4ZM44.4 17.4 46.7 10.4 49 17.4Z'),
    clock(38, 29.4, 3.7),
    solid(lancet(34.2, 50, 7.6, 11)),
    pen('M38 40V50M34.2 45H41.8', sand, 0.8),
    // the Halle's wings
    wing(8, 29),
    wing(47, 68),
    solid(arch(33.5, 64, 9, 10)),
    // the guild houses on the Markt
    stepHouse(-3, 14, 30, brick, white),
    stepHouse(65, 14, 28, white, ink),
    // the cobbled square
    solid('M0 64H76V76H0Z'),
    pen('M4 67.5H26M34 67.5H70M10 71H46M52 71H66M2 74.5H30M38 74.5H60', sand, 0.9),
  )
}

function reien() {
  return flat(
    skyPrint(60, 14, 8, 'M0 9H18M6 12H24M40 26H58'),
    gulls(32, 8, 0.8),
    // Onze-Lieve-Vrouwekerk: the brick tower and its needle over the trees
    solid('M14 48V18H24V48Z', brick),
    solid('M13.6 18.4 19 1 24.4 18.4Z'),
    solid('M12.6 20V15H15V20ZM23 20V15H25.4V20Z', brick),
    solid('M12.4 15.4 13.8 10.6 15.2 15.4ZM22.8 15.4 24.2 10.6 25.6 15.4Z'),
    pen('M14 18.6H24M14 30H24', ink, 0.9),
    solid(lancet(16.2, 28, 2, 6) + lancet(19.8, 28, 2, 6)),
    solid('M0 52V40Q4 34 9 38Q12 32 17 36Q22 33 26 38Q31 36 32 42V52Z', dusk),
    pen('M5 44V52M13 42V52M22 43V52', accent, 0.8),
    // brick houses standing in the water
    stepHouse(27, 13, 22, brick, white, 52),
    stepHouse(40, 12, 28, white, ink, 52),
    stepHouse(52, 12, 20, brick, sand, 52, 2),
    stepHouse(64, 13, 26, sand, ink, 52),
    solid('M0 52H76V54H0Z'),
    water(54),
    pen('M28 57h10m4 0h8M56 57h14M32 60h6m10 0h6', brick, 1.1),
    pen('M2 57h16M6 60h8', dusk, 1.1),
    // a canal boat and two swans
    solid('M6 63H42L39 67.5H9Z'),
    solid(row(6, 11, 4.6, (x) => circle(x, 61.6, 1.3)), sand),
    pen('M9 63H40', sun, 0.9),
    pen('M38 63V58.4', ink, 0.9),
    disc(38, 57.6, 1.2, white),
    swan(55, 66, 0.9),
    swan(67, 70, 0.75),
    pen('M12 70H38M18 73H34M50 69h10M61 74h10', sun, 1.1),
  )
}

function molen() {
  return flat(
    skyPrint(16, 16, 9, 'M0 28H26M44 8H66M52 11H76'),
    gulls(60, 24, 0.8),
    solid('M0 50Q10 46 20 48T44 46 76 48V60H0Z', dusk),
    cypress(6, 56, 0.8, accent),
    cypress(12, 55, 0.6, accent),
    cypress(66, 54, 0.75, accent),
    // the mill's mound on the old rampart
    solid('M0 64Q22 48 40 49Q60 50 76 60V66H0Z', accent),
    pen('M8 60Q22 52 38 51.6', sun, 0.8),
    // the trestle and the steps up the back
    pen('M33 52 38 43 43 52M38 43V52', ink, 1.2),
    pen('M44 41 53 54M47 41 56 54', ink, 0.9),
    pen(repeat(5, (i) => `M${n(45 + i * 1.8)} ${n(43.6 + i * 2.6)}h3`), ink, 0.7),
    pen('M43 36 60 55', ink, 1.3),
    // the wooden body
    solid('M31 43V22H45V43Z', white),
    solid('M41.5 22H45V43H41.5Z', sand),
    solid('M30 22.6 38 15.4 46 22.6Z'),
    pen('M31 26.6H45M31 30.6H45M31 34.6H45M31 38.6H45', sand, 0.6),
    pen(box(31, 22, 14, 21), ink, 0.8),
    solid(box(36.6, 36, 2.8, 4)),
    // the sails in an X
    ...[42, 132, 222, 312].map((deg) => turn(38, 24, deg, sail)),
    disc(38, 24, 1.9, ink),
    disc(38, 24, 0.8, sun),
    // the canal along the rampart
    water(65),
    pen('M30 68h18M34 71h10M6 70h12M56 70h14', sun, 1.1),
  )
}

// ---- Ghent • the Graslei on the Leie, the Gravensteen, three towers at sundown

function graslei() {
  return flat(
    skyPrint(64, 13, 8, 'M0 8H18M6 11H24M38 22H56'),
    gulls(26, 6, 0.8),
    solid('M0 40V30H6V26H10V40ZM70 40V28H76V40Z', dusk),
    // the Free Boatmen's guild house: a tall pointed front with pinnacles
    solid('M1 54V20L8 6 15 20V54Z', white),
    pen('M1 20 8 6 15 20M8 6V3', ink, 0.9),
    solid('M0.2 21 1 15 1.8 21ZM14.2 21 15 15 15.8 21Z'),
    solid(lancet(5, 18, 6, 8) + windows(2, 3, 24, 6, 4, 8) + windows(2, 3, 36, 6, 4, 8) + arch(5.5, 54, 5, 8)),
    pen('M1 33H15M1 45H15', sand, 1.2),
    // the corn measurers' house: a curved baroque gable
    solid('M15 54V22Q15 18 18 18Q19 12 22.5 10Q26 12 27 18Q30 18 30 22V54Z', sand),
    pen('M15 22Q15 18 18 18Q19 12 22.5 10Q26 12 27 18Q30 18 30 22', ink, 0.9),
    solid(windows(3, 16.8, 25, 4.4, 2.6, 6) + windows(3, 16.8, 34, 4.4, 2.6, 6) + windows(3, 16.8, 43, 4.4, 2.6, 6) + box(21.2, 13.4, 2.6, 3.4)),
    // the little toll house
    solid('M30 54V40L35 33 40 40V54Z', brick),
    pen('M30 40 35 33 40 40', ink, 0.9),
    solid(windows(2, 31.8, 43, 4.2, 2.4, 4) + box(34, 48, 2, 6), white),
    // the Spijker: romanesque, big grey steps
    solid('M40 54V26h4v-5h4v-5h6v5h4v5h4V54Z', dusk),
    pen('M40 26h4v-5h4v-5h6v5h4v5h4', ink, 0.9),
    solid(windows(3, 42.6, 32, 5.6, 3, 6) + windows(3, 42.6, 43, 5.6, 3, 6) + box(49.6, 21, 2.8, 3.4)),
    pen('M40 39H62', white, 1),
    // a stepped brick house at the end
    stepHouse(62, 14, 22, brick, white, 54),
    // the quay and the river
    solid('M0 54H76V57H0Z'),
    pen('M0 54.6H76', sand, 0.7),
    water(57),
    pen('M2 60h12m4 0h8M32 60h6m4 0h10M64 60h10', white, 1.1),
    pen('M18 63h10m8 0h8M44 63h10', sand, 1),
    // an open boat moored at the steps
    solid('M30 67H66L63 71H33Z'),
    solid(row(5, 36, 5.6, (x) => circle(x, 65.6, 1.3)), sand),
    pen('M33 67H64', sun, 0.9),
    pen('M8 72H28M40 74H58', sun, 1.1),
  )
}

function gravensteen() {
  const crenels = (x0, x1, y) => `M${x0} ${y}` + repeat(Math.round((x1 - x0) / 3), () => 'v-2h1.5v2h1.5') + `V${y + 2}H${x0}Z`
  const bartizan = (x, y) => flat(
    solid(`M${x - 2.3} ${y}h4.6v6.4q-0.6 1.6-2.3 1.6t-2.3-1.6Z`, white),
    pen(`M${x - 2.3} ${y}h4.6v6.4q-0.6 1.6-2.3 1.6t-2.3-1.6Z`, ink, 0.7),
    solid(crenels(x - 2.6, x + 2.6, y), ink),
    solid(box(x - 0.5, y + 2.4, 1, 2.6)),
  )
  return flat(
    skyPrint(14, 15, 8, 'M0 26H24M44 8H62M50 11H70'),
    gulls(60, 18, 0.8),
    // the keep and its corner turrets
    solid('M36 40V13H58V40Z', sand),
    solid('M53 13H58V40H53Z', dusk),
    solid(crenels(35, 59, 11)),
    solid(windows(3, 39.4, 18, 5.4, 2.2, 5) + lancet(42.6, 34, 3, 7) + lancet(48, 34, 3, 7)),
    bartizan(36, 13),
    bartizan(58, 13),
    // the curtain wall and its bartizans
    solid('M4 58V36H72V58Z', sand),
    solid(crenels(4, 72, 36)),
    solid('M66 36H72V58H66Z', dusk),
    ...[12, 50, 64].map((x) => bartizan(x, 36)),
    solid(repeat(5, (i) => box(30 + i * 7, 44, 1.4, 4)) + repeat(2, (i) => box(66.8 + i * 3, 46, 1.2, 4))),
    // the gatehouse
    solid('M14 58V24H30V58Z', sand),
    solid(crenels(13, 31, 24)),
    solid('M11 58V30H15V58ZM29 58V30H33V58Z', white),
    solid(crenels(10.6, 15.4, 30) + crenels(28.6, 33.4, 30)),
    pen('M11 30V58M15 30V58M29 30V58M33 30V58', ink, 0.6),
    solid(arch(18, 58, 8, 12) + box(19.2, 30, 1.6, 4) + box(24.8, 30, 1.6, 4)),
    pen('M14 44H30', dusk, 1),
    // the Lieve under its walls
    solid('M0 58H76V61H0Z'),
    water(61),
    pen('M6 64h16m6 0h12M48 64h20M12 67h10m8 0h10', sand, 1),
    pen('M18 71h18M44 72h14', sun, 1.1),
  )
}

function drieTorens() {
  return flat(
    solid('M0 0H76V76H0Z', sky),
    disc(54, 40, 11),
    pen('M0 12H20M6 15H28M44 9H66', white, 0.85),
    gulls(36, 10, 0.75),
    // St Bavo, furthest off: the square tower and its corner pinnacles
    solid('M56 48V16H70V48Z', dusk),
    solid('M55 17V11H58V17ZM68 17V11H71V17ZM61.4 17V12H64.6V17Z', dusk),
    solid('M55 11.4 56.5 6 58 11.4ZM68 11.4 69.5 6 71 11.4ZM61.4 12.4 63 7.6 64.6 12.4Z', dusk),
    solid(lancet(59.2, 30, 2.2, 7) + lancet(64.6, 30, 2.2, 7), sky),
    // the belfry: the slate spire, its turrets and the dragon on the vane
    solid('M33 50V22H43V50Z', accent),
    solid('M32.4 22.6 38 4 43.6 22.6Z', ink),
    solid('M31.6 23V18H34V23ZM42 23V18H44.4V23Z', ink),
    solid('M31.4 18.4 32.8 13 34.2 18.4ZM41.8 18.4 43.2 13 44.6 18.4Z', ink),
    pen('M38 4V1.4M36.2 1.6H39.8', sun, 0.9),
    solid(lancet(35.6, 34, 1.8, 6) + lancet(38.6, 34, 1.8, 6), sun),
    // St Nicholas, nearest: the crossing tower with four turrets
    solid('M2 54V36L12 28H28V54Z', ink),
    solid('M10 34V18H26V34Z', ink),
    solid('M9 19V12H12V19ZM24 19V12H27V19ZM16.4 18V8H19.6V18Z', ink),
    solid('M9 12.4 10.5 7 12 12.4ZM24 12.4 25.5 7 27 12.4ZM16.4 8.4 18 1.6 19.6 8.4Z', ink),
    solid(lancet(13, 31, 2.4, 8) + lancet(20.6, 31, 2.4, 8) + lancet(5, 50, 2.6, 7) + lancet(11, 50, 2.6, 7), sun),
    // the roofs along the Leie
    solid('M0 58V50H8V46L12 42 16 46V50H30V44L34 40 38 44V50H48V46L52 42 56 46V50H76V58Z', ink),
    solid(windows(3, 2.6, 52.4, 3.6, 1.6, 2) + windows(3, 33, 51, 3.6, 1.6, 2.4) + windows(4, 58, 52.4, 4.6, 1.6, 2), sun),
    // St Michael's bridge: its balustrade and a lantern
    water(60),
    pen('M44 62H64M48 65H60M51 68H57', sun, 1.3),
    solid('M0 76V66H76V76Z'),
    solid('M0 65H76V68H0ZM0 73H76V76H0Z', sand),
    solid(repeat(19, (i) => `M${n(0.8 + i * 4)} 68h1.6q1 1.4 0 2.5q1 1.1 0 2.5h-1.6q-1-1.4 0-2.5q-1-1.1 0-2.5Z`), sand),
    ...[12, 64].map((x) => flat(
      pen(`M${x} 65V44`, ink, 1.6),
      solid(`M${x - 4} 66h8v-2.4h-8Z`),
      solid(`M${x - 2.4} 44.6h4.8l-0.8-5h-3.2Z`, sun),
      pen(`M${x - 2.4} 44.6h4.8l-0.8-5h-3.2ZM${x - 2.2} 39.4 ${x} 37.4 ${x + 2.2} 39.4`, ink, 0.7),
    )),
  )
}

// ---- Luxembourg • the Pont Adolphe over the Pétrusse, the Grund on the Alzette, the cathedral spires

/** A point on the quadratic curve p0 -> p2 bent toward p1. */
const quad = (p0, p1, p2, t) => [0, 1].map((k) => n((1 - t) ** 2 * p0[k] + 2 * (1 - t) * t * p1[k] + t * t * p2[k]))
/** Round tree crowns along a line: a solid ground under circles. */
const crowns = (x0, x1, y, r, color = accent) => {
  const k = Math.max(1, Math.round((x1 - x0) / (r * 1.5)))
  return solid(box(x0, y, x1 - x0, 76 - y) + repeat(k + 1, (i) => circle(n(x0 + ((x1 - x0) * i) / k), n(y - (i % 2 ? r * 0.3 : 0)), r)), color)
}

function adolphe() {
  // the arch springs at y 70 from x 10 to 66, its crown under the deck at 42
  const inner = [[10, 70], [10, 42], [38, 42]], outer = [[6.4, 70], [6.4, 38.6], [38, 38.6]]
  const mirror = ([x, y]) => [n(76 - x), y]
  const joints = repeat(9, (i) => {
    const t = (i + 1) / 10
    const a = quad(...inner, t), b = quad(...outer, t)
    return `M${a[0]} ${a[1]}L${b[0]} ${b[1]}M${mirror(a)[0]} ${a[1]}L${mirror(b)[0]} ${b[1]}`
  })
  const lamp = (x) => flat(pen(`M${x} 29V21.4`, ink, 0.9), solid(`M${x - 1.4} 21.6h2.8l-0.5-2.6h-1.8Z`, sun), pen(`M${x - 1.6} 19 ${x} 17.8 ${x + 1.6} 19`, ink, 0.7))
  return flat(
    skyPrint(16, 14, 8, 'M0 26H22M38 8H58M46 11H66'),
    gulls(36, 12, 0.8),
    // the savings bank's spire at the far end of the deck
    solid('M60 30V16H69V30Z', sand),
    solid('M66.6 16H69V30H66.6Z', brick),
    solid('M59.4 16.4 64.5 5 69.6 16.4Z'),
    pen('M64.5 5V2.6', ink, 0.8),
    clock(64.5, 21.4, 2.4),
    // the wooded valley of the Pétrusse
    solid('M0 46Q14 40 28 44T56 42 76 44V76H0Z', dusk),
    crowns(8, 68, 60, 3.2, accent),
    // the great arch, its ring of voussoirs and the end piers
    solid('M0 32H76V72H66V70Q66 42 38 42Q10 42 10 70V72H0Z', sand),
    pen('M6.4 70Q6.4 38.6 38 38.6Q69.6 38.6 69.6 70', white, 1.1),
    pen(joints, brick, 0.8),
    pen('M10 70Q10 42 38 42Q66 42 66 70', ink, 1.1),
    pen('M0 37H76', brick, 1),
    // the deck, its balustrade and lamps
    solid('M0 32H76V35H0Z'),
    solid('M0 27.4H76V29H0Z', white),
    pen(repeat(26, (i) => `M${n(1.4 + i * 2.9)} 29V32`), white, 1),
    lamp(14), lamp(38), lamp(54),
    // the wooded slopes and the valley floor under it
    solid('M0 52Q6 54 10 62Q12 68 16 72H0ZM76 52Q70 54 66 62Q64 68 60 72H76Z', accent),
    solid(circle(3, 54, 3.4) + circle(7, 59, 3.2) + circle(73, 54, 3.4) + circle(69, 59, 3.2) + circle(30, 71, 3.4) + circle(38, 69.6, 4) + circle(47, 71, 3.4) + circle(22, 72, 3) + circle(55, 72, 3), accent),
    pen('M3 58V62M8 63V67M73 58V62M68 63V67', dusk, 0.9),
    pen('M22 66Q30 62 38 64Q46 66 54 62', sky, 1.1),
    solid('M0 72H76V76H0Z'),
    pen('M6 74.4H30M40 74.4H70', sand, 0.9),
  )
}

function grund() {
  const roof = (x, w, y, h) => `M${x} ${y}l${n(w * 0.12)} ${-h}h${n(w * 0.76)}l${n(w * 0.12)} ${h}Z`
  return flat(
    skyPrint(64, 12, 7, 'M0 8H18M6 11H24M40 26H56'),
    gulls(40, 8, 0.8),
    // the old town on its rock
    solid('M0 56V30H29L32 36 29.4 42 33 48 30 56Z', dusk),
    solid('M18 30H29L32 36 29.4 42 33 48 30 56H24L26 46 22 40 24 34Z', accent),
    pen('M2 36H16M4 42H20M2 48H18M6 53H24', sand, 0.8),
    solid('M0 30V16H8V30ZM8 30V12H16V30ZM16 30V18H26V30Z', white),
    solid(roof(-1, 10, 16, 4) + roof(7, 10, 12, 4) + roof(15, 12, 18, 4)),
    solid(windows(2, 1.6, 20, 3.4, 1.6, 2.6) + windows(2, 9.6, 16, 3.4, 1.6, 2.6) + windows(3, 17.6, 22, 3, 1.6, 2.6) + windows(2, 1.6, 25, 3.4, 1.6, 2.6) + windows(2, 9.6, 22, 3.4, 1.6, 2.6)),
    pen('M0 30H30', ink, 1),
    // the green slope across the valley
    solid('M30 44Q44 30 58 32Q68 30 76 26V56H30Z', dusk),
    solid(circle(48, 36, 3.6) + circle(55, 34.4, 3) + circle(64, 32, 3.4) + circle(71, 30.4, 3) + circle(36, 41, 2.6), accent),
    // Neumünster abbey and the tower of St John's
    solid('M30 60V46H72V60Z', white),
    solid(roof(29, 44, 46, 5)),
    solid(windows(9, 32, 49, 4.4, 2, 3.4) + windows(9, 32, 54.6, 4.4, 2, 3.4)),
    solid(repeat(4, (i) => box(36 + i * 9, 42, 2.4, 2.4)), white),
    solid('M38 46V26H46V46Z', sand),
    solid('M37.4 26.4Q37.4 21 42 19.4Q46.6 21 46.6 26.4Z'),
    solid('M40.6 19.6V16H43.4V19.6Z', sand),
    solid('M40.2 16.4Q42 11 43.8 16.4Z'),
    pen('M42 11.6V8.6', ink, 0.8),
    clock(42, 31, 2.2),
    solid(arch(40.4, 43, 3.2, 6)),
    // houses on the near bank and the old bridge over the Alzette
    solid('M0 64V54H12V64ZM12 64V50H22V64ZM22 64V56H30V64Z', sun),
    solid('M0 54 6 50 12 54ZM12 50 17 46 22 50ZM22 56 26 52.6 30 56Z', brick),
    solid(windows(2, 2, 57, 4.4, 2, 3) + windows(2, 14, 53, 4.4, 2, 3) + windows(2, 14, 58, 4.4, 2, 3) + box(24.6, 58.6, 2, 3)),
    water(64),
    solid('M30 60H76V64H30Z', sand),
    solid(arch(36, 70, 8, 9) + arch(50, 70, 8, 9) + arch(64, 70, 8, 9), accent),
    solid('M30 64h4v6h-4ZM44 64h6v6h-6ZM58 64h6v6h-6ZM72 64h4v6h-4Z', sand),
    pen('M30 60H76', ink, 1),
    pen('M30 64H76', ink, 0.7),
    pen('M4 68h12M8 72h14M36 73h8M50 73h8M64 73h8', sun, 1.1),
  )
}

function notreDameLux() {
  const spire = (x, base, top, w) => flat(
    solid(`M${n(x - w)} ${base + 0.4}L${x} ${top}L${n(x + w)} ${base + 0.4}Z`),
    pen(`M${n(x - w * 0.72)} ${n(base - (base - top) * 0.28)}H${n(x + w * 0.72)}M${n(x - w * 0.42)} ${n(base - (base - top) * 0.58)}H${n(x + w * 0.42)}`, sun, 0.9),
    pen(`M${x} ${top}V${n(top - 2.6)}`, ink, 0.8),
  )
  return flat(
    skyPrint(15, 16, 8, 'M0 28H24M42 6H60M50 9H72'),
    gulls(56, 26, 0.75),
    // the nave behind the roofs
    solid('M26 52V34H70V52Z', sand),
    solid('M25 34.6 30 29H66L71 34.6Z'),
    solid(lancet(48, 48, 3, 10) + lancet(55, 48, 3, 10) + lancet(62, 48, 3, 10)),
    // the two east spires
    solid('M56 34V22H62V34ZM65 34V24H71V34Z', sand),
    spire(59, 22, 6, 3.4),
    spire(68, 24, 10, 3.4),
    solid(lancet(57.8, 32, 2.4, 6) + lancet(66.8, 32, 2.4, 6)),
    // the west tower and its needle
    solid('M30 52V22H42V52Z', sand),
    solid('M39 22H42V52H39Z', brick),
    pen('M30 22.6H42M30 36H42', ink, 1),
    spire(36, 22, -2, 5),
    disc(36, 29, 2.6, white),
    pen(circle(36, 29, 2.6) + 'M36 27.4V29H37.2', ink, 0.7),
    solid(lancet(33.6, 48, 4.8, 9)),
    // old town roofs and dormers in front
    solid('M0 66V48H14V66ZM14 66V52H30V66ZM44 66V54H58V66ZM58 66V50H76V66Z', white),
    solid('M-1 48.4 3 40H11L15 48.4ZM13 52.4 17 45H27L31 52.4ZM43 54.4 47 47H55L59 54.4ZM57 50.4 61 42H73L77 50.4Z'),
    solid('M4 46V42.6H6.4V46ZM20 49V46H22.4V49ZM64 47V44H66.4V47ZM48 51.6V49H50.4V51.6Z', white),
    solid(windows(2, 2.4, 52, 5.2, 2.4, 4) + windows(2, 2.4, 59, 5.2, 2.4, 4) + windows(3, 16, 55.4, 4.8, 2.4, 4) + windows(3, 16, 61, 4.8, 2.4, 4) + windows(2, 46.4, 57.4, 5.4, 2.4, 4) + windows(3, 60, 53.6, 5.4, 2.4, 4) + windows(3, 60, 60, 5.4, 2.4, 4)),
    solid('M30 66V58H44V66Z', brick),
    solid(arch(34.4, 66, 5.2, 7)),
    solid('M0 66H76V76H0Z'),
    pen('M4 70H28M36 70H72M10 73.6H50', sand, 0.9),
  )
}

// ---- Lyon • Fourvière over the old town, the Saône quays, the night of lights

/** An octagonal Fourvière tower: three faces, a crenellated crown, x its left edge. */
function fourviereTower(x, top, base, w = 8, wall = white) {
  const f = n(w * 0.28)
  return flat(
    solid(box(x, top, w, base - top), wall),
    solid(box(n(x + w - f), top, f, base - top), sand),
    pen(`M${n(x + f)} ${top}V${base}M${n(x + w - f)} ${top}V${base}`, ink, 0.5),
    solid(`M${n(x - 0.6)} ${top}h${n(w + 1.2)}v-1.2H${n(x - 0.6)}Z`),
    solid(`M${n(x - 0.6)} ${n(top - 1.2)}` + repeat(4, () => `v-1.6h${n((w + 1.2) / 8)}v1.6h${n((w + 1.2) / 8)}`) + 'Z'),
    solid(lancet(n(x + w / 2 - 1), n(top + 9), 2, 6) + lancet(n(x + w / 2 - 1), n(top + 18), 2, 6)),
  )
}

function fourviere() {
  return flat(
    skyPrint(62, 14, 8, 'M0 9H18M6 12H24M44 30H60'),
    gulls(36, 4, 0.75),
    // the basilica: rear towers, nave, front towers and the porch
    fourviereTower(16, 16, 36, 6.4, sand),
    fourviereTower(53.6, 16, 36, 6.4, sand),
    solid('M18 36V26H58V36Z', white),
    solid('M17 26.6 22 22H54L59 26.6Z'),
    fourviereTower(20, 20, 46, 8),
    fourviereTower(48, 20, 46, 8),
    solid('M28 46V30H48V46Z', white),
    solid('M27 30.6 38 21 49 30.6Z', sand),
    pen('M27 30.6 38 21 49 30.6Z', ink, 0.9),
    disc(38, 27, 1.6, brick),
    pen('M38 21V17.6M36.6 19H39.4', ink, 0.8),
    solid('M28 34H48V36H28Z'),
    solid(repeat(4, (i) => box(29.6 + i * 5, 36, 2, 10)), brick),
    solid(repeat(3, (i) => arch(32.2 + i * 5, 46, 2.4, 8))),
    // the hill, its gardens and the roofs of Vieux Lyon
    solid('M0 52Q8 46 20 46H56Q68 46 76 50V62H0Z', dusk),
    solid(circle(6, 49, 3.4) + circle(13, 47.4, 3) + circle(62, 47.6, 3.2) + circle(70, 49.4, 3.4) + circle(30, 48.6, 2.4) + circle(46, 48.4, 2.6), accent),
    solid('M0 64V56H10V64ZM10 64V54H20V64ZM20 64V57H32V64ZM32 64V55H44V64ZM44 64V56.6H56V64ZM56 64V54H66V64ZM66 64V56H76V64Z', sun),
    solid('M0 56 5 53.4 10 56ZM10 54 15 51.4 20 54ZM20 57 26 54.4 32 57ZM32 55 38 52.4 44 55ZM44 56.6 50 54 56 56.6ZM56 54 61 51.4 66 54ZM66 56 71 53.4 76 56Z', brick),
    solid(windows(19, 1.6, 59, 4, 1.6, 3), ink),
    solid('M10 54H20V64H10ZM32 55H44V64H32ZM56 54H66V64H56Z', sand),
    solid(windows(2, 12, 57, 4.4, 1.6, 3) + windows(3, 33.6, 58, 4, 1.6, 3) + windows(2, 58, 57, 4.4, 1.6, 3)),
    // the Saône
    water(64),
    pen('M8 67h14m10 0h10M48 67h18M14 70h10M40 71h14', sun, 1.1),
  )
}

function saone() {
  const house = (x, w, top, wall) => flat(
    solid(box(x, top, w, 54 - top), wall),
    solid(`M${n(x - 0.6)} ${top}h${n(w + 1.2)}v-1.6H${n(x - 0.6)}Z`, brick),
    solid(row(Math.floor(w / 3.4), n(x + 1.3), 3.4, (a) => repeat(Math.floor((50 - top) / 6), (j) => box(a, n(top + 3 + j * 6), 1.6, 3.6)))),
    pen(`M${x} ${top}V54`, ink, 0.5),
  )
  return flat(
    skyPrint(16, 12, 7, 'M0 22H22M40 7H60M48 10H70'),
    gulls(54, 16, 0.8),
    // Fourvière's green hill behind the quays
    solid('M0 34Q18 18 44 20Q62 20 76 26V44H0Z', dusk),
    solid(circle(8, 30, 3.6) + circle(16, 25, 3.2) + circle(30, 22, 3.4) + circle(48, 22, 3) + circle(60, 24, 3.4) + circle(70, 27, 3), accent),
    // the tall painted houses along the quay
    house(0, 11, 30, sun),
    house(11, 13, 26, brick),
    house(24, 10, 32, sand),
    house(34, 14, 28, white),
    house(48, 11, 31, sun),
    house(59, 17, 27, brick),
    pen('M5 28.4V26M17 24.4V22M41 26.4V24M66 25.4V23', ink, 1.2),
    // the quay wall, the footbridge and its pylons
    solid('M0 54H76V58H0Z', sand),
    pen('M0 54H76', ink, 1),
    water(58),
    pen('M4 61h10m8 0h12M42 61h10m8 0h12M10 64h8M30 64h14M56 64h8', brick, 1.1),
    solid('M8 66V44H14V66ZM62 66V44H68V66Z', white),
    solid(arch(9.4, 60, 3.2, 8) + arch(63.4, 60, 3.2, 8)),
    pen('M8 44H14M62 44H68', ink, 1.6),
    pen('M0 50Q4 46 11 44M65 44Q72 46 76 50M11 44Q38 62 65 44', ink, 0.9),
    pen(repeat(11, (i) => { const x = 15 + i * 4.6, t = (x - 11) / 54; return `M${n(x)} ${n(44 + 4 * 18 * t * (1 - t))}V64` }), ink, 0.45),
    solid('M0 64H76V66.4H0Z', brick),
    pen('M0 64H76', ink, 0.8),
    pen('M20 70h16M44 72h14M10 74h8', sun, 1.1),
  )
}

function lumieres() {
  // a lumignon on every sill: three little glasses and their flames
  const glasses = (x, y) => repeat(3, (i) => box(n(x + i * 2.2), y - 2.4, 1.5, 2.4))
  const flames = (x, y) => repeat(3, (i) => `M${n(x + 0.75 + i * 2.2)} ${n(y - 4.6)}q0.7 1 0 1.8q-0.7-0.8 0-1.8Z`)
  const facade = (x0, x1, top, wall, lit) => {
    const cols = Math.floor((x1 - x0 - 2) / 8)
    const rows = [top + 6, top + 18, top + 30]
    const each = (draw) => rows.map((y, j) => repeat(cols, (i) => draw(n(x0 + 3 + i * 8), y, j))).join('')
    const pick = (on) => (draw) => rows.map((y, j) => (lit[j] === on ? repeat(cols, (i) => draw(n(x0 + 3 + i * 8), y)) : '')).join('')
    return flat(
      solid(`M${x0} 66V${top}H${x1}V66Z`, wall),
      solid(`M${n(x0 - 0.8)} ${top}h${n(x1 - x0 + 1.6)}v-2H${n(x0 - 0.8)}Z`),
      solid(pick(true)((x, y) => box(x, y, 4, 8)), sun),
      solid(pick(false)((x, y) => box(x, y, 4, 8)), ink),
      pen(pick(true)((x, y) => `M${n(x + 2)} ${y}v8`), brick, 0.6),
      pen(pick(false)((x, y) => `M${n(x + 2)} ${y}v8`), accent, 0.6),
      pen(each((x, y) => `M${n(x - 0.8)} ${y + 8.6}h5.6`), ink, 1.1),
      solid(each((x, y) => glasses(n(x - 0.4), y + 8.1)), white),
      solid(each((x, y) => flames(n(x - 0.4), y + 8.1)), sun),
    )
  }
  return flat(
    solid('M0 0H76V76H0Z', accent),
    disc(62, 11, 6, white),
    solid(repeat(7, (i) => circle([8, 22, 44, 50, 70, 30, 14][i], [6, 12, 5, 16, 24, 4, 18][i], 0.6)), sun),
    // Fourvière lit on its hill
    solid('M0 30Q12 20 30 24Q36 26 40 30V40H0Z', dusk),
    solid('M9 25V14.6H12.6V25ZM21.4 25V14.6H25V25ZM12.6 25V19H21.4V25Z', white),
    solid('M12.2 19.4 17 15.4 21.8 19.4Z', sun),
    solid('M8.6 14.6h4.4v-1h-4.4ZM21 14.6h4.4v-1h-4.4Z'),
    solid(box(10.2, 17, 1.2, 3) + box(22.6, 17, 1.2, 3) + box(14.4, 21, 1.2, 4) + box(18.4, 21, 1.2, 4) + box(16.4, 21, 1.2, 4), sun),
    // the facades, a lumignon on every sill
    facade(-2, 40, 28, sand, [true, false, true]),
    facade(40, 78, 22, white, [false, true, false]),
    pen('M40 22V66', ink, 0.8),
    // the street
    solid('M0 66H76V76H0Z'),
    pen('M6 69h10m10 0h6M44 69h12m8 0h6M12 72.6h8M30 72.6h16M56 72.6h10', sun, 1),
  )
}

// ---- Marseille • Notre-Dame de la Garde, the Vieux-Port, the calanques

/** A stripe-built tower or wall: white stone with bands of the darker stone. */
const stripes = (x, y0, y1, w, color = dusk, pitch = 3.2) => pen(repeat(Math.floor((y1 - y0) / pitch), (i) => `M${x} ${n(y0 + 1.6 + i * pitch)}h${w}`), color, 1)

function bonneMere() {
  return flat(
    skyPrint(15, 16, 8, 'M0 28H22M40 8H58M48 11H68'),
    gulls(60, 24, 0.8),
    // the rock and the old fort walls it stands on
    solid('M0 58Q8 50 18 48L26 40H56L62 46Q70 50 76 52V64H0Z', dusk),
    pen('M18 52 24 46M58 50 62 54M10 56 14 52M66 56 70 54', sand, 0.9),
    solid('M24 44V36H60V44L56 46H28Z', sand),
    pen('M24 36H60', ink, 1),
    // the basilica: striped nave, the dome on its drum
    solid('M28 36V24H46V36Z', white),
    stripes(28, 24, 36, 18),
    solid(arcade(3, 30, 34, 4.4, 2.2, 6)),
    solid('M30 24V20H40V24Z', white),
    solid('M29.4 20.4Q29.4 13 35 12Q40.6 13 40.6 20.4Z', sand),
    pen('M29.4 20.4Q29.4 13 35 12Q40.6 13 40.6 20.4ZM35 12V9.6', ink, 0.8),
    // the bell tower, its belfry and the gilded statue on top
    solid('M44 36V12H54V36Z', white),
    stripes(44, 12, 36, 10),
    solid('M52 12H54V36H52Z', sand),
    solid(arch(46.4, 22, 5.2, 7) + arch(46.4, 32, 5.2, 6)),
    solid('M43.4 12.4h11.2V10.6H43.4ZM45.6 10.6V7.4h6.8v3.2Z'),
    solid('M47.8 7.6 48.4 2.2 49.6 2.2 50.2 7.6Z', sun),
    disc(49, 1.6, 1, sun),
    pen('M47.8 7.6 48.4 2.2 49.6 2.2 50.2 7.6Z', ink, 0.5),
    // the town's tiled roofs below the hill
    solid('M0 76V62L6 58 12 62V60L18 56 24 60V63L30 59 36 63V60L42 56 48 60V62L54 58 60 62V60L66 56 72 60 76 58V76Z', brick),
    solid('M0 76V64H76V76Z', sand),
    solid(windows(10, 2, 66.4, 7.6, 2.4, 3.6) + windows(10, 2, 71.6, 7.6, 2.4, 3.6)),
    pen('M0 64H76', ink, 0.9),
  )
}

/** A pointu, the little double-ended fishing boat, sitting on the line y. */
function pointu(x, y, s, band = accent) {
  return place(x, y, flat(
    solid('M-14 -5Q-13 0-8 1H8Q13 0 14 -5Q0 -3.4-14 -5Z', white),
    pen('M-13.6 -3.2Q0 -1.6 13.6 -3.2', band, 1.4),
    pen('M-14 -5Q0 -3.4 14 -5M-14 -5-15 -7.4M14 -5 15 -7.4', ink, 0.8),
    pen('M-2 -4V-22M-10 -10 6 -24', ink, 0.9),
  ), s)
}

function vieuxPort() {
  return flat(
    skyPrint(60, 13, 8, 'M0 8H20M6 11H26M36 22H54'),
    gulls(26, 6, 0.8),
    // the quay's long front
    solid('M0 48V26H76V48Z', sand),
    solid('M0 26 2 22H74L76 26Z', brick),
    solid('M20 48V22H36V48Z', white),
    solid('M19 22.6 22 19H34L37 22.6Z', brick),
    solid(windows(4, 2, 29, 4.6, 2, 3.4) + windows(4, 2, 35, 4.6, 2, 3.4) + windows(4, 2, 41, 4.6, 2, 3.4)),
    solid(windows(3, 22.4, 25, 4.6, 2, 3.4) + windows(3, 22.4, 31, 4.6, 2, 3.4) + windows(3, 22.4, 37, 4.6, 2, 3.4)),
    solid(windows(8, 38.4, 29, 4.7, 2, 3.4) + windows(8, 38.4, 35, 4.7, 2, 3.4) + windows(8, 38.4, 41, 4.7, 2, 3.4)),
    pen('M0 33H20M36 33H76', white, 0.8),
    solid('M0 48H76V51H0Z'),
    pen(repeat(10, (i) => `M${4 + i * 7.6} 48V51`), sand, 0.6),
    // the masts of the yachts in the harbour
    pen('M6 54V14M14 55V22M22 54V10M44 55V18M52 54V12M64 55V20M70 54V16', ink, 0.75),
    pen('M6 20 13 54M22 16 30 54M52 18 60 54M70 22 76 54', ink, 0.4),
    solid('M2 56H12L11 54H3ZM10 57H20L19 55H11ZM18 56H28L27 54H19ZM40 57H50L49 55H41ZM48 56H58L57 54H49ZM60 57H70L69 55H61ZM66 56H76L75 54H67Z', white),
    water(55),
    // two pointus at the quay steps
    pointu(26, 66, 1, accent),
    pointu(54, 70, 0.9, brick),
    pen('M14 72h12M38 74h10M64 66h8', sun, 1.1),
  )
}

/** An Aleppo pine leaning off a cliff: a crooked trunk from (x, y) and clumps of needles. */
function pine(x, y, s = 1, lean = 1) {
  const k = (v) => n(v * lean)
  return place(x, y, flat(
    pen(`M0 0Q${k(1)} -5 ${k(4)} -8Q${k(6)} -10 ${k(7)} -13M${k(4)} -8 ${k(-1)} -11`, ink, 1.2),
    solid(`M${k(1)} -13Q${k(1.6)} -17 ${k(5)} -17Q${k(7)} -19.4 ${k(10)} -17.6Q${k(13.6)} -17.6 ${k(13)} -14.4Q${k(12)} -12.4 ${k(8)} -12.8Q${k(4)} -11.6 ${k(1)} -13Z` +
      `M${k(-5.6)} -11.4Q${k(-6)} -14.6 ${k(-3)} -14.8Q${k(-1)} -16.4 ${k(1.4)} -14.6Q${k(3)} -12.4 ${k(0)} -11Q${k(-3)} -10 ${k(-5.6)} -11.4Z`, accent),
    pen(`M${k(3)} -15.4Q${k(7)} -16 ${k(11)} -15M${k(-4)} -13Q${k(-2)} -13.8 ${k(0)} -13`, dusk, 0.6),
  ), s)
}

function calanques() {
  return flat(
    skyPrint(40, 18, 9, 'M0 10H20M6 13H24M50 8H76'),
    gulls(18, 24, 0.8),
    // the open sea beyond the inlet, an island on it
    solid('M0 38H76V76H0Z', accent),
    solid('M30 38Q36 33 42 34Q46 34 50 38Z', dusk),
    pen('M4 42h10M54 41h14', sky, 0.9),
    // the white cliffs either side
    solid('M0 76V16Q6 12 12 18L18 24Q24 32 22 42Q20 50 26 58L30 76Z', white),
    solid('M12 18L18 24Q24 32 22 42Q20 50 26 58L30 76H22Q16 60 18 46Q20 34 12 18Z', sand),
    pen('M2 30Q6 34 10 32M4 46Q8 50 14 48M6 62Q10 64 16 62', sand, 0.9),
    solid('M76 76V22Q68 18 62 26L56 34Q50 42 54 52Q50 60 46 76Z', white),
    solid('M62 26L56 34Q50 42 54 52Q50 60 46 76H54Q56 62 60 52Q58 40 62 26Z', sand),
    pen('M66 36Q70 38 74 36M64 50Q68 52 72 50M60 64Q64 66 70 64', sand, 0.9),
    solid('M0 17Q6 11 12 18L14 20Q10 19 7 17Q3 16 0 19.6Z', accent),
    solid('M76 23Q68 17 62 26L61 27.6Q66 23 70 23.4Q73 23.6 76 25.6Z', accent),
    pine(9, 15.6, 0.9, 1),
    pine(16, 22.6, 0.7, 1),
    pine(67, 21.4, 0.85, -1),
    // the turquoise inlet and a boat at anchor
    solid('M22 46Q38 42 56 46Q52 60 46 76H30Q24 60 22 46Z', sky),
    pen('M28 52h8M38 55h10M30 60h6M40 64h6M34 70h8', white, 0.9),
    solid('M32 60H46L44 62.6H34Z'),
    solid('M38.6 59.6V48L45 59.6Z', white),
    pen('M38.6 60V46.4', ink, 0.8),
    pen('M33 64h12', accent, 0.8),
  )
}

// ---- Nice • the Baie des Anges from the promenade, the Negresco's pink dome, the Cours Saleya

/** A palm on the ground at (x, y), its crown h above, leaning by lean. */
function palm(x, y, h, lean = 2, color = ink) {
  const top = [n(x + lean), n(y - h)]
  const fronds = [
    'M0 0Q7 -4 13 2Q7 -1.4 0 0Z', 'M0 0Q-7 -4 -13 2Q-7 -1.4 0 0Z',
    'M0 0Q5 -7 11 -6.4Q5 -4.2 0 0Z', 'M0 0Q-5 -7 -11 -6.4Q-5 -4.2 0 0Z',
    'M0 0Q4 0.4 7 7Q3.4 2.4 0 0Z', 'M0 0Q-4 0.4 -7 7Q-3.4 2.4 0 0Z', 'M0 0Q1.6 -5 0.4 -9Q-0.6 -4.6 0 0Z',
  ].join('')
  return flat(
    pen(`M${x} ${y}Q${n(x + lean * 0.2)} ${n(y - h * 0.6)} ${top[0]} ${top[1]}`, color, 1.6),
    place(top[0], top[1], solid(fronds, color)),
    disc(top[0], n(top[1] + 1), 1.2, color),
  )
}
/** One of the promenade's blue chairs, seat on the line y, facing left. */
function chair(x, y, s = 1) {
  return place(x, y, flat(
    solid('M3.6 0.4 5.6 -8.4Q6.6 -8.8 7.2 -8L5.2 0.6Z', accent),
    pen('M-3.4 0H5.4M-2.6 0 -3.4 5.6M4.6 0 5.4 5.6M-2.2 -3.4H4.6', accent, 1.2),
  ), s)
}

function promenade() {
  return flat(
    skyPrint(20, 14, 8, 'M0 26H22M40 7H60M48 10H70'),
    gulls(40, 14, 0.8),
    // the castle hill and the old town at the far end of the bay
    solid('M46 40Q52 24 62 24Q70 24 76 30V40Z', dusk),
    solid(circle(56, 27, 2.6) + circle(62, 25.6, 2.4) + circle(68, 27.4, 2.6), accent),
    solid('M30 40V36H36V40ZM36 40V34H41V40ZM41 40V35H48V40ZM48 40V33H54V40ZM54 40V35H60V40ZM60 40V34H66V40ZM66 40V36H76V40Z', white),
    solid('M36 34h5v-1h-5ZM48 33h6v-1h-6ZM60 34h6v-1h-6Z', brick),
    solid(windows(9, 31, 37, 5, 1.4, 1.6)),
    // the bay
    solid('M0 40H76V60H0Z', accent),
    pen('M2 44h14m8 0h10M40 46h12m6 0h14M8 50h20M36 52h10M54 54h16', sky, 0.9),
    pen('M18 45h8M14 48h12M20 51h6', sun, 1.1),
    // the pebble beach, the white rail of the promenade and its blue chairs
    solid('M0 58Q38 54 76 58V64H0Z', sand),
    pen('M6 60h3m6 1h2m8-1h3m10 1h2m8-1h3m8 1h2', dusk, 0.9),
    solid('M0 62H76V64H0Z', white),
    pen(repeat(19, (i) => `M${2 + i * 4} 64V67`), white, 1.1),
    solid('M0 67H76V76H0Z', sand),
    pen('M0 67H76', ink, 0.8),
    pen('M6 74H32M44 74H70', white, 1),
    chair(34, 71, 0.9),
    chair(48, 71, 0.9),
    palm(10, 76, 50, 4),
    palm(66, 76, 40, -3),
  )
}

function negresco() {
  return flat(
    skyPrint(62, 13, 8, 'M0 9H20M6 12H24M40 24H56'),
    gulls(46, 6, 0.8),
    // the pink dome over the corner rotunda
    solid('M8 62V30H28V62Z', white),
    solid('M24 30H28V62H24Z', sand),
    solid('M6.6 30.6Q6.6 18 18 12Q29.4 18 29.4 30.6Z', brick),
    pen('M18 12V30M12.4 29Q12.4 19 18 13.6M23.6 29Q23.6 19 18 13.6', sand, 0.8),
    solid('M15.6 12.6V8.6H20.4V12.6Z', white),
    solid('M15 9 18 5 21 9Z', accent),
    pen('M18 5V2.4', ink, 0.8),
    solid('M6 30.6H30V32.4H6Z'),
    // the white front, its mansard and balconies
    solid('M28 62V30H72V62Z', white),
    solid('M27 30.6 30 24H70L73 30.6Z'),
    solid(repeat(6, (i) => arch(n(31.4 + i * 6.6), 30, 2.6, 4.6)), white),
    solid('M28 30.6H72V32.4H28Z', accent),
    solid(windows(6, 31, 35, 6.6, 3, 4.4) + windows(6, 31, 42, 6.6, 3, 4.4) + windows(6, 31, 49, 6.6, 3, 4.4)),
    solid(windows(2, 11, 36, 6.6, 3, 4.4) + windows(2, 11, 43, 6.6, 3, 4.4) + windows(2, 11, 50, 6.6, 3, 4.4)),
    pen('M8 40.6H72M8 47.6H72', accent, 0.9),
    solid('M28 56H72V62H28ZM8 56H28V62H8Z', sand),
    solid(arch(46, 62, 6, 6) + windows(5, 31, 57.4, 3.4, 2, 3) + windows(4, 55, 57.4, 4.4, 2, 3) + windows(3, 11, 57.4, 5, 2, 3)),
    // the promenade's palms and the sea in front
    solid('M0 62H76V66H0Z', sand),
    water(66),
    pen('M8 70h14M30 69h12M52 71h16', sun, 1.1),
    palm(4, 66, 34, 2),
    palm(70, 66, 28, -2),
  )
}

function saleya() {
  const facade = (x, w, top, wall, shutter) => flat(
    solid(box(x, top, w, 46 - top), wall),
    solid(`M${n(x - 0.6)} ${top}h${n(w + 1.2)}v-1.6H${n(x - 0.6)}Z`, brick),
    ...[0, 1, 2].map((j) => flat(
      solid(row(Math.floor(w / 6.6), n(x + 1.6), 6.6, (a) => box(a, n(top + 3 + j * 8), 3.6, 5.4))),
      solid(row(Math.floor(w / 6.6), n(x + 1.6), 6.6, (a) => box(n(a - 1.2), n(top + 3 + j * 8), 1.2, 5.4) + box(n(a + 3.6), n(top + 3 + j * 8), 1.2, 5.4)), shutter),
    )),
  )
  const awning = (x, w, stripe) => {
    const k = 4, p = w / k
    const shape = `M${x} 52.4L${n(x + 2)} 44H${n(x + w - 2)}L${n(x + w)} 52.4` + repeat(k, (i) => `Q${n(x + w - p * (i + 0.5))} 55.4 ${n(x + w - p * (i + 1))} 52.4`) + 'Z'
    return flat(
      solid(shape, white),
      solid(repeat(k, (i) => `M${n(x + 2 + (p - 1) * i)} 44h${n(p / 2 - 0.5)}L${n(x + p * i + p / 2)} 52.4Q${n(x + p * i + p / 4)} 55.4 ${n(x + p * i)} 52.4Z`), stripe),
      pen(shape, ink, 0.7),
    )
  }
  const flowers = (x, y) => solid(repeat(5, (i) => circle(n(x + i * 2.2), n(y - (i % 2) * 1.4), 1.2)), [sun, brick, white][Math.round(x) % 3])
  return flat(
    solid('M0 0H76V76H0Z', sky),
    pen('M2 4H20M8 7H26', white, 0.85),
    // ochre and rose fronts with green shutters
    facade(0, 22, 8, sun, accent),
    facade(22, 20, 4, brick, accent),
    facade(42, 18, 10, sand, accent),
    facade(60, 18, 6, sun, accent),
    // the market's striped awnings and its flower stalls
    awning(-4, 22, brick),
    awning(18, 22, accent),
    awning(40, 22, brick),
    awning(62, 22, accent),
    solid('M0 52H76V62H0Z', dusk),
    solid('M2 58V54H16V58ZM22 58V54H38V58ZM44 58V54H60V58ZM64 58V54H76V58Z'),
    ...[3, 23, 45, 65].map((x) => flowers(x + 1, 54)),
    ...[9, 30, 52, 70].map((x) => flowers(x, 54.4)),
    solid('M0 62H76V76H0Z', sand),
    pen('M0 62H76', ink, 0.9),
    pen('M8 66 2 76M24 66 20 76M40 66V76M56 66 60 76M72 66 78 76M0 69H76', dusk, 0.7),
  )
}

// ---- Bordeaux • the Place de la Bourse in its water mirror, the Grosse Cloche, the vineyards

function bourse(y0 = 22) {
  // the palace front along the quay, standing on y = y0 + 22
  const b = y0 + 22
  return flat(
    solid(`M0 ${b}V${y0 + 6}H76V${b}Z`, sand),
    solid(`M0 ${y0 + 6.4}L2 ${y0 + 1}H74L76 ${y0 + 6.4}Z`),
    solid(repeat(8, (i) => box(n(3 + i * 9.6), n(y0 + 2.2), 2.4, 2.6)), white),
    // the central pavilion's rounded roof and pediment
    solid(`M28 ${y0 + 6.4}Q28 ${y0 - 6} 38 ${y0 - 7}Q48 ${y0 - 6} 48 ${y0 + 6.4}Z`),
    solid(`M30 ${y0 + 8}L38 ${y0 + 3}L46 ${y0 + 8}Z`, white),
    pen(`M30 ${y0 + 8}L38 ${y0 + 3}L46 ${y0 + 8}Z`, ink, 0.7),
    solid(box(36.8, y0 - 9, 2.4, 2.4), white),
    solid(windows(10, 2, y0 + 10, 7.6, 2.4, 4) + windows(10, 2, y0 + 16, 7.6, 2.4, 4)),
    pen(`M0 ${y0 + 15}H76`, white, 0.9),
    solid(box(32, y0 + 9, 12, 13), white),
    solid(windows(3, 33.4, y0 + 11, 3.6, 2, 9)),
  )
}

function miroir() {
  const mirror = (layers) => layers.map((l) => ({ ...l, t: [1, 0, 0, -1, 0, 88], o: 0.42 }))
  return flat(
    skyPrint(14, 12, 7, 'M0 22H22M40 6H62M48 9H72'),
    gulls(56, 12, 0.8),
    bourse(22),
    pen('M0 44H76', ink, 1.2),
    // the film of water and the palace upside down in it
    solid('M0 44H76V72H0Z', sky),
    ...mirror(bourse(22)),
    pen('M4 50h16M30 54h18M56 49h14M10 60h20M44 63h22M2 67h12', white, 0.9),
    // two children splashing through the film, upside down in it too
    ...[[60, 64, 1], [66.4, 64, 0.8]].map(([x, y, k]) => flat(
      solid(`M${x - 1.6 * k} ${y}V${n(y - 6 * k)}Q${x - 1.6 * k} ${n(y - 7.6 * k)} ${x} ${n(y - 7.6 * k)}Q${x + 1.6 * k} ${n(y - 7.6 * k)} ${x + 1.6 * k} ${n(y - 6 * k)}V${y}Z`),
      disc(x, n(y - 9.4 * k), n(1.3 * k), ink),
      solid(`M${x - 1.6 * k} ${y}V${n(y + 4 * k)}H${x + 1.6 * k}V${y}Z`, ink).map((l) => ({ ...l, o: 0.4 })),
    )),
    pen('M54 64.6h18', white, 0.9),
    solid('M0 72H76V76H0Z'),
    pen('M6 74H30M40 74H70', sand, 0.9),
  )
}

function grosseCloche() {
  const tower = (x) => flat(
    solid(box(x, 24, 12, 44), sand),
    solid(box(x + 8, 24, 4, 44), brick),
    solid(`M${x - 0.8} 24.6 ${x + 6} 4 ${x + 12.8} 24.6Z`),
    pen(`M${x + 6} 4V1.6M${x} 24.6H${x + 12}M${x} 40H${x + 12}M${x} 54H${x + 12}`, ink, 0.9),
    solid(lancet(x + 4.4, 36, 3.2, 7) + box(x + 4.6, 46, 2.8, 4)),
  )
  return flat(
    skyPrint(64, 14, 8, 'M0 10H18M6 13H24M44 30H56'),
    gulls(4, 24, 0.75),
    // the bell in its little frame on the gable, the gilded vane
    solid('M27 30 38 14 49 30Z'),
    pen('M33.6 14V6M42.4 14V6M32.6 6.4H43.4M38 6.4V2.4', ink, 1.1),
    solid('M35 13.6Q35 8.6 38 8.6Q41 8.6 41 13.6Z', sun),
    disc(38, 14, 0.8, sun),
    // the gate between its towers and the great clock
    solid('M27 68V28H49V68Z', sand),
    pen('M27 28H49', ink, 1),
    disc(38, 38, 6.4, ink),
    disc(38, 38, 5.2, sun),
    pen('M38 33.6V38L41.4 36.4', ink, 1),
    pen(repeat(12, (i) => { const a = (i * Math.PI) / 6; return `M${n(38 + 4.4 * Math.cos(a))} ${n(38 + 4.4 * Math.sin(a))}L${n(38 + 5 * Math.cos(a))} ${n(38 + 5 * Math.sin(a))}` }), ink, 0.6),
    solid(arch(31, 68, 14, 16)),
    tower(16),
    tower(48),
    // the old houses either side, the street running through
    solid('M0 68V36H16V68ZM60 68V40H76V68Z', white),
    solid('M-1 36.6 3 32H13L17 36.6ZM59 40.6 63 36H73L77 40.6Z', brick),
    solid(windows(2, 2.6, 40, 6, 2.6, 5) + windows(2, 2.6, 49, 6, 2.6, 5) + windows(2, 2.6, 58, 6, 2.6, 5) + windows(2, 62.6, 44, 6, 2.6, 5) + windows(2, 62.6, 53, 6, 2.6, 5)),
    solid('M0 68H76V76H0Z'),
    pen('M4 71H28M48 71H72M12 74H64', sand, 0.9),
  )
}

function vignobles() {
  const rows = repeat(13, (i) => {
    const t = i - 6
    return `M${n(38 + t * 2.4)} 48L${n(38 + t * 14)} 80L${n(38 + t * 14 + 6)} 80L${n(38 + t * 2.4 + 1)} 48Z`
  })
  return flat(
    solid('M0 0H76V76H0Z', sky),
    disc(54, 34, 11),
    pen('M0 10H22M6 13H28M44 8H70', white, 0.85),
    gulls(14, 20, 0.8),
    // the far hills and the château among its trees
    solid('M0 40Q16 34 30 38T60 36 76 38V50H0Z', dusk),
    solid('M26 46V36H50V46Z', sand),
    solid('M25 36.6 29 32H47L51 36.6Z'),
    solid('M22 46V34H28V46ZM48 46V34H54V46Z', white),
    solid('M21.4 34.6 25 26 28.6 34.6ZM47.4 34.6 51 26 54.6 34.6Z'),
    solid(windows(4, 30.6, 39, 4.6, 2, 3.4) + box(23.8, 38, 2.4, 3.4) + box(49.8, 38, 2.4, 3.4)),
    cypress(14, 47, 0.5, accent),
    cypress(62, 47, 0.55, accent),
    // the rows of vines running down to us
    solid('M0 46H76V76H0Z', sand),
    solid(rows, accent),
    pen('M0 46H76', ink, 0.8),
    // a ripe bunch on the nearest vine
    pen('M0 49Q6 46 10 50Q12 52 9 54', ink, 0.9),
    solid('M5 50Q0 51 -1 47Q1 46.4 1.6 45Q1 42 4 41.4Q5 39.6 7 41Q10 40.4 9.6 43.6Q11.6 44.2 10.6 46.6Q9 50 5 50Z', accent),
    pen('M5 50 4.4 43.4M5 47.6 1.4 45.6M5 47.4 8.6 44.4', sand, 0.55),
    pen('M8 53Q9.4 54.4 9.4 56', ink, 0.9),
    solid(repeat(10, (i) => circle([6.6, 9.6, 12.6, 8, 11, 14, 9.6, 12.6, 11, 12.4][i], [57, 56.6, 57.6, 60, 60, 60.6, 63, 63.4, 66, 68.6][i], 1.7)), brick),
    solid(repeat(4, (i) => circle([6.2, 9.2, 10.4, 12][i], [56.4, 59.4, 62.4, 65.6][i], 0.5)), white),
  )
}

// ---- Strasbourg • the cathedral's one spire over the old street, La Petite France, storks on the roof

function cathedrale() {
  return flat(
    skyPrint(62, 12, 7, 'M0 9H16M44 26H58M50 29H64'),
    gulls(50, 14, 0.75),
    // the north tower's octagon, its stair turrets and the spire
    solid('M24 30V16H38V30Z', brick),
    solid('M23 30V12H25V30ZM37 30V12H39V30Z', brick),
    solid('M22.6 12.4 24 7 25.4 12.4ZM36.6 12.4 38 7 39.4 12.4Z'),
    solid(lancet(27.4, 28, 2.6, 10) + lancet(31.8, 28, 2.6, 10), ink),
    solid('M25 16.4V13.4H26.4V10.6H27.8V7.6H29V4.6H30.2V1.2L31 -2.4 31.8 1.2V4.6H33V7.6H34.2V10.6H35.6V13.4H37V16.4Z', brick),
    pen('M25 16.4V13.4H26.4V10.6H27.8V7.6H29V4.6H30.2V1.2L31 -2.4 31.8 1.2V4.6H33V7.6H34.2V10.6H35.6V13.4H37V16.4M25 13.4H37M26.4 10.6H35.6M27.8 7.6H34.2M29 4.6H33', ink, 0.6),
    pen('M31 13.4V1.2', sand, 0.5),
    // the west front: harp-string tracery, the rose and the three portals
    solid('M18 62V30H58V62Z', brick),
    solid('M16 30.6H60V32.6H16Z'),
    pen(repeat(16, (i) => `M${20 + i * 2.4} 34V48`), sand, 0.5),
    disc(38, 41, 6.6, sand),
    pen(circle(38, 41, 6.6) + repeat(8, (i) => { const a = (i * Math.PI) / 4; return `M38 41L${n(38 + 6 * Math.cos(a))} ${n(41 + 6 * Math.sin(a))}` }), ink, 0.6),
    disc(38, 41, 1.6, accent),
    solid('M33 62V52L38 46 43 52V62ZM21 62V54L25 49 29 54V62ZM47 62V54L51 49 55 54V62Z', sand),
    solid(lancet(35, 62, 6, 9) + lancet(23, 62, 4, 7) + lancet(49, 62, 4, 7)),
    pen('M18 49H58', ink, 0.8),
    // the platform where the south tower stops
    solid('M42 30V26H58V30Z', brick),
    pen('M42 26H58M44 26V30M48 26V30M52 26V30M56 26V30', ink, 0.6),
    // half-timbered houses down both sides of the street
    solid('M0 68V30H14V68Z', sand),
    solid('M-1 30.6 7 18 15 30.6Z'),
    pen('M0 40H14M0 50H14M0 60H14M3 30V68M11 30V68M3 40 11 50M11 40 3 50M3 50 11 60M11 50 3 60', ink, 0.9),
    solid('M62 68V34H76V68Z', white),
    solid('M61 34.6 69 22 77 34.6Z'),
    pen('M62 44H76M62 54H76M65 34V68M73 34V68M65 44 73 54M73 44 65 54', brick, 1),
    solid(windows(2, 5, 34, 4, 2, 4) + windows(2, 66.6, 38, 4, 2, 4) + windows(2, 66.6, 57, 4, 2, 6)),
    solid('M0 68H76V76H0Z'),
    pen('M30 70 26 76M46 70 50 76M14 70H62M8 73H68', sand, 0.8),
  )
}

/** A half-timbered house: plaster wall, beams in ink, a steep tiled roof with dormers. */
function timbered(x, w, wallTop, roofTop, base, wall, beams = ink) {
  const m = n(x + w / 2)
  const floors = []
  for (let y = wallTop + 8; y < base - 2; y += 8) floors.push(y)
  return flat(
    solid(box(x, wallTop, w, base - wallTop), wall),
    solid(`M${n(x - 1)} ${n(wallTop + 0.6)}L${m} ${roofTop}L${n(x + w + 1)} ${n(wallTop + 0.6)}Z`, brick),
    solid(box(n(m - 1.6), n(roofTop + (wallTop - roofTop) * 0.45), 3.2, 3), white),
    pen(`M${n(m - 1.6)} ${n(roofTop + (wallTop - roofTop) * 0.45)}l1.6-1.6 1.6 1.6`, ink, 0.6),
    pen(`M${x} ${wallTop}H${x + w}` + floors.map((y) => `M${x} ${y}H${x + w}`).join('') + `M${n(x + 0.6)} ${wallTop}V${base}M${n(x + w - 0.6)} ${wallTop}V${base}`, beams, 0.9),
    pen([wallTop, ...floors].slice(0, -1).map((y, i) => `M${n(x + 0.6)} ${y + 8}L${n(x + w * 0.3)} ${y}M${n(x + w - 0.6)} ${y + 8}L${n(x + w * 0.7)} ${y}`).join(''), beams, 0.7),
    solid([wallTop, ...floors].slice(0, -1).map((y) => box(n(x + w * 0.38), y + 2.4, n(w * 0.24), 3.6)).join('')),
    solid([wallTop, ...floors].slice(0, -1).map((y) => circle(n(x + w * 0.42), y + 6.8, 0.8) + circle(n(x + w * 0.58), y + 6.8, 0.8)).join(''), brick),
  )
}

function petiteFrance() {
  return flat(
    skyPrint(18, 13, 8, 'M0 26H20M40 7H60M48 10H70'),
    gulls(36, 8, 0.8),
    timbered(-2, 16, 28, 10, 56, white),
    timbered(14, 14, 32, 16, 56, sand),
    timbered(28, 16, 26, 8, 56, white, brick),
    timbered(44, 14, 30, 14, 56, sun),
    timbered(58, 18, 28, 8, 56, white),
    pen('M61 22h3m-1-3v3M70 22h3', ink, 0.6),
    // the Ill and a tour boat
    solid('M0 56H76V58H0Z'),
    water(58),
    pen('M2 61h10m6 0h8M32 61h12M50 61h6m6 0h10M8 64h8M38 64h6', white, 1),
    solid('M14 68H50L47 72H17Z'),
    solid('M18 68V64.6Q18 63.6 19 63.6H45L47 68Z', sky),
    pen('M18 65.6H46M24 63.6V68M30 63.6V68M36 63.6V68M42 63.6V68', ink, 0.6),
    pen('M56 70h12M60 73h10', sun, 1.1),
    pen('M22 74H44', sun, 1.1),
  )
}

/** A white stork standing on y, beak to the left. */
function stork(x, y, s = 1) {
  return place(x, y, flat(
    pen('M0.4 -0.2 0.6 -8M3 -0.2 2.6 -8', brick, 0.7),
    solid('M-2 -8Q-3 -13 0 -15.4L1 -21Q1.4 -23.2 3 -23Q4.6 -23 4.4 -21L3 -15Q8 -13 10 -9Q6 -8 2 -7.6Q-1 -7.4-2 -8Z', white),
    solid('M1.6 -14Q6 -13 10 -9Q6 -7.6 2.6 -7.8Z', ink),
    solid('M1.6 -22.6 -5 -20.8 1.6 -21.2Z', brick),
    disc(2.6, -21.8, 0.4, ink),
  ), s)
}

function cigognes() {
  return flat(
    skyPrint(58, 15, 9, 'M0 9H20M6 12H24M40 30H56'),
    // a stork gliding in, wings spread
    place(20, 20, flat(
      solid('M-12 0Q-6 -5 0 -1Q6 -5 12 0Q6 -2.4 1.6 1.4H-1.6Q-6 -2.4 -12 0Z', white),
      solid('M-12 0Q-9 -2.6 -6.6 -2.4L-6 -0.6Q-9 -1.2 -12 0ZM12 0Q9 -2.6 6.6 -2.4L6 -0.6Q9 -1.2 12 0Z'),
      pen('M0 0H-5.6M1 0.6 6 3.4', white, 1.1),
      pen('M-5.6 0H-8.4M6 3.4 8.4 4.4', brick, 0.6),
    ), 1.1),
    // the steep roof, its chimney and the nest on top
    solid('M-4 76 30 34H46L80 76Z', brick),
    pen('M8 62H68M16 52H60M24 42H52', sand, 0.7),
    pen(repeat(9, (i) => `M${n(-4 + i * 9.6)} 76L${n(30 + i * 2)} 34`), sand, 0.5),
    solid('M30 34H46V36H30Z'),
    solid('M42 34V20H50V34Z', white),
    pen('M42 26H50', brick, 0.9),
    solid('M38 21Q38 17 46 16.4Q54 17 54 21Q46 23.4 38 21Z', sand),
    pen('M38.6 19.6 46 21 53.4 19.6M40 18.4 46 19.6 52 18.4M38 21Q46 23.4 54 21', brick, 0.7),
    stork(44, 18, 0.72),
    // a dormer window and the timbered gable below
    solid('M22 58V52H30V58Z', white),
    solid('M21 52.6 26 47 31 52.6Z'),
    solid(box(24.6, 53.6, 2.8, 3.4)),
    solid('M0 76V66H76V76Z', white),
    pen('M0 66H76M8 66V76M24 66V76M40 66V76M56 66V76M72 66V76M8 76 24 66M40 76 56 66M24 76 40 66M56 76 72 66', ink, 0.9),
  )
}

// ---- Toulouse • the Capitole, the Pont Neuf under the dome of La Grave, a bunch of violets

function capitole() {
  return flat(
    skyPrint(64, 12, 7, 'M0 8H18M6 11H24M40 22H56'),
    gulls(26, 10, 0.8),
    // the long brick front and its stone heart
    solid('M0 56V24H76V56Z', brick),
    solid('M0 24.6H76V22H0Z', white),
    pen(repeat(26, (i) => `M${n(1.4 + i * 2.9)} 22V19`), white, 0.9),
    pen('M0 19H76', white, 1),
    solid(windows(3, 3, 30, 5, 2.4, 6) + windows(3, 3, 42, 5, 2.4, 6) + windows(3, 58, 30, 5, 2.4, 6) + windows(3, 58, 42, 5, 2.4, 6), white),
    solid(windows(3, 3.6, 31, 5, 1.2, 4.6) + windows(3, 3.6, 43, 5, 1.2, 4.6) + windows(3, 58.6, 31, 5, 1.2, 4.6) + windows(3, 58.6, 43, 5, 1.2, 4.6)),
    solid('M18 56V20H58V56Z', white),
    solid('M18 20H58V24H18Z', sand),
    pen(repeat(14, (i) => `M${n(18.8 + i * 2.8)} 20V16.6`), white, 0.9),
    pen('M18 16.6H58', white, 1),
    solid('M36 16.6V12.6H40V16.6Z', white),
    solid(repeat(8, (i) => box(n(21 + i * 4.6), 25, 2.4, 19)), brick),
    pen(repeat(8, (i) => `M${n(20.6 + i * 4.6)} 25H${n(23.8 + i * 4.6)}M${n(20.6 + i * 4.6)} 44H${n(23.8 + i * 4.6)}`), ink, 0.7),
    solid(windows(7, 23.8, 30, 4.6, 1.4, 6)),
    pen('M18 46H58', sand, 1.4),
    solid(arch(20, 56, 3.4, 7) + arch(25.4, 56, 3.4, 7) + arch(30.8, 56, 3.4, 7) + arch(36.2, 56, 3.6, 8) + arch(41.8, 56, 3.4, 7) + arch(47.2, 56, 3.4, 7) + arch(52.6, 56, 3.4, 7)),
    solid(arch(3, 56, 3.4, 6) + arch(8, 56, 3.4, 6) + arch(13, 56, 3.4, 6) + arch(60, 56, 3.4, 6) + arch(65, 56, 3.4, 6) + arch(70, 56, 3.4, 6)),
    // the square in front
    solid('M0 56H76V76H0Z', sand),
    pen('M0 56H76', ink, 1),
    pen('M38 56 38 76M30 56 18 76M46 56 58 76M22 56 0 72M54 56 76 72M0 62H76M0 69H76', dusk, 0.6),
  )
}

function pontNeuf() {
  // seven low arches of unequal span, the round openings through the piers between them
  const spans = [[-6, 10], [6, 11], [19, 12], [33, 12], [47, 12], [61, 11], [74, 10]]
  const vault = ([x, w]) => `M${x} 54V50Q${x} 43 ${n(x + w / 2)} 42.4Q${x + w} 43 ${x + w} 50V54Z`
  const piers = spans.slice(0, -1).map(([x, w], i) => n((x + w + spans[i + 1][0]) / 2))
  return flat(
    skyPrint(14, 24, 10, 'M0 10H22M6 13H28M30 32H44'),
    gulls(30, 12, 0.8),
    // the dome of La Grave over the far bank
    solid('M40 42V30H72V42Z', brick),
    solid(windows(6, 42, 33, 4.8, 2, 3) + windows(6, 42, 38, 4.8, 2, 3)),
    solid('M47 30V24H63V30Z', white),
    solid(windows(4, 49, 25.6, 3.8, 1.6, 3)),
    solid('M46 24.6Q46 10 55 8.6Q64 10 64 24.6Z', accent),
    pen('M50.4 24Q50.4 12 55 9.4M59.6 24Q59.6 12 55 9.4', dusk, 0.8),
    solid('M53.4 9V5.4H56.6V9Z', white),
    solid('M53 5.6 55 2.8 57 5.6Z', accent),
    solid('M0 42V34H10V38H20V42ZM72 42V36H76V42Z', dusk),
    // the far water seen through the arches
    solid('M0 42H76V54H0Z', dusk),
    pen('M4 50h10M24 50h10M40 51h12M60 50h10', sky, 0.8),
    // the brick bridge
    solid('M0 36H76V54H0Z' + spans.map(vault).join(''), brick),
    solid(spans.map(vault).join(''), dusk),
    pen(spans.map(([x, w]) => `M${x} 50Q${x} 43 ${n(x + w / 2)} 42.4Q${x + w} 43 ${x + w} 50`).join(''), ink, 0.9),
    solid(piers.map((x) => circle(x, 43.6, 1.9)).join(''), sky),
    pen(piers.map((x) => circle(x, 43.6, 1.9)).join(''), ink, 0.6),
    pen('M0 36.6H76', white, 1.2),
    pen('M0 38.2H76', ink, 0.7),
    // the Garonne: the arches doubled in it, the low sun on the water
    water(54),
    pen(spans.map(([x, w]) => `M${x} 54Q${x} 60 ${n(x + w / 2)} 60.6Q${x + w} 60 ${x + w} 54`).join(''), brick, 1.3),
    pen('M8 64h12M10 67h8M12 70h4M4 73h20', sun, 1.3),
    pen('M30 65h20M40 71h24', sky, 0.9),
  )
}

function violettes() {
  const flower = (x, y, r = 2) => flat(
    solid(repeat(5, (i) => { const a = (i * 2 * Math.PI) / 5 - Math.PI / 2; return circle(n(x + r * 0.7 * Math.cos(a)), n(y + r * 0.7 * Math.sin(a)), n(r * 0.55)) }), accent),
    disc(x, y, n(r * 0.3), sun),
  )
  const leaf = (x, y, deg, s) => turn(x, y, deg, [
    { d: 'M0 0Q-5 -2 -6 -7Q-5 -11 -1 -9Q0 -10 1 -9Q5 -11 6 -7Q5 -2 0 0Z', fill: dusk },
    { d: 'M0 0Q-5 -2 -6 -7Q-5 -11 -1 -9Q0 -10 1 -9Q5 -11 6 -7Q5 -2 0 0ZM0 -0.6V-8.6M0 -3.4 -3 -6M0 -3.4 3 -6', stroke: ink, w: 0.5 },
  ]).map((l) => ({ ...l, t: [n(l.t[0] * s), n(l.t[1] * s), n(l.t[2] * s), n(l.t[3] * s), l.t[4], l.t[5]] }))
  return flat(
    // the rose brick of the walls
    solid('M0 0H76V76H0Z', brick),
    pen(repeat(15, (i) => `M0 ${2.5 + i * 5}H76`), sand, 0.5),
    pen(repeat(15, (i) => repeat(8, (j) => `M${n(((i % 2) * 5) + j * 10)} ${n(i * 5)}v2.5`)), sand, 0.5),
    // the posy: heart-shaped leaves, violets, a paper cone and its ribbon
    leaf(28, 42, -62, 1.5),
    leaf(48, 42, 62, 1.5),
    leaf(33, 38, -26, 1.4),
    leaf(43, 38, 26, 1.4),
    ...[[30, 27, 2.6], [38, 22, 2.8], [46, 27, 2.6], [24, 35, 2.4], [52, 35, 2.4], [34, 32, 2.6], [42, 32, 2.6], [38, 38, 2.4]].map(([x, y, r]) => flower(x, y, r)),
    pen('M30 30Q33 36 36 42M38 25V42M46 30Q43 36 40 42M26 38 33 42M50 38 43 42', accent, 0.6),
    solid('M26 42H50L40 72H36Z', white),
    pen('M26 42H50L40 72H36Z', ink, 0.8),
    pen('M30 42 37 70M38 42V71M46 42 39 70', sand, 0.7),
    solid('M30.6 54H45.4L44.4 57H31.6Z', sun),
    solid('M38 55.4Q32 50 30 54Q31 58 38 55.4ZM38 55.4Q44 50 46 54Q45 58 38 55.4Z', sun),
    pen('M38 55.4 34 64M38 55.4 42 64', sun, 1.1),
  )
}

// ---- Montpellier • the Opéra Comédie and the Three Graces, the Peyrou at sundown, the porch of Saint-Pierre

function comedie() {
  return flat(
    skyPrint(14, 12, 7, 'M0 22H22M40 6H62M48 9H72'),
    gulls(60, 22, 0.8),
    // the opera: mansard dome, the attic group, columns and tall windows over the arcade
    solid('M26 18Q26 6 38 5Q50 6 50 18Z'),
    solid('M34 6V2.6H42V6Z', sand),
    solid('M12 56V18H64V56Z', sand),
    solid('M10 18.6H66V21H10Z'),
    solid('M36 18V12H40V18ZM33 18 35 14.4 37 18ZM39 18 41 14.4 43 18Z', white),
    solid(repeat(5, (i) => arch(n(17 + i * 9.4), 38, 4.2, 12))),
    solid(repeat(6, (i) => box(n(14.2 + i * 9.4), 23, 2, 16)), white),
    pen(repeat(6, (i) => `M${n(13.6 + i * 9.4)} 23H${n(16.8 + i * 9.4)}M${n(13.6 + i * 9.4)} 39H${n(16.8 + i * 9.4)}`), ink, 0.7),
    pen('M12 40.6H64', ink, 1),
    solid(repeat(5, (i) => arch(n(16.2 + i * 9.4), 56, 5.8, 12))),
    pen('M12 44H64', white, 0.9),
    // the plane trees of the square
    solid(circle(4, 34, 7) + circle(10, 40, 6) + circle(72, 34, 7) + circle(66, 40, 6) + box(0, 40, 14, 16) + box(62, 40, 14, 16), accent),
    pen('M5 44V58M71 44V58', ink, 1.4),
    // the square and the Three Graces on their fountain
    solid('M0 56H76V76H0Z', white),
    pen('M0 56H76', ink, 0.9),
    pen('M0 62H76M0 69H76M20 56 10 76M56 56 66 76', sand, 0.8),
    solid('M24 68H52V71H24ZM28 64H48V68H28Z', sand),
    pen('M24 68H52M28 64H48', ink, 0.8),
    solid('M35 64V60H41V64Z', sand),
    solid('M34 60 34.4 52 35.6 52 36.2 60ZM37.2 60 37.4 51 38.6 51 38.8 60ZM39.8 60 40.4 52 41.6 52 42 60Z', white),
    disc(35, 50.8, 1, white), disc(38, 49.8, 1, white), disc(41, 50.8, 1, white),
    pen('M34 60 34.4 52 35.6 52 36.2 60ZM37.2 60 37.4 51 38.6 51 38.8 60ZM39.8 60 40.4 52 41.6 52 42 60Z', ink, 0.5),
    pen('M30 63Q31 60 33 61M46 63Q45 60 43 61', sky, 1),
  )
}

function peyrou() {
  const arches = (y, h, x0, pitch, k, w) => repeat(k, (i) => arch(n(x0 + i * pitch), y, w, h))
  return flat(
    solid('M0 0H76V76H0Z', sky),
    disc(58, 36, 12),
    pen('M0 12H22M6 15H28M40 8H70', white, 0.85),
    gulls(14, 24, 0.8),
    // the aqueduct of Saint-Clément running off into the sunset
    solid('M28 50V34H76V50Z', sand),
    solid(arches(50, 10, 31, 7, 7, 4.4), dusk),
    solid(arches(41, 5, 30, 3.5, 14, 2.2), dusk),
    pen('M28 34H76M28 42H76', ink, 0.8),
    // the water tower: six columns, its entablature, the low dome
    solid('M6 52V44H32V52Z', white),
    solid('M8 44V30H30V44Z', white),
    solid(repeat(5, (i) => box(n(9.6 + i * 4.4), 31, 1.8, 13)), sand),
    solid(repeat(4, (i) => box(n(11.6 + i * 4.4), 31, 2.4, 13)), dusk),
    solid('M6 30.6H32V27.4H6Z'),
    solid('M7.4 27.4Q19 18 30.6 27.4Z', sand),
    pen('M7.4 27.4Q19 18 30.6 27.4M19 22.6V19', ink, 0.9),
    pen('M6 44H32', ink, 1),
    // the basin and the promenade's clipped trees
    solid('M0 56V52H38V56Z', sand),
    pen('M0 52H38', ink, 0.8),
    solid('M38 56V50Q46 46 56 50Q66 46 76 50V56Z', accent),
    solid('M0 56H76V60H0Z', white),
    pen(repeat(25, (i) => `M${n(1.6 + i * 3)} 60V66`), white, 1.4),
    solid('M0 66H76V76H0Z', sand),
    pen('M0 56H76M0 66H76', ink, 0.8),
    pen('M6 70H30M40 70H70M12 73.4H60', white, 0.9),
    ...[16, 60].map((x) => flat(pen(`M${x} 56V44`, ink, 1.2), solid(`M${x - 1.8} 44.4h3.6l-0.6-3.6h-2.4Z`, sun), pen(`M${x - 2} 40.8 ${x} 39.2 ${x + 2} 40.8`, ink, 0.7))),
  )
}

function saintPierre() {
  // a square tower of the old abbey church, x its left edge: pale stone, the shaded side, crenels and arrow slits
  const tower = (x) => flat(
    solid(box(x, 22, 14, 44), white),
    solid(box(x + 10, 22, 4, 44), dusk),
    solid(battlement(x - 0.6, x + 14.6, 22, 4, 2.4) + `V24H${n(x - 0.6)}Z`),
    solid(box(x + 5.8, 28, 2.4, 6) + box(x + 5.8, 42, 2.4, 6)),
  )
  // one of the porch's two round pillars, x its axis, under its tall stone cone
  const pillar = (x) => flat(
    solid(box(x - 5.5, 38, 11, 28), sand),
    solid(box(x + 2, 38, 3.5, 28), brick),
    pen(`M${x - 5.5} 38V66M${x + 5.5} 38V66M${x - 5.5} 52H${x + 5.5}`, ink, 0.7),
    solid(`M${n(x - 6.2)} 38.6L${x} 8L${n(x + 6.2)} 38.6Z`, sand),
    solid(`M${x} 8L${n(x + 6.2)} 38.6H${x + 2}Z`, brick),
    pen(`M${n(x - 6.2)} 38.6L${x} 8L${n(x + 6.2)} 38.6`, ink, 0.8),
    pen(`M${n(x - 4.6)} 30.4H${n(x + 4.6)}M${n(x - 2.9)} 21.6H${n(x + 2.9)}`, ink, 0.5),
    solid(box(x - 6.8, 37.4, 13.6, 2.2)),
  )
  return flat(
    solid('M0 0H76V76H0Z', sky),
    disc(38, 19, 7),
    pen('M0 10H16M4 13H18M58 8H76M60 11H72', white, 0.85),
    gulls(6, 22, 0.7),
    // the fortress-like front behind: two towers and the crenellated wall between
    tower(2),
    tower(60),
    solid('M16 66V30H60V66Z', white),
    solid(battlement(16, 60, 30, 8, 2.4) + 'V32H16Z'),
    // the porch: two pillars, the pointed vault between them under its little gable
    pillar(24),
    pillar(52),
    solid('M29.5 66V40H46.5V66Z', sand),
    solid('M28.4 40.6 38 31 47.6 40.6Z', brick),
    pen('M28.4 40.6 38 31 47.6 40.6Z', ink, 0.8),
    solid(lancet(31.5, 66, 13, 22)),
    pen('M33.6 66V52M42.4 66V52', sand, 0.6),
    // the square in front
    solid('M0 66H76V76H0Z', sand),
    pen('M0 66H76', ink, 0.9),
    pen('M38 66V76M26 66 20 76M50 66 56 76M14 66 4 76M62 66 72 76M0 70.6H76', dusk, 0.6),
  )
}

// ---- Engravings (200 x 140, strokes only) --------------------------------------

const line = (d, w = 1.75) => ({ d, w })
const rect = (x, y, w, h) => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`
const ring = (x, y, r) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`
const opening = (x, y, w, h) => `M${n(x)} ${n(y)}V${n(y - h + w / 2)}a${n(w / 2)} ${n(w / 2)} 0 0 1 ${n(w)} 0V${n(y)}`
const pointed = (x, y, w, h) => `M${n(x)} ${n(y)}V${n(y - h + w * 0.8)}Q${n(x)} ${n(y - h + w * 0.15)} ${n(x + w / 2)} ${n(y - h)}Q${n(x + w)} ${n(y - h + w * 0.15)} ${n(x + w)} ${n(y - h + w * 0.8)}V${n(y)}`
const openings = (count, x, y, pitch, w, h, shape = opening) => row(count, x, pitch, (a) => shape(a, y, w, h))
const panes = (count, x, y, pitch, w, h) => row(count, x, pitch, (a) => rect(a, y, w, h))
const ground = (y = 127) => line(`M2 ${y}H198M32 ${y + 6}H168`, 1.25)
const river = (y = 118) =>
  line(`M3 ${y}H197M17 ${y + 6}H66M91 ${y + 6}H118M147 ${y + 6}H186M54 ${y + 12}H101M123 ${y + 12}H154M84 ${y + 18}H140`, 1.3)

/**
 * Moves every point of the path d by x -> sx x + tx, y -> sy y + ty. A flip
 * (a negative scale) mirrors relative steps too and swaps the arcs' sweep, so
 * a half drawn once comes back as its exact mirror image.
 */
function affine(d, sx, tx = 0, sy = 1, ty = 0) {
  const arity = { M: 2, L: 2, T: 2, H: 1, V: 1, Q: 4, S: 4, C: 6, A: 7, Z: 0 }
  const tokens = d.match(/[A-Za-z]|-?(?:\d*\.\d+|\d+)/g)
  const out = []
  let cmd = 'M'
  for (let i = 0; i < tokens.length;) {
    if (/[A-Za-z]/.test(tokens[i])) {
      cmd = tokens[i++]
      out.push(cmd)
      if (cmd === 'Z' || cmd === 'z') continue
    }
    const up = cmd.toUpperCase()
    const rel = cmd !== up
    const v = tokens.slice(i, i + arity[up]).map(Number)
    i += arity[up]
    const X = (x) => n(rel ? sx * x : sx * x + tx)
    const Y = (y) => n(rel ? sy * y : sy * y + ty)
    const p = up === 'H' ? [X(v[0])]
      : up === 'V' ? [Y(v[0])]
      : up === 'A' ? [n(Math.abs(sx) * v[0]), n(Math.abs(sy) * v[1]), v[2], v[3], sx * sy < 0 ? 1 - v[4] : v[4], X(v[5]), Y(v[6])]
      : v.map((c, j) => (j % 2 ? Y(c) : X(c)))
    out.push(p.join(' '))
  }
  return out.join(' ')
}
/** The path mirrored across the vertical x = c. */
const flipX = (d, c = 100) => affine(d, -1, 2 * c)
/** The path and its mirror image across x = c: draw the left half, get both. */
const both = (d, c = 100) => d + flipX(d, c)
/** A parapet from (x0, y) to (x1, y): k merlons of height h with k - 1 crenels between, merlons at both ends. */
const battlement = (x0, x1, y, k, h = 3.5) => {
  const u = (x1 - x0) / (2 * k - 1)
  return `M${n(x0)} ${n(y)}` + repeat(2 * k - 1, (i) => (i % 2 ? `H${n(x0 + (i + 1) * u)}` : `V${n(y - h)}H${n(x0 + (i + 1) * u)}V${n(y)}`))
}

// Bruges: the Belfort and the Halle on the Markt
function belfortPlate() {
  return [
    // the octagon lantern, its tall lancets and the parapet
    line('M86 52V20H114V52M83 20H117M83 20V16H117V20'),
    line(both('M93 20V52'), 1.1),
    line(pointed(96.5, 48, 7, 22) + 'M100 16V7' + ring(100, 5, 1.8), 1.3),
    line(both('M84 16V10L86 5 88 10V16'), 1.3),
    // the square stages, the turrets at their corners, the clock
    line('M80 120V52H120V120M76 52H124'),
    line(both('M76 52V40L79 31 82 40V52'), 1.5),
    line('M80 82H120', 1.4),
    line(ring(100, 66, 8) + 'M100 60V66H105', 1.3),
    line(pointed(93, 104, 14, 18) + opening(93, 120, 14, 12), 1.35),
    // the Halle's wings and their crenels
    line(both('M20 120V84H80')),
    line(both(battlement(20, 80, 84, 10, 3)), 1.2),
    line(both(openings(5, 25, 114, 11, 6, 14, pointed)), 1.2),
    line(both(panes(5, 25, 90, 11, 6, 6)), 1.1),
    // a stepped gable either side
    line(both('M2 120V60h3v-6h4v-6h4v6h4v6h3V120'), 1.5),
    line(both(panes(2, 4.5, 70, 9, 4, 8) + panes(2, 4.5, 90, 9, 4, 8)), 1.1),
    ground(120),
  ]
}

// Ghent: the Gravensteen over the Lieve: curtain wall, gatehouse and keep, a bartizan on every corner
function gravensteenPlate() {
  /** A round bartizan corbelled out at x: crenellated top at y, the drum down to y + 12, the corbel to a point. */
  const bartizan = (x, y, r = 5) =>
    `M${n(x - r)} ${n(y + 12)}V${y}` + battlement(x - r, x + r, y, 3, 3).replace(/^M[\d. ]+/, '') +
    `V${n(y + 12)}Q${x} ${n(y + 21)} ${n(x - r)} ${n(y + 12)}M${n(x - r)} ${n(y + 12)}H${n(x + r)}`
  const tip = 16.5 // the corbel's point under the bartizan's top
  const base = 108, wall = 62, gate = 38, keep = 12
  return [
    // the keep behind: its parapet between two bartizans, two pairs of windows
    line(both(`M70 ${wall + 0.5}V${keep + tip}`) + battlement(75, 125, keep + 4, 5, 3.5)),
    line(both(bartizan(70, keep)), 1.4),
    line(both(opening(73, wall - 4, 4, 10) + opening(90, gate - 4, 4, 10)), 1.15),
    // the gatehouse in the middle of the wall, its own bartizans and the gate
    line(both(`M84 ${base}V${gate + tip}`) + battlement(88.5, 111.5, gate + 4, 3, 3.5)),
    line(both(bartizan(84, gate, 4.5)), 1.35),
    line(opening(91, base, 18, 28) + both(rect(89, gate + 18, 3, 7)), 1.2),
    // the curtain wall, a bartizan at each corner and two between
    line(both(`M22 ${base}V${wall + tip}`)),
    line(both(battlement(26.5, 49.5, wall + 4, 3, 3.5) + battlement(58.5, 84, wall + 4, 3, 3.5)), 1.4),
    line(both(bartizan(22, wall, 4.5) + bartizan(54, wall, 4.5)), 1.35),
    line(both(`M38 ${wall + 18}v9M70 ${wall + 18}v9`), 1.15),
    // the quay and the Lieve
    line(`M10 ${base}H190`, 1.6),
    river(base + 7),
  ]
}

// Luxembourg: the Pont Adolphe over the Pétrusse
function adolphePlate() {
  const inner = [[30, 118], [30, 60], [100, 60]], outer = [[20, 118], [20, 52], [100, 52]]
  const joints = repeat(11, (i) => {
    const t = (i + 1) / 12, a = quad(...inner, t), b = quad(...outer, t)
    return `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`
  })
  const lamp = (x) => line(`M${x} 38V22M${x - 3} 22h6l-1-6h-4ZM${x - 3.4} 16 ${x} 13 ${x + 3.4} 16`, 1.2)
  return [
    // the deck, its balustrade and lamps
    line('M2 46H198M2 38H198'),
    line(repeat(33, (i) => `M${4 + i * 6} 38V46`), 1),
    line('M2 50H198', 1.3),
    lamp(44), lamp(100), lamp(156),
    // the great arch and its voussoirs, the small end arches
    line('M30 118Q30 60 100 60Q170 60 170 118'),
    line('M20 118Q20 52 100 52Q180 52 180 118', 1.4),
    line(both(joints), 1),
    line(both(opening(4, 100, 10, 28) + 'M2 50V118'), 1.4),
    // the wooded valley under it
    line(both('M34 118Q38 108 46 110Q50 102 58 106Q64 100 70 106Q76 102 82 108'), 1.2),
    ground(118),
  ]
}

// Lyon: the basilica of Fourvière, four towers round its front
function fourvierePlate() {
  const tower = (x, top, w) => [
    line(`M${x} 112V${top}H${x + w}V112`),
    line(`M${n(x + w * 0.28)} ${top}V112M${n(x + w * 0.72)} ${top}V112M${x} ${top + 26}H${x + w}M${x} ${top + 52}H${x + w}`, 1.15),
    line(`M${x - 3} ${top}H${x + w + 3}V${top - 4}H${x - 3}Z` + battlement(x - 3, x + w + 3, top - 4, 5, 3.5), 1.3),
    line(pointed(n(x + w / 2 - 2.5), top + 22, 5, 14) + pointed(n(x + w / 2 - 2.5), top + 48, 5, 14) + pointed(n(x + w / 2 - 3), top + 72, 6, 14), 1.1),
  ]
  return [
    // the rear towers over the pediment
    line(both('M72 60V30H90V60'), 1.4),
    line(both('M70 30H92V26H70Z' + battlement(70, 92, 26, 4, 3.5)), 1.15),
    // the front between its towers: pediment, the porch's columns, three doors
    line('M66 112V62H134V112M64 62 100 40 136 62'),
    line(ring(100, 53, 4) + 'M100 40V33M100 33a2 2 0 1 0 0.1 0', 1.2),
    line('M66 72H134M66 76H134', 1.3),
    line(both('M78 76V108M90 76V108') + 'M68 108H132', 1.3),
    line(opening(94, 112, 12, 18) + both(opening(70, 112, 6, 12)), 1.15),
    ...tower(40, 38, 26),
    ...tower(134, 38, 26),
    // the hill falling to the Saône
    line('M2 124Q30 112 46 112H154Q170 112 198 124'),
    line(both('M14 124Q18 116 26 118') + 'M40 130H160', 1.15),
  ]
}

// Marseille: Notre-Dame de la Garde on its rock
function gardePlate() {
  const stripes = (x0, x1, y0, y1, pitch = 6) => repeat(Math.floor((y1 - y0) / pitch), (i) => `M${x0} ${n(y0 + pitch * (i + 0.5))}H${x1}`)
  return [
    // the bell tower, its belfry, the pedestal and the Virgin on it
    line('M120 96V40H146V96'),
    line(stripes(120, 146, 64, 96), 1),
    line(opening(126, 60, 14, 18) + 'M118 40H148M122 40V32H144V40', 1.35),
    line('M128 32V26H138V32M129.6 26 131.6 12H134.4L136.4 26Z' + ring(133, 9.4, 2.4), 1.2),
    // the nave, its dome on a drum
    line('M54 96V66H120'),
    line(stripes(54, 120, 70, 96), 1),
    line(openings(4, 64.5, 92, 13, 6, 14), 1.2),
    line('M66 66V58H94V66M64 58H96M68 58Q68 38 80 36Q92 38 92 58'),
    line('M80 36V30M77.6 32H82.4' + openings(3, 70.3, 64, 8, 3.4, 5), 1.15),
    // the old fort walls and the rock under them
    line('M40 112V96H160V112M36 96H164'),
    line(both(panes(2, 50, 102, 20, 4, 5)) + 'M96 112V104H104V112', 1.1),
    line(both('M2 126Q18 120 28 114L40 112M20 120 26 124'), 1.4),
    ground(126),
  ]
}

// Nice: the Negresco's dome on the Promenade
function negrescoPlate() {
  const palm = (x, h, lean) => line(`M${x} 120Q${x + lean * 0.3} ${120 - h * 0.6} ${x + lean} ${120 - h}` +
    [[8, -4, 14, 3], [-8, -4, -14, 3], [6, -8, 12, -8], [-6, -8, -12, -8], [4, 3, 8, 10], [-4, 3, -8, 10], [1, -6, 0, -11]].map(([cx, cy, ex, ey]) => `M${x + lean} ${120 - h}q${cx} ${cy} ${ex} ${ey}`).join(''), 1.3)
  // the hotel drawn about its own lines, then moved so the whole front sits in the middle
  const at = (d) => affine(d, 1, -3)
  return [
    // the rotunda and its pink dome
    line(at('M38 112V62H78V112')),
    line(at('M34 62Q36 30 58 22Q80 30 82 62M32 62H84')),
    line(at(both('M46 60Q46 34 58 24', 58) + 'M58 22V62'), 1.1),
    line(at('M53 22V14H63V22M52 14 58 6 64 14M58 6V2'), 1.3),
    line(at(panes(2, 45, 70, 18, 8, 10) + panes(2, 45, 88, 18, 8, 10)), 1.1),
    // the long white front and its mansard
    line(at('M78 112V56H172V112M76 56 82 44H168L174 56M76 56H174')),
    line(at(openings(7, 84.2, 54, 12.6, 6, 8)), 1.1),
    line(at(panes(7, 84.2, 64, 12.6, 6, 9) + panes(7, 84.2, 80, 12.6, 6, 9)), 1.05),
    line(at('M78 76H172M78 92H172'), 1.2),
    line(at(opening(119, 112, 12, 14) + both(panes(3, 84, 98, 10, 6, 8), 125)), 1.1),
    // palms on the promenade
    palm(14, 58, 2), palm(186, 58, -2),
    line('M2 120H198', 1.6),
    line('M12 126H70M90 126H130M150 126H188M40 132H160', 1.2),
  ]
}

// Bordeaux: the Place de la Bourse and its double in the Miroir d'eau, engraved as broken strokes on the water
function boursePlate() {
  const base = 72, edge = 76, top = 78, k = 0.84
  // the left half of the front, mirrored about the axis x = 100
  const upper = [21.5, 31.5, 44.5, 54.5, 64.5, 74.5, 86, 93]
  const dormers = [48, 57, 66, 75]
  const half = [
    // the long wing: its cornice, the mansard and its round dormers
    line(`M16 ${base}V41H82M12 41H82M16 41 20 32H82`),
    line(openings(4, dormers[0], 38, 9, 4, 5), 1.1),
    // the end pavilion and its pediment
    line(`M42 41V${base}M16 41L29 30 42 41`, 1.4),
    // tall windows over the arcade
    line(upper.map((x) => opening(x, 56, 5, 11) + opening(x, base, 5, 11)).join(''), 1.1),
    line('M16 58H82', 1.2),
    // the central pavilion: its cornice, the pediment and the tall rounded roof
    line(`M82 ${base}V38H100M80 38H100`, 1.6),
    line('M84 38L100 29', 1.4),
    line('M80 38C80 22 87 13 100 13'),
    line('M97 13V8H100', 1.3),
  ]
  const front = half.map((l) => ({ ...l, d: both(l.d) }))
  // where the front stands solid at height y, and where its windows open, on the left half
  const roof = Array.from({ length: 61 }, (_, i) => { const t = i / 60, u = 1 - t; return [u ** 3 * 80 + 3 * u * u * t * 80 + 3 * u * t * t * 87 + t ** 3 * 100, u ** 3 * 38 + 3 * u * u * t * 22 + 3 * u * t * t * 13 + t ** 3 * 13] })
  const solidAt = (y) => {
    if (y >= 41) return [[16, 100]]
    const out = []
    if (y >= 32) out.push([16 + (41 - y) / 2.25, 82])
    if (y >= 38) out.push([80, 100])
    else if (y >= 13) out.push([roof.find(([, ry]) => ry <= y)[0], 100])
    else if (y >= 8) out.push([97, 100])
    return out
  }
  const holesAt = (y) => [
    ...(y >= 45 && y <= 56) || (y >= 61 && y <= base) ? upper.map((x) => [x, x + 5]) : [],
    ...(y >= 33 && y <= 38) ? dormers.map((x) => [x, x + 4]) : [],
  ]
  // the reflection: one stroke every 3 px down the water, cut where the windows are and broken by ripples
  let strokes = ''
  for (let j = 0; ; j++) {
    const yr = top + 1.6 + j * 3.1
    const y = base - (yr - top) / k
    if (y < 8) break
    let segs = solidAt(y)
    for (const [h0, h1] of holesAt(y)) segs = segs.flatMap(([p, q]) => (h1 <= p || h0 >= q ? [[p, q]] : [[p, h0], [h1, q]].filter(([u, v]) => v - u > 0.8)))
    const all = [...segs, ...segs.map(([p, q]) => [200 - q, 200 - p])].sort((u, v) => u[0] - v[0])
    const runs = []
    for (const seg of all) {
      const last = runs.at(-1)
      if (last && seg[0] <= last[1] + 0.01) last[1] = Math.max(last[1], seg[1])
      else runs.push([...seg])
    }
    for (const [p, q] of runs) {
      let x = p
      let cut = p + 9 + ((j * 7 + Math.round(p)) % 17)
      while (cut < q - 5) {
        strokes += `M${n(x)} ${n(yr)}H${n(cut)}`
        x = cut + 2.4
        cut = x + 12 + ((j * 11 + Math.round(x)) % 15)
      }
      strokes += `M${n(x)} ${n(yr)}H${n(q)}`
    }
  }
  return [
    ...front,
    line(`M2 ${base}H198`, 1.6),
    line(`M2 ${edge}H198`, 1.2),
    line(strokes, 0.95),
    line(both('M3 82H12M5 90H13M3 100H12M5 110H13M3 120H12'), 1.1),
  ]
}

// Strasbourg: the west front and its one spire on the north tower
function cathedralePlate() {
  const north = 77 // the axis of the north tower
  const at = (d) => both(d, north)
  // the spire: six stepped stages of stair turrets, each a little narrower, then the lantern and the cross
  const stages = [9, 7.6, 6.2, 4.8, 3.4, 2.2]
  const step = 4.8
  const spire = at(`M${north - 9} 38` + stages.map((hw, i) => `V${n(38 - step * (i + 1))}H${n(north - (stages[i + 1] ?? 1.2))}`).join('')) +
    `M${north - 1.2} 9.2H${north + 1.2}M${north} 9.2V2.6M${north - 1.6} 4.8H${north + 1.6}`
  return [
    // the north tower's octagon, its open stair turrets and the stepped spire
    line(at('M69 66V38H77')),
    line(at('M72.5 38V66'), 1.05),
    line(pointed(74, 62, 6, 21) + at('M66 38H77'), 1.3),
    line(at('M64 66V36H68V66M64 36 66 29 68 36') + at(repeat(5, (i) => `M64 ${42 + i * 4.6}H68`)), 1.2),
    line(spire, 1.5),
    line(at(repeat(5, (i) => `M${n(north - stages[i])} ${n(38 - step * (i + 1))}v-2.4`)), 1.1),
    // the west front: buttresses, the platform and its balustrade
    line(both('M66 126V66H100M64 66H100')),
    line(both('M88 126V66') + 'M90 62H134', 1.3),
    line(repeat(9, (i) => `M${92 + i * 5} 62V66`), 1.05),
    // the belfry between the towers and the harp-string tracery
    line(both('M66 75H100'), 1.2),
    line(openings(4, 90.2, 73, 5.6, 2.8, 6, pointed), 1.05),
    line(both(pointed(71, 73, 5, 6) + pointed(78, 73, 5, 6)), 1.05),
    line(both(repeat(5, (i) => `M${69 + i * 4} 79V97`)), 1),
    // the great rose
    line(ring(100, 87, 10) + ring(100, 87, 3.4), 1.4),
    line(repeat(12, (i) => { const a = (i * Math.PI) / 6; return `M${n(100 + 3.4 * Math.cos(a))} ${n(87 + 3.4 * Math.sin(a))}L${n(100 + 10 * Math.cos(a))} ${n(87 + 10 * Math.sin(a))}` }), 0.95),
    // the gallery and three portals under their tall gables
    line(both('M66 99.5H100'), 1.3),
    line(both('M88 126V108L100 92') + both('M68 126V112L77 101 86 112V126'), 1.4),
    line(pointed(93, 126, 14, 20) + both(pointed(73, 126, 8, 14)), 1.15),
    // half-timbered houses down the old street either side
    line(both('M6 126V96H32M4 96 19 76 30.5 91.3M32 126V92H58V126M30 92 45 70 60 92'), 1.4),
    line(both('M6 106H32M6 116H32M32 102H58M32 112H58M13 96V126M25 96V126M39 92V126M51 92V126M6 96 13 106M32 96 25 106M32 92 39 102M58 92 51 102'), 1),
    line(both(panes(2, 15, 108, 5, 3, 5) + panes(2, 41, 104, 5, 3, 5) + rect(17.5, 84, 3, 4) + rect(43.5, 78, 3, 4)), 1),
    ground(126),
  ].map((l) => ({ ...l, d: affine(l.d, 1, 0, 1, 2) }))
}

// Toulouse: the octagonal tower of Saint-Sernin over its chevet
function sterninPlate() {
  const tiers = [[86, 70, 26, 'round'], [70, 58, 23, 'round'], [58, 48, 20, 'round'], [48, 39, 17, 'mitre'], [39, 31, 14, 'mitre']]
  const mitre = (x, y, w, h) => `M${n(x)} ${n(y)}V${n(y - h + w / 2)}L${n(x + w / 2)} ${n(y - h)}L${n(x + w)} ${n(y - h + w / 2)}V${n(y)}`
  const chapels = [[28, 44], [56, 76], [88, 112], [124, 144], [156, 172]]
  return [
    ...tiers.map(([b, t, hw]) => line(`M${100 - hw} ${b}V${t}H${100 + hw}V${b}M${100 - hw - 2} ${t}H${100 + hw + 2}`, b === 86 ? 1.75 : 1.5)),
    ...tiers.map(([b, t, hw, kind]) => line(openings(3, n(100 - hw * 0.72), b - 2, n(hw * 0.56), n(hw * 0.32), n((b - t) * 0.66), kind === 'round' ? opening : mitre), 1.1)),
    line('M86 31 100 4 114 31M100 4V1', 1.5),
    // the transept roofs and the chevet's ring of chapels
    line(both('M20 120V96L46 86H100M46 86 74 76')),
    line(both('M60 104H100M60 104V96'), 1.3),
    line(both(openings(2, 65, 102, 22, 6, 4)) + ring(100, 96, 3.6), 1.1),
    line('M28 120V110Q36 102 44 110V120M56 120V108Q66 98 76 108V120M88 120V106Q100 96 112 106V120M124 120V108Q134 98 144 108V120M156 120V110Q164 102 172 110V120', 1.4),
    line(chapels.map(([a, b]) => opening(n((a + b) / 2 - 2), 118, 4, 7)).join(''), 1),
    ground(120),
  ]
}

// Montpellier: the Peyrou's water tower in the middle of its terrace, the Saint-Clément aqueduct running off behind
function peyrouPlate() {
  /** A clipped plane tree: a lobed crown on a short trunk standing on y. */
  const tree = (x, y, r) => {
    const lobes = 7
    const pts = Array.from({ length: lobes }, (_, i) => {
      const a = Math.PI + (i * Math.PI) / (lobes - 1)
      return [n(x + r * Math.cos(a)), n(y - r * 1.2 + r * 0.9 * Math.sin(a))]
    })
    const crown = `M${pts[0][0]} ${pts[0][1]}` + pts.slice(1).map(([px, py]) => `A${n(r * 0.42)} ${n(r * 0.42)} 0 0 1 ${px} ${py}`).join('') +
      `Q${x} ${n(y - r * 0.2)} ${pts[0][0]} ${pts[0][1]}`
    return crown + `M${n(x - 1)} ${n(y - r * 0.7)}V${y}M${n(x + 1)} ${n(y - r * 0.7)}V${y}`
  }
  return [
    // the pavilion: paired columns round six faces, the entablature, the attic and its low dome
    line('M2 102H138M138 102V118'),
    line(both('M66 102V94H100')),
    line(both('M69 94V54M72 94V54M79 94V54M82 94V54M85 94V54M88 94V54'), 1.2),
    line(both('M64 54H100M64 54V46H100M61 46H100'), 1.6),
    line(both('M68 46V40H100M70 40Q84 29 100 28'), 1.4),
    line('M97 28V24H103V28M100 24V19', 1.3),
    line(opening(89, 94, 22, 28) + both(opening(73, 94, 6, 22)), 1.1),
    // the balustrade along the promenade
    line('M2 96H62', 1.3),
    line(repeat(11, (i) => `M${4 + i * 5.6} 96V102`), 1),
    // the aqueduct: big arches below, small ones above, the channel on top
    line('M138 50H198M138 56H198M138 78H198'),
    line(openings(8, 141.1, 78, 7.4, 4.4, 17), 1.1),
    line(openings(4, 142, 118, 14.8, 10, 34), 1.35),
    // plane trees behind the balustrade
    line(tree(15, 96, 13) + tree(42, 96, 12), 1.2),
    ground(118),
  ]
}

export const world02 = [
  {
    id: 'bruges',
    names: names('Bruges', 'Брюгге', 'Брюгге'),
    aliases: ['brugge', 'bruges', 'брюгге', 'brügge', 'brujas', 'bruggia', 'brugia'],
    latin: 'BRUGGE',
    nation: 'BELGIË',
    value: '€1,95',
    engraving: { width: 200, height: 140, layers: belfortPlate() },
    stamps: [
      stamp('BELFORT', names('Belfry on the Markt', 'Белфорт на площади Маркт', 'Белфорт на площі Маркт'), belfort()),
      stamp('REIEN', names('Swans on the canals', 'Лебеди на каналах', 'Лебеді на каналах'), reien()),
      stamp('MOLEN', names('Windmill on the ramparts', 'Мельница на валу', 'Вітряк на валу'), molen()),
    ],
  },
  {
    id: 'ghent',
    names: names('Ghent', 'Гент', 'Гент'),
    aliases: ['gent', 'ghent', 'гент', 'gand', 'gante', 'gandawa'],
    latin: 'GENT',
    nation: 'BELGIË',
    value: '€1,95',
    engraving: { width: 200, height: 140, layers: gravensteenPlate() },
    stamps: [
      stamp('GRASLEI', names('Graslei on the Leie', 'Граслей на реке Лейе', 'Граслей на річці Лейе'), graslei()),
      stamp('GRAVENSTEEN', names('Gravensteen castle', 'Замок Гравенстен', 'Замок Гравенстен'), gravensteen()),
      stamp('DRIE TORENS', names('Three towers at sundown', 'Три башни на закате', 'Три вежі на заході сонця'), drieTorens()),
    ],
  },
  {
    id: 'luxembourg',
    names: names('Luxembourg', 'Люксембург', 'Люксембург'),
    aliases: ['luxembourg', 'lëtzebuerg', 'letzebuerg', 'luxemburg', 'люксембург', 'luxemburgo', 'lussemburgo', 'luksemburg', 'luxembourg city', 'luxembourg-ville', 'stad lëtzebuerg'],
    latin: 'LËTZEBUERG',
    nation: 'LUXEMBOURG',
    value: '€1,25',
    engraving: { width: 200, height: 140, layers: adolphePlate() },
    stamps: [
      stamp('ADOLPHE', names('Adolphe Bridge', 'Мост Адольфа', 'Міст Адольфа'), adolphe()),
      stamp('GRUND', names('The Grund on the Alzette', 'Грунд на реке Альзетт', 'Ґрунд на річці Альзетт'), grund()),
      stamp('CATHÉDRALE', names('Notre-Dame Cathedral spires', 'Шпили собора Нотр-Дам', 'Шпилі собору Нотр-Дам'), notreDameLux()),
    ],
  },
  {
    id: 'lyon',
    names: names('Lyon', 'Лион', 'Ліон'),
    aliases: ['lyon', 'lyons', 'лион', 'ліон', 'lione', 'lión', 'lião', 'liyon', 'lugdunum'],
    latin: 'LYON',
    nation: 'FRANCE',
    value: '€1,39',
    engraving: { width: 200, height: 140, layers: fourvierePlate() },
    stamps: [
      stamp('FOURVIÈRE', names('Fourvière Basilica', 'Базилика Фурвьер', 'Базиліка Фурв’єр'), fourviere()),
      stamp('QUAIS DE SAÔNE', names('Painted houses on the Saône', 'Цветные дома на Соне', 'Кольорові будинки на Соні'), saone()),
      stamp('LUMIÈRES', names('Festival of Lights', 'Праздник света', 'Свято світла'), lumieres()),
    ],
  },
  {
    id: 'marseille',
    names: names('Marseille', 'Марсель', 'Марсель'),
    aliases: ['marseille', 'marseilles', 'марсель', 'marsella', 'marsiglia', 'marselha', 'marsylia', 'massilia'],
    latin: 'MARSEILLE',
    nation: 'FRANCE',
    value: '€1,39',
    engraving: { width: 200, height: 140, layers: gardePlate() },
    stamps: [
      stamp('BONNE MÈRE', names('Notre-Dame de la Garde', 'Нотр-Дам-де-ла-Гард', 'Нотр-Дам-де-ла-Гард'), bonneMere()),
      stamp('VIEUX-PORT', names('Fishing boats in the Old Port', 'Лодки в Старом порту', 'Човни в Старому порту'), vieuxPort()),
      stamp('CALANQUES', names('The calanques', 'Каланки', 'Каланки'), calanques()),
    ],
  },
  {
    id: 'nice',
    names: names('Nice', 'Ницца', 'Ніцца'),
    aliases: ['nice', 'nizza', 'ницца', 'ніцца', 'ніца', 'niza', 'nissa', 'nicea'],
    latin: 'NICE',
    nation: 'FRANCE',
    value: '€1,39',
    engraving: { width: 200, height: 140, layers: negrescoPlate() },
    stamps: [
      stamp('PROMENADE', names('Promenade des Anglais', 'Английская набережная', 'Англійська набережна'), promenade()),
      stamp('NEGRESCO', names('Hôtel Negresco', 'Отель Негреско', 'Готель Негреско'), negresco()),
      stamp('COURS SALEYA', names('Cours Saleya flower market', 'Цветочный рынок Кур-Салея', 'Квітковий ринок Кур-Салея'), saleya()),
    ],
  },
  {
    id: 'bordeaux',
    names: names('Bordeaux', 'Бордо', 'Бордо'),
    aliases: ['bordeaux', 'бордо', 'bordèu', 'burdeos', 'burdigala'],
    latin: 'BORDEAUX',
    nation: 'FRANCE',
    value: '€1,39',
    engraving: { width: 200, height: 140, layers: boursePlate() },
    stamps: [
      stamp('MIROIR D’EAU', names('Water mirror, Place de la Bourse', 'Водное зеркало на площади Биржи', 'Водне дзеркало на площі Біржі'), miroir()),
      stamp('GROSSE CLOCHE', names('Grosse Cloche gate', 'Ворота Гросс-Клош', 'Брама Ґросс-Клош'), grosseCloche()),
      stamp('VIGNOBLES', names('Vineyards at sundown', 'Виноградники на закате', 'Виноградники на заході сонця'), vignobles()),
    ],
  },
  {
    id: 'strasbourg',
    names: names('Strasbourg', 'Страсбург', 'Страсбург'),
    aliases: ['strasbourg', 'strassburg', 'straßburg', 'страсбург', 'estrasburgo', 'strasburgo', 'strasburg', 'strossburi'],
    latin: 'STRASBOURG',
    nation: 'FRANCE',
    value: '€1,39',
    engraving: { width: 200, height: 140, layers: cathedralePlate() },
    stamps: [
      stamp('CATHÉDRALE', names('Strasbourg Cathedral', 'Страсбургский собор', 'Страсбурзький собор'), cathedrale()),
      stamp('PETITE FRANCE', names('La Petite France on the Ill', 'Маленькая Франция на Иле', 'Маленька Франція на Ілі'), petiteFrance()),
      stamp('CIGOGNES', names('Storks on the rooftops', 'Аисты на крышах', 'Лелеки на дахах'), cigognes()),
    ],
  },
  {
    id: 'toulouse',
    names: names('Toulouse', 'Тулуза', 'Тулуза'),
    aliases: ['toulouse', 'тулуза', 'tolosa', 'tuluza'],
    latin: 'TOULOUSE',
    nation: 'FRANCE',
    value: '€1,39',
    engraving: { width: 200, height: 140, layers: sterninPlate() },
    stamps: [
      stamp('CAPITOLE', names('The Capitole', 'Капитолий', 'Капітолій'), capitole()),
      stamp('PONT NEUF', names('Pont Neuf on the Garonne', 'Новый мост на Гаронне', 'Новий міст на Гаронні'), pontNeuf()),
      stamp('VIOLETTES', names('Toulouse violets', 'Тулузские фиалки', 'Тулузькі фіалки'), violettes()),
    ],
  },
  {
    id: 'montpellier',
    names: names('Montpellier', 'Монпелье', 'Монпельє'),
    aliases: ['montpellier', 'монпелье', 'монпельє', 'montpelhièr', 'montpelhier'],
    latin: 'MONTPELLIER',
    nation: 'FRANCE',
    value: '€1,39',
    engraving: { width: 200, height: 140, layers: peyrouPlate() },
    stamps: [
      stamp('COMÉDIE', names('Opéra Comédie & the Three Graces', 'Опера Комеди и Три грации', 'Опера Комеді й Три грації'), comedie()),
      stamp('PEYROU', names('Peyrou water tower & aqueduct', 'Водонапорная башня Пейру и акведук', 'Водонапірна вежа Пейру й акведук'), peyrou()),
      stamp('SAINT-PIERRE', names('Porch of Saint-Pierre Cathedral', 'Портик собора Святого Петра', 'Портик собору Святого Петра'), saintPierre()),
    ],
  },
]
