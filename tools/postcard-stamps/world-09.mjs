/**
 * World issue, batch 09 (December 2026): New York, San Francisco, Los
 * Angeles, Chicago, Toronto, Montreal, Mexico City, Havana, Rio de Janeiro
 * and Buenos Aires. Three colour prints per city in the 76 x 76 window, drawn
 * with the shared kit at the second sheet's detail, and each city's landmark
 * plate (200 x 140, strokes only) in the engravings' manner. Buildings,
 * streets, water and local details only: no flags, emblems or state symbols,
 * no statues still under copyright where panorama is not free.
 * generate.mjs adds the cities to the registry.
 */
import {
  accent, arcade, arch, box, brick, circle, disc, dusk, flat, group, gulls, ink, lancet,
  n, names, pen, place, polar, radial, repeat, row, sand, sky, skyPrint, solid, stamp, sun, water, white, windows,
} from './kit.mjs'

// ---- plate helpers (engravings.mjs keeps its own; the plates share its manner) --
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
/** Water under a bridge or a quay, the study's broken lines. */
const river = (y = 118) =>
  line(`M3 ${y}H197M17 ${y + 6}H66M91 ${y + 6}H118M147 ${y + 6}H186M54 ${y + 12}H101M123 ${y + 12}H154M84 ${y + 18}H140`, 1.3)

// ---- symmetry: draw half a figure, mirror the rest --------------------------------
const ARITY = { M: 2, L: 2, H: 1, V: 1, Q: 4, T: 2, C: 6, S: 4, A: 7, Z: 0 }
/** The path mirrored in the vertical x = c: absolute x goes to 2c - x, relative dx to -dx, arcs flip their sweep. */
function mirror(d, c) {
  const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e-?\d+)?/g) ?? []
  let out = '', cmd = 'M', i = 0
  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i])) {
      cmd = tokens[i++]
      out += cmd
      if (cmd === 'Z' || cmd === 'z') continue
    }
    const up = cmd.toUpperCase(), abs = cmd === up
    const a = tokens.slice(i, i + ARITY[up]).map(Number)
    i += ARITY[up]
    const fx = (x) => (abs ? 2 * c - x : -x)
    const m = up === 'H' ? [fx(a[0])] : up === 'V' ? a
      : up === 'A' ? [a[0], a[1], -a[2], a[3], 1 - a[4], fx(a[5]), a[6]]
      : a.map((v, k) => (k % 2 === 0 ? fx(v) : v))
    out += m.map(n).join(' ') + ' '
  }
  return out.trim()
}
/** A half figure and its mirror image in x = c. */
const both = (d, c) => `${d}${mirror(d, c)}`

// ---- shapes shared by the prints --------------------------------------------------
/** A palm: a curved trunk from (x, y) to its crown at (x + lean, y - h), fronds drooping. */
function palm(x, y, h, lean = 0, s = 1, color = ink) {
  const tx = n(x + lean), ty = n(y - h)
  const frond = (dx, dy) => `M${tx} ${ty}q${n(dx * 0.5 * s)} ${n((-3 + dy * 0.2) * s)} ${n(dx * s)} ${n(dy * s)}`
  return flat(
    pen(`M${x} ${y}Q${n(x + lean * 0.1)} ${n(y - h * 0.55)} ${tx} ${ty}`, color, n(1.5 * s)),
    pen(frond(-7, 3) + frond(7, 3) + frond(-5, 5.5) + frond(5, 5.5) + frond(-6.5, -0.5) + frond(6.5, -0.5) + frond(-1.5, 6), color, n(1.3 * s)),
  )
}
/** A rounded 1950s car facing right, its wheels on y. */
function oldCar(x, y, body, roof = white, s = 1) {
  return place(x, y, flat(
    solid('M-11 -1.6V-4.4Q-11 -6 -8.6 -6.2L-5 -6.4L-2.6 -9.4Q-1.6 -10.4 0.4 -10.4H4.6Q6.4 -10.4 7.4 -9L9.4 -6.4L12.6 -6Q14 -5.6 14 -4V-1.6Z', body),
    solid('M-1.8 -6.6 0.2 -9.2H3.4V-6.6ZM4.6 -6.6V-9.2H6.8L8.6 -6.6Z', roof),
    pen('M-10.4 -3.6H13.4', white, 0.6),
    disc(-6, -1.4, 2.1, ink), disc(8.6, -1.4, 2.1, ink),
    disc(-6, -1.4, 0.8, sand), disc(8.6, -1.4, 0.8, sand),
  ), s)
}

// New York • the Empire State and the Chrysler at dusk, the Brooklyn Bridge, a yellow cab on a brownstone street.
/** The Empire State in elevation: [half-width, height] of the base, the setbacks, the shaft and the crown steps. */
const ESB_STEPS = [[30, 10], [22, 22], [16, 28], [11.5, 76], [9, 81], [7, 85], [5.2, 88]]
/** The right half of its outline standing on (c, y), scaled by sx, sy; mirror it for the whole. */
function esbHalf(c, y, sx, sy) {
  let d = ''
  ESB_STEPS.forEach(([hw, h], i) => { const x = n(c + hw * sx); d += i ? `H${x}` : `M${x} ${y}`; d += `V${n(y - h * sy)}` })
  return `${d}H${c}`
}
/** The whole outline closed along the street, for a fill. */
function esbShape(c, y, sx, sy) {
  const right = []
  ESB_STEPS.forEach(([hw, h], i) => { const x = n(c + hw * sx); if (i) right.push([x, right[right.length - 1][1]]); right.push([x, i ? right[right.length - 1][1] : y], [x, n(y - h * sy)]) })
  const pts = [...right, ...right.slice().reverse().map(([x, py]) => [n(2 * c - x), py])]
  return `M${pts.map((p) => p.join(' ')).join('L')}Z`
}
/** The Chrysler's crown: arches on short legs, each tier springing from the curve of the one below. */
function chryslerArches(y, r, k, leg, count) {
  const arches = []
  for (let i = 0; i < count; i++) {
    arches.push([n(r), n(y), n(y - leg)])
    const r2 = r - k
    y = y - leg - Math.sqrt(r * r - r2 * r2)
    r = r2
  }
  return arches
}
/** The arches as closed shapes about x = c. */
const chryslerCrown = (c, arches) => arches.map(([r, y, s]) => `M${n(c - r)} ${y}V${s}A${r} ${r} 0 0 1 ${n(c + r)} ${s}V${y}Z`).join('')

function empireState() {
  const c = 38, g = 76, sx = 0.5, sy = 0.62
  const top = (h) => n(g - h * sy)
  const outline = both(esbHalf(c, g, sx, sy), c)
  const arches = chryslerArches(31, 4.4, 0.8, 1.6, 5)
  const crown = chryslerCrown(62, arches)
  const sunburst = arches.slice(0, 4).map(([r, , y]) => [-0.6, 0, 0.6].map((k) => {
    const [px, py] = polar(62, y, r * 0.6, -Math.PI / 2 + k)
    return `M${n(px - 0.5)} ${n(py + 0.8)}L${px} ${n(py - 0.6)}L${n(px + 0.5)} ${n(py + 0.8)}Z`
  }).join('')).join('')
  return flat(
    skyPrint(14, 15, 8, 'M0 30H10M22 7H34M50 12H66M56 15H72'),
    gulls(46, 22, 0.7),
    // midtown behind, in the evening haze
    solid('M0 76V40H5V34H11V76ZM11 76V48H19V76ZM55 76V44H58V76ZM67 76V36H71V30H76V76Z', dusk),
    pen('M2.5 42V74M8 36V74M15 50V74M69 38V74M73.5 32V74', sky, 0.6),
    // the Chrysler: its shaft, the arches stepping up and their sunburst windows, the needle
    solid('M57.6 76V31H66.4V76Z', white),
    pen('M57.6 76V31H66.4V76', ink, 0.6),
    pen('M60 33V74M62 33V74M64 33V74', sky, 0.6),
    solid(crown, white),
    pen(crown, ink, 0.55),
    solid(sunburst),
    pen(`M62 ${n(arches[4][2] - arches[4][0])}V5`, ink, 0.8),
    pen('M56.6 31H67.4', ink, 1),
    // the Empire State: the antenna, the mast and its cap, the crown's steps, the shaft
    pen(`M${c} 0V${n(top(105.6) + 0.4)}`, ink, 0.8),
    solid(both(`M${c} ${top(88)}H${n(c + 1.9)}L${n(c + 1.4)} ${top(102)}H${c}Z`, c), white),
    solid(`M${n(c - 1.4)} ${top(102)}A1.4 1.4 0 0 1 ${n(c + 1.4)} ${top(102)}Z`, white),
    pen(both(`M${c} ${top(88)}H${n(c + 1.9)}L${n(c + 1.4)} ${top(102)}A1.4 1.4 0 0 0 ${c} ${n(top(102) - 1.4)}`, c), ink, 0.6),
    solid(esbShape(c, g, sx, sy), sand),
    pen(outline, ink, 0.75),
    pen(both([2.1, 4.2].map((k) => `M${n(c + k)} ${n(top(28) - 0.8)}V${n(top(76) + 0.8)}`).join(''), c) + `M${c} ${n(top(28) - 0.8)}V${n(top(76) + 0.8)}`, ink, 0.5),
    pen(both(`M${n(c + 2.2)} ${n(top(76) - 0.6)}V${n(top(81) + 0.6)}`, c), ink, 0.45),
    solid(both(windows(4, c + 1.4, 63.6, 2.5, 1.2, 1.8) + windows(4, c + 1.4, 66.6, 2.5, 1.2, 1.8) + windows(2, c + 1.4, 59.8, 2.5, 1.2, 1.6) + windows(4, c + 4, 71.6, 2.7, 1.3, 2.4), c)),
    solid(box(c - 1.6, 71.2, 3.2, 4.8)),
    // the street at the foot of the towers, lit
    solid('M0 76V58H9V54H19V76ZM53 76V62H76V76Z'),
    solid(windows(3, 1.6, 61, 3.4, 1.4, 2) + windows(3, 9.6, 57, 3.4, 1.4, 2) + windows(3, 9.6, 64, 3.4, 1.4, 2) + windows(3, 1.6, 68, 3.4, 1.4, 2) + windows(6, 55, 65, 3.6, 1.6, 2.2) + windows(6, 55, 71, 3.6, 1.6, 2.2), sun),
  )
}

function brooklyn() {
  // the main cables sag from the tower to the right, the side span to the left
  const main = (x) => `M${x} 13Q${n(x + 20)} 44 76 41`
  const hangers = repeat(10, (i) => {
    const x = 43 + i * 3.4, t = (x - 39) / 37
    const y = (1 - t) * (1 - t) * 13 + 2 * t * (1 - t) * 44 + t * t * 41
    return `M${n(x)} ${n(y)}V45`
  })
  const stays = repeat(5, (i) => `M39 14L${n(48 + i * 6)} 45`) + repeat(3, (i) => `M15 14L${n(9 - i * 4)} 45`)
  return flat(
    skyPrint(64, 13, 8, 'M0 8H18M4 11H24M40 6H56'),
    gulls(50, 24, 0.7),
    // lower Manhattan across the river
    solid('M44 46V30H49V24H53V46ZM53 46V34H58V46ZM58 46V20H62V14H64V20H67V46ZM67 46V30H72V27H76V46Z', dusk),
    pen('M50 27V45M60 22V45M65 22V45M69 33V45', sky, 0.6),
    water(52),
    // the deck
    solid('M0 44H76V48H0Z'),
    pen('M0 45.2H76', sand, 0.6),
    // cables, hangers and the diagonal stays
    pen(hangers + 'M3 45V34M6 45V31M9 45V28M12 45V24', ink, 0.45),
    pen(stays, ink, 0.45),
    pen(main(39) + 'M15 13Q8 26 0 35', ink, 1.1),
    // the stone tower and its two pointed arches
    solid('M14 62V12H40V62Z', sand),
    solid('M13 12H41V9H13Z', sand),
    pen('M13 9H41V12H13ZM14 12V62M40 12V62', ink, 0.8),
    solid('M17.2 46V27Q17.2 20 21 17.4Q24.8 20 24.8 27V46ZM29.2 46V27Q29.2 20 33 17.4Q36.8 20 36.8 27V46Z', sky),
    pen('M17.2 46V27Q17.2 20 21 17.4Q24.8 20 24.8 27V46M29.2 46V27Q29.2 20 33 17.4Q36.8 20 36.8 27V46', ink, 0.9),
    solid('M17.2 44H24.8V48H17.2ZM29.2 44H36.8V48H29.2Z'),
    pen('M14 15H40M14 52H40M27 13V46', brick, 0.8),
    solid('M12 62H42V66H12Z'),
    pen('M8 58H12M42 58H50M20 70H34M2 72H12M58 64H74', sand, 1.1),
    pen('M48 56H60M54 60H70', sun, 1.2),
  )
}

function yellowCab() {
  const escape = (y) => `M44 ${y}H70V${y + 1.4}H44ZM46 ${y}l6-8M64 ${y}l-6-8`
  return flat(
    skyPrint(62, 12, 7, 'M0 6H18M40 8H54'),
    // a wooden water tank on the roof
    solid('M7 22 9 14H19L21 22Z', ink),
    solid('M8.6 14V8.4H19.4V14Z', brick),
    solid('M7.6 8.8 14 4 20.4 8.8Z'),
    pen('M8.6 10.4H19.4M8.6 12.6H19.4', ink, 0.6),
    pen('M10 14 9 22M18 14 19 22M9.4 18H18.6', ink, 0.7),
    // the brownstones: stoops, cornices, window rows
    solid('M0 22H36V60H0Z', brick),
    solid('M-1 20H37V23H-1Z'),
    solid(windows(4, 2.4, 26, 8.6, 4, 6) + windows(4, 2.4, 36, 8.6, 4, 6)),
    pen('M2 33H34M2 43H34', sand, 0.9),
    ...[2, 19].map((x) => flat(
      solid(box(x + 6, 43, 8, 10), sand),
      solid(box(x + 7.6, 44.6, 4.8, 8.4)),
      solid(`M${x} 60V58h2.4v-1.8h2.4v-1.8h2.4v-1.6H${x + 15}V60Z`, sand),
      pen(`M${x} 58H${x + 2.4}M${x + 2.4} 56.2H${x + 4.8}M${x + 4.8} 54.4H${x + 7.2}`, ink, 0.6),
      pen(`M${x + 0.6} 58V53.4L${x + 6} 48`, ink, 0.8),
    )).flat(),
    // a lighter block across the side street, its fire escape
    solid('M38 14H76V60H38Z', sand),
    solid('M37 12H77V15H37Z', ink),
    solid(windows(4, 41, 18, 9, 4, 6) + windows(4, 41, 30, 9, 4, 6) + windows(4, 41, 42, 9, 4, 6)),
    pen(escape(26) + escape(38) + escape(50), ink, 0.7),
    pen('M44 26V24M70 26V24M44 38V36M70 38V36M44 50V48M70 50V48M44 24.6H70M44 36.6H70M44 48.6H70', ink, 0.5),
    solid('M40 60V53h6v7ZM62 60V53h10v7Z', accent),
    // the street and the cab
    solid('M0 60H76V76H0Z'),
    pen('M0 61H76', sand, 0.9),
    pen('M2 72h8m6 0h8m6 0h8m6 0h8m6 0h8m6 0h8', sand, 1),
    solid('M16 67V61.6Q16 59.6 18.4 59.4L24 58.8L28.6 53.6Q29.6 52.6 31.4 52.6H45Q47 52.6 48 53.6L52.6 58.8L58.4 59.4Q61 59.6 61 62V67Z', sun),
    solid('M30 59 32.6 54.6H37.6V59ZM39.4 59V54.6H44.6L47.6 59Z', sky),
    solid('M34.6 52.6V50.4H42V52.6Z', white),
    solid(repeat(9, (i) => box(18 + i * 4.6, 61.4, 2.3, 1.6))),
    pen('M38.6 59V66', ink, 0.5),
    disc(24, 67, 3.4, ink), disc(53, 67, 3.4, ink), disc(24, 67, 1.3, sand), disc(53, 67, 1.3, sand),
    disc(60, 62, 0.9, white),
    // a hydrant on the kerb
    solid('M68 61V56.6Q68 55 69.6 55Q71.2 55 71.2 56.6V61ZM67.2 57.4H72V58.4H67.2Z', brick),
  )
}

// ---- the plate: the Brooklyn Bridge ----------------------------------------------
/** A point on the quadratic from p0 over c to p2 at t. */
const quad = (p0, c, p2, t) => [0, 1].map((k) => n((1 - t) * (1 - t) * p0[k] + 2 * t * (1 - t) * c[k] + t * t * p2[k]))

// ---- the plate: the Empire State and Midtown -------------------------------------
/** A rooftop water tank on its legs, standing on y. */
const tank = (x, y) => `M${x - 4} ${y}V${y - 3}M${x + 4} ${y}V${y - 3}M${x - 5} ${y - 3}H${x + 5}` + rect(x - 4, y - 10, 8, 7) + `M${x - 4.6} ${y - 10}L${x} ${y - 14}L${x + 4.6} ${y - 10}`

function empirePlate() {
  const c = 100, g = 122
  const at = (h) => g - h
  const piers = (hw, y0, y1, pitch = 3.8) => {
    let d = `M${c} ${y0}V${y1}`
    for (let k = pitch; k < hw - 1.5; k += pitch) d += both(`M${n(c + k)} ${y0}V${y1}`, c)
    return d
  }
  // the Chrysler, farther off to the right
  const cc = 160
  const arches = chryslerArches(60, 8, 1.5, 3, 5)
  const last = arches[arches.length - 1]
  const needleFoot = n(last[2] - last[0])
  return [
    // the Empire State: the stepped outline, the mast and its cap, the antenna
    line(both(esbHalf(c, g, 1, 1), c)),
    line(both(`M${c + 3.6} ${at(88)}L${c + 2.6} ${at(102)}A2.6 2.6 0 0 0 ${c} ${at(104.6)}`, c), 1.5),
    line(`M${c} ${at(104.6)}V2`, 1.3),
    line(both(`M${c + 1.2} ${at(89)}L${c + 0.9} ${at(101)}`, c) + `M${c - 3.1} ${at(95)}H${c + 3.1}`, 1),
    // the piers running up the shaft and the crown, the setbacks' window rows
    line(piers(11.5, at(29), at(75)), 1),
    line(piers(9, at(77), at(80), 3) + piers(7, at(82), at(84), 3), 0.9),
    line(both(panes(4, c + 4.4, at(20), 4.4, 2, 3.4) + panes(4, c + 4.4, at(15), 4.4, 2, 3.4) + panes(2, c + 4.4, at(26.4), 4.6, 2, 3), c), 0.9),
    // the base and its entrance
    line(rect(c - 4.5, at(8), 9, 8) + both(panes(3, c + 9, at(7.6), 6.4, 3, 5), c), 1),
    // the Chrysler: the setbacks, the shaft, the arches stepping up with their windows, the needle
    line(both(`M${cc + 15} ${g}V96H${cc + 10.5}V88H${cc + 7.5}V${arches[0][1]}`, cc), 1.5),
    line(`M${cc - 9} ${arches[0][1]}H${cc + 9}` + chryslerCrown(cc, arches), 1.25),
    line(both(`M${cc + 1.4} ${needleFoot}L${cc} 34`, cc) + `M${cc} 34V30`, 1.1),
    line(arches.slice(0, 4).map(([r, , y]) => [-0.62, 0, 0.62].map((k) => {
      const [px, py] = polar(cc, y + 0.6, r * 0.58, -Math.PI / 2 + k)
      return `M${n(px - 0.9)} ${n(py + 1.2)}L${px} ${n(py - 0.9)}L${n(px + 0.9)} ${n(py + 1.2)}`
    }).join('')).join(''), 0.9),
    line(`M${cc} 63V87` + both(`M${cc + 3.6} 63V87`, cc) + panes(4, cc - 12, 100, 6.4, 2.6, 4) + panes(4, cc - 12, 108, 6.4, 2.6, 4), 0.95),
    // Midtown round their feet: blocks, a water tank, a stepped tower
    line('M8 122V94H30V122M30 122V70H62V122', 1.5),
    line(tank(46, 70), 1.2),
    line(panes(3, 13, 100, 6, 2.6, 5) + panes(3, 13, 110, 6, 2.6, 5) + panes(4, 35, 78, 7, 3, 6) + panes(4, 35, 92, 7, 3, 6) + panes(4, 35, 106, 7, 3, 6), 1),
    line('M130 122V100H145M175 122V90H196V122', 1.5),
    line(tank(186, 90) + panes(3, 178.5, 96, 6, 2.6, 5) + panes(3, 178.5, 108, 6, 2.6, 5) + panes(2, 133, 106, 6, 2.6, 5), 1),
    ground(g),
  ]
}

// San Francisco • the Golden Gate over the fog, a cable car above the bay, the Painted Ladies.
function goldenGate() {
  const near = [52, 7], far = [15, 29], sag = [31, 66]
  const hangers = repeat(9, (i) => { const [x, y] = quad(near, sag, far, (i + 1) / 10); return `M${x} ${y}V45` })
  const tower = (x, top, h, k) => flat(
    solid(`M${n(x - 4.4 * k)} 46L${n(x - 4 * k)} ${top}H${n(x - 2.2 * k)}L${n(x - 2 * k)} 46ZM${n(x + 2 * k)} 46L${n(x + 2.2 * k)} ${top}H${n(x + 4 * k)}L${n(x + 4.4 * k)} 46Z`, brick),
    solid(repeat(4, (i) => box(n(x - 3.2 * k), n(top + 1 + i * h), n(6.4 * k), n(1.6 * k))), brick),
    solid(box(n(x - 4.6 * k), n(top - 0.6), n(9.2 * k), n(1.4 * k)), brick),
  )
  return flat(
    skyPrint(64, 13, 8, 'M0 8H22M6 11H28M40 26H58'),
    gulls(30, 12, 0.75),
    // the Marin headlands and the fog pouring over them
    solid('M0 44V34Q8 26 18 30Q28 22 40 30Q52 26 60 33Q68 30 76 34V44Z', dusk),
    solid('M0 44V39Q5 35 10 38Q15 34 21 37Q27 33 33 37Q40 34 46 38Q52 35 58 39Q65 36 70 39Q73 37 76 38V44Z', white),
    water(46),
    // the far tower, the cable sweeping down and up to the near one
    tower(15, 29, 4, 0.5),
    pen(hangers, brick, 0.45),
    pen(`M${near.join(' ')}Q${sag.join(' ')} ${far.join(' ')}M56 7Q64 30 76 37`, brick, 1),
    pen('M60 18V45M64 26V45M68 31V45M72 34V45', brick, 0.45),
    solid('M0 44.6H76V47.6H0Z', brick),
    pen('M0 47.6H76', ink, 0.8),
    pen(repeat(19, (i) => `M${i * 4} 47.6l2 1.6 2-1.6`), ink, 0.5),
    tower(52, 4, 9, 1),
    pen('M47.6 46H56.4', ink, 0.8),
    solid('M46 58V48H58V58Z', brick),
    solid('M44 58H60V61H44Z'),
    // a sail and the light on the water
    solid('M18 64V52L27 64Z', white),
    solid('M15 65H29L27 67.6H17Z'),
    pen('M18 51V65', ink, 0.8),
    pen('M34 56H44M62 52H72M36 70H58M8 72H20', sun, 1.2),
  )
}

function cableCar() {
  const tilt = [1, 0.2, 0, 1, 0, -4]
  const car = flat(
    // roof and clerestory, the cream window band, the maroon panels
    solid('M19 44.6H57V47H19ZM24 42.6H52V44.6H24Z'),
    solid('M21 47H55V64H21Z', sand),
    solid('M21 56H55V64H21Z', brick),
    solid(windows(4, 30.6, 49, 4, 2.8, 5), sky),
    pen('M21.6 47V64M25 47V56M28.6 47V56M47.4 47V56M51 47V56M54.4 47V56', ink, 0.8),
    pen('M21 56H55M29.6 47V64M46.4 47V64', white, 0.7),
    solid('M20 64H56V66H20Z'),
    disc(26, 66.6, 1.6, ink), disc(50, 66.6, 1.6, ink),
    disc(23, 52, 1.1, sun),
    pen('M38 42.6V40.4', ink, 0.8),
    // riders hanging on at the open ends
    disc(23.2, 49.2, 1, ink), disc(52.8, 49.2, 1, ink),
    pen('M23.2 50.4V58M52.8 50.4V58', ink, 1.5),
  )
  const villa = (x, w, top, wall, k) => flat(
    solid(`M${x} 76V${top + 5}L${n(x + w / 2)} ${top}L${x + w} ${top + 5}V76Z`, wall),
    pen(`M${x} ${top + 5}L${n(x + w / 2)} ${top}L${x + w} ${top + 5}`, ink, 1),
    solid(windows(2, n(x + w * 0.18), top + 8, n(w * 0.38), n(w * 0.26), 4) + windows(2, n(x + w * 0.18), top + 16, n(w * 0.38), n(w * 0.26), 4), k),
  )
  return flat(
    skyPrint(60, 11, 7, 'M0 6H18M4 9H26M40 18H52'),
    // the bay below the hill, Alcatraz and the far shore
    solid('M30 30Q40 26 52 29Q64 25 76 28V34H30Z', dusk),
    solid('M30 33H76V48H30Z', accent),
    pen('M34 37h8m6 2h10m6-3h8M38 43h14m6 1h12', sky, 0.8),
    solid('M52 38V35.6H56V34H60V35.6H63V38Z'),
    solid('M56.6 34V31H57.6V34Z', white),
    disc(57.1, 30.6, 0.8, sun),
    // the houses climbing the hill on the left
    villa(-2, 12, 10, white, ink),
    villa(10, 12, 15, sun, ink),
    villa(22, 11, 22, sky, ink),
    // the street running down to the water, the rails and the slot
    solid('M0 76V52L76 67.2V76Z'),
    pen('M0 56 76 71.2M0 60 76 75.2', sand, 0.8),
    pen('M0 58 76 73.2', sand, 0.5),
    group(tilt, car),
    pen('M66 76V64M64 64H68', ink, 1),
  )
}

/** A Victorian row house: a steep gable, a bay window, stoop and trim. */
function lady(x, w, top, wall, trim) {
  const body = top + 7
  const m = n(x + w / 2)
  return flat(
    solid(`M${x} 64V${body}L${m} ${top}L${x + w} ${body}V64Z`, wall),
    pen(`M${n(x - 0.6)} ${n(body + 0.4)}L${m} ${n(top - 0.6)}L${n(x + w + 0.6)} ${n(body + 0.4)}`, ink, 1.2),
    pen(`M${n(x + 1.6)} ${body}H${n(x + w - 1.6)}`, trim, 0.9),
    disc(m, n(top + 4.2), 1.2, ink),
    // the bay window over two floors, the side windows
    solid(`M${n(x + 1.2)} ${n(body + 3)}h${n(w * 0.52)}v${n(64 - body - 12)}h${n(-w * 0.52)}Z`, trim),
    solid(windows(2, n(x + 2.2), n(body + 4.6), n(w * 0.26), n(w * 0.16), 5.4) + windows(2, n(x + 2.2), n(body + 13.4), n(w * 0.26), n(w * 0.16), 5.4)),
    solid(box(n(x + w * 0.72), n(body + 4.6), n(w * 0.16), 5.4) + box(n(x + w * 0.72), n(body + 13.4), n(w * 0.16), 5.4)),
    solid(box(n(x + w * 0.7), 56.4, n(w * 0.2), 7.6), trim),
    solid(box(n(x + w * 0.74), 57.6, n(w * 0.12), 6.4)),
    pen(`M${x} ${n(body + 11.6)}H${x + w}`, trim, 0.8),
  )
}

function paintedLadies() {
  return flat(
    skyPrint(14, 13, 8, 'M0 26H14M28 6H46M50 9H62'),
    // downtown across the city: the pyramid and its neighbours
    solid('M30 40V24H35V40ZM40 40V18H45V40ZM62 40V22H66V16H70V40ZM70 40V27H76V40Z', dusk),
    solid('M50 40 54.4 4 58.8 40Z', white),
    pen('M50 40 54.4 4 58.8 40M51.4 28H57.4M48 38H50.6M58.2 38H61', ink, 0.7),
    pen('M42 20V38M64 18V38', sky, 0.6),
    // the row stepping down the hill
    lady(2, 13.8, 26, sky, white),
    lady(15.8, 13.8, 28, sun, white),
    lady(29.6, 13.8, 30, white, brick),
    lady(43.4, 13.8, 32, brick, sand),
    lady(57.2, 13.8, 34, sand, accent),
    solid('M0 64H76V66H0Z'),
    // the lawn of Alamo Square, a cypress and a path
    solid('M0 76V66Q38 60 76 66V76Z', accent),
    pen('M-2 70Q38 63 78 70', dusk, 1),
    pen('M8 74Q38 67 70 74', sand, 1.4),
    solid('M72 66Q66 60 69 50Q71 44 76 46V66Z'),
    solid('M4 66Q-2 58 2 50Q0 48 0 46V66Z'),
  )
}

// ---- the plate: the Golden Gate Bridge ----------------------------------------------
function goldenGatePlate() {
  const tower = (x) => [
    line(`M${x - 10} 112 ${x - 8} 12H${x - 4}L${x - 3} 112M${x + 3} 112 ${x + 4} 12H${x + 8}L${x + 10} 112`),
    line(`M${x - 9} 9H${x + 9}V12H${x - 9}Z`, 1.5),
    line([20, 36, 52, 68].map((y) => rect(x - 4, y, 8, 5)).join(''), 1.3),
    line(`M${x - 12} 112V118H${x + 12}V112`, 1.4),
  ]
  const main = [[58, 12], [100, 140], [142, 12]]
  const hangers = repeat(15, (i) => { const [x, y] = quad(...main, (i + 1) / 16); return `M${x} ${y}V86` })
  const sideL = repeat(4, (i) => { const [x, y] = quad([54, 12], [34, 66], [4, 84], (i + 1) / 5); return `M${x} ${y}V86` })
  const sideR = repeat(4, (i) => { const [x, y] = quad([146, 12], [166, 66], [196, 84], (i + 1) / 5); return `M${x} ${y}V86` })
  return [
    line(hangers + sideL + sideR, 0.95),
    line(`M${main[0].join(' ')}Q${main[1].join(' ')} ${main[2].join(' ')}M54 12Q34 66 4 84M146 12Q166 66 196 84`, 1.75),
    // the deck and its truss
    line('M2 86H198M2 92H198'),
    line(repeat(24, (i) => `M${4 + i * 8} 92l4-5.4 4 5.4`), 0.95),
    ...tower(56),
    ...tower(144),
    river(118),
  ]
}

// Los Angeles • the Griffith Observatory over the city at dusk, the Santa Monica pier, palms down Sunset.
function griffith() {
  return flat(
    skyPrint(60, 30, 10, 'M0 8H20M6 11H28M40 6H54'),
    pen('M44 34H76M50 37H72', white, 0.8),
    gulls(26, 6, 0.7),
    // the far hills, the near ridge the observatory stands on
    solid('M0 40Q12 32 24 36Q36 30 46 36Q58 34 76 40V52H0Z', dusk),
    solid('M0 76V52Q14 44 30 47H50Q64 46 76 52V76Z', accent),
    // the great dome on its drum
    solid('M28 33.4Q28 21.6 38 21.6Q48 21.6 48 33.4Z', sand),
    pen('M28 33.4Q28 21.6 38 21.6Q48 21.6 48 33.4M33 32.4Q33 23.4 38 21.8Q43 23.4 43 32.4M38 21.6V33', ink, 0.8),
    pen('M38 21.6V19.4', ink, 0.9),
    solid('M27 33.4H49V37H27Z', white),
    pen('M27 33.4H49M27 37H49', ink, 0.8),
    // the long white front, its entrance and the two corner domes
    solid('M14 48V37H62V48Z', white),
    solid('M32 48V39.6H44V48Z', white),
    pen('M32 39.6H44V48M32 48V39.6', ink, 0.8),
    solid(box(36, 42, 4, 6) + windows(3, 17, 41, 4.4, 2, 5) + windows(3, 49.8, 41, 4.4, 2, 5)),
    solid('M7 48V37H15V48ZM61 48V37H69V48Z', white),
    solid('M7 37Q7 30.4 11 30.4Q15 30.4 15 37ZM61 37Q61 30.4 65 30.4Q69 30.4 69 37Z', sand),
    pen('M7 37Q7 30.4 11 30.4Q15 30.4 15 37M61 37Q61 30.4 65 30.4Q69 30.4 69 37M11 30.4V28.6M65 30.4V28.6M7 37H15M61 37H69', ink, 0.8),
    solid(arch(9.6, 46, 2.8, 5.4) + arch(63.6, 46, 2.8, 5.4)),
    pen('M14 37H62M6 48H70', ink, 0.9),
    // the lawn, the terrace and the city lights below
    solid('M0 76V58Q38 54 76 58V76Z'),
    pen('M4 61h5m3 0h9m4 0h3m5 0h12m3 0h6m4 0h8M0 64.6h8m4 0h11m3 0h5m4 0h7m5 0h10m3 0h6M6 68.2h4m3 0h12m5 0h4m4 0h9m3 0h12M0 72h9m5 0h6m3 0h11m4 0h5m5 0h14M8 75h10m4 0h7m5 0h9m4 0h12', sun, 0.9),
    pen('M0 62 30 56M76 66 52 56', dusk, 0.6),
    palm(4, 58, 22, 2, 0.8),
    palm(72, 58, 18, -1.5, 0.7),
  )
}

function santaMonica() {
  const wheel = radial(12, (a) => { const [x, y] = polar(22, 26, 13, a); return `M22 26L${x} ${y}` })
  const cars = radial(12, (a) => { const [x, y] = polar(22, 26, 13, a + 0.26); return circle(x, y, 1.3) })
  return flat(
    skyPrint(54, 36, 11, 'M40 8H64M46 11H72M0 12H8'),
    gulls(60, 18, 0.75),
    water(42),
    pen('M42 45H66M46 48H62M49 51H59', sun, 1.3),
    // the wheel on its frame
    pen(wheel, ink, 0.5),
    pen(circle(22, 26, 13) + circle(22, 26, 11.4), ink, 0.9),
    solid(cars, sun),
    pen('M16 46 22 26 28 46', ink, 1.4),
    disc(22, 26, 1.4, ink),
    // the roller coaster's track on its trestle
    pen('M34 41Q38 30 42 36Q46 42 50 33Q54 26 58 38L60 41', white, 1.6),
    pen('M34 41Q38 30 42 36Q46 42 50 33Q54 26 58 38L60 41', ink, 0.5),
    pen('M38 33.4V46M42 36V46M46 38.6V46M50 33V46M54 30.4V46M58 38V46', ink, 0.6),
    // the deck on its piles
    solid('M0 46H76V49H0Z'),
    pen(repeat(13, (i) => `M${2 + i * 6} 49V60`), ink, 1),
    pen('M0 46.6H76', sand, 0.6),
    // the beach and a palm in front
    solid('M0 76V62Q30 58 76 64V76Z', sand),
    pen('M0 66Q30 62 76 68', white, 0.9),
    palm(66, 70, 34, -4, 1.05),
    palm(5, 70, 24, 2, 0.85),
    pen('M30 70h10M44 73h10', brick, 0.9),
  )
}

function sunsetBlvd() {
  const sides = [[3, 76, 60], [15, 64, 37], [22.6, 56.6, 24], [27, 52, 15], [30, 49.6, 9.4]]
  return flat(
    solid('M0 0H76V76H0Z', sky),
    disc(38, 40, 17),
    pen('M21 33H55M21.6 36.4H54.4M22 39.6H54', sky, 1.2),
    pen('M0 10H20M6 13H26M52 8H76', white, 0.85),
    // the hills at the end of the street
    solid('M0 48Q10 38 22 42Q32 34 44 41Q56 36 76 46V50H0Z', dusk),
    // the street, its kerbs and the lane marks
    solid('M0 76V50H76V76Z', sand),
    solid('M0 76 33 48H43L76 76Z'),
    pen('M38 50V52M38 55V58M38 62V67M38 71V76', sun, 1),
    pen('M0 70 33.6 48.4M76 70 42.4 48.4', white, 0.7),
    // the palms, two long rows to the hills
    ...sides.flatMap(([x, y, h], i) => {
      const s = n(0.32 + 0.68 * (h / 60))
      return [...palm(x, y, h, 1.2 * s, s), ...palm(76 - x, y, h, -1.2 * s, s)]
    }),
  )
}

// ---- the plate: the Griffith Observatory -------------------------------------------
function griffithPlate() {
  const turret = (x) => [
    line(`M${x - 13} 104V66H${x + 13}V104M${x - 14} 66H${x + 14}`),
    line(`M${x - 12} 66Q${x - 12} 44 ${x} 44Q${x + 12} 44 ${x + 12} 66M${x} 44V39M${x - 6} 65Q${x - 6} 48 ${x} 44.6Q${x + 6} 48 ${x + 6} 65`, 1.5),
    line(opening(x - 4, 100, 8, 20) + `M${x - 13} 72H${x + 13}`, 1.2),
  ]
  return [
    // the great dome, its ribs, the drum
    line('M64 56Q64 14 100 14Q136 14 136 56'),
    line('M82 55Q82 20 100 15M118 55Q118 20 100 15M100 14V55', 1.15),
    line('M100 14V9' + ring(100, 7.4, 1.6), 1.3),
    line('M60 56H140M60 64H140M60 56V66M140 56V66', 1.5),
    line(panes(9, 66, 58, 8, 4, 4), 1),
    // the front, the entrance block and its doors
    line('M40 104V66H160V104'),
    line('M84 104V72H116V104M82 72H118', 1.6),
    line(rect(92, 84, 16, 20) + 'M100 84V104', 1.3),
    line(both(openings(3, 46, 100, 11, 6, 22), 100), 1.2),
    ...turret(26),
    ...turret(174),
    // the terrace walls, the drive and the hillside below
    line('M2 104H198M8 110H192', 1.4),
    line('M16 110V116M60 110V116M140 110V116M184 110V116', 1.2),
    line('M2 120Q100 110 198 120', 1.3),
    line('M30 130H86M110 130H170', 1.2),
  ]
}

// Chicago • the Willis Tower over the lake, the old Water Tower on Michigan Avenue, the Wrigley Building on the river.
function willis() {
  const tube = 'M24 76V31H31V11H38V23H45V76Z'
  return flat(
    skyPrint(14, 15, 8, 'M44 8H62M50 11H70M0 28H10'),
    gulls(48, 18, 0.7),
    // the Loop behind
    solid('M0 60V36H6V30H11V60ZM12 60V42H20V60ZM46 60V28H52V24H55V60ZM70 60V34H76V60Z', dusk),
    pen('M3 38V58M8 33V58M48 30V58M72 37V58', sky, 0.6),
    // the Willis: three tubes stepping up, two masts, its black bands
    pen('M33 11V2M36 11V2', ink, 0.9),
    solid(tube),
    pen('M26 33V74M28.6 33V74M33.2 13V74M35.8 13V74M40.4 25V74M43 25V74', dusk, 0.5),
    pen('M24 34H45M24 48H45M31 20H38M38 26H45', sky, 0.9),
    pen('M31 31V76M38 23V76', sky, 0.5),
    // the old Hancock, tapering, its cross braces
    pen('M61.6 16V4M65.4 16V6', ink, 0.8),
    solid('M56 60 58.6 16H68.4L71 60Z'),
    pen('M58.4 20H68.6L58 38H69.6L57.4 56H70.6M58.4 20 69.4 38M68.6 20 57.8 38M58 38 70.2 56M69.6 38 57.4 56', dusk, 0.6),
    // a pale tower between them
    solid('M47 60V30H54V60Z', sand),
    pen('M49.4 32V58M51.6 32V58', white, 0.6),
    // Lake Michigan and the boats in the harbour
    water(60),
    solid('M0 60H76V62H0Z', accent),
    pen('M0 60H76', ink, 0.9),
    solid('M14 69V58L22 69Z', white),
    solid('M11 70H25L23 72.4H13Z'),
    pen('M14 57V70', ink, 0.8),
    solid('M50 68V60L56 68Z', white),
    solid('M48 68.6H58L56.6 70.4H49.4Z'),
    pen('M50 59V69', ink, 0.7),
    pen('M30 66H44M34 70H48M62 64H72', sun, 1.1),
  )
}

function waterTower() {
  const c = 38
  // half the stone: a corner turret, the castellated base, the central shaft's buttress and its pinnacle, the belvedere
  const turret = `M53 66V40H61V66Z`
  const merlons = `M53 40V37.4H55V40ZM56 40V37.4H58V40ZM59 40V37.4H61V40Z`
  const base = `M${c} 66V47H55V66Z`
  const baseMerlons = repeat(4, (i) => box(39.2 + i * 3.6, 44.6, 1.8, 2.4))
  const shaft = `M${c} 47V22H46V47Z`
  const buttress = `M44.6 47V24H46.4V47Z`
  const pinnacle = `M44.4 24L45.5 18.6L46.6 24Z`
  const belvedere = `M${c} 22V13.6H43.4V22Z`
  const belMerlons = `M41.4 13.6V11.8H43.4V13.6Z`
  return flat(
    skyPrint(64, 13, 7, 'M0 8H16M4 11H22M50 26H66'),
    gulls(8, 20, 0.7),
    // the Magnificent Mile's towers behind
    solid('M0 66V30H8V24H14V66ZM14 66V36H22V66ZM56 66V28H62V20H68V66ZM68 66V34H76V66Z', dusk),
    pen('M3 32V64M10 27V64M17 39V64M58 31V64M64 23V64M71 37V64', sky, 0.6),
    // the old Water Tower in yellow limestone: turrets, base, shaft, belvedere and cupola
    solid(both(base + baseMerlons + shaft + belvedere + belMerlons, c), sand),
    solid(both(turret + merlons, c), white),
    solid(both(buttress + pinnacle, c), white),
    pen(both(`M${c} 47H55V66M${c} 22H46V47M${c} 13.6H43.4V22` + turret + 'M44.6 47V24M44.4 24L45.5 18.6L46.6 24', c), ink, 0.7),
    pen(both('M53 47H61M53 56H61', c), ink, 0.6),
    // the cupola and its finial
    solid(`M${c - 3.6} 11.8Q${c - 3.6} 7.6 ${c} 7Q${c + 3.6} 7.6 ${c + 3.6} 11.8Z`, sand),
    pen(`M${c - 3.6} 11.8Q${c - 3.6} 7.6 ${c} 7Q${c + 3.6} 7.6 ${c + 3.6} 11.8ZM${c} 7V2.6`, ink, 0.7),
    solid(both(`M${c} 11.8H43.4V13.6H${c}Z`, c), white),
    pen(`M${c - 5.4} 11.8H${c + 5.4}`, ink, 0.6),
    // its windows: lancets up the shaft and the belvedere, the doorway, the turrets' slits
    solid(lancet(c - 1.6, 44, 3.2, 12) + lancet(c - 1.4, 29.6, 2.8, 5.6) + both(lancet(40.2, 20.4, 1.8, 4.4) + lancet(48.2, 60, 2.4, 6), c)),
    solid(both('M54.8 50.4h1.4v4h-1.4ZM58 50.4h1.4v4H58ZM56.4 42.4h1.4v3.4h-1.4Z', c)),
    solid(lancet(c - 3.4, 66, 6.8, 10), accent),
    pen(`M${c} 57.4V66`, sand, 0.6),
    // the plaza on Michigan Avenue, its lamps
    solid('M0 66H76V76H0Z', dusk),
    pen('M0 67H76', ink, 1),
    pen('M4 71H30M46 71H72M14 74H62', sand, 0.9),
    pen(both('M71 66V56', c), ink, 1),
    ...[5, 71].map((x) => disc(x, 55, 1.4, sun)),
  )
}

function riverwalk() {
  // Marina City: two corn cobs of scalloped balconies
  const cob = (x) => flat(
    solid(box(x, 14, 10, 40), sand),
    pen(repeat(12, (i) => `M${x} ${17 + i * 3.2}q2.5 1.6 5 0q2.5 1.6 5 0`), ink, 0.6),
    pen(`M${x} 14V54M${x + 10} 14V54`, ink, 0.6),
    solid(box(x - 0.4, 12.6, 10.8, 1.6)),
  )
  return flat(
    skyPrint(16, 10, 6, 'M24 8H40M30 11H44'),
    solid('M0 54V30H6V24H10V54ZM28 54V22H34V54Z', dusk),
    cob(4), cob(16),
    // the Wrigley Building: white terracotta, the clock tower and its lantern
    solid('M40 56V30H76V56Z', white),
    solid(windows(6, 42, 33, 5.6, 2.4, 3.4) + windows(6, 42, 39.6, 5.6, 2.4, 3.4) + windows(6, 42, 46.2, 5.6, 2.4, 3.4)),
    pen('M40 30H76', ink, 1),
    solid('M51 30V14H63V30Z', white),
    pen('M51 30V14H63V30', ink, 0.8),
    disc(57, 21, 3.4, ink), disc(57, 21, 2.6, white), pen('M57 19.4V21H58.4', ink, 0.6),
    solid('M52.6 14V10H61.4V14Z', white),
    pen('M52.6 14V10H61.4V14M55 14V10M57 14V10M59 14V10M51 14H63', ink, 0.6),
    solid('M53.4 10Q53.4 5 57 4.4Q60.6 5 60.6 10Z', sand),
    pen('M53.4 10Q53.4 5 57 4.4Q60.6 5 60.6 10M57 4.4V1.6', ink, 0.8),
    solid(lancet(55.6, 29, 2.8, 4)),
    // the bascule bridge and its bridge house
    solid('M0 55H76V58H0Z'),
    solid('M30 55V47H38V55Z', sand),
    solid('M29 47 34 43.4 39 47Z'),
    solid(arch(32.6, 55, 2.8, 4)),
    pen('M0 53.4H28M40 53.4H76', ink, 0.7),
    pen(repeat(18, (i) => `M${i * 4 + 1} 58l2 3 2-3`), ink, 0.6),
    water(61),
    solid('M0 61H76V62.4H0Z', ink),
    // a tour boat on the river
    solid('M10 68H48L44 72.4H13Z'),
    solid('M14 68V65.6H42L44 68Z', white),
    pen('M14 65.6H42', accent, 0.9),
    solid(repeat(6, (i) => circle(18 + i * 4.4, 66.4, 0.8))),
    pen('M50 66H66M56 70H72', sun, 1.1),
  )
}

// ---- the plate: the Willis Tower ---------------------------------------------------
function willisPlate() {
  const block = (x0, x1, top, bottom = 112) => line(`M${x0} ${bottom}V${top}H${x1}V${bottom}`, 1.5)
  return [
    // the tower: three tubes stepping, the black belts, the two masts
    line('M76 112V44H96V14H114V30H130V112'),
    line('M96 44V112M114 30V112', 1.2),
    line('M76 56H130M76 59H130M76 84H130M76 87H130M96 24H114M96 27H114M114 40H130', 1.1),
    line(repeat(4, (i) => `M${81 + i * 4} 60V83M${81 + i * 4} 88V111`) + repeat(4, (i) => `M${99 + i * 4} 28V55M${99 + i * 4} 60V83M${99 + i * 4} 88V111`) + repeat(3, (i) => `M${118 + i * 4} 41V55M${118 + i * 4} 60V83M${118 + i * 4} 88V111`), 0.8),
    line('M101 14V3M109 14V3', 1.4),
    // the Loop round its feet
    block(40, 70, 70),
    line(panes(4, 45, 76, 6.4, 3, 6) + panes(4, 45, 90, 6.4, 3, 6), 1),
    block(8, 34, 84),
    line(panes(3, 13, 90, 7, 3, 6) + panes(3, 13, 101, 7, 3, 6), 1),
    block(136, 166, 60),
    line(panes(4, 140, 66, 6.6, 3, 7) + panes(4, 140, 82, 6.6, 3, 7) + panes(4, 140, 98, 6.6, 3, 7), 1),
    block(172, 194, 80),
    line('M183 80V72M180 72H186', 1.2),
    line(panes(3, 176, 88, 6, 3, 6) + panes(3, 176, 100, 6, 3, 6), 1),
    line('M2 112H198', 1.6),
    river(118),
  ]
}

// Toronto • the CN Tower over the harbour, City Hall over Nathan Phillips Square, the Gooderham Building.
/**
 * The CN Tower's right half in the plate's pixels (axis x 100, foot y 114), scaled by s onto (c, g):
 * the shaft flaring to its foot, the main pod, the upper shaft, the SkyPod, the antenna to its tip.
 */
function cnHalf(c, g, s) {
  const x = (v) => n(c + (v - 100) * s), y = (v) => n(g - (114 - v) * s)
  return `M${x(111)} ${y(114)}Q${x(105)} ${y(86)} ${x(104.2)} ${y(53)}L${x(116)} ${y(46)}L${x(117.2)} ${y(42.5)}L${x(116)} ${y(39.5)}L${x(103.2)} ${y(36)}` +
    `V${y(26)}L${x(106)} ${y(25)}V${y(21.6)}L${x(103.2)} ${y(20.8)}V${y(19.6)}H${x(101.3)}L${c} ${y(2.4)}`
}
/** Closes a right half that climbs from its foot to the axis, a hair past the axis so the two fills meet without a seam. */
const halfFill = (half, c, g) => `${half}H${n(c - 0.3)}V${g}Z`

function cnTower() {
  const c = 38, g = 57, s = 0.5
  const x = (v) => n(c + (v - 100) * s), y = (v) => n(g - (114 - v) * s)
  const half = cnHalf(c, g, s)
  return flat(
    skyPrint(14, 15, 8, 'M0 30H12M50 8H74M56 11H76'),
    gulls(52, 17, 0.7),
    // the skyline along the harbour: the stadium's dome on the left, the towers of the core on the right
    solid('M0 57V44H5V40H9V57ZM46 57V34H51V28H56V57ZM56 57V22H62V57ZM62 57V36H68V31H76V57Z', dusk),
    pen('M2.5 46V55M7 42V55M48.5 36V55M53.5 30V55M59 24V55M65 38V55M71 33V55', sky, 0.6),
    solid('M10 57V50Q10 43 20 43Q30 43 30 50V57Z', white),
    pen('M10 50Q10 43 20 43Q30 43 30 50V57M10 57V50M14.6 44.4Q14 50 14 57M20 43V57M25.4 44.4Q26 50 26 57M10 50H30', ink, 0.6),
    // the tower: concrete, the dark glass of the pod and the SkyPod, the elevators up the shaft
    solid(both(halfFill(half, c, g), c), sand),
    solid(`M${x(84)} ${y(46)}H${x(116)}L${x(117.2)} ${y(42.5)}L${x(116)} ${y(39.5)}H${x(84)}L${x(82.8)} ${y(42.5)}Z`),
    pen(`M${x(82.8)} ${y(42.5)}H${x(117.2)}`, sun, 0.7),
    solid(`M${x(94)} ${y(25)}H${x(106)}V${y(21.6)}H${x(94)}Z`),
    pen(`M${c} ${y(110)}V${y(54)}`, white, 0.7),
    pen(both(half, c), ink, 0.7),
    // the harbour and the tower's light on it
    water(57),
    solid('M0 57H76V58.4H0Z'),
    pen('M33 61H43M35 64.4H41M36.4 67.6H39.6M10 62H22M54 63H68M20 71H30M48 70H60', sun, 1.1),
  )
}

function cityHall() {
  // a curved tower: its ribbed concrete back on the outside, the curtain wall of the concave face within
  const tower = (x0, x1, top, outerLeft) => {
    const glass0 = outerLeft ? x0 + 6 : x0, glass1 = outerLeft ? x1 : x1 - 6
    const rib0 = outerLeft ? x0 : x1 - 6
    const sag = outerLeft ? 1.4 : -1.4
    return flat(
      solid(box(x0, top, x1 - x0, 52 - top), white),
      solid(box(glass0, top + 1.6, glass1 - glass0, 50.4 - top), accent),
      pen(repeat(Math.floor((50 - top) / 3), (i) => { const yy = n(top + 4 + i * 3); return `M${glass0} ${yy}Q${n((glass0 + glass1) / 2 - sag)} ${n(yy + 1.1)} ${glass1} ${yy}` }), sky, 0.5),
      pen(`M${n(rib0 + 1.5)} ${top + 1}V52M${n(rib0 + 3)} ${top + 1}V52M${n(rib0 + 4.5)} ${top + 1}V52`, dusk, 0.6),
      pen(`M${x0} 52V${top}H${x1}V52`, ink, 0.7),
    )
  }
  return flat(
    skyPrint(62, 12, 7, 'M0 8H18M4 11H24M30 6H44'),
    gulls(30, 14, 0.7),
    // the two towers of unequal height, curving round the council chamber
    tower(4, 28, 24, true),
    tower(48, 72, 11, false),
    // the saucer of the council chamber on its stem
    solid('M38 48.6V53', ink),
    pen('M38 47V53', ink, 1.6),
    solid('M25 47Q31 39.4 38 39.4Q45 39.4 51 47Q45 49 38 49Q31 49 25 47Z', white),
    pen('M25 47Q31 39.4 38 39.4Q45 39.4 51 47Q45 49 38 49Q31 49 25 47Z', ink, 0.7),
    pen('M28.4 45.6Q38 43.6 47.6 45.6', sand, 0.7),
    // the podium
    solid('M0 52H76V57H0Z', white),
    pen('M0 52H76M0 57H76', ink, 0.8),
    solid(windows(12, 1.4, 53.6, 6.4, 3.6, 2)),
    // the square: the pool frozen for skating under its three arches
    solid('M0 57H76V76H0Z', sand),
    solid('M6 64H70V72H6Z', white),
    pen('M6 64H70V72H6Z', dusk, 0.7),
    pen('M10 60H66', white, 2),
    pen('M10 60H66M10 60V72M28.7 60V72M47.3 60V72M66 60V72', ink, 0.9),
    pen('M10 70.6Q19.35 61.6 28.7 70.6Q38 61.6 47.3 70.6Q56.65 61.6 66 70.6', ink, 0.9),
    // skaters
    ...[[17, 0], [36.4, 1], [56, 0]].map(([x, k]) => flat(
      disc(x, 65.6, 0.8, ink),
      pen(`M${x} 66.4V69M${x} 67.2L${k ? x + 1.6 : x - 1.6} 68.2M${x} 69L${n(x - 1.1)} 71M${x} 69L${n(x + 1.1)} 71`, ink, 0.6),
    )),
    pen('M2 74H20M30 74H46M56 74H74', white, 0.8),
  )
}

function gooderham() {
  return flat(
    skyPrint(14, 14, 8, 'M28 6H46M50 22H76'),
    // the towers of the financial district behind
    solid('M0 52V22H10V52ZM12 52V8H22V52ZM54 52V12H64V52ZM66 52V26H76V52Z', dusk),
    pen('M2 24V50M5 24V50M8 24V50M14 10V50M17 10V50M20 10V50M56 14V50M59 14V50M62 14V50M68 28V50M71 28V50M74 28V50', sky, 0.5),
    // the wedge: two brick faces meeting at the rounded prow
    solid('M6 70V34L32 26V70Z', brick),
    solid('M44 70V26L70 34V70Z', brick),
    solid('M32 70V26Q38 23 44 26V70Z', brick),
    pen('M32 26V70M44 26V70', ink, 0.6),
    pen('M6 46 32 40M6 56 32 52M44 40 70 46M44 52 70 56M32 39.6Q38 38 44 39.6M32 51.6Q38 50.4 44 51.6', sand, 0.9),
    ...[[8, 36.6], [8, 46.4], [8, 56.4]].flatMap(([x, y]) => group([1, -0.24, 0, 1, 0, 1.92], solid(windows(4, x, y, 5.8, 2.6, 5.6)))),
    ...[[46.8, 27.8], [46.8, 37.6], [46.8, 47.6]].flatMap(([x, y]) => group([1, 0.24, 0, 1, 0, -11.23], solid(windows(4, x, y, 5.8, 2.6, 5.6)))),
    solid(windows(2, 34, 30, 5.2, 2.6, 6) + windows(2, 34, 42, 5.2, 2.6, 6) + windows(2, 34, 54, 5.2, 2.6, 6)),
    // the copper roof, its dormers and the turret on the prow
    solid('M5 34.6 30 27Q38 23 46 27L71 34.6 70 30 44 22Q38 19 32 22L6 30Z', accent),
    solid('M31.6 22V14Q38 11 44.4 14V22Q38 19 31.6 22Z', accent),
    solid('M31 14.4Q31 6 38 4Q45 6 45 14.4Q38 11 31 14.4Z', accent),
    pen('M31 14.4Q38 11 45 14.4M31.6 22Q38 19 44.4 22M38 4V0', ink, 0.8),
    solid('M14 30.6V28L16 26.6 18 28V29.4ZM22 28.4V25.6L24 24.2 26 25.6V27ZM50 25.6V24.2L52 25.6V28.4ZM58 27V25.6L60 24.2 62 25.6V28.4Z', white),
    solid('M34.6 13.4V10H36.6V13ZM39.4 13V10H41.4V13.4Z', white),
    // the street fork in front
    solid('M0 76V70H76V76Z'),
    pen('M38 70 30 76M38 70 46 76', sand, 0.9),
    pen('M2 73H24M52 73H74', sand, 0.9),
  )
}

// ---- the plate: the CN Tower ---------------------------------------------------------
function cnPlate() {
  const c = 100
  return [
    // the tower: shaft, main pod, upper shaft, SkyPod, antenna; the pod's bands, the elevators, the antenna's joints
    line(both(cnHalf(c, 114, 1), c)),
    line('M84 46H116M84 39.5H116', 1.2),
    line('M82.8 42.5H117.2M94 25H106M94 21.6H106', 1),
    line('M100 110V55', 1),
    line(both('M100.9 14H101.6M100.5 8H101.1', c), 1),
    // the stadium's dome at its foot
    line('M30 114V99Q30 82 57 82Q84 82 84 99V114'),
    line('M30 99H84' + both('M66 83.5Q68.6 90 68.6 99M75.6 87.5Q78 92 78 99', 57) + 'M57 82V99', 1.15),
    line(panes(5, 37, 104, 9, 4, 6), 1),
    // the towers of the core along the waterfront, and low blocks to the west
    line('M4 114V92H24V114M124 114V64H140V114M140 114V50H158V114M158 114V72H176V114M176 114V86H196V114', 1.5),
    line(panes(3, 7.4, 97, 5.6, 2.6, 5) + panes(3, 7.4, 106, 5.6, 2.6, 5), 1),
    line(repeat(3, (i) => `M${128 + i * 4} 68V112`) + repeat(4, (i) => `M${143 + i * 4} 54V112`) + repeat(3, (i) => `M${162 + i * 5} 76V112`) + panes(3, 179.4, 91, 5.6, 2.6, 5) + panes(3, 179.4, 101, 5.6, 2.6, 5), 0.95),
    line('M2 114H198', 1.5),
    river(120),
  ]
}

// Montreal • Notre-Dame on the Place d'Armes, the Plateau's outside stairs, the Biosphère on its island.
function notreDame() {
  const tower = (x) => flat(
    solid(box(x, 12, 16, 50), sand),
    pen(`M${x} 12V62M${x + 16} 12V62M${x} 30H${x + 16}M${x} 46H${x + 16}`, ink, 0.8),
    solid(lancet(x + 3.4, 27, 3.6, 11) + lancet(x + 9, 27, 3.6, 11) + lancet(x + 5.6, 43, 4.8, 9)),
    solid(`M${x - 0.8} 12.6H${x + 16.8}V10.6H${x - 0.8}Z`),
    solid(`M${x - 0.8} 10.8 ${x + 0.8} 4.6 ${x + 2.4} 10.8ZM${x + 13.6} 10.8 ${x + 15.2} 4.6 ${x + 16.8} 10.8ZM${x + 6.4} 10.8 ${x + 8} 6.6 ${x + 9.6} 10.8Z`),
  )
  return flat(
    skyPrint(64, 16, 7, 'M0 6H10M28 6H48M30 9H46'),
    tower(10),
    tower(50),
    // the front between the towers: the three niches, the rose of lancets, the parapet
    solid('M26 62V24H50V62Z', sand),
    solid('M26 24.4 38 17 50 24.4V26H26Z', sand),
    pen('M26 26H50M26 24.4 38 17 50 24.4M38 17V13.6', ink, 0.8),
    solid(lancet(29.4, 38, 3.2, 8) + lancet(36.4, 38, 3.2, 8) + lancet(43.4, 38, 3.2, 8)),
    disc(31, 33, 0.9, white), disc(38, 33, 0.9, white), disc(45, 33, 0.9, white),
    solid(lancet(34, 49, 8, 9), accent),
    pen('M38 40.2V49', sand, 0.8),
    // the portico: three arches across the foot
    solid('M8 62V51H68V62Z', sand),
    pen('M8 51H68', ink, 1),
    solid(arcade(3, 26.6, 62, 8, 6, 8.6) + arcade(1, 12.4, 62, 0, 5, 7.6) + arcade(1, 58.6, 62, 0, 5, 7.6)),
    pen('M8 62H68', ink, 1.2),
    // the Place d'Armes, its lamps
    solid('M0 62H76V76H0Z', dusk),
    pen('M0 66H76M4 70H34M42 70H72M10 74H62', sand, 0.8),
    pen('M4 62V50M72 62V50', ink, 1),
    disc(4, 49.2, 1.4, sun), disc(72, 49.2, 1.4, sun),
  )
}

function escaliers() {
  // an iron stair from the pavement up to the first balcony, swept out at its foot
  const stair = (x0, x1) => {
    const run = `M${x0 - 4} 64Q${x0} 64 ${x0 + 1} 61L${x1} 36.6`
    const rail = `M${x0 - 4} 58.6Q${x0} 58.6 ${x0 + 1} 55.6L${x1} 31.2`
    const k = (x1 - x0 - 1) / (61 - 36.6)
    const treads = repeat(8, (i) => { const y = 58 - i * 2.9, x = x0 + 1 + (61 - y) * k; return `M${n(x - 1.6)} ${n(y)}h3.2` })
    const posts = repeat(7, (i) => { const y = 59 - i * 3.4, x = x0 + 1 + (61 - y) * k; return `M${n(x)} ${n(y)}v-5.4` })
    return flat(pen(treads, ink, 0.9), pen(run, ink, 1.4), pen(rail, ink, 0.8), pen(posts, ink, 0.5))
  }
  const balcony = (x0, x1, y) => flat(
    solid(box(x0, y, x1 - x0, 1.6)),
    pen(`M${x0} ${y - 5}H${x1}` + repeat(Math.floor((x1 - x0) / 2.4), (i) => `M${n(x0 + 1.2 + i * 2.4)} ${y - 5}V${y}`), ink, 0.6),
  )
  return flat(
    skyPrint(64, 8, 6, 'M0 4H18M26 6H40'),
    // two triplexes: brick, wooden cornices on brackets
    solid('M0 64V14H38V64Z', brick),
    solid('M38 64V12H76V64Z', sand),
    solid('M-1 11H39V15H-1ZM37 9H77V13H37Z'),
    pen(repeat(8, (i) => `M${2 + i * 5} 15v2`) + repeat(8, (i) => `M${40 + i * 5} 13v2`), ink, 1.2),
    solid(windows(2, 4, 19, 10, 5, 8) + windows(2, 44, 18, 10, 5, 8), white),
    solid(windows(2, 5, 20, 10, 3, 6) + windows(2, 45, 19, 10, 3, 6)),
    solid(box(26, 19, 6, 15) + box(66, 18, 6, 16), accent),
    solid(box(26, 47, 6, 17) + box(66, 47, 6, 17), sun),
    solid(windows(2, 4, 48, 10, 5, 7) + windows(2, 44, 48, 10, 5, 7), white),
    solid(windows(2, 5, 49, 10, 3, 5) + windows(2, 45, 49, 10, 3, 5)),
    balcony(0, 38, 36), balcony(38, 76, 36),
    stair(12, 23),
    stair(50, 61),
    // the pavement and a maple turning
    solid('M0 64H76V76H0Z', dusk),
    pen('M0 65H76', ink, 1),
    pen('M4 70H30M40 72H72', sand, 0.9),
    pen('M72 76V60', ink, 1.4),
    solid('M76 62Q70 64 66 60Q62 56 65 51Q64 45 70 44Q74 40 76 42Z', sun),
    solid('M68 54q2-4 5-1-1 4-5 1ZM70 47q3-2 5 1-3 2-5-1Z', brick),
  )
}

function biosphere() {
  const cx = 38, cy = 38, r = 25
  const family = (a) => {
    const ux = Math.cos(a), uy = Math.sin(a)
    return repeat(13, (i) => {
      const d = (i - 6) * 3.8
      const h = Math.sqrt(Math.max(0, r * r - d * d))
      const px = cx - uy * d, py = cy + ux * d
      return h ? `M${n(px - ux * h)} ${n(py - uy * h)}L${n(px + ux * h)} ${n(py + uy * h)}` : ''
    })
  }
  return flat(
    skyPrint(64, 13, 7, 'M0 8H16M4 11H22M50 26H66'),
    gulls(6, 22, 0.7),
    // the sphere: a white skin of struts, the frame showing through
    disc(cx, cy, r, white),
    pen(family(0) + family(Math.PI / 3) + family((2 * Math.PI) / 3), accent, 0.45),
    pen(circle(cx, cy, r), ink, 0.9),
    solid('M28 54V42H48V54Z', sand),
    pen('M28 42H48M33 42V54M38 42V54M43 42V54', ink, 0.6),
    // the island's trees and the river in front
    solid('M0 60V50Q6 44 12 48Q16 42 22 47Q24 51 22 56L18 60ZM76 60V48Q70 42 64 47Q58 44 56 50Q53 56 58 60Z'),
    pen('M4 52q3-3 6-1M62 50q3-2 6 0', dusk, 0.8),
    solid('M0 56H76V60H0Z', dusk),
    water(60),
    pen('M28 64H48M32 67H44M35 70H41', white, 1),
    pen('M6 66H20M56 68H72', sun, 1.1),
  )
}

// ---- the plate: Notre-Dame Basilica ------------------------------------------------
function notreDamePlate() {
  const tower = (x) => [
    line(`M${x} 120V18H${x + 32}V120M${x - 2} 18H${x + 34}`),
    line(`M${x - 2} 18 ${x + 1} 6 ${x + 4} 18M${x + 28} 18 ${x + 31} 6 ${x + 34} 18M${x + 13} 18 ${x + 16} 10 ${x + 19} 18`, 1.4),
    line(`M${x} 50H${x + 32}M${x} 84H${x + 32}` + pointed(x + 6, 46, 8, 22) + pointed(x + 18, 46, 8, 22) + pointed(x + 10, 78, 12, 22) + pointed(x + 12, 112, 8, 18), 1.25),
  ]
  return [
    ...tower(36),
    ...tower(132),
    // the front between them: gable, niches, the great window, the portico
    line('M68 44 100 26 132 44M68 48H132', 1.6),
    line('M100 26V20', 1.3),
    line(openings(3, 80, 72, 16, 8, 18, pointed) + 'M76 76H124', 1.2),
    line('M68 86H132'),
    line('M20 120V86H180V120M18 86H182', 1.6),
    line(openings(3, 77, 120, 16, 14, 26) + opening(24, 120, 10, 22) + opening(166, 120, 10, 22), 1.35),
    line('M20 94H36M164 94H180', 1.1),
    ground(120),
  ]
}

// Mexico City • the Palacio de Bellas Artes, a trajinera at Xochimilco, papel picado over a Coyoacán street.
function bellasArtes() {
  const cupola = (x) => flat(
    solid(box(x - 5, 33, 10, 29), white),
    solid(`M${x - 5} 33Q${x - 5} 25.6 ${x} 24.6Q${x + 5} 25.6 ${x + 5} 33Z`, sun),
    pen(`M${x - 5} 33Q${x - 5} 25.6 ${x} 24.6Q${x + 5} 25.6 ${x + 5} 33M${x} 24.6V22.4M${x - 5.6} 33H${x + 5.6}M${x - 2.4} 32.6Q${x - 2.4} 27 ${x} 24.8Q${x + 2.4} 27 ${x + 2.4} 32.6`, ink, 0.7),
    solid(arch(x - 1.8, 48, 3.6, 9) + box(x - 1.8, 53, 3.6, 5)),
  )
  return flat(
    skyPrint(14, 14, 7, 'M0 26H10M44 6H62M50 9H70'),
    gulls(58, 20, 0.7),
    // the great dome: tiled in orange and gold, its ribs, the lantern crown
    solid('M22 30Q22 12 38 9.4Q54 12 54 30Z', sun),
    pen('M27.6 29Q28 15 38 9.8M48.4 29Q48 15 38 9.8M33 29.6Q33 13 38 9.8M43 29.6Q43 13 38 9.8', brick, 0.9),
    pen('M23.6 22Q38 18 52.4 22M26.4 16Q38 12.6 49.6 16', white, 0.6),
    pen('M22 30Q22 12 38 9.4Q54 12 54 30', ink, 0.8),
    solid('M35 10V6.4H41V10Z', accent),
    solid('M35.6 6.4 38 2.4 40.4 6.4Z', accent),
    pen('M35 10V6.4H41V10M36.8 6.4V10M39.2 6.4V10M38 2.4V0.4', ink, 0.6),
    solid('M21 30H55V34H21Z', white),
    pen('M21 30H55M21 34H55', ink, 0.7),
    // the marble front, the great arched entrance, the corner cupolas
    solid('M6 62V34H70V62Z', white),
    solid('M26 62V31H50V62Z', white),
    pen('M26 31H50M6 34H70', ink, 0.9),
    solid(arch(31, 60, 14, 22), accent),
    pen('M31 60V45A7 7 0 0 1 45 45V60M38 38V60M31 50H45', white, 0.7),
    pen('M27.6 34V61M29.4 34V61M46.6 34V61M48.4 34V61', ink, 0.6),
    solid('M33 32.6h10v2.4H33Z', sun),
    solid(arcade(2, 18, 54, 4.4, 2.6, 10) + arcade(2, 52.8, 54, 4.4, 2.6, 10)),
    pen('M16 41H26M50 41H60', ink, 0.6),
    cupola(11), cupola(65),
    pen('M6 62H70', ink, 1.2),
    // the esplanade and the Alameda's trees
    solid('M0 62H76V76H0Z', sand),
    pen('M0 66H76M10 70H66', white, 1),
    solid('M0 64Q-2 56 3 52Q6 46 10 52Q12 58 8 64Z', accent),
    solid('M76 64Q78 56 73 52Q70 46 66 52Q64 58 68 64Z', accent),
    pen('M4 64V70M72 64V70', ink, 1.2),
  )
}

function trajinera() {
  const ahuejote = (x, h) => flat(solid(`M${x} 46Q${x - 3.4} ${46 - h * 0.6} ${x} ${46 - h}Q${x + 3.4} ${46 - h * 0.6} ${x} 46Z`, dusk), pen(`M${x} 46V${46 - h * 0.6}`, ink, 0.5))
  const flowers = [[17, 38, white], [20, 31, brick], [27, 27.2, white], [49, 27.2, white], [56, 31, brick], [59, 38, white], [17, 43.4, accent], [59, 43.4, accent]]
  return flat(
    skyPrint(62, 12, 7, 'M0 8H18M6 11H24M34 6H48'),
    ...[4, 11, 18, 58, 65, 72].map((x, i) => ahuejote(x, 30 + (i % 3) * 5)),
    solid('M0 46H76V48H0Z', dusk),
    solid('M0 48H76V76H0Z', accent),
    pen('M2 52h10m6 1h8M50 52h12m4 1h8M4 72h14m26 1h10m8-1h12', sky, 0.9),
    // another boat farther down the canal
    solid('M2 52H22L20 55H4Z', brick),
    solid('M4 52V48.6H20V52Z', sun),
    pen('M4 48.6H20', ink, 0.8),
    // the trajinera head on: its painted arch, the canopy, the long table and its guests
    solid('M14 58V44H62V58Z', sand),
    solid('M18 44H58V47H18Z', white),
    pen('M15 44V58M61 44V58', ink, 1.2),
    solid(repeat(6, (i) => circle(22 + i * 6.4, 50.4, 1.4))),
    solid('M18 52.4H58V55H18Z', brick),
    pen('M22 55V58M38 55V58M54 55V58', ink, 0.8),
    solid('M10 45V35Q10 23 38 20.6Q66 23 66 35V45Z', sun),
    pen('M10 45V35Q10 23 38 20.6Q66 23 66 35V45Z', ink, 0.9),
    pen('M13.4 42.6V35.6Q13.4 26 38 24Q62.6 26 62.6 35.6V42.6Z', brick, 0.9),
    solid('M24 39V33.6Q24 29.6 38 28.6Q52 29.6 52 33.6V39Z', white),
    pen('M27 34h4m2 0h4m2 0h3m2 0h4M29 37h6m2 0h4m2 0h4', accent, 1),
    ...flowers.map(([x, y, c]) => disc(x, y, 1.5, c)),
    solid('M10 45H66V46.6H10Z'),
    // the hull, its bow and the reflections
    solid('M8 58H68L62 66H14Z', brick),
    solid('M8 58H68V60H8Z', ink),
    pen('M16 62.6H60', sun, 1),
    pen('M20 69H56M26 72H50M32 75H44', brick, 1.2),
  )
}

function papelPicado() {
  const strings = [[2, 9], [15, 20]]
  const colors = [brick, sun, accent, white, dusk, sun, brick, white, accent, sun]
  const banners = strings.flatMap(([y0, sag], j) => {
    const at = (x) => y0 + sag * 0.0 + 4 * (x / 76) * (1 - x / 76) * 6
    return flat(
      pen(`M0 ${y0}Q38 ${y0 + 12} 76 ${y0}`, ink, 0.5),
      ...repeat(0, () => '') ? [] : Array.from({ length: 9 }, (_, i) => {
        const x = 2 + i * 8.4 + (j % 2) * 4.2
        if (x > 72) return []
        const y = n(at(x))
        const c = colors[(i + j * 3) % colors.length]
        return flat(
          solid(`M${n(x)} ${y}h6v6.4l-1 1.2-1-1.2-1 1.2-1-1.2-1 1.2-1-1.2Z`, c),
          solid(`M${n(x + 2.2)} ${n(y + 2.2)}l0.8-1.2 0.8 1.2-0.8 1.2ZM${n(x + 1.2)} ${n(y + 4.6)}h1v1h-1ZM${n(x + 3.8)} ${n(y + 4.6)}h1v1h-1Z`, c === white ? accent : white),
        )
      }).flat(),
    )
  })
  return flat(
    solid('M0 0H76V76H0Z', sky),
    pen('M50 12H70M56 15H76', white, 0.8),
    // San Juan Bautista's bell tower at the end of the street
    solid('M32 44V20H44V44Z', sand),
    solid('M33.4 20V14H42.6V20Z', sand),
    solid('M34.6 14Q34.6 9.6 38 9Q41.4 9.6 41.4 14Z', sun),
    pen('M32 20H44M33.4 14H42.6M38 9V6.4', ink, 0.8),
    solid(arch(36, 19, 4, 4.6) + arch(35.6, 32, 4.8, 7)),
    // the painted houses either side
    solid('M0 66V30H20V66Z', brick),
    solid('M20 66V40H32V66Z', sun),
    solid('M44 66V38H56V66Z', white),
    solid('M56 66V28H76V66Z', accent),
    solid('M-1 28.4H21V31H-1ZM19 38.6H33V41H19ZM43 36.6H57V39H43ZM55 26.4H77V29H55Z'),
    solid(windows(2, 3, 36, 9, 5, 9) + box(23, 46, 6, 8) + box(47, 44, 6, 8) + windows(2, 59, 34, 9, 5, 9)),
    pen('M3 45H8M12 45H17M59 43H64M68 43H73', ink, 1.2),
    pen('M4.2 36V45M6.8 36V45M13.2 36V45M15.8 36V45M60.2 34V43M62.8 34V43M69.2 34V43M71.8 34V43', sand, 0.5),
    solid('M5 66V52H15V66ZM61 66V52H71V66Z', ink),
    solid('M23 66V58H29V66ZM47 66V56H53V66Z', brick),
    // the cobbled street
    solid('M0 66H76V76H0Z', sand),
    solid('M0 66 32 44H44L76 66Z', sand),
    pen('M0 66H76', ink, 1),
    pen('M6 70h6m4 0h7m5 0h6m4 0h8m4 0h6m4 0h6M2 73h8m4 0h6m5 0h8m4 0h6m5 0h7m4 0h8', brick, 0.8),
    pen('M33 48h10M30 52h16M26 57h24M20 62h36', brick, 0.6),
    ...banners,
  )
}

// ---- the plate: the Palacio de Bellas Artes -------------------------------------
function bellasArtesPlate() {
  const pavilion = (x) => [
    line(`M${x - 14} 118V64H${x + 14}V118M${x - 15} 64H${x + 15}`),
    line(`M${x - 13} 64Q${x - 13} 44 ${x} 42Q${x + 13} 44 ${x + 13} 64M${x} 42V37M${x - 6} 63Q${x - 6} 48 ${x} 42.6Q${x + 6} 48 ${x + 6} 63`, 1.5),
    line(opening(x - 5, 108, 10, 28) + `M${x - 14} 72H${x + 14}`, 1.2),
  ]
  return [
    // the great dome: ribs, the bands of tile, the lantern crown
    line('M62 56Q62 16 100 10Q138 16 138 56'),
    line('M76 55Q78 22 100 11M124 55Q122 22 100 11M89 56Q90 18 100 10.6M111 56Q110 18 100 10.6', 1.15),
    line('M66 38Q100 30 134 38M72 26Q100 19 128 26', 1.05),
    line('M93 11V5.4H107V11M95 5.4 100 1.4 105 5.4M97.4 5.4V11M102.6 5.4V11', 1.3),
    line('M58 56H142M58 62H142', 1.5),
    // the front: the projecting centre and its great arch
    line('M28 118V66H172V118M26 66H174', 1.75),
    line('M74 118V58H126V118M72 58H128', 1.6),
    line(opening(84, 118, 32, 46) + 'M100 72V118M84 96H116', 1.35),
    line('M77 62V116M81 62V116M119 62V116M123 62V116', 1.1),
    line(openings(3, 34, 106, 12.6, 6, 24) + openings(3, 128.6, 106, 12.6, 6, 24) + 'M28 78H74M126 78H172', 1.2),
    ...pavilion(16),
    ...pavilion(184),
    line('M2 118H198M14 124H186', 1.4),
    line('M40 130H160', 1.2),
  ]
}

// Havana • the Malecón under a breaking wave, the Capitolio and an old Chevrolet, El Morro's light.
function malecon() {
  const house = (x, w, top, wall, shutter) => flat(
    solid(box(x, top, w, 48 - top), wall),
    solid(box(x - 0.4, top - 1.6, w + 0.8, 2)),
    solid(windows(2, n(x + w * 0.18), top + 4, n(w * 0.4), n(w * 0.24), 8), shutter),
    pen(`M${x} ${top + 13}H${x + w}`, ink, 0.8),
    pen(repeat(Math.floor(w / 2), (i) => `M${n(x + 1 + i * 2)} ${top + 13}v-3`) + `M${x} ${top + 10}H${x + w}`, ink, 0.5),
    solid(arcade(2, n(x + w * 0.12), 48, n(w * 0.46), n(w * 0.32), 9), ink),
  )
  return flat(
    skyPrint(62, 11, 7, 'M0 6H20M6 9H26M36 6H50'),
    gulls(36, 12, 0.7),
    house(0, 15, 20, sky, ink),
    house(15, 15, 16, sun, accent),
    house(30, 16, 22, white, brick),
    house(46, 15, 18, brick, ink),
    house(61, 15, 24, sand, accent),
    pen('M0 48H76', ink, 1),
    // the avenue and an old car along it
    solid('M0 48H76V56H0Z', dusk),
    pen('M2 52h6m6 0h6m6 0h6m6 0h6m6 0h6m6 0h6', white, 0.6),
    ...oldCar(52, 55, brick, white, 0.9),
    // the sea wall, and the sea throwing a wave over it
    solid('M0 56H76V60H0Z', sand),
    pen('M0 56H76', white, 0.8),
    water(60),
    solid('M0 60V44L2 46 3 36 6 42 8 30 11 39 14 28 16 38 19 32 20 41 24 37 23 46 27 47 25 52 28 56 26 60Z', white),
    pen('M4 54q3-3 6 0 3-3 6 0M8 48q2-2.4 4 0M16 47q2-2.4 4 0', sky, 0.8),
    solid(circle(5, 27, 0.9) + circle(12, 25, 1) + circle(18, 28, 0.8) + circle(23, 33, 0.9) + circle(29, 43, 0.9) + circle(30, 50, 0.8), white),
    pen('M36 66H52M42 70H60', sun, 1.1),
  )
}

function capitolio() {
  return flat(
    skyPrint(14, 15, 8, 'M28 6H44M54 10H76M60 13H70'),
    // the dome high on its colonnaded drum
    solid('M29.6 26Q29.6 9 38 7Q46.4 9 46.4 26Z', white),
    pen('M29.6 26Q29.6 9 38 7Q46.4 9 46.4 26M34 25Q34 11 38 7.4M42 25Q42 11 38 7.4', ink, 0.7),
    pen('M31 18H45', sand, 0.8),
    solid('M36.2 7.4V3.6H39.8V7.4Z', white),
    pen('M36.2 7.4V3.6H39.8V7.4M38 3.6V1', ink, 0.7),
    solid('M27.4 36V26H48.6V36Z', white),
    solid(windows(6, 28.8, 27.6, 3.4, 1.4, 7)),
    pen('M27 26H49M27 36H49', ink, 0.8),
    // the long front and its portico
    solid('M0 58V38H76V58Z', white),
    pen('M0 38H76', ink, 0.9),
    solid(windows(4, 2, 42, 5.6, 2.4, 6) + windows(4, 54, 42, 5.6, 2.4, 6) + windows(4, 2, 50, 5.6, 2.4, 6) + windows(4, 54, 50, 5.6, 2.4, 6)),
    solid('M25 38 38 31 51 38Z', sand),
    pen('M25 38 38 31 51 38Z', ink, 0.8),
    solid('M25 38H51V40H25Z'),
    solid(repeat(6, (i) => box(27 + i * 4.3, 40, 1.8, 15)), sand),
    pen('M26 55H50', ink, 1),
    // the steps, the palms and the car out front
    solid('M20 58H56L60 64H16Z', sand),
    pen('M18 60.6H58M17 63H59', white, 0.8),
    solid('M0 58H76V60H0Z', dusk),
    solid('M0 64H76V76H0Z'),
    pen('M4 72h8m6 0h8m6 0h8m6 0h8m6 0h8', sand, 0.8),
    palm(6, 62, 36, 0.5, 0.95),
    palm(70, 62, 36, -0.5, 0.95),
    ...oldCar(36, 72, accent, white, 1.25),
  )
}

function morro() {
  return flat(
    skyPrint(62, 14, 8, 'M0 8H20M6 11H26M44 30H60'),
    gulls(46, 20, 0.7),
    water(50),
    // the rock the castle stands on
    solid('M0 76V54L8 52 14 56 22 54 30 58 40 56 48 62 52 76Z'),
    // the bastion walls, sloped, with a sentry box
    solid('M0 54V40H40L46 54Z', sand),
    solid('M0 40H40V43H0Z', brick),
    pen('M2 46H43M1 50H45', brick, 0.6),
    solid('M42 40V34.6Q43.6 32 45.2 34.6V40Z', sand),
    pen('M42 40V34.6Q43.6 32 45.2 34.6V40', ink, 0.7),
    solid('M43 37h1.2v2.2H43Z'),
    // the lighthouse: tower, gallery, the lit lantern
    solid('M23 40 24.4 13H31.6L33 40Z', white),
    solid('M24 22H32V25H24ZM24.7 31H31.3V34H24.7Z', brick),
    pen('M23 40 24.4 13H31.6L33 40', ink, 0.8),
    solid('M22.6 13H33.4V11H22.6Z'),
    pen('M23 11V8.6H33V11', ink, 0.6),
    solid('M25 11V5.6H31V11Z', sun),
    pen('M26.6 5.6V11M29.4 5.6V11', ink, 0.6),
    solid('M24.4 5.8Q24.4 2.4 28 2Q31.6 2.4 31.6 5.8Z'),
    pen('M35 7H44M35 9.6H42M12 7H21M14 9.6H21', sun, 0.9),
    solid(windows(1, 27, 17, 0, 2, 3) + windows(1, 27, 27, 0, 2, 3)),
    // a ship coming in past the point, the spray on the rocks
    solid('M54 60H72L70 64H56Z'),
    solid('M57 60V57H68V60ZM60 57V54H65V57Z', white),
    pen('M62 54V50', ink, 0.9),
    solid('M43 62 44 56.4 45.6 59.4 46.6 52.6 48.6 57.6 50 51.6 51.4 57.6 53.4 54.4 54 62Z', white),
    pen('M58 68H72M20 66H34M26 70H40', sun, 1.1),
  )
}

// ---- the plate: El Morro ------------------------------------------------------------
function morroPlate() {
  return [
    // the lighthouse: lantern, gallery, the tapering tower
    line('M108 14Q108 4 116 3Q124 4 124 14', 1.5),
    line('M107 14V24H125V14M105 24H127M106 28H126M106 24V28M126 24V28', 1.5),
    line('M110 14V24M116 14V24M122 14V24M116 3V1.4', 1.15),
    line('M108 28 104 80M124 28 128 80'),
    line('M106.5 46H125.5M105.2 62H126.8' + rect(113, 34, 6, 7) + rect(113, 50, 6, 7), 1.2),
    // the castle's walls on the rock, the sentry box on the point
    line('M16 112 26 80H168L178 112'),
    line('M26 80V74H168V80M24 74H170', 1.5),
    line('M22 92H172M19 102H175', 1.1),
    line('M156 74V62Q162 54 168 62V74M160 66H164', 1.4),
    line(rect(46, 86, 6, 3) + rect(80, 86, 6, 3) + rect(138, 86, 6, 3), 1.1),
    // the rock and the sea breaking at its foot
    line('M2 116 16 112 30 118 46 114 60 120 78 115 96 119 112 114 130 118 148 113 166 117 178 112 198 116', 1.5),
    line('M182 110Q186 102 192 106Q196 100 198 104', 1.2),
    line('M3 124H197M17 130H66M91 130H118M147 130H186M54 136H101M123 136H154', 1.3),
  ]
}

// Rio de Janeiro • the Sugarloaf and its cable car, Copacabana's wave pavement, the bonde on the Arcos da Lapa.
function paoDeAcucar() {
  return flat(
    skyPrint(16, 14, 8, 'M0 26H12M30 6H46M34 9H50'),
    gulls(34, 22, 0.7),
    // Urca and the Sugarloaf, the cable strung between them
    solid('M34 56Q38 28 48 16Q55 9 60 13Q66 20 70 38Q73 48 76 56Z'),
    pen('M50 18Q46 28 45 40M58 15Q62 26 63 38M54 13Q52 30 53 50', dusk, 0.8),
    solid('M4 56Q10 40 22 38Q32 38 38 56Z', dusk),
    pen('M14 44Q20 40 24 40', sky, 0.8),
    pen('M22 38.4 57 12.4', ink, 0.6),
    solid('M38 24.8h4.4v3.4H38Z', white),
    pen('M38 24.8h4.4v3.4H38ZM40.2 24.8V26.4', ink, 0.6),
    solid(box(38.6, 25.6, 1.4, 1.4) + box(40.6, 25.6, 1.4, 1.4), sky),
    // the bay, a sail, the curve of Botafogo's beach and its palms
    water(54),
    pen('M44 58H60M48 62H66', sun, 1.1),
    solid('M14 66V56L21 66Z', white),
    solid('M12 66.6H24L22.4 68.6H13.6Z'),
    pen('M14 55V67', ink, 0.7),
    solid('M0 76V68Q30 62 76 70V76Z', sand),
    pen('M0 70Q30 64 76 72', white, 1),
    palm(64, 74, 22, -2, 0.85),
    palm(72, 75, 16, 1, 0.7),
  )
}

function copacabana() {
  const waves = repeat(5, (j) => `M${j % 2 ? -4.75 : 0} ${60 + j * 3.6}` + 'q4.75-2.8 9.5 0t9.5 0t9.5 0t9.5 0t9.5 0t9.5 0t9.5 0t9.5 0t9.5 0')
  return flat(
    skyPrint(58, 14, 8, 'M0 8H20M6 11H26M36 22H50'),
    // the Sugarloaf at the far end of the bay, hills behind the beach
    solid('M0 34Q4 22 9 20Q14 22 16 34Z', dusk),
    solid('M14 34Q18 28 24 30Q28 30 30 34Z', dusk),
    solid('M54 34Q60 26 68 28Q74 26 76 30V34Z', dusk),
    water(33),
    pen('M0 41Q10 39 20 41T40 41 60 41 76 41', white, 1.3),
    // the sand, umbrellas and a towel
    solid('M0 44Q38 40 76 44V58H0Z', sand),
    pen('M0 44Q38 40 76 44', white, 1),
    ...[[14, 49, sun], [32, 47.4, brick], [58, 48, accent]].map(([x, y, c]) => flat(
      pen(`M${x} ${y - 4}V${y + 5}`, ink, 0.7),
      solid(`M${x - 6} ${y - 3}Q${x} ${y - 9} ${x + 6} ${y - 3}Z`, c),
      solid(`M${x - 2.2} ${y - 3}Q${x - 0.6} ${y - 7.6} ${x} ${y - 6}Q${x + 0.6} ${y - 7.6} ${x + 2.2} ${y - 3}Z`, white),
    )),
    solid('M40 53H48V55H40Z', brick),
    // the promenade's black-and-white waves
    solid('M0 58H76V76H0Z', white),
    pen(waves, ink, 1.5),
    pen('M0 58H76', ink, 1),
    palm(8, 70, 30, 2, 1),
    palm(68, 68, 26, -2, 0.9),
  )
}

function arcosDaLapa() {
  const lower = arcade(8, -2.6, 76, 10, 7, 25)
  const upper = arcade(8, -1.8, 44, 10, 5.4, 13)
  return flat(
    skyPrint(62, 12, 7, 'M0 6H20M4 9H24M36 18H50'),
    // Santa Teresa's hillside behind
    solid('M0 30Q14 18 30 22Q46 14 60 20Q70 22 76 26V76H0Z', accent),
    solid(windows(3, 6, 24, 6, 3, 3) + windows(2, 40, 20, 6, 3, 3) + windows(2, 58, 23, 6, 3, 3), white),
    // the aqueduct, two tiers of arches
    solid('M0 30H76V76H0Z', white),
    solid(upper, sky),
    solid(lower, sky),
    pen(upper + lower, ink, 0.7),
    pen('M0 30H76M0 44.6H76', ink, 1.1),
    pen('M0 47H76', sand, 1),
    // the yellow tram on top, its pole up to the wire
    pen('M0 12H76', ink, 0.5),
    pen('M42 24 50 12', ink, 0.9),
    solid('M20 28V20Q20 18 22 18H52Q54 18 54 20V28Z', sun),
    solid('M19 17H55V19H19Z'),
    pen('M24 19V28M30 19V28M36 19V28M42 19V28M48 19V28', ink, 0.6),
    pen('M20 24H54', brick, 1),
    solid(circle(27, 22.6, 1) + circle(33, 22.6, 1) + circle(39, 22.6, 1) + circle(45, 22.6, 1)),
    disc(24, 29.4, 1.2, ink), disc(50, 29.4, 1.2, ink),
    // the street under the arches
    solid('M0 72H76V76H0Z'),
    pen('M4 74H20M30 74H46M56 74H72', sand, 0.8),
  )
}

// ---- the plate: the Sugarloaf ---------------------------------------------------------
function sugarloafPlate() {
  return [
    // Urca and the Sugarloaf, and the cable car between them
    line('M20 104Q34 66 60 62Q84 62 96 104'),
    line('M95 104Q100 56 124 26Q140 10 150 16Q162 26 172 66Q178 86 186 104'),
    line('M130 30Q118 56 116 90M156 26Q166 48 168 80', 1.1),
    line('M60 62 138 15.6', 1),
    line(rect(96, 36, 12, 9) + 'M102 36V33', 1.3),
    line(rect(99, 38.6, 2.6, 3) + rect(103.4, 38.6, 2.6, 3), 1),
    // Botafogo's palms and the bay
    line('M2 104H198', 1.5),
    line('M24 120Q24 100 18 84', 1.6),
    line('M18 84Q10 78 3 86M18 84Q12 74 5 74M18 84Q18 74 14 68M18 84Q24 74 31 75M18 84Q27 80 32 88', 1.3),
    line('M38 120Q38 106 35 96', 1.5),
    line('M35 96Q29 92 24 98M35 96Q31 88 26 88M35 96Q39 88 45 90M35 96Q41 94 44 100', 1.2),
    line('M150 116V100L160 116ZM146 118H164', 1.3),
    line('M2 120H198M60 126H140M80 132H120M150 126H190', 1.2),
  ]
}

// Buenos Aires • the Obelisco on the Avenida 9 de Julio, the painted tin houses of Caminito, a tango in San Telmo.
function obelisco() {
  const mansard = (x, w, top, wall) => flat(
    solid(box(x, top, w, 66 - top), wall),
    solid(`M${x - 0.6} ${top}L${x + 1.6} ${top - 5}H${x + w - 1.6}L${x + w + 0.6} ${top}Z`),
    solid(windows(Math.floor(w / 5), x + 1.6, top + 3, 5, 2.4, 5) + windows(Math.floor(w / 5), x + 1.6, top + 11, 5, 2.4, 5) + windows(Math.floor(w / 5), x + 1.6, top + 19, 5, 2.4, 5)),
    pen(`M${x} ${top + 9.4}H${x + w}`, ink, 0.5),
  )
  return flat(
    skyPrint(60, 14, 8, 'M0 8H20M6 11H26M44 30H58'),
    gulls(14, 22, 0.7),
    // the avenue's buildings, a domed corner on each side
    mansard(0, 22, 34, sand),
    solid('M4 29Q4 21 10 20Q16 21 16 29Z', accent),
    pen('M10 20V17', ink, 0.8),
    mansard(52, 24, 32, white),
    solid('M60 27Q60 19 66 18Q72 19 72 27Z', accent),
    pen('M66 18V15', ink, 0.8),
    // the Obelisco and its little window
    solid('M34.6 66V12L38 4.6L41.4 12V66Z', white),
    pen('M34.6 66V12L38 4.6L41.4 12V66', ink, 0.9),
    solid('M37 13.4h2v2.6h-2Z'),
    pen('M38 4.6V3', ink, 0.8),
    // jacarandas along the centre of the avenue
    solid('M18 60Q14 52 20 48Q22 42 28 46Q34 46 32 54Q32 60 26 60Z', dusk),
    solid('M58 60Q62 52 56 48Q54 42 48 46Q42 46 44 54Q44 60 50 60Z', dusk),
    solid(circle(22, 50, 0.9) + circle(27, 48, 0.9) + circle(29, 54, 0.9) + circle(48, 49, 0.9) + circle(53, 47, 0.9) + circle(50, 55, 0.9), sky),
    pen('M24 60V66M52 60V66', ink, 1.2),
    // the lanes and a colectivo
    solid('M0 66H76V76H0Z'),
    pen('M0 66H76', sand, 0.9),
    pen('M2 71h6m6 0h6m6 0h6m6 0h6m6 0h6m6 0h6', white, 0.8),
    solid('M42 73.4V66.4Q42 64.6 44 64.6H66Q68.6 64.6 69 67L69.4 73.4Z', brick),
    solid(windows(5, 44, 66, 4.4, 3, 2.6) + 'M65.6 66H67.4L68 69H65.6Z', sky),
    pen('M42.4 70.6H69', sun, 0.9),
    disc(47, 74, 1.6, ink), disc(64, 74, 1.6, ink),
  )
}

function caminito() {
  const tin = (x, w, top, wall, trim) => flat(
    solid(box(x, top, w, 66 - top), wall),
    pen(repeat(Math.floor(w / 2), (i) => `M${n(x + 1 + i * 2)} ${top + 1}V65`), ink, 0.25),
    solid(box(x - 0.4, top - 1.4, w + 0.8, 1.6), trim),
  )
  return flat(
    skyPrint(14, 13, 7, 'M24 6H40M28 9H44'),
    // the old transporter bridge over the Riachuelo
    pen('M50 34V8M54 34V8M70 34V8M74 34V8M48 8H76M48 12H76', dusk, 1),
    pen('M50 8 54 14 50 20 54 26 50 32M70 8 74 14 70 20 74 26 70 32M54 8 58 12 62 8 66 12 70 8', dusk, 0.6),
    pen('M62 12V22', dusk, 0.5),
    solid('M58 22H66V25H58Z', dusk),
    // the houses of corrugated tin, each a different colour
    tin(0, 18, 30, sun, brick),
    tin(18, 14, 38, accent, sun),
    tin(32, 16, 26, brick, white),
    tin(48, 14, 36, sky, brick),
    tin(62, 14, 30, white, accent),
    solid(box(4, 34, 4, 6) + box(11, 34, 4, 6) + box(22, 42, 5, 7) + box(36, 30, 4, 6) + box(42, 30, 4, 6) + box(52, 40, 5, 7) + box(66, 34, 4, 6)),
    solid(box(4, 50, 4, 16) + box(23, 54, 5, 12) + box(36, 48, 4, 8) + box(52, 52, 5, 14) + box(67, 50, 4, 16), white),
    solid(box(5, 51, 2, 15) + box(24, 55, 3, 11) + box(53, 53, 3, 13) + box(68, 51, 2, 15), dusk),
    // a balcony and the outside stair up to it
    solid('M32 44H48V45.6H32Z'),
    pen('M32 40H48M34 40V44M37 40V44M40 40V44M43 40V44M46 40V44', ink, 0.6),
    pen('M48 64 60 45.6M47 58 59 40', ink, 1),
    pen('M50 61H52M52 58H54M54 55H56M56 52H58M58 49H60', ink, 0.8),
    // laundry on a line between the houses
    pen('M10 26Q22 32 34 24', ink, 0.4),
    solid('M14 27.4h3v4h-3ZM20 29h3.4v3h-3.4ZM27 28.4h2.6v4.4H27Z', white),
    solid('M23.6 29.4h2v3.6h-2Z', brick),
    // the cobbles
    solid('M0 66H76V76H0Z', dusk),
    pen('M0 66H76', ink, 1),
    pen('M3 69h5m3 0h6m3 0h5m4 0h6m3 0h5m3 0h6m3 0h5m3 0h5M0 72.4h4m3 0h6m3 0h5m4 0h6m3 0h5m3 0h6m3 0h5m3 0h6', sand, 0.8),
  )
}

function tango() {
  return flat(
    solid('M0 0H76V76H0Z', dusk),
    // a San Telmo front at dusk: tall door, iron balcony, a lit lamp
    solid('M0 0H76V66H0Z', sand),
    solid('M6 66V18Q6 12 12 12Q18 12 18 18V66Z', accent),
    pen('M12 12V66M8 30H16M8 48H16', ink, 0.7),
    solid('M54 30V10H72V30Z', white),
    solid('M56 30V13H70V30Z', ink),
    pen('M63 13V30', white, 0.6),
    solid('M52 30H74V32H52Z'),
    pen('M52 26H74' + repeat(10, (i) => `M${53 + i * 2.2} 26V30`), ink, 0.6),
    pen('M0 4H76', brick, 1),
    pen('M60 66V40M60 40H66', ink, 1.2),
    solid('M64 40H68L69 45H63Z'),
    disc(66, 46, 1.5, sun),
    // the couple: he in his hat, she in red, her leg flicked back
    solid('M25.6 20.4h10.8v1.1H25.6ZM27.4 20.6l0.8-3.6h5.6l0.8 3.6Z'),
    disc(31, 23.8, 2.5, ink),
    solid('M27 27.6Q31 25.6 35.4 27.8L36 45H27Z'),
    solid('M27 45H36L35.6 66H32.8L31.4 50.6L29.8 66H27Z'),
    pen('M31.2 28.4 32 36', dusk, 0.6),
    pen('M27.6 28.6 21 25.4', ink, 1.6),
    pen('M34.6 29.2 39.6 32', ink, 1.4),
    solid('M25 66.4h4.6v1.4H25ZM32.8 66.4h4.6v1.4h-4.6Z'),
    disc(40.6, 24.6, 2.3, ink),
    disc(42.6, 23, 1.3, ink),
    solid('M37.6 28.4Q40.6 27 43.2 28.6L43 38H37.4Z', brick),
    solid('M37.4 38H43L46.6 53Q42 55.6 35.6 54Z', brick),
    pen('M38.4 29 21.6 25', ink, 1.1),
    pen('M39.6 54 38.8 66.4M44 52.6 51 58.4 55.6 53.2', ink, 1.3),
    pen('M37.6 67H40.2M55 53.4 57 51.6', ink, 1.1),
    disc(21, 25, 1, ink),
    // the cobbled street
    solid('M0 68H76V76H0Z'),
    pen('M0 68H76', ink, 1.2),
    pen('M3 71h5m3 0h6m3 0h5m4 0h6m3 0h5m3 0h6m3 0h5m3 0h5M0 74h4m3 0h6m3 0h5m4 0h6m3 0h5m3 0h6m3 0h5m3 0h6', sand, 0.8),
  )
}

// ---- the plate: the Obelisco ----------------------------------------------------------
function obeliscoPlate() {
  const block = (x, w, top, side) => [
    line(`M${x} 112V${top}M${x + w} 112V${top}M${x - 2} ${top}L${x + 4} ${top - 10}H${x + w - 4}L${x + w + 2} ${top}Z`, 1.5),
    line(panes(Math.floor((w - 6) / 9), x + 5, top + 6, 9, 4, 8) + panes(Math.floor((w - 6) / 9), x + 5, top + 22, 9, 4, 8) + panes(Math.floor((w - 6) / 9), x + 5, top + 38, 9, 4, 8), 1),
    line(`M${side - 9} ${top - 10}Q${side - 9} ${top - 24} ${side} ${top - 26}Q${side + 9} ${top - 24} ${side + 9} ${top - 10}M${side} ${top - 26}V${top - 31}`, 1.4),
  ]
  return [
    ...block(6, 60, 58, 54),
    ...block(134, 60, 56, 146),
    // the Obelisco and its window
    line('M92 112V20L100 4 108 20V112'),
    line(rect(97.6, 22, 4.8, 6) + 'M92 20H108', 1.2),
    line('M86 112V116H114V112', 1.4),
    // jacarandas on the avenue
    line('M79 112V98M121 112V98M79 98Q70 98 70 90Q67 82 75 80Q79 73 84 79Q90 81 88 90Q88 98 79 98M121 98Q112 98 112 90Q110 81 116 79Q121 73 125 80Q133 82 130 90Q130 98 121 98', 1.4),
    line('M2 112H198', 1.6),
    line('M2 120H76M124 120H198M20 128H80M120 128H180M60 134H140', 1.25),
  ]
}

export const world09 = [
  {
    id: 'new-york',
    names: names('New York', 'Нью-Йорк', 'Нью-Йорк'),
    aliases: ['new york city', 'nyc', 'ny', 'nueva york', 'nova iorque', 'nova york', 'nowy jork', 'new-york', 'нью йорк', 'нью-йорк сити', 'нью-йорк-сіті', 'manhattan', 'манхэттен', 'мангеттен'],
    latin: 'NEW YORK',
    nation: 'USA',
    value: '$1.70',
    engraving: { width: 200, height: 140, layers: empirePlate() },
    stamps: [
      stamp('EMPIRE STATE', names('Empire State and Chrysler', 'Эмпайр-стейт-билдинг и Крайслер-билдинг', 'Емпайр-стейт-білдінг і Крайслер-білдінг'), empireState()),
      stamp('BROOKLYN BRIDGE', names('Brooklyn Bridge', 'Бруклинский мост', 'Бруклінський міст'), brooklyn()),
      stamp('YELLOW CAB', names('A yellow cab on a brownstone street', 'Жёлтое такси у браунстоунов', 'Жовте таксі біля браунстоунів'), yellowCab()),
    ],
  },
  {
    id: 'san-francisco',
    names: names('San Francisco', 'Сан-Франциско', 'Сан-Франциско'),
    aliases: ['sf', 'san fran', 'frisco', 'сан франциско', 'são francisco', 'san franzisko', 'san-francisco'],
    latin: 'SAN FRANCISCO',
    nation: 'USA',
    value: '$1.70',
    engraving: { width: 200, height: 140, layers: goldenGatePlate() },
    stamps: [
      stamp('GOLDEN GATE', names('Golden Gate Bridge in the fog', 'Мост Золотые Ворота в тумане', 'Міст Золоті Ворота в тумані'), goldenGate()),
      stamp('CABLE CAR', names('A cable car above the bay', 'Канатный трамвай над заливом', 'Канатний трамвай над затокою'), cableCar()),
      stamp('PAINTED LADIES', names('The Painted Ladies', 'Дома «Раскрашенные леди»', 'Будинки «Розфарбовані леді»'), paintedLadies()),
    ],
  },
  {
    id: 'los-angeles',
    names: names('Los Angeles', 'Лос-Анджелес', 'Лос-Анджелес'),
    aliases: ['l.a.', 'los ángeles', 'лос анджелес', 'лос-анжелес', 'los-angeles'],
    latin: 'LOS ANGELES',
    nation: 'USA',
    value: '$1.70',
    engraving: { width: 200, height: 140, layers: griffithPlate() },
    stamps: [
      stamp('GRIFFITH', names('Griffith Observatory at dusk', 'Обсерватория Гриффита в сумерках', 'Обсерваторія Гріффіта в сутінках'), griffith()),
      stamp('SANTA MONICA', names('The pier at Santa Monica', 'Пирс Санта-Моники', 'Пірс Санта-Моніки'), santaMonica()),
      stamp('SUNSET BLVD', names('Palms down Sunset Boulevard', 'Пальмы на бульваре Сансет', 'Пальми на бульварі Сансет'), sunsetBlvd()),
    ],
  },
  {
    id: 'chicago',
    names: names('Chicago', 'Чикаго', 'Чикаго'),
    aliases: ['chi-town', 'chitown', 'windy city', 'chicago il', 'chicagou', 'čikago'],
    latin: 'CHICAGO',
    nation: 'USA',
    value: '$1.70',
    engraving: { width: 200, height: 140, layers: willisPlate() },
    stamps: [
      stamp('WILLIS TOWER', names('Willis Tower over the lake', 'Уиллис-тауэр над озером', 'Вілліс-тауер над озером'), willis()),
      stamp('WATER TOWER', names('The old Water Tower on Michigan Avenue', 'Старая водонапорная башня на Мичиган-авеню', 'Стара водонапірна вежа на Мічиган-авеню'), waterTower()),
      stamp('RIVERWALK', names('Wrigley Building and Marina City on the river', 'Ригли-билдинг и Марина-Сити над рекой', 'Ріглі-білдінг і Марина-Сіті над річкою'), riverwalk()),
    ],
  },
  {
    id: 'toronto',
    names: names('Toronto', 'Торонто', 'Торонто'),
    aliases: ['the 6ix', 'tdot', 't.o.', 'toronto on', 'toronto ontario'],
    latin: 'TORONTO',
    nation: 'CANADA',
    value: '$3.25',
    engraving: { width: 200, height: 140, layers: cnPlate() },
    stamps: [
      stamp('CN TOWER', names('CN Tower over the harbour', 'Си-Эн Тауэр над гаванью', 'Сі-Ен Тауер над гаванню'), cnTower()),
      stamp('CITY HALL', names('City Hall and Nathan Phillips Square', 'Ратуша и площадь Натана Филлипса', 'Ратуша і площа Натана Філліпса'), cityHall()),
      stamp('FLATIRON', names('The Gooderham Building', 'Здание Гудерхэм', 'Будівля Ґудергем'), gooderham()),
    ],
  },
  {
    id: 'montreal',
    names: names('Montreal', 'Монреаль', 'Монреаль'),
    aliases: ['montréal', 'mtl', 'monreal', 'montreal qc'],
    latin: 'MONTRÉAL',
    nation: 'CANADA',
    value: '$3.25',
    engraving: { width: 200, height: 140, layers: notreDamePlate() },
    stamps: [
      stamp('NOTRE-DAME', names('Notre-Dame Basilica', 'Базилика Нотр-Дам', 'Базиліка Нотр-Дам'), notreDame()),
      stamp('ESCALIERS', names('Outside stairs on the Plateau', 'Уличные лестницы на Плато', 'Вуличні сходи на Плато'), escaliers()),
      stamp('BIOSPHÈRE', names('The Biosphère', 'Биосфера', 'Біосфера'), biosphere()),
    ],
  },
  {
    id: 'mexico-city',
    names: names('Mexico City', 'Мехико', 'Мехіко'),
    aliases: ['ciudad de méxico', 'ciudad de mexico', 'cdmx', 'méxico d.f.', 'mexico d.f.', 'mexico df', 'méxico df', 'distrito federal', 'cidade do méxico', 'mexiko-stadt', 'ville de mexico', 'città del messico', 'meksyk', 'мехико-сити', 'мехіко-сіті'],
    latin: 'CIUDAD DE MÉXICO',
    nation: 'MÉXICO',
    value: '$18',
    engraving: { width: 200, height: 140, layers: bellasArtesPlate() },
    stamps: [
      stamp('BELLAS ARTES', names('Palacio de Bellas Artes', 'Дворец изящных искусств', 'Палац образотворчих мистецтв'), bellasArtes()),
      stamp('XOCHIMILCO', names('A trajinera at Xochimilco', 'Лодка-трахинера в Сочимилько', 'Човен-трахінера в Сочимілько'), trajinera()),
      stamp('PAPEL PICADO', names('Papel picado over Coyoacán', 'Папель пикадо над Койоаканом', 'Папель пікадо над Койоаканом'), papelPicado()),
    ],
  },
  {
    id: 'havana',
    names: names('Havana', 'Гавана', 'Гавана'),
    aliases: ['la habana', 'habana', 'la havane', 'havanna', 'l’avana', "l'avana", 'avana', 'hawana', 'ла-гавана'],
    latin: 'LA HABANA',
    nation: 'CUBA',
    value: '$15',
    engraving: { width: 200, height: 140, layers: morroPlate() },
    stamps: [
      stamp('MALECÓN', names('A wave over the Malecón', 'Волна над Малеконом', 'Хвиля над Малеконом'), malecon()),
      stamp('CAPITOLIO', names('El Capitolio and an old car', 'Капитолий и старый автомобиль', 'Капітолій і старе авто'), capitolio()),
      stamp('EL MORRO', names('El Morro lighthouse', 'Маяк крепости Морро', 'Маяк фортеці Морро'), morro()),
    ],
  },
  {
    id: 'rio-de-janeiro',
    names: names('Rio de Janeiro', 'Рио-де-Жанейро', 'Ріо-де-Жанейро'),
    aliases: ['rio', 'río de janeiro', 'рио', 'ріо', 'рио де жанейро', 'ріо де жанейро', 'rio de janeiro rj', 'cidade maravilhosa'],
    latin: 'RIO DE JANEIRO',
    nation: 'BRASIL',
    value: 'R$4,50',
    engraving: { width: 200, height: 140, layers: sugarloafPlate() },
    stamps: [
      stamp('PÃO DE AÇÚCAR', names('Sugarloaf and its cable car', 'Сахарная Голова и канатная дорога', 'Цукрова Голова і канатна дорога'), paoDeAcucar()),
      stamp('COPACABANA', names('The wave pavement of Copacabana', 'Волны на тротуаре Копакабаны', 'Хвилі на тротуарі Копакабани'), copacabana()),
      stamp('ARCOS DA LAPA', names('The bonde on the Arcos da Lapa', 'Трамвай на арках Лапы', 'Трамвай на арках Лапи'), arcosDaLapa()),
    ],
  },
  {
    id: 'buenos-aires',
    names: names('Buenos Aires', 'Буэнос-Айрес', 'Буенос-Айрес'),
    aliases: ['bs as', 'bs. as.', 'bsas', 'baires', 'caba', 'ciudad autónoma de buenos aires', 'buenos ayres', 'буэнос айрес', 'буенос айрес', 'buenos-aires'],
    latin: 'BUENOS AIRES',
    nation: 'ARGENTINA',
    value: '$1500',
    engraving: { width: 200, height: 140, layers: obeliscoPlate() },
    stamps: [
      stamp('OBELISCO', names('The Obelisco on 9 de Julio', 'Обелиск на проспекте 9 июля', 'Обеліск на проспекті 9 липня'), obelisco()),
      stamp('CAMINITO', names('The painted houses of Caminito', 'Цветные дома Каминито', 'Кольорові будинки Камініто'), caminito()),
      stamp('TANGO', names('A tango in San Telmo', 'Танго в Сан-Тельмо', 'Танго в Сан-Тельмо'), tango()),
    ],
  },
]
