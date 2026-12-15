/**
 * World postage, batch 05 (December 2026): Pisa, Bologna, Verona, Turin,
 * Genoa, Palermo, Siena, Como, Trieste and Valletta. Three colour prints
 * each in the 76 x 76 window and one landmark plate (200 x 140) in the
 * engravings' manner. Landmarks, streets, water and local things only: no
 * flags, emblems or anything military. generate.mjs adds the cities.
 */
import {
  accent, arcade, arch, box, brick, circle, clock, cypress, disc, dusk, flat, group, gulls, ink, lancet,
  n, names, pen, place, repeat, row, sand, sky, skyPrint, solid, stamp, sun, water, white, windows,
} from './kit.mjs'

/** A rotation by deg degrees about (cx, cy), as a layer matrix. */
function tilt(cx, cy, deg) {
  const a = (deg * Math.PI) / 180
  const c = Math.cos(a)
  const s = Math.sin(a)
  const r = (v) => Math.round(v * 10000) / 10000
  return [c, s, -s, c, cx - cx * c + cy * s, cy - cx * s - cy * c].map(r)
}
/** A shear that lays horizontals along slope k, verticals kept, about (x, y). */
const slope = (x, y, k) => [1, k, 0, 1, x, y]

/** Swallowtail (Ghibelline) merlons standing on y from x0 to x1. */
function swallowtails(x0, x1, y, w = 2.6, h = 3.4, gap = 1.5) {
  const count = Math.floor((x1 - x0 + gap) / (w + gap))
  return repeat(count, (i) => {
    const x = n(x0 + i * (w + gap))
    return `M${x} ${y}V${n(y - h)}L${n(x + w / 2)} ${n(y - h + w * 0.5)}L${n(x + w)} ${n(y - h)}V${y}Z`
  })
}
/** Square merlons standing on y from x0 to x1. */
function merlons(x0, x1, y, w = 2, h = 2, gap = 1.4) {
  const count = Math.floor((x1 - x0 + gap) / (w + gap))
  return repeat(count, (i) => box(n(x0 + i * (w + gap)), n(y - h), w, h))
}
/** A quadrilateral through four points. */
const quad = (a, b, c, d) => `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}L${n(c[0])} ${n(c[1])}L${n(d[0])} ${n(d[1])}Z`
/** Pointed leaves, each [x, y, degrees] from its stalk, s long. */
function leaves(points, s = 3.4, w = 0.42) {
  return points.map(([x, y, deg]) => {
    const a = (deg * Math.PI) / 180
    const tx = x + s * Math.cos(a)
    const ty = y + s * Math.sin(a)
    const mx = (x + tx) / 2
    const my = (y + ty) / 2
    const px = -Math.sin(a) * s * w
    const py = Math.cos(a) * s * w
    return `M${n(x)} ${n(y)}Q${n(mx + px)} ${n(my + py)} ${n(tx)} ${n(ty)}Q${n(mx - px)} ${n(my - py)} ${n(x)} ${n(y)}Z`
  }).join('')
}
/** count leaf stalks along the quadratic from p0 (control c) to p1, alternating sides. */
function vine(p0, c, p1, count, phase) {
  return Array.from({ length: count }, (_, i) => {
    const t = (i + 0.5) / count
    const x = (1 - t) ** 2 * p0[0] + 2 * t * (1 - t) * c[0] + t * t * p1[0]
    const y = (1 - t) ** 2 * p0[1] + 2 * t * (1 - t) * c[1] + t * t * p1[1]
    const dx = 2 * (1 - t) * (c[0] - p0[0]) + 2 * t * (p1[0] - c[0])
    const dy = 2 * (1 - t) * (c[1] - p0[1]) + 2 * t * (p1[1] - c[1])
    const along = (Math.atan2(dy, dx) * 180) / Math.PI
    return [x, y, along + ((i + phase) % 2 ? 62 : -62)]
  })
}
/** A band whose top and bottom sag by bow in the middle, a drum seen from the front. */
function drumBand(x0, x1, top, bottom, bow) {
  const m = n((x0 + x1) / 2)
  return `M${x0} ${bottom}V${top}Q${m} ${n(top + 2 * bow)} ${x1} ${top}V${bottom}Q${m} ${n(bottom + 2 * bow)} ${x0} ${bottom}Z`
}
/** The sag of such a band at x. */
const sag = (x0, x1, bow) => (x) => {
  const t = (x - x0) / (x1 - x0)
  return 4 * bow * t * (1 - t)
}

// ---- Engraving kit (200 x 140, strokes only) ------------------------------------
const line = (d, w = 1.75) => ({ d, w })
const rect = (x, y, w, h) => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`
const ring = (x, y, r) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`
/** A round-headed opening standing on y, open at the sill. */
const opening = (x, y, w, h) => `M${n(x)} ${n(y)}V${n(y - h + w / 2)}a${n(w / 2)} ${n(w / 2)} 0 0 1 ${n(w)} 0V${n(y)}`
/** A pointed (gothic) opening standing on y. */
const pointed = (x, y, w, h) => `M${n(x)} ${n(y)}V${n(y - h + w * 0.8)}Q${n(x)} ${n(y - h + w * 0.15)} ${n(x + w / 2)} ${n(y - h)}Q${n(x + w)} ${n(y - h + w * 0.15)} ${n(x + w)} ${n(y - h + w * 0.8)}V${n(y)}`
const openings = (count, x, y, pitch, w, h, shape = opening) => row(count, x, pitch, (a) => shape(a, y, w, h))
const panes = (count, x, y, pitch, w, h) => row(count, x, pitch, (a) => rect(a, y, w, h))
/** The plate's ground: a long rule and a shorter one under it. */
const ground = (y = 127) => line(`M2 ${y}H198M32 ${y + 6}H168`, 1.25)
/** Water under a bridge or a quay, broken lines. */
const river = (y = 118) =>
  line(`M3 ${y}H197M17 ${y + 6}H66M91 ${y + 6}H118M147 ${y + 6}H186M54 ${y + 12}H101M123 ${y + 12}H154M84 ${y + 18}H140`, 1.3)
/** Merlons along a top edge, open at the bottom. */
const crenel = (x0, x1, y, w = 4, h = 4, gap = 3) => {
  const count = Math.floor((x1 - x0 + gap) / (w + gap))
  return `M${x0} ${y}` + repeat(count, (i) => {
    const x = n(x0 + i * (w + gap))
    return `H${x}v${-h}h${w}v${h}`
  }) + `H${x1}`
}
/** count merlons along y from x0 to x1, one flush with each end, gaps between: an open path along the top. */
function battlement(x0, x1, y, count, h = 4, fill = 0.55) {
  const pitch = (x1 - x0) / (count - 1 + fill)
  const w = pitch * fill
  return `M${n(x0)} ${n(y)}` + repeat(count, (i) => `H${n(x0 + i * pitch)}v${n(-h)}h${n(w)}v${n(h)}`)
}
/** The same merlons as solid blocks, for the colour prints. */
function blocks(x0, x1, y, count, h = 2, fill = 0.55) {
  const pitch = (x1 - x0) / (count - 1 + fill)
  return repeat(count, (i) => box(n(x0 + i * pitch), n(y - h), n(pitch * fill), h))
}

/** Path data d mirrored about the vertical x = c; absolute and relative commands, arcs included. */
function mirror(d, c) {
  const arity = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 }
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g)
  let out = ''
  let cmd = ''
  for (let i = 0; i < tokens.length;) {
    if (/[a-zA-Z]/.test(tokens[i])) {
      cmd = tokens[i++]
      out += cmd
      if (cmd === 'Z' || cmd === 'z') continue
    }
    const up = cmd.toUpperCase()
    const a = tokens.slice(i, i + arity[up]).map(Number)
    i += arity[up]
    const fx = (x) => (cmd === up ? 2 * c - x : -x)
    const v = up === 'H' ? [fx(a[0])]
      : up === 'V' ? a
        : up === 'A' ? [a[0], a[1], -a[2], a[3], 1 - a[4], fx(a[5]), a[6]]
          : a.map((x, j) => (j % 2 ? x : fx(x)))
    out += v.map(n).join(' ') + ' '
  }
  return out.trim()
}
/** d together with its mirror image about x = c: draw one half of a symmetric front, get the whole. */
const sym = (d, c) => d + mirror(d, c)

/**
 * A tower leaning deg degrees (positive: top to the right) about the middle of its foot at
 * (cx, base). at(u, v) is the point u off the axis and v up it; side(u, y) the height at which
 * the face u meets the level line y, so the faces can stand exactly on the ground or a roof.
 * t is the same rotation as a layer matrix, for the details drawn upright about (cx, base).
 */
function leaning(cx, base, deg) {
  const a = (deg * Math.PI) / 180
  const s = Math.sin(a)
  const c = Math.cos(a)
  const at = (u, v) => [n(cx + u * c + v * s), n(base + u * s - v * c)]
  const path = (points) => points.map(([u, v], i) => `${i ? 'L' : 'M'}${at(u, v).join(' ')}`).join('')
  const side = (u, y = base) => (base + u * s - y) / c
  return { at, path, side, t: tilt(cx, base, deg) }
}

// ---- Pisa • the leaning tower, the Baptistery's split dome, Santa Maria della Spina on the Arno.
function torre() {
  const cx = 47
  const x0 = cx - 9
  const shaft = flat(
    solid(box(x0, 18, 18, 48), white),
    solid(box(x0 + 13.4, 18, 4.6, 48), sand),
    solid(box(cx - 6, 10.5, 12, 7.5), white),
    solid(box(cx + 2.4, 10.5, 3.6, 7.5), sand),
    solid(repeat(6, (g) => arcade(5, x0 + 1.1, 23.4 + 6 * g, 3.4, 1.9, 4.3))),
    solid(arcade(3, cx - 4.7, 17.4, 3.6, 2, 4.8)),
    solid(arcade(5, x0 + 1.1, 64.6, 3.4, 2.1, 8), sand),
    solid(arch(cx - 1.1, 66, 2.2, 7)),
    pen(repeat(7, (g) => `M${x0 - 0.9} ${18 + 6 * g}H${x0 + 18.9}`), ink, 0.95),
    pen(`M${cx - 6.7} 10.5H${cx + 6.7}M${x0 - 1.2} 66H${x0 + 19.2}`, ink, 1.2),
    pen(`M${x0} 18V66M${x0 + 18} 18V66M${cx - 6} 10.5V18M${cx + 6} 10.5V18`, ink, 0.8),
  )
  return flat(
    skyPrint(66, 14, 7.5, 'M0 9H22M5 12H27M52 30H76'),
    gulls(14, 20, 0.8),
    // the Duomo's flank and dome behind, to the left
    solid('M0 66V44H30V66Z', white),
    solid('M-1 44 3 40H27L31 44Z', ink),
    solid(box(7, 34, 16, 6), white),
    solid('M8 34Q9 24 15 23Q21 24 22 34Z', accent),
    pen('M15 23V34M11.6 25.6Q11 29 11 34M18.4 25.6Q19 29 19 34', white, 0.7),
    solid('M13.6 23V19.6H16.4V23Z', white),
    pen('M13 19.6H17M15 19.6V17.4', ink, 0.9),
    solid(arcade(4, 8.5, 39.4, 3.8, 1.8, 3)),
    solid(arcade(6, 2, 55, 4.8, 2.8, 8) + arcade(6, 2, 64.6, 4.8, 2.8, 6), sand),
    solid(windows(6, 2.8, 47, 4.8, 1.2, 3)),
    pen('M0 50H30M0 58H30', sand, 0.9),
    pen('M30 44V66M0 44H30', ink, 0.8),
    group(tilt(cx, 66, 5.5), shaft),
    // the lawn of the Piazza dei Miracoli and its path
    solid(box(0, 66, 76, 10), accent),
    solid('M34 76 41 66H55L66 76Z', sand),
    pen('M0 69H32M64 69H76M0 73H28M70 73H76', dusk, 0.8),
  )
}

function battistero() {
  const cx = 37
  const bands = [[10, 64, 51, 68], [11, 63, 41, 51], [13, 61, 31, 41]]
  const on = (x0, x1, y) => (x) => n(y + sag(x0, x1, 2)(x))
  return flat(
    skyPrint(64, 12, 7, 'M0 8H18M4 11H24M50 24H76'),
    gulls(54, 22, 0.75),
    // the tower, leaning in the distance
    group(tilt(5, 66, 5), flat(solid(box(2, 26, 6, 40), dusk), solid(box(3, 22, 4, 4), dusk), pen('M2 32H8M2 38H8M2 44H8M2 50H8M2 56H8', sky, 0.6))),
    // the Duomo's front, edge on at the right
    solid('M64 66V30L76 26V66Z', white),
    solid(arcade(2, 66, 38, 4.4, 2.4, 5) + arcade(2, 66, 47, 4.4, 2.4, 5) + arcade(2, 66, 56, 4.4, 2.4, 5)),
    pen('M64 30V66M64 40H76M64 49H76M64 58H76', ink, 0.8),
    // the drum: three storeys, each a band round the cylinder
    ...bands.map(([x0, x1, top, bottom]) => flat(
      solid(drumBand(x0, x1, top, bottom, 2), white),
      solid(`M${x1 - 9} ${n(bottom + sag(x0, x1, 2)(x1 - 9))}V${n(top + sag(x0, x1, 2)(x1 - 9))}Q${n(x1 - 4.5)} ${n(top + 1.5)} ${x1} ${top}V${bottom}Q${n(x1 - 4.5)} ${n(bottom + 1.5)} ${x1 - 9} ${n(bottom + sag(x0, x1, 2)(x1 - 9))}Z`, sand),
    )),
    // the blind arcade and door below, the open loggia, the upper windows
    solid(repeat(7, (i) => { const x = 13 + i * 7.1; return arch(x, on(10, 64, 66)(x + 2.2), 4.4, 12) }), sand),
    solid(arch(cx - 3, on(10, 64, 67.4)(cx), 6, 12.4)),
    solid(repeat(13, (i) => { const x = 12.6 + i * 3.85; return arch(x, on(11, 63, 49.4)(x + 1.2), 2.4, 6.4) })),
    solid(repeat(9, (i) => { const x = 16 + i * 5.2; return arch(x, on(13, 61, 38.6)(x + 1), 2, 4) })),
    // gothic gables along the loggia's crown
    pen(repeat(8, (i) => { const x = 11 + i * 6.5; return `M${x} ${on(11, 63, 41)(x)}L${n(x + 3.25)} ${n(on(11, 63, 41)(x + 3.25) - 4.2)}L${n(x + 6.5)} ${on(11, 63, 41)(x + 6.5)}` }), ink, 0.8),
    pen(repeat(9, (i) => { const x = 11 + i * 6.5; return `M${x} ${on(11, 63, 41)(x)}v-5.4` }), ink, 0.8),
    pen(bands.map(([x0, x1, top]) => `M${x0 - 0.8} ${top}Q${(x0 + x1) / 2} ${top + 4} ${x1 + 0.8} ${top}`).join('') + 'M9 68Q37 72 65 68', ink, 1),
    // the dome: red tiles to the west, grey lead to the east
    solid('M14 31.4L26 16Q31 10 37 10V31Z', brick),
    solid('M37 10Q43 10 48 16L60 31.4H37Z', dusk),
    pen('M14 31.4L26 16Q37 4 48 16L60 31.4M26 16H48', ink, 0.9),
    pen('M31 13.4 27 31M37 10V31M43 13.4 47 31', ink, 0.55),
    solid('M35.4 10V6H38.6V10Z', white),
    pen('M35 6H39M37 6V2.4', ink, 1),
    // lawn
    solid(box(0, 67, 76, 9), accent),
    solid('M28 76 32 69H42L46 76Z', sand),
    pen('M2 71H24M50 71H74M6 74H20M54 74H70', dusk, 0.8),
  )
}

function lungarno() {
  const palazzo = (x, w, top, c, cols) => flat(
    solid(box(x, top, w, 47 - top), c),
    solid(repeat(Math.floor((44 - top) / 6), (r) => windows(cols, n(x + 1.6), n(top + 3 + r * 6), n((w - 3.2) / cols), 1.5, 3))),
    pen(`M${x - 0.4} ${top}H${x + w + 0.4}`, ink, 1.2),
  )
  return flat(
    skyPrint(14, 13, 8, 'M28 8H50M34 11H60M0 26H12'),
    gulls(46, 14, 0.8),
    // the palazzi along the Lungarno
    palazzo(0, 13, 24, sun, 2),
    palazzo(13, 12, 19, sand, 2),
    palazzo(25, 14, 26, brick, 2),
    palazzo(39, 12, 21, white, 2),
    palazzo(51, 13, 25, sun, 2),
    palazzo(64, 13, 20, sand, 2),
    // the river wall
    solid(box(0, 46, 76, 8), sand),
    pen('M0 46H76M0 50H76', ink, 0.9),
    // Santa Maria della Spina: a marble casket of gables and spires
    solid('M30 51V36H60V51Z', white),
    solid(repeat(4, (i) => `M${34 + i * 6.5} 36.4L${37.25 + i * 6.5} 30L${40.5 + i * 6.5} 36.4Z`), white),
    solid('M28 51V34L33 26L38 34V51Z', white),
    pen(repeat(4, (i) => `M${34 + i * 6.5} 36.4L${37.25 + i * 6.5} 30L${40.5 + i * 6.5} 36.4`) + 'M28 51V34L33 26L38 34V51M38 36H60V51', ink, 0.8),
    pen(repeat(5, (i) => `M${34 + i * 6.5} 37V28.6`) + 'M28 34V28.4M38 34V28.4M33 26V22.6', ink, 0.9),
    solid(repeat(4, (i) => lancet(n(36.2 + i * 6.5), 46, 2.2, 6)) + lancet(31.6, 51, 2.8, 6.6) + circle(33, 31.4, 1.1)),
    solid(repeat(4, (i) => circle(n(37.25 + i * 6.5), 33.6, 0.8)), brick),
    pen('M28 40H60', brick, 0.8),
    water(54),
    pen('M2 58h9M17 60h6M27 58h9M41 59h8M53 58h8M66 60h7', sun, 1.2),
    pen('M31 62h26M35 65h18M40 68h8', white, 1.1),
  )
}

// ---- Bologna • the two towers, a street of porticoes, the arcade climbing to San Luca.
function dueTorri() {
  const house = (x, w, top, c, cols) => flat(
    solid(box(x, top, w, 70 - top), c),
    solid(windows(cols, n(x + (w - (cols - 1) * 6 - 2.2) / 2), n(top + 3), 6, 2.2, 3.4)),
    solid(arcade(cols, n(x + (w - (cols - 1) * 6 - 4.2) / 2), 70, 6, 4.2, 6.5)),
    pen(`M${x - 0.6} ${top}H${x + w + 0.6}`, ink, 1.2),
  )
  // each tower drawn upright, then leaned about the middle of its foot: the Garisenda 4° toward
  // its neighbour, the Asinelli, twice as tall, 1.3° back toward it; everything else stands level
  const asinelli = flat(
    solid(box(42, 10, 9, 60), brick),
    solid(box(48.8, 10, 2.2, 60), ink),
    solid(box(42, 10, 1.3, 60), sand),
    solid(repeat(6, (i) => box(45.8, 15 + i * 6.6, 1.4, 3)), ink),
    solid('M40.8 10.6V8.4H52.2V10.6Z'),
    solid(blocks(40.8, 52.2, 8.4, 4, 1.6, 0.5)),
    solid(box(44.6, 3.6, 3.8, 3.4), sand),
    solid('M44.2 3.8 46.5 1.4 48.8 3.8Z'),
  )
  const garisenda = flat(
    solid(box(24, 40, 9, 30), brick),
    solid(box(30.8, 40, 2.2, 30), ink),
    solid(box(24, 40, 1.3, 30), sand),
    solid(box(27.3, 45, 1.4, 3) + box(27.3, 51, 1.4, 3), ink),
    pen('M23.6 40.2H33.4', ink, 1),
  )
  return flat(
    skyPrint(64, 15, 8, 'M0 24H20M54 30H76M58 33H72'),
    gulls(8, 12, 0.8),
    group(tilt(46.5, 70, -1.3), asinelli),
    group(tilt(28.5, 70, 4), garisenda),
    // porticoed houses and the rocchetta at their feet
    house(0, 22, 55, sun, 3),
    house(55, 21, 53, sand, 3),
    flat(
      solid(box(21, 59, 35, 11), brick),
      solid(blocks(21, 56, 59, 8, 2, 0.5), brick),
      solid(arcade(4, 24.4, 70, 7.8, 4.6, 7.4)),
      pen('M20.4 59H56.6', ink, 1),
    ),
    solid('M0 70H76V76H0Z'),
    pen('M3 73H30M38 73H72', sand, 1),
  )
}

function portici() {
  const vx = 39
  const vy = 36
  const at = (xn, s, y0) => [n(vx + (xn - vx) * s), n(vy + (y0 - vy) * s)]
  /** One side of the street: piers at depths 0, 1, 2 ... seen from the near edge xn. */
  const side = (xn, k, bays, wall, frame) => {
    const s = (d) => 1 / (1 + d * k)
    const far = s(bays)
    const arches = repeat(bays, (i) => {
      const a = s(i + 0.24)
      const b = s(i + 1)
      const m = s(i + 0.62)
      const p0 = at(xn, a, 76)
      const p1 = at(xn, a, 50)
      const crown = at(xn, m, 39)
      const p2 = at(xn, b, 50)
      const p3 = at(xn, b, 76)
      const c = [n(2 * crown[0] - (p1[0] + p2[0]) / 2), n(2 * crown[1] - (p1[1] + p2[1]) / 2)]
      return `M${p0[0]} ${p0[1]}L${p1[0]} ${p1[1]}Q${c[0]} ${c[1]} ${p2[0]} ${p2[1]}L${p3[0]} ${p3[1]}Z`
    })
    const lit = repeat(bays, (i) => quad(at(xn, s(i + 0.4), 70), at(xn, s(i + 0.84), 70), at(xn, s(i + 0.84), 58), at(xn, s(i + 0.4), 58)))
    const panes = (y0, y1) => repeat(bays, (i) => quad(at(xn, s(i + 0.38), y0), at(xn, s(i + 0.86), y0), at(xn, s(i + 0.86), y1), at(xn, s(i + 0.38), y1)))
    const blinds = (y0, y1) => repeat(bays, (i) => quad(at(xn, s(i + 0.22), y0), at(xn, s(i + 0.36), y0), at(xn, s(i + 0.36), y1), at(xn, s(i + 0.22), y1)) + quad(at(xn, s(i + 0.88), y0), at(xn, s(i + 1.02), y0), at(xn, s(i + 1.02), y1), at(xn, s(i + 0.88), y1)))
    return flat(
      solid(quad(at(xn, 1, -12), at(xn, far, -12), at(xn, far, 76), at(xn, 1, 76)), wall),
      solid(arches, ink),
      solid(lit, sun),
      solid(panes(30, 18) + panes(10, -2), ink),
      solid(blinds(30, 18) + blinds(10, -2), frame),
      pen(`M${at(xn, 1, 34).join(' ')}L${at(xn, far, 34).join(' ')}M${at(xn, 1, 37).join(' ')}L${at(xn, far, 37).join(' ')}`, sand, 0.9),
    )
  }
  return flat(
    skyPrint(46, 12, 5, 'M30 20H48M36 23H52'),
    // the far end: the Asinelli over the rooftops
    solid('M26 40V28H34V26H44V28H52V40Z', dusk),
    solid('M37.6 28V6H40.4V28ZM37.2 6.4H40.8V5.2H37.2Z', dusk),
    // the street
    solid('M-6 76 30 40H48L82 76Z', sand),
    pen('M39 40V76M24 76 37 40M54 76 41 40', white, 0.8),
    side(-6, 0.42, 6, brick, accent),
    side(84, 0.5, 6, sun, accent),
    // a bicycle going away up the street
    pen(`${circle(35, 66, 2.6)}${circle(42, 66, 2.6)}M35 66 37.6 61.6H41L42 66M37.6 61.6 38.6 66 41 61.6`, ink, 0.8),
    solid('M38.4 61V55.6Q38.4 53.6 40 53.4L41 56.4 40.4 61ZM39.2 53.1a1.3 1.3 0 1 0 2.6 0a1.3 1.3 0 1 0-2.6 0Z'),
  )
}

function sanLuca() {
  const path = [[-2, 70], [10, 64], [18, 60], [16, 55], [24, 49], [34, 46], [32, 40], [42, 34], [52, 29], [56, 26]]
  const along = []
  for (let i = 0; i < path.length - 1; i++) {
    const [x0, y0] = path[i]
    const [x1, y1] = path[i + 1]
    const len = Math.hypot(x1 - x0, y1 - y0)
    const k = Math.max(1, Math.round(len / 2.2))
    for (let j = 0; j < k; j++) along.push([n(x0 + ((x1 - x0) * j) / k), n(y0 + ((y1 - y0) * j) / k)])
  }
  const d = 'M' + path.map(([x, y]) => `${x} ${y}`).join('L')
  return flat(
    skyPrint(16, 14, 8, 'M0 26H24M40 8H62M48 11H70'),
    gulls(30, 20, 0.8),
    solid('M0 50Q18 40 34 44T76 34V76H0Z', dusk),
    // the Colle della Guardia, green, the sanctuary on its crown
    solid('M0 76V62Q16 58 26 48Q38 34 50 27Q60 21 70 24Q74 26 76 28V76Z', accent),
    pen(d, sand, 3.4),
    solid(along.map(([x, y]) => box(n(x - 0.5), n(y - 0.4), 1, 1.6)).join('')),
    pen(d.replace(/(\d) (\d)/g, '$1 $2'), white, 0.5),
    // the sanctuary: an oval dome on a drum, two small towers, a curved portico
    solid('M50 28V20H72V28Z', brick),
    solid('M53 20V15H69V20Z', sand),
    solid('M54 15Q54 5 61 4.6Q68 5 68 15Z', brick),
    pen('M61 4.6V15M57.4 6.4Q56 10 56 15M64.6 6.4Q66 10 66 15', sand, 0.8),
    solid('M59.6 4.8V2.4H62.4V4.8Z', sand),
    pen('M61 2.4V0.4', ink, 0.8),
    solid('M47 28V18H51V28ZM71 28V18H75V28Z', sand),
    solid('M46.6 18.4Q49 14 51.4 18.4ZM70.6 18.4Q73 14 75.4 18.4Z', brick),
    solid(arcade(5, 52, 28, 4, 2.2, 4.6) + windows(4, 55, 16.6, 3.6, 1.4, 2)),
    pen('M50 20H72M53 15H69', ink, 0.8),
    // Bologna's red roofs below
    solid('M0 76V66L6 62 12 66V64L19 59 26 64V76ZM48 76V68L56 63 64 68V66L70 62 76 66V76Z', brick),
    solid('M0 76V67H12V76ZM12 76V65H26V76ZM48 76V69H64V76ZM64 76V67H76V76Z', sand),
    solid(windows(2, 2.4, 70, 4.6, 1.8, 2.6) + windows(3, 14, 68, 4.2, 1.8, 2.6) + windows(3, 50.4, 71, 4.6, 1.8, 2.6) + windows(2, 66, 70, 4.6, 1.8, 2.6)),
  )
}

// ---- Verona • the Arena and its Ala, Juliet's balcony, the Scaliger bridge.
function arena() {
  const bow = sag(16, 82, 2.6)
  const y = (x, y0) => n(y0 + bow(x))
  return flat(
    skyPrint(60, 14, 8, 'M0 10H22M6 13H30M44 28H66'),
    gulls(30, 14, 0.75),
    solid('M0 44Q12 36 26 40T52 34 76 38V52H0Z', dusk),
    cypress(66, 44, 0.42, accent),
    cypress(70, 44, 0.32, accent),
    // the inner ring, two tiers, curving away at both ends
    solid(drumBand(16, 82, 40, 66, 2.6), sand),
    solid(`M64 ${y(64, 66)}V${y(64, 40)}Q73 ${y(73, 40)} 82 40V66Q73 ${y(73, 66)} 64 ${y(64, 66)}Z`, brick),
    solid(repeat(10, (i) => { const x = 18 + i * 6.2; return arch(n(x), y(x + 1.9, 65.6), 3.8, 10) })),
    solid(repeat(10, (i) => { const x = 18 + i * 6.2; return arch(n(x), y(x + 1.9, 52.4), 3.8, 9) })),
    pen(`M16 40Q49 45.2 82 40M16 53Q49 58.2 82 53`, brick, 1.6),
    pen(`M16 40Q49 45.2 82 40`, ink, 0.9),
    // the Ala: four bays of the outer ring, three storeys, broken at the top
    solid('M3 66V22L6 19H17L19 16H22V66Z', brick),
    solid(arcade(3, 5, 65, 5.8, 3.6, 10) + arcade(3, 5, 51, 5.8, 3.6, 10) + windows(3, 5.4, 30, 5.8, 2.8, 4)),
    pen('M3 53H22M3 39H22M3 66V22L6 19H17L19 16H22V66', ink, 0.9),
    pen('M3 53.8H22M3 39.8H22', sand, 0.7),
    // the Liston: café umbrellas on the piazza
    solid('M0 66H76V76H0Z'),
    pen('M2 70H30M38 72H72', sand, 1),
    pen('M44 62V72M58 61V72M72 62V72', ink, 1),
    solid('M36 63Q44 55.6 52 63ZM50 62Q58 54.6 66 62ZM64 63Q72 55.6 80 63Z', white),
    solid('M41 63Q44 56.4 47 63ZM55 62Q58 55.4 61 62ZM69 63Q72 56.4 75 63Z', brick),
    pen('M36 63H52M50 62H66M64 63H80', ink, 0.8),
  )
}

function giulietta() {
  return flat(
    skyPrint(64, 7, 5, 'M0 5H20M26 8H44'),
    // the courtyard front: brick under a stone cornice
    solid('M0 14H76V76H0Z', brick),
    pen(repeat(15, (r) => repeat(7, (c) => `M${n(c * 11 + (r % 2) * 5.5 + 1)} ${17 + r * 4}h6`)), sand, 0.45),
    solid('M0 12H76V15H0Z', sand),
    pen('M0 15H76', ink, 0.8),
    // the upper window and the balcony door, pointed in white stone
    solid(lancet(23, 46, 30, 30), white),
    solid(lancet(26, 46, 24, 27)),
    pen('M38 21V46M26 34H50', white, 0.9),
    solid(lancet(29.2, 34, 5.6, 9) + lancet(41.2, 34, 5.6, 9), dusk),
    solid(lancet(62, 30, 8, 11) + lancet(5, 26, 6, 9), white),
    solid(lancet(63.2, 30, 5.6, 9.6) + lancet(6.2, 26, 3.6, 7.6)),
    // the marble balcony on its corbel
    solid('M15 41H61V44.4H15ZM16.6 44.4H59.4V54H16.6ZM17 54H59L57 57H19Z', white),
    pen('M19.6 46.4H29.6V52H19.6ZM33 46.4H43V52H33ZM46.4 46.4H56.4V52H46.4Z', sand, 1),
    pen('M15 41H61V44.4H15ZM16.6 44.4V54M59.4 44.4V54M17 54H59L57 57H19Z', ink, 0.8),
    solid('M22 57 24 63H28L30 57ZM46 57 48 63H52L54 57Z', white),
    pen('M22 57 24 63H28L30 57M46 57 48 63H52L54 57', ink, 0.7),
    // the ivy climbing to it
    pen('M5 76Q2 62 9 50Q14 40 19 30M66 76Q65 66 70 57', ink, 0.7),
    solid(leaves(vine([5, 76], [2, 62], [9, 50], 14, 0), 4.6, 0.5) + leaves(vine([9, 50], [14, 40], [19, 30], 10, 1), 4.2, 0.5) + leaves(vine([66, 76], [65, 66], [70, 57], 8, 0), 4.4, 0.5), accent),
    solid(leaves(vine([5, 75], [3, 61], [10, 49], 9, 1), 3.4, 0.5) + leaves(vine([66, 75], [65, 66], [69, 58], 5, 1), 3.4, 0.5), dusk),
    // an iron lantern on its bracket
    pen('M76 40H68V43', ink, 0.9),
    solid('M66.4 43H69.6L69 49H67Z', sun),
    pen('M66.4 43H69.6L69 49H67Z', ink, 0.7),
    solid('M0 70H76V76H0Z'),
    pen('M3 73H24M30 73H72', sand, 1),
  )
}

function castelvecchio() {
  const span = (x0, x1, spring, crown) => `M${x0} 56V${spring}Q${n((x0 + x1) / 2)} ${n(2 * crown - spring)} ${x1} ${spring}V56Z`
  return flat(
    skyPrint(62, 13, 8, 'M0 8H20M4 11H26M40 24H58'),
    gulls(30, 12, 0.75),
    solid('M0 40Q16 30 34 34T76 28V48H0Z', dusk),
    cypress(56, 36, 0.36, accent),
    cypress(60, 35, 0.44, accent),
    // the castle keep on the bank
    solid('M0 56V12H13V56Z', brick),
    solid(swallowtails(-0.6, 14, 12.4, 2.6, 3.4, 1.4), brick),
    solid(box(9.4, 12, 3.6, 44), ink),
    solid(windows(2, 3, 20, 4, 1.6, 3) + windows(2, 3, 30, 4, 1.6, 3)),
    // the deck with its swallowtail parapet
    solid('M12 54V36H76V54Z', brick),
    solid(swallowtails(12.5, 76, 36.4, 2.6, 3.4, 1.4), brick),
    pen('M12 36.4H76', ink, 0.8),
    // the pier towers rising above it
    solid('M24 56V30H30V56ZM42 56V28H49V56Z', brick),
    solid(swallowtails(23.6, 30.6, 30.4, 2.2, 3, 0.8) + swallowtails(41.4, 49.6, 28.4, 2.4, 3, 0.8), brick),
    solid(box(28, 30, 2, 26) + box(46.8, 28, 2.2, 28), ink),
    // three spans, the widest over the main stream
    solid(span(13, 24, 50, 43) + span(30, 42, 50, 42) + span(49, 82, 51, 40), ink),
    solid('M30 50Q36 34 42 50V52H30ZM49 51Q65.5 29 82 51V52H49Z', ink),
    solid('M22 56 27 62 32 56ZM40 56 45.5 62 51 56Z', white),
    water(56),
    solid('M22 56H32V57.4H22ZM40 56H51V57.4H40Z', white),
    pen('M14 60h8M34 60h5M54 60h18M58 64h10M18 66h12M40 70h14', sun, 1.2),
  )
}

// ---- Turin • the Mole under the Alps, the Gran Madre across the Po, a bicerin under the arcades.
function mole() {
  return flat(
    skyPrint(14, 14, 8, 'M28 7H50M34 10H58M0 30H14'),
    gulls(56, 14, 0.75),
    // the Alps along the horizon, Monviso the sharpest
    solid('M0 54V40L8 34 14 37 22 28 30 35 36 31 44 38 52 30 58 21 64 30 70 27 76 31V54Z', dusk),
    solid('M18.6 31.6 22 28 25.6 31.8 23.8 31.2 22 33 20.6 31.4ZM54.6 25.6 58 21 61.6 26.4 59.6 25.4 58 28 56.4 25.6ZM67.8 28.6 70 27 72.6 28.8 71 28.6 70 30Z', white),
    // the city's roofs either side
    solid('M0 76V58H8V54H20V60H26V76ZM50 76V58H56V52H68V57H76V76Z', sand),
    pen('M0 58H8M8 54H20M20 60H26M50 58H56M56 52H68M68 57H76', brick, 1.4),
    solid(windows(2, 2, 62, 4, 1.6, 2.6) + windows(3, 9.6, 58, 3.8, 1.6, 2.6) + windows(3, 9.6, 64, 3.8, 1.6, 2.6) + windows(2, 51.4, 62, 3.4, 1.6, 2.6) + windows(3, 57.6, 56, 3.8, 1.6, 2.6) + windows(3, 57.6, 62, 3.8, 1.6, 2.6) + windows(2, 69.6, 61, 3.4, 1.6, 2.6)),
    // the Mole: podium, peristyle, the tall square dome, two lanterns and the needle
    solid(box(24, 58, 28, 12), sand),
    solid(windows(5, 26.2, 61, 5.4, 2, 3.2) + arch(35.6, 70, 4.8, 6)),
    solid(box(25, 50, 26, 8)),
    solid(repeat(8, (i) => box(n(25.8 + i * 3.4), 50, 1.4, 8)), sand),
    solid(box(23, 48.2, 30, 2) + box(23, 57.4, 30, 1.2), sand),
    pen('M23 48.2H53M23 50.2H53M23 58.6H53', ink, 0.6),
    solid('M25 48.2Q28 30 33 21H43Q48 30 51 48.2Z', accent),
    pen('M38 21V48M35.4 21.4Q31.4 33 30 48M40.6 21.4Q44.6 33 46 48', white, 0.7),
    solid(windows(4, 30.1, 42, 4.6, 1.4, 2.8) + windows(2, 33.8, 33, 6.4, 1.2, 2.4), ink),
    pen('M25 48.2Q28 30 33 21H43Q48 30 51 48.2', ink, 0.8),
    solid(box(33, 14.6, 10, 6.4), white),
    solid(windows(4, 34, 15.8, 2.4, 1.2, 4.2)),
    pen('M32.4 14.6H43.6M32.4 21H43.6', ink, 0.9),
    solid(box(35.2, 9.6, 5.6, 5), white),
    solid(windows(2, 36.2, 10.8, 2.4, 1.2, 2.8)),
    pen('M34.8 9.6H41.2', ink, 0.9),
    solid('M36.7 9.6 38 0.8 39.3 9.6Z'),
    disc(38, 1.6, 1.1, sun),
    solid('M0 70H76V76H0Z'),
    pen('M3 73H30M40 73H72', sand, 1),
  )
}

function granMadre() {
  return flat(
    skyPrint(62, 13, 7, 'M0 9H22M6 12H28M44 24H60'),
    gulls(26, 12, 0.75),
    // the hill across the Po, the Cappuccini church on its spur
    solid('M0 48V36Q8 28 18 30Q30 24 40 28Q54 22 64 27Q71 30 76 34V48Z', accent),
    solid('M11 31V27H19V31Z', sand),
    solid('M12.4 27Q12.4 23.4 15 23.2Q17.6 23.4 17.6 27Z', dusk),
    solid(['M1 42', 'M58 38', 'M66 40'].map((m) => `${m}q-1-4 2-5q0-4 4-3q4-1 4 3q3 1 2 5Z`).join(''), ink),
    // the Gran Madre di Dio: dome, drum, the pediment on six columns, the steps
    solid('M30 30Q30 19 40 18Q50 19 50 30Z', dusk),
    pen('M30 30Q30 19 40 18Q50 19 50 30M40 18V30M35 19.6Q33.6 24 33.6 30M45 19.6Q46.4 24 46.4 30', ink, 0.7),
    solid('M38.4 18.2V15H41.6V18.2Z', white),
    pen('M38 15H42M40 15V13', ink, 0.9),
    solid(box(30, 29.6, 20, 4.4), sand),
    solid(windows(5, 31.6, 30.8, 3.6, 1.6, 2)),
    solid('M24 39.4 40 31.6 56 39.4Z', sand),
    pen('M24 39.4 40 31.6 56 39.4Z', ink, 0.8),
    solid(box(25, 39.4, 30, 2.4), sand),
    solid(box(26, 41.8, 28, 8)),
    solid(repeat(6, (i) => box(n(26.8 + i * 4.8), 41.8, 2, 8)), white),
    solid('M21 49.8H59V52H21Z', sand),
    pen('M25 39.4H55M21 49.8H59', ink, 0.7),
    solid('M17 52V46H21V52ZM59 52V46H63V52Z', white),
    // the river and the bridge of Vittorio Emanuele I
    water(52),
    solid('M0 52H76V58H0Z', sand),
    solid(repeat(5, (i) => `M${n(1.6 + i * 15.2)} 61V58.6Q${n(8.2 + i * 15.2)} 53.6 ${n(14.8 + i * 15.2)} 58.6V61Z`)),
    pen('M0 52H76', ink, 1),
    pen('M0 53.6H76', white, 0.6),
    pen('M6 64h10M40 63h16M22 66h8', sky, 1),
    // a sculler on the Po
    pen('M10 70Q22 71.6 38 70', ink, 1.3),
    solid('M22 70V66.4Q22 64.6 23.6 64.4L25 65.6 24.4 70ZM22.8 63.6a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0-2.4 0Z'),
    pen('M15 73.4 32 66.6', ink, 0.8),
    pen('M8 72H20M28 73H44', white, 0.8),
  )
}

function bicerin() {
  const bowl = (y) => {
    const t = (y - 31) / 19
    return [n(28.6 + 4.6 * t * t), n(47.4 - 4.6 * t * t)]
  }
  const layer = (y0, y1) => {
    const a = bowl(y0)
    const b = bowl(y1)
    const m = bowl((y0 + y1) / 2)
    return `M${a[0]} ${y0}Q${n(2 * m[0] - (a[0] + b[0]) / 2)} ${n((y0 + y1) / 2)} ${b[0]} ${y1}H${b[1]}Q${n(2 * m[1] - (a[1] + b[1]) / 2)} ${n((y0 + y1) / 2)} ${a[1]} ${y0}Z`
  }
  return flat(
    // under the arcades of Via Po: the street seen through three arches
    solid('M0 0H76V76H0Z', sand),
    solid(arch(-6, 46, 16, 40) + arch(20, 46, 16, 40) + arch(46, 46, 16, 40) + arch(72, 46, 16, 40), sky),
    solid('M-6 46V30H10V46ZM20 46V32H36V46ZM46 46V30H62V46ZM72 46V31H88V46Z', dusk),
    solid(windows(2, 0, 34, 5, 1.8, 3) + windows(3, 21.6, 35, 5, 1.8, 3) + windows(3, 47.6, 34, 5, 1.8, 3), sky),
    solid('M20 46V40H36V46ZM46 46V41H62V46Z', brick),
    solid(windows(3, 21.4, 41.4, 5, 3, 2.4) + windows(3, 47.4, 42.4, 5, 3, 2), white),
    pen('M28 0V8M54 0V8', ink, 0.7),
    solid('M25.6 8H30.4L29.4 12H26.6Z', sun),
    solid('M51.6 8H56.4L55.4 12H52.6Z', sun),
    solid('M0 46H76V48H0Z'),
    // the marble table
    solid('M8 60a30 7 0 1 0 60 0v2a30 7 0 1 1-60 0Z'),
    solid('M8 60a30 7 0 1 0 60 0a30 7 0 1 0-60 0Z', white),
    pen('M14 58Q24 55.6 34 56M44 63Q54 63 60 61', sand, 0.8),
    solid('M36 68H40V76H36Z'),
    // the saucer, the glass and its three layers: coffee, chocolate, cream
    solid('M26 60.4a12 2.6 0 1 0 24 0a12 2.6 0 1 0-24 0Z', sand),
    pen('M26 60.4a12 2.6 0 1 0 24 0a12 2.6 0 1 0-24 0Z', ink, 0.6),
    solid('M33 59.6Q38 57.4 43 59.6Z', white),
    pen('M33 59.6Q38 57.4 43 59.6M38 58V50', ink, 0.8),
    solid(layer(42, 50)),
    solid(layer(36, 42), brick),
    solid(layer(31, 36), white),
    solid('M28.6 31Q38 26.4 47.4 31Z', white),
    pen(`M28.6 31Q38 26.4 47.4 31M${layer(31, 50).slice(1)}`, ink, 0.8),
    pen('M30.8 33.6Q31.2 40 32.6 45', white, 0.8),
    pen('M28 30.6H48', ink, 0.7),
    // a spoon and a gianduiotto
    pen('M47 59 56 55', ink, 0.9),
    solid('M57.6 61 60.6 57.6 63.6 61Z', brick),
    pen('M57.6 61 60.6 57.6 63.6 61Z', ink, 0.6),
  )
}

// ---- Genoa • the Lanterna, the coloured houses of Boccadasse, the Bigo and the galleon.
function lanterna() {
  const corbels = (x0, x1, y) => repeat(Math.round((x1 - x0) / 2.2), (i) => `M${n(x0 + 1.1 + i * 2.2)} ${y}v1.4`)
  return flat(
    skyPrint(15, 15, 8, 'M0 27H24M48 9H76M56 12H70'),
    gulls(56, 24, 0.75),
    // cranes and the far quay
    pen('M60 52V30M56 32H72M60 30 72 32M66 32V38M70 52V36M68 38H76', dusk, 1.1),
    solid('M54 52V48H76V52Z', dusk),
    water(52),
    // the rock and the two square towers, a gallery on each
    solid('M18 60 25 52H51L58 60Z'),
    pen('M21 58H55M25 55H51', dusk, 0.8),
    solid(box(30, 34, 16, 18), white),
    solid(box(42, 34, 4, 18), sand),
    solid(windows(2, 33, 38, 6, 1.6, 3) + windows(2, 33, 45, 6, 1.6, 3)),
    solid('M28.6 34V30.6H47.4V34Z', white),
    solid(merlons(28.6, 47.4, 30.6, 1.6, 1.6, 1.2), white),
    pen(corbels(28.6, 47.4, 34), ink, 0.6),
    pen('M28.6 34H47.4M28.6 30.6H47.4M30 34V52M46 34V52', ink, 0.8),
    solid(box(32.4, 15, 11.2, 15.6), white),
    solid(box(40.6, 15, 3, 15.6), sand),
    solid(windows(1, 35.2, 19, 0, 1.4, 2.6) + windows(1, 35.2, 25, 0, 1.4, 2.6)),
    solid('M31.2 15V12H44.8V15Z', white),
    solid(merlons(31.2, 44.8, 12, 1.4, 1.4, 1.1), white),
    pen(corbels(31.2, 44.8, 15), ink, 0.6),
    pen('M31.2 15H44.8M31.2 12H44.8M32.4 15V30.6M43.6 15V30.6', ink, 0.8),
    // the lantern and its dome
    solid(box(35, 6, 6, 5.4), sun),
    pen('M35 6V11.4M38 6V11.4M41 6V11.4M34.4 11.4H41.6', ink, 0.7),
    solid('M34.4 6.2Q38 1.4 41.6 6.2Z', accent),
    pen('M38 2.6V0.4', ink, 0.8),
    // a ferry putting out
    solid('M2 60H24L21 65H5Z'),
    solid('M5 60V56H20L22 60Z', white),
    solid(windows(4, 7, 57, 3.4, 2, 1.6)),
    solid('M14 56V52.6H17V56Z', brick),
    pen('M4 67H18M30 64H44M36 68H56M8 71H26', sun, 1.2),
  )
}

function boccadasse() {
  const house = (x, w, top, c, cols) => {
    const pitch = n((w - 2) / cols)
    const rows = Math.floor((54 - top - 4) / 6.4)
    return flat(
      solid(box(x, top, w, 60 - top), c),
      solid(`M${x - 0.6} ${top + 0.4}L${n(x + w / 2)} ${n(top - 2.6)}L${x + w + 0.6} ${top + 0.4}Z`),
      solid(repeat(rows, (r) => windows(cols, n(x + 1 + pitch / 2 - 1.3), n(top + 4 + r * 6.4), pitch, 2.6, 3.6)), accent),
      pen(repeat(rows, (r) => row(cols, n(x + 1 + pitch / 2), pitch, (a) => `M${a} ${n(top + 4 + r * 6.4)}v3.6`)), ink, 0.5),
    )
  }
  return flat(
    skyPrint(66, 12, 6.5, 'M30 8H52M38 11H60M60 26H76'),
    gulls(50, 20, 0.75),
    // the headland across the cove
    solid('M48 60V44Q56 38 66 40Q72 41 76 44V60Z', dusk),
    solid('M60 44V39H66V44Z', white),
    solid('M59.4 39.4 63 37 66.6 39.4Z', brick),
    // the houses climbing from the beach, tall and coloured
    house(0, 11, 12, sun, 2),
    house(11, 10, 18, brick, 2),
    house(21, 11, 14, sand, 2),
    house(32, 9, 24, white, 2),
    house(41, 10, 30, sun, 2),
    house(51, 8, 40, brick, 1),
    water(56),
    // the pebble beach and the boats drawn up on it
    solid('M0 60H40Q48 62 52 68L54 76H0Z', sand),
    pen('M0 60H40Q48 62 52 68', white, 1),
    solid('M6 66Q14 70.6 24 66L23 64H7Z', white),
    pen('M6.6 65.6Q14 69 23.6 65.6', accent, 1),
    solid('M26 71Q34 75.6 44 71L43 69H27Z', brick),
    pen('M26.6 70.6Q34 74 43.6 70.6', white, 0.9),
    pen('M8 64V60M40 69V65', ink, 0.8),
    solid('M58 64Q64 67.6 72 64L71 62.6H59Z', white),
    pen('M58.6 63.6Q64 66.4 71.6 63.6', brick, 0.9),
    pen('M56 70H70M60 73H74', sun, 1.1),
  )
}

function portoAntico() {
  const arm = (x, y) => flat(pen(`M54 64L${x} ${y}`, ink, 2.6), pen(`M54 64L${x} ${y}`, white, 1.5))
  return flat(
    skyPrint(17, 15, 8, 'M0 27H26M44 6H62M50 9H68'),
    // the old town banked up behind the harbour
    solid('M0 54V36L5 34 10 37 16 31 22 34 28 30 34 33 40 29 46 32V54Z', dusk),
    solid(windows(3, 2, 40, 5, 1.4, 2) + windows(3, 18, 37, 5, 1.4, 2) + windows(3, 32, 36, 5, 1.4, 2) + windows(4, 4, 46, 5.6, 1.4, 2) + windows(3, 28, 44, 5, 1.4, 2), sky),
    // Piano's Bigo: white derrick arms, the panoramic lift on one of them
    pen('M38 12 46 54M62 6 70 52M74 22 74 52', ink, 0.5),
    arm(38, 12),
    arm(62, 6),
    arm(74, 22),
    arm(46, 30),
    disc(49.4, 44, 2.4, white),
    pen(circle(49.4, 44, 2.4), ink, 0.7),
    solid('M56 54Q62 46 68 54ZM64 54Q70 47 76 54Z', white),
    pen('M56 54Q62 46 68 54M64 54Q70 47 76 54', ink, 0.7),
    water(54),
    // the galleon Neptune at her berth
    pen('M12 58V22M22 58V18M31 58V28', ink, 1.1),
    pen('M7 30H17M16 25H28M26 33H36M8 38H16M17 34H27M27 40H35', ink, 0.9),
    pen('M12 22 2 58M22 18 4 54M22 18 34 56M31 28 38 56', ink, 0.45),
    solid('M2 58V52H10V56H34L38 54 37 58 33 66H8Z', brick),
    solid('M2 58H37L36 60H3Z', sun),
    pen('M5 62H34M3 55H9', sun, 0.8),
    solid(windows(5, 12, 59.6, 4.4, 1.6, 1.6)),
    solid('M54 62H56V54H52Z', white),
    pen('M40 66h18M44 70h14M6 70h18M12 73h16', sun, 1.2),
  )
}

// ---- Palermo • San Cataldo's red domes, Mondello under Monte Pellegrino, citrus at Ballarò.
function palm(x, y, h, lean = 3) {
  const top = [n(x + lean), n(y - h)]
  const fronds = [[-11, 4], [-8, -2], [-3, -5], [3, -5], [8, -2], [11, 4], [-6, 6], [6, 6]]
  return flat(
    pen(`M${x} ${y}Q${n(x + lean * 0.2)} ${n(y - h * 0.6)} ${top[0]} ${top[1]}`, ink, 1.6),
    pen(fronds.map(([dx, dy]) => `M${top[0]} ${top[1]}Q${n(top[0] + dx * 0.5)} ${n(top[1] + dy - 3)} ${n(top[0] + dx)} ${n(top[1] + dy)}`).join(''), accent, 1.7),
    disc(top[0], n(top[1] + 0.8), 1.2, brick),
  )
}

function sanCataldo() {
  const dome = (x) => flat(
    solid(box(x - 5, 33, 10, 3.4), sand),
    solid(windows(2, x - 3, 33.8, 4.4, 1.6, 1.8)),
    solid(`M${x - 5.2} 33.4Q${x - 5.2} 25.4 ${x} 25Q${x + 5.2} 25.4 ${x + 5.2} 33.4Z`, brick),
    pen(`M${x - 2.4} 27Q${x - 3.6} 30 ${x - 3.6} 33.4`, white, 0.6),
  )
  return flat(
    skyPrint(17, 14, 8, 'M0 26H26M44 8H66M52 11H74'),
    gulls(48, 18, 0.75),
    // the Martorana's bell tower behind
    solid('M58 66V18H72V66Z', sand),
    solid(arcade(2, 59.8, 30, 6, 3.4, 6) + arcade(2, 59.8, 42, 6, 3.4, 7) + arcade(2, 59.8, 55, 6, 3.4, 8)),
    pen('M58 31H72M58 44H72M58 57H72M57.4 18H72.6', ink, 0.9),
    solid(merlons(58, 72, 18, 1.6, 1.8, 1.2), sand),
    // San Cataldo: a golden block, blind arcades, three red domes in a row
    solid('M10 66V36H54V66Z', sand),
    solid(merlons(10.2, 54, 36.4, 1.4, 1.6, 1), sand),
    pen(repeat(5, (i) => `M${n(12 + i * 8.4)} 64V47Q${n(15.6 + i * 8.4)} 40.6 ${n(19.2 + i * 8.4)} 47V64`), brick, 0.9),
    solid(repeat(5, (i) => arch(n(14.6 + i * 8.4), 52, 2, 4.4))),
    solid(arch(28.6, 66, 6.8, 11)),
    pen('M10 36.4H54M10 40H54', ink, 0.8),
    dome(19),
    dome(32),
    dome(45),
    palm(5, 66, 30, 2),
    palm(58, 66, 24, -2),
    solid('M0 66H76V76H0Z'),
    pen('M3 70H30M38 72H72', sand, 1),
  )
}

function mondello() {
  const umbrella = (x, y, c) => flat(
    pen(`M${x} ${y}V${y + 7}`, ink, 0.9),
    solid(`M${x - 6} ${y}Q${x} ${y - 6} ${x + 6} ${y}Z`, white),
    solid(`M${x - 2} ${y}Q${x} ${y - 6} ${x + 2} ${y}Z`, c),
    pen(`M${x - 6} ${y}H${x + 6}`, ink, 0.7),
  )
  return flat(
    skyPrint(58, 14, 8, 'M28 7H46M34 10H52M62 28H76'),
    gulls(44, 22, 0.75),
    // Monte Pellegrino over the bay
    solid('M0 48V28Q4 18 14 16Q22 15 28 22Q34 30 42 36Q52 42 62 46L66 48Z', dusk),
    pen('M8 22Q14 20 18 24M22 30Q28 32 32 36', ink, 0.6),
    water(46),
    // the old bathing house out on its piles
    pen('M40 46V52M46 46V52M52 46V52M58 46V52M64 46V52', ink, 1),
    solid('M38 46V38H66V46Z', white),
    solid('M36.6 46H67.4V47.6H36.6Z'),
    solid(arcade(5, 41, 46, 5, 2.8, 5)),
    solid('M38 38Q38 32.6 41 32.4Q44 32.6 44 38ZM60 38Q60 32.6 63 32.4Q66 32.6 66 38ZM47 38Q47 29 52 28.6Q57 29 57 38Z', accent),
    pen('M41 32.4V30M63 32.4V30M52 28.6V25.6M37.4 38H66.6', ink, 0.8),
    pen('M38 56h10M54 56h12M42 60h20', white, 0.9),
    // the beach and its umbrellas
    solid('M0 76V62Q30 56 76 61V76Z', sand),
    pen('M0 62Q30 56 76 61', white, 1.4),
    umbrella(12, 64, brick),
    umbrella(30, 63, accent),
    umbrella(50, 64, brick),
    pen('M2 72H22M36 73H70', brick, 0.9),
    solid('M14 52Q20 55 28 52L27 50.6H15Z', white),
    pen('M21 50.6V46', ink, 0.7),
  )
}

function ballaro() {
  const crate = (x, y, w, fruit) => flat(
    solid(box(x, y, w, 6), sand),
    pen(`${box(x, y, w, 6)}M${x} ${y + 3}H${x + w}`, ink, 0.7),
    solid(repeat(Math.floor(w / 3.2), (i) => circle(n(x + 1.8 + i * 3.2), n(y - 0.6), 1.5)) + repeat(Math.floor(w / 3.2) - 1, (i) => circle(n(x + 3.4 + i * 3.2), n(y - 2.6), 1.5)), fruit),
  )
  return flat(
    skyPrint(14, 12, 7, 'M0 22H20M26 6H40'),
    // the Carmine's majolica dome over the market
    solid('M44 34V25H72V34Z', sand),
    solid(windows(4, 46.6, 27, 6.4, 2, 4.4)),
    solid('M44 25Q44 8 58 7Q72 8 72 25Z', sun),
    pen('M45.6 20 50 17 54 20 58 17 62 20 66 17 70.4 20M47.4 14.6 51 12 55 14.6 58 12 61 14.6 65 12 68.6 14.6', accent, 1.1),
    pen('M58 7V25M51 9Q48 15 47.6 25M65 9Q68 15 68.4 25', white, 0.7),
    pen('M44 25Q44 8 58 7Q72 8 72 25H44', ink, 0.8),
    solid('M56 7.4V3.6H60V7.4Z', sand),
    pen('M55.6 3.6H60.4M58 3.6V1', ink, 0.8),
    // houses with balconies
    solid('M0 40V18H20V22H32V40ZM72 40V30H76V40Z', brick),
    solid(windows(3, 2, 22, 6, 2.4, 4) + windows(2, 22, 26, 5, 2.4, 4), ink),
    pen('M1 27.4H19M21 31.4H31', ink, 0.9),
    // the striped awning, scalloped
    solid('M-2 36H78V44H-2Z', white),
    solid(repeat(10, (i) => box(i * 8 - 2, 36, 4, 8)), brick),
    solid('M-2 44' + repeat(10, (i) => `Q${i * 8 + 2} ${48} ${i * 8 + 6} 44`) + 'Z', white),
    solid(repeat(10, (i) => `M${i * 8 - 2} 44Q${i * 8} 46.6 ${i * 8 + 2} 44.6V44Z`), brick),
    pen('M-2 36H78', ink, 1),
    // bulbs on their flexes
    pen('M14 46V51M38 46V50M62 46V51', ink, 0.6),
    disc(14, 52, 1.3, white),
    disc(38, 51, 1.3, white),
    disc(62, 52, 1.3, white),
    // the stall: lemons, oranges, blood oranges
    solid('M0 76V58H76V76Z', dusk),
    crate(2, 61, 22, sun),
    crate(26, 59, 24, brick),
    crate(52, 61, 22, sun),
    crate(10, 69, 24, brick),
    crate(40, 69, 24, sun),
    pen('M0 76H76', ink, 1.6),
  )
}

// ---- Siena • the Campo under the Mangia, the striped Duomo, the clay hills to the south.
/** Dark tree clumps, each standing on [x, y] and s wide. */
const clumps = (spots) => spots.map(([x, y, s]) => `M${x} ${y}q${n(-s * 0.15)} ${n(-s * 0.55)} ${n(s * 0.2)} ${n(-s * 0.7)}q0 ${n(-s * 0.5)} ${n(s * 0.45)} ${n(-s * 0.4)}q${n(s * 0.45)} ${n(-s * 0.1)} ${n(s * 0.45)} ${n(s * 0.4)}q${n(s * 0.35)} ${n(s * 0.15)} ${n(s * 0.25)} ${n(s * 0.7)}Z`).join('')

function campo() {
  const trifore = (x, y) => solid(lancet(x, y, 1.4, 3.4) + lancet(n(x + 1.9), y, 1.4, 3.4) + lancet(n(x + 3.8), y, 1.4, 3.4))
  return flat(
    skyPrint(60, 14, 8, 'M28 8H48M34 11H54M56 28H76'),
    gulls(36, 16, 0.75),
    // the houses round the shell
    solid('M62 54V34H68V30H76V54Z', dusk),
    solid(windows(2, 64, 37, 4, 1.4, 2.4) + windows(2, 64, 43, 4, 1.4, 2.4), sky),
    // the Palazzo Pubblico: stone below, brick above, crenellated
    solid('M16 54V32H28V24H52V32H64V54Z', brick),
    solid(merlons(16, 28, 32, 1.6, 1.8, 1.2) + merlons(28, 52, 24, 1.6, 1.8, 1.2) + merlons(52, 64, 32, 1.6, 1.8, 1.2), brick),
    solid('M16 54V46H64V54Z', white),
    solid(arcade(8, 17.6, 54, 5.8, 3.4, 6, lancet)),
    pen('M16 46H64M28 32V46M52 32V46', ink, 0.7),
    ...[19.2, 30.6, 42.6, 54.6].map((x) => trifore(x, 41)),
    ...[30.6, 42.6].map((x) => trifore(x, 33)),
    ...[19.2, 54.6].map((x) => trifore(x, 38.4 - 3.4)),
    disc(40, 28.6, 2, white),
    // the Torre del Mangia: a brick shaft, its white crown and the bell cage on top
    solid(box(10, 13, 6, 41), brick),
    solid(box(14.4, 13, 1.6, 41)),
    solid(box(8.4, 9.4, 9.2, 3.6), white),
    pen('M9.4 13v1.2M11.2 13v1.2M13 13v1.2M14.8 13v1.2M16.6 13v1.2', ink, 0.6),
    solid(merlons(8.4, 17.6, 9.4, 1.2, 1.2, 0.8), white),
    solid('M10.4 8.2V3.6H15.6V8.2Z', white),
    solid(arch(11.8, 8.2, 2.4, 3.6)),
    solid('M10 3.8 13 1 16 3.8Z'),
    pen('M13 1V-1', ink, 0.8),
    solid(box(11.8, 20, 1.2, 2.6) + box(11.8, 30, 1.2, 2.6) + box(11.8, 40, 1.2, 2.6)),
    // the shell of the Campo, its nine stone ribs running down to the Palazzo
    solid('M-2 76V56Q38 52 78 56V76Z', brick),
    pen('M-2 56Q38 52 78 56', white, 1.4),
    pen(repeat(9, (i) => `M${n(26 + i * 3.5)} 56.6L${n(-16 + i * 13.5)} 78`), white, 0.9),
    pen('M0 64Q38 59 76 64M0 72Q38 66 76 72', sand, 0.6),
  )
}

function duomoSiena() {
  const stripes = (x, y0, y1, w) => solid(repeat(Math.floor((y1 - y0) / 3), (i) => box(x, n(y0 + 1.5 + i * 3), w, 1.5)))
  const lights = (cx, y, k) => solid(repeat(k, (i) => lancet(n(cx - (k * 1.8) / 2 + 0.3 + i * 1.8), y, 1.2, 3.6)))
  return flat(
    skyPrint(14, 13, 7.5, 'M0 24H20M40 7H60M46 10H66'),
    gulls(28, 6, 0.7),
    // the campanile: black and white bands, a light more on every storey
    solid(box(58, 12, 10, 52), white),
    stripes(58, 12, 64, 10),
    ...[[62, 1], [53, 2], [44, 3], [35, 4], [26, 5]].map(([y, k]) => flat(solid(box(58.6, y - 5, 8.8, 5.4), white), lights(63, y, k))),
    solid('M57.4 12.4 63 2 68.6 12.4Z'),
    pen('M57.4 12.4V8M68.6 12.4V8M63 2V0', ink, 1),
    // the dome behind: a striped drum, the cupola and its gilded lantern
    solid(box(36, 20, 18, 7), white),
    stripes(36, 20, 27, 18),
    solid('M36.4 20Q36.4 9.6 45 9Q53.6 9.6 53.6 20Z', accent),
    pen('M45 9V20M40.6 10.6Q39.4 15 39.4 20M49.4 10.6Q50.6 15 50.6 20', white, 0.6),
    solid('M43.4 9.2V5.6H46.6V9.2Z', sun),
    pen('M45 5.6V3.6', ink, 0.8),
    // the marble front: three portals, the rose window, gables of gold mosaic, pinnacles
    solid('M4 66V36L10 30L16 36V26L27 16L38 26V36L44 30L50 36V66Z', white),
    solid('M7.6 36 10 33.4 12.4 36ZM40.6 36 44 32.6 47.4 36ZM20 31 27 23.6 34 31Z', sun),
    pen('M4 36 10 30 16 36M38 36 44 30 50 36M16 26 27 16 38 26M4 46H50', brick, 0.9),
    solid('M3 36 4 23 5 36ZM15 26 16 16 17 26ZM37 26 38 16 39 26ZM49 36 50 23 51 36ZM26.2 16.4 27 11 27.8 16.4Z'),
    pen('M4 36V30M16 36V26M38 36V26M50 36V30', ink, 1.6),
    disc(27, 38, 4.8, white),
    pen(`${circle(27, 38, 4.8)}${circle(27, 38, 1.4)}M27 33.2V42.8M22.2 38H31.8M23.6 34.6 30.4 41.4M30.4 34.6 23.6 41.4`, ink, 0.7),
    solid(arch(22, 66, 10, 16) + arch(7, 66, 6, 12) + arch(41, 66, 6, 12)),
    pen(`M21 66V56Q21 49 27 49Q33 49 33 56V66M6 66V58.6Q6 53 10 53Q14 53 14 58.6V66M40 66V58.6Q40 53 44 53Q48 53 48 58.6V66`, sun, 1),
    pen('M4 66V36M50 66V36', ink, 0.8),
    solid('M0 66H76V76H0Z'),
    pen('M0 68H76', white, 1),
    pen('M4 72H30M40 72H70', sand, 0.9),
  )
}

function crete() {
  const road = [[44, 78], [34, 70], [46, 62], [54, 56], [46, 50], [52, 45]]
  const rd = `M${road[0].join(' ')}` + road.slice(1).map(([x, y], i) => { const p = road[i]; return `Q${n((p[0] + x) / 2 + (i % 2 ? 6 : -6))} ${n((p[1] + y) / 2)} ${x} ${y}` }).join('')
  return flat(
    skyPrint(58, 16, 9, 'M0 9H22M6 12H28M34 28H48'),
    gulls(24, 22, 0.75),
    // Siena on its ridge far off: the Mangia, the Duomo, its tower
    solid('M0 40Q8 36 14 37V34H17V32.6H20V34H25V32.8H27V34H38V33H41V35H44Q56 35 76 40V46H0Z', dusk),
    solid('M21 34V21H22.6V34ZM20.4 21.2H23.2V19.8H20.4ZM21.2 19.8V18.2H22.4V19.8ZM28 33.4Q28 28.6 31 28.4Q34 28.6 34 33.4ZM30.5 28.6V26.8H31.5V28.6ZM35.4 33.6V25.2H37.6V33.6ZM35 25.4 36.5 22.4 38 25.4Z', dusk),
    // the clay hills: wheat, then grass, then ploughed land
    solid('M0 54Q16 42 34 46Q52 50 76 42V76H0Z', sun),
    pen('M2 52Q16 44 32 48M40 49Q56 50 74 45M4 58Q18 50 30 53', sand, 0.8),
    solid('M0 62Q22 52 42 58Q60 63 76 54V76H0Z', sand),
    pen('M2 64Q22 55 40 61M48 62Q62 64 74 58', white, 0.8),
    solid('M0 70Q20 62 38 68Q56 73 76 66V76H0Z', brick),
    pen('M0 73Q20 66 38 71Q56 76 76 70M8 76Q24 70 38 74', sand, 0.8),
    // the white road winding up between cypresses to the farm
    pen(rd, white, 2.2),
    cypress(38, 68, 0.5),
    cypress(30, 72, 0.6),
    cypress(42, 61, 0.42),
    cypress(51, 58, 0.36),
    cypress(56, 52, 0.32),
    cypress(49, 49, 0.28),
    solid('M50 45V40H60V45Z', sand),
    solid('M49.4 40.4 55 37.6 60.6 40.4Z', brick),
    solid('M56 40V36H59V40Z', sand),
    solid('M55.6 36.2 57.5 34.8 59.4 36.2Z', brick),
    solid(windows(2, 51.6, 41.4, 3, 1, 1.6)),
  )
}

// ---- Como • a launch on the lake, the funicular to Brunate, the Duomo and the Broletto.
function lago() {
  return flat(
    skyPrint(60, 13, 7.5, 'M0 8H22M6 11H28M40 24H56'),
    gulls(32, 14, 0.75),
    // the mountains, fold on fold
    solid('M0 40L12 22 20 28 32 14 44 26 54 18 66 28 76 22V48H0Z', dusk),
    solid('M0 48V34Q8 30 16 35Q24 40 32 48ZM44 48Q54 34 64 35Q72 36 76 40V48Z'),
    solid(clumps([[2, 40, 5], [8, 42, 4.6], [60, 41, 4.6], [66, 42, 5], [71, 43, 4], [52, 44, 4]]), accent),
    pen('M0 48H76', white, 0.9),
    // a village on the far shore
    solid('M30 48V44H34V48ZM35 48V43H40V48ZM41 48V45H44V48Z', white),
    solid('M29.6 44.2 32 42.4 34.4 44.2ZM34.6 43.2 37.5 41 40.4 43.2ZM40.6 45.2 42.5 43.6 44.4 45.2Z', brick),
    water(48),
    // a villa at the water's edge, its loggia, terrace and cypresses
    solid('M0 54V38H20V54Z', sand),
    solid('M-1 38.6 4 34H16L21 38.6Z', brick),
    solid(arcade(3, 2.6, 46, 5.6, 3.2, 5) + windows(3, 3.2, 40.4, 5.6, 2, 2.6)),
    solid('M-1 54H23V56H-1Z', white),
    pen('M0 52.6H22M1 52.6V54M5 52.6V54M9 52.6V54M13 52.6V54M17 52.6V54M21 52.6V54', ink, 0.6),
    cypress(25, 54, 0.56),
    cypress(29, 54, 0.42),
    pen('M4 58h12M2 61h8', sand, 1),
    // the wooden launch and her wake
    solid('M30 62H66Q71 62 75 58.6L73 63.6Q71 67 65 67H32Z', brick),
    pen('M30 62H66Q71 62 75 58.6', sand, 1),
    pen('M33 64.4H68', sand, 0.6),
    solid('M47 62 49.4 57.6H55L55.4 62Z', sky),
    pen('M47 62 49.4 57.6H55L55.4 62', white, 0.8),
    solid('M40 62V59.6Q40 58 41.6 58Q43.2 58 43.2 59.6V62Z'),
    pen('M30 63.4 6 60M31 66 8 69M14 64H24', white, 0.9),
    pen('M44 70h18M50 73h14', sun, 1.1),
  )
}

function funicolare() {
  const k = -0.62
  const y = (x) => n(74 + k * x)
  const car = flat(
    solid(box(0, -11, 20, 11), brick),
    solid(box(0, -6.2, 20, 1.4), white),
    solid(windows(4, 1.4, -9.6, 4.8, 3.4, 3.2), sky),
    pen('M5.6 -11V0M10.4 -11V0M15.2 -11V0', ink, 0.5),
    solid(box(-0.6, -12.4, 21.2, 1.6)),
    solid(box(-0.4, 0, 20.8, 1.2)),
  )
  return flat(
    skyPrint(17, 15, 8.5, 'M0 28H24M30 8H48M36 11H52'),
    gulls(38, 18, 0.75),
    // the wooded hill climbing to Brunate
    solid('M0 76V56Q28 36 50 20Q62 12 76 8V76Z', accent),
    solid(clumps([[6, 54, 5], [14, 50, 4.6], [24, 44, 5], [34, 37, 4.4], [44, 30, 4.4], [54, 22, 4], [62, 17, 4], [20, 62, 5], [44, 50, 5], [58, 40, 5], [68, 32, 5], [62, 58, 5], [52, 66, 5], [70, 48, 4.6], [34, 70, 4.6]])),
    // Brunate on the crest and the Volta lighthouse
    solid('M56 16V11H62V16ZM62 14V9H68V14Z', white),
    solid('M55.4 11.2 59 8.6 62.6 11.2ZM61.4 9.2 65 6.6 68.6 9.2Z', brick),
    solid('M70 12V3H73V12Z', white),
    solid(box(69.6, 1.2, 3.8, 2), sun),
    pen('M70 12V3H73V12M69.4 3.2H73.6', ink, 0.6),
    // the track and its sleepers
    pen(`M-2 ${y(-2)}L78 ${y(78)}`, sand, 3.4),
    pen(repeat(20, (i) => { const x = -1 + i * 4; return `M${x} ${y(x) + 0.4}l1.2 1.6` }), ink, 0.6),
    pen(`M-2 ${y(-2) - 0.6}L78 ${y(78) - 0.6}`, ink, 0.9),
    // the car, its floor along the slope and its walls upright
    group(slope(29, y(29) - 1.4, k), car),
    // Como's roofs and the Duomo's dome at the foot
    solid('M0 76V66H8V62H18V68H24V76Z', sand),
    solid('M-1 66.4 4 63 9 66.4ZM7 62.4 13 58.6 19 62.4Z', brick),
    solid('M2 66V62.6Q2 58 6 57.6Q10 58 10 62.6V66Z', accent),
    solid(windows(2, 9.6, 64, 4, 1.4, 2) + windows(2, 1.6, 69, 4, 1.4, 2) + windows(2, 12, 70, 4, 1.4, 2)),
  )
}

function duomoComo() {
  return flat(
    skyPrint(64, 12, 7, 'M0 9H18M42 8H58M48 11H62'),
    gulls(26, 8, 0.7),
    // Juvarra's dome behind
    solid(box(46, 22, 20, 6), white),
    solid(windows(4, 48, 23.4, 4.6, 1.6, 3)),
    solid('M46 22Q46 8 56 7.4Q66 8 66 22Z', accent),
    pen('M56 7.4V22M51.4 9Q50 15 50 22M60.6 9Q62 15 62 22', white, 0.6),
    solid('M54.4 7.6V3.6H57.6V7.6Z', white),
    pen('M54 3.6H58M56 3.6V1.4', ink, 0.8),
    // the cathedral front: marble, pinnacled piers, a rose window, three portals
    solid('M22 66V28L41 18L60 28V66Z', white),
    pen('M22 28 41 18 60 28', brick, 1),
    solid(box(22, 28, 2.4, 38) + box(32.6, 24, 2.4, 42) + box(47, 24, 2.4, 42) + box(57.6, 28, 2.4, 38), sand),
    solid('M22 28 23.2 21 24.4 28ZM32.6 24 33.8 15 35 24ZM47 24 48.2 15 49.4 24ZM57.6 28 58.8 21 60 28Z'),
    solid(repeat(3, (i) => box(22.6, 34 + i * 10, 1.2, 3) + box(33.2, 32 + i * 10, 1.2, 3) + box(47.6, 32 + i * 10, 1.2, 3) + box(58.2, 34 + i * 10, 1.2, 3))),
    disc(41, 36, 4.6, white),
    pen(`${circle(41, 36, 4.6)}${circle(41, 36, 1.3)}M41 31.4V40.6M36.4 36H45.6M37.8 32.8 44.2 39.2M44.2 32.8 37.8 39.2`, ink, 0.7),
    solid(lancet(27, 50, 3, 9) + lancet(52, 50, 3, 9)),
    solid(arch(37, 66, 8, 13) + arch(26.2, 66, 4.4, 8) + arch(51.4, 66, 4.4, 8)),
    pen('M36 66V57Q36 52 41 52Q46 52 46 57V66', sun, 0.9),
    pen('M22 46H60', brick, 0.9),
    // the Torre del Comune behind the Broletto
    solid(box(3, 9, 10, 30), brick),
    solid(merlons(2.6, 13.4, 9, 1.6, 2, 1.4), brick),
    solid(arcade(2, 4.6, 18, 3.8, 2.4, 5)),
    pen('M2.6 9H13.4M3 20H13', ink, 0.8),
    // the Broletto, banded in white, grey and red, open below
    solid('M0 66V36H20V66Z', white),
    solid(repeat(5, (i) => box(0, 37 + i * 3.6, 20, 1.2)), brick),
    solid(repeat(4, (i) => box(0, 38.8 + i * 3.6, 20, 0.8)), dusk),
    solid('M0 52V36H20V52Z' === '' ? '' : box(2.4, 40, 15.2, 8.8), white),
    solid(lancet(3.4, 48, 3.2, 7.4) + lancet(8.4, 48, 3.2, 7.4) + lancet(13.4, 48, 3.2, 7.4)),
    solid(lancet(1.6, 66, 7.4, 12) + lancet(11, 66, 7.4, 12)),
    pen('M0 36H20M0 52H20M20 36V66', ink, 0.8),
    solid('M0 66H76V76H0Z'),
    pen('M3 70H30M38 72H72', sand, 1),
  )
}

// ---- Trieste • Miramare on its point, the square open to the sea, the Canal Grande.
function miramare() {
  return flat(
    skyPrint(16, 15, 8.5, 'M30 8H52M36 11H58M0 30H10'),
    gulls(52, 12, 0.75),
    // the park's dark trees behind
    solid(clumps([[40, 40, 9], [50, 38, 10], [60, 37, 9], [68, 38, 9], [72, 42, 6]]), dusk),
    solid('M38 46V38H76V46Z', dusk),
    water(46),
    // the white castle: its block, the square tower on the point, a corner turret
    solid('M34 48V28H64V48Z', white),
    solid(box(56, 28, 8, 20), sand),
    solid(merlons(33.6, 64.4, 28, 2, 2, 1.4), white),
    solid(box(24, 16, 12, 32), white),
    solid(box(32, 16, 4, 32), sand),
    solid(merlons(23.6, 36.4, 16, 2, 2.2, 1.4), white),
    solid('M62 48V22H68V48Z', white),
    solid(merlons(61.6, 68.4, 22, 1.6, 2, 1), white),
    solid(arcade(4, 37, 37, 4.6, 2.4, 5.4) + arcade(4, 37, 45, 4.6, 2.4, 5.4) + arcade(2, 26.4, 26, 4.4, 2.4, 5) + arcade(2, 26.4, 36, 4.4, 2.4, 5) + arch(28.6, 48, 3, 6) + windows(1, 64, 30, 0, 2, 3.6) + windows(1, 64, 38, 0, 2, 3.6)),
    pen('M24 16V48M36 16V28M34 28H64M62 22V48M68 22V48', ink, 0.7),
    // the terrace on the rocks
    solid('M18 52 22 48H72L76 52Z'),
    pen('M22 49.6H72', white, 0.8),
    pen('M30 56h20M34 59h12M38 62h6', white, 1),
    // a sail on the gulf
    solid('M8 58H20L18 61H10Z'),
    solid('M14 57V44L20 57Z', white),
    solid('M13 57V47L9.6 57Z', sand),
    pen('M13.4 57V43', ink, 0.7),
    pen('M50 68h18M4 66h16M24 72h20', sun, 1.1),
  )
}

function unita() {
  const lamp = (x) => flat(pen(`M${x} 66V46M${x - 2.4} 47Q${x} 44.6 ${x + 2.4} 47`, ink, 0.9), disc(x - 2.4, 48, 1.2, sun), disc(x + 2.4, 48, 1.2, sun), disc(x, 44.6, 1.2, sun))
  return flat(
    skyPrint(62, 11, 6.5, 'M0 8H20M6 11H26M44 22H58'),
    gulls(24, 6, 0.7),
    // the palaces down the sides of the square
    solid('M0 56V20L9 26V50Z', white),
    solid(quadRows(0, 9, 20, 26, 56, 50, 3), ink),
    solid('M76 56V18L67 25V50Z', brick),
    solid('M76 26 67 31V32L76 27.4Z', sun),
    solid(quadRows(76, 67, 18, 25, 56, 50, 3), ink),
    // the town hall facing the sea: two storeys, the clock tower in the middle
    solid(box(9, 30, 58, 20), sand),
    solid(arcade(11, 10.4, 50, 5.2, 2.8, 5.6)),
    solid(windows(11, 10.6, 37, 5.2, 2.4, 4) + windows(11, 10.6, 31.4, 5.2, 2.4, 2.6)),
    pen('M9 30H67M9 42H67', white, 1.1),
    pen('M9 29H67', ink, 0.8),
    solid(box(32, 12, 12, 18), sand),
    clock(38, 20, 3.6),
    solid('M33 12V8H43V12Z', white),
    solid(arcade(2, 34.4, 12, 4.8, 2.4, 3.6)),
    solid('M32.4 8.4Q38 1.4 43.6 8.4Z', accent),
    pen('M38 3.6V1.2M32 12H44', ink, 0.9),
    // the square, open to the sea, its lamps
    solid('M0 66V50H76V66Z', white),
    pen('M38 50 8 66M38 50 24 66M38 50V66M38 50 52 66M38 50 68 66M0 56H76M0 61H76', sand, 0.8),
    lamp(14),
    lamp(62),
    solid('M0 66H76V68H0Z'),
    water(68),
    pen('M6 71h14M50 73h18', sun, 1.1),
  )
}

/** Rows of windows on a wall seen at an angle: near edge x0 (top y0, bottom y2), far edge x1 (top y1, bottom y3). */
function quadRows(x0, x1, y0, y1, y2, y3, rows) {
  const at = (u, v) => [x0 + (x1 - x0) * u, (y0 + (y1 - y0) * u) * (1 - v) + (y2 + (y3 - y2) * u) * v]
  return repeat(rows, (r) => repeat(3, (c) => {
    const u0 = 0.12 + c * 0.3
    const u1 = u0 + 0.16
    const v0 = 0.12 + r * 0.26
    const v1 = v0 + 0.14
    return quad(at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1))
  }))
}

function canale() {
  const boat = (x, y, s, c, mast) => place(x, y, flat(
    solid('M-6 0H6L4.6 2H-4.6Z', c),
    mast ? pen('M0 0V-12', ink, 0.7) : [],
    mast ? pen('M0-12 5 0M0-10-4 0', ink, 0.35) : [],
  ), s)
  return flat(
    skyPrint(14, 13, 7, 'M0 24H22M44 6H62M50 9H70'),
    gulls(56, 18, 0.7),
    // Sant'Antonio Taumaturgo closing the canal: dome, pediment, six columns
    solid('M30 27Q30 16 38 15.4Q46 16 46 27Z', dusk),
    pen('M38 15.4V27M34 16.8Q33 21 33 27M42 16.8Q43 21 43 27', white, 0.6),
    solid('M36.6 15.6V12.6H39.4V15.6Z', white),
    solid('M23 32.6 38 25.4 53 32.6Z', sand),
    pen('M23 32.6 38 25.4 53 32.6Z', ink, 0.8),
    solid(box(24, 32.6, 28, 2.2), sand),
    solid(box(25, 34.8, 26, 10.6)),
    solid(repeat(6, (i) => box(n(25.8 + i * 4.5), 34.8, 1.8, 10.6)), white),
    solid('M22 45.4H54V47.6H22Z', sand),
    // the palazzi along both quays, receding
    solid('M0 62V8L24 28V48Z', sun),
    solid(quadRows(0, 24, 8, 28, 62, 48, 4)),
    pen('M0 8 24 28', ink, 1),
    solid('M76 62V10L52 28V48Z', sand),
    solid(quadRows(76, 52, 10, 28, 62, 48, 4)),
    pen('M76 10 52 28', ink, 1),
    // the quays and the canal between them
    solid('M0 62 24 48H52L76 62V76H0Z', white),
    solid('M14 76 33 48H43L62 76Z', accent),
    pen('M30 54h8M36 58h10M26 64h12M40 66h10M22 71h14M42 72h12', sky, 0.9),
    pen('M14 76 33 48M62 76 43 48', ink, 0.8),
    // boats moored along both quays
    boat(31, 52, 0.36, white, true),
    boat(45, 52, 0.36, brick, true),
    boat(27, 58, 0.55, brick, true),
    boat(49, 59, 0.55, white, true),
    boat(21, 67, 0.85, white, true),
    boat(56, 68, 0.85, brick, true),
  )
}

// ---- Valletta • the dome and the spire over Marsamxett, the wooden balconies, a luzzu.
function luzzuBoat(x, y, s) {
  return place(x, y, flat(
    solid('M-30 -4Q-28 8-16 8H18Q28 8 32-6L28-4.6Q20-1 0-1Q-20-1-30-4Z', accent),
    solid('M-29.4-1.6Q-20 1.6 0 1.6Q20 1.6 30.6-3L30-1Q20 4 0 4Q-20 4-28.6 1.4Z', sun),
    solid('M-28 2.6Q-20 5.2 0 5.2Q20 5.2 29-0.4L28 1.6Q22 7 0 7Q-20 7-26.6 5Z', brick),
    pen('M-30-4Q-20-1 0-1Q20-1 28-4.6', white, 0.9),
    pen('M28-4.6 33-14M-30-4-32-11', ink, 1.6),
    disc(33.4, -14.6, 1, sun),
    disc(-32.2, -11.6, 0.9, sun),
    solid('M14 0.8Q18-1.8 22 0.8Q18 3.2 14 0.8Z', white),
    disc(18, 0.8, 1.1, ink),
    pen('M13.6-1Q18-3.6 22.4-1', ink, 0.7),
  ), s)
}

function marsamxett() {
  const gallarija = (x, y, c) => flat(solid(box(x, y, 4.4, 4), c), solid(box(x + 0.7, y + 0.7, 3, 1.6), sky), solid(box(x - 0.3, y - 0.8, 5, 0.8)))
  return flat(
    skyPrint(14, 17, 8.5, 'M0 30H22M48 8H70M56 11H76'),
    gulls(34, 8, 0.7),
    // the houses along the ridge, honey stone
    solid('M0 48V38H10V34H20V40H40V36H48V40H60V36H70V38H76V48Z', sand),
    solid(windows(2, 2, 41, 4, 1.4, 2.4) + windows(2, 11.4, 37, 4, 1.4, 2.4) + windows(3, 41, 41, 5, 1.4, 2.4) + windows(2, 62, 41, 4, 1.4, 2.4) + windows(2, 70.4, 41, 3, 1.4, 2.4)),
    gallarija(13, 42, accent),
    gallarija(42, 44, brick),
    gallarija(62, 44, sun),
    // the Carmelite dome and its lantern
    solid(box(21, 30, 18, 10), sand),
    solid(windows(4, 23, 32.4, 4.2, 1.6, 4)),
    solid('M20.4 30.4Q20.4 14 30 13.4Q39.6 14 39.6 30.4Z', dusk),
    pen('M30 13.4V30M25 15.6Q23.4 22 23.4 30M35 15.6Q36.6 22 36.6 30', white, 0.6),
    pen('M20.4 30.4Q20.4 14 30 13.4Q39.6 14 39.6 30.4H20.4', ink, 0.7),
    solid('M28.4 13.6V9.6H31.6V13.6Z', sand),
    solid('M28 9.8Q30 6.6 32 9.8Z', dusk),
    pen('M30 7.4V5.6', ink, 0.8),
    // St Paul's spire
    solid(box(50, 24, 7, 16), sand),
    solid(lancet(52.2, 32, 2.6, 5) + lancet(52.2, 39, 2.6, 4)),
    solid('M49.6 24.4 53.5 3 57.4 24.4Z', sand),
    pen('M49.6 24.4 53.5 3 57.4 24.4M50 24V40M57 24V40M49.4 24.4H57.6', ink, 0.7),
    // the bastion rising sheer from the water
    solid('M0 60 1.6 48H74.4L76 60Z', sand),
    solid('M58 48H74.4L76 60H59Z', brick),
    pen('M1.4 50H74.6', ink, 0.9),
    pen('M6 54H30M36 57H54M60 53H70', brick, 0.6),
    water(60),
    luzzuBoat(54, 66, 0.42),
    pen('M6 66h14M10 70h16M48 72h18', sun, 1.1),
  )
}

function gallariji() {
  const balcony = (x, y, w, c) => {
    const k = Math.round(w / 3.2)
    const p = n((w - 2) / k)
    return flat(
      solid(box(x, y, w, 13), c),
      solid(windows(k, n(x + 1.3), n(y + 1.4), p, n(p - 0.9), 2.6) + windows(k, n(x + 1.3), n(y + 4.8), p, n(p - 0.9), 2.6), sky),
      pen(repeat(k, (i) => `M${n(x + 1.3 + i * p)} ${y + 9}h${n(p - 0.9)}v2.6h${n(0.9 - p)}Z`), white, 0.5),
      solid(box(x - 1, y - 1.6, w + 2, 1.6) + box(x - 0.5, y + 13, w + 1, 1.4)),
      solid(`M${x + 1.4} ${y + 14.4}h3.4l-1.6 3.4h-0.2ZM${n(x + w / 2 - 1.7)} ${y + 14.4}h3.4l-1.6 3.4h-0.2ZM${n(x + w - 4.8)} ${y + 14.4}h3.4l-1.6 3.4h-0.2Z`, sand),
      pen(`M${x + 1.4} ${y + 14.4}h3.4l-1.6 3.4h-0.2ZM${n(x + w / 2 - 1.7)} ${y + 14.4}h3.4l-1.6 3.4h-0.2ZM${n(x + w - 4.8)} ${y + 14.4}h3.4l-1.6 3.4h-0.2Z`, ink, 0.5),
    )
  }
  const shutter = (x, y, c) => flat(solid(box(x, y, 2.6, 7) + box(x + 4.2, y, 2.6, 7), c), solid(box(x + 2.6, y, 1.6, 7)), pen(`M${x} ${y + 2.4}h2.6M${x} ${y + 4.6}h2.6M${x + 4.2} ${y + 2.4}h2.6M${x + 4.2} ${y + 4.6}h2.6`, ink, 0.4))
  return flat(
    skyPrint(64, 6, 4.4, 'M0 5H20M26 8H44'),
    // two fronts of honey limestone up the stepped street
    solid('M0 10H36V76H0Z', sand),
    solid('M36 13H76V76H36Z', white),
    pen(repeat(16, (r) => `M0 ${n(14 + r * 4)}H76`), sand, 0.45),
    pen(repeat(16, (r) => repeat(4, (c) => `M${n(4 + c * 19 + (r % 2) * 9)} ${n(14 + r * 4)}v4`)), sand, 0.45),
    solid('M-1 10H37V12H-1ZM35 13H77V15H35Z'),
    pen('M36 13V76', brick, 1),
    // the gallariji, stacked: green, red, yellow, blue
    balcony(3, 16, 24, accent),
    balcony(42, 19, 26, brick),
    balcony(5, 38, 20, sun),
    balcony(44, 42, 22, accent),
    shutter(29, 20, brick),
    shutter(29, 42, accent),
    // an iron lamp on its bracket at the corner
    pen('M36 36H40V38', ink, 0.9),
    solid('M38.4 38H41.6L41 42.6H39Z', sun),
    pen('M38.4 38H41.6L41 42.6H39Z', ink, 0.6),
    // painted doors and the brass knocker
    solid('M8 70V62Q8 57.4 13 57.4Q18 57.4 18 62V70Z', brick),
    solid('M9.4 62Q9.4 58.8 13 58.8Q16.6 58.8 16.6 62Z', sky),
    pen('M13 58.8V62M9.4 62H16.6M13 62V70', ink, 0.6),
    disc(13, 66, 0.9, sun),
    solid('M54 70V61H64V70Z', accent),
    pen('M59 61V70M54 61H64', ink, 0.6),
    disc(59, 65, 0.8, sun),
    // the stepped street
    solid('M0 70H76V76H0Z'),
    pen('M0 72.2H76M0 74.4H76', sand, 0.6),
  )
}

function luzzu() {
  return flat(
    skyPrint(60, 13, 7.5, 'M0 9H20M6 12H26M40 24H54'),
    gulls(30, 14, 0.75),
    // Senglea across the Grand Harbour, honey stone, a dome over the roofs
    solid('M0 46V34H8V30H18V34H30V30H38V34H52V31H62V35H76V46Z', sand),
    solid('M41 30Q41 22 46 21.6Q51 22 51 30Z', dusk),
    pen('M46 21.6V19.6', ink, 0.8),
    solid('M20 34V22H25V34Z', sand),
    solid('M19.6 22.4 22.5 18 25.4 22.4Z', dusk),
    solid(arch(21.4, 27, 2.2, 3.4)),
    solid(box(5, 38, 4, 3.4) + box(58, 38, 4, 3.4), accent),
    solid(box(33, 38, 4, 3.4) + box(68, 40, 4, 3), brick),
    solid(windows(2, 2, 37, 4, 1.4, 2.4) + windows(2, 10, 33, 4, 1.4, 2.4) + windows(3, 20, 37, 4, 1.4, 2.4) + windows(2, 32, 37, 4, 1.4, 2.4) + windows(3, 54, 37, 4, 1.4, 2.4) + windows(2, 67, 39, 4, 1.4, 2.4)),
    solid('M0 46V42H76V46Z', brick),
    water(46),
    luzzuBoat(38, 60, 1),
    pen('M8 70h20M36 70h26M16 74h22M48 73h16', sun, 1.1),
    pen('M6 52h10M60 50h12', white, 0.9),
  )
}

// ---- Plates ----------------------------------------------------------------------
function pisaPlate() {
  // the tower: leaning 4° to the right about the middle of its foot, its faces standing on the ground
  const cx = 158
  const tw = leaning(cx, 120, 4)
  const up = (layer) => ({ ...layer, t: tw.t })
  const tower = [
    line(tw.path([[-15, tw.side(-15)], [-15, 84]]) + tw.path([[15, tw.side(15)], [15, 84]])),
    up(line(`M${cx - 10} ${120 - 84}V${120 - 97}H${cx + 10}V${120 - 84}M${cx - 11} ${120 - 97}H${cx + 11}M${cx - 6} ${120 - 97}V${120 - 100}H${cx + 6}V${120 - 97}`)),
    up(line(repeat(7, (g) => `M${cx - 17} ${120 - 24 - g * 10}H${cx + 17}`), 1.4)),
    up(line(repeat(6, (g) => openings(5, cx - 13.4, 120 - 25 - g * 10, 5.8, 3.6, 7.6)), 1.1)),
    up(line(openings(4, cx - 12.7, 118, 7, 4.4, 17) + openings(3, cx - 7.8, 120 - 85, 6, 3.6, 9), 1.15)),
  ]
  const d = 56
  return [
    // the Duomo's front: blind arches, two loggias of little arcades, the pediment
    line(sym(`M${d - 37} 120V86H${d}`, d)),
    line(openings(7, d - 33.5, 120, 10, 7, 26) + rect(d - 3.4, 104, 6.8, 16), 1.25),
    line(sym(`M${d - 37} 76H${d}M${d - 37} 86V76M${d - 21} 66H${d}M${d - 21} 76V66`, d), 1.5),
    line(openings(11, d - 33.7, 85.5, 6.4, 3.4, 7.6) + openings(6, d - 17.7, 75.5, 6.4, 3.4, 7.6), 1.15),
    line(sym(`M${d - 37} 76 ${d - 21} 66M${d - 23} 66 ${d} 50`, d), 1.5),
    line(ring(d, 59, 3.2) + `M${d} 50V45` + ring(d, 43.2, 1.6), 1.2),
    // the nave's flank running back toward the tower
    line(`M${d + 37} 96H${d + 66}V120M${d + 37} 102H${d + 66}`, 1.5),
    line(openings(3, d + 42, 117, 8.6, 3.4, 11), 1.1),
    ...tower,
    ground(120),
  ]
}

function bolognaPlate() {
  // the Garisenda: half the height, leaning 4° toward the Asinelli; its faces stand on the ground
  const g = leaning(83, 120, 4)
  const garisenda = [
    line(g.path([[-5.5, g.side(-5.5)], [-5.5, 50], [5.5, 50], [5.5, g.side(5.5)]])),
    { ...line('M77.5 108H88.5', 1.2), t: g.t },
    { ...line(rect(81.7, 78, 2.6, 6) + rect(81.7, 92, 2.6, 6), 1.05), t: g.t },
  ]
  // the Asinelli: twice as tall, 1.3° the other way, rising out of the rocchetta at its foot;
  // on top the terrace on its corbels and the little lantern
  const a = leaning(111, 120, -1.3)
  const asinelli = [
    line(a.path([[-6, a.side(-6, 101)], [-6, 100]]) + a.path([[6, a.side(6, 101)], [6, 100]])),
    { ...line('M103 20H119M103 20V16H119V20M105 22H117', 1.4), t: a.t },
    { ...line(battlement(103, 119, 16, 4, 2.6, 0.5) + 'M108.4 13.4V8.4H113.6V13.4M107.6 8.4 111 5.4 114.4 8.4', 1.15), t: a.t },
    { ...line(repeat(5, (i) => rect(109.7, 30 + i * 14, 2.6, 6)), 1.05), t: a.t },
  ]
  const rocchetta = [
    line('M99 120V101H123V120M97 101H125', 1.5),
    line(battlement(99, 105, 101, 2, 3, 0.5) + battlement(117, 123, 101, 2, 3, 0.5) + opening(105, 120, 12, 13), 1.15),
  ]
  // a porticoed palazzo either side, one the mirror of the other
  return [
    ...garisenda,
    ...asinelli,
    ...rocchetta,
    line(sym('M6 120V72H64V120', 100)),
    line(sym('M3 72H67', 100), 1.5),
    line(sym('M6 98H64' + openings(5, 9.2, 120, 11.6, 8, 18), 100), 1.25),
    line(sym(panes(5, 11.2, 78, 11.6, 4, 7) + panes(5, 11.2, 88, 11.6, 4, 6), 100), 1.05),
    ground(120),
  ]
}

function veronaPlate() {
  // the inner ring in plain elevation: its levels run straight, its arches narrow toward the ends
  // where the oval turns away; the Ala, four bays of the lost outer ring, stands in front of it
  const cx = 100
  const r = 88
  const ala = [29.5, 73.5]
  const behind = (x, w) => x + w / 2 > ala[0] - 1 && x - w / 2 < ala[1] + 1
  const bays = Array.from({ length: 13 }, (_, i) => {
    const a = ((-72 + i * 12) * Math.PI) / 180
    return [cx + r * Math.sin(a), 10 * Math.cos(a)]
  }).filter(([x, w]) => !behind(x, w))
  const arches = (sill, h) => bays.map(([x, w]) => opening(x - w / 2, sill, w, Math.max(h, w / 2 + 2))).join('')
  const level = (y) => `M${cx - r} ${y}H${ala[0]}M${ala[1]} ${y}H${cx + r}`
  return [
    line(`M${cx - r} 120V64M${cx + r} 120V64` + level(64)),
    line(level(94) + level(68), 1.5),
    line(arches(120, 20) + arches(92, 18), 1.2),
    // the Ala: three storeys, broken off at the top
    line(`M${ala[0]} 120V46L36 40H58V34H${ala[1]}V120`),
    line(`M${ala[0] - 2} 94H${ala[1] + 2}M${ala[0] - 2} 68H${ala[1] + 2}`, 1.5),
    line(openings(4, 31.7, 120, 11, 6.6, 20) + openings(4, 31.7, 92, 11, 6.6, 18) + openings(4, 32.8, 64, 11, 4.4, 14), 1.2),
    ground(120),
  ]
}

function turinPlate() {
  const c = 100
  return [
    // the Alps along the horizon, either side
    line('M2 92 10 86 16 89 28 76 36 83 44 79 56 88M144 88 154 80 162 84 174 72 184 82 190 78 198 82', 1.15),
    line('M24 80.6 28 76 32 80.6M170 76.6 174 72 178 76.6', 1.05),
    // the Mole: the block, the peristyle, the tall square dome, the two-storey lantern and the needle
    line(sym(`M${c - 26} 120V94H${c}M${c - 28} 94H${c}M${c - 24} 94V82H${c}M${c - 26} 82H${c}M${c - 24} 79H${c}`, c)),
    line(sym(repeat(4, (i) => `M${n(c - 20 + i * 5)} 92V84`) + panes(3, c - 22, 100, 6.4, 3.4, 8) + `M${c - 13} 120V110`, c) + opening(c - 5, 120, 10, 13) + `M${c} 92V84`, 1.15),
    line(sym(`M${c - 23} 79Q${c - 18} 56 ${c - 8} 50H${c}`, c)),
    line(sym(`M${c - 4} 50.6Q${c - 12} 64 ${c - 14} 79`, c) + `M${c} 50V79`, 1.15),
    line(panes(4, c - 12.5, 66, 7, 2.6, 5), 1.05),
    line(sym(`M${c - 8} 50V38H${c}M${c - 10} 38H${c}M${c - 6} 38V30H${c}M${c - 8} 30H${c}`, c), 1.5),
    line(sym(`M${c - 4} 48V40M${c - 2.4} 36V32`, c) + `M${c} 48V40`, 1.05),
    line(sym(`M${c - 2.6} 30 ${c} 7`, c), 1.4),
    line(ring(c, 5, 1.7), 1.1),
    // the low city round its foot
    line(sym('M4 120V104H24V108H44V120M50 120V110H66V120', c), 1.3),
    line(sym(panes(2, 8, 110, 7, 3, 4) + panes(2, 29, 113, 7, 3, 4) + rect(55.5, 114, 5, 6), c), 1),
    ground(120),
  ]
}

function genoaPlate() {
  const corbels = (x0, x1, y) => repeat(Math.round((x1 - x0) / 4), (i) => `M${n(x0 + 2 + i * 4)} ${y}v3`)
  return [
    // the rock and the lower tower with its gallery
    line('M58 116 70 102H130L142 116'),
    line('M82 102V58H118V102'),
    line(panes(2, 89, 66, 16, 4, 7) + panes(2, 89, 82, 16, 4, 7), 1.1),
    line('M78 58V50H122V58M78 58H122', 1.5),
    line(crenel(78, 122, 50, 4, 4, 3.33) + corbels(78, 122, 58), 1.1),
    // the upper tower, its gallery, the lantern and dome
    line('M86 46V24H114V46'),
    line(rect(97.6, 30, 4.8, 8), 1.1),
    line('M83 24V17H117V24M83 24H117', 1.5),
    line(crenel(83, 117, 17, 3.4, 3.6, 2.7) + corbels(83, 117, 24), 1.1),
    line('M92 13V5H108V13M90 13H110', 1.5),
    line('M96 13V5M100 13V5M104 13V5', 1.05),
    line('M91 5.4Q100 -0.6 109 5.4M100 2.4V1.4', 1.4),
    // a ferry putting out and the long mole
    line('M8 110H50L45 117H13Z', 1.5),
    line('M14 110V102H40L44 110M22 102V96H28V102', 1.3),
    line(panes(4, 17, 104.6, 6, 3, 2.8), 1),
    line('M142 110H198M150 110V104H166V110', 1.3),
    river(120),
  ]
}

function palermoPlate() {
  return [
    // the bell tower, its spire and corner pinnacles
    line('M12 120V44H38V120'),
    line('M12 44V34H38V44M10 44H40M10 34H40', 1.5),
    line('M12 34 14 22 16 34M34 34 36 22 38 34M18 34 25 6 32 34', 1.4),
    line(pointed(20, 72, 10, 18) + pointed(20, 100, 10, 18) + 'M12 78H38M25 6V2', 1.15),
    // the two pointed arches over the street
    line('M38 62H70M38 68H70', 1.5),
    line(pointed(42, 120, 10, 44) + pointed(56, 120, 10, 44), 1.25),
    // the long body, its crenellation, the dome and the porch
    line('M70 120V64H196V120'),
    line(crenel(70, 196, 64, 2.6, 3.2, 2.4), 1.1),
    line('M70 64V50H80V64M186 64V50H196V64M68 50H82M184 50H198', 1.4),
    line('M72 50 75 42 78 50M188 50 191 42 194 50', 1.2),
    line('M118 61V52H146V61M116 52H148'),
    line('M118 52Q120 32 132 30Q144 32 146 52M132 30V24M128 24H136M132 24V20', 1.5),
    line(openings(4, 121.6, 60, 6, 3, 6), 1.05),
    line('M110 120V86H154V120M108 86 132 72 156 86', 1.5),
    line(pointed(113, 120, 10, 30) + pointed(127, 120, 10, 30) + pointed(141, 120, 10, 30), 1.25),
    line(pointed(84, 102, 8, 18) + pointed(94, 102, 8, 18) + pointed(164, 102, 8, 18) + pointed(176, 102, 8, 18), 1.15),
    line('M160 64Q162 56 168 55Q174 56 176 64M168 55V52', 1.3),
    ground(120),
  ]
}

function sienaPlate() {
  const trifora = (x, y) => openings(3, x, y, 4.2, 3, 9, pointed)
  return [
    // the Torre del Mangia: brick shaft, machicolated crown, bell cage
    line('M22 120V28H36V120'),
    line('M18 28V20H40V28M18 28H40'),
    line(repeat(5, (i) => `M${20 + i * 4.4} 28v-3`) + crenel(18, 40, 20, 2.6, 3, 2.3), 1.1),
    line('M24 17V8H34V17M23 8H35M29 8V2', 1.4),
    line(opening(26.6, 17, 4.8, 7) + rect(27.6, 44, 2.8, 7) + rect(27.6, 70, 2.8, 7) + rect(27.6, 96, 2.8, 7), 1.1),
    // the Palazzo Pubblico: a raised middle, crenellated wings, Sienese arches below
    line('M36 120V64H70V48H130V64H186V120'),
    line(crenel(36, 70, 64, 3, 3.4, 2.6) + crenel(70, 130, 48, 3, 3.4, 2.6) + crenel(130, 186, 64, 3, 3.4, 2.6), 1.1),
    line('M36 96H186', 1.4),
    line(openings(10, 40, 120, 14.6, 8, 18, pointed), 1.25),
    line([42, 56, 74, 90, 106, 122, 136, 150, 166].map((x) => trifora(x, 90)).join('') + [74, 90, 106, 122].map((x) => trifora(x, 72)).join(''), 1.05),
    line(ring(100, 58, 4.4), 1.2),
    // the shell of the Campo running down to it
    line('M2 120H198'),
    line('M6 124Q100 146 194 124M112 121 34 136M112 121 72 138M112 121 112 138M112 121 152 138M112 121 190 134', 1.15),
  ]
}

function comoPlate() {
  return [
    // the Torre del Comune behind the Broletto
    line('M8 68V22H28V68M6 22H30'),
    line(crenel(6, 30, 22, 3, 3.6, 2.25) + opening(12, 46, 8, 14), 1.2),
    // the Broletto: banded, a triple window, an open arcade below
    line('M14 120V68H66V120M12 68H68'),
    line('M14 76H66M14 90H66M14 94H66', 1.15),
    line(openings(3, 32, 88, 6, 4, 10, pointed) + openings(3, 18, 120, 16.4, 12, 22, pointed), 1.2),
    // the Duomo's front: pinnacled piers, the rose window, three portals
    line('M74 120V56L110 38L146 56V120'),
    line([[76, 24], [93, 14], [127, 14], [144, 24]].map(([x, top]) => `M${x - 2.6} 120V${top + 9}L${x} ${top}L${x + 2.6} ${top + 9}V120`).join(''), 1.3),
    line(ring(110, 64, 9) + ring(110, 64, 3), 1.3),
    line(pointed(101, 120, 18, 28) + opening(80, 120, 8, 16) + opening(132, 120, 8, 16) + pointed(80, 96, 6, 16) + pointed(134, 96, 6, 16), 1.25),
    line('M74 84H146', 1.1),
    // Juvarra's dome over the crossing
    line('M146 92H194V120'),
    line('M152 74V60H192V74M150 60H194', 1.5),
    line('M152 60Q154 32 172 30Q190 32 192 60'),
    line('M172 30V60M163 32Q158 44 158 60M181 32Q186 44 186 60', 1.15),
    line('M166 30V22H178V30M164 22H180M172 22V17', 1.4),
    line(panes(4, 157, 64, 9, 3, 6), 1),
    ground(120),
  ]
}

function triestePlate() {
  return [
    // the tower on the point
    line('M28 108V30H58V108'),
    line(crenel(26, 60, 30, 4, 4, 2.66) + 'M26 30H60', 1.3),
    line(pointed(33, 58, 6, 14) + pointed(45, 58, 6, 14) + pointed(33, 86, 6, 14) + pointed(45, 86, 6, 14), 1.15),
    // the castle block, crenellated, its windows in pairs
    line('M58 108V56H158V108'),
    line(crenel(58, 158, 56, 4, 4, 2.86) + 'M58 82H158', 1.2),
    line(repeat(6, (i) => pointed(64 + i * 15.6, 78, 4, 12) + pointed(69.4 + i * 15.6, 78, 4, 12) + pointed(64 + i * 15.6, 104, 4, 12) + pointed(69.4 + i * 15.6, 104, 4, 12)), 1.05),
    // the corner turret and the low wing
    line('M158 108V46H170V108M156 46H172M158 46V41H170V46', 1.5),
    line('M170 108V80H192V108M168 80H194', 1.5),
    line(pointed(176, 102, 8, 14), 1.1),
    // the terrace on the rocks, a sail on the gulf
    line('M18 108H198M14 112H198', 1.5),
    line('M6 106H26L23 110H9ZM16 106V80L26 106M15 106V86L8 106', 1.3),
    river(120),
  ]
}

function vallettaPlate() {
  return [
    // houses along the top of the walls, their wooden balconies
    line('M6 92V74H30V80H50V92M108 92V70H124V92M150 92V76H170V72H194V92', 1.4),
    line(panes(2, 10, 80, 10, 4, 5) + panes(2, 34, 84, 8, 3.6, 5) + rect(112, 76, 6, 8) + panes(2, 154, 82, 8, 4, 5) + panes(2, 174, 78, 9, 4, 5), 1),
    line(rect(20, 82, 8, 7) + rect(178, 84, 10, 6), 1.2),
    // the Carmelite dome and lantern
    line('M60 92V60H100V92'),
    line('M58 60H102M60 60Q62 26 80 24Q98 26 100 60'),
    line('M80 24V60M71 26Q67 40 67 60M89 26Q93 40 93 60', 1.15),
    line('M75 24V16H85V24M73 16H87M80 16V12', 1.4),
    line(openings(4, 64, 86, 9, 4, 12), 1.1),
    // St Paul's spire
    line('M130 92V48H148V92M129 48L139 6L149 48M128 48H150'),
    line(pointed(135, 70, 8, 14) + pointed(136, 88, 6, 10), 1.15),
    // the bastion rising sheer out of the harbour
    line('M2 112 6 92H194L198 112'),
    line('M6 96H194', 1.3),
    line('M20 104H60M80 102H130M150 106H186', 1.05),
    river(118),
  ]
}

export const world05 = [
  {
    id: 'pisa',
    names: names('Pisa', 'Пиза', 'Піза'),
    aliases: ['pisa', 'пиза', 'піза', 'pise'],
    latin: 'PISA',
    nation: 'ITALIA',
    value: '€1,30',
    engraving: { width: 200, height: 140, layers: pisaPlate() },
    stamps: [
      stamp('TORRE PENDENTE', names('Leaning Tower', 'Пизанская башня', 'Пізанська вежа'), torre()),
      stamp('BATTISTERO', names('The Baptistery', 'Баптистерий', 'Баптистерій'), battistero()),
      stamp('LUNGARNO', names('Santa Maria della Spina on the Arno', 'Санта-Мария-делла-Спина на Арно', 'Санта-Марія-делла-Спіна на Арно'), lungarno()),
    ],
  },
  {
    id: 'bologna',
    names: names('Bologna', 'Болонья', 'Болонья'),
    aliases: ['bologna', 'болонья', 'bologne', 'bolonia', 'bolonha'],
    latin: 'BOLOGNA',
    nation: 'ITALIA',
    value: '€1,30',
    engraving: { width: 200, height: 140, layers: bolognaPlate() },
    stamps: [
      stamp('DUE TORRI', names('The Two Towers', 'Две башни', 'Дві вежі'), dueTorri()),
      stamp('PORTICI', names('A street of porticoes', 'Улица под портиками', 'Вулиця під портиками'), portici()),
      stamp('SAN LUCA', names('The portico to San Luca', 'Портик к Сан-Луке', 'Портик до Сан-Луки'), sanLuca()),
    ],
  },
  {
    id: 'verona',
    names: names('Verona', 'Верона', 'Верона'),
    aliases: ['verona', 'верона', 'vérone', 'werona'],
    latin: 'VERONA',
    nation: 'ITALIA',
    value: '€1,30',
    engraving: { width: 200, height: 140, layers: veronaPlate() },
    stamps: [
      stamp('ARENA', names('The Arena', 'Арена ди Верона', 'Арена ді Верона'), arena()),
      stamp('GIULIETTA', names('Juliet’s balcony', 'Балкон Джульетты', 'Балкон Джульєтти'), giulietta()),
      stamp('CASTELVECCHIO', names('Castelvecchio Bridge', 'Мост Кастельвеккьо', 'Міст Кастельвеккйо'), castelvecchio()),
    ],
  },
  {
    id: 'turin',
    names: names('Turin', 'Турин', 'Турин'),
    aliases: ['torino', 'turin', 'турин', 'торино', 'turín', 'turim', 'turyn', 'turijn'],
    latin: 'TORINO',
    nation: 'ITALIA',
    value: '€1,30',
    engraving: { width: 200, height: 140, layers: turinPlate() },
    stamps: [
      stamp('MOLE', names('Mole Antonelliana', 'Моле Антонеллиана', 'Моле Антонелліана'), mole()),
      stamp('GRAN MADRE', names('Gran Madre across the Po', 'Гран Мадре над рекой По', 'Гран Мадре над річкою По'), granMadre()),
      stamp('BICERIN', names('A bicerin under the arcades', 'Бичерин под аркадами', 'Бічерін під аркадами'), bicerin()),
    ],
  },
  {
    id: 'genoa',
    names: names('Genoa', 'Генуя', 'Генуя'),
    aliases: ['genova', 'genoa', 'генуя', 'генова', 'gênes', 'genes', 'génova', 'genua', 'zena'],
    latin: 'GENOVA',
    nation: 'ITALIA',
    value: '€1,30',
    engraving: { width: 200, height: 140, layers: genoaPlate() },
    stamps: [
      stamp('LANTERNA', names('The Lanterna lighthouse', 'Маяк Лантерна', 'Маяк Лантерна'), lanterna()),
      stamp('BOCCADASSE', names('Boccadasse cove', 'Бухта Боккадассе', 'Бухта Боккадассе'), boccadasse()),
      stamp('PORTO ANTICO', names('The Bigo and the galleon', 'Биго и галеон', 'Біго і галеон'), portoAntico()),
    ],
  },
  {
    id: 'palermo',
    names: names('Palermo', 'Палермо', 'Палермо'),
    aliases: ['palermo', 'палермо', 'palerme', 'palermu'],
    latin: 'PALERMO',
    nation: 'ITALIA',
    value: '€1,30',
    engraving: { width: 200, height: 140, layers: palermoPlate() },
    stamps: [
      stamp('SAN CATALDO', names('San Cataldo’s red domes', 'Красные купола Сан-Катальдо', 'Червоні бані Сан-Катальдо'), sanCataldo()),
      stamp('MONDELLO', names('Mondello beach', 'Пляж Монделло', 'Пляж Монделло'), mondello()),
      stamp('BALLARÒ', names('Ballarò market', 'Рынок Балларо', 'Ринок Балларо'), ballaro()),
    ],
  },
  {
    id: 'siena',
    names: names('Siena', 'Сиена', 'Сієна'),
    aliases: ['siena', 'сиена', 'сієна', 'сьена', 'sienne'],
    latin: 'SIENA',
    nation: 'ITALIA',
    value: '€1,30',
    engraving: { width: 200, height: 140, layers: sienaPlate() },
    stamps: [
      stamp('IL CAMPO', names('Piazza del Campo', 'Пьяцца-дель-Кампо', 'П’яцца-дель-Кампо'), campo()),
      stamp('DUOMO', names('Siena Cathedral', 'Сиенский собор', 'Сієнський собор'), duomoSiena()),
      stamp('CRETE SENESI', names('The Crete Senesi hills', 'Холмы Крете-Сенези', 'Пагорби Крете-Сенезі'), crete()),
    ],
  },
  {
    id: 'como',
    names: names('Como', 'Комо', 'Комо'),
    aliases: ['como', 'комо', 'côme'],
    latin: 'COMO',
    nation: 'ITALIA',
    value: '€1,30',
    engraving: { width: 200, height: 140, layers: comoPlate() },
    stamps: [
      stamp('LAGO DI COMO', names('A launch on Lake Como', 'Катер на озере Комо', 'Катер на озері Комо'), lago()),
      stamp('FUNICOLARE', names('Funicular to Brunate', 'Фуникулёр в Брунате', 'Фунікулер до Брунате'), funicolare()),
      stamp('DUOMO DI COMO', names('Como Cathedral & Broletto', 'Собор и Бролетто', 'Собор і Бролетто'), duomoComo()),
    ],
  },
  {
    id: 'trieste',
    names: names('Trieste', 'Триест', 'Трієст'),
    aliases: ['trieste', 'триест', 'трієст', 'триесте', 'трієсте', 'triest', 'trst', 'тріест'],
    latin: 'TRIESTE',
    nation: 'ITALIA',
    value: '€1,30',
    engraving: { width: 200, height: 140, layers: triestePlate() },
    stamps: [
      stamp('MIRAMARE', names('Miramare Castle', 'Замок Мирамаре', 'Замок Мірамаре'), miramare()),
      stamp('PIAZZA UNITÀ', names('The square on the sea', 'Площадь у моря', 'Площа біля моря'), unita()),
      stamp('CANAL GRANDE', names('The Canal Grande', 'Большой канал', 'Великий канал'), canale()),
    ],
  },
  {
    id: 'valletta',
    names: names('Valletta', 'Валлетта', 'Валлетта'),
    aliases: ['valletta', 'валлетта', 'валетта', 'valetta', 'il-belt valletta', 'il-belt', 'la valette', 'la valeta', 'la valletta'],
    latin: 'VALLETTA',
    nation: 'MALTA',
    value: '€0.59',
    engraving: { width: 200, height: 140, layers: vallettaPlate() },
    stamps: [
      stamp('MARSAMXETT', names('Dome and spire over Marsamxett', 'Купол и шпиль над Марсамшеттом', 'Баня і шпиль над Марсамшеттом'), marsamxett()),
      stamp('GALLARIJI', names('Wooden balconies', 'Деревянные балконы', 'Дерев’яні балкони'), gallariji()),
      stamp('LUZZU', names('A luzzu in the Grand Harbour', 'Луццу в Великой гавани', 'Луццу у Великій гавані'), luzzu()),
    ],
  },
]
