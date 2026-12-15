/**
 * World issue, batch 10 (December 2026): Seoul, Beijing, Shanghai, Hong Kong,
 * Singapore, Bangkok, Dubai, Cairo, Marrakech and Sydney. Three colour prints
 * per city in the 76 x 76 window, drawn with the shared kit at the second
 * sheet's detail, and each city's landmark plate (200 x 140, strokes only)
 * in the engravings' manner. Historic architecture, streets, water and local
 * details only: no flags, emblems, portraits or state symbols, no trademarked
 * silhouettes (the Burj Al Arab, the Merlion, Marina Bay Sands) and no
 * copyrighted sculpture. generate.mjs adds the cities to the registry.
 */
import {
  accent, arch, box, brick, circle, clock, cypress, disc, dusk, flat, gulls, ink,
  n, names, pen, place, repeat, row, sand, sky, skyPrint, solid, stamp, sun, water, white, windows,
} from './kit.mjs'

// ---- shapes shared by the prints ------------------------------------------------
/** Points joined into one open polyline. */
const poly = (points) => points.map(([x, y], i) => `${i ? 'L' : 'M'}${n(x)} ${n(y)}`).join('')
/** A point at parameter t on a quadratic from a to b over the control c. */
const quad = (a, c, b, t) => [0, 1].map((k) => n((1 - t) ** 2 * a[k] + 2 * t * (1 - t) * c[k] + t ** 2 * b[k]))
/** A lantern hanging from y: a round paper body, its caps and a tassel. */
function lantern(x, y, r = 2.4, body = brick) {
  return flat(
    pen(`M${x} ${n(y - 2.5)}V${y}M${x} ${n(y + r * 2.2)}v2`, ink, 0.7),
    solid(`M${n(x - r)} ${n(y + r * 1.1)}Q${n(x - r)} ${y} ${x} ${y}Q${n(x + r)} ${y} ${n(x + r)} ${n(y + r * 1.1)}Q${n(x + r)} ${n(y + r * 2.2)} ${x} ${n(y + r * 2.2)}Q${n(x - r)} ${n(y + r * 2.2)} ${n(x - r)} ${n(y + r * 1.1)}Z`, body),
    solid(box(x - r * 0.5, y - 0.4, r, 0.9) + box(x - r * 0.5, y + r * 2.2 - 0.5, r, 0.9), sun),
  )
}
/** A Korean or Chinese tiled roof: ridge at y, eaves at y + h, the corners lifted. */
function tiledRoof(x, y, w, h, tiles = dusk, lift = 2.2) {
  const e0 = [x, y + h - lift], ec = [x + w / 2, y + h + lift * 0.8], e1 = [x + w, y + h - lift]
  const r0 = [x + w * 0.16, y + 1.2], rc = [x + w / 2, y + 2.6], r1 = [x + w * 0.84, y + 1.2]
  const k = Math.max(4, Math.round(w / 3.2))
  const lines = repeat(k - 1, (i) => {
    const t = (i + 1) / k
    const [tx, ty] = quad(r0, rc, r1, t), [bx, by] = quad(e0, ec, e1, t)
    return `M${tx} ${n(ty + 0.6)}L${bx} ${n(by - 0.6)}`
  })
  return flat(
    solid(`M${n(e0[0])} ${n(e0[1])}Q${n(ec[0])} ${n(ec[1])} ${n(e1[0])} ${n(e1[1])}L${n(r1[0])} ${n(r1[1])}Q${n(rc[0])} ${n(rc[1])} ${n(r0[0])} ${n(r0[1])}Z`),
    pen(lines, tiles, 0.55),
    pen(`M${n(x + w * 0.13)} ${n(y + 0.2)}Q${n(x + w / 2)} ${n(y + 2.4)} ${n(x + w * 0.87)} ${n(y + 0.2)}`, ink, 1.8),
  )
}

// ---- plate helpers (engravings.mjs keeps its own; the plates share its manner) --
const line = (d, w = 1.75) => ({ d, w })
const rect = (x, y, w, h) => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`
/** A round-headed opening standing on y, open at the sill. */
const opening = (x, y, w, h) => `M${n(x)} ${n(y)}V${n(y - h + w / 2)}a${n(w / 2)} ${n(w / 2)} 0 0 1 ${n(w)} 0V${n(y)}`
/** A pointed opening standing on y. */
const pointed = (x, y, w, h) => `M${n(x)} ${n(y)}V${n(y - h + w * 0.8)}Q${n(x)} ${n(y - h + w * 0.15)} ${n(x + w / 2)} ${n(y - h)}Q${n(x + w)} ${n(y - h + w * 0.15)} ${n(x + w)} ${n(y - h + w * 0.8)}V${n(y)}`
const openings = (count, x, y, pitch, w, h, shape = opening) => row(count, x, pitch, (a) => shape(a, y, w, h))
const panes = (count, x, y, pitch, w, h) => row(count, x, pitch, (a) => rect(a, y, w, h))
/** The plate's ground: a long rule and a shorter one under it. */
const ground = (y = 127) => line(`M2 ${y}H198M32 ${y + 6}H168`, 1.25)
/** Water under a bridge or a quay, the study's broken lines. */
const river = (y = 118) =>
  line(`M3 ${y}H197M17 ${y + 6}H66M91 ${y + 6}H118M147 ${y + 6}H186M54 ${y + 12}H101M123 ${y + 12}H154M84 ${y + 18}H140`, 1.3)

// ---- symmetry and hidden lines ----------------------------------------------------
/** The path d mirrored around the vertical x = c: absolute and relative commands, arcs too. */
function mirror(d, c) {
  const arity = { M: 2, L: 2, H: 1, V: 1, Q: 4, T: 2, C: 6, S: 4, A: 7, Z: 0 }
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g) ?? []
  let out = '', cmd = 'M', i = 0
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) { cmd = tokens[i++]; out += cmd; if (cmd.toUpperCase() === 'Z') continue }
    const up = cmd.toUpperCase(), rel = cmd !== up
    const a = tokens.slice(i, i + arity[up]).map(Number)
    i += arity[up]
    const fx = (x) => (rel ? -x : 2 * c - x)
    const b = up === 'H' ? [fx(a[0])] : up === 'V' ? a : up === 'A' ? [a[0], a[1], -a[2], a[3], 1 - a[4], fx(a[5]), a[6]] : a.map((v, j) => (j % 2 ? v : fx(v)))
    out += `${b.map(n).join(' ')} `
  }
  return out.trim().replace(/ (?=[a-zA-Z])/g, '')
}
/** d and its mirror image around x = c: draw one half of a symmetric thing, get both. */
const sym = (d, c) => d + mirror(d, c)
/** A setback tower standing on base around cx: steps are [half-width, top] going up; open at the foot. */
function stepped(cx, base, steps, crown = []) {
  const right = [[steps[0][0], base]]
  steps.forEach(([w, top], i) => { right.push([w, top]); if (steps[i + 1]) right.push([steps[i + 1][0], top]) })
  right.push(...crown)
  return poly([...right.map(([w, y]) => [cx - w, y]), ...right.slice().reverse().map(([w, y]) => [cx + w, y])])
}
const bez = (a, c, b, t) => [0, 1].map((k) => (1 - t) ** 2 * a[k] + 2 * t * (1 - t) * c[k] + t ** 2 * b[k])
/** Points along quadratics [[a, c, b], ...] (c null for a straight run): the outline of a shape in front. */
const outline = (segments, k = 24) => segments.flatMap(([a, c, b]) => Array.from({ length: k }, (_, i) => bez(a, c ?? a, b, i / k)))
function within([x, y], pts) {
  let inside = false
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j]
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
/** What the outlines in front leave visible of the quadratic a-c-b (a straight line when c is null). */
function unhidden(a, c, b, front = []) {
  const k = c ?? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const hid = (t) => front.some((pts) => within(bez(a, k, b, t), pts))
  const runs = []
  let start = hid(0) ? null : 0
  for (let i = 1; i <= 240; i++) {
    let t0 = (i - 1) / 240, t1 = i / 240
    const h0 = hid(t0)
    if (h0 === hid(t1)) continue
    for (let j = 0; j < 24; j++) { const m = (t0 + t1) / 2; if (hid(m) === h0) t0 = m; else t1 = m }
    if (start === null) start = t1
    else { runs.push([start, t0]); start = null }
  }
  if (start !== null) runs.push([start, 1])
  return runs.map(([s, e]) => [s, e, bez(a, k, b, s), bez(a, k, b, e)]).filter(([, , p, q]) => Math.hypot(q[0] - p[0], q[1] - p[1]) > 2.5).map(([s, e, p, q]) => {
    if (!c) return `M${n(p[0])} ${n(p[1])}L${n(q[0])} ${n(q[1])}`
    const m = [0, 1].map((j) => (1 - s) * (1 - e) * a[j] + ((1 - s) * e + s * (1 - e)) * k[j] + s * e * b[j])
    return `M${n(p[0])} ${n(p[1])}Q${n(m[0])} ${n(m[1])} ${n(q[0])} ${n(q[1])}`
  }).join('')
}

// Seoul • Gyeonghoeru on its lotus pond, hanok roofs in Bukchon, the rainbow fountain on the Han.
function gyeonghoeru() {
  return flat(
    skyPrint(61, 13, 8, 'M0 9H20M6 12H28M44 30H62'),
    gulls(20, 6, 0.75),
    // Bugaksan's granite peak behind the palace
    solid('M0 40Q8 34 16 33L27 21Q33 13 39 15Q44 16 48 22L58 30Q66 28 76 33V46H0Z', dusk),
    pen('M31 20Q35 25 33 32M41 18Q44 23 47 28M20 33Q24 30 27 29', sky, 0.8),
    // pines on the bank
    solid('M66 44Q60 40 64 36Q62 31 68 31Q70 26 75 30Q80 30 77 36Q80 41 74 44ZM0 43Q-3 38 2 35Q2 30 7 31Q12 30 11 36Q14 41 9 44Z', accent),
    pen('M70 44V36M5 44V37', ink, 1),
    // the hip-and-gable roof
    solid('M2 27Q11 29 16 24.5L24 15.5H52L60 24.5Q65 29 74 27L69 31.5H7Z'),
    pen('M18 25V29M23 19V30M28 17V30M33 17V30M38 17V30M43 17V30M48 17V30M53 19V30M58 25V29', dusk, 0.55),
    pen('M22 15.6H54', ink, 1.8),
    pen('M22 15.6l-1.4-2M54 15.6l1.4-2', ink, 1.2),
    solid('M27 16.5 30 21H46L49 16.5Z', brick),
    pen('M7 30.4Q38 33 69 30.4', sand, 0.8),
    // painted brackets under the eaves, then the upper hall's red posts
    solid(box(10, 31.5, 56, 2.6), accent),
    solid(row(14, 11.5, 4, (x) => circle(x, 32.8, 0.65)), sun),
    solid(box(12, 34, 52, 6.6), sand),
    solid(row(9, 12, 6.3, (x) => box(x, 34, 1.6, 6.6)), brick),
    pen(row(8, 13.6, 6.3, (x) => `M${n(x + 1.2)} 35.5h2.3M${n(x + 1.2)} 37.3h2.3M${n(x + 1.2)} 39.1h2.3`), ink, 0.45),
    // the floor and its railing
    solid(box(8, 40.6, 60, 2.4)),
    pen('M8 40H68', white, 0.6),
    // the forest of stone pillars below
    solid(box(10, 43, 56, 9)),
    solid(row(8, 10.4, 7.6, (x) => box(x, 43, 2.7, 9)), white),
    solid('M3 52H73V55H3Z', sand),
    pen('M3 52H73', ink, 0.8),
    water(55),
    // the pillars and the roof shaken in the water
    pen('M12 60H64M18 63H58', ink, 1.6),
    pen(row(8, 11.75, 7.6, (x) => `M${x} 60v3`), sand, 1.1),
    // lotus pads and two flowers
    solid(`${circle(7, 71, 2.6)}${circle(14, 74, 1.9)}${circle(63, 72, 2.4)}${circle(71, 69, 1.8)}`, dusk),
    pen('M7 71l2.2-1.3M63 72l2.2 1M14 74l1.5-1', accent, 0.6),
    solid('M10 69.4q1.2-3 2.4 0q-1.2 1.2-2.4 0ZM66.4 74q1.2-3 2.4 0q-1.2 1.2-2.4 0Z', white),
  )
}

function bukchon() {
  const hanok = (x, y, w, h, base) => flat(
    solid(box(x + w * 0.1, y + h, w * 0.8, base - y - h), white),
    solid(row(3, n(x + w * 0.1), n(w * 0.4 - 0.8), (a) => box(a, y + h, 1.4, base - y - h)), brick),
    solid(box(x + w * 0.2, y + h + 2, w * 0.22, base - y - h - 3.5) + box(x + w * 0.58, y + h + 2, w * 0.22, base - y - h - 3.5), sand),
    pen(`M${n(x + w * 0.2)} ${n(y + h + (base - y - h) / 2)}h${n(w * 0.22)}M${n(x + w * 0.31)} ${n(y + h + 2)}V${n(base - 1.5)}M${n(x + w * 0.58)} ${n(y + h + (base - y - h) / 2)}h${n(w * 0.22)}M${n(x + w * 0.69)} ${n(y + h + 2)}V${n(base - 1.5)}`, brick, 0.5),
    tiledRoof(x, y, w, h),
    pen(`M${n(x + w * 0.13)} ${n(y + 0.2)}l-0.6-1.6M${n(x + w * 0.87)} ${n(y + 0.2)}l0.6-1.6`, ink, 1.2),
  )
  return flat(
    skyPrint(17, 14, 8, 'M0 26H20M34 8H56M44 11H64'),
    gulls(42, 18, 0.75),
    // Namsan and its tower beyond the city
    solid('M34 40Q44 27 54 28Q62 29 72 40Z', dusk),
    pen('M54 28V15', dusk, 1.4),
    solid(box(52.6, 18, 2.8, 2.6), dusk),
    pen('M54 15V11', dusk, 0.8),
    solid('M0 44V36H6V33H12V36H20V40H26V35H32V38H40V36H48V39H58V34H64V37H70V33H76V44Z', white),
    pen('M2 38h2m3 0h2M14 38h2M28 38h2M42 38h2M60 37h2M66 36h2M72 36h2', dusk, 0.8),
    // two rows of hanok stepping down the hill
    hanok(-8, 37, 30, 7, 50),
    hanok(46, 38, 34, 7, 50),
    solid('M0 49H76V52H0Z', sand),
    pen('M0 49H76', ink, 0.8),
    pen(row(10, 2, 7.6, (x) => `M${x} 49v3`), dusk, 0.6),
    hanok(-14, 49, 50, 11, 70),
    hanok(30, 51, 54, 10, 70),
    // stone base and the lane
    solid('M0 68H76V71H0Z', sand),
    pen(row(10, 2, 7.6, (x) => `M${x} 68v3`), dusk, 0.6),
    solid('M0 71H76V76H0Z'),
    pen('M4 73.5H30M38 73.5H70', sand, 0.9),
  )
}

function hangang() {
  const colours = [sun, white, brick, sky, sand]
  const jets = Array.from({ length: 18 }, (_, i) => {
    const x = n(1 + i * 4.2)
    return pen(`M${x} 44Q${n(x + 3.2)} 45.5 ${n(x + 3.6)} 62`, colours[i % 5], 0.9)
  }).flat()
  return flat(
    skyPrint(14, 11, 5, 'M24 8H48M32 11H56M46 24H70', accent),
    disc(14, 11, 5, white),
    // the city along the far bank, its windows lit
    solid('M0 40V24H6V20H12V28H18V22H24V30H30V18H36V26H44V20H50V27H56V16H62V24H68V21H76V40Z', ink),
    solid(windows(3, 1.5, 25, 3.4, 1.4, 1.6) + windows(2, 19, 25, 3, 1.4, 1.6) + windows(2, 31, 21, 3, 1.4, 1.6) + windows(2, 45, 23, 3, 1.4, 1.6) + windows(2, 57, 19, 3, 1.4, 1.6) + windows(2, 69, 24, 3, 1.4, 1.6) + windows(3, 1.5, 31, 3.4, 1.4, 1.6) + windows(2, 31, 30, 3, 1.4, 1.6) + windows(2, 57, 28, 3, 1.4, 1.6), sun),
    solid('M0 40H76V44H0Z', dusk),
    // the river at night under the double-decked bridge
    solid(box(0, 44, 76, 32)),
    solid(box(0, 41.5, 76, 2.6), sand),
    pen('M0 41.5H76', white, 0.6),
    solid(row(5, 4, 17, (x) => box(x, 44, 3, 10)), dusk),
    solid(box(0, 53, 76, 1.6), dusk),
    // the fountain falling from the deck in its colours
    ...jets,
    pen(row(18, 4.6, 4.2, (x) => `M${n(x - 1)} 63h2`), white, 0.8),
    pen('M4 67h8m6 0h10M34 67h6m5 0h12M62 67h10M8 71h14M30 71h10M48 71h18', dusk, 0.9),
    pen(row(6, 5, 12.6, (x, i) => `M${x} ${i % 2 ? 66 : 69}h4`), sun, 1.1),
  )
}

/** Seoul's plate: Sungnyemun on its stone base, the city wall either side. */
function sungnyemun() {
  const tiles = (x0, x1, y0, y1, k) => repeat(k - 1, (i) => {
    const t = (i + 1) / k
    return `M${n(x0 + (200 - 2 * x0) * t)} ${y0}L${n(x1 + (200 - 2 * x1) * t)} ${y1}`
  })
  return [
    // the stone base, its battered sides and the arched gate passage
    line('M36 124L41 82H159L164 124'),
    line(opening(84, 124, 32, 32) + opening(88, 124, 24, 27), 1.5),
    line('M40 92H84M116 92H160M39 102H84M116 102H161M38 112H84M116 112H162M52 82V92M68 82V92M132 82V92M148 82V92M60 92V102M76 92V102M124 92V102M140 92V102M50 102V112M66 102V112M134 102V112M150 102V112', 1.1),
    // the city wall either side, its parapet
    line('M2 124V98H38M162 98H198V124', 1.5),
    line('M4 98V94H10V98M16 98V94H22V98M28 98V94H34V98M166 98V94H172V98M178 98V94H184V98M190 98V94H196V98', 1.15),
    // the lower storey and its wide roof
    line('M54 82V70M70 82V70M90 82V70M110 82V70M130 82V70M146 82V70M50 82H150', 1.3),
    line('M22 64Q36 68 46 61L58 54H142L154 61Q164 68 178 64'),
    line('M28 66.5Q100 72 172 66.5M44 69H156', 1.3),
    line(tiles(60, 48, 55, 64, 14), 1.05),
    // the upper storey, the hip-and-gable roof and its ridge
    line('M66 54V42M82 54V42M100 54V42M118 54V42M134 54V42M62 50H138', 1.25),
    line('M40 37Q52 41 61 34L72 22H128L139 34Q148 41 160 37'),
    line('M46 39.5Q100 45 154 39.5', 1.3),
    line(tiles(74, 62, 23, 36, 10), 1.05),
    line('M68 22Q100 25.5 132 22M68 22l-3-4.5M132 22l3-4.5', 2),
    line('M84 23 89 30H111L116 23', 1.2),
    ground(124),
  ]
}

// Beijing • the Hall of Prayer at the Temple of Heaven, the Great Wall over the ridges, a hutong gate.
function tiantan() {
  const roof = (y, top, w, h) => flat(
    solid(`M${n(38 - top)} ${y}Q${n(38 - w * 0.62)} ${n(y + h * 0.75)} ${n(38 - w)} ${n(y + h)}L${n(38 - w + 1.4)} ${n(y + h + 1.2)}H${n(38 + w - 1.4)}L${n(38 + w)} ${n(y + h)}Q${n(38 + w * 0.62)} ${n(y + h * 0.75)} ${n(38 + top)} ${y}Z`, accent),
    pen(repeat(7, (i) => { const t = (i + 1) / 8 - 0.5; return `M${n(38 + t * 2 * top)} ${n(y + 0.6)}Q${n(38 + t * 2 * w * 0.66)} ${n(y + h * 0.75)} ${n(38 + t * 2 * w)} ${n(y + h + 0.2)}` }), ink, 0.5),
    pen(`M${n(38 - w + 0.6)} ${n(y + h + 0.6)}H${n(38 + w - 0.6)}`, sun, 1),
  )
  const drum = (y, w, h) => flat(
    solid(box(38 - w, y, 2 * w, h), brick),
    solid(row(Math.round(w / 2.2), n(38 - w + 1), 4.4, (x) => box(x, y + 0.9, 2.4, h - 1.8)), sand),
    pen(`M${38 - w} ${y + 0.3}H${38 + w}`, sun, 0.6),
  )
  return flat(
    skyPrint(61, 14, 8, 'M0 9H22M6 12H26M48 28H76'),
    gulls(6, 20, 0.75),
    cypress(6, 64, 0.95),
    cypress(14, 66, 0.7),
    cypress(70, 64, 0.95),
    cypress(62, 66, 0.7),
    // the gilded finial and three blue roofs
    disc(38, 7.4, 1.8, sun),
    pen('M38 5.6V2.6', ink, 0.9),
    roof(9, 1.5, 11, 10.5),
    drum(20.7, 9, 4.2),
    roof(24.9, 8, 17, 8.5),
    drum(34.6, 13.5, 4.2),
    roof(38.8, 12.5, 23, 8.4),
    // the hall: red columns and lattice doors
    solid(box(16, 48.4, 44, 9.6), brick),
    solid(row(7, 17.6, 6.2, (x) => box(x, 50, 4, 8)), sand),
    pen(row(7, 17.6, 6.2, (x) => `M${n(x + 2)} 50V58M${x} 52.6h4M${x} 55.3h4`), brick, 0.5),
    // the three marble terraces
    solid('M12 58H64V61.5H12ZM7 61.5H69V65H7ZM2 65H74V68.5H2Z', white),
    pen('M12 58H64M7 61.5H69M2 65H74M2 68.5H74', ink, 0.8),
    pen(row(14, 13, 3.8, (x) => `M${x} 58v-1.6`) + row(17, 8, 3.8, (x) => `M${x} 61.5v-1.6`) + row(19, 3, 3.9, (x) => `M${x} 65v-1.6`), ink, 0.7),
    solid('M33 58H43L45 68.5H31Z', sand),
    pen('M32 61.5H44M31.5 65H44.5', ink, 0.6),
    solid('M0 68.5H76V76H0Z', ink),
    pen('M4 72H28M48 72H72M32 74.5H44', sand, 0.9),
  )
}

function changcheng() {
  const ridge = [[-2, 64], [6, 58], [14, 52], [22, 47], [30, 45], [38, 42], [45, 37], [52, 34], [58, 36], [64, 33], [70, 28], [78, 24]]
  const top = ridge.map(([x, y]) => [x, y - 2.4])
  const crenels = []
  for (let i = 0; i < ridge.length - 1; i++) {
    const [x0, y0] = top[i], [x1, y1] = top[i + 1]
    const k = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 2.4))
    for (let j = 0; j < k; j += 1) {
      const t = (j + 0.3) / k
      crenels.push(box(n(x0 + (x1 - x0) * t - 0.6), n(y0 + (y1 - y0) * t - 1.5), 1.2, 1.6))
    }
  }
  const tower = (x, y, w = 8, h = 9) => flat(
    solid(box(x - w / 2, y - h, w, h + 2), sand),
    solid(box(x - w / 2 - 0.6, y - h - 1, w + 1.2, 1.2), ink),
    solid(row(3, n(x - w / 2 - 0.4), n(w / 2.2), (a) => box(a, y - h - 2.4, 1.4, 1.6)), ink),
    solid(arch(n(x - w * 0.3), y - 1.5, 1.8, 3.4) + arch(n(x + w * 0.3 - 1.8), y - 1.5, 1.8, 3.4) + arch(n(x - 1), y + 1, 2, 4.4), ink),
    pen(`M${x - w / 2} ${y - h + 0.2}V${y + 2}M${x + w / 2} ${y - h + 0.2}V${y + 2}`, ink, 0.7),
  )
  return flat(
    skyPrint(58, 13, 8, 'M0 10H20M6 13H26M30 24H44'),
    gulls(18, 18, 0.75),
    // far ridges, then the ridge the wall rides on
    solid('M0 40 8 32 16 36 26 24 36 30 46 18 56 26 66 20 76 26V60H0Z', dusk),
    pen('M26 24 30 30M46 18 50 25M66 20 69 25', sky, 0.8),
    solid('M0 76V66L6 60 14 54 22 49 30 47 38 44 45 39 52 36 58 38 64 35 70 30 78 26V76Z', accent),
    // the wall, its walk and battlements
    pen(poly(ridge), ink, 6),
    pen(poly(ridge.map(([x, y]) => [x, y + 0.4])), sand, 4),
    pen(poly(ridge.map(([x, y]) => [x, y - 0.9])), white, 0.7),
    solid(crenels.join(''), ink),
    tower(22, 47),
    tower(52.5, 34, 7.4, 8.4),
    // autumn on the near slope
    solid('M0 76V68Q10 62 22 66Q32 70 44 64Q58 58 76 62V76Z', brick),
    solid(`${circle(8, 66, 2.6)}${circle(14, 65, 2)}${circle(40, 66, 2.4)}${circle(47, 63, 2)}${circle(66, 60.5, 2.6)}${circle(72, 61, 1.8)}`, sun),
    pen('M8 68.6V72M40 68.4V72M66 63V67', ink, 0.9),
    pen('M18 72H34M50 70H62M4 74H14', sand, 0.9),
  )
}

function hutong() {
  const fruit = [[6, 16], [11, 11], [19, 9], [24, 14], [14, 21], [4, 25], [28, 20], [21, 26]]
  return flat(
    skyPrint(61, 14, 8, 'M38 8H58M46 11H66M44 28H62'),
    gulls(36, 18, 0.7),
    // a persimmon tree over the wall, bare but for its fruit
    pen('M16 40Q15 30 17 24M17 24Q11 20 6 16M17 24Q20 16 19 9M17 28Q23 24 28 20M16 32Q9 28 4 25M18 26Q22 28 21 26', ink, 1.3),
    pen('M6 16 3 12M19 9 22 5M28 20 32 17M11 11 9 7', ink, 0.8),
    solid(fruit.map(([x, y]) => circle(x, y, 1.6)).join(''), sun),
    // grey brick walls with tiled coping
    solid(box(0, 34, 76, 30), dusk),
    pen(repeat(7, (i) => `M0 ${38 + i * 3.6}H76`), sky, 0.45),
    pen(repeat(7, (i) => row(10, i % 2 ? 2 : 5, 8, (x) => `M${x} ${34 + i * 3.6}v3.6`)), sky, 0.45),
    solid('M-2 34.6 1 30.6H75L78 34.6Z'),
    pen(row(25, 1, 3, (x) => `M${x} 31v3`), dusk, 0.5),
    // the gatehouse: its roof, painted beam and red doors
    tiledRoof(13, 18, 50, 11, dusk, 2.6),
    solid(box(20, 29.2, 36, 3.4), accent),
    pen('M22 30.9h4m3 0h4m3 0h4m3 0h4m3 0h4', sun, 0.8),
    solid(box(22, 32.6, 32, 32), brick),
    solid(box(22, 32.6, 32, 4.4)),
    solid(row(4, 27.6, 6.6, (x) => circle(x, 34.8, 1.1)), sun),
    solid(box(26, 38.6, 24, 25.4), brick),
    pen('M26 38.6H50V64M26 38.6V64M38 38.6V64', ink, 0.9),
    solid(repeat(4, (j) => row(2, 29.4, 5.4, (x) => circle(x, 42.4 + j * 5, 0.7) + circle(x + 11.6, 42.4 + j * 5, 0.7))), sun),
    pen(circle(36, 52, 1.4) + circle(40, 52, 1.4), sun, 0.7),
    // stone drums, steps and two lanterns
    solid(box(17, 59, 6, 5) + box(53, 59, 6, 5), sand),
    disc(20, 56.4, 3.2, white),
    disc(56, 56.4, 3.2, white),
    pen(circle(20, 56.4, 3.2) + circle(56, 56.4, 3.2), ink, 0.7),
    lantern(18, 37, 2.6),
    lantern(58, 37, 2.6),
    solid('M14 64H62V67H14Z', sand),
    pen('M14 64H62', ink, 0.8),
    solid('M0 67H76V76H0Z'),
    pen('M4 70H26M32 72H60M8 74H20', sand, 0.9),
  )
}

/** Beijing's plate: the Hall of Prayer for Good Harvests on its three marble terraces. */
function qiniandian() {
  const roof = (y, top, w, h) => [
    line(`M${100 - top} ${y}Q${n(100 - w * 0.6)} ${n(y + h * 0.75)} ${100 - w} ${y + h}M${100 + top} ${y}Q${n(100 + w * 0.6)} ${n(y + h * 0.75)} ${100 + w} ${y + h}M${100 - w - 2} ${y + h}H${100 + w + 2}`),
    line(repeat(9, (i) => { const t = (i + 1) / 10 - 0.5; return `M${n(100 + t * 2 * top)} ${n(y + 1.5)}Q${n(100 + t * 2 * w * 0.64)} ${n(y + h * 0.75)} ${n(100 + t * 2 * w)} ${n(y + h - 1.5)}` }), 1.05),
  ]
  /** A drum: k panes spread evenly between its walls, 3 apart. */
  const drum = (y, w, h, k) => {
    const pane = (2 * w - 6 - (k - 1) * 3) / k
    return line(`M${100 - w} ${y}V${y + h}M${100 + w} ${y}V${y + h}` + panes(k, 100 - w + 3, y + 2, pane + 3, pane, h - 4), 1.2)
  }
  /** One flight's balustrade from x0 towards the axis, and its mirror image. */
  const balustrade = (y, x0, x1) => line(sym(`M${x0} ${y - 3.5}H${x1}` + row(Math.floor((x1 - x0) / 9) + 1, x0, 9, (x) => `M${x} ${y}v-5`), 100), 1.05)
  return [
    line(circle(100, 7.5, 2.6) + 'M100 4.9V1.5', 1.4),
    ...roof(10, 3, 18, 14),
    drum(24, 15, 8, 3),
    ...roof(32, 12, 32, 14),
    drum(46, 24, 9, 4),
    ...roof(55, 20, 46, 15),
    // the hall's columns and lattice doors
    line('M58 70V94M142 70V94M54 70H146', 1.6),
    line(row(7, 61.2, 11.6, (x) => rect(x, 74, 8, 18)) + row(7, 61.2, 11.6, (x) => `M${n(x + 4)} 74V92M${x} 80h8M${x} 86h8`), 1.1),
    // three marble terraces with their balustrades and the central stair
    line('M48 94H152M36 101H48V94M152 94V101H164M24 108H36V101M164 101V108H176M12 115H24V108M176 108V115H188', 1.6),
    balustrade(101, 38, 86),
    balustrade(108, 26, 84),
    balustrade(115, 14, 82),
    line('M90 94 86 115M110 94 114 115M89 101H111M88 108H112', 1.2),
    ground(120),
  ]
}

// Shanghai • the Pudong towers across the Huangpu, the Bund's old banks, the Huxinting teahouse in Yu Garden.
function pudong() {
  return flat(
    skyPrint(13, 22, 7, 'M0 10H18M30 7H48M38 10H56'),
    gulls(26, 30, 0.7),
    // lesser towers behind
    solid('M0 56V40H6V36H10V56ZM22 56V34H28V56ZM46 56V38H52V56ZM66 56V30H72V26H76V56Z', dusk),
    // the Shanghai Tower, twisting to the top
    solid('M58 6Q55 32 52 56H69Q66 32 62 6L60 4Z', accent),
    pen('M61 5Q56 30 59 56M58 10Q63 30 66 55', white, 0.6),
    // the "bottle opener"
    solid('M43 12H49L53 56H39Z', white),
    solid('M44 14.6H48L48.6 18.4H43.4Z', sky),
    pen('M43 12H49L53 56H39Z', ink, 0.7),
    pen('M42 26H50M41 36H51M40.4 46H51.6', sky, 0.6),
    // Jin Mao, stepped like a pagoda
    solid('M29 56V32H39V56ZM30 32V26H38V32ZM31 26V21H37V26ZM32 21V17H36V21ZM33 17V13H35V17Z', sand),
    pen('M29 32H39M30 26H38M31 21H37M32 17H36M34 13V7', ink, 0.8),
    pen('M31.5 34V55M34 34V55M36.5 34V55', brick, 0.6),
    // the Oriental Pearl: legs, shaft and its pink spheres
    pen('M10 58 15 45M24 58 19 45M17 58V45', white, 1.6),
    solid(box(15.6, 8, 2.8, 37), white),
    pen('M15.6 8V45M18.4 8V45', ink, 0.5),
    disc(17, 44, 6.4, brick),
    disc(17, 25, 4.2, brick),
    disc(17, 11, 2, brick),
    pen('M11 42.6Q17 40.6 23 42.6M13.4 23.6Q17 22.4 20.6 23.6', sand, 0.8),
    pen('M17 9V1', ink, 1),
    disc(12, 55, 1.3, brick),
    disc(22, 55, 1.3, brick),
    // the river, a cruise boat lit along its deck
    solid('M0 56H76V58H0Z'),
    water(58),
    pen('M15 61v4M17 61v6M19 61v3M60 61v4M62 61v7M64 61v3M45 61v5', brick, 1.1),
    solid('M24 68H54L50 72H28Z'),
    solid('M28 68V65H48L50 68Z', white),
    solid(windows(5, 30, 65.8, 3.6, 2, 1.4), sun),
    pen('M30 74H48', sun, 1),
  )
}

function waitan() {
  return flat(
    skyPrint(28, 12, 7, 'M0 22H14M42 8H62M50 11H70'),
    gulls(44, 18, 0.75),
    // the Peace Hotel and its green pyramid
    solid('M0 54V22H16V54Z', sand),
    solid('M2 22 8 9 14 22Z', accent),
    pen('M8 9V5M0 22H16M0 30H16', ink, 1),
    solid(windows(3, 1.8, 25, 4.8, 2, 3) + windows(3, 1.8, 33, 4.8, 2, 3) + windows(3, 1.8, 40, 4.8, 2, 3) + windows(3, 1.8, 47, 4.8, 2, 3)),
    // a white bank between
    solid('M16 54V32H30V54Z', white),
    solid(windows(3, 17.6, 35, 4.4, 2, 3.4) + windows(3, 17.6, 41, 4.4, 2, 3.4) + windows(3, 17.6, 47, 4.4, 2, 3.4)),
    pen('M16 32H30', ink, 1),
    // the Custom House and its clock tower
    solid('M30 54V30H46V54Z', sand),
    solid('M34 30V12H42V30Z', sand),
    solid('M33 12H43V14H33ZM35 12V8H41V12Z'),
    pen('M38 8V4M30 30H46M34 20H42', ink, 1),
    clock(38, 17, 2.6),
    solid(row(4, 31.6, 3.8, (x) => box(x, 33, 1.6, 20)), white),
    pen('M30 33H46', brick, 0.8),
    // the old bank with its dome
    solid('M46 54V30H76V54Z', white),
    solid('M54 30V26H68V30Z', sand),
    solid('M55 26Q55 16 61 16Q67 16 67 26Z', accent),
    pen('M61 16V12M54 26H68M46 30H76', ink, 1),
    solid(row(6, 49, 4.6, (x) => box(x, 34, 2, 14)), sand),
    pen(row(6, 49, 4.6, (x) => `M${x} 34h2M${x} 48h2`), ink, 0.7),
    solid(box(46, 48, 30, 6), sand),
    solid(arch(52.6, 54, 3, 4.4) + arch(59.6, 54, 3, 4.4) + arch(66.6, 54, 3, 4.4)),
    // plane trees on the promenade, the river wall
    solid('M0 56Q2 49 8 50Q12 46 18 50Q24 48 26 54L26 56ZM46 56Q48 50 54 51Q58 48 64 51Q70 49 72 56Z', accent),
    solid('M0 56H76V59H0Z'),
    pen('M0 56.6H76', sand, 0.8),
    water(59),
    pen('M6 62h4M18 62h6M38 63h5M62 62h6', sand, 1.2),
    // a ferry crossing
    solid('M40 67H64L61 71H43Z'),
    solid('M45 67V64H58L60 67Z', white),
    pen('M50 64V61', ink, 1),
    pen('M44 73H60M10 68H28', sun, 1.1),
  )
}

function yuyuan() {
  /** A roof whose corners fly up: ridge at y0 between ±top, eaves at y1 between ±w. */
  const flying = (cx, y0, top, y1, w, color = ink) => solid(
    `M${n(cx - w)} ${n(y1 - 5)}Q${n(cx - w + 1.4)} ${n(y1 + 0.6)} ${n(cx - w + 6)} ${n(y1 + 0.6)}H${n(cx + w - 6)}Q${n(cx + w - 1.4)} ${n(y1 + 0.6)} ${n(cx + w)} ${n(y1 - 5)}Q${n(cx + w - 4)} ${n(y1 - 2)} ${n(cx + top + 2)} ${n(y0 + 1)}L${n(cx + top)} ${y0}H${n(cx - top)}L${n(cx - top - 2)} ${n(y0 + 1)}Q${n(cx - w + 4)} ${n(y1 - 2)} ${n(cx - w)} ${n(y1 - 5)}Z`, color)
  return flat(
    skyPrint(60, 14, 8, 'M0 9H18M6 12H24M40 30H54'),
    gulls(6, 20, 0.75),
    // the garden wall and a rockery behind
    solid('M0 48V38Q6 32 12 36Q16 30 22 34V48ZM54 48V36Q60 30 66 34Q72 30 76 34V48Z', dusk),
    // the teahouse: two storeys of red wood under flying eaves
    flying(38, 10, 3, 22, 22),
    pen('M33 10V6M43 10V6', ink, 0.9),
    solid(box(22, 22, 32, 8), brick),
    solid(windows(6, 23.6, 23.6, 5, 3.6, 4.8), sand),
    pen(row(6, 23.6, 5, (x) => `M${n(x + 1.8)} 23.6v4.8M${x} 26h3.6`), brick, 0.5),
    flying(38, 26, 14, 37, 30),
    pen('M12 37.6Q38 39 64 37.6', sun, 0.7),
    solid(box(14, 37.6, 48, 11), brick),
    solid(windows(8, 15.6, 39.6, 5.8, 4.4, 6.6), sand),
    pen(row(8, 15.6, 5.8, (x) => `M${n(x + 2.2)} 39.6v6.6M${x} 42.9h4.4`), brick, 0.5),
    solid(box(12, 48.4, 52, 2.4)),
    lantern(16, 38.6, 1.8),
    lantern(60, 38.6, 1.8),
    lantern(25, 23, 1.5),
    lantern(51, 23, 1.5),
    // the pond and the zigzag bridge of nine turnings
    water(50.8),
    pen('M30 54h16M33 57h10M36 60h4', brick, 1.2),
    pen('M-2 72 12 64 22 70 34 62 46 68 58 61 70 66 78 62', ink, 4.2),
    pen('M-2 72 12 64 22 70 34 62 46 68 58 61 70 66 78 62', sand, 2.6),
    pen('M-2 69 12 61 22 67 34 59 46 65 58 58 70 63 78 59', white, 0.8),
    pen('M2 69.6v2M7 66.6v2M12 61v3M17 64v2.4M22 67v3M28 62.4v2.4M34 59v3M40 62v2.4M46 65v3M52 61.4v2.4M58 58v3M64 60.4v2.4M70 63v3M74 61v2', white, 0.7),
    // a willow on the right bank
    pen('M73 50Q71 38 74 28', ink, 1.4),
    pen('M74 28Q66 30 64 44M74 30Q68 34 68 48M74 28Q78 32 77 46M72 34Q62 38 62 50M75 30Q73 38 72 50', accent, 1),
  )
}

/** Shanghai's plate: the Oriental Pearl and the three Lujiazui towers on one quay over the Huangpu. */
function lujiazui() {
  const p = 50, jm = 96, wf = 126, st = 158
  // the Shanghai Tower's convex sides: half-width at y, read off the quadratic
  const edge = [[11, 114], [10.6, 52], [4.2, 6]]
  const half = (y) => { let lo = 0, hi = 1; for (let i = 0; i < 30; i++) { const m = (lo + hi) / 2; if (bez(...edge, m)[1] > y) lo = m; else hi = m } return bez(...edge, lo)[0] }
  return [
    // the Oriental Pearl: three legs, the two great spheres on their columns, the top sphere and the mast
    line(sym(`M${p - 22} 114L${p - 9} 86.6`, p) + `M${p} 114V90`, 1.6),
    line(circle(p, 76, 14) + circle(p, 38, 9) + circle(p, 15, 3.6), 1.75),
    line(sym(`M${p - 4.5} 62.7V45.8M${p - 2.4} 29.3V17.7`, p) + `M${p} 11.4V2`, 1.5),
    line(sym(`M${p - 13} 72Q${p - 6} 68.4 ${p} 68.4M${p - 13.4} 80Q${p - 6} 84 ${p} 84M${p - 8} 34.4Q${p - 4} 32.2 ${p} 32.2M${p - 8} 41.6Q${p - 4} 43.8 ${p} 43.8`, p), 1.1),
    line(sym(circle(p - 15.5, 101, 2.8), p), 1.2),
    // Jin Mao, stepping in like a pagoda, its spire
    line(stepped(jm, 114, [[8, 58], [7, 48], [6, 40], [5, 33.5], [4.2, 28], [3.4, 24], [2.4, 21]]), 1.5),
    line(`M${jm} 21V8` + sym(`M${jm - 3} 62V110`, jm) + `M${jm} 62V110`, 1.05),
    // the World Financial Center and the trapezoid cut through its top
    line(sym(`M${wf - 8} 114L${wf - 4.6} 22H${wf}`, wf), 1.6),
    line(sym(`M${wf} 25.5H${wf - 3.2}L${wf - 2.2} 33H${wf}`, wf) + `M${wf} 38V110`, 1.2),
    // the Shanghai Tower, its sides drawn in as it climbs, the refuge floors banding it
    line(sym(`M${st - 11} 114Q${st - 10.6} 52 ${st - 4.2} 6H${st}`, st), 1.6),
    line([92, 70, 48, 28].map((y) => sym(`M${n(st - half(y))} ${y}H${st}`, st)).join(''), 1.05),
    // low blocks at either end of the quay
    line('M4 114V84H18V114M18 114V96H24V114' + sym('M178 114V74H186', 186) + 'M186 74V66', 1.4),
    line(panes(2, 7, 88, 6, 3, 4) + panes(2, 7, 98, 6, 3, 4) + panes(2, 180.5, 80, 7, 3, 4) + panes(2, 180.5, 92, 7, 3, 4), 1.05),
    line('M2 114H198', 1.6),
    river(120),
  ]
}

// Hong Kong • the Star Ferry under the Peak, a ding-ding tram among the signs, a dim sum table.
function starFerry() {
  return flat(
    skyPrint(13, 13, 7, 'M24 8H46M30 11H52M58 26H76'),
    gulls(52, 8, 0.75),
    // the Peak behind the island
    solid('M0 34Q10 22 22 24Q32 16 44 20Q56 14 66 20Q72 22 76 26V50H0Z', dusk),
    pen('M0 34Q10 22 22 24Q32 16 44 20Q56 14 66 20Q72 22 76 26', sky, 0.8),
    // the towers of Central
    solid('M0 50V36H7V50ZM8 50V40H14V50ZM48 50V34H54V50ZM56 50V38H63V50ZM65 50V30H72V50Z', sand),
    pen('M1.5 39h4M1.5 43h4M1.5 47h4M49.5 37h3M49.5 41h3M49.5 45h3M57.5 41h4M57.5 45h4M66.5 33h4M66.5 37h4M66.5 41h4M66.5 45h4', dusk, 0.8),
    // IFC with its crown, then the Bank of China's crossed prisms
    solid('M17 50V15H26V50Z', white),
    solid('M17.6 15 18.6 10H24.4L25.4 15ZM19.6 10V7H23.4V10Z', white),
    pen('M17 50V15H26V50M17.6 15H25.4M18.6 10H24.4', ink, 0.6),
    pen('M19.5 18V48M21.5 18V48M23.5 18V48', sky, 0.5),
    solid('M32 50V24L39 17L46 10V50Z', ink),
    pen('M32 50 46 38M32 38 46 50M32 38 46 26M32 26 46 38M33 24 46 14M39 17V26', white, 0.7),
    pen('M44.5 11V4M42.5 13V6', ink, 0.8),
    solid('M27 50V30H31V50Z', sand),
    // the harbour and the green-and-white ferry
    water(50),
    pen('M4 53h10M60 53h12', sand, 1),
    solid('M10 63H66L62 69H14Z'),
    pen('M11 64.4H65', white, 0.6),
    solid('M15 63V56.6H61V63Z', white),
    solid(windows(9, 17, 58, 4.8, 3, 3.2), accent),
    solid('M14 56.6V55H62V56.6Z'),
    pen('M16 55V51M24 55V51M32 55V51M40 55V51M48 55V51M56 55V51M60 55V51', ink, 0.8),
    solid('M13 51.4Q38 48 63 51.4V50.2Q38 46.8 13 50.2Z', accent),
    pen('M13 51.4Q38 48 63 51.4', ink, 0.6),
    solid('M36 50V46.6H40V50Z', white),
    pen('M18 71H58M26 74H50', sun, 1.2),
  )
}

function dingding() {
  /** A shop sign: its strokes stand for characters, stacked down the board. */
  const sign = (x, y, w, h, c, k) => flat(
    solid(box(x, y, w, h), c),
    pen(repeat(k, (i) => `M${n(x + 1.4)} ${n(y + 1.6 + i * ((h - 2) / k))}h${n(w - 2.8)}m${n(-(w - 2.8) / 2)} 0v${n((h - 2) / k - 1.2)}`), white, 0.7),
    pen(`M${x} ${y}h${w}v${h}h${-w}Z`, ink, 0.5),
  )
  return flat(
    solid('M0 0H76V76H0Z', sky),
    disc(38, 9, 5),
    pen('M24 5H34M42 13H54', white, 0.8),
    // tenements up both sides, their windows and air-conditioners
    solid('M0 0H18V62H0ZM58 0H76V62H58Z', sand),
    solid('M18 8H24V62H18ZM52 4H58V62H52Z', white),
    solid(repeat(9, (i) => box(2, 2 + i * 6.6, 4, 3.4) + box(10, 2 + i * 6.6, 4, 3.4) + box(61, 2 + i * 6.6, 4, 3.4) + box(69, 2 + i * 6.6, 4, 3.4)), dusk),
    solid(repeat(5, (i) => box(6.4, 5 + i * 13.2, 3, 2) + box(65.4, 11.6 + i * 13.2, 3, 2)), white),
    pen(repeat(9, (i) => `M18 ${10 + i * 6}h6M52 ${6 + i * 6}h6`), dusk, 0.6),
    // the shop signs hung out over the street
    sign(20, 10, 7, 14, brick, 3),
    sign(49, 6, 7, 12, sun, 3),
    sign(24, 26, 6, 10, accent, 2),
    sign(46, 22, 8, 9, brick, 2),
    pen('M27 24V26M52.5 18V22', ink, 0.6),
    // the overhead wire
    pen('M0 30.6H76', ink, 0.6),
    // the tram: green and cream, two decks, its trolley pole up to the wire
    pen('M44 37 55 30.6', ink, 1),
    solid('M10 63V40Q10 36 15 36H61Q66 36 66 40V63Z', accent),
    solid(box(10, 46.6, 56, 3.4), white),
    solid(windows(7, 13, 38.6, 7.2, 5.4, 6.4), sky),
    solid(windows(6, 13, 51.6, 7.6, 5.4, 6.8) + box(58.4, 51.6, 5, 10.4), sky),
    pen(row(7, 13, 7.2, (x) => `M${x} 41.8h5.4`), white, 0.5),
    pen('M10 63V40Q10 36 15 36H61Q66 36 66 40V63M10 46.6H66M10 50H66', ink, 0.8),
    solid('M10 63H66V65H10Z'),
    disc(20, 66, 2.4, ink),
    disc(56, 66, 2.4, ink),
    disc(64, 57, 1, sun),
    // the street and its rails
    solid('M0 62H76V76H0Z', ink),
    pen('M0 69H76M0 73H76', dusk, 1),
    pen('M4 66h6M30 66h16M70 66h4', sand, 0.9),
  )
}

function dimSum() {
  const basket = (x, y, w, h) => flat(
    solid(box(x, y, w, h), sand),
    pen(`M${x} ${n(y + 0.8)}H${x + w}M${x} ${n(y + h - 0.8)}H${x + w}`, brick, 1.4),
    pen(row(Math.round(w / 2.4), n(x + 1.2), 2.4, (a) => `M${a} ${n(y + 2)}v${n(h - 4)}`), dusk, 0.5),
    pen(`M${x} ${y}h${w}v${h}h${-w}Z`, ink, 0.6),
  )
  const dumpling = (x, y, r, c) => {
    const d = `M${n(x - r)} ${y}Q${n(x - r)} ${n(y - r * 1.4)} ${x} ${n(y - r * 1.5)}Q${n(x + r)} ${n(y - r * 1.4)} ${n(x + r)} ${y}Z`
    return flat(solid(d, c), pen(`${d}M${n(x - r * 0.5)} ${n(y - r * 0.8)}Q${x} ${n(y - r * 1.2)} ${n(x + r * 0.5)} ${n(y - r * 0.8)}M${x} ${n(y - r * 1.5)}v${n(r * 0.6)}`, ink, 0.55))
  }
  // the moon window: what of the harbour fits inside the circle at (38, 26), r 19
  const below = (y) => Math.sqrt(19 ** 2 - (y - 26) ** 2)
  return flat(
    solid('M0 0H76V76H0Z', brick),
    pen(repeat(8, (i) => `M0 ${4 + i * 6}H76`), sun, 0.35),
    disc(38, 26, 21, ink),
    disc(38, 26, 19, sky),
    disc(48, 15, 4),
    solid('M24 33V22H28V33ZM29 33V16H33V33ZM34 33V25H38V33ZM40 33V19H44V33ZM46 33V24H50V33Z', dusk),
    solid(`M${n(38 - below(33))} 33A19 19 0 0 0 ${n(38 + below(33))} 33Z`, accent),
    pen(`M${n(38 - below(36))} 36h${n(below(36) * 0.7)}M${n(38 + 2)} 39h10M28 41h8`, sky, 0.8),
    solid('M33 37H43L42 39H34Z', sand),
    pen('M38 37V31L42.6 36', white, 0.8),
    // the table
    solid('M0 52H76V76H0Z', white),
    solid('M0 52H76V54H0Z', sand),
    pen('M0 52H76', ink, 0.8),
    // a stack of steamers and its lid
    basket(3, 55, 26, 10),
    basket(3.6, 47, 24.8, 8),
    solid('M4 47Q4 39 16 39Q28 39 28 47Z', sand),
    pen('M4 47Q4 39 16 39Q28 39 28 47M14 39V37.4M18 39V37.4', ink, 0.6),
    pen('M7 42.6Q16 39.4 25 42.6M5.4 45H26.6', dusk, 0.5),
    // the open steamer, har gow and siu mai
    solid('M33 59.4Q53 51 73 59.4Z', dusk),
    dumpling(42, 60, 5.6, white),
    dumpling(53.5, 59.4, 6, sun),
    dumpling(65, 60, 5.6, white),
    disc(53.5, 50.6, 1.1, brick),
    basket(33, 59, 40, 11),
    // a cup of tea and the chopsticks
    solid('M5 67H14L13.2 73H5.8Z', white),
    pen('M5 67H14L13.2 73H5.8Z', ink, 0.6),
    pen('M5.6 68.6H13.4', sun, 1.2),
    pen('M22 74.2 66 72.6M23 76 67 74.4', ink, 1.1),
  )
}

/** Hong Kong's plate: a junk under sail in Victoria Harbour, Central on its quay and the Peak behind. */
function junkPlate() {
  const quay = 104, water = 112
  /** A battened lug sail: straight luff ahead of the mast, the yard rising aft to the peak, the leech fanning out. */
  const sail = (mx, foot, head, fore, aft, k) => {
    const luff = [mx + fore, foot], throat = [mx + fore, head + 9], peak = [mx - aft * 0.72, head], clew = [mx - aft, foot]
    const leech = [peak, [n(mx - aft * 1.26), n(head + (foot - head) * 0.42)], clew]
    const edges = [[luff, null, throat], [throat, null, peak], leech, [clew, null, luff]]
    const battens = Array.from({ length: k }, (_, i) => {
      const t = (i + 1) / (k + 1), [x, y] = bez(...leech, t)
      return [[luff[0], n(throat[1] + (foot - throat[1]) * t)], null, [n(x + 1), n(y)]]
    })
    return { edges, battens, shape: outline(edges) }
  }
  const draw = (segments, front = []) => segments.map(([a, c, b]) => unhidden(a, c, b, front)).join('')
  const mizzen = sail(24, 90, 46, 4, 12, 3), main = sail(58, 98, 14, 6, 30, 6), fore = sail(86, 96, 36, 5, 19, 4)
  // Central's towers on the quay: [left, right, top], the Peak's ridge passing behind them
  const blocks = [[104, 116, 68], [116, 128, 30], [132, 144, 76], [174, 186, 52]]
  const behind = [...blocks.map(([x0, x1, top]) => [[x0, quay], [x0, top], [x1, top], [x1, quay]]), [[148, quay], [148, 48], [170, 24], [170, quay]]]
  const ridge = [[[100, 68], [116, 54], [134, 52]], [[134, 52], [148, 50], [160, 42]], [[160, 42], [172, 34], [182, 42]], [[182, 42], [188, 47], [194, 48]]]
  return [
    line(draw(ridge, behind), 1.3),
    // IFC with its crown of fins
    line(stepped(122, quay, [[6, 30], [4.6, 24], [3.2, 19]]) + 'M122 19V11', 1.6),
    line(sym('M119.6 34V100', 122) + 'M122 34V100', 1.05),
    // the Bank of China: its prisms rising to the slanted top, the bracing crossed on its face
    line('M148 104V48L159 37L170 24V104M170 24V12M166 28V18', 1.6),
    line('M148 104 170 82M148 82 170 104M148 82 170 60M148 60 170 82M148 60 170 40M149 48 170 32', 1.05),
    // Central Plaza's pointed crown, and plain blocks
    line(sym('M174 104V52L180 46V38', 180), 1.5),
    line('M104 104V68H116M132 104V76H144V104', 1.4),
    line(panes(2, 106, 72, 5, 2.6, 4) + panes(2, 106, 84, 5, 2.6, 4) + panes(2, 134.4, 82, 4.6, 2.6, 4) + panes(2, 134.4, 94, 4.6, 2.6, 4) + sym('M177.6 60V98', 180), 1.05),
    line(`M100 ${quay}H192`, 1.4),
    // the junk: the high stern on the left, the sheer dipping and rising to the bow
    line(`M10 92Q52 112 100 94Q96 108 84 ${water}H34Q18 110 14 98Z`, 1.75),
    line('M16 101Q52 114 96 101', 1.1),
    // its masts and the three sails, the mizzen behind the main and the main behind the foresail
    line(draw([[[24, 90], null, [24, 40]]], [main.shape]) + 'M58 98V8M86 96V30', 1.3),
    line(draw(fore.edges) + draw(main.edges, [fore.shape]) + draw(mizzen.edges, [main.shape]), 1.6),
    line(draw(fore.battens) + draw(main.battens, [fore.shape]) + draw(mizzen.battens, [main.shape]), 1.05),
    // the harbour
    line(`M3 ${water}H197M17 ${water + 6}H66M91 ${water + 6}H118M147 ${water + 6}H186M54 ${water + 12}H101M123 ${water + 12}H154M84 ${water + 18}H140`, 1.3),
  ]
}

// Singapore • the Esplanade's spiky domes on the bay, Peranakan shophouses, satay under Lau Pa Sat's clock.
function esplanade() {
  const dome = (cx, cy, rx, ry) => {
    const outline = `M${cx - rx} ${cy}A${rx} ${ry} 0 0 1 ${cx + rx} ${cy}Z`
    let spikes = ''
    for (let j = 0; j < 8; j++) {
      const y = cy - 2 - j * 2.4
      for (let i = -10; i <= 10; i++) {
        const x = cx + i * 2.4 + (j % 2) * 1.2
        if (((x - cx) / rx) ** 2 + ((y - 1 - cy) / ry) ** 2 < 0.8) spikes += `M${n(x - 1)} ${n(y + 0.6)}L${n(x)} ${n(y - 1.1)}L${n(x + 1)} ${n(y + 0.6)}Z`
      }
    }
    return flat(solid(outline, sand), solid(spikes, brick), pen(outline, ink, 0.8))
  }
  return flat(
    skyPrint(14, 15, 8, 'M28 8H50M36 11H58M54 26H76'),
    gulls(46, 18, 0.75),
    // the city's towers behind the bay
    solid('M28 46V22H34V46ZM36 46V16H42V46ZM44 46V26H50V46ZM52 46V12H58V46ZM60 46V20H66V46ZM68 46V24H76V46Z', dusk),
    pen('M30 25v18M38 19v24M54 15v28M62 23v20M70 27v16', sky, 0.6),
    // the two domes on their podium
    dome(22, 50, 19, 17),
    dome(55, 50, 14, 12.5),
    solid('M0 50H76V53H0Z'),
    pen('M0 50.6H76', sand, 0.7),
    water(53),
    pen('M8 57h16M12 60h10M44 57h16M48 60h8', brick, 1.2),
    // a bumboat on the bay
    solid('M42 67H66L63 71H45Z', brick),
    solid('M47 67V64H60V67Z', white),
    pen('M46 64H61', ink, 1),
    disc(44.6, 68.6, 0.8, white),
    pen('M8 69H30M14 73H26', sun, 1.1),
  )
}

function shophouses() {
  const house = (x, w, wall, shutter) => flat(
    solid(box(x, 16, w, 46), wall),
    solid(`M${x - 1} 16L${x + 1} 12H${x + w - 1}L${x + w + 1} 16Z`, brick),
    pen(`M${x - 1} 16H${x + w + 1}`, ink, 0.8),
    solid(box(x, 16, 1.8, 46) + box(x + w - 1.8, 16, 1.8, 46), white),
    solid(box(x, 22, w, 1.6) + box(x, 40, w, 2), white),
    // tall shuttered windows under their fanlights
    solid(arch(n(x + 3.6), 37, n(w / 2 - 4.6), 13) + arch(n(x + w / 2 + 1), 37, n(w / 2 - 4.6), 13), shutter),
    pen(repeat(5, (i) => `M${n(x + 3.6)} ${n(28 + i * 1.8)}h${n(w / 2 - 4.6)}M${n(x + w / 2 + 1)} ${n(28 + i * 1.8)}h${n(w / 2 - 4.6)}`), ink, 0.45),
    pen(`M${n(x + 3.6)} 27.6h${n(w / 2 - 4.6)}M${n(x + w / 2 + 1)} 27.6h${n(w / 2 - 4.6)}`, white, 0.8),
    // the five-foot way: an arch over the shop front, tiles on the pilasters
    solid(arch(n(x + 3), 62, n(w - 6), 17)),
    solid(box(x + 5, 52, w - 10, 10), sand),
    pen(`M${n(x + w / 2)} 52V62M${x + 5} 57H${x + w - 5}`, brick, 0.6),
    solid(box(x + 0.3, 44, 1.2, 1.2) + box(x + 0.3, 47, 1.2, 1.2) + box(x + 0.3, 50, 1.2, 1.2) + box(x + w - 1.5, 44, 1.2, 1.2) + box(x + w - 1.5, 47, 1.2, 1.2) + box(x + w - 1.5, 50, 1.2, 1.2), accent),
  )
  return flat(
    skyPrint(64, 7, 6, 'M0 7H20M6 10H28'),
    house(-2, 20, sun, accent),
    house(18, 20, sky, white),
    house(38, 20, white, brick),
    house(58, 20, brick, sand),
    solid('M0 62H76V65H0Z', sand),
    pen('M0 62H76', ink, 0.8),
    // potted palms in the five-foot way
    solid('M5 62V58H9V62ZM45 62V58H49V62Z', brick),
    pen('M7 58Q4 52 1 51M7 58Q7 51 9 48M7 58Q11 52 14 52M47 58Q44 52 41 51M47 58Q47 51 49 48M47 58Q51 52 54 52', accent, 1),
    solid('M0 65H76V76H0Z'),
    pen('M4 69H30M40 71H70M10 73H20', sand, 0.9),
  )
}

function satay() {
  const smoke = (x) => pen(`M${x} 60q-3-4 0-8t0-8 0-8`, white, 0.9)
  return flat(
    skyPrint(62, 10, 5, 'M2 8H22M8 11H28', accent),
    disc(62, 10, 5, white),
    // the towers of Raffles Place behind
    solid('M0 44V18H7V44ZM9 44V24H15V44ZM60 44V20H66V44ZM68 44V14H76V44Z', ink),
    solid(windows(2, 1.5, 21, 3, 1.4, 1.6) + windows(2, 1.5, 27, 3, 1.4, 1.6) + windows(2, 1.5, 33, 3, 1.4, 1.6) + windows(2, 62, 24, 3, 1.4, 1.6) + windows(2, 62, 30, 3, 1.4, 1.6) + windows(2, 70, 18, 3, 1.4, 1.6) + windows(2, 70, 26, 3, 1.4, 1.6) + windows(1, 11, 28, 3, 1.4, 1.6), sun),
    // Lau Pa Sat: the cast-iron clock tower over its octagonal roof
    solid('M32 34V16H44V34Z', white),
    solid('M31 16 38 5 45 16Z', brick),
    pen('M38 5V1.5M31 16H45', ink, 1),
    clock(38, 23, 3.4),
    solid(arch(33.6, 33, 2.4, 4) + arch(36.8, 33, 2.4, 4) + arch(40, 33, 2.4, 4)),
    solid('M2 46L16 34H60L74 46Z', brick),
    pen('M2 46L16 34H60L74 46M16 34 12 46M60 34 64 46M28 34 26 46M48 34 50 46', ink, 0.8),
    solid('M4 46H72V50H4Z', white),
    pen(row(14, 5.5, 4.8, (x) => `M${x} 50q2.4-3 4.8 0`), ink, 0.6),
    solid(box(4, 50, 68, 12), sand),
    pen(row(8, 6, 9, (x) => `M${x} 50V62`), white, 1.2),
    lantern(14, 51, 2),
    lantern(38, 51, 2),
    lantern(62, 51, 2),
    // the satay grill: embers, skewers and smoke
    smoke(26),
    smoke(38),
    smoke(50),
    solid('M10 62H66V68H10Z'),
    solid('M12 62.4H64V64.4H12Z', sun),
    pen(row(12, 15, 4.4, (x) => `M${x} 63.4l5-4.4`), brick, 1.5),
    pen(row(12, 15, 4.4, (x) => `M${n(x + 5)} 59l1.2-1.1`), sand, 0.7),
    solid('M0 68H76V76H0Z', dusk),
    pen('M6 71H30M44 72H70', sand, 0.9),
  )
}

/** Singapore's plate: Cavenagh Bridge's chains over the river, the Fullerton behind. */
function cavenaghPlate() {
  const chain = (x0, x1, top, sag) => {
    const c = [(x0 + x1) / 2, top + sag * 2]
    const hangers = repeat(9, (i) => {
      const t = (i + 1) / 10
      const [x, y] = quad([x0, top], c, [x1, top], t)
      return `M${x} ${y}V96`
    })
    return [line(`M${x0} ${top}Q${c[0]} ${c[1]} ${x1} ${top}`, 1.6), line(hangers, 1.05)]
  }
  const pylon = (x) => [
    line(`M${x - 4} 96V40H${x + 4}V96M${x - 6} 40H${x + 6}M${x - 6} 96H${x + 6}`, 1.6),
    line(`M${x} 40V32` + circle(x, 29, 3) + `M${x} 26V23`, 1.3),
    line(`M${x - 4} 56H${x + 4}M${x - 4} 76H${x + 4}`, 1.1),
  ]
  return [
    // the bridge: deck, two pairs of pylons, chains and hangers
    line('M4 96H196M4 102H196'),
    line('M20 102Q100 112 180 102', 1.3),
    ...pylon(46),
    ...pylon(154),
    ...chain(46, 154, 42, 24),
    line('M46 42Q30 66 10 94M154 42Q170 66 190 94', 1.6),
    line('M30 68V92M170 68V92M20 82V92M180 82V92', 1.05),
    line(row(20, 8.8, 9.6, (x) => `M${x} 96V92`) + 'M4 92H196', 1.05),
    line('M2 112H198', 1.4),
    river(118),
  ]
}

// Bangkok • Wat Arun across the Chao Phraya, a tuk-tuk under the Giant Swing, the floating market.
/** A Khmer prang: a tower swelling at its foot and drawn to a point; half-width at height t of h is w(1-t)^0.7. */
const prangShape = (cx, base, w, h) => {
  const pts = []
  for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push([cx - w * (1 - t) ** 0.7, base - h * t]) }
  for (let i = 10; i >= 0; i--) { const t = i / 10; pts.push([cx + w * (1 - t) ** 0.7, base - h * t]) }
  return { d: poly(pts) + 'Z', at: (t) => n(w * (1 - t) ** 0.7) }
}
function watArun() {
  const prang = (cx, base, w, h, k, fill) => {
    const { d, at } = prangShape(cx, base, w, h)
    const bands = repeat(k, (i) => { const t = (i + 1) / (k + 1), y = n(base - h * t); return `M${n(cx - at(t))} ${y}H${n(cx + at(t))}` })
    return flat(solid(d, fill), pen(bands, ink, 0.6), pen(d, ink, 0.7))
  }
  return flat(
    skyPrint(60, 30, 11, 'M0 10H22M6 13H28M40 8H60'),
    gulls(18, 22, 0.75),
    solid('M0 48 14 46 30 48 48 45 76 47V56H0Z', dusk),
    // the minor prangs, then the great one on its stepped terraces
    prang(13, 50, 4.4, 22, 4, sand),
    prang(63, 50, 4.4, 22, 4, sand),
    solid('M20 52V47H56V52ZM24 47V43H52V47Z', white),
    pen('M20 47H56M24 43H52M20 52H56', ink, 0.8),
    pen(row(8, 22, 4.6, (x) => `M${x} 47v5`) + row(7, 26, 4, (x) => `M${x} 43v4`), dusk, 0.6),
    prang(38, 43, 10, 35, 8, sand),
    solid(row(5, 31, 3.5, (x) => circle(x, 36.4, 0.7)) + row(4, 32.6, 3.5, (x) => circle(x, 28.6, 0.7)) + row(3, 34.6, 3.4, (x) => circle(x, 21.6, 0.65)), accent),
    solid(row(4, 32.6, 3.5, (x) => circle(x, 32.6, 0.7)) + row(3, 34.6, 3.4, (x) => circle(x, 25, 0.65)), brick),
    pen('M38 8V2M36.4 4V6M39.6 4V6', ink, 0.8),
    solid(arch(36.6, 43, 2.8, 4.6)),
    solid('M0 52H76V55H0Z'),
    water(55),
    pen('M54 58H66M56 61H64M58 64H62', sun, 1.3),
    // a long-tail boat
    solid('M6 68H40L44 64L42 68.4L38 71H10Z'),
    solid('M14 68V64.6Q22 62.6 30 64.6V68Z', brick),
    pen('M44 64 50 70', ink, 1),
    pen('M8 73H34', sun, 1),
  )
}

function tuktuk() {
  return flat(
    skyPrint(60, 13, 8, 'M0 9H20M6 12H26M40 26H54'),
    gulls(6, 22, 0.75),
    // the Giant Swing's red posts behind
    pen('M28 48V9M48 48V9', brick, 2.4),
    solid('M24 8.6H52V11H24Z', brick),
    pen('M24 8.6l-1.6-2M52 8.6l1.6-2M28 18H48', brick, 1.4),
    // shophouses and the tangle of wires
    solid('M0 52V26H16V52ZM60 52V24H76V52Z', sand),
    solid(windows(2, 2.5, 29, 6.4, 3.6, 5) + windows(2, 2.5, 38, 6.4, 3.6, 5) + windows(2, 62.5, 27, 6.4, 3.6, 5) + windows(2, 62.5, 36, 6.4, 3.6, 5), dusk),
    solid('M0 26 2 22H14L16 26ZM60 24 62 20H74L76 24Z', brick),
    pen('M0 30Q22 34 38 30T76 30M0 33Q26 38 76 31M16 28Q40 36 60 28', ink, 0.55),
    solid('M0 52H76V76H0Z'),
    pen('M0 66H76', sand, 0.8),
    // the tuk-tuk: canopy, cab, bench and three wheels
    solid('M12 41Q12 35 18 35H58Q64 35 64 41V43H12Z', accent),
    pen(row(13, 13.5, 4, (x) => `M${x} 43v1.6`), sun, 1.1),
    pen('M16 43V52M36 43V54M60 43V56', ink, 1),
    solid('M10 60V54Q10 50 15 50H22L26 56H38V50H62Q66 50 66 55V62H10Z', brick),
    solid('M40 50V46H58V50Z', sand),
    pen('M40 50V46H58V50M10 58H66', ink, 0.8),
    solid('M13.4 43H19L21 50H14Z', sky),
    pen('M13.4 43 14 50', ink, 0.8),
    solid('M8 54Q8 49 11 49H14V54Z', sun),
    disc(9.4, 55.6, 1.3, white),
    solid('M24 56H33V60H24Z', dusk),
    pen('M22 46Q24 44 26 46V54', ink, 1.2),
    disc(24, 44, 1.6, ink),
    disc(16, 63, 4, ink),
    disc(16, 63, 1.6, sand),
    disc(56, 63, 4, ink),
    disc(56, 63, 1.6, sand),
    pen('M30 70H60M4 73H24', sand, 0.9),
  )
}

function talatNam() {
  const hat = (x, y, s = 1) => solid(`M${n(x - 5 * s)} ${y}L${x} ${n(y - 3.4 * s)}L${n(x + 5 * s)} ${y}Q${x} ${n(y + 1.2 * s)} ${n(x - 5 * s)} ${y}Z`, sand)
  const boat = (x, y, w) => flat(
    solid(`M${x} ${y}H${x + w}L${x + w + 4} ${y - 2}L${x + w + 1} ${y + 4}H${x + 3}L${x - 3} ${y - 2}Z`, ink),
    pen(`M${x} ${y + 0.6}H${x + w}`, brick, 0.8),
  )
  return flat(
    skyPrint(61, 13, 8, 'M0 9H20M6 12H26M40 26H54'),
    gulls(30, 12, 0.75),
    // palms and stilt houses along the khlong
    pen('M8 44Q6 30 10 18M66 42Q70 28 68 16', ink, 1.4),
    solid('M10 18Q2 16 0 22Q6 18 10 18ZM10 18Q16 12 22 16Q14 16 10 18ZM10 18Q8 10 2 10Q8 14 10 18ZM10 18Q18 20 20 26Q14 20 10 18ZM68 16Q60 12 56 16Q62 15 68 16ZM68 16Q74 10 76 12V14Q72 14 68 16ZM68 16Q66 8 60 8Q66 12 68 16ZM68 16Q76 20 76 24Q72 19 68 16Z', accent),
    solid('M14 42V32H32V42ZM40 42V30H58V42Z', brick),
    solid('M12 33 23 25 34 33ZM38 31 49 23 60 31Z', ink),
    solid(windows(2, 17, 35, 8, 4, 4) + windows(2, 43, 34, 8, 4, 5), sand),
    pen('M15 42V48M31 42V48M41 42V48M57 42V48M23 42V48M49 42V48', ink, 1),
    solid('M0 46H76V48H0Z', dusk),
    water(48),
    // the boats heaped with fruit, their hatted vendors
    boat(40, 54, 28),
    solid(`${circle(48, 52, 2)}${circle(52, 51.4, 2.2)}${circle(56, 52.2, 1.8)}`, sun),
    solid(`${circle(60, 52.4, 1.6)}${circle(63, 52.6, 1.4)}`, brick),
    solid('M42 54V49Q42 47 44 47Q46 47 46 49V54Z', white),
    hat(44, 47, 0.8),
    boat(6, 68, 44),
    solid(`${circle(16, 65.6, 2.6)}${circle(21, 65, 2.8)}${circle(26, 65.8, 2.4)}${circle(18.6, 62, 2.2)}${circle(23.4, 61.8, 2.2)}`, sun),
    solid(`${circle(32, 66, 2.2)}${circle(36, 66.2, 2)}${circle(34, 62.6, 1.8)}`, brick),
    solid(`${circle(40, 66.4, 1.8)}${circle(43, 66.6, 1.6)}`, accent),
    solid('M8 68V61Q8 58 11 58Q14 58 14 61V68Z', white),
    solid('M10 58.6Q11 56.4 12 58.6Z', ink),
    hat(11, 57.6, 1.2),
    pen('M14 64 30 58', ink, 0.9),
    pen('M30 74H60M4 75H20', sky, 1),
  )
}

/** Bangkok's plate: Wat Arun's great prang and its satellites over the river. */
function watArunPlate() {
  const prang = (cx, base, w, h, k) => {
    const { d, at } = prangShape(cx, base, w, h)
    return [
      line(d),
      line(repeat(k, (i) => { const t = (i + 1) / (k + 1), y = n(base - h * t); return `M${n(cx - at(t))} ${y}H${n(cx + at(t))}` }), 1.1),
    ]
  }
  return [
    ...prang(100, 84, 22, 78, 9),
    line(opening(94, 84, 12, 14) + 'M100 6V1.5M97 3.5V6M103 3.5V6', 1.3),
    ...prang(40, 94, 9, 40, 4),
    ...prang(160, 94, 9, 40, 4),
    line(opening(37, 94, 6, 9) + opening(157, 94, 6, 9), 1.2),
    // the stepped terraces and their stairs
    line('M66 84H134M58 94H142V84M58 94V84M48 104H152M48 104V94M152 104V94'),
    line(row(9, 62, 9.5, (x) => `M${x} 94v-10`) + row(11, 52, 9.6, (x) => `M${x} 104v-10`), 1.05),
    line('M92 104V84M108 104V84M92 89H108M92 94H108M92 99H108', 1.2),
    line('M14 104H186M26 94V104M174 94V104M18 94H54M146 94H182', 1.4),
    line('M2 106H198', 1.6),
    river(114),
  ]
}

// Dubai • the Burj Khalifa over its fountain, an abra under the wind towers, camels on the dunes.
/** The Burj Khalifa's setbacks: left and right edges stepping in at different heights, the spire above. */
function burjOutline(cx, base, top, w) {
  const h = base - top
  const left = [[1, 0.2], [0.82, 0.4], [0.64, 0.56], [0.48, 0.7], [0.32, 0.8], [0.2, 0.88]]
  const right = [[1, 0.14], [0.86, 0.32], [0.68, 0.5], [0.5, 0.64], [0.36, 0.76], [0.22, 0.86]]
  const pts = [[cx - w, base]]
  left.forEach(([k, t], i) => { pts.push([cx - w * k, base - h * t]); if (left[i + 1]) pts.push([cx - w * left[i + 1][0], base - h * t]) })
  pts.push([cx - w * 0.12, base - h * 0.94], [cx, top], [cx + w * 0.12, base - h * 0.94])
  for (let i = right.length - 1; i >= 0; i--) { const [k, t] = right[i]; pts.push([cx + w * k, base - h * t]); pts.push([cx + w * (right[i - 1] ? right[i - 1][0] : 1), base - h * t]) }
  pts.push([cx + w, base])
  return poly(pts) + 'Z'
}
function burjKhalifa() {
  const tower = burjOutline(38, 58, 2, 9)
  return flat(
    skyPrint(15, 17, 9, 'M0 30H12M40 8H62M48 11H70'),
    gulls(52, 20, 0.75),
    // the towers of Downtown, low beside it
    solid('M0 58V40H6V36H11V58ZM13 58V44H19V58ZM22 58V36H27V58ZM49 58V38H55V58ZM58 58V30H64V58ZM66 58V42H76V58Z', dusk),
    pen('M2 40v16M24.5 39v17M60.5 33v23M51 41v15M69 45v11', sky, 0.6),
    solid(tower, white),
    pen('M38 6V58M35 16V58M41 12V58', sky, 0.6),
    pen(tower, ink, 0.7),
    // the lake, the fountain's plumes and the palms on its edge
    water(58),
    pen('M14 58V44M20 58V40M26 58V46M50 58V46M56 58V40M62 58V44', white, 1.4),
    pen('M14 44Q12 48 11 54M14 44Q16 48 17 54M20 40Q18 46 17 54M20 40Q22 46 23 54M56 40Q54 46 53 54M56 40Q58 46 59 54M62 44Q60 48 59 54M62 44Q64 48 65 54', white, 0.6),
    pen('M10 58h20M46 58h20', white, 1),
    pen('M30 62h16M33 65h10M36 68h4', sun, 1.2),
    // the promenade's edge
    solid('M0 71H76V76H0Z', sand),
    pen('M0 71H76', ink, 0.8),
    pen(row(13, 3, 6, (x) => `M${x} 71v-3`), ink, 0.8),
    pen('M0 68.4H76', ink, 0.5),
  )
}

function abra() {
  const windTower = (x, y, w, h) => flat(
    solid(box(x, y, w, h), sand),
    solid(box(x + w * 0.22, y + 1.6, w * 0.18, h * 0.5) + box(x + w * 0.6, y + 1.6, w * 0.18, h * 0.5)),
    solid(box(x - 0.6, y - 1, w + 1.2, 1.4), white),
    pen(`M${x} ${y}V${y + h}M${x + w} ${y}V${y + h}`, ink, 0.6),
  )
  return flat(
    skyPrint(60, 14, 9, 'M0 9H20M6 12H28M40 30H54'),
    gulls(24, 12, 0.75),
    // the old quarter: coral-stone houses and their wind towers
    windTower(8, 18, 9, 14),
    windTower(40, 14, 10, 16),
    windTower(62, 22, 8, 12),
    solid('M0 46V30H22V46ZM20 46V32H56V46ZM54 46V34H76V46Z', sand),
    pen('M0 30H22M20 32H56M54 34H76', white, 1),
    solid(windows(3, 2.5, 34, 6.6, 2.2, 4) + windows(5, 23, 36, 6.8, 2.2, 4) + windows(3, 57, 38, 6.4, 2.2, 4)),
    solid(arch(32, 46, 5, 8)),
    solid('M0 46H76V48H0Z', brick),
    // the creek and an abra crossing, its canopy over the benches
    water(48),
    pen('M4 52H22M48 51H64', sand, 1),
    solid('M6 64H62Q66 64 70 60L68 66Q66 69 60 69H12Q8 69 6 64Z', brick),
    pen('M8 66H64', sand, 0.9),
    solid('M14 64V61H58V64Z', sand),
    solid(row(7, 17, 6, (x) => circle(x, 59, 1.3))),
    solid('M10 54.6H60V56.2H10Z', white),
    pen('M10 54.6H60V56.2H10Z', ink, 0.6),
    pen('M12 56.2V64M24 56.2V64M36 56.2V64M48 56.2V64M58 56.2V64', ink, 0.8),
    pen('M66 62V54M64 54.6h4', ink, 1),
    disc(66, 52.6, 1.3, ink),
    pen('M14 72H42M50 71H66', sun, 1.1),
  )
}

/** A camel walking left, feet on the line y. */
function camel(x, y, s = 1, color = ink) {
  return place(x, y, flat(
    solid('M3 0 3.4-6Q2-6.6 1.4-8L-2-10.8-4.2-11.2-4.2-12.6-1.6-13.4Q1.4-12 4-10.4Q6-15.2 9-14.8Q11.8-14.2 13-10.4Q15.4-10 15.2-7L14.8-6 14.2 0H13.2L12.6-5.4Q8.6-4.6 5.4-5.4L4.4 0Z', color),
    pen('M5.4-5.4 6.4 0M12.6-5.4 11.6 0M15-8.6Q16.4-7 15.8-4.6', color, 0.8),
  ), s)
}
function dunes() {
  return flat(
    solid('M0 0H76V76H0Z', sky),
    disc(52, 30, 13),
    pen('M2 12H24M8 15H30M58 10H76', white, 0.85),
    gulls(18, 24, 0.7),
    // three ranges of dunes, their crests catching the light
    solid('M0 44Q14 36 28 42Q44 30 60 38Q68 34 76 36V76H0Z', dusk),
    solid('M0 56Q18 42 36 50Q50 44 60 46Q70 42 76 44V76H0Z', brick),
    pen('M0 56Q18 42 36 50M60 46Q70 42 76 44', sun, 0.9),
    solid('M0 76V64Q22 54 44 62Q60 66 76 58V76Z', sand),
    pen('M0 64Q22 54 44 62Q60 66 76 58', white, 1),
    pen('M8 70Q18 66 28 69M46 70Q56 71 64 68', brick, 0.8),
    // the caravan on the middle crest
    camel(12, 48.6, 0.72),
    camel(25, 48.4, 0.72),
    camel(40, 48.6, 0.62),
    disc(10.2, 37.6, 1.1, ink),
    pen('M10.4 38.6 10.6 41.4', ink, 1.2),
    pen('M8 50.8H48', ink, 0.6),
  )
}

/** Dubai's plate: the Burj Khalifa's stepped needle over Downtown, on the lake's edge. */
function burjPlate() {
  const c = 100
  const tiers = [[14, 96], [12, 80], [10, 66], [8.2, 54], [6.6, 44], [5, 36], [3.4, 28], [2.2, 21]]
  /** A tower of Downtown: a shaft of half-width w up to top, its crown, two mullions. */
  const tower = (x, w, top, crown) => [
    line(sym(`M${x - w} 114V${top}${crown}`, x), 1.4),
    line(sym(`M${n(x - w / 2.6)} ${top + 6}V110`, x), 1.05),
  ]
  return [
    // the Burj: setbacks stepping in evenly either side, the needle above
    line(stepped(c, 114, tiers, [[1.2, 21], [0, 2]]), 1.6),
    // the core and the wings, rising from the podium to their setbacks
    line(sym(`M${c - 3.4} 36V112M${c - 8.2} 66V112`, c), 1.05),
    // Downtown either side, lower and plainer
    ...tower(20, 9, 96, `H20`),
    ...tower(42, 8, 82, `H37V77H42`),
    ...tower(62, 6, 66, `Q56 58 62 58`),
    ...tower(138, 6, 60, `L138 46`),
    ...tower(156, 5, 74, `L156 64`),
    ...tower(180, 9, 88, `H175V83H180`),
    line('M2 114H198', 1.6),
    river(120),
  ]
}

// Cairo • the pyramids and the Sphinx at Giza, a felucca on the Nile, lanterns in Khan el-Khalili.
/** The Sphinx lying with its paws forward (to the left), its base on y. */
function sphinx(x, y, s = 1) {
  return place(x, y, flat(
    solid('M-9 0H32V-5Q31-9 25-9.6H13L11.6-11Q11.8-17 8-18.6Q4-19 2.6-16L1.4-11.6Q0.8-9 2-7H-6Q-9-7-9-4Z', brick),
    pen('M2.6-16H9.4M3-14H9M8-18.6V-11M1.4-11.6Q4-10 6.4-7.4M-9-2H2M18-9.6Q22-6 21 0M25-9.6Q30-8 32-5', sand, 0.7),
    pen('M-9 0H32V-5Q31-9 25-9.6H13L11.6-11Q11.8-17 8-18.6Q4-19 2.6-16L1.4-11.6Q0.8-9 2-7H-6Q-9-7-9-4Z', ink, 0.6),
  ), s)
}
function giza() {
  const pyramid = (cx, base, hw, h, lit = sand, shade = brick) => flat(
    solid(`M${cx - hw} ${base}L${cx} ${base - h}L${n(cx + hw * 0.2)} ${base}Z`, lit),
    solid(`M${cx} ${base - h}L${cx + hw} ${base}H${n(cx + hw * 0.2)}Z`, shade),
    pen(repeat(5, (i) => { const t = (i + 1) / 6; return `M${n(cx + hw * 0.2 * t)} ${n(base - h + h * t)}L${n(cx + hw * t)} ${n(base - h + h * t)}` }), sand, 0.5),
  )
  return flat(
    skyPrint(62, 14, 9, 'M0 9H22M6 12H28M44 30H58'),
    gulls(30, 8, 0.75),
    solid('M0 52 20 50 46 51 76 49V76H0Z', dusk),
    pyramid(56, 52, 15, 21),
    pyramid(36, 52, 22, 31),
    solid('M33.6 24 36 21 38.4 24 37.6 25Z', white),
    pyramid(14, 54, 13, 18),
    solid('M0 54Q30 50 76 54V76H0Z', sand),
    pen('M0 54Q30 50 76 54', white, 1),
    sphinx(36, 66, 0.95),
    // palms at the edge of the plateau
    pen('M68 72V56M4 74V60', ink, 1.2),
    solid('M68 56Q62 54 60 58Q64 55 68 56ZM68 56Q74 52 76 56Q72 54 68 56ZM68 56Q67 51 63 50Q67 52 68 56ZM68 56Q72 58 73 62Q71 58 68 56ZM4 60Q-2 58-3 62Q1 59 4 60ZM4 60Q10 56 12 60Q8 58 4 60ZM4 60Q3 55-1 54Q3 56 4 60Z', accent),
    pen('M12 70H28M44 72H62M20 74H34', brick, 0.9),
  )
}

function nile() {
  return flat(
    skyPrint(22, 34, 12, 'M36 8H58M44 11H66M0 16H14'),
    gulls(50, 22, 0.75),
    // the far bank: domes and minarets of the old city
    solid('M0 46V40H8Q8 35 12 35Q16 35 16 40H22V46ZM40 46V38H46Q46 32 51 32Q56 32 56 38H62V46ZM62 46V42H76V46ZM22 46V43H40V46Z', dusk),
    pen('M28 43V24M66 42V26M5 40V30', dusk, 1.6),
    solid('M26.8 26 28 21.6 29.2 26ZM64.8 28 66 23.6 67.2 28ZM3.8 32 5 27.6 6.2 32Z', dusk),
    pen('M26.6 32H29.4M64.6 34H67.4M3.6 35H6.4', dusk, 1),
    water(46),
    pen('M14 50H30M17 53H27M20 56H24', sun, 1.3),
    // the felucca: a long yard, the white lateen sail
    solid('M54 10 22 60H52Z', white),
    pen('M54 10 22 60H52Z', ink, 0.8),
    pen('M47 21 38 60M41 31 31 60M50 16 46 60', sand, 0.7),
    pen('M56 7 19 63', ink, 1.3),
    pen('M44 66V30', ink, 1.1),
    solid('M14 62H64Q60 70 52 70H24Q16 70 14 62Z', brick),
    pen('M16 64.6H62', sand, 0.9),
    solid(row(2, 30, 10, (x) => circle(x, 60.4, 1.4))),
    pen('M18 73H44M50 72H64', sun, 1),
  )
}

function khanElKhalili() {
  /** A brass fanous: ring, domed cap, coloured panes in their frame, the pointed foot. */
  const fanous = (x, y, h, glass) => flat(
    pen(`M${x} 0V${y}`, ink, 0.6),
    pen(circle(x, y + 0.8, 0.8), sun, 0.6),
    solid(`M${x - 2.2} ${y + 4}Q${x} ${y + 0.6} ${x + 2.2} ${y + 4}Z`, sun),
    solid(box(x - 3, y + 4, 6, 1.2), sun),
    solid(`M${x - 2.6} ${y + 5.2}H${x + 2.6}L${x + 3.2} ${n(y + 5.2 + h)}H${x - 3.2}Z`, glass),
    pen(`M${x - 0.9} ${y + 5.2}L${x - 1.1} ${n(y + 5.2 + h)}M${x + 0.9} ${y + 5.2}L${x + 1.1} ${n(y + 5.2 + h)}`, sun, 0.5),
    pen(`M${x - 2.6} ${y + 5.2}H${x + 2.6}L${x + 3.2} ${n(y + 5.2 + h)}H${x - 3.2}Z`, ink, 0.5),
    solid(box(x - 3.6, n(y + 5.2 + h), 7.2, 1.2) + `M${x - 2.6} ${n(y + 6.4 + h)}L${x} ${n(y + 10 + h)}L${x + 2.6} ${n(y + 6.4 + h)}Z`, sun),
  )
  return flat(
    solid('M0 0H76V76H0Z', sky),
    disc(54, 22, 7),
    pen('M40 12H58M46 15H64', white, 0.8),
    // through the gate: a minaret over the street
    pen('M34 50V16', dusk, 3.4),
    solid('M31.6 24H36.4V26H31.6ZM32.4 16 34 10 35.6 16Z', dusk),
    solid('M18 50V36H30V50ZM40 50V32H56V50Z', dusk),
    // the gate's pointed arch in striped stone
    solid('M0 0H76V76H62V36Q62 14 38 8Q14 14 14 36V76H0Z', sand),
    pen('M14 36Q14 14 38 8Q62 14 62 36', brick, 2.6),
    pen('M10 34Q11 10 38 3M66 34Q65 10 38 3', brick, 1.2),
    pen('M0 46H14M62 46H76M0 58H14M62 58H76', brick, 2),
    // mashrabiya screens either side
    solid(box(2, 14, 9, 14) + box(65, 14, 9, 14), brick),
    pen(repeat(5, (i) => `M2 ${16 + i * 2.6}h9M65 ${16 + i * 2.6}h9`) + 'M4.2 14v14M6.5 14v14M8.8 14v14M67.2 14v14M69.5 14v14M71.8 14v14', ink, 0.5),
    // the lanterns hung across the street
    fanous(24, 18, 6, brick),
    fanous(32, 26, 7, accent),
    fanous(42, 16, 6, white),
    fanous(51, 24, 7, brick),
    // brass plates and the stall
    solid('M14 56H62V76H14Z'),
    solid(`${circle(20, 62, 3.4)}${circle(28, 61, 3)}${circle(36, 62.4, 3.6)}${circle(46, 61, 3.2)}${circle(55, 62, 3.4)}`, sun),
    pen(`${circle(20, 62, 2)}${circle(36, 62.4, 2.2)}${circle(55, 62, 2)}`, brick, 0.6),
    solid('M14 68H62V71H14Z', brick),
    pen('M18 73H40M46 74H58', sand, 0.9),
  )
}

/** Cairo's plate: the three pyramids of Giza on one level desert, Khafre's cap still cased. */
function gizaPlate() {
  const desert = 110
  // [centre, half-base, height]: Menkaure, Khafre, Khufu, all at the true slope of about 52 degrees
  const menkaure = [30, 26, 33], khafre = [98, 56, 71], khufu = [154, 40, 51]
  const tri = ([cx, w, h]) => [[cx - w, desert], [cx, desert - h], [cx + w, desert]]
  /** A pyramid's lit edge, its far edge, the arris between its faces and the shaded face hatched; front hides it. */
  const pyramid = (p, front = [], cap = 0) => {
    const [cx, w, h] = p, top = [cx, desert - h], foot = [n(cx + w * 0.3), desert]
    const hatch = []
    for (let y = desert - h + 6 + cap * h; y < desert - 1; y += 5.4) {
      const t = (y - (desert - h)) / h
      hatch.push(unhidden([n(cx + w * 0.3 * t + 1.6), n(y)], null, [n(cx + w * t - 1.6), n(y)], front))
    }
    return [
      line(unhidden([cx - w, desert], null, top, front) + unhidden(top, null, [cx + w, desert], front), 1.75),
      line(unhidden(top, null, foot, front), 1.4),
      line(hatch.join(''), 1.05),
    ]
  }
  const [kx, kw, kh] = khafre, capY = desert - kh * 0.78
  return [
    ...pyramid(menkaure, [tri(khafre)]),
    ...pyramid(khufu, [tri(khafre)]),
    ...pyramid(khafre, [], 0.24),
    // the casing left on Khafre's top
    line(`M${n(kx - kw * 0.22)} ${n(capY)}L${n(kx + kw * 0.22)} ${n(capY)}`, 1.2),
    // the desert, level to the horizon, a few drifts in it
    line(`M2 ${desert}H198`, 1.6),
    line('M22 118H82M112 118H178M46 126H96M120 126H158M78 134H124', 1.2),
  ]
}

// Marrakech • the Koutoubia minaret over the palms, the spice souk, a medersa courtyard.
/** A Moroccan minaret: a square shaft, panels of blind arches, merlons, the lantern and its three gilded balls. */
function minaret(x, base, w, h, wall = brick, panel = sand) {
  const top = base - h
  return flat(
    solid(box(x, top, w, h), wall),
    pen(`M${n(x + w * 0.2)} ${n(top + h * 0.12)}h${n(w * 0.6)}v${n(h * 0.26)}h${n(-w * 0.6)}ZM${n(x + w * 0.2)} ${n(top + h * 0.48)}h${n(w * 0.6)}v${n(h * 0.24)}h${n(-w * 0.6)}Z`, panel, 0.8),
    solid(arch(n(x + w * 0.32), n(top + h * 0.34), n(w * 0.14), n(h * 0.14)) + arch(n(x + w * 0.54), n(top + h * 0.34), n(w * 0.14), n(h * 0.14)) + arch(n(x + w * 0.4), n(top + h * 0.68), n(w * 0.2), n(h * 0.16))),
    pen(`M${n(x + w * 0.3)} ${n(top + h * 0.82)}l${n(w * 0.2)} ${n(-h * 0.04)} ${n(w * 0.2)} ${n(h * 0.04)}`, panel, 0.8),
    solid(box(x, top - 1.4, w, 1.4), accent),
    solid(row(4, n(x + 0.2), n((w - 1.8) / 3), (a) => `M${a} ${n(top - 1.4)}v-2l0.7-0.8 0.7 0.8v2Z`), wall),
    solid(box(x + w * 0.3, top - 9, w * 0.4, 8), wall),
    solid(box(x + w * 0.3, top - 9.6, w * 0.4, 1), accent),
    solid(`M${n(x + w * 0.3)} ${n(top - 9.6)}Q${n(x + w / 2)} ${n(top - 13.4)} ${n(x + w * 0.7)} ${n(top - 9.6)}Z`, accent),
    solid(arch(n(x + w * 0.44), n(top - 2.4), n(w * 0.12), 4)),
    pen(`M${n(x + w / 2)} ${n(top - 12.6)}V${n(top - 21)}`, ink, 0.7),
    disc(n(x + w / 2), n(top - 14.4), 1.2, sun),
    disc(n(x + w / 2), n(top - 16.8), 1, sun),
    disc(n(x + w / 2), n(top - 18.8), 0.8, sun),
  )
}
function koutoubia() {
  const palm = (x, y, s) => place(x, y, flat(
    pen('M0 0Q1-10-1-20', ink, 1.3),
    solid('M-1-20Q-8-22-11-17Q-6-20-1-20ZM-1-20Q6-23 10-19Q5-21-1-20ZM-1-20Q-2-26-7-27Q-3-24-1-20ZM-1-20Q5-18 7-13Q4-17-1-20ZM-1-20Q-6-17-8-12Q-5-17-1-20Z', accent),
  ), s)
  return flat(
    skyPrint(60, 15, 9, 'M0 9H20M6 12H26M46 32H62'),
    gulls(6, 22, 0.75),
    // the snow on the Atlas
    solid('M0 48 12 38 20 42 32 30 44 40 56 32 68 40 76 36V56H0Z', dusk),
    solid('M28.6 33.4 32 30 35.4 33.6 33 33 31 34.4ZM52.6 34.6 56 32 59.4 34.8 57 34.2 55 35.4ZM9.6 40 12 38 14.6 40 12.6 39.6Z', white),
    minaret(30, 62, 15, 40),
    solid('M45 62V50H70V62Z', sand),
    solid('M44 50 46 46H69L71 50Z', accent),
    solid(arch(50, 62, 4, 6) + arch(56.6, 62, 4, 6) + arch(63.2, 62, 4, 6)),
    palm(10, 66, 1.1),
    palm(20, 68, 0.85),
    palm(66, 68, 1),
    solid('M0 62H76V76H0Z', brick),
    pen('M0 62H76', ink, 1),
    pen('M6 66H30M40 68H70M14 71H34', sand, 0.9),
  )
}

function souk() {
  const cone = (x, y, w, h, c) => flat(
    solid(`M${x - w} ${y}L${x} ${y - h}L${x + w} ${y}Z`, c),
    solid(`M${x - w - 1.6} ${y}H${x + w + 1.6}L${x + w} ${y + 3}H${x - w}Z`, white),
    pen(`M${x - w - 1.6} ${y}H${x + w + 1.6}L${x + w} ${y + 3}H${x - w}Z`, ink, 0.6),
  )
  const babouche = (x, y, c) => solid(`M${x} ${y}h2.6v6.4q0 1.8-1.3 1.8t-1.3-1.8ZM${x + 3.4} ${y}h2.6v6.4q0 1.8-1.3 1.8t-1.3-1.8Z`, c)
  return flat(
    solid('M0 0H76V76H0Z', sand),
    // the striped awning and the dark of the shop
    solid('M0 0H76V12H0Z', ink),
    solid(row(10, 0, 8, (x) => `M${x} 12h4v5q-2 1.4-4 0Z`), sun),
    solid(row(9, 4, 8, (x) => `M${x} 12h4v5q-2 1.4-4 0Z`), white),
    solid('M0 17H76V48H0Z', ink),
    // a carpet hung on the left
    solid(box(4, 20, 22, 30), brick),
    pen('M6 22H24V48H6Z', sun, 0.8),
    solid('M15 26 20 34 15 42 10 34Z', ink),
    solid('M15 30 17.6 34 15 38 12.4 34Z', sun),
    pen('M8 24l2 2M20 24l2 2M8 44l2-2M20 44l2-2', sun, 0.8),
    pen(row(6, 5, 4, (x) => `M${x} 50v2.6`), sun, 0.8),
    // babouches in rows on the right
    babouche(32, 21, sun), babouche(40, 21, brick), babouche(48, 21, white), babouche(56, 21, accent), babouche(64, 21, sun),
    babouche(32, 32, white), babouche(40, 32, accent), babouche(48, 32, sun), babouche(56, 32, brick), babouche(64, 32, white),
    pen('M30 20.6H72M30 31.6H72', sand, 0.7),
    // the spice table and its cones
    solid('M0 52H76V76H0Z', brick),
    solid('M0 52H76V55H0Z', sand),
    pen('M0 52H76', ink, 0.8),
    cone(10, 66, 6, 12, sun),
    cone(26, 66, 6, 10, brick),
    cone(42, 66, 6, 13, accent),
    cone(58, 66, 6, 11, sun),
    cone(70, 68, 4, 7, white),
    pen('M0 72H76', ink, 0.6),
    pen('M4 74H30M40 74H70', sand, 0.8),
  )
}

function medersa() {
  const zellige = (y) => flat(
    solid(box(0, y, 76, 8), white),
    solid(row(13, 0, 6, (x) => `M${n(x + 3)} ${y + 0.6}l2.6 3.4-2.6 3.4-2.6-3.4Z`), accent),
    solid(row(13, 0, 6, (x) => circle(n(x + 3), y + 4, 0.9)), sun),
    solid(row(13, 3, 6, (x) => `M${x} ${y + 2.4}l1.4 1.6-1.4 1.6-1.4-1.6Z`), brick),
    pen(`M0 ${y}H76M0 ${y + 8}H76`, ink, 0.7),
  )
  return flat(
    solid('M0 0H76V76H0Z', sky),
    pen('M4 6H24M50 4H70', white, 0.8),
    // the cedar eave and its green tiles
    solid('M0 10H76V16H0Z', accent),
    pen(row(25, 1.5, 3, (x) => `M${x} 10.6v5`), ink, 0.5),
    solid('M0 16H76V20H0Z', brick),
    pen(row(19, 2, 4, (x) => `M${x} 16v4`), ink, 0.6),
    // carved stucco round the great arch
    solid('M0 20H76V58H0Z', white),
    solid('M18 58V36Q18 22 38 22Q58 22 58 36V58Z', sand),
    pen('M18 58V36Q18 22 38 22Q58 22 58 36V58', brick, 0.8),
    pen(repeat(5, (i) => `M${20 + i * 2.4} 56V${36 + i * 0.4}`) + repeat(5, (i) => `M${56 - i * 2.4} 56V${36 + i * 0.4}`), brick, 0.5),
    solid('M24 58V40Q24 30 33 28Q38 24 43 28Q52 30 52 40V58Z'),
    pen('M24 40Q24 30 33 28Q38 24 43 28Q52 30 52 40', sun, 1),
    pen('M30 32q2-2 4 0t4 0 4 0 4 0', sand, 0.6),
    solid(arch(4, 50, 8, 16) + arch(64, 50, 8, 16)),
    pen(`M3 34Q8 28 13 34M63 34Q68 28 73 34`, brick, 0.9),
    zellige(50),
    // the pool and its reflection
    solid('M0 58H76V62H0Z', sand),
    solid('M6 62H70V72H6Z', accent),
    pen('M6 62H70V72H6Z', ink, 0.8),
    pen('M26 64H50M30 67H46M34 70H42', sky, 1),
    solid('M0 72H76V76H0Z', sand),
    pen('M0 74H76', brick, 0.8),
  )
}

/** Marrakech's plate: the Koutoubia minaret among palms. */
function koutoubiaPlate() {
  const palm = (x, y, h, lean) => [
    line(`M${x} ${y}Q${x + lean} ${y - h / 2} ${x + lean * 0.4} ${y - h}`, 1.5),
    line(`M${x + lean * 0.4} ${y - h}q-12-4-17 4M${x + lean * 0.4} ${y - h}q12-5 17 3M${x + lean * 0.4} ${y - h}q-3-9-10-10M${x + lean * 0.4} ${y - h}q8 3 10 11M${x + lean * 0.4} ${y - h}q-8 2-11 10`, 1.25),
  ]
  return [
    // the shaft, its panels of interlaced arches
    line('M84 120V42H116V120'),
    line('M84 42V37H116V42M84 37V32H90V37M94.7 37V32H105.3V37M110 37V32H116V37', 1.4),
    line(rect(90, 48, 20, 20) + rect(90, 76, 20, 18), 1.2),
    line(pointed(93, 66, 6, 13) + pointed(101, 66, 6, 13) + pointed(94, 92, 12, 13) + opening(96, 116, 8, 12), 1.1),
    line('M90 102l5-3 5 3 5-3 5 3', 1.05),
    // the lantern, its dome and the three gilded balls
    line('M93 32V20H107V32M92 20H108M93 20Q100 13 107 20', 1.4),
    line(opening(97.5, 30, 5, 7), 1.1),
    line('M100 16V3' + circle(100, 13, 1.7) + circle(100, 9, 1.4) + circle(100, 5.6, 1.1), 1.15),
    // the prayer hall beside it, low and long
    line('M116 120V96H182V120M114 96H184', 1.5),
    line(openings(6, 122, 120, 10, 6, 12, pointed), 1.15),
    ...palm(40, 120, 60, -6),
    ...palm(62, 120, 42, 4),
    ...palm(168, 96, 46, 6),
    ground(120),
  ]
}

// Sydney • the Opera House with the bridge behind, the Coathanger and a ferry, Icebergs pool at Bondi.
/** One of the Opera House's sails: from its back foot (bx) up to the tip, down to its front foot (fx). */
function sail(bx, fx, base, tipX, tipY) {
  return `M${bx} ${base}Q${n(bx + (tipX - bx) * 0.15)} ${n(tipY + (base - tipY) * 0.25)} ${tipX} ${tipY}Q${n(fx + (tipX - fx) * 0.15)} ${n(base - (base - tipY) * 0.45)} ${fx} ${base}Z`
}
function operaHouse() {
  const shells = [
    [12, 30, 50, 26, 28], [22, 40, 50, 36, 22], [32, 48, 50, 44, 30], [46, 60, 50, 56, 34], [54, 66, 50, 64, 38],
  ]
  return flat(
    skyPrint(60, 14, 8, 'M0 9H20M6 12H28M40 24H56'),
    gulls(36, 10, 0.75),
    // the bridge behind
    pen('M-8 46Q8 18 26 46', dusk, 2.6),
    pen('M-6 46Q8 26 24 46M-4 38V46M2 31V46M8 29V46M14 31V46M20 38V46', dusk, 0.8),
    solid('M24 46V36H30V46Z', dusk),
    // the shells on their podium
    ...shells.map(([bx, fx, base, tx, ty]) => flat(
      solid(sail(bx, fx, base, tx, ty), white),
      pen(sail(bx, fx, base, tx, ty), ink, 0.7),
      pen(`M${n((bx + tx) / 2 + 1)} ${n((base + ty) / 2)}Q${n(tx - 2)} ${n(ty + 8)} ${n(tx - 1)} ${n(ty + 2)}`, sand, 0.6),
    )).flat(),
    solid('M18 50H34V46H18ZM50 50H64V47H50Z', ink),
    solid('M4 50H72V56H4Z', sand),
    pen('M4 50H72M4 53H72', brick, 0.8),
    solid('M2 56H74V58H2Z', ink),
    water(58),
    pen('M14 61H30M44 61H60M20 64H28', white, 0.9),
    // a ferry heading out
    solid('M48 68H70L67 72H51Z', accent),
    solid('M52 68V65H66L68 68Z', sun),
    pen('M54 65V62', ink, 1),
    pen('M8 70H34M50 74H66', sun, 1),
  )
}

function coathanger() {
  const hangers = repeat(11, (i) => {
    const t = (i + 3) / 16
    const [x, y] = quad([8, 54], [38, -2], [68, 54], t)
    return `M${x} ${y}V40`
  })
  return flat(
    skyPrint(17, 14, 8, 'M30 8H52M38 11H60M58 26H76'),
    gulls(48, 18, 0.75),
    solid('M0 52 18 48 40 50 76 46V60H0Z', dusk),
    // the arch: two chords and the trusswork between them
    pen('M8 54Q38 -2 68 54', ink, 2.6),
    pen('M11 54Q38 10 65 54', ink, 1.6),
    pen(repeat(12, (i) => {
      const a = quad([8, 54], [38, -2], [68, 54], (i + 1) / 13), b = quad([11, 54], [38, 10], [65, 54], (i + 1.5) / 13)
      return `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`
    }), ink, 0.7),
    pen(hangers, ink, 0.7),
    // the deck through it and the granite pylons
    solid('M0 39H76V42H0Z'),
    pen('M0 39.6H76', sand, 0.7),
    solid('M2 56V24H12V56ZM64 56V24H74V56Z', sand),
    solid('M1.4 24H12.6V21H1.4ZM63.4 24H74.6V21H63.4Z', brick),
    solid(arch(4.6, 52, 4.8, 10) + arch(66.6, 52, 4.8, 10) + box(5, 28, 4, 4) + box(67, 28, 4, 4)),
    pen('M2 34H12M64 34H74', brick, 1),
    water(56),
    // a ferry, green and gold
    solid('M18 67H52L49 71H21Z', accent),
    solid('M22 67V63H48L50 67Z', sun),
    solid(windows(5, 24, 64, 4.6, 2.4, 1.8)),
    pen('M34 63V59', ink, 1.1),
    pen('M20 73H48M56 62H70', sand, 1),
  )
}

function bondi() {
  return flat(
    skyPrint(58, 13, 8, 'M0 9H20M6 12H28M36 22H50'),
    gulls(30, 10, 0.75),
    // the headland and the Icebergs clubhouse
    solid('M0 48V30Q6 24 14 26L24 34V48Z', accent),
    solid('M2 30V22H18V30Z', white),
    solid('M1 22 3 19H17L19 22Z', brick),
    solid(windows(4, 3.6, 24.4, 3.6, 2, 3), ink),
    // the sea, the surf and a surfer on the wave
    solid('M0 34H76V62H0Z', accent),
    pen('M30 38h16M52 37h18M36 42h10M58 43h12', sky, 0.9),
    solid('M24 52Q40 40 54 48Q62 50 76 46V54H24Z', sky),
    pen('M24 52Q40 40 54 48Q62 50 76 46', white, 1.4),
    pen('M28 54Q42 50 56 54M44 57Q58 55 72 58', white, 1),
    pen('M44 47 49 44.6', sun, 1.6),
    pen('M46.4 44.8 46 41.2M46 41.2 44 43M46 41.2 48 42.6', ink, 1),
    disc(46, 39.6, 1, ink),
    // the ocean pool cut into the rocks
    solid('M0 62V46H26V62Z', ink),
    solid(box(2, 48, 22, 11), sky),
    pen('M2 51.6H24M2 55.2H24', white, 0.8),
    pen('M2 48H24V59H2Z', white, 0.8),
    // the beach
    solid('M26 62Q50 56 76 60V76H0V62Z', sand),
    pen('M26 62Q50 56 76 60', white, 1.3),
    pen('M8 68H22M36 70H60M18 73H30', brick, 0.9),
    solid('M58 66V64Q62 60 66 64V66Z', brick),
    pen('M62 66V70', ink, 0.8),
  )
}

/** Sydney's plate: the Opera House's shells, nested and pointing to the harbour, on their podium. */
function operaPlate() {
  const base = 94
  // [back foot, front foot, tip x, tip y], back to front within each group: the restaurant, the two halls
  const groups = [
    [[22, 46, 50, 66], [32, 54, 58, 76]],
    [[110, 152, 158, 42], [124, 162, 168, 56], [138, 172, 177, 68]],
    [[48, 98, 106, 26], [64, 110, 118, 40], [80, 120, 127, 54]],
  ]
  /** A shell's two edges as quadratics: the long back rising to the tip, the front falling under it. */
  const edges = ([bx, fx, tx, ty]) => [
    [[bx, base], [n(bx + (tx - bx) * 0.12), n(ty + (base - ty) * 0.08)], [tx, ty]],
    [[tx, ty], [n(fx + 0.5), n(ty + (base - ty) * 0.4)], [fx, base]],
  ]
  /** Its rib, from the middle of its foot towards the tip. */
  const rib = ([bx, fx, tx, ty]) => [[n((bx + fx) / 2 + 2), base], [n(bx + (tx - bx) * 0.42), n(ty + (base - ty) * 0.2)], [n(tx - 3), n(ty + 4)]]
  const shells = groups.flat()
  // each shell is hidden by the shells after it in this list
  const shapes = shells.map((s) => outline(edges(s)))
  const lines = [], ribs = []
  shells.forEach((s, i) => {
    const front = shapes.slice(i + 1)
    for (const [a, c, b] of edges(s)) lines.push(unhidden(a, c, b, front))
    const [a, c, b] = rib(s)
    ribs.push(unhidden(a, c, b, front))
  })
  return [
    line(lines.join('')),
    line(ribs.join(''), 1.1),
    // the podium and its broad stair, down to the harbour
    line(`M8 ${base}H192M8 ${base}V106M192 ${base}V106M8 ${base + 4}H192`, 1.6),
    line('M2 106H198', 1.6),
    river(112),
  ]
}

export const world10 = [
  {
    id: 'seoul',
    names: names('Seoul', 'Сеул', 'Сеул'),
    aliases: ['서울', 'séoul', 'seúl', 'seul', 'szöul', 'hanyang', 'hanseong'],
    latin: 'SEOUL',
    nation: 'HANGUK',
    value: '430',
    engraving: { width: 200, height: 140, layers: sungnyemun() },
    stamps: [
      stamp('GYEONGHOERU', names('Gyeonghoeru Pavilion', 'Павильон Кёнхверу', 'Павільйон Кьонхверу'), gyeonghoeru()),
      stamp('BUKCHON', names('Hanok roofs in Bukchon', 'Крыши ханоков в Пукчхоне', 'Дахи ханоків у Пукчхоні'), bukchon()),
      stamp('HANGANG', names('Rainbow fountain on the Han', 'Радужный фонтан на реке Ханган', 'Райдужний фонтан на річці Ханган'), hangang()),
    ],
  },
  {
    id: 'beijing',
    names: names('Beijing', 'Пекин', 'Пекін'),
    aliases: ['北京', 'peking', 'pékin', 'pekin', 'pechino', 'pekín', 'pequim', 'běijīng', 'бэйцзин'],
    latin: 'BEIJING',
    nation: 'ZHONGGUO',
    value: '¥1.20',
    engraving: { width: 200, height: 140, layers: qiniandian() },
    stamps: [
      stamp('TIANTAN', names('Temple of Heaven', 'Храм Неба', 'Храм Неба'), tiantan()),
      stamp('CHANGCHENG', names('The Great Wall', 'Великая Китайская стена', 'Великий Китайський мур'), changcheng()),
      stamp('HUTONG', names('A hutong gate', 'Ворота в хутуне', 'Брама в хутуні'), hutong()),
    ],
  },
  {
    id: 'shanghai',
    names: names('Shanghai', 'Шанхай', 'Шанхай'),
    aliases: ['上海', 'shanghaï', 'xangai', 'szanghaj', 'šanghaj', 'sciangai', 'şanghay'],
    latin: 'SHANGHAI',
    nation: 'ZHONGGUO',
    value: '¥1.20',
    engraving: { width: 200, height: 140, layers: lujiazui() },
    stamps: [
      stamp('PUDONG', names('Pudong across the Huangpu', 'Пудун за рекой Хуанпу', 'Пудун за річкою Хуанпу'), pudong()),
      stamp('WAITAN', names('The Bund', 'Набережная Вайтань', 'Набережна Вайтань'), waitan()),
      stamp('YUYUAN', names('Teahouse in Yu Garden', 'Чайный домик в саду Юйюань', 'Чайний будиночок у саду Юйюань'), yuyuan()),
    ],
  },
  {
    id: 'hong-kong',
    names: names('Hong Kong', 'Гонконг', 'Гонконг'),
    aliases: ['香港', 'hongkong', 'hong-kong', 'hk', 'xianggang', 'heung gong'],
    latin: 'HONG KONG',
    nation: 'ZHONGGUO',
    value: '$2.20',
    engraving: { width: 200, height: 140, layers: junkPlate() },
    stamps: [
      stamp('STAR FERRY', names('Star Ferry under the Peak', 'Паром «Стар Ферри» под Пиком', 'Пором «Стар Феррі» під Піком'), starFerry()),
      stamp('DING DING', names('Tram among the signs', 'Трамвай среди вывесок', 'Трамвай серед вивісок'), dingding()),
      stamp('DIM SUM', names('Dim sum by the moon window', 'Дим-самы у круглого окна', 'Дім-сами біля круглого вікна'), dimSum()),
    ],
  },
  {
    id: 'singapore',
    names: names('Singapore', 'Сингапур', 'Сінгапур'),
    aliases: ['singapura', 'singapour', 'singapur', 'cingapura', '新加坡', 'சிங்கப்பூர்'],
    latin: 'SINGAPURA',
    nation: 'SINGAPORE',
    value: '60¢',
    engraving: { width: 200, height: 140, layers: cavenaghPlate() },
    stamps: [
      stamp('ESPLANADE', names('Esplanade on Marina Bay', 'Эспланада на заливе Марина', 'Еспланада на затоці Марина'), esplanade()),
      stamp('SHOPHOUSES', names('Peranakan shophouses', 'Перанаканские шопхаусы', 'Перанаканські шопгауси'), shophouses()),
      stamp('LAU PA SAT', names('Satay at Lau Pa Sat', 'Сатай у рынка Лау Па Сат', 'Сатай біля ринку Лау Па Сат'), satay()),
    ],
  },
  {
    id: 'bangkok',
    names: names('Bangkok', 'Бангкок', 'Бангкок'),
    aliases: ['กรุงเทพ', 'กรุงเทพฯ', 'กรุงเทพมหานคร', 'krung thep', 'krung thep maha nakhon', 'banguecoque'],
    latin: 'KRUNG THEP',
    nation: 'PRATHET THAI',
    value: '5.00',
    engraving: { width: 200, height: 140, layers: watArunPlate() },
    stamps: [
      stamp('WAT ARUN', names('Wat Arun on the Chao Phraya', 'Ват Арун на реке Чаопхрая', 'Ват Арун на річці Чаопхрая'), watArun()),
      stamp('TUK-TUK', names('Tuk-tuk by the Giant Swing', 'Тук-тук у Гигантских качелей', 'Тук-тук біля Гігантської гойдалки'), tuktuk()),
      stamp('TALAT NAM', names('Floating market', 'Плавучий рынок', 'Плавучий ринок'), talatNam()),
    ],
  },
  {
    id: 'dubai',
    names: names('Dubai', 'Дубай', 'Дубай'),
    aliases: ['دبي', 'dubayy', 'dubaï', 'dubaj', 'dubái', 'дубаи'],
    latin: 'DUBAI',
    nation: 'AL IMARAT',
    value: '3 Dhs',
    engraving: { width: 200, height: 140, layers: burjPlate() },
    stamps: [
      stamp('BURJ KHALIFA', names('Burj Khalifa and its fountain', 'Бурдж-Халифа и фонтан', 'Бурдж-Халіфа і фонтан'), burjKhalifa()),
      stamp('ABRA', names('Abra under the wind towers', 'Абра у ветряных башен', 'Абра біля вітряних веж'), abra()),
      stamp('DUNES', names('Camels on the dunes', 'Верблюды на дюнах', 'Верблюди на дюнах'), dunes()),
    ],
  },
  {
    id: 'cairo',
    names: names('Cairo', 'Каир', 'Каїр'),
    aliases: ['القاهرة', 'al-qahira', 'al qahira', 'el qahira', 'el-qahira', 'le caire', 'kairo', 'il cairo', 'el cairo', 'kair', 'kahire'],
    latin: 'AL-QAHIRA',
    nation: 'MISR',
    value: '£E 5',
    engraving: { width: 200, height: 140, layers: gizaPlate() },
    stamps: [
      stamp('GIZA', names('Pyramids and the Sphinx', 'Пирамиды и Сфинкс', 'Піраміди і Сфінкс'), giza()),
      stamp('AN-NIL', names('Felucca on the Nile', 'Фелука на Ниле', 'Фелука на Нілі'), nile()),
      stamp('KHAN EL-KHALILI', names('Lanterns in Khan el-Khalili', 'Фонари на базаре Хан-эль-Халили', 'Ліхтарі на базарі Хан-ель-Халілі'), khanElKhalili()),
    ],
  },
  {
    id: 'marrakech',
    names: names('Marrakech', 'Марракеш', 'Марракеш'),
    aliases: ['مراكش', 'marrakesh', 'marrakesch', 'marrakesz', 'marrákeš', 'marrakeš', 'marraquexe', 'marraquech', 'murrakush', 'ⵎⵕⵕⴰⴽⵛ', 'маракеш'],
    latin: 'MARRAKECH',
    nation: 'AL MAGHRIB',
    value: '7 DH',
    engraving: { width: 200, height: 140, layers: koutoubiaPlate() },
    stamps: [
      stamp('KOUTOUBIA', names('Koutoubia minaret', 'Минарет Кутубия', 'Мінарет Кутубія'), koutoubia()),
      stamp('SOUK', names('Spices and babouches in the souk', 'Специи и бабуши на рынке', 'Спеції та бабуші на ринку'), souk()),
      stamp('MEDERSA', names('Ben Youssef courtyard', 'Двор медресе Бен Юсуф', 'Двір медресе Бен Юсуф'), medersa()),
    ],
  },
  {
    id: 'sydney',
    names: names('Sydney', 'Сидней', 'Сідней'),
    aliases: ['sídney', 'sydnej', 'sidney'],
    latin: 'SYDNEY',
    nation: 'AUSTRALIA',
    value: '$1.70',
    engraving: { width: 200, height: 140, layers: operaPlate() },
    stamps: [
      stamp('OPERA HOUSE', names('Sydney Opera House', 'Сиднейский оперный театр', 'Сіднейський оперний театр'), operaHouse()),
      stamp('COATHANGER', names('Harbour Bridge and a ferry', 'Мост Харбор-Бридж и паром', 'Міст Гарбор-Бридж і пором'), coathanger()),
      stamp('BONDI', names('Icebergs pool at Bondi', 'Бассейн Айсбергс на Бонди', 'Басейн Айсбергс на Бонді'), bondi()),
    ],
  },
]
