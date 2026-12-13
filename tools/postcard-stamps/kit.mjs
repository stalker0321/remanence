/**
 * The drawing kit for the city stamps of the European issues: inks by role,
 * the small path builders (box, windows, arcades, lancets), and the stamp
 * furniture every print shares (the sky with its sun, gulls, water, a clock
 * face, a cypress). Every coordinate is in the 76 x 76 window; a layer is
 * { d, fill?, stroke?, w?, o?, t? } as generate.mjs describes.
 */

export const ink = 'ink'
export const accent = 'accent'
export const sky = 'sky'
export const dusk = 'dusk'
export const sun = 'sun'
export const brick = 'brick'
export const sand = 'sand'
export const white = 'white'

export const n = (v) => Math.round(v * 100) / 100
export const repeat = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join('')
export const flat = (...parts) => parts.flat()
export const solid = (d, fill = ink) => [{ d, fill }]
export const pen = (d, stroke = ink, w = 1) => [{ d, stroke, w }]

export function multiply(a, b) {
  return [
    a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
  ].map(n)
}
/** Applies t to the layers; a layer already placed keeps its own matrix inside t. */
export const group = (t, layers) => layers.map((layer) => ({ ...layer, t: layer.t ? multiply(t, layer.t) : t }))
export const place = (x, y, layers, sx = 1, sy = sx) => group([sx, 0, 0, sy, x, y], layers)

export const box = (x, y, w, h) => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`
export const circle = (x, y, r) => `M${n(x - r)} ${n(y)}a${r} ${r} 0 1 0 ${n(2 * r)} 0a${r} ${r} 0 1 0 ${n(-2 * r)} 0Z`
export const disc = (x, y, r, color = sun) => solid(circle(x, y, r), color)
export const row = (count, x, pitch, draw) => repeat(count, (i) => draw(n(x + pitch * i), i))
export const windows = (count, x, y, pitch, w, h) => row(count, x, pitch, (a) => box(a, y, w, h))
export function arch(x, y, w, h) {
  return `M${x} ${y}v${n(w / 2 - h)}a${w / 2} ${w / 2} 0 0 1 ${w} 0V${y}Z`
}
export function lancet(x, y, w, h) {
  return `M${x} ${y}v${n(w - h)}q0 ${n(-w * 0.65)} ${w / 2} ${-w}q${w / 2} ${n(w * 0.35)} ${w / 2} ${w}V${y}Z`
}
export const arcade = (count, x, y, pitch, w, h, opening = arch) => row(count, x, pitch, (a) => opening(a, y, w, h))
export const cross = (x, y, h = 5) => `M${x} ${y}v${h}m-1.6 ${n(-h * 0.66)}h3.2`
export const polar = (x, y, r, a) => [n(x + r * Math.cos(a)), n(y + r * Math.sin(a))]
export const radial = (count, draw, phase = 0) => repeat(count, (i) => draw((i * 2 * Math.PI) / count + phase, i))

export function skyPrint(x, y, r, clouds = 'M2 10H24M10 13H31M49 32H68M59 35H76', color = sky) {
  return flat(solid('M0 0H76V76H0Z', color), disc(x, y, r), pen(clouds, white, 0.85))
}
export function gulls(x, y, s = 1, color = ink) {
  return place(x, y, pen('M0 5q2.5-2.6 5 0 2.5-2.6 5 0M11 0q1.6-1.9 3.2 0 1.6-1.9 3.2 0', color, 1.1), s)
}
export function water(y) {
  return flat(
    solid(box(0, y, 76, 76 - y), accent),
    pen(`M2 ${y + 3}h14m9 1h9m18-1h18M9 ${y + 8}h17m11 1h14m7-2h6M2 73h12m18-1h10m12 1h20`, sky, 0.95),
  )
}
export function clock(x, y, r) {
  return flat(
    disc(x, y, r, ink),
    disc(x, y, n(r * 0.78), white),
    pen(`M${n(x - r * 0.4)} ${n(y - r * 0.3)}L${x} ${y}l${n(r * 0.28)} ${n(-r * 0.51)}`, ink, n(r * 0.19)),
  )
}
export function cypress(x, y, s = 1, color = ink) {
  return place(x, y, flat(solid('M0 0C-5-3-3-18 0-27C3-18 5-3 0 0Z', color), pen('M0-12V3', color, 1.4)), s)
}

export const names = (en, ru, uk) => ({ en, ru, uk })
export const stamp = (motif, label, layers) => ({ motif, names: label, layers })
