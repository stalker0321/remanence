/**
 * World issue, batch 06 (December 2026): Edinburgh, Dublin, Manchester,
 * Liverpool, Oxford, Copenhagen, Oslo, Helsinki, Bergen and Reykjavik. Three
 * colour prints a city in the 76 x 76 window and one landmark plate
 * (200 x 140, open line work) for the back. Historic buildings, water and
 * street scenes only: no flags, emblems, anything military, and no modern
 * works whose makers license their image.
 */
import {
  accent, arch, arcade, box, brick, circle, disc, dusk, flat, group, gulls, ink, lancet,
  n, names, pen, place, repeat, row, sand, sky, skyPrint, solid, stamp, sun, water, white, windows,
} from './kit.mjs'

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
/** Water under a quay, the study's broken lines. */
const river = (y = 118) =>
  line(`M3 ${y}H197M17 ${y + 6}H66M91 ${y + 6}H118M147 ${y + 6}H186M54 ${y + 12}H101M123 ${y + 12}H154`, 1.3)
/** y on a symmetric quadratic arc from (x0, y0) to (x1, y0) with its control at height yc. */
const arc = (x0, x1, y0, yc) => (x) => { const t = (x - x0) / (x1 - x0); return y0 - 2 * t * (1 - t) * (y0 - yc) }
/** y = f(x) drawn as a polyline from x0 to x1. */
const trace = (f, x0, x1, step = 4) => {
  const xs = []
  for (let x = x0; x < x1; x += step) xs.push(x)
  xs.push(x1)
  return xs.map((x, i) => `${i ? 'L' : 'M'}${n(x)} ${n(f(x))}`).join('')
}

// ---- symmetry: draw one half, mirror it in code -------------------------------------
const ARITY = { M: 2, L: 2, T: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, A: 7, Z: 0 }
/** Maps a path through x' = s * x + dx, y' = y + dy, where s is 1 or -1; relative steps follow. */
function remap(d, s, dx, dy = 0) {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)/g)
  const out = []
  let cmd = ''
  for (let i = 0; i < tokens.length;) {
    if (/[a-zA-Z]/.test(tokens[i])) {
      cmd = tokens[i++]
      out.push(cmd)
      if (cmd === 'Z' || cmd === 'z') continue
    }
    const up = cmd.toUpperCase()
    const rel = cmd !== up
    const v = tokens.slice(i, i + ARITY[up]).map(Number)
    i += ARITY[up]
    const X = (x) => n(s * x + (rel ? 0 : dx))
    const Y = (y) => n(y + (rel ? 0 : dy))
    let w
    if (up === 'H') w = [X(v[0])]
    else if (up === 'V') w = [Y(v[0])]
    else if (up === 'A') w = [v[0], v[1], s < 0 ? -v[2] : v[2], v[3], s < 0 ? 1 - v[4] : v[4], X(v[5]), Y(v[6])]
    else w = v.map((value, k) => (k % 2 ? Y(value) : X(value)))
    out.push(w.join(' '))
  }
  return out.join(' ').replace(/ ([a-zA-Z])/g, '$1').replace(/([a-zA-Z]) /g, '$1')
}
/** The path reflected in the vertical line x = c. */
const mirror = (d, c = 100) => remap(d, -1, 2 * c)
/** A half drawing and its reflection in x = c: one path, exactly symmetric. */
const both = (d, c = 100) => d + mirror(d, c)
const shift = (d, dx, dy = 0) => remap(d, 1, dx, dy)

// ---- stamp helpers ---------------------------------------------------------------
/** A deciduous tree: a round crown on a short trunk, its foot at (x, y). */
function tree(x, y, r, color = accent) {
  return flat(
    pen(`M${x} ${y}V${n(y - r)}`, ink, 1.1),
    solid(`M${n(x - r)} ${n(y - r * 0.9)}Q${n(x - r)} ${n(y - r * 2.2)} ${x} ${n(y - r * 2.3)}Q${n(x + r)} ${n(y - r * 2.2)} ${n(x + r)} ${n(y - r * 0.9)}Q${x} ${n(y - r * 0.4)} ${n(x - r)} ${n(y - r * 0.9)}Z`, color),
  )
}
/** A conifer: three stacked tiers, its foot at (x, y). */
function spruce(x, y, h, color = ink) {
  const w = h * 0.36
  return solid(`M${x} ${n(y - h)}L${n(x + w * 0.55)} ${n(y - h * 0.62)}H${n(x + w * 0.3)}L${n(x + w * 0.8)} ${n(y - h * 0.3)}H${n(x + w * 0.5)}L${n(x + w)} ${y}H${n(x - w)}L${n(x - w * 0.5)} ${n(y - h * 0.3)}H${n(x - w * 0.8)}L${n(x - w * 0.3)} ${n(y - h * 0.62)}H${n(x - w * 0.55)}Z`, color)
}

// =====================================================================================
// Edinburgh • the castle on its rock over the gardens, the shopfronts of Victoria
// Street, Calton Hill's round temple looking back over the Old Town.
// =====================================================================================
function edinburghCastle() {
  return flat(
    skyPrint(12, 13, 7.5, 'M0 25H18M4 28H24M44 7H66M52 10H76'),
    gulls(44, 12, 0.8),
    // the castle rock, dark and craggy, sheer on the gardens' side
    solid('M0 66V50Q4 46 8 46L12 41 18 40 22 36H58L62 40 66 44 71 46 76 52V66Z'),
    pen('M8 48 11 58M18 42 16 51 18 60M27 38 30 47 28 58M38 38 37 46M47 38 45 47 48 58M57 41 61 51M67 46 70 57', dusk, 0.9),
    // the ramparts along the crag
    solid('M12 42V38H60V40L64 40V44H58V42Z', sand),
    pen('M12 38H60', ink, 0.8),
    // the palace and its square tower behind the battery
    solid('M19 36V20H32V36Z', sand),
    solid('M27 20V11H33V20Z', sand),
    solid('M26.5 11Q30 4.5 33.5 11Z', accent),
    pen('M30 5V2M26.5 11H33.5', ink, 0.9),
    solid(windows(3, 20.4, 23, 3.4, 1.6, 2.6) + windows(1, 29, 14, 0, 2, 3.2)),
    pen('M19 27H32', brick, 1),
    // the Half Moon Battery
    solid('M10 42V30Q19 26.5 28 30V42Z', sand),
    pen('M10 30Q19 26.5 28 30', brick, 1.3),
    pen('M10 42V30M28 30V42M10 35.5Q19 32.5 28 35.5', ink, 0.8),
    // the Great Hall and the memorial on Crown Square
    solid('M32 38V21H50V38Z', sand),
    solid('M31 21 34 16H48L51 21Z', accent),
    solid('M39 16V12H43V16Z', sand),
    solid('M38.6 12 41 8.4 43.4 12Z'),
    solid(arcade(4, 34, 31, 4, 2, 5, lancet)),
    pen('M32 24H50', brick, 1),
    // the tall west range, rows of windows over the cliff
    solid('M50 40V22H64V40Z', sand),
    solid('M49 22 51 19H63L65 22Z'),
    solid(windows(4, 51.4, 24.5, 3.2, 1.6, 2.4) + windows(4, 51.4, 29, 3.2, 1.6, 2.4) + windows(4, 51.4, 33.5, 3.2, 1.6, 2.4)),
    pen('M32 38H50M50 40H64M50 22V40', ink, 0.8),
    // Princes Street Gardens and the Ross Fountain
    solid('M0 64H76V76H0Z', dusk),
    tree(6, 68, 5),
    tree(15, 69, 4),
    tree(62, 69, 4.4),
    tree(71, 68, 5),
    solid('M24 76Q38 67 52 76Z', sand),
    solid('M30 70H46L43 73H33Z', white),
    solid('M36.5 70V64H39.5V70Z', sun),
    solid('M33 64H43L41 66H35Z', white),
    solid('M37 64V60.5Q38 58.5 39 60.5V64Z', sun),
    pen('M33 70Q31 67 33 65M43 70Q45 67 43 65', white, 0.7),
    pen('M30 70H46', ink, 0.7),
  )
}

function victoriaStreet() {
  // five tall houses climbing the curve of the street, painted shopfronts under stone
  const house = (x, w, top, base, front, glass) => flat(
    solid(box(x, top, w, base - top), sand),
    solid(`M${x - 0.6} ${top}L${n(x + w / 2)} ${top - 6}L${x + w + 0.6} ${top}Z`),
    solid(box(n(x + w * 0.62), top - 8, 2.4, 5)),
    solid(windows(2, n(x + w * 0.2), top + 3, n(w * 0.38), n(w * 0.22), 4) + windows(2, n(x + w * 0.2), top + 10, n(w * 0.38), n(w * 0.22), 4)),
    solid(box(x, base - 12, w, 12), front),
    solid(box(x, base - 12, w, 2.2)),
    pen(`M${n(x + 1)} ${base - 10.9}H${n(x + w - 1)}`, sun, 0.6),
    solid(box(n(x + 1.4), base - 8, n(w * 0.5), 6), glass),
    pen(`M${n(x + 1.4 + w * 0.25)} ${base - 8}v6`, front, 0.6),
    solid(box(n(x + w * 0.66), base - 8.5, n(w * 0.22), 8.5)),
  )
  return flat(
    skyPrint(64, 10, 7, 'M0 8H16M4 11H22M30 6H48'),
    gulls(36, 6, 0.75),
    // the terrace above the shops and the Old Town crowding behind
    solid('M2 34V18H12V34Z', dusk),
    solid('M3 18 7 -1 11 18Z', dusk),
    pen('M2 22H12M4 14H10M5 8H9', sky, 0.7),
    solid('M12 34V24H22V34Z', dusk),
    house(-2, 16, 24, 54, brick, sky),
    house(14, 14, 28, 57, accent, sky),
    house(28, 15, 31, 60, sun, white),
    house(43, 15, 34, 63, ink, sun),
    house(58, 18, 37, 66, brick, sky),
    pen('M-2 42H76', brick, 0.8),
    // the cobbled street curving down to the Grassmarket
    solid('M0 76V54Q36 58 76 66V76Z', dusk),
    pen('M0 54Q36 58 76 66', ink, 1.1),
    pen('M6 60h7m5 1h8m6 1h7m6 2h8M2 66h9m6 0h8m7 1h9m6 2h8M8 72h8m8 0h9m9 1h8m6 1h6', sand, 0.9),
    // a lamp on the corner
    pen('M10 71V58', ink, 1),
    solid('M8.4 58 10 55 11.6 58Z'),
    disc(10, 58.8, 0.9, sun),
  )
}

function caltonHill() {
  // Dugald Stewart's round temple: a ring of columns under a stepped drum and urn
  const columns = [52, 55.5, 59, 62.5, 66, 69.5].map((x) => box(x, 38, 1.8, 13)).join('')
  return flat(
    solid('M0 0H76V76H0Z', sky),
    disc(22, 34, 10),
    pen('M0 14H24M6 17H30M40 8H62', white, 0.85),
    // the Old Town skyline at sundown: the castle, St Giles' crown, the Balmoral clock
    solid('M0 46V39Q3 37 5 35H8V31H11V27.5H15V31H19V34L23 35 26 39V46Z', dusk),
    solid('M31 46V36H37V46Z', dusk),
    pen('M31.6 36Q34 30 36.4 36M31.6 36Q34 33 36.4 36M34 30.6V26.6', dusk, 1),
    solid('M38 46V40H44V46Z', dusk),
    solid('M44 46V28H49V22.5L50.5 20 52 22.5V28H53V46Z', dusk),
    disc(48.5, 31.5, 1.3, sky),
    solid('M0 52V44H12V42H26V45H40V43H54V52Z', accent),
    solid(windows(6, 2, 46, 4.4, 1.4, 1.8) + windows(6, 29, 46, 4.4, 1.4, 1.8), sun),
    // the hill
    solid('M0 76V58Q20 52 40 56Q52 50 76 52V76Z'),
    pen('M6 64Q16 60 26 62M44 60Q54 57 66 58M10 70Q24 66 36 68', dusk, 0.9),
    // the monument on its podium
    solid('M48 55V51H74V55ZM46 58V55H76V58Z', sand),
    solid('M51 51V38H72V51Z'),
    solid(columns, white),
    solid('M49 38V35H74V38Z', sand),
    solid('M52 35V32H71V35Z', white),
    solid('M54.5 32V29H68.5V32Z', sand),
    solid('M57 29Q61.5 23 66 29Z', white),
    solid('M60 23.4Q59 21 61.5 19.5Q64 21 63 23.4Z', sand),
    pen('M49 38H74M52 35H71M57 29H66', ink, 0.8),
    pen('M61.5 19.5V18', ink, 0.9),
  )
}

function castlePlate() {
  return [
    // the crag: a long tail to the left, sheer cliffs under the west range
    line('M4 124Q16 118 24 108L32 102 40 100 44 92H50M160 94 168 98 174 108 182 112 190 124'),
    line('M26 112 32 120M40 104 37 114 41 124M58 96 63 108 59 120M84 96 81 110M108 96 112 110 108 122M132 98 128 110M150 98 154 112 150 122M170 104 176 116', 1.1),
    // the ramparts along the top of the rock
    line('M44 92V86H50V92M44 92H164V86M160 94V92', 1.5),
    // the palace and its square tower behind the battery
    line('M66 66V40H94V66M90 40V22H102V40M89 22Q95.5 9 103 22M96 12V5', 1.6),
    line(panes(3, 70, 46, 7, 3.6, 6) + panes(1, 94, 27, 0, 4, 7) + 'M66 52H90', 1.1),
    // the Half Moon Battery
    line('M50 92V64Q66 57 82 64V92M50 70Q66 63 82 70', 1.6),
    line('M56 80H76M56 86H76', 1.05),
    // the Great Hall, its tall roof and the lantern on Crown Square
    line('M94 86V50H134V86M92 50 98 40H130L136 50M110 40V32H116V40M109 32 113 26 117 32', 1.6),
    line(openings(5, 98, 76, 7.2, 3.8, 14, pointed), 1.15),
    // the west range, tier on tier of windows over the cliff
    line('M134 86V52H162V94M132 52 136 46H160L164 52', 1.5),
    line(panes(4, 138, 58, 6, 3, 5) + panes(4, 138, 68, 6, 3, 5) + panes(4, 138, 78, 6, 3, 5), 1.05),
    ground(126),
  ]
}

// =====================================================================================
// Dublin • the Ha'penny Bridge at dusk, the Custom House on the Liffey, a row of
// painted Georgian doors and their fanlights.
// =====================================================================================
function hapenny() {
  // the deck rises in one shallow ellipse; the rib under it is filled with iron rings
  const deck = arc(-2, 78, 52, 34)
  const rib = arc(-2, 78, 57, 39)
  const lamp = (x) => {
    const y = n(deck(x) - 3.4)
    return flat(
      pen(`M${n(x - 3.4)} ${y}V${n(y - 5)}Q${x} ${n(y - 10)} ${n(x + 3.4)} ${n(y - 5)}V${y}`, white, 1),
      pen(`M${x} ${n(y - 7.6)}V${n(y - 10)}`, white, 0.9),
      disc(x, n(y - 11.4), 1.6, sun),
      pen(circle(x, n(y - 11.4), 1.6), ink, 0.5),
    )
  }
  return flat(
    skyPrint(62, 12, 7, 'M0 8H20M6 11H28M34 20H50'),
    gulls(16, 13, 0.75),
    // the quay fronts of the north bank
    solid('M0 44V20H14V44ZM28 44V18H42V44ZM56 44V22H76V44Z', brick),
    solid('M14 44V16H28V44ZM42 44V23H56V44Z', sand),
    solid('M-1 20H15L14 17H0ZM13.5 16H28.5L27 13H15ZM27.5 18H42.5L41 15H29ZM41.5 23H56.5L55 20H43ZM55.5 22H77L76 19H57Z'),
    solid(windows(3, 1.6, 23, 4.4, 2, 3) + windows(3, 1.6, 29, 4.4, 2, 3) + windows(3, 29.6, 21, 4.4, 2, 3) + windows(3, 29.6, 27, 4.4, 2, 3) + windows(4, 57.6, 25, 4.6, 2, 3) + windows(4, 57.6, 31, 4.6, 2, 3)),
    solid(windows(3, 15.6, 19, 4.4, 2, 3) + windows(3, 15.6, 25, 4.4, 2, 3) + windows(3, 43.6, 26, 4.4, 2, 3), accent),
    solid('M0 40H76V44H0Z', sand),
    pen(repeat(10, (i) => `M${2 + i * 8} 40v4`), ink, 0.6),
    solid('M0 44H76V48H0Z'),
    water(48),
    // the lamps' reflections and the arch's
    pen('M14 60v3M38 58v5M62 60v3', sun, 1.3),
    pen('M8 66h12m6 2h24m6-2h12M16 71h10m24 0h10', white, 0.9),
    // the stone abutments
    solid('M0 46H5V58H0ZM71 46H76V58H71Z', sand),
    pen('M5 46V58M71 46V58', ink, 0.8),
    // the white iron: chords, rings, railing and its balusters
    pen(trace(deck, -2, 78), white, 1.8),
    pen(trace(rib, 2, 74), white, 1.5),
    pen(repeat(9, (i) => { const x = 6 + i * 8; const y0 = deck(x), y1 = rib(x); return circle(x, n((y0 + y1) / 2), 1.5) }), white, 0.7),
    pen(trace((x) => deck(x) - 3.4, -2, 78), white, 1),
    pen(repeat(20, (i) => { const x = 0 + i * 4; return `M${x} ${n(deck(x))}V${n(deck(x) - 3.4)}` }), white, 0.6),
    lamp(14),
    lamp(38),
    lamp(62),
  )
}

function customHouse() {
  return flat(
    skyPrint(13, 14, 8, 'M0 25H20M42 7H64M50 10H76'),
    gulls(58, 16, 0.75),
    // the dome on its drum and the figure on top
    solid('M32 28V18H44V28Z', white),
    solid(windows(4, 33.2, 20, 2.9, 1.3, 6)),
    solid('M31.5 18Q31.5 10 38 10Q44.5 10 44.5 18Z', accent),
    pen('M35 17Q35 12 38 10.4M41 17Q41 12 38 10.4', white, 0.7),
    solid('M36.8 10V7H39.2V10Z', white),
    solid('M37.2 7V4.4Q38 3 38.8 4.4V7Z', sun),
    pen('M31 18H45M31.4 28H44.6', ink, 1),
    // the long front, the portico and the two end pavilions
    solid('M0 58V34H76V58Z', sand),
    solid('M0 34H76V36.4H0ZM0 50H76V52H0Z', white),
    solid('M26 34 38 26 50 34Z', white),
    pen('M26 34 38 26 50 34Z', ink, 0.8),
    solid('M28 36.4H48V50H28Z'),
    solid(repeat(4, (i) => box(29.4 + i * 5, 36.4, 2.4, 13.6)), white),
    solid('M0 36.4H10V50H0ZM66 36.4H76V50H66Z'),
    solid(repeat(2, (i) => box(1.4 + i * 5, 36.4, 2, 13.6)) + repeat(2, (i) => box(67.6 + i * 5, 36.4, 2, 13.6)), white),
    solid('M0 34 5 30 10 34ZM66 34 71 30 76 34Z', white),
    solid(windows(3, 12.6, 39, 5, 2.4, 4) + windows(3, 12.6, 45, 5, 2.4, 3.4) + windows(3, 51.6, 39, 5, 2.4, 4) + windows(3, 51.6, 45, 5, 2.4, 3.4)),
    solid(arcade(8, 2.2, 58, 4.4, 2.4, 4.4) + arcade(8, 40.6, 58, 4.4, 2.4, 4.4)),
    solid(arch(35.6, 58, 4.8, 5.6)),
    // the quay and the Liffey
    solid('M0 58H76V61H0Z'),
    water(61),
    pen('M30 64H46M33 67H43M35 70H41M36 73H40', white, 1.1),
    pen('M4 64H20M54 64H72M8 68H18M58 68H68', sand, 1),
  )
}

function georgianDoors() {
  const door = (x, color) => {
    const w = 18, m = x + w / 2
    return flat(
      // the stone surround and its two columns
      solid(`M${x - 4} 76V30H${x + w + 4}V76Z`, white),
      solid(`M${x - 5} 30H${x + w + 5}V27H${x - 5}Z`, sand),
      pen(`M${x - 2.4} 32V68M${x + w + 2.4} 32V68`, sand, 1.4),
      // the fanlight
      solid(`M${x} 30A${w / 2} ${w / 2} 0 0 1 ${x + w} 30Z`, sky),
      pen(`M${x} 30A${w / 2} ${w / 2} 0 0 1 ${x + w} 30Z` + [0.2, 0.4, 0.6, 0.8].map((t) => { const a = Math.PI * (1 + t); return `M${m} 30L${n(m + (w / 2) * Math.cos(a))} ${n(30 + (w / 2) * Math.sin(a))}` }).join('') + `M${m - 3} 30A3 3 0 0 1 ${m + 3} 30`, ink, 0.7),
      // the door, its panels, knocker and knob
      solid(box(x, 31, w, 37), color),
      pen(box(x + 2.4, 34, 5.2, 12) + box(x + 10.4, 34, 5.2, 12) + box(x + 2.4, 50, 5.2, 14) + box(x + 10.4, 50, 5.2, 14), ink, 0.6),
      pen(`M${m} 31V68`, ink, 0.8),
      disc(m, 47, 1.3, sun),
      pen(circle(m, 49.4, 1.3), sun, 0.7),
      // the steps
      solid(`M${x - 5} 68H${x + w + 5}V71H${x - 5}ZM${x - 7} 71H${x + w + 7}V76H${x - 7}Z`, sand),
      pen(`M${x - 5} 71H${x + w + 5}`, ink, 0.5),
    )
  }
  return flat(
    solid('M0 0H76V76H0Z', brick),
    pen(repeat(12, (i) => `M0 ${n(3 + i * 6.2)}H76`), sand, 0.35),
    // the sash windows above
    solid(box(6, 2, 22, 16) + box(48, 2, 22, 16), white),
    solid(box(7.4, 3, 19.2, 14) + box(49.4, 3, 19.2, 14), accent),
    pen('M7.4 10H26.6M14 3V17M20 3V17M49.4 10H68.6M56 3V17M62 3V17', white, 0.8),
    door(8, accent),
    door(50, sun),
    // a lamp between the houses
    pen('M38 66V36', ink, 1.1),
    solid('M35.6 36 38 30.6 40.4 36ZM36.2 30.6H39.8V29.4H36.2Z'),
    solid('M36.4 35.6V31.4H39.6V35.6Z', sun),
    // the area railings in front
    pen('M0 68H76M0 73H76' + repeat(26, (i) => `M${1 + i * 3} 76V66`), ink, 0.8),
    solid(repeat(26, (i) => `M${n(0.2 + i * 3)} 66.6 ${1 + i * 3} 64.4 ${n(1.8 + i * 3)} 66.6Z`)),
  )
}

function hapennyPlate() {
  const top = arc(2, 198, 106, 56)
  const under = arc(14, 186, 114, 72)
  const rings = repeat(11, (i) => {
    const x = 30 + i * 14
    const y0 = top(x) + 5, y1 = under(x)
    const r = Math.max(1.6, (y1 - y0) / 2 - 1.4)
    return circle(x, n((y0 + y1) / 2), n(r))
  })
  const lampArch = (x) => {
    const y = n(top(x) - 9)
    return `M${x - 7} ${y}V${n(y - 10)}Q${x} ${n(y - 24)} ${x + 7} ${n(y - 10)}V${y}M${x} ${n(y - 17)}V${n(y - 24)}` + circle(x, n(y - 27.6), 3.4)
  }
  return [
    line(trace(top, 2, 198)),
    line(trace((x) => top(x) + 5, 10, 190), 1.4),
    line(trace(under, 14, 186)),
    line(rings, 1.1),
    line(trace((x) => top(x) - 9, 6, 194), 1.4),
    line(repeat(24, (i) => { const x = 8 + i * 8; return `M${x} ${n(top(x))}V${n(top(x) - 9)}` }), 1),
    line(lampArch(56) + lampArch(100) + lampArch(144), 1.35),
    // the quay walls at either end
    line('M2 106V118M198 106V118M2 106H12M188 106H198', 1.5),
    river(118),
  ]
}

// =====================================================================================
// Manchester • a yellow tram on St Peter's Square under the Town Hall clock, a
// narrowboat in Castlefield under the viaducts, the John Rylands Library.
// =====================================================================================
function clockFace(x, y, r) {
  return flat(
    disc(x, y, r, white),
    pen(circle(x, y, r), ink, n(r * 0.24)),
    pen(`M${x} ${n(y - r * 0.6)}V${y}l${n(r * 0.45)} ${n(r * 0.3)}`, ink, n(r * 0.2)),
  )
}

function manchesterTram() {
  return flat(
    skyPrint(64, 13, 7, 'M0 9H20M6 12H26M40 26H56'),
    gulls(24, 8, 0.75),
    // the Town Hall clock tower behind the square
    solid('M50 54V22H60V54Z', sand),
    solid('M50.5 22V13H59.5V22Z', sand),
    solid('M51 13 55 -1 59 13Z'),
    solid('M49 14V9.5L50 7 51 9.5V14ZM59 14V9.5L60 7 61 9.5V14Z'),
    solid(lancet(52, 21, 2, 5) + lancet(56, 21, 2, 5) + lancet(53.5, 44, 3, 8)),
    pen('M50 22H60M50 34H60', brick, 1.1),
    clockFace(55, 28, 3),
    // the Central Library: a round drum, its colonnade and shallow dome
    solid('M2 56V32Q22 28 42 32V56Z', sand),
    solid('M3 32Q22 20 41 32Q22 29 3 32Z', accent),
    pen('M3 32Q22 29 41 32', ink, 0.9),
    solid(repeat(9, (i) => box(4.4 + i * 4.2, 34, 1.4, 9)), white),
    solid('M2 43H42V45H2Z', white),
    solid('M14 56V38H30V56Z'),
    solid(repeat(4, (i) => box(15 + i * 4.2, 38, 2, 18)), white),
    solid('M13 37H31V39H13Z', white),
    solid(windows(2, 4.4, 48, 4.4, 2, 4) + windows(2, 32.6, 48, 4.4, 2, 4)),
    // the overhead wire and the tram
    pen('M0 47H76', ink, 0.5),
    pen('M34 47 38 51.5 32 51.5M38 51.5H40', ink, 0.8),
    solid('M-2 68V55Q-2 52.5 1 52.5H62Q67 52.5 70 57L73 63V68Z', sun),
    solid('M68.2 56 71.4 62H64V56Z'),
    solid(windows(5, 2, 56, 10.6, 8, 6.4)),
    pen(repeat(5, (i) => `M${n(3 + i * 10.6)} 57.4h4`), sky, 0.7),
    solid('M-2 64H73V68H-2Z', white),
    pen('M-2 64H73', ink, 0.6),
    solid('M30 56H33V68H30Z', ink),
    pen('M31.5 56V68', sun, 0.6),
    disc(70.6, 65.8, 0.9, sun),
    // the square and the rails
    solid('M0 68H76V76H0Z'),
    pen('M0 71H76M0 74H76', dusk, 0.8),
    disc(10, 68.6, 2, ink),
    disc(50, 68.6, 2, ink),
  )
}

function castlefield() {
  const pier = (x) => flat(
    solid(box(x, 26, 8, 30), sand),
    solid(`M${x - 1} 26V21.5h2v1.6h2.4v-1.6h2.4v1.6h2.4v-1.6h1.8V26Z`, sand),
    pen(`M${x} 34H${x + 8}M${x} 44H${x + 8}`, brick, 0.9),
    solid(lancet(x + 2.8, 34, 2.4, 5)),
  )
  return flat(
    skyPrint(14, 12, 7, 'M0 22H18M30 6H52M40 9H62'),
    gulls(46, 12, 0.75),
    // a brick warehouse and its arched shipping hole on the water
    solid('M22 56V30L36 24 50 30V56Z', brick),
    solid(windows(4, 24.6, 32, 6.4, 2.4, 3.4) + windows(4, 24.6, 39, 6.4, 2.4, 3.4) + windows(4, 24.6, 46, 6.4, 2.4, 3.4) + arch(32, 56, 8, 7)),
    pen('M22 30 36 24 50 30', ink, 1),
    solid('M54 56V36H76V56Z', brick),
    solid(windows(4, 56, 39, 5, 2.2, 3) + windows(4, 56, 46, 5, 2.2, 3)),
    solid('M0 56V40H12V56Z', sand),
    solid(windows(2, 2, 43, 5, 2.2, 3) + windows(2, 2, 49, 5, 2.2, 3)),
    // the iron viaduct on its castellated piers
    pier(8),
    pier(58),
    solid('M0 18H76V26H0Z'),
    pen('M0 19.6H76M0 24.4H76' + repeat(19, (i) => `M${i * 4} 24.4l2-4.8 2 4.8`), dusk, 0.6),
    // the basin and a narrowboat moored along it
    solid('M0 56H76V58H0Z'),
    water(58),
    solid('M6 64H70L68 69H9Z'),
    solid('M14 64V59.4H62V64Z', brick),
    solid('M14 59.4H62V58.2H14Z', ink),
    pen('M14 61.6H62', sun, 0.7),
    solid(repeat(6, (i) => circle(n(18 + i * 7.6), 61.8, 1)), white),
    solid('M24 64V60.4H28V64Z', sun),
    pen('M66 64V60.6M66 60.6H70M8 64 4 61.4', ink, 0.9),
    solid('M18 58.2V55.4H20V58.2Z'),
    pen('M10 71H30M44 72H66M20 74H36', sun, 1.1),
  )
}

function rylands() {
  const tower = (x) => flat(
    solid(box(x, 18, 12, 50), brick),
    solid(`M${x - 1} 18V13l1.6-4.4 1.6 4.4h2.6l1.6-6 1.6 6h2.6l1.6-4.4 1.6 4.4V18Z`, brick),
    pen(`M${x} 18H${x + 12}M${x} 30H${x + 12}M${x} 46H${x + 12}`, sand, 0.9),
    solid(lancet(x + 2, 28, 3, 7) + lancet(x + 7, 28, 3, 7) + lancet(x + 3.6, 44, 4.8, 11)),
  )
  return flat(
    skyPrint(38, 8, 6.5, 'M0 10H12M52 6H76M58 9H72'),
    // the gable and the great traceried window
    solid('M22 68V22L38 12 54 22V68Z', brick),
    pen('M23 22 38 13 53 22', sand, 1),
    solid(repeat(6, (i) => `M${n(25 + i * 5)} ${n(22 - Math.min(i, 5 - i) * 2.6)}l1.2-3 1.2 3Z`), brick),
    solid(lancet(29, 46, 18, 22), sky),
    pen('M33.5 46V32M38 46V28M42.5 46V32M29 38H47', white, 0.9),
    pen(circle(38, 31.4, 2.4), white, 0.8),
    pen(lancet(29, 46, 18, 22), ink, 0.9),
    // the deep porch with its door
    solid(lancet(31, 68, 14, 17)),
    solid(lancet(34, 68, 8, 11), sand),
    pen('M38 68V58', ink, 0.8),
    pen('M22 50H54', sand, 1.1),
    solid(repeat(5, (i) => box(25 + i * 5.4, 50.6, 1.6, 3)), sand),
    tower(10),
    tower(54),
    // Deansgate: pavement and a lamp
    solid('M0 68H76V76H0Z'),
    pen('M0 70H76', sand, 0.9),
    pen('M4 72H30M42 73H72', dusk, 0.9),
    pen('M70 68V48', ink, 1),
    solid('M68 48 70 44 72 48Z'),
    disc(70, 48.8, 1, sun),
    pen('M6 68V50', ink, 1),
    solid('M4 50 6 46 8 50Z'),
    disc(6, 50.8, 1, sun),
  )
}

function townHallPlate() {
  // the long Albert Square front: two gabled end pavilions, wings, the clock tower
  const wing = (x0, x1) => [
    line(`M${x0} 62H${x1}M${x0} 62 ${x0 + 6} 50H${x1 - 6}L${x1} 62`, 1.6),
    line(openings(4, x0 + 6, 88, (x1 - x0 - 16) / 3.6, 5, 16, pointed) + openings(4, x0 + 6, 114, (x1 - x0 - 16) / 3.6, 5, 18, pointed), 1.1),
    line(`M${x0} 94H${x1}`, 1.05),
  ]
  const gable = (x) => [
    line(`M${x - 13} 120V56L${x} 34L${x + 13} 56V120`, 1.6),
    line(`M${x} 34V28M${x - 13} 56V48M${x + 13} 56V48` + pointed(x - 6, 84, 12, 22) + pointed(x - 4, 114, 8, 16) + circle(x, 50, 3.4), 1.2),
  ]
  return [
    ...wing(37, 86),
    ...wing(114, 163),
    ...gable(24),
    ...gable(176),
    // the clock tower: shaft, clock, belfry, pinnacles and spire
    line('M86 120V40H114V120M84 40H116'),
    line(pointed(92, 120, 16, 22) + circle(100, 54, 7.4) + 'M100 49.4V54L104 56.4', 1.3),
    line('M88 40V22H112V40M87 22H113', 1.6),
    line(pointed(91, 38, 6, 13) + pointed(103, 38, 6, 13) + 'M86 72H114M86 96H114', 1.15),
    line('M90 22 100 4 110 22M86 22V16L88 11 90 16V22M110 22V16L112 11 114 16V22M100 4V1.6', 1.4),
    ground(120),
  ]
}

// =====================================================================================
// Liverpool • a ferry across the Mersey before the Three Graces, the colonnade of
// the Albert Dock, the Palm House in Sefton Park.
// =====================================================================================
/** A Liver bird: a small cormorant, wings half open, standing on a dome. */
function liverBird(x, y, s = 1) {
  return place(x, y, solid('M0 0V-2.6L-1.8-4.6-0.4-4.2-0.2-6.4 0.8-7 1.3-6.4 0.8-5 2.4-6.2 1.2-3.4 0.6-2.6V0Z'), s)
}

function mersey() {
  const liverTower = (x) => flat(
    solid(box(x - 3.6, 18, 7.2, 14), white),
    clockFace(x, 23, 2.4),
    solid(box(x - 2.8, 14.4, 5.6, 3.6), white),
    pen(`M${x - 1.4} 14.6V18M${x} 14.6V18M${x + 1.4} 14.6V18`, ink, 0.5),
    solid(`M${x - 3} 14.6Q${x - 3} 10.4 ${x} 10.2Q${x + 3} 10.4 ${x + 3} 14.6Z`, accent),
    pen(`M${x} 10.2V8.6`, ink, 0.7),
    liverBird(x, 8.6, 0.9),
  )
  return flat(
    skyPrint(64, 14, 7, 'M0 8H20M6 11H26M40 26H58'),
    gulls(38, 10, 0.75),
    // the Royal Liver Building
    solid('M2 54V32H32V54Z', white),
    solid(windows(6, 4, 35, 4.6, 2, 3) + windows(6, 4, 41, 4.6, 2, 3) + windows(6, 4, 47, 4.6, 2, 3)),
    pen('M2 32H32', ink, 1),
    liverTower(10),
    liverTower(24),
    // the Cunard Building
    solid('M32 54V36H50V54Z', sand),
    solid('M31 36H51V34H31Z'),
    solid(windows(4, 33.8, 38, 4.2, 2, 3) + windows(4, 33.8, 43.5, 4.2, 2, 3) + windows(4, 33.8, 49, 4.2, 2, 3)),
    // the Port of Liverpool Building and its dome
    solid('M50 54V34H76V54Z', white),
    solid('M56 34Q56 22 63 22Q70 22 70 34Z', accent),
    solid('M61.6 22V19H64.4V22Z', white),
    pen('M63 19V17M55 34H71', ink, 0.8),
    solid('M50 34V29H54V34ZM72 34V29H76V34Z', white),
    solid('M49.6 29Q52 25.4 54.4 29ZM71.6 29Q74 25.4 76.4 29Z', accent),
    solid(windows(5, 52, 37, 4.8, 2, 3) + windows(5, 52, 43, 4.8, 2, 3) + windows(5, 52, 49, 4.8, 2, 3)),
    // Pier Head and the river
    solid('M0 54H76V57H0Z'),
    water(57),
    // a Mersey ferry: dark hull, white decks, a red funnel
    solid('M16 68H66L62 73H20Z'),
    solid('M22 68V63.4H58L60 68Z', white),
    solid('M27 63.4V60H50V63.4Z', white),
    solid(windows(7, 24, 64.6, 4.8, 2.8, 2)),
    solid(windows(4, 29, 61, 5, 2.6, 1.6), accent),
    solid('M40.6 60V55.4H45V60Z', brick),
    solid('M40.6 55.4V54H45V55.4Z'),
    pen('M16 68H66', white, 0.7),
    pen('M8 62H16M4 66H12M64 64H72M22 75H56', white, 0.9),
  )
}

function albertDock() {
  return flat(
    skyPrint(14, 13, 7, 'M0 24H18M32 7H54M40 10H62'),
    // the Liver Building's towers peeping over the roofs
    solid('M58 20V9H63V20Z', dusk),
    solid('M57.6 9Q60.5 4.4 63.4 9Z', dusk),
    solid('M68 20V11H72V20Z', dusk),
    solid('M67.6 11Q70 7 72.4 11Z', dusk),
    // the warehouses across the dock, five storeys of brick
    solid('M-2 52V20H78V52Z', brick),
    solid('M-2 20H78V22H-2Z'),
    solid(repeat(4, (j) => windows(13, 0.4, 24.4 + j * 5.4, 6, 2.2, 3)), ink),
    pen('M-2 23H78', sand, 0.6),
    // the colonnade: squat iron columns under elliptical arches
    solid('M-2 40H78V52H-2Z', ink),
    solid(repeat(8, (i) => `M${n(-1 + i * 10)} 52V44.6h3V52ZM${n(-1.6 + i * 10)} 44.6h4.2v-1.2h-4.2Z`), sun),
    solid(repeat(8, (i) => `M${n(-1.6 + i * 10)} 43.4Q${n(3.4 + i * 10)} 39 ${n(8.4 + i * 10)} 43.4V40H${n(-1.6 + i * 10)}Z`), brick),
    pen('M-2 40H78', sand, 0.8),
    solid('M-2 52H78V55H-2Z', sand),
    water(55),
    pen(repeat(8, (i) => `M${n(0.5 + i * 10)} 58v4`), sun, 1),
    // a small sailing boat on the dock and the quay's edge
    solid('M44 67H66L63 71H47Z', white),
    solid('M54 66V48L44 66Z', white),
    solid('M56 66V52L63 66Z', sand),
    pen('M55 67V46', ink, 0.9),
    solid('M0 70H76V76H0Z', sand),
    pen('M0 70H76', ink, 0.9),
    solid('M8 70V66H12V70ZM28 70V66H32V70Z'),
    pen('M12 67.2Q20 71 28 67.2', ink, 0.8),
  )
}

function seftonPalmHouse() {
  const glass = (d) => flat(solid(d, sky), pen(d, ink, 0.8))
  return flat(
    solid('M0 0H76V76H0Z', sky),
    disc(64, 14, 7),
    pen('M0 10H18M4 13H26M42 6H56', white, 0.85),
    // trees round the glasshouse
    solid('M0 56V36Q4 28 10 32Q14 24 20 30V56ZM76 56V34Q72 26 66 30Q62 24 56 30V56Z', accent),
    // the lowest tier
    glass('M8 62V44H68V62Z'),
    pen(repeat(11, (i) => `M${n(13 + i * 5)} 44V62`) + 'M8 52H68', white, 0.7),
    solid('M6 44 12 40H64L70 44Z', white),
    pen('M6 44 12 40H64L70 44Z', ink, 0.8),
    // the middle tier
    glass('M16 40V28H60V40Z'),
    pen(repeat(8, (i) => `M${n(20.8 + i * 4.8)} 28V40`), white, 0.7),
    solid('M14 28 20 24H56L62 28Z', white),
    pen('M14 28 20 24H56L62 28Z', ink, 0.8),
    // the dome and lantern
    glass('M24 24Q24 10 38 10Q52 10 52 24Z'),
    pen('M31 24Q31 13 38 10.4M45 24Q45 13 38 10.4M38 10.4V24M26 18H50', white, 0.7),
    solid('M35.4 10V6.6H40.6V10Z', white),
    pen('M35.4 10V6.6H40.6V10M38 6.6V3', ink, 0.8),
    disc(38, 2.8, 1, sun),
    // palms inside
    pen('M24 62V52M52 62V50M38 40V33', ink, 0.9),
    pen('M24 52q-4-1-6 2M24 52q4-1 6 2M24 52q-2-3-5-3M24 52q2-3 5-3M52 50q-4-1-6 2M52 50q4-1 6 2M52 50q-2-3-5-3M52 50q2-3 5-3M38 33q-4-1-6 2M38 33q4-1 6 2M38 33q-2-3-5-3M38 33q2-3 5-3', accent, 1.2),
    // the plinth, the steps, lawn and path
    solid('M4 62H72V66H4Z', sand),
    solid('M30 62V54Q38 50 46 54V62Z', white),
    pen('M30 62V54Q38 50 46 54V62M38 52V62', ink, 0.8),
    solid('M0 66H76V76H0Z', dusk),
    solid('M28 76 32 66H44L48 76Z', sand),
    pen('M4 70h12m-6 3h10M58 70h12m-8 3h10', accent, 1),
  )
}

function liverPlate() {
  const tower = (x) => [
    line(`M${x - 14} 64V40H${x + 14}V64M${x - 16} 40H${x + 16}`, 1.6),
    line(circle(x, 52, 8) + `M${x} 47V52L${x + 3.6} 54.6`, 1.3),
    line(`M${x - 11} 40V30H${x + 11}V40M${x - 12} 30H${x + 12}` + repeat(4, (i) => `M${x - 7 + i * 4.6} 31V39`), 1.3),
    line(`M${x - 10} 30Q${x - 10} 15 ${x} 13Q${x + 10} 15 ${x + 10} 30M${x} 13V9`, 1.6),
    // the Liver bird on its dome
    line(`M${x - 1.6} 9V5.6L${x - 5.4} 2.2M${x - 1.6} 5.6L${x + 3.4} 2.2M${x - 1} 4.8Q${x - 1} 2.8 ${x + 1} 2L${x + 2.8} 2.6`, 1.15),
  ]
  return [
    // the office block: a granite cliff of windows
    line('M24 120V64H176V120M22 64H178'),
    line('M24 72H176M24 108H176', 1.3),
    line(repeat(3, (j) => panes(14, 30, 76 + j * 10, 10.4, 4, 6)), 1.05),
    line(openings(4, 46, 120, 8, 4, 8) + openings(4, 130, 120, 8, 4, 8) + opening(92, 120, 16, 10), 1.2),
    line('M38 64V56H58M142 56H162V64', 1.4),
    ...tower(72),
    ...tower(128),
    line('M2 120H198', 1.6),
    river(126),
  ]
}

// =====================================================================================
// Oxford • the Radcliffe Camera and St Mary's spire, a punt under Magdalen Tower,
// the Bridge of Sighs over New College Lane.
// =====================================================================================
function radCam() {
  return flat(
    skyPrint(14, 13, 7, 'M0 24H18M32 6H50M40 9H58'),
    gulls(38, 6, 0.75),
    // St Mary's tower and its spire, pinnacles round its foot
    solid('M60 66V30H72V66Z', sand),
    solid('M61 30 66 0 71 30Z', sand),
    pen('M61 30 66 0 71 30', ink, 0.8),
    solid('M58.6 31V23L60 18.6 61.4 23V31ZM70.6 31V23L72 18.6 73.4 23V31Z', sand),
    pen('M59 31H73M60 44H72', brick, 1.1),
    solid(lancet(62.6, 42, 2.4, 8) + lancet(67, 42, 2.4, 8)),
    // the rotunda: rusticated base, paired columns, the lead dome and lantern
    solid('M6 68V50H56V68Z', sand),
    pen('M6 54H56M6 58H56M6 62H56', brick, 0.6),
    solid(arcade(5, 8.6, 66, 10, 5, 9)),
    solid('M9 50V34H53V50Z', sand),
    solid(repeat(6, (i) => `M${n(10.6 + i * 7)} 34h1.4v16h-1.4ZM${n(13 + i * 7)} 34h1.4v16h-1.4Z`), white),
    solid(windows(5, 15.6, 38, 7, 2.6, 7)),
    solid('M7 34H55V31.6H7Z', white),
    pen('M7 31.6H55', ink, 0.9),
    solid('M10 31.6Q10 12 31 12Q52 12 52 31.6Z', accent),
    pen('M17 31Q18 17 31 12.6M45 31Q44 17 31 12.6M24 31Q25 15 31 12.4M38 31Q37 15 31 12.4', white, 0.7),
    solid('M27.6 12V6.6H34.4V12Z', white),
    pen('M27.6 9.4H34.4', ink, 0.6),
    solid('M27.6 6.6Q31 2.4 34.4 6.6Z', accent),
    pen('M31 3.4V1', ink, 0.8),
    // Radcliffe Square: cobbles and railings
    solid('M0 68H76V76H0Z', dusk),
    pen('M2 71h8m4 0h9m5 0h8m5 0h9m4 0h8M6 74h9m5 0h8m6 0h9m5 0h8', sand, 0.8),
    pen('M0 66H60' + repeat(16, (i) => `M${2 + i * 3.8} 69V65`), ink, 0.7),
  )
}

function punts() {
  return flat(
    skyPrint(18, 14, 8, 'M0 26H20M34 6H50M42 9H58'),
    gulls(36, 16, 0.75),
    // Magdalen Tower: four pinnacles, a belfry of tall lights
    solid('M50 50V12H64V50Z', sand),
    solid('M49 12V6H51V3L52 1 53 3V6H54V12ZM60 12V6H61V3L62 1 63 3V6H65V12Z', sand),
    solid('M54 12V9H60V12Z', sand),
    pen('M49 12H65M50 22H64', brick, 1),
    solid(lancet(52, 21, 3, 8) + lancet(59, 21, 3, 8) + lancet(54.6, 38, 4.8, 10)),
    solid('M30 50V36H50V50ZM64 50V38H76V50Z', sand),
    solid('M28 36 40 30 52 36ZM64 38 70 33 76 38Z', brick),
    solid(windows(3, 32, 40, 6, 2.2, 4) + windows(2, 66, 41, 5, 2.2, 4)),
    // a willow hanging over the river
    pen('M8 52Q10 36 6 22M8 40Q14 30 20 26', ink, 1.4),
    solid('M-2 30Q2 6 18 8Q30 10 30 28L29 40 27 34 26 46 24 36 22 50 20 38 18 52 16 40 14 50 12 38 10 52 8 40 6 50 4 38 2 48 0 38-2 44Z', accent),
    pen('M4 20Q6 30 4 40M10 16Q12 30 10 44M16 14Q18 30 17 46M22 16Q25 26 24 40M27 22Q28 30 27 36', dusk, 0.8),
    // the Cherwell
    solid('M0 50H76V52H0Z', ink),
    water(52),
    pen('M30 54h8m-2 3h4M50 54h10m-6 3h4', sand, 1),
    // a punt and its punter leaning on the pole
    solid('M18 64H62L60 67H20Z', brick),
    solid('M18 64H62V62.6H18Z', sand),
    solid('M30 62.6V60Q32 58.2 34 60V62.6ZM40 62.6V60.4Q42 58.6 44 60.4V62.6Z', ink),
    disc(32, 57.8, 1.4, ink),
    disc(42, 58.2, 1.4, ink),
    solid('M57.4 62.6 56.6 53H59.4L60 62.6Z', white),
    solid('M56.4 53 56.8 47H59.6L60 53Z', ink),
    disc(58.2, 45.2, 1.6, ink),
    pen('M70 28 54 74', ink, 0.9),
    pen('M57 49 63 46.4', ink, 0.9),
    pen('M8 70H30M44 72H68M24 74H40', sun, 1),
  )
}

function bridgeOfSighs() {
  // Hertford Bridge face on: a closed stone room on a shallow arch between the two quads,
  // a tall arched window between two square ones, the lane running on beneath it
  const half = (d, color) => solid(both(d, 38), color)
  return flat(
    solid('M0 0H76V76H0Z', sky),
    disc(38, 8, 5.5),
    pen('M0 5H14M2 8H12M62 5H76M64 8H74', white, 0.85),
    // the lane beneath: its far wall in light, the shadow under the bridge
    solid('M17 66V50Q38 34 59 50V66Z', dusk),
    solid('M27 66V50H49V66Z', sand),
    solid(arch(35.4, 66, 5.2, 8.4) + windows(2, 29.4, 54, 13.2, 4, 4.4)),
    pen('M27 50H49', ink, 0.8),
    // the two college ranges either side, gabled, with mullioned windows
    half('M0 76V10H17V76Z', sand),
    half('M2 10 8.5 3 15 10Z', sand),
    pen(both('M2 10 8.5 3 15 10M0 10H17M8.5 3V1', 38), ink, 0.8),
    half(box(5.5, 5.8, 6, 3.4), ink),
    half(box(3, 15, 11, 9) + box(3, 30, 11, 9) + box(3, 47, 11, 9), ink),
    pen(both('M8.5 15V24M3 18.6H14M8.5 30V39M3 33.6H14M8.5 47V56M3 50.6H14', 38), white, 0.6),
    pen(both('M0 27H17M0 43.5H17', 38), brick, 0.8),
    // the bridge: balustrade, cornice, three windows between pilasters, the arch under it
    solid('M17 15H59V50Q38 34 17 50Z', white),
    solid('M16 15H60V12.6H16Z', sand),
    half(repeat(5, (i) => box(n(18.4 + i * 3.8), 9.4, 1.6, 3.2)), sand),
    solid('M15.6 9.4H60.4V8.2H15.6Z', ink),
    solid(box(36.4, 9.4, 3.2, 3.2), sand),
    pen('M16 15H60M17 18H59', ink, 0.8),
    solid(arch(33, 36, 10, 15)),
    half(box(21, 23, 7, 10), ink),
    pen('M38 36V22M33 29H43' + both('M24.5 23V33M21 28H28', 38), white, 0.6),
    pen(both('M19.5 19V37M30.5 19V37', 38), sand, 1.2),
    pen('M17 38H59', ink, 0.8),
    solid('M36.4 38H39.6L39.1 42.4H36.9Z', sand),
    pen('M17 50Q38 34 59 50', ink, 1.1),
    pen(both('M17 15V66', 38), ink, 0.8),
    // lamps on brackets either side of the arch
    pen(both('M17 44H14V45.4', 38), ink, 0.8),
    half(circle(14, 47, 1.4), sun),
    // the cobbles of New College Lane
    solid('M0 66H76V76H0Z', sand),
    pen('M0 66H76', ink, 0.9),
    pen('M3 69h8m5 0h9m6 0h9m6 0h8m5 0h9M8 72h9m5 0h8m7 0h8m6 0h10M2 75h10m5 0h9m6 0h8m6 0h9', dusk, 0.8),
  )
}

function radCamPlate() {
  // the rotunda as an elevation: bays crowd towards the edges as the drum turns away
  const rad = Math.PI / 180
  const at = (r, deg) => 100 + r * Math.sin(deg * rad)
  const wide = (w, deg) => w * Math.cos(deg * rad)
  const bays = (degs, draw) => degs.flatMap((a) => (a ? [-a, a] : [0])).map(draw).join('')
  const ribs = [25, 55].map((a) => { const r = n(40 * Math.sin(a * rad)); return `M${n(100 + r)} 46A${r} 30 0 0 0 100 16` }).join('')
  return [
    // the rusticated ground storey and its open arches
    line('M50 120V95H150V120M46 92H154M46 92V95H154V92'),
    line('M50 101H150', 1.05),
    line(bays([0, 22.5, 45, 67.5], (a) => { const w = wide(11, a); return opening(at(50, a) - w / 2, 120, w, 15) }), 1.3),
    // the drum: paired columns, round-headed windows between them
    line('M54 92V60M146 92V60', 1.6),
    line(bays([11.25, 33.75, 56.25], (a) => { const x = at(46, a), g = wide(2.2, a); return `M${n(x - g)} 91V61M${n(x + g)} 91V61` }), 1.2),
    line(bays([0, 22.5, 45, 67.5], (a) => { const w = wide(6, a); return opening(at(46, a) - w / 2, 86, w, 19) }), 1.1),
    // entablature and balustrade
    line('M52 60H148M50 57H150M50 57V60M150 57V60M50 51H150', 1.5),
    line(bays(Array.from({ length: 13 }, (_, k) => k), (k) => `M${n(100 + k * 3.8)} 51.6V56.4`), 0.95),
    // the attic with its buttresses, the lead dome and its ribs
    line('M60 51V46H140V51', 1.4),
    line(bays([15, 40, 65], (a) => `M${n(at(40, a))} 50.4V46.6`), 1),
    line('M60 46A40 30 0 0 1 140 46'),
    line(both(ribs), 1.15),
    // the lantern
    line('M92 17H108M93 17V9H107V17M92 9H108M96 16V10M100 16V10M104 16V10', 1.3),
    line('M94 9A6 4.6 0 0 1 106 9M100 4.4V1.4', 1.3),
    ground(120),
  ]
}

// =====================================================================================
// Copenhagen • ships along Nyhavn, the corkscrew spire of Vor Frelsers Kirke over a
// Christianshavn canal, the Round Tower on Købmagergade.
// =====================================================================================
/** Vor Frelsers' outer stair winding anticlockwise round its cone: the runs that show, front first. */
function helix({ cx, yb, yt, tip, core, reach, turns }) {
  const steps = turns * 96
  const runs = []
  let run = null
  for (let i = 0; i <= steps; i++) {
    const u = i / steps
    const y = yb - u * (yb - yt)
    const rc = (core * (y - tip)) / (yb - tip)
    const rs = rc + reach * (1 - 0.55 * u)
    const th = -Math.PI / 2 + u * turns * 2 * Math.PI
    const x = cx + rs * Math.sin(th)
    const front = Math.cos(th) > 0
    if (front || Math.abs(x - cx) > rc) {
      if (!run || run.front !== front) runs.push((run = { front, pts: run && run.front !== front ? [run.pts[run.pts.length - 1]] : [] }))
      run.pts.push([x, y])
    } else run = null
  }
  return runs
}

function polyline(pts, dy = 0) {
  return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${n(x)} ${n(y + dy)}`).join('')
}

function nyhavn() {
  // broad harbour houses, roofs to the quay, a dormer or a gable each, cafés below
  const house = (x, w, top, wall, roof, kind) => {
    const pitch = kind === 'gable'
      ? `M${x - 0.5} ${top}L${n(x + w / 2)} ${top - 7}L${x + w + 0.5} ${top}Z`
      : `M${x - 0.5} ${top}L${x + 2} ${top - 5}H${x + w - 2}L${x + w + 0.5} ${top}Z`
    const cols = w >= 13 ? 3 : 2
    const pitchX = n((w - 2) / cols)
    const rows = Math.floor((44 - top - 2) / 6.2)
    return flat(
      solid(box(x, top, w, 50 - top), wall),
      solid(pitch, roof),
      kind === 'dormer' ? solid(box(n(x + w / 2 - 1.6), top - 4.4, 3.2, 3), white) : [],
      solid(repeat(rows, (j) => windows(cols, n(x + 1 + pitchX / 2 - 1), n(top + 2.6 + j * 6.2), pitchX, 2, 3.2)), wall === white ? accent : white),
      solid(box(x, 44, w, 6), ink),
    )
  }
  return flat(
    skyPrint(64, 11, 7, 'M0 8H20M4 11H24M40 22H56'),
    gulls(46, 6, 0.75),
    house(-1, 13, 24, sun, brick, 'dormer'),
    house(12, 12, 20, brick, ink, 'gable'),
    house(24, 14, 26, accent, brick, 'dormer'),
    house(38, 12, 21, white, brick, 'gable'),
    house(50, 13, 25, sun, ink, 'dormer'),
    house(63, 14, 22, brick, ink, 'gable'),
    // café parasols along the quay
    solid('M42 46 46 43 50 46ZM56 46 60 43 64 46ZM68 46 72 43 76 46Z', white),
    pen('M46 46V50M60 46V50M72 46V50', white, 0.7),
    solid('M0 50H76V53H0Z', sand),
    pen('M0 50H76', ink, 0.8),
    water(53),
    // an old two-masted ship moored along the quay, and a smaller one behind
    pen('M18 55V4M31 55V12M12 20H24M26 26H36', ink, 1),
    pen('M18 4 6 54M18 4 31 12M31 12 44 54', ink, 0.45),
    solid('M6 54H46L42 61H10Z'),
    pen('M7 56H45', sun, 1),
    solid('M14 54V52H36V54Z', brick),
    pen('M58 56V24M54 32H62', ink, 0.9),
    pen('M58 24 50 56M58 24 70 56', ink, 0.45),
    solid('M48 56H72L69 61H51Z', brick),
    pen('M49 57.6H71', white, 0.8),
    pen('M8 66h16m-10 3h10M48 66h20m-12 3h8M30 72h16', sun, 1.1),
  )
}

function vorFrelsers() {
  // the black spire and its golden stair, four turns round to the globe, over Christianshavn
  const stair = helix({ cx: 38, yb: 33, yt: 11, tip: 6, core: 6.8, reach: 2.6, turns: 3.5 })
  const house = (x, w, top, wall) => flat(
    solid(both(box(x, top, w, 62 - top), 38), wall),
    solid(both(`M${x - 0.6} ${top}L${n(x + w / 2)} ${top - 5.4}L${x + w + 0.6} ${top}Z`, 38), brick),
    solid(both(repeat(Math.floor((58 - top) / 6), (j) => windows(2, n(x + w * 0.2), top + 3 + j * 6, n(w * 0.38), n(w * 0.22), 3.4)), 38)),
  )
  return flat(
    skyPrint(63, 13, 7, 'M0 10H20M4 13H24M50 28H70'),
    gulls(6, 20, 0.75),
    // the houses along the canal, two each side
    house(0, 13, 42, sun),
    house(13, 17, 47, white),
    // the brick tower, its clock and the tall arched opening
    solid('M30 62V40H46V62Z', brick),
    pen('M30 52.6H46', sand, 1),
    clockFace(38, 46, 2.8),
    solid(arch(34.6, 62, 6.8, 8.4)),
    solid('M28.6 40V37.8H47.4V40Z', sand),
    // the gallery and the dark lantern stage
    pen('M29 37.8V35.2H47V37.8' + repeat(7, (i) => `M${n(31.6 + i * 2.13)} 35.2V37.8`), sun, 0.6),
    solid('M32 35.2V31H44V35.2Z'),
    solid(arch(34.4, 34.4, 1.8, 3) + arch(39.8, 34.4, 1.8, 3), sun),
    // the cone and its golden stair, the globe on top
    solid('M31.4 32 38 5.6 44.6 32Z'),
    pen(stair.map((r) => polyline(r.pts)).join(''), sun, 1.25),
    pen(stair.filter((r) => r.front).map((r) => polyline(r.pts, -1.6)).join(''), sun, 0.5),
    pen('M38 6V1', ink, 0.8),
    disc(38, 4.4, 1.6, sun),
    // the canal
    solid('M0 62H76V64H0Z'),
    water(64),
    pen('M38 66v3m0 3v3', sun, 1.2),
  )
}

function rundetaarn() {
  const rider = (x) => flat(
    pen(circle(x - 5, 70, 3) + circle(x + 5, 70, 3), ink, 0.8),
    pen(`M${x - 5} 70 ${x - 2} 65H${x + 3}L${x + 5} 70M${x - 2} 65 ${x} 70 ${x + 3} 65`, ink, 0.9),
    solid(`M${x - 1.4} 64.6 ${x - 0.6} 58H${x + 1.6}L${x + 2} 64.6Z`, accent),
    disc(x + 0.6, 56.4, 1.4, ink),
    pen(`M${x + 1.4} 60 ${x + 4} 63.4`, accent, 1),
  )
  return flat(
    skyPrint(62, 12, 7, 'M0 8H18M4 11H24M42 24H58'),
    gulls(48, 6, 0.75),
    // Trinitatis Church behind, tall windows under a copper roof
    solid('M44 66V30H76V66Z', brick),
    solid('M42 30 50 20H76V30Z', accent),
    solid(arcade(3, 50, 58, 8, 4, 20)),
    pen('M44 30H76', ink, 0.9),
    // the Round Tower: a fat brick drum, its windows climbing the spiral ramp
    solid('M14 66V20H44V66Z', brick),
    solid('M14 20H19V66H14Z', sand),
    solid('M39 20H44V66H39Z', ink),
    pen('M14 26H44M14 48H44', sand, 0.8),
    solid(arch(20, 36, 4, 7) + arch(30, 31, 4, 7) + arch(25, 44, 4, 7) + arch(33, 54, 4, 7) + arch(22, 58, 4, 7)),
    solid(arch(24.4, 66, 9, 8)),
    // the platform railing and the little observatory
    solid('M12 20H46V18H12Z'),
    pen('M12 14.6H46' + repeat(12, (i) => `M${n(12 + i * 3.1)} 14.6V18`), ink, 0.7),
    solid('M23 18V10H35V18Z', white),
    solid('M22.4 10Q22.4 3 29 3Q35.6 3 35.6 10Z', accent),
    pen('M22.4 10H35.6M29 3V1', ink, 0.8),
    solid('M28 10V6.4H30V10Z'),
    // Købmagergade and a cyclist
    solid('M0 66H76V76H0Z', dusk),
    pen('M0 66H76', ink, 0.9),
    pen('M2 74h10m6 0h12m8 0h10m6 0h14', sand, 0.9),
    rider(58),
    pen('M6 66V48', ink, 1),
    solid('M4.4 48 6 44.6 7.6 48Z'),
    disc(6, 48.8, 0.9, sun),
  )
}

function frelsersPlate() {
  // the tower face on between the church's two arms, the cone wound four times by its stair
  const stair = helix({ cx: 100, yb: 55, yt: 14, tip: 7, core: 9.6, reach: 5.6, turns: 3.5 })
  const front = stair.filter((r) => r.front)
  const posts = front.map((r) => r.pts.filter((_, i) => i % 6 === 3).map(([x, y]) => `M${n(x)} ${n(y)}V${n(y - 3.4)}`).join('')).join('')
  return [
    // the church's arms either side, hipped roofs, three tall windows each
    line(both('M28 120V92H84M24 92 36 80H84'), 1.6),
    line(both(openings(3, 40, 115, 13, 7, 17)), 1.2),
    // the tower: door, clock, bell openings, cornice
    line('M84 120V70H116V120M82 70H118'),
    line(opening(94, 120, 12, 18) + 'M84 98H116' + circle(100, 86, 6.4) + 'M100 82V86L103 88' + both(opening(88.6, 80, 4, 6)), 1.2),
    // the gallery on the tower and the lantern stage
    line('M83 70V65H117V70' + both(repeat(4, (i) => `M${87 + i * 3.6} 65.6V69.4`)), 1.2),
    line('M88 65V56H112V65M86 56H114', 1.4),
    line(both(opening(92, 63, 4.4, 5.6)), 1.05),
    // the cone and the stair: tread, handrail and posts on the turns in front
    line('M90 56 100 7 110 56', 1.6),
    line(stair.map((r) => polyline(r.pts)).join(''), 1.5),
    line(front.map((r) => polyline(r.pts, -3.4)).join(''), 1.05),
    line(posts, 0.9),
    // the globe and its staff
    line(circle(100, 4.6, 2.4) + 'M100 2.2V0.6', 1.3),
    ground(120),
  ]
}

// =====================================================================================
// Oslo • the stave church from Gol at Bygdøy, a summer evening on the Oslofjord,
// the wooden houses of Damstredet.
// =====================================================================================
function stavkirke() {
  // the west front: gallery, aisle roofs, the tall nave gable and its cross, the
  // ridge turret with dragon heads curling from its gables, the needle spire
  const shingles = (y0, rows, x0, x1, shrink) => pen(repeat(rows, (j) => {
    const y = y0 - j * 3, a = x0 + j * shrink, b = x1 - j * shrink
    return repeat(Math.floor((b - a) / 3), (i) => `M${n(a + i * 3 + (j % 2) * 1.5)} ${n(y)}h1.4`)
  }), dusk, 0.6)
  const dragon = (x, y, dir) => pen(`M${x} ${y}q${n(dir * 2)} -0.4 ${n(dir * 2.6)} -3.6q${n(dir * 0.2)} -1.6 ${n(dir * 1.8)} -1.6`, ink, 0.95)
  return flat(
    skyPrint(62, 13, 7, 'M0 9H20M4 12H24M46 28H62'),
    solid('M0 54Q14 40 30 44Q48 36 76 46V76H0Z', dusk),
    spruce(6, 58, 20),
    spruce(70, 58, 22),
    spruce(62, 56, 14, accent),
    // the gallery and its lean-to roof
    solid('M10 68V59H66V68Z', brick),
    solid(arcade(8, 12.4, 68, 6.6, 3.4, 5.6)),
    solid('M6 59.4 14 52H62L70 59.4Z'),
    shingles(57.6, 2, 9, 67, 2.6),
    // the aisle roofs either side of the nave
    solid('M12 52.4 24 40H52L64 52.4Z'),
    shingles(50.6, 3, 15, 61, 2.8),
    // the ridge turret behind: gables, dragons, the spire
    solid('M33 26V17H43V26Z', brick),
    solid(windows(2, 35, 19.4, 4, 2, 3)),
    solid('M31 18 38 9.4 45 18Z'),
    pen('M31 18 38 9.4 45 18', sand, 0.6),
    dragon(31.4, 17.6, -1),
    dragon(44.6, 17.6, 1),
    solid('M36 11.4 38 0 40 11.4Z'),
    pen('M38 0V-2', ink, 0.8),
    // the nave gable: upright boards under the bargeboards, the cross on top
    solid('M23 52 38 24 53 52Z', brick),
    pen(repeat(7, (i) => { const x = 27 + i * 3.7; return `M${n(x)} 51V${n(24 + (Math.abs(x - 38) * 28) / 15 + 2)}` }), sand, 0.4),
    pen('M22 53 38 23 54 53', ink, 1.8),
    pen('M38 23V18M36.4 19.6H39.6', ink, 0.9),
    dragon(23.6, 40.6, -1),
    dragon(52.4, 40.6, 1),
    solid(lancet(35, 52, 6, 9), sun),
    pen(lancet(35, 52, 6, 9), ink, 0.7),
    // the slanted rail fence of a farm and the grass
    solid('M0 68H76V76H0Z', accent),
    pen(repeat(13, (i) => `M${n(-2 + i * 6.4)} 76 ${n(4 + i * 6.4)} 66`), sand, 0.9),
    pen('M0 71H76', sand, 0.7),
  )
}

function oslofjord() {
  return flat(
    solid('M0 0H76V76H0Z', sky),
    disc(22, 36, 10),
    pen('M0 12H22M6 15H30M42 8H66', white, 0.85),
    // far shores and the islands
    solid('M0 42Q10 36 22 40T50 37 76 40V46H0Z', dusk),
    water(44),
    pen('M14 47h16M18 50h8M20 53h4', sun, 1.3),
    solid('M40 56Q46 46 56 47Q66 44 76 50V58H38Z'),
    solid('M58 49V43H66V49Z', brick),
    solid('M57 43 62 39 67 43Z', white),
    solid(windows(2, 59.4, 44.6, 3.4, 1.6, 2), white),
    spruce(52, 50, 9, accent),
    spruce(71, 50, 8, accent),
    solid('M0 76V66Q10 60 22 63Q30 65 34 72L36 76Z', sand),
    pen('M2 70Q10 66 18 67M4 74Q14 70 26 71', dusk, 0.8),
    solid('M8 50V42L3.6 50Z', white),
    pen('M8 50.6V41.4M3 50.6H10', ink, 0.6),
    // a sailing boat heading home
    solid('M20 66H40L37 70H23Z', white),
    solid('M30 65V44L21 65Z', white),
    solid('M31.4 65V48L38 65Z', sand),
    pen('M30.6 66V42', ink, 0.9),
    pen('M18 72H44M46 66H62M50 70H58', white, 0.9),
  )
}

function damstredet() {
  const cottage = (x, base, w, wall, roof) => flat(
    solid(box(x, base - 16, w, 16), wall),
    pen(repeat(5, (i) => `M${x} ${base - 13 + i * 3}H${x + w}`), wall === white ? sand : white, 0.35),
    solid(`M${x - 1} ${base - 16}L${n(x + w * 0.5)} ${base - 24}L${x + w + 1} ${base - 16}Z`, roof),
    solid(box(n(x + w * 0.62), base - 25, 2, 4)),
    solid(windows(2, n(x + 1.6), base - 12, n(w * 0.42), n(w * 0.26), 4.4), ink),
    pen(repeat(2, (i) => `M${n(x + 1.6 + i * w * 0.42 + w * 0.13)} ${base - 12}v4.4`), white, 0.5),
    solid(box(n(x + w * 0.4), base - 7, 3, 7), roof),
  )
  return flat(
    skyPrint(16, 12, 7, 'M0 22H18M34 6H54M42 9H62'),
    gulls(54, 12, 0.75),
    // the old wooden houses climbing the lane
    cottage(2, 62, 18, sun, brick),
    cottage(22, 56, 16, white, ink),
    cottage(40, 50, 17, brick, ink),
    cottage(59, 44, 17, sand, brick),
    tree(72, 60, 5),
    // the steep cobbled lane, its steps and a lamp
    solid('M0 76V62L76 44V76Z', dusk),
    pen('M0 62 76 44', ink, 1),
    pen('M6 68l10-2M22 70l12-3M40 64l12-3M58 62l10-2M10 74l12-3M30 74l14-3M50 70l14-3', sand, 0.9),
    pen('M50 76V58', ink, 1),
    solid('M48.4 58 50 54.6 51.6 58Z'),
    disc(50, 58.8, 0.9, sun),
    // a picket fence
    pen('M0 66H18' + repeat(6, (i) => `M${1 + i * 3} 68V63.4`), white, 0.8),
  )
}

function stavePlate() {
  // the west front in line: gallery, aisle roofs, nave gable, turret and spire
  const inGable = (x, y) => Math.abs(x - 100) < ((y - 20) * 40) / 62 + 3
  const shingles = (y0, rows, x0, x1, shrink) => repeat(rows, (j) => {
    const y = y0 - j * 7, a = x0 + j * shrink, b = x1 - j * shrink
    return repeat(Math.floor((b - a) / 10), (i) => { const x = a + i * 10 + (j % 2) * 5; return inGable(x, y) || inGable(x + 5, y) ? '' : `M${n(x)} ${n(y)}h5` })
  })
  const dragon = (x, y, dir) => `M${x} ${y}q${n(dir * 5)} -1 ${n(dir * 6.4)} -9q${n(dir * 0.6)} -4 ${n(dir * 5)} -4`
  return [
    // the gallery and its little arches under a lean-to roof
    line('M26 120V100H174V120', 1.6),
    line(openings(12, 32, 120, 11.6, 6, 11), 1.1),
    line('M16 101 38 82H162L184 101', 1.6),
    // the aisle roofs and the nave gable over them
    line('M30 82 58 56H72.7M127.3 56H142L170 82', 1.6),
    line(shingles(96, 2, 30, 170, 8) + shingles(76, 3, 42, 158, 9), 1),
    line('M60 82 100 20 140 82', 1.75),
    line(repeat(7, (i) => { const x = 70 + i * 10; return `M${x} 80V${n(20 + (Math.abs(x - 100) * 62) / 40 + 4)}` }), 0.9),
    line('M100 20V12M96.4 15H103.6' + pointed(92, 82, 16, 22), 1.3),
    line(dragon(63, 54, -1) + dragon(137, 54, 1), 1.3),
    // the turret behind the ridge: its walls, gable, dragons and the spire
    line('M92 18V30M108 18V30M88 19 100 6 112 19', 1.5),
    line(dragon(88, 19, -1) + dragon(112, 19, 1), 1.2),
    line('M100 6V1.8', 1.3),
    ground(120),
  ]
}

// =====================================================================================
// Helsinki • the Cathedral over its steps, the market on the South Harbour under
// Uspenski, the Central Station's clock tower and its lantern bearers.
// =====================================================================================
function tuomiokirkko() {
  const dome = (cx, y, r) => flat(
    solid(`M${n(cx - r)} ${y}Q${n(cx - r)} ${n(y - r * 1.3)} ${cx} ${n(y - r * 1.3)}Q${n(cx + r)} ${n(y - r * 1.3)} ${n(cx + r)} ${y}Z`, accent),
    pen(`M${n(cx - r - 0.4)} ${y}H${n(cx + r + 0.4)}M${cx} ${n(y - r * 1.3)}V${n(y - r * 1.3 - 2.4)}`, ink, 0.8),
  )
  return flat(
    skyPrint(62, 12, 7, 'M0 8H20M4 11H26M44 24H60'),
    gulls(10, 16, 0.75),
    // the drum, its columns and the great green dome
    solid('M27 32V20H49V32Z', white),
    solid(repeat(7, (i) => box(28.4 + i * 3, 22, 1.2, 8)), sand),
    pen('M26 20H50', ink, 0.9),
    dome(38, 20, 11),
    solid('M36.4 5.7V3H39.6V5.7Z', white),
    pen('M38 3V0.4', ink, 0.8),
    // the corner towers and their small domes
    solid('M8 40V26H16V40ZM60 40V26H68V40Z', white),
    dome(12, 26, 4.4),
    dome(64, 26, 4.4),
    solid(arch(10.4, 36, 3.2, 6) + arch(62.4, 36, 3.2, 6)),
    // the body and the columned portico with its pediment
    solid('M6 58V34H70V58Z', white),
    solid('M22 35 38 26 54 35Z', white),
    pen('M22 35 38 26 54 35Z', ink, 0.9),
    solid('M24 37H52V56H24Z', sky),
    solid(repeat(6, (i) => box(24.6 + i * 5, 37, 2.4, 19)), white),
    pen('M22 36H54M24 37H52', ink, 0.7),
    solid(both(windows(2, 9, 43, 5, 2.4, 6), 38)),
    pen('M6 34H70M6 58H70', ink, 0.9),
    disc(22, 34, 1.2, ink),
    disc(54, 34, 1.2, ink),
    // the long stair down to Senate Square
    solid('M0 58H76V76H0Z', sand),
    pen(repeat(8, (i) => `M0 ${n(60 + i * 2.2)}H76`), white, 0.8),
    pen('M0 58H76', ink, 0.9),
    solid('M14 70V66.6Q15 65.4 16 66.6V70ZM58 72V68.6Q59 67.4 60 68.6V72Z'),
    disc(15, 65, 0.9, ink),
    disc(59, 67, 0.9, ink),
  )
}

function kauppatori() {
  const tent = (x, c) => flat(
    solid(`M${x} 64L${x + 5} 58L${x + 10} 64Z`, c),
    solid(box(x + 1, 64, 8, 5), white),
    pen(`M${x + 1} 64V69M${x + 9} 64V69`, ink, 0.7),
  )
  const onion = (cx, y, r) => `M${n(cx - r * 0.72)} ${n(y)}C${n(cx - r * 1.3)} ${n(y - r * 0.55)} ${n(cx - r * 1.05)} ${n(y - r * 1.5)} ${n(cx)} ${n(y - r * 2.4)}C${n(cx + r * 1.05)} ${n(y - r * 1.5)} ${n(cx + r * 1.3)} ${n(y - r * 0.55)} ${n(cx + r * 0.72)} ${n(y)}Z`
  return flat(
    skyPrint(14, 12, 7, 'M0 22H18M30 6H50M38 9H58'),
    gulls(26, 22, 0.8),
    gulls(40, 4, 0.7),
    // Uspenski Cathedral on its rock
    solid('M36 44Q44 34 56 36Q68 34 76 40V44Z', dusk),
    solid('M48 38V24H66V38Z', brick),
    solid('M54 24V16H60V24Z', brick),
    solid(onion(57, 16, 3) + onion(50.4, 24, 1.8) + onion(63.6, 24, 1.8), sun),
    pen('M57 8.8V6.4M50.4 19.6V18M63.6 19.6V18', ink, 0.7),
    solid(arcade(3, 51, 36, 5, 2.6, 7) + arch(55.8, 22, 2.4, 4)),
    pen('M48 30H66', sand, 0.8),
    solid('M0 44V38H8V34H14V40H24V44Z', sand),
    solid(windows(3, 1.4, 39.6, 4.4, 2, 2.6)),
    // the harbour and a ferry setting out
    water(44),
    solid('M6 54H40L36 58H10Z'),
    solid('M12 54V50.4H34L36 54Z', white),
    solid('M18 50.4V47.6H30V50.4Z', white),
    solid(windows(5, 13.4, 51.2, 4.2, 2.4, 1.6)),
    solid('M24 47.6V45H27V47.6Z', brick),
    pen('M44 50H64M48 53H58', white, 0.9),
    // the market: orange tents on the quay
    solid('M0 62H76V64H0Z'),
    solid('M0 64H76V76H0Z', sand),
    tent(2, brick),
    tent(14, sun),
    tent(26, brick),
    tent(46, sun),
    tent(58, brick),
    solid('M38 69V63H42V69Z', ink),
    disc(40, 61.4, 1.6, ink),
    pen('M0 71H76', dusk, 0.8),
    pen('M4 74H30M40 74H72', dusk, 0.6),
  )
}

function rautatieasema() {
  // the main portal face on: the great arched window under its copper hood, and the two
  // pairs of granite lantern bearers holding their globes either side
  const bearer = (x) => flat(
    solid(box(x - 3.3, 57, 6.6, 9), sand),
    pen(`M${n(x - 3.3)} 57H${n(x + 3.3)}`, ink, 0.6),
    solid(`M${n(x - 2.6)} 57L${n(x - 2.4)} 40Q${n(x - 2.3)} 37.4 ${x} 37.2Q${n(x + 2.3)} 37.4 ${n(x + 2.4)} 40L${n(x + 2.6)} 57Z`, dusk),
    pen(`M${x} 50V57`, ink, 0.5),
    disc(x, 35.2, 1.8, dusk),
    pen(`M${n(x - 2.3)} 41 ${n(x - 1)} 45.4M${n(x + 2.3)} 41 ${n(x + 1)} 45.4`, ink, 0.6),
    disc(x, 47, 2.3, sun),
    pen(circle(x, 47, 2.3), ink, 0.6),
  )
  const mullion = (x) => `M${x} 58V${n(40 - Math.sqrt(256 - (x - 38) ** 2))}`
  return flat(
    skyPrint(64, 11, 6.5, 'M0 9H16M2 12H20M54 26H76'),
    gulls(8, 18, 0.7),
    // the granite front either side and the copper hood over the arch
    solid('M0 66V36H76V66Z', sand),
    pen('M0 36H76M0 39H76', ink, 0.8),
    solid('M13 66V40A25 25 0 0 1 63 40V66Z', accent),
    pen('M13 40A25 25 0 0 1 63 40', ink, 0.9),
    solid('M16.4 66V40A21.6 21.6 0 0 1 59.6 40V66Z', sand),
    pen(both('M19.2 40A18.8 18.8 0 0 1 38 21.2', 38), white, 0.7),
    // the arched window, its glazing bars and the doors beneath
    solid('M22 66V40A16 16 0 0 1 54 40V66Z', sky),
    pen(mullion(30) + mullion(38) + mullion(46) + 'M23.2 34H52.8M22 44H54M22 51H54' + 'M27 40A11 11 0 0 1 49 40', white, 0.75),
    solid('M22 58H54V66H22Z'),
    pen('M30 59V66M38 59V66M46 59V66', sand, 0.6),
    pen('M22 66V40A16 16 0 0 1 54 40V66', ink, 0.8),
    // the lantern bearers
    bearer(5.6),
    bearer(12.6),
    bearer(63.4),
    bearer(70.4),
    // the square
    solid('M0 66H76V76H0Z', dusk),
    pen('M0 66H76', ink, 0.9),
    pen('M4 70h12m6 0h14m6 0h12m6 0h12M0 73.6h8m6 0h14m6 0h12m6 0h14m6 0h4', sand, 0.8),
  )
}

function cathedralPlate() {
  // Senate Square front: steps, the six-column portico, the drum and great dome, a small
  // domed belfry on each front corner. Drawn as the left half and its mirror image.
  const rake = (x) => 63 - (19 / 42) * (x - 58)
  return [
    // the great flight of steps
    line('M20 104H180M14 109H186M8 114H192M2 119H198', 1.4),
    line('M2 126H198M32 132H168', 1.25),
    // the body, its cornice and the tall windows under each belfry
    line(both('M20 104V60H58M18 60H58'), 1.75),
    line(both(panes(2, 27, 72, 13, 5, 18)), 1.1),
    // the belfries: drum, cornice, small dome and finial
    line(both('M28 60V48H44V60M26 48H46M28 48Q28 37 36 37Q44 37 44 48M36 37V32.6' + opening(33.4, 58, 5.2, 8)), 1.5),
    // the portico: pediment, entablature and six columns
    line('M58 63 100 44 142 63ZM60 66H140', 1.6),
    line(both([65, 79, 93].map((c) => `M${c - 2} 66V102M${c + 2} 66V102`).join('')), 1.25),
    // the drum rising behind the pediment, its columns, the dome and lantern
    line(both('M78 54V36H100M74 36H100'), 1.75),
    line(both([82.5, 87.5, 92.5, 97.5].map((x) => `M${x} 38.4V${n(rake(x) - 0.8)}`).join('')), 1.1),
    line('M79 36A21 26 0 0 1 121 36', 1.75),
    line('M96 10.6V5.4H104V10.6M95 5.4H105M97 5.4Q100 2.4 103 5.4M100 3.6V1.2', 1.25),
  ]
}

// =====================================================================================
// Bergen • the wooden gables of Bryggen under Fløyen, the funicular climbing over
// the harbour, a fish stall at the market across the Vågen.
// =====================================================================================
function bryggeHouse(x, w, top, wall, base = 56) {
  const m = n(x + w / 2)
  const gable = `M${x} ${base}V${top + 8}L${m} ${top}L${x + w} ${top + 8}V${base}Z`
  return flat(
    solid(gable, wall),
    pen(repeat(Math.floor(w / 2.2), (i) => `M${n(x + 1.1 + i * 2.2)} ${top + 9}V${base - 6}`), wall === white ? sand : ink, 0.3),
    pen(`M${x} ${top + 8}L${m} ${top}L${x + w} ${top + 8}`, ink, 0.8),
    solid(windows(2, n(x + w * 0.18), top + 12, n(w * 0.42), n(w * 0.22), 3.4) + windows(2, n(x + w * 0.18), top + 20, n(w * 0.42), n(w * 0.22), 3.4), wall === white ? accent : white),
    solid(box(n(m - 1.2), top + 4, 2.4, 3), ink),
    pen(`M${m} ${top + 2.6}h2.6v3`, ink, 0.7),
    solid(box(n(m - 2), base - 6, 4, 6), ink),
  )
}

function bryggen() {
  return flat(
    skyPrint(62, 12, 7, 'M0 8H20M4 11H26M38 22H54'),
    // Fløyen and its scattered houses
    solid('M0 34Q16 10 36 18Q52 8 76 20V40H0Z', dusk),
    solid(windows(6, 6, 26, 9, 1.6, 1.4) + windows(5, 10, 31, 11, 1.6, 1.4), white),
    spruce(4, 34, 8, accent),
    spruce(70, 30, 8, accent),
    bryggeHouse(-2, 12, 26, brick),
    bryggeHouse(10, 13, 22, sun),
    bryggeHouse(23, 12, 27, white),
    bryggeHouse(35, 13, 21, brick),
    bryggeHouse(48, 12, 26, sand),
    bryggeHouse(60, 13, 23, brick),
    bryggeHouse(73, 12, 27, white),
    // the wharf and the harbour
    solid('M0 56H76V59H0Z'),
    water(59),
    pen('M2 62h6M14 62h6M26 62h6M38 62h6M50 62h6M62 62h6', brick, 1.3),
    solid('M30 68H56L53 72H33Z', white),
    solid('M36 68V65H50L52 68Z', accent),
    pen('M8 70H24M60 69H72', sun, 1.1),
  )
}

function floyen() {
  // looking down from the mountain: the town round the Vågen, the fjord beyond
  const inlet = (y) => [n(44 + (y - 44) * 0.16), n(58 - (y - 44) * 0.16)]
  const houses = repeat(5, (r) => {
    const y = 50 + r * 6
    const [l, rr] = inlet(y)
    return repeat(9, (i) => {
      const x = 28 + i * 5.6 + (r % 2) * 2.8
      return x + 5 > l - 0.5 && x < rr + 0.5 ? '' : box(n(x), y, 4.4, 3.4)
    })
  })
  const roofs = repeat(5, (r) => {
    const y = 50 + r * 6
    const [l, rr] = inlet(y)
    return repeat(9, (i) => {
      const x = 28 + i * 5.6 + (r % 2) * 2.8
      return x + 5 > l - 0.5 && x < rr + 0.5 ? '' : `M${n(x - 0.4)} ${y}L${n(x + 2.2)} ${y - 2.2}L${n(x + 4.8)} ${y}Z`
    })
  })
  const t = [0.78, 0.63, -0.63, 0.78, 13, 54.4]
  return flat(
    skyPrint(64, 11, 7, 'M0 8H20M4 11H24M34 20H50'),
    gulls(42, 8, 0.75),
    solid('M0 34Q12 22 26 28Q40 18 54 26Q66 20 76 26V40H0Z', dusk),
    solid('M0 38H76V46H0Z', accent),
    pen('M30 41h12M50 42h18', sky, 0.8),
    solid('M24 76V46H76V76Z', sand),
    solid(`M${inlet(44)[0]} 44H${inlet(44)[1]}L${inlet(78)[1]} 78H${inlet(78)[0]}Z`, accent),
    pen('M50 52v4M52 62v4M50 70v3', sky, 0.8),
    solid(houses, white),
    solid(roofs, brick),
    // the wooded mountainside, the rails and the car going up
    solid('M0 76V20Q16 26 26 44Q34 60 42 76Z'),
    spruce(4, 34, 9, accent),
    spruce(28, 70, 10, accent),
    spruce(8, 66, 11, accent),
    pen('M0 44.6 40 76M0 41 42 73.8', sand, 0.8),
    pen(repeat(10, (i) => `M${n(i * 4.2)} ${n(44.6 + i * 3.36)}l1.4-3`), sand, 0.5),
    group(t, flat(
      solid('M0 0H18V-8.6H0Z', brick),
      solid('M-0.6 -8.6H18.6V-9.8H-0.6Z'),
      solid(repeat(4, (i) => box(1.4 + i * 4.2, -7.2, 3, 3.6)), white),
      pen('M0 -2.4H18', sun, 0.8),
      solid('M2 0h2.4v1.2H2ZM13.6 0H16v1.2h-2.4Z'),
    )),
  )
}

function fisketorget() {
  const fish = (x, y, l, c) => solid(`M${x} ${y}q${n(l * 0.4)}-${n(l * 0.22)} ${n(l * 0.8)} 0l${n(l * 0.2)}-${n(l * 0.12)}v${n(l * 0.24)}l-${n(l * 0.2)}-${n(l * 0.12)}q-${n(l * 0.4)} ${n(l * 0.22)}-${n(l * 0.8)} 0Z`, c)
  return flat(
    solid('M0 0H76V76H0Z', sky),
    disc(60, 20, 6),
    // across the Vågen: Bryggen's gables and the mountain
    solid('M0 30Q18 14 40 20Q58 12 76 22V36H0Z', dusk),
    solid('M2 38V31L5 28 8 31V38ZM9 38V30L12 27 15 30V38ZM16 38V31L19 28 22 31V38ZM23 38V30L26 27 29 30V38ZM30 38V31L33 28 36 31V38ZM37 38V30L40 27 43 30V38Z', brick),
    solid('M9 38V30L12 27 15 30V38ZM23 38V30L26 27 29 30V38ZM37 38V30L40 27 43 30V38Z', sun),
    solid('M16 38V31L19 28 22 31V38Z', white),
    solid('M0 38H76V48H0Z', accent),
    pen('M4 42h12M24 44h14M50 41h16', sky, 0.8),
    pen('M58 48V26M54 34H62', ink, 0.9),
    solid('M50 48H66L64 45H52Z', white),
    // the striped awning
    solid('M0 0H76V10H0Z', white),
    solid(repeat(5, (i) => box(i * 16, 0, 8, 10)), brick),
    solid(repeat(10, (i) => `M${i * 8} 10h8q-4 4-8 0Z`), white),
    solid(repeat(5, (i) => `M${i * 16} 10h8q-4 4-8 0Z`), brick),
    pen('M4 14V48M72 14V48', ink, 1.2),
    // the counter, its bed of ice and the catch
    solid('M0 52H76V76H0Z', brick),
    pen(repeat(6, (i) => `M0 ${56 + i * 3.6}H76`), ink, 0.5),
    solid('M0 48Q38 44 76 48V54H0Z', white),
    fish(4, 49, 16, accent),
    fish(20, 47.6, 14, dusk),
    fish(54, 48.4, 16, accent),
    // a red king crab in the middle
    solid('M32 50Q32 44 38 44Q44 44 44 50Z', sun),
    pen('M32 49 26 46 24 42M44 49 50 46 52 42M33 47 28 44M43 47 48 44M36 44 34 40.6M40 44 42 40.6', sun, 1.1),
    disc(36.4, 45.6, 0.6, ink),
    disc(39.6, 45.6, 0.6, ink),
    pen('M0 54H76', ink, 0.8),
    solid('M8 60H24V72H8ZM52 60H68V72H52Z', sand),
    pen('M8 64H24M8 68H24M52 64H68M52 68H68', brick, 0.7),
  )
}

function bryggenPlate() {
  const house = (x, w, top) => {
    const m = x + w / 2
    const boards = (y0, y1) => (y0 < y1 - 2 ? repeat(Math.floor(w / 5) - 1, (i) => `M${n(x + 5 + i * 5)} ${y0}V${y1}`) : '')
    return [
      line(`M${x} 100V${top + 14}L${m} ${top}L${x + w} ${top + 14}V100`, 1.6),
      line(boards(top + 20, 56) + boards(70, 74) + boards(84, 88), 0.9),
      line(panes(2, n(x + w * 0.2), 60, n(w * 0.38), n(w * 0.22), 8) + panes(2, n(x + w * 0.2), 76, n(w * 0.38), n(w * 0.22), 6) + `M${n(m - 3)} ${top + 10}h6v7h-6Z`, 1.1),
      line(`M${m} ${top + 8}v-4h5v5`, 1.1),
      line(`M${n(m - 4)} 100V91h8V100`, 1.2),
    ]
  }
  return [
    // Fløyen behind
    line('M2 44Q30 14 70 24Q100 8 140 20Q170 12 198 30', 1.3),
    ...house(6, 30, 40),
    ...house(36, 30, 32),
    ...house(66, 30, 42),
    ...house(96, 30, 30),
    ...house(126, 30, 40),
    ...house(156, 30, 34),
    line('M2 100H198M2 106H198', 1.6),
    line(repeat(13, (i) => `M${8 + i * 15} 100v6`), 1),
    river(116),
  ]
}

// =====================================================================================
// Reykjavik • Hallgrímskirkja over the painted roofs, the houses round Tjörnin and
// its swans, the northern lights over Esja and the old harbour.
// =====================================================================================
function hallgrims() {
  // basalt columns stepping down either side of the tower
  const steps = (dir) => repeat(7, (i) => {
    const x = dir > 0 ? 44 + i * 3.4 : 32 - (i + 1) * 3.4
    const top = 24 + i * 4.6
    return box(n(x), n(top), 3.4, n(62 - top))
  })
  return flat(
    skyPrint(14, 14, 7, 'M0 26H18M48 8H70M54 11H76'),
    gulls(56, 18, 0.75),
    solid(steps(-1) + steps(1), white),
    pen(repeat(7, (i) => `M${n(32 - i * 3.4)} ${n(24 + i * 4.6)}V62M${n(47.4 + i * 3.4)} ${n(24 + i * 4.6)}V62`), sky, 0.6),
    pen(steps(-1) + steps(1), ink, 0.5),
    // the tower, its bell lights and the little spire
    solid('M32 62V12H44V62Z', white),
    pen('M35 16V60M38 14V60M41 16V60', sky, 0.7),
    pen('M32 62V12H44V62', ink, 0.8),
    solid('M33 12 38 3 43 12Z', white),
    pen('M33 12 38 3 43 12', ink, 0.8),
    pen('M38 3V-1M36.6 0.6H39.4', ink, 0.8),
    solid(box(34.4, 22, 1.6, 6) + box(37.2, 22, 1.6, 6) + box(40, 22, 1.6, 6)),
    clockFace(38, 17, 2),
    solid(lancet(35.4, 62, 5.2, 10)),
    // painted roofs at its feet
    solid('M0 76V64H10V76ZM10 76V66H20V76ZM56 76V66H66V76ZM66 76V63H76V76Z', white),
    solid('M-1 64 5 59 11 64ZM9 66 15 61.4 21 66ZM55 66 61 61.4 67 66ZM65 63 71 58 77 63Z', brick),
    solid('M9 66 15 61.4 21 66ZM65 63 71 58 77 63Z', accent),
    solid(windows(2, 2, 67, 4, 2, 2.6) + windows(2, 12, 69, 4, 2, 2.6) + windows(2, 58, 69, 4, 2, 2.6) + windows(2, 68, 66, 4, 2, 2.6)),
    solid('M20 76V64H56V76Z', sand),
    pen('M20 64H56', ink, 0.9),
    pen('M24 68H52M28 72H48', white, 0.8),
  )
}

function tjornin() {
  const house = (x, w, top, wall, roof) => flat(
    solid(box(x, top, w, 46 - top), wall),
    solid(`M${x - 0.6} ${top}L${n(x + w / 2)} ${top - 5}L${x + w + 0.6} ${top}Z`, roof),
    pen(repeat(Math.floor(w / 2), (i) => `M${n(x + 1 + i * 2)} ${n(top - 4.4 + Math.abs(i * 2 + 1 - w / 2) * (4.4 / (w / 2)))}V${top}`), wall === white ? sand : white, 0.3),
    solid(windows(Math.max(1, Math.floor(w / 4.6)), n(x + 1.6), top + 3, 4.6, 2, 2.8) + windows(Math.max(1, Math.floor(w / 4.6)), n(x + 1.6), top + 9, 4.6, 2, 2.8), wall === white ? accent : white),
  )
  return flat(
    skyPrint(60, 12, 7, 'M0 8H20M4 11H26M36 22H52'),
    gulls(30, 8, 0.75),
    // Fríkirkjan: a white church, its tall spire
    solid('M4 46V28H20V46Z', white),
    solid('M3 28 12 20 21 28Z', accent),
    solid('M9 22V14H15V22Z', white),
    solid('M8.6 14 12 2 15.4 14Z', accent),
    pen('M12 2V-1M4 28H20', ink, 0.8),
    solid(lancet(6, 42, 3, 8) + lancet(14.4, 42, 3, 8) + lancet(10.4, 19.6, 3.2, 4)),
    // the painted iron-clad houses along the bank
    house(22, 12, 30, sun, brick),
    house(34, 10, 34, brick, ink),
    house(44, 13, 28, white, brick),
    house(57, 10, 33, accent, brick),
    house(67, 10, 30, sand, ink),
    solid('M0 46H76V49H0Z'),
    // the pond, the reflections and the swans
    water(49),
    pen('M4 52H20M8 55H16M24 52h10M36 52h8M46 52h12M58 52h8M68 52h6', white, 0.9),
    pen('M10 58V64M12 58V62', white, 0.9),
    solid('M38 66Q38 62 44 62Q48 62 50 64L52 66Z', white),
    pen('M43 62Q41 56 44 55Q46 55 45.6 56.6', white, 1.2),
    solid('M45.4 56 47.4 56.6 45.6 57.2Z', sun),
    solid('M56 70Q56 67 60 67Q63 67 64 68.6L66 70Z', white),
    pen('M59.6 67Q58.4 63 60.6 62.4Q62 62.4 61.8 63.6', white, 1),
    pen('M36 68H54M54 72H68', sky, 0.8),
  )
}

function nordurljos() {
  const star = (x, y) => circle(x, y, 0.5)
  return flat(
    solid('M0 0H76V76H0Z'),
    // the aurora: curtains of light over the bay
    solid('M-2 30Q12 12 30 20Q46 26 60 10Q68 2 78 6V12Q68 10 62 18Q48 34 30 28Q14 22-2 38Z', accent),
    solid('M-2 34Q12 18 30 25Q46 30 61 14Q68 7 78 9V11Q68 10 62 17Q48 33 30 28Q14 22-2 37Z', sky),
    pen(repeat(18, (i) => { const x = 2 + i * 4.2; const y = 30 - 18 * Math.sin((x / 76) * Math.PI * 0.9); return `M${n(x)} ${n(y)}v${n(-6 - (i % 3) * 3)}` }), sky, 0.6),
    solid(star(6, 6) + star(18, 4) + star(30, 9) + star(44, 4) + star(52, 14) + star(70, 22) + star(10, 44) + star(64, 32) + star(38, 38), white),
    // Esja across the water, snow in its gullies
    solid('M0 52V46Q10 40 22 40L34 36H52Q62 38 76 44V52Z', dusk),
    solid('M30 37.4 34 36H52L56 37 50 38.6 46 37.6 42 39 38 37.6 34 39Z', white),
    pen('M27 40 29 44M40 39 41 43.6M50 38.6 52 43M60 40 62 44', white, 0.7),
    water(52),
    pen('M8 56h10M30 55h18M56 57h12', sky, 1),
    // the old harbour: a pier, its lamp and a fishing boat
    solid('M0 64H30V68H0Z', sand),
    pen('M4 68V74M14 68V74M24 68V74', sand, 1.2),
    pen('M22 64V52', white, 0.9),
    disc(22, 51.4, 1.2, sun),
    solid('M36 66H66L62 71H40Z', brick),
    solid('M50 66V61H60V66Z', white),
    solid(windows(2, 52, 62.4, 4, 2.4, 1.8)),
    pen('M44 66V52M44 54 36 66M44 54 56 61', white, 0.8),
    pen('M38 73H64', sky, 0.9),
  )
}

function hallgrimsPlate() {
  const wing = (dir) => repeat(7, (i) => {
    const x0 = dir > 0 ? 116 + i * 9 : 84 - i * 9
    const x1 = x0 + dir * 9
    const top = 40 + i * 10
    return `M${x0} ${top}H${x1}V120`
  })
  const grooves = (dir) => repeat(7, (i) => {
    const x = (dir > 0 ? 116 + i * 9 : 84 - i * 9) + dir * 4.5
    return `M${x} ${44 + i * 10}V116`
  })
  return [
    // the tower
    line('M84 120V24H116V120'),
    line('M84 24 100 6 116 24', 1.6),
    line('M100 6V1.8M97 3.8H103', 1.3),
    line(circle(100, 32, 4.6) + 'M100 29.4V32H102.4', 1.15),
    line(panes(3, 88, 44, 9, 4, 14), 1.1),
    line('M92 60V112M100 60V112M108 60V112', 1),
    // the basalt columns stepping down each side
    line(wing(-1) + wing(1), 1.5),
    line(grooves(-1) + grooves(1), 0.95),
    // the door and the steps
    line(pointed(92, 120, 16, 24), 1.35),
    ground(120),
  ]
}

export const world06 = [
  {
    id: 'edinburgh',
    names: names('Edinburgh', 'Эдинбург', 'Единбург'),
    aliases: ['эдинбург', 'единбург', 'dùn èideann', 'dun eideann', 'edimbourg', 'édimbourg', 'edimburgo', 'edinburgo', 'edynburg', 'edinburg', 'auld reekie'],
    latin: 'EDINBURGH',
    nation: 'UNITED KINGDOM',
    value: '£1.65',
    engraving: { width: 200, height: 140, layers: castlePlate() },
    stamps: [
      stamp('CASTLE', names('The castle on its rock', 'Замок на скале', 'Замок на скелі'), edinburghCastle()),
      stamp('THE BOW', names('Victoria Street, the old West Bow', 'Виктория-стрит, старый Уэст-Боу', 'Вікторія-стріт, старий Вест-Боу'), victoriaStreet()),
      stamp('CALTON', names('Calton Hill at sundown', 'Холм Калтон на закате', 'Пагорб Калтон на заході сонця'), caltonHill()),
    ],
  },
  {
    id: 'dublin',
    names: names('Dublin', 'Дублин', 'Дублін'),
    aliases: ['дублин', 'дублін', 'baile átha cliath', 'baile atha cliath', 'dublino', 'dublín', 'dublim'],
    latin: 'DUBLIN',
    nation: 'ÉIRE',
    value: '€1.85',
    engraving: { width: 200, height: 140, layers: hapennyPlate() },
    stamps: [
      stamp('HA’PENNY BRIDGE', names('Ha’penny Bridge at dusk', 'Мост Хапенни вечером', 'Міст Гапенні ввечері'), hapenny()),
      stamp('CUSTOM HOUSE', names('Custom House on the Liffey', 'Таможня на Лиффи', 'Митниця на Ліффі'), customHouse()),
      stamp('GEORGIAN DOORS', names('Georgian doors', 'Георгианские двери', 'Георгіанські двері'), georgianDoors()),
    ],
  },
  {
    id: 'manchester',
    names: names('Manchester', 'Манчестер', 'Манчестер'),
    aliases: ['манчестер', 'mánchester'],
    latin: 'MANCHESTER',
    nation: 'UNITED KINGDOM',
    value: '£1.65',
    engraving: { width: 200, height: 140, layers: townHallPlate() },
    stamps: [
      stamp('TRAMS', names('Tram under the Town Hall clock', 'Трамвай у часов ратуши', 'Трамвай біля годинника ратуші'), manchesterTram()),
      stamp('CANALS', names('Narrowboat in Castlefield', 'Баржа в Каслфилде', 'Баржа в Каслфілді'), castlefield()),
      stamp('RYLANDS', names('John Rylands Library', 'Библиотека Джона Райлендса', 'Бібліотека Джона Райлендса'), rylands()),
    ],
  },
  {
    id: 'liverpool',
    names: names('Liverpool', 'Ливерпуль', 'Ліверпуль'),
    aliases: ['ливерпуль', 'ліверпуль', 'liverpul'],
    latin: 'LIVERPOOL',
    nation: 'UNITED KINGDOM',
    value: '£1.65',
    engraving: { width: 200, height: 140, layers: liverPlate() },
    stamps: [
      stamp('MERSEY', names('Ferry before the Three Graces', 'Паром у «Трёх граций»', 'Пором біля «Трьох грацій»'), mersey()),
      stamp('DOCKS', names('Royal Albert Dock', 'Королевский док Альберта', 'Королівський док Альберта'), albertDock()),
      stamp('SEFTON', names('Sefton Park Palm House', 'Пальмовый дом в парке Сефтон', 'Пальмовий будинок у парку Сефтон'), seftonPalmHouse()),
    ],
  },
  {
    id: 'oxford',
    names: names('Oxford', 'Оксфорд', 'Оксфорд'),
    aliases: ['оксфорд', 'oxónia', 'oxonia'],
    latin: 'OXFORD',
    nation: 'UNITED KINGDOM',
    value: '£1.65',
    engraving: { width: 200, height: 140, layers: radCamPlate() },
    stamps: [
      stamp('RAD CAM', names('Radcliffe Camera', 'Ротонда Рэдклиффа', 'Ротонда Редкліффа'), radCam()),
      stamp('PUNTS', names('Punting under Magdalen Tower', 'Плоскодонка у башни Магдалины', 'Плоскодонка біля вежі Магдалини'), punts()),
      stamp('BRIDGE', names('Bridge of Sighs', 'Мост Вздохов', 'Міст Зітхань'), bridgeOfSighs()),
    ],
  },
  {
    id: 'copenhagen',
    names: names('Copenhagen', 'Копенгаген', 'Копенгаген'),
    aliases: ['københavn', 'kobenhavn', 'koebenhavn', 'копенгаген', 'kopenhagen', 'copenhague', 'copenaghen', 'kopenhaga', 'köpenhamn', 'kodaň', 'kaupmannahöfn', 'cph', 'kbh'],
    latin: 'KØBENHAVN',
    nation: 'DANMARK',
    value: '29 kr',
    engraving: { width: 200, height: 140, layers: frelsersPlate() },
    stamps: [
      stamp('NYHAVN', names('Old ships along Nyhavn', 'Старые суда в Нюхавне', 'Старі судна в Нюгавні'), nyhavn()),
      stamp('VOR FRELSERS', names('Church of Our Saviour spire', 'Шпиль церкви Спасителя', 'Шпиль церкви Спасителя'), vorFrelsers()),
      stamp('RUNDETÅRN', names('The Round Tower', 'Круглая башня', 'Кругла вежа'), rundetaarn()),
    ],
  },
  {
    id: 'oslo',
    names: names('Oslo', 'Осло', 'Осло'),
    aliases: ['осло', 'kristiania', 'christiania', 'кристиания', 'християнія'],
    latin: 'OSLO',
    nation: 'NORGE',
    value: '25 kr',
    engraving: { width: 200, height: 140, layers: stavePlate() },
    stamps: [
      stamp('STAVKIRKE', names('Gol stave church', 'Ставкирка Гол', 'Ставкірка Гол'), stavkirke()),
      stamp('OSLOFJORDEN', names('Evening on the Oslofjord', 'Вечер на Осло-фьорде', 'Вечір на Осло-фіорді'), oslofjord()),
      stamp('DAMSTREDET', names('Wooden houses of Damstredet', 'Деревянные дома Дамстредет', 'Дерев’яні будинки Дамстредет'), damstredet()),
    ],
  },
  {
    id: 'helsinki',
    names: names('Helsinki', 'Хельсинки', 'Гельсінкі'),
    aliases: ['хельсинки', 'гельсінкі', 'хельсінкі', 'helsingfors', 'гельсингфорс', 'stadi', 'hesa'],
    latin: 'HELSINKI',
    nation: 'SUOMI',
    value: '€1,95',
    engraving: { width: 200, height: 140, layers: cathedralPlate() },
    stamps: [
      stamp('TUOMIOKIRKKO', names('Helsinki Cathedral', 'Кафедральный собор Хельсинки', 'Кафедральний собор Гельсінкі'), tuomiokirkko()),
      stamp('KAUPPATORI', names('Market Square harbour', 'Рыночная площадь у гавани', 'Ринкова площа біля гавані'), kauppatori()),
      stamp('RAUTATIEASEMA', names('Central Station', 'Центральный вокзал', 'Центральний вокзал'), rautatieasema()),
    ],
  },
  {
    id: 'bergen',
    names: names('Bergen', 'Берген', 'Берген'),
    aliases: ['берген', 'bjørgvin', 'bjorgvin'],
    latin: 'BERGEN',
    nation: 'NORGE',
    value: '25 kr',
    engraving: { width: 200, height: 140, layers: bryggenPlate() },
    stamps: [
      stamp('BRYGGEN', names('Bryggen wharf', 'Набережная Брюгген', 'Набережна Брюгген'), bryggen()),
      stamp('FLØYEN', names('Funicular up Mount Fløyen', 'Фуникулёр на гору Флёйен', 'Фунікулер на гору Флеєн'), floyen()),
      stamp('FISKETORGET', names('Fish market stall', 'Прилавок рыбного рынка', 'Прилавок рибного ринку'), fisketorget()),
    ],
  },
  {
    id: 'reykjavik',
    names: names('Reykjavik', 'Рейкьявик', 'Рейк’явік'),
    aliases: ['reykjavík', 'рейкьявик', 'рейк’явік', "рейк'явік", 'рейкявік', 'рейкъявик', 'reikiavik', 'reykiavik', 'reikjavik'],
    latin: 'REYKJAVÍK',
    nation: 'ÍSLAND',
    value: '300 kr',
    engraving: { width: 200, height: 140, layers: hallgrimsPlate() },
    stamps: [
      stamp('HALLGRÍMSKIRKJA', names('Hallgrímskirkja', 'Церковь Хадльгримюр', 'Церква Гатльгрімюр'), hallgrims()),
      stamp('TJÖRNIN', names('Houses round Tjörnin pond', 'Дома у пруда Тьёднин', 'Будинки біля ставка Тьйоднін'), tjornin()),
      stamp('NORÐURLJÓS', names('Northern lights over Esja', 'Северное сияние над Эсьей', 'Північне сяйво над Есьєю'), nordurljos()),
    ],
  },
]
