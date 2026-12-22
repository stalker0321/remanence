/**
 * The previews of the printed cover's art styles: one coast with a lighthouse,
 * drawn in each technique as plain vector layers, so a new style is data and
 * not another painter on each platform.
 *
 *   node tools/cover-style-art.mjs
 *
 * writes `src/ordered/coverStyleArt.json` and, when android/ is beside the
 * site, the same bytes to `assets/ordered/cover_style_art.json`.
 *
 * A layer, in a 720 x 480 box:
 *   d  path data
 *   f  fill: "#rrggbb", or a gradient { l: [x1, y1, x2, y2] | r: [cx, cy, r], s: [[offset, "#rrggbb", alpha]] }
 *   k  stroke colour, w its width (round caps and joins)
 *   o  opacity (1 when absent)
 *   m  1 = multiplied over what lies below (washes, inks)
 *   c  path data the layer is clipped to
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const W = 720
const H = 480
const HOR = 270
const TAU = Math.PI * 2

const random = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

const n = (v) => String(Math.round(v))
const n1 = (v) => String(Math.round(v * 10) / 10)
/** A closed polygon, whole units: a fifth of a pixel at the largest size it is shown. */
const poly = (points) => `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}Z`
const line = (points) => `M${points.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}`
const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
const ring = (cx, cy, rx, ry = rx) => `M${n1(cx - rx)} ${n1(cy)}a${n1(rx)} ${n1(ry)} 0 1 0 ${n1(2 * rx)} 0a${n1(rx)} ${n1(ry)} 0 1 0 ${n1(-2 * rx)} 0Z`
const cypress = (cx, top, bottom, w) => {
  const side = (sign) => Array.from({ length: 9 }, (_, i) => {
    const t = i / 8
    return [cx + sign * w * Math.sin(Math.pow(t, 0.75) * Math.PI * 0.86 + 0.06), top + (bottom - top) * t]
  })
  return [...side(1), ...side(-1).reverse()]
}
const inside = (points, x, y) => {
  let hit = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [ax, ay] = points[i]
    const [bx, by] = points[j]
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit
  }
  return hit
}
const frame = poly(rect(0, 0, W, H))
const linear = (x1, y1, x2, y2, ...stops) => ({ l: [x1, y1, x2, y2], s: stops.map(([o, c, a = 1]) => [o, c, a]) })
const radial = (cx, cy, r, ...stops) => ({ r: [cx, cy, r], s: stops.map(([o, c, a = 1]) => [o, c, a]) })

const sun = { x: 212, y: 206, r: 40 }
const far = [[0, 226], [38, 210], [84, 214], [130, 236], [186, 254], [246, HOR], [0, HOR]]
const near = [[0, 246], [60, 240], [120, 252], [170, HOR], [0, HOR]]
const cliff = [[404, 480], [414, 446], [440, 420], [444, 384], [468, 356], [474, 318], [498, 292], [522, 264], [560, 250], [620, 246], [720, 236], [720, 480]]
const rock = [[404, 480], [414, 446], [440, 420], [444, 384], [468, 356], [474, 318], [498, 292], [522, 264], [540, 262], [528, 300], [534, 340], [506, 380], [512, 420], [486, 452], [492, 480]]
const meadow = [[520, 400], [600, 384], [720, 392], [720, 480], [490, 480]]
const tower = [[545, 254], [553, 122], [583, 122], [591, 254]]
const shade = [[571, 122], [583, 122], [591, 254], [575, 254]]
const bands = [[[551.4, 148], [584.6, 148], [586.2, 174], [549.8, 174]], [[548.2, 200], [587.8, 200], [589.4, 226], [546.6, 226]]]
const gallery = rect(546, 112, 44, 10)
const lamp = rect(556, 90, 24, 22)
const dome = [[551, 91], [557, 80], [568, 72], [579, 80], [585, 91]]
const houses = [
  { wall: rect(622, 190, 58, 58), roof: [[613, 193], [651, 160], [689, 193]], windows: [[634, 204, 12, 16], [657, 204, 12, 16]], door: [646, 228, 12, 20] },
  { wall: rect(682, 208, 44, 40), roof: [[674, 211], [704, 184], [734, 211]], windows: [[694, 220, 11, 14]] },
  { wall: rect(566, 310, 66, 52), roof: [[557, 313], [599, 280], [641, 313]], windows: [[578, 324, 12, 16], [606, 324, 12, 16]] },
  { wall: rect(660, 330, 62, 58), roof: [[650, 333], [690, 300], [730, 333]], windows: [[674, 346, 13, 17]] },
]
const trees = [cypress(607, 176, 250, 9), cypress(648, 262, 366, 11), cypress(546, 296, 372, 9)]
const hull = [[306, 372], [394, 370], [380, 392], [320, 392]]
const mainsail = [[353, 286], [354, 364], [392, 362]]
const jib = [[347, 298], [346, 364], [318, 364]]
const mast = [[350, 280], [350, 372]]
const bush = [[0, 480], [0, 404], [26, 392], [54, 402], [78, 398], [104, 420], [132, 426], [156, 452], [190, 466], [206, 480]]
const clouds = [[330, 92, 120, 13], [430, 116, 90, 9], [74, 120, 86, 11], [150, 72, 70, 8]]

const polys = (list) => list.map(poly).join('')
const walls = polys(houses.map((h) => h.wall))
const roofs = polys(houses.map((h) => h.roof))
const windows = polys(houses.flatMap((h) => h.windows.map((w) => rect(...w))))
const door = poly(rect(...houses[0].door))
const wallShade = polys(houses.map(({ wall }) => rect(wall[1][0] - 17, wall[1][1], 17, wall[2][1] - wall[1][1])))
const clumps = (r, count) => Array.from({ length: count }, () => { const x = 8 + r() * 118; return [x, 418 + x * 0.12 + r() * 40] })
const birds = [[400, 150], [430, 134], [322, 146]].map(([x, y]) => line([[x - 12, y - 6], [x - 4, y - 6], [x, y], [x + 5, y - 6], [x + 13, y - 5]])).join('')

function watercolor() {
  const r = random(11)
  const wobble = (points, amount, depth = 2) => {
    let out = points
    for (let k = 0; k < depth; k++) {
      out = out.flatMap((a, i) => {
        const b = out[(i + 1) % out.length]
        const length = Math.hypot(b[0] - a[0], b[1] - a[1])
        const off = () => (r() + r() + r() - 1.5) * length * amount
        return length > 9 ? [a, [(a[0] + b[0]) / 2 + off(), (a[1] + b[1]) / 2 + off()]] : [a]
      })
    }
    return out
  }
  const layers = [{ d: frame, f: '#fcf8ee' }]
  // Three loose passes of one pigment, and the darker rim where it dries.
  const wash = (points, color, opacity, amount = 0.08, rim = 0.3) => {
    for (let i = 0; i < 3; i++) layers.push({ d: poly(wobble(points, amount)), f: color, o: Math.round(opacity * 28) / 100, m: 1 })
    if (rim > 0) layers.push({ d: poly(wobble(points, amount / 3, 1)), k: color, w: 2.4, o: rim, m: 1 })
  }
  const paper = (d) => layers.push({ d, f: '#fdf9f0' })
  const sky = wobble([[14, 16], [250, 9], [500, 14], [708, 10], [706, 140], [711, HOR + 4], [360, HOR], [10, HOR + 3], [15, 120]], 0.02, 3)
  layers.push({ d: poly(sky), f: linear(0, 10, 0, HOR, [0, '#9dbbdc'], [0.28, '#c3c4e0'], [0.52, '#f1c4cb'], [0.78, '#fad2a0'], [1, '#fce3b4']) })
  const clip = poly(sky)
  const blooms = [[90, 50, 150, '#7fa8d2'], [420, 30, 170, '#8f9fd0'], [640, 70, 130, '#8fbcd6'], [250, 130, 140, '#eeb0ba'], [560, 150, 150, '#e6a9c4'], [60, 190, 130, '#f8bd84'], [400, 220, 160, '#fbc878']]
  for (const [x, y, size, color] of blooms) layers.push({ d: ring(x, y, size), f: radial(x, y, size, [0, color, 0.5], [0.6, color, 0.26], [1, color, 0]), c: clip })
  for (const [x, y, w, h] of clouds) for (let i = 0; i < 4; i++) layers.push({ d: ring(x + (r() - 0.5) * w * 0.8, y + (r() - 0.5) * h, w * (0.22 + r() * 0.16), h * 0.8), f: '#fffaf0', o: 0.45 })
  layers.push({ d: ring(sun.x, sun.y, 110), f: radial(sun.x, sun.y, 110, [0.2, '#fff0be', 0.95], [1, '#fff0be', 0]), c: clip })
  layers.push({ d: ring(sun.x, sun.y, sun.r), f: radial(sun.x - 8, sun.y - 10, 52, [0, '#f9ac78'], [1, '#ee7f4e']) })
  layers.push({ d: ring(sun.x, sun.y, sun.r), k: '#e2683c', w: 2, o: 0.4 })
  wash(far, '#a79cc8', 0.8)
  wash(near, '#7f8fbc', 0.7)
  wash([[10, HOR + 1], [240, HOR], [710, HOR + 1], [708, 360], [711, 466], [420, 471], [200, 466], [11, 470], [14, 380]], '#8cc6d0', 1, 0.015, 0.1)
  wash([[10, 346], [200, 330], [440, 348], [460, 470], [12, 470]], '#4f93ae', 0.62, 0.05, 0.05)
  const ripples = []
  for (let i = 0; i < 24; i++) {
    const y = 296 + i * 6.8 + r() * 5
    const w = 30 + r() * 90
    const x = 14 + r() * 420
    if (Math.abs(x + w / 2 - sun.x) > 66) ripples.push([[x, y], [x + w / 2, y - 3], [x + w, y], [x + w / 2, y + 3]])
  }
  layers.push({ d: polys(ripples), f: '#3f7fa2', o: 0.38 })
  const glints = Array.from({ length: 16 }, (_, i) => {
    const y = 279 + i * 10.6
    const w = (16 + i * 2.6) * (0.6 + r() * 0.8)
    const x = sun.x + (r() - 0.5) * 20
    return [[x - w, y], [x, y - 4], [x + w, y], [x, y + 4]]
  })
  layers.push({ d: polys(glints), f: '#ffd49a', o: 0.9 })
  layers.push({ d: poly(cliff), f: '#fcf7ec', o: 0.9 })
  wash(cliff, '#b9c98a', 1, 0.05)
  wash(rock, '#c99a78', 0.9)
  wash(rock.map(([x, y]) => [x + 8, y + 22]), '#9a7d92', 0.4, 0.09, 0)
  wash(meadow, '#7fa077', 0.7)
  for (const color of ['#6e9468', '#8ba763', '#5e8a74']) layers.push({ d: Array.from({ length: 7 }, () => ring(545 + r() * 165, 262 + r() * 200, 6 + r() * 11, 3 + r() * 5)).join(''), f: color, o: 0.42, m: 1 })
  paper(walls)
  houses.forEach((h, i) => {
    layers.push({ d: poly(h.wall), f: ['#fbe3b8', '#f6d2c4', '#fbe9c9', '#f3d5b0'][i], o: 0.85 })
    paper(poly(h.roof))
    wash(h.roof, ['#d9694a', '#c95f4e', '#de7a50', '#cf6547'][i], 1.3, 0.03, 0.4)
  })
  layers.push({ d: wallShade, f: '#b9a4c4', o: 0.42, m: 1 }, { d: windows, f: '#55739b', o: 0.88 }, { d: door, f: '#5e8da0', o: 0.9 })
  paper(poly(tower))
  layers.push({ d: poly(shade), f: '#a9b0cf', o: 0.5, m: 1 }, { d: polys(bands), f: '#db5f4c', o: 0.92 }, { d: poly(gallery), f: '#6c7794' }, { d: poly(lamp), f: '#ffd56e' }, { d: poly(dome), f: '#d2553f' })
  for (const tree of trees) wash(tree, '#4c7c68', 1.4, 0.07, 0.4)
  paper(polys([mainsail, jib]))
  layers.push({ d: poly(mainsail), f: '#f9d9b8', o: 0.7 }, { d: poly(jib), f: '#f4bfa6', o: 0.85 }, { d: poly(hull), f: '#b9573f' }, { d: poly([[312, 396], [390, 396], [370, 410], [330, 410]]), f: '#7c6a8c', o: 0.35 })
  wash(bush, '#8fae72', 1.1)
  wash(bush.map(([x, y]) => [x * 0.72, y + (y < 480 ? 22 : 0)]), '#557f62', 0.8, 0.1)
  const flowers = clumps(r, 21)
  ;['#efa34c', '#e37f78', '#f6c95b'].forEach((color, i) => layers.push({ d: flowers.filter((_, k) => k % 3 === i).map(([x, y]) => ring(x, y, 5 + r() * 3)).join(''), f: color }))
  // The pencil under the paint.
  const pencil = [tower, gallery, lamp, dome, mainsail, jib, hull, ...houses.flatMap((h) => [h.wall, h.roof])]
  layers.push({ d: polys(pencil) + line(mast) + birds, k: '#4a465c', w: 1.3, o: 0.42 })
  return layers
}

function risograph() {
  const r = random(5)
  const blue = '#3249a8'
  const coral = '#ff6a55'
  const cell = 13
  const layers = [{ d: frame, f: '#f6f0e2' }]
  const solids = [cliff, tower, bush, mainsail, jib, hull, gallery, lamp, dome, ...houses.flatMap((h) => [h.wall, h.roof])]
  const covered = (x, y) => solids.some((s) => inside(s, x, y))
  // Halftone: dots on a turned grid, set as round-capped points in seven sizes.
  const screen = (tone, angle, color, dx = 0, dy = 0) => {
    const sizes = new Map()
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    for (let v = -80; v < 80; v++) for (let u = -80; u < 80; u++) {
      const x = (u * cos - v * sin) * cell + W / 2
      const y = (u * sin + v * cos) * cell + H / 2
      if (x < 14 || y < 14 || x > W - 14 || y > H - 14) continue
      const value = tone(x, y)
      if (value < 0.03) continue
      const size = Math.max(1, Math.min(9, Math.round(Math.sqrt(value) * 9)))
      sizes.set(size, `${sizes.get(size) ?? ''}M${n(x + dx)} ${n(y + dy)}h.1`)
    }
    for (const [size, d] of [...sizes].sort((a, b) => a[0] - b[0])) layers.push({ d, k: color, w: Number(n1(size * cell * 0.142)), m: 1, o: 0.95 })
  }
  const cloudAt = (x, y) => clouds.some(([cx, cy, w, h]) => ((x - cx) / (w * 0.68)) ** 2 + ((y - cy) / (h * 1.6)) ** 2 < 1)
  const distance = (x, y) => Math.hypot(x - sun.x, y - sun.y)
  screen((x, y) => y > HOR - 4 || cloudAt(x, y) || distance(x, y) < 58 || inside(far, x, y) || covered(x, y) ? 0 : 0.05 + 0.68 * (y / HOR) ** 1.1, 0.26, coral, 3, -2)
  screen((x, y) => {
    if (covered(x, y)) return inside(cliff, x, y) && !inside(rock, x, y) && !inside(meadow, x, y) && !solids.slice(1).some((s) => inside(s, x, y)) ? 0.24 : 0
    if (y > HOR + 4) return Math.abs(x - sun.x) < 26 + (y - HOR) * 0.4 ? 0 : 0.36 + 0.5 * ((y - HOR) / (H - HOR))
    return cloudAt(x, y) || y > 170 ? 0 : 0.42 * (1 - y / 170)
  }, 0.785, blue)
  layers.push({ d: ring(sun.x + 3, sun.y - 2, 46), f: coral })
  layers.push({ d: poly(far), f: coral, o: 0.4 }, { d: poly(far), f: blue, o: 0.62, m: 1 }, { d: poly(near), f: blue, o: 0.9 })
  const glints = Array.from({ length: 14 }, (_, i) => {
    const w = 22 + i * 4.8 * (0.7 + r() * 0.6)
    return rect(sun.x - w + (r() - 0.5) * 16, 278 + i * 13.4, 2 * w, 7)
  })
  layers.push({ d: polys(glints.map((g) => g.map(([x, y]) => [x + 4, y - 3]))), f: coral }, { d: polys(glints.map((g) => g.map(([x, y]) => [x, y + 6]))), f: blue, m: 1, o: 0.9 })
  layers.push({ d: polys([rock, meadow]), f: blue })
  layers.push({ d: walls + polys([tower]), f: '#f6f0e2' }, { d: wallShade + poly(shade), f: blue, o: 0.32 }, { d: polys(houses.map((h) => h.roof.map(([x, y]) => [x + 3, y - 2]))), f: coral }, { d: windows + door, f: blue })
  layers.push({ d: polys(bands.map((b) => b.map(([x, y]) => [x + 3, y - 2]))), f: coral }, { d: poly(gallery), f: blue }, { d: poly(lamp), f: '#ffb39d' }, { d: poly(dome), f: coral }, { d: poly(dome), f: blue, m: 1 })
  layers.push({ d: polys(trees), f: blue }, { d: poly(mainsail), f: '#f6f0e2' }, { d: poly(jib), f: coral, o: 0.8 }, { d: poly(hull), f: coral }, { d: poly(hull), f: blue, m: 1 }, { d: line(mast) + birds, k: blue, w: 3.4 })
  layers.push({ d: poly(bush), f: blue })
  const flowers = clumps(r, 13)
  layers.push({ d: flowers.map(([x, y]) => ring(x, y, 7)).join(''), f: '#f6f0e2' }, { d: flowers.map(([x, y]) => ring(x + 3, y - 2, 6)).join(''), f: coral })
  // Dust the drum missed, and the bare margin of the sheet.
  let dust = ''
  for (let i = 0; i < 170; i++) dust += `M${n(r() * W)} ${n(r() * H)}h.1`
  layers.push({ d: dust, k: '#f6f0e2', w: 2.2, o: 0.75 })
  layers.push({ d: `${frame}M9 9V${H - 9}H${W - 9}V9Z`, f: '#f6f0e2' })
  return layers
}

function film() {
  const r = random(9)
  const layers = [{ d: poly(rect(0, 0, W, HOR + 1)), f: linear(0, 0, 0, HOR, [0, '#6f8fa3'], [0.3, '#a3a9a2'], [0.6, '#ddb487'], [0.84, '#f3b267'], [1, '#fbcb80']) }]
  for (const [x, y, w] of clouds) for (let i = 0; i < 5; i++) layers.push({ d: ring(x + (r() - 0.5) * w * 1.7, y + 18 + (r() - 0.5) * 22, w * (0.35 + r() * 0.4), 4 + r() * 6), f: '#ffd9b0', o: 0.17 })
  layers.push({ d: poly(far), f: linear(0, 205, 0, HOR, [0, '#a98a83'], [1, '#d9a274']) }, { d: poly(near), f: '#866a6c', o: 0.75 })
  layers.push({ d: poly(rect(0, HOR, W, H - HOR)), f: linear(0, HOR, 0, H, [0, '#e3ae77'], [0.16, '#a79580'], [0.45, '#5e7a7e'], [1, '#2c4a55']) })
  // Water: longer strokes towards the viewer, dark and lit, then the sun's road.
  const waves = { dark: ['', '', ''], lit: ['', '', ''] }
  for (let i = 0; i < 300; i++) {
    const t = r() ** 1.4
    const w = (5 + t * 34) * (0.4 + r())
    waves[r() < 0.55 ? 'dark' : 'lit'][Math.min(2, Math.floor(t * 3))] += `M${n(r() * W)} ${n(HOR + 3 + t * 204)}h${n(w)}`
  }
  waves.dark.forEach((d, i) => { if (d) layers.push({ d, k: '#18303c', w: 1.4 + i * 1.2, o: 0.12 + i * 0.05 }) })
  waves.lit.forEach((d, i) => { if (d) layers.push({ d, k: '#ffce96', w: 1.2 + i, o: 0.17 - i * 0.04 }) })
  const road = ['', '', '']
  for (let i = 0; i < 170; i++) {
    const t = r() ** 1.2
    const w = (4 + t * 20) * (0.5 + r())
    road[Math.min(2, Math.floor(t * 3))] += `M${n(sun.x + (r() + r() + r() - 1.5) * (18 + t * 56) * 1.3 - w / 2)} ${n(HOR + 2 + t * 190)}h${n(w)}`
  }
  road.forEach((d, i) => layers.push({ d, k: ['#ffdfa4', '#ffd18c', '#ffc276'][i], w: 1.8 + i * 1.1, o: 0.6 - i * 0.1 }))
  layers.push({ d: frame, f: radial(sun.x, sun.y, 270, [0, '#ffc470', 0.72], [0.4, '#ff9c4c', 0.24], [1, '#ff8030', 0]) })
  layers.push({ d: ring(sun.x, sun.y, 33), f: '#fff3cf' })
  layers.push({ d: poly(cliff), f: linear(420, 260, 720, 480, [0, '#9a7450'], [0.4, '#5f5a41'], [1, '#2b3630']) }, { d: poly(rock), f: linear(404, 0, 540, 0, [0, '#d9995e'], [1, '#58443a', 0.5]) })
  const scrub = ['', '']
  for (let i = 0; i < 230; i++) {
    const x = 412 + r() * 300
    const y = 252 + r() * 220
    if (inside(cliff, x, y)) scrub[r() < 0.42 - (x - 420) / 900 ? 0 : 1] += `M${n(x)} ${n(y)}l${n((r() - 0.5) * 18)} ${n((r() - 0.5) * 12)}`
  }
  layers.push({ d: scrub[0], k: '#f0b068', w: 5, o: 0.24 }, { d: scrub[1], k: '#181f1c', w: 6, o: 0.22 })
  houses.forEach((h) => {
    const [a, b] = h.wall
    layers.push({ d: poly(h.wall), f: linear(a[0], 0, b[0], 0, [0, '#f6cd97'], [0.6, '#cfa079'], [1, '#8e7264']) })
    layers.push({ d: poly(h.roof), f: linear(h.roof[0][0], 0, h.roof[2][0], 0, [0, '#d07c4b'], [1, '#6e3d33']) })
  })
  const panes = houses.flatMap((h) => h.windows.map((w) => rect(...w)))
  layers.push({ d: polys(panes.filter((_, i) => i % 2 === 0)), f: '#ffda83' }, { d: polys(panes.filter((_, i) => i % 2 === 1)) + door, f: '#4a4446' })
  const red = linear(545, 0, 591, 0, [0, '#e06a42'], [0.4, '#c04e37'], [1, '#6b2f2e'])
  layers.push({ d: poly(tower), f: linear(545, 0, 591, 0, [0, '#ffe9c4'], [0.35, '#f6d6ac'], [0.75, '#b99c8c'], [1, '#7f7474']) }, { d: polys([...bands, dome]), f: red }, { d: poly(gallery), f: '#4b4447' }, { d: poly(lamp), f: '#ffe7a0' })
  for (const tree of trees) { const x = tree[0][0]; layers.push({ d: poly(tree), f: linear(x - 10, 0, x + 10, 0, [0, '#6e6b42'], [0.5, '#2f3e33'], [1, '#1c2a28']) }) }
  layers.push({ d: poly(hull.map(([x, y]) => [x, 786 - y])), f: '#181e24', o: 0.34 }, { d: poly(mainsail), f: linear(316, 0, 392, 0, [0, '#ffe3b8'], [1, '#b99c86']) }, { d: poly(jib), f: '#f9d9ac' }, { d: poly(hull), f: '#3e3230' }, { d: line(mast), k: '#4a3a34', w: 2.4 })
  // Out of focus in front.
  for (let i = 0; i < 5; i++) layers.push({ d: poly(bush.map(([x, y]) => [x * (1.16 - i * 0.05), y === 480 ? 480 : y - 14 + i * 7])), f: '#26332c', o: 0.42 })
  layers.push({ d: clumps(r, 12).map(([x, y]) => ring(x, y, 13)).join(''), f: '#8a6b3e', o: 0.28 }, { d: clumps(r, 9).map(([x, y]) => ring(x, y, 8)).join(''), f: '#f2a65a', o: 0.42 })
  layers.push({ d: ring(568, 100, 62), f: radial(568, 100, 62, [0, '#ffd278', 0.6], [1, '#ffa046', 0]) })
  layers.push({ d: poly(rect(0, 0, 130, H)), f: linear(0, 0, 130, 0, [0, '#ff6028', 0.34], [1, '#ff6028', 0]) })
  layers.push({ d: frame, f: radial(340, 230, 480, [0.45, '#3a2620', 0], [1, '#3a2620', 0.62]) })
  const grain = ['', '']
  for (let i = 0; i < 620; i++) grain[i % 2] += `M${n(r() * W)} ${n(r() * H)}h.1`
  layers.push({ d: grain[0], k: '#fff0d8', w: 3, o: 0.16 }, { d: grain[1], k: '#1c1410', w: 3, o: 0.17 })
  return layers
}

function linocut() {
  const r = random(21)
  const ink = '#1d2148'
  const paper = '#f4ebd8'
  const layers = []
  // Cuts gather in one path until something is printed over them.
  let cuts = ''
  const flush = () => { if (cuts) layers.push({ d: cuts, f: paper }); cuts = '' }
  const print = (d, color = ink) => { flush(); layers.push({ d, f: color }) }
  const cutPath = (x1, y1, x2, y2, w) => {
    const length = Math.hypot(x2 - x1, y2 - y1) || 1
    const k = (w * (0.85 + r() * 0.3))
    const px = (-(y2 - y1) / length) * k
    const py = ((x2 - x1) / length) * k
    const mx = x1 + (x2 - x1) * 0.6 + (r() - 0.5)
    const my = y1 + (y2 - y1) * 0.6 + (r() - 0.5)
    return `M${n(x1)} ${n(y1)}Q${n1(mx + px)} ${n1(my + py)} ${n(x2)} ${n(y2)}Q${n1(mx - px)} ${n1(my - py)} ${n(x1)} ${n(y1)}Z`
  }
  const cut = (...a) => { cuts += cutPath(...a) }
  const rough = (points, amount = 1.4) => points.flatMap((a, i) => {
    const b = points[(i + 1) % points.length]
    const steps = Math.max(1, Math.floor(Math.hypot(b[0] - a[0], b[1] - a[1]) / 24))
    return Array.from({ length: steps }, (_, k) => [a[0] + ((b[0] - a[0]) * k) / steps + (r() - 0.5) * amount * 2, a[1] + ((b[1] - a[1]) * k) / steps + (r() - 0.5) * amount * 2])
  })
  const circle = (x, y, size) => Array.from({ length: 30 }, (_, i) => [x + Math.cos((i / 30) * TAU) * size, y + Math.sin((i / 30) * TAU) * size])
  layers.push({ d: frame, f: paper })
  print(poly(rect(6, 6, W - 12, H - 12)))
  for (let i = 0; i < 62; i++) {
    const a = (i / 62) * TAU + (r() - 0.5) * 0.02
    let at = 60 + (i % 2) * 14
    while (at < 620) {
      const length = 74 + r() * 80 + at * 0.16
      const [x, y] = [sun.x + Math.cos(a) * at, sun.y + Math.sin(a) * at]
      if (x > -30 && x < W + 30 && y > -30 && y < HOR - 6) cut(x, y, sun.x + Math.cos(a) * (at + length), Math.min(HOR - 5, sun.y + Math.sin(a) * (at + length)), 3.4 + at * 0.016)
      at += length + 7 + r() * 9
    }
  }
  print(poly(rough(circle(sun.x, sun.y, 53))))
  print(poly(rough(circle(sun.x, sun.y, 43))), paper)
  for (const [x, y, w, h] of clouds.slice(0, 3)) {
    print(ring(x, y, w * 0.64, h + 5))
    for (let i = -1; i < 2; i++) cut(x - w * (0.5 - 0.1 * Math.abs(i)), y + i * 7.5, x + w * (0.5 - 0.14 * Math.abs(i)), y + i * 7.5, 5)
  }
  print(poly(rough(far)))
  for (let i = 0; i < 15; i++) { const [x, y] = [6 + i * 14, 222 + Math.max(0, i * 14 - 54) * 0.24]; cut(x, y, x + 16, Math.min(HOR - 6, y + 26), 4.4) }
  print(poly(rect(0, HOR - 3, W, H)))
  cut(-20, HOR + 1, W, HOR + 1, 3)
  for (let j = 0; j < 16; j++) {
    const t = j / 15
    const y = HOR + 12 + t ** 1.2 * 190
    let x = -30 + r() * 30
    while (x < 480) {
      const length = 34 + t * 46 + r() * 34
      const middle = x + length / 2
      if (Math.abs(middle - sun.x) < 30 + t * 52) cut(x - 8, y, x + length + 12, y + (r() - 0.5) * 2, 6 + t * 8)
      else if (r() < 0.8) { cut(x, y + 2, middle + 3, y - 2 - t * 3, 2.6 + t * 3.4); cut(middle - 3, y - 2 - t * 3, x + length, y + 2, 2.6 + t * 3.4) }
      x += length + 9 + r() * 12
    }
  }
  print(poly(rough(cliff.map(([x, y]) => [x - 7, y - 7]))))
  for (let i = 0; i < 26; i++) { const t = i / 26; const x = 416 + (1 - t) * 106 + (r() - 0.5) * 8; const y = 276 + t * 200; cut(x, y, x + 36 + r() * 18, y + 25 + r() * 12, 5.6) }
  for (let j = 0; j < 11; j++) for (let i = 0; i < 8; i++) { const x = 536 + i * 25 + (j % 2) * 12 + r() * 6; const y = 266 + j * 21 + r() * 5; cut(x, y, x + 15, y - 6 + r() * 3, 4.4) }
  for (const h of houses) {
    const [a, b, c, d] = h.wall
    print(poly([[a[0] - 5, a[1] - 4], [b[0] + 5, b[1] - 4], [c[0] + 5, c[1] + 4], [d[0] - 5, d[1] + 4]]) + poly(h.roof.map(([x, y], i) => [x + [-6, 0, 6][i], y + [4, -8, 4][i]])))
    print(poly(h.wall), paper)
    const [left, top, right] = h.roof
    for (let k = 0; k < 3; k++) { const t = (k + 1) / 3.4; cut(top[0] + (left[0] - top[0]) * t, top[1] + (left[1] - top[1]) * t + 3, top[0] + (right[0] - top[0]) * t, top[1] + (right[1] - top[1]) * t + 3, 4.6) }
    flush()
    layers.push({ d: polys(h.windows.map((w) => rect(...w))) + (h.door ? poly(rect(...h.door)) : '') + Array.from({ length: 4 }, (_, k) => cutPath(b[0] - 4 - k * 4.4, b[1] + 9 + k * 3, b[0] - 4 - k * 4.4, c[1] - 2, 2.6)).join(''), f: ink })
    for (const [x, y, w, hh] of h.windows) cuts += poly(rect(x + w / 2 - 1, y + 2, 2, hh - 4)) + poly(rect(x + 2, y + hh / 2 - 1, w - 4, 2))
  }
  print(poly(rough([[537, 258], [546, 104], [590, 104], [599, 258]])) + poly([[546, 94], [568, 60], [590, 94], [590, 118], [546, 118]]))
  print(poly(tower), paper)
  let hatch = polys(bands) + poly(gallery)
  for (const y of [126, 180, 231]) for (let k = 0; k < 4; k++) hatch += cutPath(582 - k * 4.4, y, 583 - k * 4.4, y + 18, 2.6)
  print(hatch)
  cut(548, 117, 588, 117, 3.4)
  cuts += poly(lamp)
  cut(557, 88, 568, 75, 3.4); cut(568, 75, 579, 88, 3.4)
  print(poly(rect(562, 91, 3, 20)) + poly(rect(571, 91, 3, 20)))
  trees.forEach((tree, i) => {
    const cx = [607, 648, 546][i]
    const [top, bottom] = [tree[0][1], tree[8][1]]
    print(poly(tree.map(([x, y]) => [cx + (x - cx) * 1.6, y + (y < top + 4 ? -5 : 3)])), paper)
    print(poly(tree.map(([x, y]) => [cx + (x - cx) * 1.15, y])))
    for (let y = top + 18; y < bottom - 6; y += 12) cut(cx - 2, y + 5, cx + 5, y - 2, 3)
  })
  print(poly(rough([[296, 378], [312, 366], [350, 272], [400, 366], [404, 378], [386, 400], [314, 400]])))
  cuts += polys([mainsail, jib, hull])
  let seams = cutPath(314, 380, 386, 380, 3.6)
  for (let k = 0; k < 4; k++) seams += cutPath(357, 316 + k * 12, 366 + k * 6, 318 + k * 12, 2.6)
  print(seams)
  print(poly(rough(bush)))
  for (let i = 0; i < 26; i++) { const x = 4 + r() * 150; const y = Math.max(410 + x * 0.36, 412) + r() * 46; const a = -1.9 + r() * 1.3; const l = 13 + r() * 13; cut(x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, 6) }
  flush()
  // The block's rough edge on the bare sheet; the inner outline runs the other way, so it stays open.
  layers.push({ d: frame + poly(rough([[13, 12], [W - 13, 13], [W - 12, H - 13], [12, H - 12]], 2).reverse()), f: paper })
  let chatter = ''
  for (let i = 0; i < 90; i++) chatter += `M${n(20 + r() * (W - 40))} ${n(20 + r() * (H - 40))}h.1`
  layers.push({ d: chatter, k: paper, w: 2, o: 0.7 })
  return layers
}

function pastel() {
  const r = random(33)
  const hex = (color) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
  const mixed = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)
  const ramp = (stops, t) => {
    const next = Math.max(1, stops.findIndex(([at]) => at >= t))
    const [a, b] = [stops[next - 1], stops[next === -1 ? stops.length - 1 : next]]
    return mixed(hex(a[1]), hex(b[1]), Math.max(0, Math.min(1, (t - a[0]) / (b[0] - a[0]))))
  }
  const skyRamp = [[0, '#3f6fb5'], [0.28, '#7c86c6'], [0.55, '#e58fa0'], [0.8, '#ff9e5e'], [1, '#ffc857']]
  const seaRamp = [[0, '#5fb3b8'], [0.4, '#2f86a8'], [1, '#1e4f8c']]
  const gradient = (stops, y1, y2) => linear(0, y1, 0, y2, ...stops)
  const layers = [{ d: poly(rect(0, 0, W, HOR + 2)), f: gradient(skyRamp, 0, HOR) }, { d: poly(rect(0, HOR, W, H - HOR)), f: gradient(seaRamp, HOR, H) }]
  layers.push({ d: poly(far), f: '#8a66b0' }, { d: poly(near), f: '#5c5aa8' }, { d: poly(cliff), f: '#6fa04a' }, { d: poly(meadow), f: '#3f7f4e' }, { d: poly(rock), f: '#d9774a' }, { d: poly(bush), f: '#2f7a55' })
  // Strokes of one colour and size share a path; each is a few waxy threads.
  const quantize = (rgb) => `#${rgb.map((v) => Math.max(0, Math.min(255, Math.round(v / 30) * 30)).toString(16).padStart(2, '0')).join('')}`
  const accents = [['#ffd98a', '#f27a6a', '#9a8fd8'], ['#8fd6cf', '#173f86', '#f0a56a'], ['#c7c24a', '#2f6e48', '#f0c060']].map((list) => list.map(hex))
  const threads = (x, y, angle, length, spread, count) => {
    let d = ''
    for (let i = 0; i < count; i++) {
      const side = (i / Math.max(1, count - 1) - 0.5) * spread
      const from = -length / 2 + (r() - 0.5) * length * 0.25
      const run = length * (0.8 + r() * 0.35)
      d += `M${n(x + Math.cos(angle) * from - Math.sin(angle) * side)} ${n(y + Math.sin(angle) * from + Math.cos(angle) * side)}l${n(Math.cos(angle) * run)} ${n(Math.sin(angle) * run)}`
    }
    return d
  }
  for (const [count, length, spread, width, mix] of [[230, 62, 12, 6.5, 0.05], [420, 38, 7, 4.2, 0.2]]) {
    const groups = new Map()
    for (let i = 0; i < count; i++) {
      const x = r() * W
      const y = r() * H
      const onBush = inside(bush, x, y)
      const onCliff = !onBush && inside(cliff, x, y)
      const onFar = inside(far, x, y)
      const onSea = y > HOR && !onBush && !onCliff
      const away = Math.hypot(x - sun.x, y - sun.y)
      let angle
      let color
      if (onBush) { angle = -1.2 + (r() - 0.5) * 1.1; color = hex('#2f7a55') }
      else if (onCliff) {
        const rocky = inside(rock, x, y)
        angle = rocky ? 1.15 + (r() - 0.5) * 0.6 : -0.3 + (r() - 0.5) * 0.8
        color = hex(rocky ? '#d9774a' : inside(meadow, x, y) ? '#3f7f4e' : '#6fa04a')
      } else if (onSea) { angle = (r() - 0.5) * 0.16; color = ramp(seaRamp, (y - HOR) / (H - HOR)) }
      else if (onFar) { angle = 0.35 + (r() - 0.5) * 0.3; color = hex('#7a62ae') }
      else {
        angle = away < 170 ? Math.atan2(y - sun.y, x - sun.x) + Math.PI / 2 + (r() - 0.5) * 0.25 : -0.22 + (r() - 0.5) * 0.34
        color = away < 62 ? hex('#ffd24d') : away < 86 ? hex('#ffb23f') : clouds.some(([cx, cy, w, h]) => ((x - cx) / (w * 0.7)) ** 2 + ((y - cy) / (h * 1.5)) ** 2 < 1) ? hex('#ffc9b8') : ramp(skyRamp, y / HOR)
      }
      const reach = (Math.abs(Math.sin(angle)) * length) / 2
      if (!onSea && !onCliff && !onBush && y + reach > HOR) continue
      if (onSea && y < HOR + 8) continue
      if (r() < mix) color = mixed(accents[onSea ? 1 : onCliff || onBush ? 2 : 0][Math.floor(r() * 3)], color, 0.45)
      color = color.map((v) => v + (r() - 0.5) * 34)
      const key = quantize(color)
      groups.set(key, (groups.get(key) ?? '') + threads(x, y, angle, length * (0.7 + r() * 0.6), spread, 2))
    }
    for (const [color, d] of groups) layers.push({ d, k: color, w: width, o: 0.82 })
  }
  // The sun in circles, and its road in short level strokes.
  layers.push({ d: ring(sun.x, sun.y, 42), f: '#ffd85c' })
  for (const [size, color] of [[38, '#ffe27a'], [29, '#fff0a0'], [20, '#ffe68a'], [11, '#fff6c0']]) {
    let d = ''
    for (let a = 0; a < TAU; a += 15 / size) d += threads(sun.x + Math.cos(a) * size, sun.y + Math.sin(a) * size, a + Math.PI / 2, 17, 5, 2)
    layers.push({ d, k: color, w: 3.6 })
  }
  ;['#ff9c4f', '#ffd35e', '#ffe9a0'].forEach((color, k) => {
    let d = ''
    for (let i = k; i < 42; i += 3) { const t = i / 42; d += threads(sun.x + (r() - 0.5) * (26 + t * 80), HOR + 9 + t * 188, (r() - 0.5) * 0.1, 30 + t * 34, 7, 3) }
    layers.push({ d, k: color, w: 4 })
  })
  // Things: a flat of colour, then a second and a third stick over it.
  const block = (points, colors, angle, width = 4) => {
    const shape = poly(points)
    layers.push({ d: shape, f: colors[0] }, { d: shape, k: colors[0], w: 3 })
    const xs = points.map((p) => p[0])
    const ys = points.map((p) => p[1])
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    colors.slice(1).forEach((color, i) => {
      let d = ''
      const from = (i + 0.6) / colors.length
      const count = Math.max(3, Math.round(((x1 - x0) * (y1 - y0)) / 420))
      for (let k = 0; k < count; k++) d += threads(x0 + (from + r() * (1 - from)) * (x1 - x0), y0 + r() * (y1 - y0), angle + (r() - 0.5) * 0.3, 18, 4, 2)
      layers.push({ d, k: color, w: width, c: shape })
    })
  }
  houses.forEach((h, i) => {
    block(h.wall, [['#ffe3a0', '#fbc98a', '#c68fa8'], ['#f9b7a0', '#e8a08f', '#a97fb0'], ['#fff0c4', '#ffd79a', '#c79bb0'], ['#fbd38c', '#f0b070', '#b07f9c']][i], 1.5)
    block(h.roof, ['#f0603c', '#d9452f', '#a83440'], i % 2 ? 0.7 : -0.7)
  })
  layers.push({ d: windows, f: '#28407e' }, { d: door, f: '#2f7f8c' })
  block(tower, ['#fff6dc', '#ffebc4', '#c9b4d4', '#9a92c8'], 1.55)
  for (const band of bands) block(band, ['#f0533a', '#e0432f', '#a8304a'], 0.05)
  layers.push({ d: poly(gallery), f: '#2b3a78' }, { d: poly(lamp), f: '#ffe45c' })
  block(dome, ['#e0432f', '#a8304a'], 0.5)
  layers.push({ d: Array.from({ length: 6 }, (_, i) => { const a = 2.7 + i * 0.18; return line([[568 + Math.cos(a) * 28, 101 + Math.sin(a) * 18], [568 + Math.cos(a) * 58, 101 + Math.sin(a) * 36]]) }).join(''), k: '#ffefa0', w: 4, o: 0.75 })
  for (const tree of trees) block(tree, ['#3f8a55', '#1f5f50', '#173f56'], 1.45)
  block(mainsail, ['#fff7e4', '#ffe1be'], 1.2)
  block(jib, ['#ffb48c', '#ff9a78'], 1.9)
  block(hull, ['#b23a34', '#8a2a3e'], 0.02)
  layers.push({ d: line(mast), k: '#4a2a3a', w: 3.4 })
  const flowers = clumps(r, 24)
  ;['#ffd34f', '#ff7f6a', '#fff0d0'].forEach((color, i) => layers.push({ d: flowers.filter((_, k) => k % 3 === i).map(([x, y]) => `M${n(x)} ${n(y)}l4 -3`).join(''), k: color, w: 8 }))
  // The paper's tooth, where the wax did not reach.
  let tooth = ''
  for (let i = 0; i < 330; i++) tooth += `M${n(r() * W)} ${n(r() * H)}h${n(1 + r() * 4)}`
  layers.push({ d: tooth, k: '#eccea8', w: 1.7, o: 0.6 })
  return layers
}

export const coverStyleArt = () => ({
  width: W,
  height: H,
  styles: { watercolor: watercolor(), risograph: risograph(), film: film(), linocut: linocut(), pastel: pastel() },
})

export const coverStyleArtJson = () => `${JSON.stringify(coverStyleArt())}\n`

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const here = dirname(fileURLToPath(import.meta.url))
  const json = coverStyleArtJson()
  writeFileSync(resolve(here, '../src/ordered/coverStyleArt.json'), json)
  const assets = resolve(here, '../../android/app/src/main/assets')
  if (existsSync(assets)) {
    mkdirSync(resolve(assets, 'ordered'), { recursive: true })
    writeFileSync(resolve(assets, 'ordered/cover_style_art.json'), json)
  }
  for (const [style, layers] of Object.entries(JSON.parse(json).styles)) console.log(style, layers.length, 'layers', JSON.stringify(layers).length, 'bytes')
}
