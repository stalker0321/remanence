/**
 * World issue, batch 01 (December 2026): Utrecht, Arnhem, Eindhoven,
 * Maastricht, Groningen, Haarlem, Delft, Leiden, Brussels and Antwerp. Three
 * colour prints a city in the 76 x 76 window and one landmark plate
 * (200 x 140, open line work) for the back. Landmarks, water and street
 * scenes only: no flags, emblems or anything military.
 */
import {
  accent, arch, arcade, box, brick, circle, disc, dusk, flat, gulls, ink, lancet,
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
/** Water under a quay, the study's broken lines (four rows from y). */
const river = (y = 118) =>
  line(`M3 ${y}H197M17 ${y + 6}H66M91 ${y + 6}H118M147 ${y + 6}H186M54 ${y + 12}H101M123 ${y + 12}H154`, 1.3)

// ---- symmetry: draw one half, mirror it -------------------------------------
const NUM = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi
/** The path d reflected in the vertical line x = c: absolute and relative commands, arcs included. */
function mirror(d, c) {
  let out = ''
  for (const [, cmd, args] of d.matchAll(/([MLHVCSQTAZmlhvcsqtaz])([^MLHVCSQTAZmlhvcsqtaz]*)/g)) {
    const v = (args.match(NUM) ?? []).map(Number)
    const X = (x) => (cmd === cmd.toUpperCase() ? 2 * c - x : -x)
    const k = cmd.toUpperCase()
    const w = k === 'H' ? v.map(X)
      : k === 'V' || k === 'Z' ? v
        : k === 'A' ? v.map((a, i) => [a, a, -a, a, 1 - a, X(a), a][i % 7])
          : v.map((a, i) => (i % 2 === 0 ? X(a) : a))
    out += cmd + w.map(n).join(' ')
  }
  return out
}
/** A half drawing and its mirror image about x = c, as one path. Start the half with an absolute M. */
const sym = (d, c = 100) => d + mirror(d, c)
/** A plate tree: a round crown on its trunk, symmetric about x, standing on y. */
const plateTree = (x, y, h = 30, r = 9) =>
  line(sym(`M${x} ${y}V${y - h * 0.4}M${x} ${y - h * 0.4}Q${x - r * 1.1} ${y - h * 0.46} ${x - r * 0.9} ${y - h * 0.72}Q${x - r * 0.9} ${y - h} ${x} ${y - h}`, x), 1.3)

/** A gabled town house for the plates: step, spout or bell gable, windows in two columns. */
function plateHouse(x, w, top, kind, base = 112, floors = 3) {
  const m = n(x + w / 2)
  const body = top + 12
  const gable = {
    step: `M${x} ${body}h${n(w * 0.16)}v-4h${n(w * 0.16)}v-4h${n(w * 0.16)}v-4h${n(w * 0.04)}v4h${n(w * 0.16)}v4h${n(w * 0.16)}v4h${n(w * 0.16)}`,
    spout: `M${x} ${body}L${m} ${top}L${n(x + w)} ${body}`,
    bell: `M${x} ${body}Q${x} ${body - 4} ${n(x + w * 0.2)} ${body - 5}Q${n(x + w * 0.22)} ${top + 1} ${m} ${top}Q${n(x + w * 0.78)} ${top + 1} ${n(x + w * 0.8)} ${body - 5}Q${n(x + w)} ${body - 4} ${n(x + w)} ${body}`,
  }[kind]
  const ww = n(w * 0.24)
  const rows = Array.from({ length: floors }, (_, i) => body + 5 + i * 13).filter((y) => y + 8 < base)
  return [
    line(`${gable}M${x} ${body}V${base}M${n(x + w)} ${body}V${base}`, 1.5),
    line(rows.map((y) => panes(2, n(x + w * 0.18), y, n(w * 0.4), ww, 8)).join(''), 1.05),
  ]
}

/** A stamp-sized town house: gable (step, spout, bell, flat), body to the line base, two columns of windows. */
function house(x, w, top, kind, wall, frame = white, base = 56) {
  const m = n(x + w / 2)
  const body = n(top + 7)
  const gables = {
    step: `M${x} ${base}V${body}h${n(w * 0.15)}v-2.4h${n(w * 0.15)}v-2.4h${n(w * 0.15)}v-2.2h${n(w * 0.1)}v2.2h${n(w * 0.15)}v2.4h${n(w * 0.15)}v2.4h${n(w * 0.15)}V${base}Z`,
    spout: `M${x} ${base}V${body}L${m} ${top}L${n(x + w)} ${body}V${base}Z`,
    bell: `M${x} ${base}V${body}Q${x} ${n(body - 2.5)} ${n(x + w * 0.2)} ${n(body - 3)}Q${n(x + w * 0.24)} ${n(top + 0.6)} ${m} ${top}Q${n(x + w * 0.76)} ${n(top + 0.6)} ${n(x + w * 0.8)} ${n(body - 3)}Q${n(x + w)} ${n(body - 2.5)} ${n(x + w)} ${body}V${base}Z`,
    flat: `M${x} ${base}V${n(top + 2)}H${n(x + w)}V${base}Z`,
  }
  const cols = [n(x + w * 0.2), n(x + w * 0.58)]
  const ww = n(w * 0.22)
  const rows = []
  for (let y = n(body + 2.4); y + 4.4 < base - 1; y = n(y + 7)) rows.push(y)
  return flat(
    solid(gables[kind], wall),
    pen(gables[kind].replace(/V[\d.]+Z$/, ''), ink, 0.8),
    solid(rows.map((y) => cols.map((cx) => box(cx, y, ww, 4.2)).join('')).join(''), frame),
  )
}

/** A broad-leaved tree: a round crown on a short trunk standing on y. */
function tree(x, y, r, color = accent) {
  return flat(
    pen(`M${x} ${y}V${n(y - r * 1.1)}`, ink, 1.1),
    solid(`M${n(x - r)} ${n(y - r * 1.2)}Q${n(x - r)} ${n(y - r * 2.6)} ${x} ${n(y - r * 2.6)}Q${n(x + r)} ${n(y - r * 2.6)} ${n(x + r)} ${n(y - r * 1.2)}Q${n(x + r * 0.8)} ${n(y - r * 0.7)} ${x} ${n(y - r * 0.8)}Q${n(x - r * 0.8)} ${n(y - r * 0.7)} ${n(x - r)} ${n(y - r * 1.2)}Z`, color),
  )
}

// ============================================================================
// Utrecht • the Dom tower over the Oudegracht, the wharf cellars, the Rietveld Schröder House.
// ============================================================================
function domtoren() {
  return flat(
    skyPrint(60, 15, 8, 'M0 9H20M6 12H24M52 30H76'),
    gulls(6, 20, 0.8),
    solid('M0 53V38H6V34H12V38H18V53ZM58 53V36H64V32H70V36H76V53Z', dusk),
    // the tower: two square stages, the octagonal lantern and its crown
    solid(box(28, 32, 20, 21), sand),
    solid(box(29, 16, 18, 16), sand),
    solid(box(33, 5, 10, 11), sand),
    solid('M44 32H48V53H44ZM45 16H47V32H45ZM41.5 5H43V16H41.5Z', white),
    solid('M33 5 34 1.4 35 5ZM37 5 38 0.4 39 5ZM41 5 42 1.4 43 5ZM28.6 16 30 9.6 31.4 16ZM44.6 16 46 9.6 47.4 16ZM27.6 32 28.8 27 30 32ZM46 32 47.2 27 48.4 32Z'),
    pen('M30 11.6 33 7.6M46 11.6 43 7.6', ink, 0.8),
    pen('M27 32H49M28 16H48M32.4 5H43.6M28 53H48', ink, 1),
    solid(lancet(34, 53, 8, 11) + lancet(30.6, 45, 2.8, 9) + lancet(42.6, 45, 2.8, 9)),
    solid(lancet(30.6, 30, 2.4, 11) + lancet(33.8, 30, 2.4, 11) + lancet(39.8, 30, 2.4, 11) + lancet(43, 30, 2.4, 11)),
    solid(lancet(34.6, 14.6, 2.2, 8) + lancet(39.2, 14.6, 2.2, 8)),
    pen('M28 39H48', brick, 1),
    // trees along the street on either side
    tree(14, 53, 6),
    tree(62, 53, 6.4),
    // the street, then the wharf and its cellar doors
    solid('M0 53H76V55H0Z'),
    solid('M0 55H76V63H0Z', brick),
    solid(arcade(5, 2.5, 63, 15.6, 8, 6.4)),
    solid(windows(5, 4.2, 59, 15.6, 4.6, 4), sun),
    pen('M0 55.4H76', sand, 0.8),
    solid('M0 63H76V65H0Z', sand),
    water(65),
    pen('M30 68H46M33 71H43M36 74H40', sun, 1.3),
  )
}

function oudegracht() {
  const umbrella = (x, c) => flat(pen(`M${x} 51V45`, ink, 0.8), solid(`M${x - 4.4} 45.6Q${x} 41.4 ${x + 4.4} 45.6Z`, c), solid(box(x - 2.4, 50, 4.8, 1.2)))
  return flat(
    skyPrint(15, 13, 8, 'M0 26H20M34 7H54M42 10H62'),
    gulls(30, 18, 0.8),
    // the Dom far behind the roofs
    solid('M57 34V14H65V34ZM58.4 14V7H63.6V14Z', dusk),
    solid('M58.4 7 59.2 3.8 60 7ZM60.2 7 61 3 61.8 7ZM62 7 62.8 3.8 63.6 7Z', dusk),
    // the houses on the street above the wharf
    house(-1, 13, 16, 'step', brick),
    house(12, 12, 12, 'bell', white, ink, 38),
    house(24, 13, 19, 'flat', sand, ink, 38),
    house(37, 12, 14, 'spout', brick, white, 38),
    house(49, 14, 22, 'flat', white, ink, 38),
    house(63, 14, 17, 'step', sand, ink, 38),
    tree(6, 38, 4.6),
    // street level, railing, the steps down
    solid('M0 37H76V39H0Z'),
    pen(repeat(12, (i) => `M${2 + i * 6.4} 37V33.4`) + 'M0 33.4H76', ink, 0.7),
    // the wharf wall and its cellar arches
    solid('M0 39H76V51H0Z', brick),
    solid(arcade(4, 4, 51, 15, 10, 10.4)),
    solid(windows(4, 6.4, 44, 15, 5.2, 7), white),
    pen(repeat(4, (i) => `M${9 + i * 15} 44V51M${6.4 + i * 15} 47.4H${11.6 + i * 15}`), ink, 0.7),
    solid('M62 39 76 49V51H74L60 41Z', sand),
    pen(repeat(5, (i) => `M${n(62.6 + i * 2.6)} ${n(40.4 + i * 1.9)}h1.6`), ink, 0.7),
    // the wharf terrace, its tables and umbrellas
    solid('M0 51H76V55H0Z', sand),
    pen('M0 51H76', ink, 0.8),
    umbrella(10, brick),
    umbrella(26, white),
    umbrella(42, sun),
    water(55),
    pen('M0 55H76', ink, 1.2),
    // a low canal boat
    solid('M18 65H56L53 69H21Z'),
    solid('M23 65V62.4Q23 61.4 24.6 61.4H48.4Q50 61.4 50 62.4V65Z', sky),
    pen('M28 61.4V65M33 61.4V65M38 61.4V65M43 61.4V65', white, 0.7),
    pen('M8 59H20M12 62H22M56 59H70M60 62H72M24 72H50', sun, 1.2),
  )
}

function rietveld() {
  return flat(
    skyPrint(64, 13, 7, 'M0 8H22M6 11H28M30 20H48'),
    gulls(36, 8, 0.75),
    // the neighbouring brick terrace it was built against
    solid('M58 62V30L67 22 76 30V62Z', brick),
    solid(windows(2, 61, 34, 7, 3.4, 5) + windows(2, 61, 46, 7, 3.4, 5), ink),
    // the house: planes of white and grey, black frames, primary accents
    solid('M14 62V40H34V62Z', white),
    solid('M34 62V44H56V62Z', dusk),
    solid('M18 40V24H56V40Z', white),
    solid('M42 40V26H56V40Z', dusk),
    solid('M10 23H58V25.4H10Z', white),
    pen('M10 23H58V25.4H10Z', ink, 0.6),
    // the big windows and their frames
    solid('M20 27H40V38H20ZM36 46H54V60H36Z', sky),
    pen('M20 27H40V38H20ZM26.6 27V38M33.3 27V38M20 32.4H40M36 46H54V60H36ZM42 46V60M48 46V60M36 52H54', ink, 0.9),
    solid('M16 45H22V60H16Z', sky),
    pen('M16 45H22V60H16ZM19 45V60', ink, 0.8),
    // the balcony slab and the corner window opened out
    solid('M6 39H34V41.2H6Z', white),
    pen('M6 39H34V41.2H6Z', ink, 0.6),
    pen('M7 39V33H18', ink, 0.8),
    // red, blue and yellow members
    pen('M30 41.6H58', brick, 1.8),
    pen('M56.6 24V62', sun, 1.6),
    pen('M8.2 41.2V62', accent, 1.6),
    solid('M24 46H32V52H24Z', brick),
    solid('M24 52H32V62H24Z', ink),
    // the lawn, the garden path and the low hedge along the street
    solid('M0 62H76V76H0Z', accent),
    solid('M24 62H32L36 76H20Z', sand),
    solid('M0 70V65Q2 62.4 5 64Q8 62 11 64Q14 62 17 64Q19.5 62.6 21 65V70ZM35 70V65Q36.6 62.6 39 64Q42 62 45 64Q48 62 51 64Q54 62 57 64Q60 62 63 64Q66 62 69 64Q72 62 76 64.4V70Z', ink),
    pen('M3 66.4h2M9 67.6h2M15 66.4h2M39 66.4h2M45 67.6h2M51 66.4h2M57 67.6h2M63 66.4h2M69 67.6h2', dusk, 0.9),
    pen('M0 73H18M38 73H76', sand, 1),
  )
}

function domtorenPlate() {
  return [
    // the canal houses either side
    ...plateHouse(8, 22, 64, 'step'),
    ...plateHouse(30, 20, 72, 'spout'),
    ...plateHouse(150, 20, 70, 'bell'),
    ...plateHouse(170, 22, 62, 'step'),
    // the tower: the lower stage and its passage
    line('M78 112V74H122V112M76 74H124'),
    line(pointed(92, 112, 16, 26) + pointed(83, 102, 6, 18) + pointed(111, 102, 6, 18), 1.3),
    // the second stage and its tall paired lancets
    line('M80 74V40H120V74M78 40H122'),
    line(pointed(85, 70, 5, 24) + pointed(92, 70, 5, 24) + pointed(103, 70, 5, 24) + pointed(110, 70, 5, 24), 1.25),
    line('M80 40V30L83 22 86 30V40M114 40V30L117 22 120 30V40', 1.35),
    // the octagonal lantern, its flying buttresses and crown
    line('M88 40V14L92 12H108L112 14V40M92 12V40M108 12V40', 1.6),
    line(pointed(95, 36, 4, 18) + pointed(101, 36, 4, 18), 1.2),
    line('M83 24 88 16M117 24 112 16', 1.3),
    line('M89 12 90.5 6 92 12M98.5 12 100 3 101.5 12M108 12 109.5 6 111 12', 1.3),
    // the street, the wharf wall with its cellar arches, the canal
    line('M2 112H198', 1.6),
    line(openings(8, 10, 124, 24, 12, 9), 1.2),
    line('M2 124H198', 1.4),
    line('M12 131H70M90 131H126M142 131H188M48 137H104M118 137H160', 1.2),
  ]
}

// ============================================================================
// Arnhem • the Eusebius church over the Rhine, the white watermill in Sonsbeek, a trolleybus under its wires.
// ============================================================================
function eusebius() {
  return flat(
    skyPrint(58, 14, 8, 'M0 9H16M36 8H56M44 11H64'),
    gulls(4, 24, 0.8),
    solid('M0 52V44H8V40H14V52ZM64 52V42H70V38H76V52Z', dusk),
    // the nave: brick, its steep roof and tall windows, the apse
    solid('M30 52V31H62V52Z', brick),
    solid('M30 31 35 22H58L62 31Z'),
    solid('M62 52V33L67 30 72 33V52Z', brick),
    solid('M61.6 33 67 24.6 72.4 33Z'),
    solid(arcade(4, 33.4, 48, 7, 3.2, 13, lancet) + lancet(64.8, 48, 2.8, 11)),
    pen('M37.8 33V52M44.8 33V52M51.8 33V52M58.8 33V52', sand, 0.8),
    pen('M38 26H56', white, 0.6),
    // the tower: shaft, belfry with clock, the crown of pinnacles and its spire
    solid(box(17, 22, 14, 30), sand),
    solid(box(18, 12, 12, 10), sand),
    solid('M28 22H31V52H28ZM27.6 12H30V22H27.6Z', white),
    solid(box(21, 6, 6, 6), sand),
    solid('M20.6 6.4 24 0.6 27.4 6.4Z', accent),
    solid('M17.4 12.4 18.6 7.6 19.8 12.4ZM28.2 12.4 29.4 7.6 30.6 12.4Z'),
    pen('M16 22H32M17.2 12H30.8M20.6 6H27.4M17 37H31', ink, 1),
    disc(24, 17, 2.6, white),
    pen(circle(24, 17, 2.6) + 'M24 15.4V17H25.2', ink, 0.7),
    solid(lancet(21.6, 33, 2.6, 8) + lancet(24.8, 33, 2.6, 8) + lancet(20.8, 52, 6.4, 10) + lancet(22.6, 10.6, 1.6, 3.4) + lancet(24.6, 10.6, 1.6, 3.4)),
    // the Rhine quay, its trees and a barge going upriver
    tree(8, 52, 4.4),
    solid('M0 52H76V55H0Z'),
    pen('M0 52.6H76', sand, 0.8),
    water(55),
    solid('M6 64H58L55 68H9Z'),
    solid('M12 64V61H40V64Z', brick),
    pen('M19 61V64M26 61V64M33 61V64', ink, 0.7),
    solid('M46 64V58H54V64Z', white),
    solid(windows(2, 47.4, 59.4, 3.4, 2, 1.8)),
    pen('M52 58V55.6', ink, 0.9),
    pen('M62 60H72M64 63H70M14 71H48M22 74H40', sun, 1.2),
  )
}

function sonsbeek() {
  const wheel = flat(
    disc(0, 0, 9, ink),
    disc(0, 0, 7.2, dusk),
    pen(repeat(8, (i) => { const a = (i * Math.PI) / 4; return `M0 0L${n(8.4 * Math.cos(a))} ${n(8.4 * Math.sin(a))}` }), sand, 1),
    pen(repeat(16, (i) => { const a = (i * Math.PI) / 8; return `M${n(7.4 * Math.cos(a))} ${n(7.4 * Math.sin(a))}L${n(9.4 * Math.cos(a))} ${n(9.4 * Math.sin(a))}` }), ink, 1),
    disc(0, 0, 1.6, sand),
  )
  const beech = (x, y, r) => flat(
    pen(`M${x} ${y}V${n(y - r * 1.6)}M${x} ${n(y - r * 0.9)}l${n(r * 0.5)} ${n(-r * 0.5)}`, ink, 1.4),
    solid(circle(x, n(y - r * 2), r) + circle(n(x - r * 0.75), n(y - r * 1.45), n(r * 0.72)) + circle(n(x + r * 0.75), n(y - r * 1.4), n(r * 0.75)), accent),
  )
  return flat(
    skyPrint(40, 12, 7, 'M0 8H18M24 22H40M54 9H76'),
    gulls(52, 18, 0.8),
    // the wood behind
    solid('M0 52V34Q6 28 14 31Q20 25 28 29Q36 24 44 29Q52 25 60 29Q68 26 76 31V52Z', dusk),
    beech(9, 54, 7),
    beech(68, 54, 7.4),
    // the white watermill, its dark roof and chimney
    solid('M30 56V36H58V56Z', white),
    solid('M27 37 33 27H54L61 37Z'),
    solid('M48 27V22H52V27Z', brick),
    solid(windows(3, 33.6, 40, 7, 3.6, 4.6) + box(50, 46, 5, 10) + windows(2, 33.6, 48, 7, 3.6, 4.6)),
    pen('M30 36H58', ink, 1),
    // the flume and the overshot wheel at the gable
    place(24, 48, wheel),
    solid('M4 37H25V39.6H4Z', brick),
    pen('M6 39.6V56M14 39.6V56', ink, 1),
    pen('M24.4 39.6Q27 41 26.6 44M22.6 39.6Q25 42 24.6 46', white, 0.9),
    // the race and the pond
    solid('M0 56H76V58H0Z'),
    water(58),
    pen('M14 60h20m-16 3h12M38 62H54M44 65H56M6 70H18M28 72H44', white, 0.9),
    // ducks on the water, reeds on the bank
    solid('M54 69q4-2.4 8 0-1 2-4 2-3 0-4-2ZM60 68.2q1.2-2.6 2.8-1.2l-1.4 1.2Z'),
    solid('M64 73q3.4-2 6.8 0-.8 1.8-3.4 1.8-2.6 0-3.4-1.8ZM69.2 72.4q1-2.2 2.4-1l-1.2 1Z'),
    pen('M66 58V50M68 58V48M70 58V51M74 58V50', ink, 0.8),
  )
}

function trolleybus() {
  return flat(
    skyPrint(60, 12, 7, 'M0 8H22M6 11H28M30 22H48'),
    // the hill of the town behind, houses and the Eusebius tower
    solid('M0 44V30H6V26H12V30H18V44ZM56 44V28L62 22 68 28V44ZM68 44V32H76V44Z', dusk),
    solid('M30 44V14H38V44ZM31 14V9H37V14ZM31.6 9 34 4 36.4 9Z', dusk),
    house(14, 14, 24, 'step', brick, white, 46),
    tree(64, 46, 5),
    // the two running wires and their span wire
    pen('M0 20.6 76 18.8M0 23.4 76 21.6', ink, 0.7),
    pen('M0 16 76 14', ink, 0.5),
    // the trolleybus: body, windows, doors, the poles up to the wires
    solid('M6 64V41Q6 38 9 38H62Q66 38 67 42L68 64Z', brick),
    solid('M6 44H68V45.6H6Z', white),
    solid(windows(5, 10, 47, 9.6, 7.4, 8) + box(60, 47, 6.4, 8), sky),
    pen('M10 51H60', white, 0.7),
    solid('M14 56H18V63H14ZM42 56H46V63H42Z', sky),
    pen('M16 56V63M44 56V63', ink, 0.7),
    solid('M6 58H68V60H6Z', white),
    solid('M36 38V35.6H58V38Z'),
    pen('M46 35.6 22 20.2M52 35.6 27 23',ink, 1),
    pen('M21 20.2H24M26 22.9H29', ink, 1.6),
    disc(66.6, 58, 1.2, sun),
    solid(circle(18, 64, 4) + circle(54, 64, 4)),
    disc(18, 64, 1.6, sand),
    disc(54, 64, 1.6, sand),
    // the street
    solid('M0 64H76V76H0Z'),
    pen('M0 64H76', sand, 0.8),
    pen('M4 70h10m6 0h10m6 0h10m6 0h10m6 0h8', white, 1),
    pen('M0 74H76', dusk, 0.8),
  )
}

function eusebiusPlate() {
  // the tower stands on x = 48, the nave and the apse run east of it; the group is centred on the plate
  const t = 48
  return [
    // the tower: shaft, belfry with its clock, the pinnacled octagon and the spire
    line(sym('M34 112V50M32 50H48', t)),
    line(sym('M36 50V28M34 28H48', t)),
    line(sym('M34 80H48', t) + pointed(41, 112, 14, 22) + pointed(41, 76, 5, 20) + pointed(50, 76, 5, 20), 1.3),
    line(circle(t, 39, 5) + 'M48 35.4V39H51', 1.2),
    line(sym('M36 28V20L38 14 40 20V28', t), 1.35),
    line(sym('M41 28V16M40 16H48', t), 1.5),
    line(pointed(44, 26, 2.6, 7) + pointed(49.4, 26, 2.6, 7), 1.05),
    line(sym('M41.5 16 48 3V0.8', t), 1.6),
    // the nave under its steep roof, four bays of tall windows
    line(sym('M62 112V70L72 50H104', 104) + 'M62 70H146'),
    line(openings(4, 68.5, 104, 21, 8, 28, pointed) + 'M83 112V70M104 112V70M125 112V70', 1.1),
    // the apse at the east end
    line(sym('M146 112V76M144 76 156 58', 156), 1.5),
    line(pointed(152, 104, 8, 22), 1.2),
    // the quay, its trees and the Rhine
    line('M2 112H198', 1.6),
    plateTree(14, 112),
    plateTree(186, 112),
    river(118),
  ]
}

// ============================================================================
// Eindhoven • the Evoluon on its legs, the Philips Light Tower at dusk, the Hovenring over the junction.
// ============================================================================
function evoluon() {
  return flat(
    skyPrint(60, 13, 7, 'M0 9H22M6 12H28M48 26H76'),
    gulls(14, 16, 0.8),
    solid('M0 56V46Q4 40 10 42Q14 36 20 40V56ZM56 56V40Q62 36 66 40Q72 38 76 42V56Z', dusk),
    // the saucer: shallow dome, the window ring, the bowl underneath
    solid('M8 36Q12 21 38 20Q64 21 68 36Z', white),
    pen('M18 35Q22 25 38 23.6Q54 25 58 35M28 35Q30 27 38 26.2Q46 27 48 35M38 20V35', sky, 0.8),
    pen('M8 36Q12 21 38 20Q64 21 68 36', ink, 0.9),
    solid('M6 36Q38 41 70 36V40Q38 45 6 40Z'),
    pen('M8 38Q38 43 68 38', sky, 1.1),
    solid('M7 40Q38 45 69 40Q62 50 50 52H26Q14 50 7 40Z', sand),
    pen('M16 46Q38 50 60 46', white, 0.8),
    pen('M7 40Q14 50 26 52H50Q62 50 69 40', ink, 0.9),
    // the V-shaped legs and the glass foyer between them
    solid('M28 56H48V62H28Z', sky),
    pen('M28 56H48V62H28ZM33 56V62M38 56V62M43 56V62', ink, 0.8),
    pen('M22 50 18 62M22 50 26 62M38 52 34 62M38 52 42 62M54 50 50 62M54 50 58 62', ink, 1.6),
    // the lawn and the ring road
    solid('M0 62H76V76H0Z', accent),
    solid('M0 68H76V72H0Z', ink),
    pen('M2 70h8m5 0h8m5 0h8m5 0h8m5 0h8m5 0h6', white, 0.8),
    pen('M4 65H24M48 65H72M8 74H40M50 74H70', sand, 0.9),
  )
}

function lichttoren() {
  const lit = [[0, 0], [1, 1], [3, 0], [4, 2], [2, 3], [5, 1], [0, 3], [6, 2], [7, 0], [3, 4], [8, 3]]
  return flat(
    // dusk: a dark sky, the moon and the glass lamp on the tower lit
    skyPrint(14, 12, 5, 'M0 22H20M28 6H44M50 32H76', accent),
    disc(14, 12, 5, white),
    solid('M60 66V34H68V28H76V66Z', dusk),
    // the factory block
    solid('M0 66V36H50V66Z', white),
    pen('M0 36H50', ink, 1),
    solid(repeat(5, (j) => windows(9, 2, 39 + j * 5.4, 5.4, 3.4, 3.2)), dusk),
    solid(lit.map(([i, j]) => box(2 + i * 5.4, 39 + j * 5.4, 3.4, 3.2)).join(''), sun),
    // the tower and its glass lantern
    solid('M40 66V12H56V66Z', white),
    pen('M40 12V66M56 12V66', ink, 1),
    solid(windows(3, 42.4, 16, 4.4, 2.4, 46), dusk),
    pen('M40 16H56M40 34H56', ink, 0.6),
    solid('M41 12V4H55V12Z', sun),
    pen('M41 4H55V12H41ZM44.5 4V12M48 4V12M51.5 4V12M41 8H55', ink, 0.7),
    solid('M40 4.4 42 1.6H54L56 4.4Z'),
    pen('M48 1.6V-1M36 3 32 1M36 8H31M36 13 32 15M60 3 64 1M60 8H65M60 13 64 15', sun, 0.9),
    // the street with its lamps and a passing car
    solid('M0 66H76V76H0Z'),
    pen('M0 66H76', sand, 0.8),
    pen('M8 66V58M30 66V58M66 66V58', sand, 0.8),
    disc(8, 57.6, 1.2, sun),
    disc(30, 57.6, 1.2, sun),
    disc(66, 57.6, 1.2, sun),
    pen('M4 71h12m6 0h12m6 0h12m6 0h12', dusk, 1),
  )
}

function hovenring() {
  const cx = 38, cy = 44, R = 31, r = 25.4, ry = 9, iry = 6.6
  const ellipse = (rx, ey, sweep) => `M${cx - rx} ${cy}a${rx} ${ey} 0 1 ${sweep} ${2 * rx} 0a${rx} ${ey} 0 1 ${sweep} ${-2 * rx} 0Z`
  const ring = ellipse(R, ry, 0) + ellipse(r, iry, 1)
  // the front half only, to lie over the mast and the cables behind it
  const front = `M${cx - R} ${cy}a${R} ${ry} 0 0 0 ${2 * R} 0H${cx + r}a${r} ${iry} 0 0 1 ${-2 * r} 0Z`
  const anchors = Array.from({ length: 18 }, (_, i) => (i * Math.PI * 2) / 18 + 0.17)
  const cable = (a) => `M${cx} 7L${n(cx + r * Math.cos(a))} ${n(cy + iry * Math.sin(a))}`
  return flat(
    skyPrint(14, 14, 8, 'M0 26H14M30 7H48M50 30H76'),
    gulls(56, 10, 0.75),
    solid('M0 50V42H8V38H16V50ZM60 50V40H68V36H76V50Z', dusk),
    // the junction under the ring
    solid('M0 50H76V76H0Z', accent),
    solid('M24 76 34 50H42L52 76ZM0 60H76V66H0Z'),
    pen('M38 52V56M38 60V76M2 63h6m4 0h6m4 0h6m24 0h6m4 0h6m4 0h6', white, 0.8),
    // the back of the ring, its cables, the mast
    solid(ring, white),
    pen(ellipse(R, ry, 0) + ellipse(r, iry, 1), ink, 0.8),
    pen(anchors.filter((a) => Math.sin(a) < 0).map(cable).join(''), ink, 0.45),
    pen(`M${cx} 4V${cy + 18}`, ink, 2.6),
    pen(`M${cx} 4V${cy + 18}`, white, 1.2),
    pen(anchors.filter((a) => Math.sin(a) >= 0).map(cable).join(''), ink, 0.45),
    // the front of the ring and the cyclists riding it
    solid(front, white),
    pen(front, ink, 0.8),
    pen(`M${cx - R} ${cy + 0.6}a${R} ${ry} 0 0 0 ${2 * R} 0`, sky, 0.9),
    ...[[20, 49], [44, 50.6], [58, 48.6]].map(([x, y]) => flat(
      pen(`${circle(x - 1.6, y, 1)}${circle(x + 1.6, y, 1)}`, ink, 0.5),
      pen(`M${x - 1.6} ${y}L${x} ${y - 1.6}L${x + 1.6} ${y}M${x} ${y - 1.6}V${y - 4}`, ink, 0.7),
      disc(x, y - 4.8, 0.8, ink),
    )),
  )
}

function evoluonPlate() {
  return [
    // the shallow dome and its ribs
    line('M30 70Q42 32 100 30Q158 32 170 70'),
    line('M56 68Q64 42 100 38Q136 42 144 68M78 68Q82 48 100 46Q118 48 122 68M100 30V68', 1.05),
    // the window ring and the bowl under it
    line('M26 70Q100 82 174 70M26 76Q100 88 174 76M26 70V76M174 70V76'),
    line(row(17, 32.8, 8.4, (x) => { const t = (x - 26) / 148; return `M${x} ${n(70 + 24 * t * (1 - t) + 1.6)}v3` }), 1),
    line('M28 77Q48 98 70 100H130Q152 98 172 77'),
    // the V-shaped legs and the glass foyer
    line('M60 98 50 118M60 98 70 118M100 100 90 118M100 100 110 118M140 98 130 118M140 98 150 118', 1.6),
    line('M80 118V106H120V118M90 106V118M100 106V118M110 106V118', 1.2),
    // trees and the lawn
    line('M14 118V104M14 104Q4 102 6 92Q6 84 14 84Q22 84 22 92Q24 102 14 104M186 118V104M186 104Q176 102 178 92Q178 84 186 84Q194 84 194 92Q196 102 186 104', 1.3),
    ground(120),
  ]
}

// ============================================================================
// Maastricht • Vrijthof with St Servatius and the red St John's tower, the Sint Servaasbrug, the Helpoort.
// ============================================================================
/** A café parasol over its table, standing on the line y. */
function parasol(x, y, c) {
  return flat(pen(`M${x} ${y}V${y - 6}`, ink, 0.8), solid(`M${x - 4.4} ${y - 5.4}Q${x} ${y - 9.6} ${x + 4.4} ${y - 5.4}Z`, c), solid(box(x - 2.4, y - 1, 4.8, 1.2)))
}

function vrijthof() {
  return flat(
    skyPrint(66, 12, 7, 'M0 8H16M18 14H30M50 26H62'),
    gulls(38, 8, 0.75),
    solid('M0 58V46H4V42H10V58ZM36 58V40H44V58Z', dusk),
    // St Servatius: the westwork between its two spired towers
    solid(box(6, 30, 30, 28), sand),
    solid('M12 30.4 21 21 30 30.4Z'),
    solid(box(3, 18, 9, 40) + box(30, 18, 9, 40), sand),
    solid('M9.6 18H12V58H9.6ZM36.6 18H39V58H36.6Z', white),
    solid('M2.4 18.4 7.5 4 12.6 18.4ZM29.4 18.4 34.5 4 39.6 18.4Z'),
    pen('M3 30H39M3 44H39', brick, 1),
    pen('M2.6 18H12.4M29.6 18H39.4', ink, 1),
    solid(arch(5.8, 28, 3.2, 6) + arch(32.8, 28, 3.2, 6) + arch(5.8, 41, 3.2, 6) + arch(32.8, 41, 3.2, 6) + arcade(3, 14.6, 41, 5, 3, 6) + arch(17, 58, 8, 11)),
    disc(21, 34.6, 2.4, white),
    pen(circle(21, 34.6, 2.4), ink, 0.7),
    // St John's: the red tower, its pinnacles and spire, the nave behind
    solid('M58 58V36H76V58Z', sand),
    solid('M58 36 62 28H76V36Z'),
    solid(arcade(3, 61, 54, 5.4, 2.6, 9, lancet)),
    solid(box(47, 20, 12, 38), brick),
    solid(box(48.6, 12, 8.8, 8), brick),
    solid('M48.2 12.4 53 0.6 57.8 12.4ZM46.4 20.4 47.6 15.6 48.8 20.4ZM57.2 20.4 58.4 15.6 59.6 20.4Z'),
    pen('M46.4 20H59.6M48 12H58M47 36H59', ink, 1),
    solid(lancet(49.6, 33, 2.6, 9) + lancet(53.8, 33, 2.6, 9) + lancet(50, 19, 1.8, 5) + lancet(54.2, 19, 1.8, 5) + lancet(50.4, 52, 5.2, 9)),
    // the plane trees and the café terraces on the square
    tree(43, 58, 4),
    tree(72, 58, 3.6),
    solid('M0 58H76V76H0Z', sand),
    pen('M0 58H76', ink, 1),
    parasol(8, 66, brick),
    parasol(20, 67, white),
    parasol(32, 66, accent),
    parasol(52, 67, brick),
    parasol(64, 66, white),
    pen('M2 70H30M40 71H74M8 74H66', white, 0.9),
  )
}

function servaasbrug() {
  return flat(
    skyPrint(14, 13, 8, 'M28 8H50M36 11H58M0 28H12'),
    gulls(48, 16, 0.8),
    // the old town across the Maas: St Servatius, the red St John's tower
    solid('M0 44V34H5V30H10V44ZM46 44V34H50V30H55V34H60V44ZM62 44V36L66 32 70 36V44ZM70 44V33H76V44Z', dusk),
    solid('M14 44V28H30V44Z', dusk),
    solid('M13.4 28.4 16.4 17 19.4 28.4ZM24.6 28.4 27.6 17 30.6 28.4ZM18 28.4 22 23 26 28.4Z', dusk),
    solid(box(36, 22, 6, 22), brick),
    solid('M35.6 22.4 39 10 42.4 22.4Z'),
    pen('M39 10V7', ink, 0.8),
    pen('M0 44H76', ink, 1.4),
    water(44),
    // the stone bridge on its piers, the steel lifting span at the far end
    solid('M0 42H62V54H0Z', sand),
    solid(arch(1, 56, 11, 9.6) + arch(16, 56, 12, 10.6) + arch(32, 56, 12, 10.6) + arch(48, 56, 10.6, 9.4), accent),
    pen('M2 54h8M17 54h10M33 54h10M49 54h8', sky, 0.9),
    solid('M12 56 14 53 16 56ZM28 56 30 53 32 56ZM44 56 46 53 48 56Z', sand),
    pen('M0 42H62M0 45H62', ink, 0.9),
    pen('M12.4 45V54M27.8 45V54M43.6 45V54M58.8 45V54', white, 0.7),
    solid('M62 42H76V48H62Z'),
    pen('M63 45H75', white, 0.6),
    solid('M58.8 42V56H62.6V42Z', sand),
    pen('M0 39H76M8 39V42M18 39V42M28 39V42M38 39V42M48 39V42M58 39V42M68 39V42', ink, 0.8),
    pen('M14 39V34M46 39V34', ink, 0.8),
    disc(14, 33.4, 1.1, sun),
    disc(46, 33.4, 1.1, sun),
    // the arches mirrored in the river
    pen('M2 60h9m6 0h10m6 0h10m6 0h9M5 64H9M20 64H24M36 64H40M51 64H55', sand, 1.1),
    pen('M8 69H28M38 72H58M14 74H24', sun, 1.2),
  )
}

function helpoort() {
  const roundTower = (x) => flat(
    solid(box(x, 30, 12, 28), sand),
    solid(box(x, 30, 3, 28), white),
    solid(box(x + 9, 30, 3, 28), dusk),
    solid(`M${x - 1} 30.4 ${x + 6} 14 ${x + 13} 30.4Z`),
    pen(`M${x + 6} 14V11`, ink, 0.8),
    solid(box(x + 5.2, 38, 1.6, 5) + box(x + 5.2, 48, 1.6, 5)),
  )
  return flat(
    skyPrint(62, 12, 7, 'M0 8H20M6 11H26M40 24H56'),
    gulls(26, 6, 0.75),
    // the elms behind the walls
    solid('M0 44Q0 30 8 30Q14 24 20 30V44ZM58 44V30Q64 24 70 28Q76 28 76 34V44Z', accent),
    // the town wall running off either side, its merlons
    solid('M0 58V42H16V58ZM60 58V42H76V58Z', sand),
    solid(repeat(3, (i) => box(1 + i * 5, 39.6, 3, 2.6)) + repeat(3, (i) => box(62 + i * 5, 39.6, 3, 2.6)), sand),
    pen('M0 47H16M60 47H76M0 52H16M60 52H76', dusk, 0.6),
    // the gatehouse under its tall roof, the round towers before it
    solid(box(24, 26, 28, 32), sand),
    solid('M22 26.4 38 4 54 26.4Z'),
    solid('M36 16H40V20H36Z', white),
    pen('M22 26H54', ink, 1),
    roundTower(14),
    roundTower(50),
    solid(lancet(30.6, 58, 14.8, 20)),
    pen(lancet(30.6, 58, 14.8, 20).replace(/Z$/, ''), white, 0.8),
    solid('M34 58V48Q34 44 38 43.6Q42 44 42 48V58Z', accent),
    pen('M24 34H30M46 34H52M24 40H28M48 40H52', dusk, 0.6),
    // the cobbled lane through the gate and the grass verges
    solid('M0 58H76V76H0Z', accent),
    solid('M30.6 58H45.4L56 76H20Z', sand),
    pen('M0 58H76', ink, 1),
    pen('M33 62H43M31 66H45M29 70H47M27 74H49', white, 0.8),
    pen('M4 64h8m-5 4h7M62 64h8m-5 4h7', sand, 0.9),
  )
}

function servaasPlate() {
  return [
    // the old town on the far bank: houses, St John's spire, St Servatius
    line('M2 84V66L10 58 18 66V84M18 84V62h4v-4h4v-4h6v4h4v4h4V84M40 84V70H54V84', 1.3),
    line('M62 84V30H76V84M60 30H78', 1.6),
    line('M61 30 69 6 77 30M69 6V2M60 30V24L62 18 64 24M74 24 76 18 78 24V30', 1.35),
    line(pointed(65, 56, 3, 12) + pointed(70, 56, 3, 12) + pointed(66, 80, 6, 12), 1.1),
    line('M86 84V66H100V84M100 84V60L108 54 116 60V84', 1.3),
    line('M120 84V42H130V84M150 84V42H160V84M130 84V56H150V84M119 42 125 20 131 42M149 42 155 20 161 42M130 56 140 46 150 56', 1.5),
    line(opening(136, 84, 8, 14) + opening(122.5, 62, 5, 9) + opening(152.5, 62, 5, 9), 1.15),
    line('M164 84V64L172 56 180 64V84M180 84V68H196V84', 1.3),
    // the bridge: parapet, deck, five arches and their cutwaters
    line('M2 84H198M2 90H198', 1.75),
    line(row(9, 12, 22, (x) => `M${x} 84v-5`), 1.1),
    line(openings(5, 9, 118, 38, 30, 24), 1.75),
    line(row(4, 39, 38, (x) => `M${x} 118l4-7 4 7`), 1.2),
    line('M2 90V118M198 90V118', 1.3),
    river(120),
  ]
}

// ============================================================================
// Groningen • the Martinitoren over the Grote Markt, the Groninger Museum on its canal, houseboats.
// ============================================================================
function martinitoren() {
  const stall = (x, c) => flat(
    solid(`M${x} 60V56H${x + 14}V60Z`),
    solid(`M${x - 1} 56l2-4h12l2 4Z`, c),
    pen(`M${x + 2.6} 52.4l-.8 3.4M${x + 7} 52.4V55.8M${x + 11.4} 52.4l.8 3.4`, white, 1),
  )
  return flat(
    skyPrint(62, 13, 8, 'M0 26H12M40 8H58M46 11H66'),
    gulls(42, 20, 0.8),
    solid('M0 56V44H6V40H12V56ZM64 56V40H70V36H76V56Z', dusk),
    // the Martinikerk behind the tower
    solid('M33 58V36H62V58Z', brick),
    solid('M33 36 37 28H58L62 36Z'),
    solid(arcade(4, 36, 54, 6.4, 3, 12, lancet)),
    // the tower, stage on stage to its bell-shaped cap
    solid(box(17, 38, 16, 20), brick),
    solid(box(18, 27, 14, 11), sand),
    solid(box(19.6, 19, 10.8, 8), sand),
    solid(box(21.4, 12.6, 7.2, 6.4), sand),
    solid('M29.6 38H33V58H29.6ZM29.4 27H32V38H29.4ZM28.4 19H30.4V27H28.4ZM27.2 12.6H28.6V19H27.2Z', white),
    solid('M21.6 12.8Q21.6 8.2 25 6.8Q28.4 8.2 28.4 12.8Z', accent),
    solid('M24 6.8V5H26V6.8ZM24.2 5 25 1 25.8 5Z'),
    solid('M16.6 38.4 17.8 34.4 19 38.4ZM31 38.4 32.2 34.4 33.4 38.4ZM18.2 27.4 19.2 23.6 20.2 27.4ZM29.8 27.4 30.8 23.6 31.8 27.4ZM19.8 19.4 20.6 16.2 21.4 19.4ZM28.6 19.4 29.4 16.2 30.2 19.4Z'),
    pen('M16 38H34M17.4 27H32.6M19 19H31M20.8 12.6H29.2', ink, 1),
    disc(25, 32.4, 3, white),
    pen(circle(25, 32.4, 3) + 'M25 30.4V32.4H26.4', ink, 0.7),
    solid(arcade(3, 21, 26, 3.4, 1.8, 5, lancet) + arcade(2, 22.6, 18.2, 3.2, 1.6, 4, lancet) + lancet(20.6, 50, 2.6, 8) + lancet(26.8, 50, 2.6, 8) + arch(22.4, 58, 5.2, 6)),
    house(62, 14, 30, 'step', white, ink, 58),
    // the Grote Markt and its stalls
    solid('M0 58H76V76H0Z', sand),
    pen('M0 58H76', ink, 1),
    stall(2, brick),
    stall(40, accent),
    stall(58, brick),
    pen('M2 64H30M36 66H74M6 70H40M48 72H70', white, 0.9),
    pen('M18 74H58', brick, 0.9),
  )
}

function groningerMuseum() {
  return flat(
    skyPrint(14, 14, 8, 'M28 8H50M36 11H58M62 30H76'),
    gulls(48, 18, 0.8),
    water(52),
    // the low pavilion and the blue box at its foot
    solid('M2 52V32H28V52Z', brick),
    pen('M2 36H28M2 40H28M2 44H28', white, 0.8),
    solid('M4 52V44H22V52Z', accent),
    solid(windows(3, 6, 46, 5.4, 3, 3), sky),
    // the golden tower
    solid('M28 52V8H42V52Z', sun),
    pen('M28 8H42V52M28 8V52', ink, 1),
    solid('M31 14H33V30H31ZM36 34H39V36H36ZM36 40H39V42H36ZM31 38H33V48H31Z'),
    pen('M28 30H42', ink, 0.6),
    // the steel shards of the east pavilion and the silver drum
    solid('M42 52 43 34 58 24 72 36 70 52Z', dusk),
    solid('M46 52 48 38 58 31 60 52Z', white),
    solid('M60 52 61 34 70 40 69 52Z', accent),
    pen('M42 40 72 30M50 52 56 26M64 52 67 33M42 34 58 24 72 36', ink, 0.9),
    pen('M48 44H58M50 48H58', sky, 0.9),
    solid('M66 52V42H76V52Z', white),
    pen('M66 42V52M66 45H76M66 48H76', dusk, 0.8),
    // the footbridge and the reflections
    pen('M0 55H76', ink, 1.2),
    pen('M8 55V58M30 55V58M52 55V58M70 55V58', ink, 0.8),
    pen('M30 61H40M31 64H39M33 67H37M34 70H36', sun, 1.4),
    pen('M4 61H24M8 64H20M46 62H66M50 66H62', white, 0.9),
  )
}

function noorderhaven() {
  return flat(
    skyPrint(62, 12, 7, 'M0 8H22M6 11H28M34 22H50'),
    gulls(32, 8, 0.75),
    // the quay: warehouses and houses, a row of limes
    house(-1, 14, 18, 'step', brick, white, 47),
    house(13, 12, 14, 'spout', sand, ink, 47),
    house(25, 15, 20, 'flat', white, ink, 47),
    house(40, 12, 16, 'bell', brick, white, 47),
    house(52, 13, 22, 'step', sand, ink, 47),
    house(65, 12, 18, 'spout', white, ink, 47),
    tree(22, 47, 3.6),
    tree(50, 47, 3.6),
    solid('M0 46H76V49H0Z'),
    pen('M0 46.6H76', sand, 0.8),
    water(49),
    // an old barge turned home: dark hull, deck cabin, wheelhouse, pots of plants
    solid('M2 58H40Q40 64 35 65H7Q2 64 2 58Z'),
    pen('M3 60.4H39', white, 0.7),
    solid('M8 58V53H28V58Z', brick),
    solid(windows(4, 10, 54.4, 4.6, 2.8, 2.2), sky),
    solid('M30 58V50H37V58Z', white),
    solid(box(31.4, 51.6, 4.2, 2.6), sky),
    solid('M29.4 50.4 30 49H37L37.6 50.4Z'),
    disc(5, 56.4, 1.6, accent),
    disc(39, 56.6, 1.4, accent),
    // an ark: the wooden house on its pontoon, its deck garden
    solid('M42 64H76V67H42Z'),
    solid('M44 64V53H72V64Z', sand),
    solid('M42.6 53.6 44 51.4H72.8L74 53.6Z'),
    solid('M46 56H54V62H46ZM58 56H70V62H58Z', sky),
    pen('M50 56V62M62 56V62M66 56V62', ink, 0.7),
    solid('M54.8 64V56H57.4V64Z', accent),
    pen('M44 57.4H72', white, 0.5),
    disc(73.6, 62.4, 1.6, accent),
    disc(44.6, 62.6, 1.3, brick),
    pen('M4 69H34M10 72H26M46 70H70M52 73H64', sun, 1.2),
  )
}

function martiniPlate() {
  return [
    // houses round the Grote Markt
    ...plateHouse(6, 24, 72, 'step'),
    ...plateHouse(30, 22, 80, 'bell'),
    ...plateHouse(52, 22, 70, 'spout'),
    // the tower, stage on stage
    line('M84 112V70H116V112M82 70H118'),
    line('M86 70V48H114V70M84 48H116'),
    line('M89 48V32H111V48M87 32H113', 1.6),
    line('M93 32V20H107V32M91 20H109', 1.5),
    line('M93 20Q93 11 100 8Q107 11 107 20', 1.5),
    line('M98 8V5H102V8M100 5V1.5', 1.2),
    line('M84 70V64L86 59 88 64V70M112 70V64L114 59 116 64V70M87 48V43L89 38 91 43V48M109 48V43L111 38 113 43V48M91 32V28L92.5 24 94 28V32M106 32V28L107.5 24 109 28V32', 1.15),
    line(circle(100, 59, 6) + 'M100 55V59H103', 1.2),
    line(openings(3, 92.5, 46, 6, 3, 10, pointed) + openings(2, 96, 30, 5, 3, 8, pointed), 1.1),
    line(pointed(93, 112, 14, 22) + pointed(89, 90, 4, 14) + pointed(107, 90, 4, 14) + 'M84 92H116', 1.25),
    // the Martinikerk behind
    line('M116 112V74H178V112'),
    line(sym('M116 74 124 58H147', 147), 1.6),
    line(openings(4, 122.5, 106, 14, 7, 24, pointed), 1.2),
    line('M178 112V80L186 74 194 80V112', 1.4),
    line('M2 112H198', 1.6),
    line('M24 120H176M56 126H144', 1.2),
  ]
}

// ============================================================================
// Haarlem • St Bavo and the Vleeshal on the Grote Markt, mill De Adriaan on the Spaarne, the bulb fields.
// ============================================================================
/** A windmill sail turned to the angle a (radians, 0 = straight up) round the hub at x, y. */
function sail(x, y, a, length, color = white) {
  const c = n(Math.cos(a)), s = n(Math.sin(a))
  const bars = repeat(Math.floor((length - 4) / 2.6), (i) => `M0.6 ${n(-4.4 - i * 2.6)}H4.4`)
  return [
    { d: box(0.6, -length, 3.8, length - 3.6), fill: color, t: [c, s, -s, c, x, y] },
    { d: `M0.6 ${-length}V-3.6M4.4 ${-length}V-3.6${bars}`, stroke: ink, w: 0.5, t: [c, s, -s, c, x, y] },
    { d: `M0 0V${-length - 0.6}`, stroke: ink, w: 1, t: [c, s, -s, c, x, y] },
  ]
}

function groteKerk() {
  return flat(
    skyPrint(62, 13, 7, 'M0 26H14M42 8H58M48 11H66'),
    gulls(46, 20, 0.8),
    // St Bavo: the long stone church under its great roof
    solid('M16 58V38H74V58Z', sand),
    solid('M16 38 24 24H68L74 38Z'),
    pen('M26 27H66M22 31H70', dusk, 0.6),
    solid(arcade(4, 50.6, 55, 6, 3.4, 13, lancet)),
    // the transept front and its great window
    solid('M30 58V34L39 24 48 34V58Z', sand),
    pen('M30 34 39 24 48 34', ink, 1),
    solid(lancet(34.4, 54, 9.2, 18), ink),
    pen('M39 38V54M36.6 44H41.4', sand, 0.7),
    // the wooden crossing tower on the ridge
    solid('M35.4 24V17H42.6V24Z', white),
    solid('M36.4 17V10H41.6V17Z', white),
    solid('M37.2 10V5.6H40.8V10Z', white),
    solid('M35 17.4 39 14.6 43 17.4ZM36 10.4 39 7.8 42 10.4Z', dusk),
    solid('M37 5.8Q37 3.2 39 2.6Q41 3.2 41 5.8Z', dusk),
    pen('M39 2.6V-1', ink, 0.9),
    solid(lancet(36.6, 23, 1.6, 4) + lancet(39.8, 23, 1.6, 4) + lancet(37.6, 16, 1.2, 3.6) + lancet(39.4, 16, 1.2, 3.6) + lancet(38.4, 9.4, 1.2, 2.6)),
    pen('M35.4 17H42.6M36.4 10H41.6M37.2 5.6H40.8', ink, 0.7),
    // the Vleeshal: brick, white bands, its stepped and scrolled gable
    solid('M0 60V30H4V25H7V20H10V14H13V20H16V25H19V30H22V60Z', brick),
    pen('M0 34H22M0 42H22M0 50H22M4 26H19M7 21H16', white, 1.2),
    solid('M3.4 30.4 4 27 4.6 30.4ZM6.4 25.4 7 22 7.6 25.4ZM9.4 20.4 10 17 10.6 20.4ZM12.4 20.4 13 17 13.6 20.4ZM15.4 25.4 16 22 16.6 25.4ZM18.4 30.4 19 27 19.6 30.4ZM11 14 11.5 10.4 12 14Z'),
    solid(windows(3, 2.6, 36, 6.4, 3.8, 4.4) + windows(3, 2.6, 44, 6.4, 3.8, 4.4) + windows(2, 7, 28, 4.4, 2.6, 3.6) + arch(8.4, 60, 5.2, 7)),
    // the square, a lamp and its cobbles
    solid('M0 58H76V76H0Z', sand),
    pen('M0 58.4H76', ink, 1),
    pen('M60 64V54M58 54H62', ink, 1),
    disc(60, 53.2, 1.6, sun),
    pen('M4 64H24M30 66H54M8 70H40M48 72H72M20 75H50', white, 0.9),
  )
}

function deAdriaan() {
  return flat(
    skyPrint(14, 13, 8, 'M28 8H44M60 22H76M2 28H14'),
    gulls(52, 10, 0.8),
    solid('M0 52V44H8V40H16V52ZM56 52V42H64V38H70V42H76V52Z', dusk),
    // the brick mill house on the river bank
    solid('M20 56V36H52V56Z', brick),
    solid(windows(4, 23, 40, 7.4, 3.4, 4.4) + windows(3, 23, 48, 7.4, 3.4, 4.4) + box(45, 47, 4.4, 9), sand),
    pen('M20 36H52', ink, 1),
    // the eight-sided body on top, its stage and cap
    solid('M27 36 29.6 16H42.4L45 36Z'),
    pen('M33 16.6 32 36M39 16.6 40 36', dusk, 0.8),
    solid(box(34.6, 24, 2.8, 4), sand),
    pen('M18 35.4H54', ink, 1.6),
    pen('M18 35.4V38M26 35.4V38M46 35.4V38M54 35.4V38', ink, 0.8),
    solid('M28.6 16.4Q29 11.4 36 10.6Q43 11.4 43.4 16.4Z', dusk),
    pen('M28.6 16.4Q29 11.4 36 10.6Q43 11.4 43.4 16.4', ink, 0.8),
    // the four sails turning
    sail(36, 14, 0.38, 26),
    sail(36, 14, 0.38 + Math.PI / 2, 26),
    sail(36, 14, 0.38 + Math.PI, 26),
    sail(36, 14, 0.38 + (3 * Math.PI) / 2, 26),
    disc(36, 14, 1.8, ink),
    // the Spaarne and a sloop on it
    solid('M0 56H76V58H0Z'),
    water(58),
    pen('M22 61H50M26 64H46', brick, 1.3),
    solid('M50 68H70L67 71H53Z', white),
    pen('M50 68H70', ink, 0.8),
    pen('M58 68V59', ink, 0.9),
    solid('M58.6 59.4 64 66H58.6Z', sand),
    pen('M6 66H30M12 70H24M44 74H66', sun, 1.2),
  )
}

function bollenvelden() {
  // the rows of flowers run to a point on the horizon
  const vx = 38, vy = 36
  const xs = [-70, -40, -14, 8, 30, 52, 76, 102, 132, 166]
  const colors = [brick, sun, white, brick, accent, sun, brick, white, accent]
  const strip = (i) => `M${n(vx + (xs[i] - vx) * 0.02)} ${vy}L${xs[i]} 76L${xs[i + 1]} 76L${n(vx + (xs[i + 1] - vx) * 0.02)} ${vy}Z`
  return flat(
    skyPrint(58, 14, 8, 'M0 8H20M6 11H26M30 24H46'),
    gulls(20, 18, 0.8),
    // the farm and the poplars along the horizon
    solid('M0 36V32Q4 26 8 32V36ZM10 36V24Q12.4 18 14.8 24V36ZM16 36V22Q18.4 16 20.8 22V36ZM22 36V25Q24.4 19 26.8 25V36ZM62 36V30Q66 26 70 30V36ZM70 36V28Q73 24 76 28V36Z', dusk),
    solid('M44 36V30H56V36Z', white),
    solid('M42.6 30.4 46 26H54.4L57.6 30.4Z', brick),
    solid('M47 36V32.4H49.4V36Z'),
    ...colors.map((c, i) => solid(strip(i), c)),
    pen(xs.slice(1, -1).map((x) => `M${n(vx + (x - vx) * 0.02)} ${vy}L${x} 76`).join(''), accent, 1.1),
    pen(xs.slice(1, -1).map((x) => `M${n(vx + (x - vx) * 0.02)} ${vy}L${x} 76`).join(''), sky, 0.4),
    pen('M0 36H76', ink, 0.8),
    // flower heads in the near rows
    ...[[brick, 2, 70], [brick, 10, 66], [sun, 18, 72], [sun, 26, 66], [white, 34, 70], [brick, 44, 68], [accent, 50, 72], [sun, 58, 66], [sun, 62, 72], [brick, 70, 70]].map(([c, x, y]) => flat(
      solid(`M${x - 1.6} ${y}q0 2.6 1.6 2.6 1.6 0 1.6-2.6l-.8 1-.8-1.2-.8 1.2Z`, c),
      pen(`M${x} ${y + 2.6}v3`, ink, 0.6),
    )),
  )
}

function bavoPlate() {
  return [
    // the Vleeshal, its stepped and scrolled gable
    line('M4 112V70h4v-8h4v-8h4v-8h6v-6h4v6h6v8h4v8h4v8h4V112', 1.5),
    line(panes(3, 11, 76, 10, 6, 8) + panes(3, 11, 92, 10, 6, 8) + opening(20, 112, 8, 12) + 'M4 86H44M12 54H36', 1.1),
    line('M4 70V66M12 54V50M36 54V50M44 70V66M24 40V36', 1.1),
    // St Bavo: the long body under its great roof
    line('M50 112V72H194V112'),
    line(sym('M50 72 62 48H122', 122), 1.6),
    line(openings(4, 132, 106, 16, 8, 30, pointed) + openings(2, 56.5, 106, 14, 7, 30, pointed), 1.2),
    // the transept front and its great window
    line(sym('M84 112V66L105 50', 105)),
    line(pointed(94, 104, 22, 42) + 'M105 104V66M94 84H116', 1.3),
    // the slender wooden lantern on the crossing, standing on the ridge
    line(sym('M96 48V30M94 30H105', 105), 1.5),
    line(sym('M98 30V18M97 18H105', 105), 1.4),
    line(sym('M100 18V10M99 10H105M100 10Q100 4 105 2.5V0.6', 105), 1.3),
    line(pointed(99.5, 45, 4, 12) + pointed(106.5, 45, 4, 12) + pointed(101, 28, 3, 8) + pointed(106, 28, 3, 8) + pointed(103.5, 16.5, 3, 5), 1.05),
    line('M2 112H198', 1.6),
    line('M24 120H176M56 126H144', 1.2),
  ]
}

// ============================================================================
// Delft • the Nieuwe Kerk over a canal, the Oostpoort, a jar of Delft blue.
// ============================================================================
function nieuweKerk() {
  return flat(
    skyPrint(60, 14, 8, 'M0 10H18M6 13H24M46 28H76'),
    gulls(8, 22, 0.8),
    solid('M0 50V40H6V36H12V50ZM66 50V40H72V36H76V50Z', dusk),
    // the nave behind the tower
    solid('M38 50V34H62V50Z', brick),
    solid('M38 34 42 27H58L62 34Z'),
    solid(arcade(3, 44, 48, 6, 3, 10, lancet)),
    // the tower: brick foot, stone stages, the slender spire
    solid(box(26, 30, 14, 20), brick),
    solid(box(27, 20, 12, 10), sand),
    solid(box(28.6, 12, 8.8, 8), sand),
    solid('M38 20H39V30H38ZM36.4 12H37.4V20H36.4ZM37 30H40V50H37Z', white),
    solid('M29.2 12.4 33 -1 36.8 12.4Z'),
    solid('M25.6 30.4 26.8 26 28 30.4ZM38 30.4 39.2 26 40.4 30.4ZM26.6 20.4 27.6 16.4 28.6 20.4ZM37.4 20.4 38.4 16.4 39.4 20.4Z'),
    pen('M25 30H41M26.4 20H39.6M28.2 12H37.8', ink, 1),
    disc(33, 25, 2.6, white),
    pen(circle(33, 25, 2.6) + 'M33 23.2V25H34.4', ink, 0.7),
    solid(lancet(29.6, 41, 2.4, 8) + lancet(34, 41, 2.4, 8) + arcade(2, 30.2, 18.6, 3.6, 2, 5, lancet)),
    // the canal houses, a lime tree, the brick bridge and the water
    house(-1, 13, 26, 'step', sand, ink, 52),
    house(12, 13, 30, 'bell', white, ink, 52),
    house(62, 15, 28, 'spout', sand, ink, 52),
    tree(54, 52, 4.6),
    solid('M0 50H76V53H0Z'),
    water(53),
    solid('M14 76V62Q14 56 20 56H56Q62 56 62 62V76H54Q54 64 38 64Q22 64 22 76Z', brick),
    pen('M14 56H62', ink, 1.2),
    pen('M14 53.6H62M18 53.6V56M26 53.6V56M34 53.6V56M42 53.6V56M50 53.6V56M58 53.6V56', ink, 0.8),
    pen('M24 75Q24 65.6 38 65.6Q52 65.6 52 75', sand, 1),
    pen('M30 70H46M33 73H43', sun, 1.2),
    pen('M2 60H10M4 64H12M66 60H74M64 64H72', white, 0.9),
  )
}

function oostpoort() {
  const tower = (x) => flat(
    solid(box(x, 22, 10, 32), brick),
    solid(box(x + 7, 22, 3, 32), dusk),
    solid(box(x, 22, 2, 32), white),
    pen(`M${x} 22H${x + 10}`, ink, 1),
    solid(`M${x - 0.6} 22.4 ${x + 5} 2 ${x + 10.6} 22.4Z`),
    pen(`M${x + 1.6} 16H${x + 8.4}`, white, 0.6),
    solid(box(x + 4.2, 28, 1.6, 4) + box(x + 4.2, 38, 1.6, 4)),
  )
  return flat(
    skyPrint(64, 13, 7, 'M0 8H16M20 14H34M48 28H76'),
    gulls(38, 8, 0.75),
    solid('M0 54V40Q6 34 12 38Q16 32 22 36V54ZM54 54V38Q60 32 66 36Q72 34 76 38V54Z', accent),
    // the gate between its two towers
    solid('M24 54V30H46V54Z', brick),
    solid('M24 30.4 35 18 46 30.4Z'),
    solid('M33.6 18V12H36.4V18Z', white),
    solid('M33.2 12.4 35 7 36.8 12.4Z'),
    solid(arch(30, 54, 10, 12)),
    solid(windows(2, 28, 34, 11, 3, 4), sand),
    tower(16),
    tower(44),
    // the white drawbridge beside it
    solid('M54 52H76V55H54Z', white),
    pen('M54 52H76M54 55H76', ink, 0.8),
    pen('M60 52V36M66 52V36M58 36H68', white, 1.6),
    pen('M59 37 76 42M59 39 76 44', white, 1),
    pen('M60 52V36M66 52V36', ink, 0.4),
    // the canal and the gate mirrored in it
    solid('M0 54H76V56H0Z'),
    water(56),
    pen('M18 60H54M20 63H30M42 63H52M22 66H26M46 66H50', brick, 1.4),
    pen('M30 60V58M40 60V58', ink, 1),
    pen('M8 70H30M40 72H66M56 62H70', sun, 1.2),
  )
}

function delftsBlauw() {
  const corner = (x, y, sx, sy) => place(x, y, solid('M0 0h3.6Q2 1.4 1.4 3.6Q0.6 2 0 0Z', accent), sx, sy)
  const tile = (x, y) => flat(
    solid(box(x + 0.4, y + 0.4, 18.2, 18.2), white),
    corner(x + 0.4, y + 0.4, 1, 1), corner(x + 18.6, y + 0.4, -1, 1), corner(x + 0.4, y + 18.6, 1, -1), corner(x + 18.6, y + 18.6, -1, -1),
  )
  return flat(
    solid('M0 0H76V76H0Z', sky),
    ...[0, 19, 38, 57].flatMap((x) => [0, 19, 38].map((y) => tile(x, y))),
    // little scenes painted on the tiles round the jar
    pen('M5 13q2-2 4 0 2-2 4 0M6.4 9.6 9.6 6.4 13 9.6V13H6.4Z', accent, 0.7),
    pen('M62 13V6M60 13H66M62 8 65.4 6.4M62 8 58.6 6.4M62 8 64 11.4M62 8 60 11.4', accent, 0.7),
    pen('M4 32h12M6 29q4-4 8 0M10 29V25.6', accent, 0.7),
    pen('M62 28q2-3 4 0 2-3 4 0M64 32H72M66 32v-4', accent, 0.7),
    // the ginger jar and its lid
    solid('M24 68Q15 58 19 44Q22 35 29 33H47Q54 35 57 44Q61 58 52 68Z', white),
    pen('M24 68Q15 58 19 44Q22 35 29 33H47Q54 35 57 44Q61 58 52 68Z', ink, 0.9),
    solid('M29 33Q29 26 38 25Q47 26 47 33Z', white),
    pen('M29 33Q29 26 38 25Q47 26 47 33Z', ink, 0.9),
    disc(38, 24, 2, accent),
    pen('M30 30.4Q38 28 46 30.4M21.6 40.4Q38 36.6 54.4 40.4M21 62Q38 66 55 62', accent, 1.2),
    // its painted flowers and leaves
    solid(circle(30, 50, 4.4) + circle(46, 48, 3.6) + circle(39, 57, 3), accent),
    solid(circle(30, 50, 1.6) + circle(46, 48, 1.3) + circle(39, 57, 1.1), white),
    pen('M30 54.4Q33 60 39 60M46 51.6Q45 56 41 57M30 45.6Q34 42 40 44Q44 45 46 44.4', accent, 0.8),
    solid('M34 44q3-3 6-1-3 3-6 1ZM24 56q2-3 5-2-2 3-5 2ZM50 56q-2-3-5-2 2 3 5 2ZM42 52q2-2 4-1-2 2-4 1Z', dusk),
    // the shelf it stands on
    solid('M0 66H76V76H0Z', brick),
    solid('M0 66H76V68H0Z', ink),
    pen('M4 72H30M40 73H72', sand, 0.9),
    solid('M22 67V66H54V67Z'),
  )
}

function oostpoortPlate() {
  const tower = (x) => [
    line(`M${x - 10} 104V48H${x + 10}V104M${x - 6} 48V104M${x + 6} 48V104`, 1.6),
    line(`M${x - 12} 48L${x} 6L${x + 12} 48ZM${x - 7} 30H${x + 7}M${x} 6V2`, 1.5),
    line(`M${x - 1.5} 62v8M${x - 1.5} 80v8M${x + 1.5} 62v8M${x + 1.5} 80v8`, 1.1),
  ]
  return [
    // the gate between its towers, the little turret on its roof
    line('M78 104V60H122V104'),
    line('M76 60 100 38 124 60', 1.6),
    line('M96 44V32H104V44M95 32 100 22 105 32M100 22V18', 1.3),
    line(opening(90, 104, 20, 28) + 'M88 68h6v8h-6ZM106 68h6v8h-6Z', 1.3),
    ...tower(68),
    ...tower(132),
    // the inner gate house to the left
    line(sym('M6 104V70H31M4 70 12 58H31', 31), 1.5),
    line(panes(4, 11.5, 78, 11, 6, 8) + panes(4, 11.5, 90, 11, 6, 8), 1.05),
    // the trees of the park along the Kolk
    plateTree(164, 104, 34, 10),
    plateTree(186, 104, 28, 8),
    // the canal and its reflections
    line('M2 104H198', 1.6),
    river(110),
    line('M84 116H116M88 122H112', 1.1),
  ]
}

// ============================================================================
// Leiden • mill De Valk over the Singel, the Korenbeurs bridge on the Nieuwe Rijn, the Burcht on its mound.
// ============================================================================
function deValk() {
  return flat(
    skyPrint(62, 12, 7, 'M0 8H18M6 11H24M48 28H76'),
    gulls(6, 22, 0.8),
    solid('M0 56V46H8V42H14V56ZM58 56V44Q64 38 70 42Q74 40 76 44V56Z', dusk),
    // the tall brick body tapering to its cap, white-framed windows
    solid('M24 58 30 16H46L52 58Z', brick),
    solid('M43.4 16H46L52 58H48.4Z', dusk),
    pen('M24 58 30 16M52 58 46 16', ink, 0.9),
    solid(box(35.6, 22, 4.8, 5) + box(34.6, 44, 6.8, 6) + box(32, 50, 4, 8), white),
    solid(box(36.6, 23, 2.8, 3) + box(35.6, 45, 4.8, 4), sky),
    solid(box(32.8, 51, 2.4, 7)),
    // the stage round it on its struts
    solid('M14 37H62V39H14Z'),
    pen('M14 33.4H62M14 37V33.4M24 37V33.4M52 37V33.4M62 37V33.4', ink, 0.8),
    pen('M16 39 26 46M60 39 50 46', ink, 1),
    // the thatched cap
    solid('M29 16.4Q29.6 10 38 9Q46.4 10 47 16.4Z', dusk),
    pen('M29 16.4Q29.6 10 38 9Q46.4 10 47 16.4', ink, 0.8),
    // the sails in an X
    sail(38, 13, Math.PI / 4, 27),
    sail(38, 13, (3 * Math.PI) / 4, 27),
    sail(38, 13, (5 * Math.PI) / 4, 27),
    sail(38, 13, (7 * Math.PI) / 4, 27),
    disc(38, 13, 1.8, ink),
    // the bastion, the Singel and a willow
    solid('M0 56H76V60H0Z', accent),
    pen('M0 56H76', ink, 1),
    water(60),
    pen('M27 63H49M30 66H46M33 69H43', brick, 1.4),
    pen('M6 66H20M56 64H72M60 70H70', sun, 1.2),
  )
}

function korenbeurs() {
  return flat(
    skyPrint(14, 12, 7, 'M28 8H46M34 11H52M58 24H76'),
    gulls(46, 8, 0.75),
    // the houses along the Nieuwe Rijn
    house(-1, 13, 14, 'step', sand, ink, 48),
    house(12, 12, 18, 'bell', brick, white, 48),
    house(24, 14, 12, 'flat', white, ink, 48),
    house(38, 12, 16, 'spout', brick, white, 48),
    house(50, 13, 20, 'step', white, ink, 48),
    house(63, 14, 15, 'bell', sand, ink, 48),
    // the roofed gallery on the bridge: its roof, cornice, the shade inside and the columns
    solid(box(10, 35, 56, 11), dusk),
    solid('M10 31 16 26H60L66 31Z'),
    solid('M10 31H66V35H10Z', white),
    pen('M10 31H66M10 35H66', ink, 0.8),
    solid(row(10, 12.4, 5.6, (x) => box(x, 35, 2.2, 11)), white),
    pen(row(10, 12.4, 5.6, (x) => `M${x} 35V46M${n(x + 2.2)} 35V46`), ink, 0.5),
    // the stone bridge and its arch over the water
    solid('M0 46H76V50H0Z', ink),
    solid('M6 46H70V58H6Z', sand),
    pen('M6 46H70', ink, 1),
    solid(arch(20, 58, 36, 10), accent),
    pen('M6 49H70', white, 0.7),
    water(58),
    pen('M0 50H6M70 50H76', ink, 1.6),
    // a sloop passing under it, the reflections
    solid('M30 64H50L47 67H33Z', brick),
    solid('M34 64V62H42V64Z', white),
    pen('M8 62H20M58 62H70M12 66H24M54 68H68M26 72H52', sun, 1.2),
  )
}

function burcht() {
  return flat(
    skyPrint(62, 13, 7, 'M0 9H16M6 12H22M40 26H52'),
    gulls(30, 8, 0.75),
    // the Hooglandse Kerk behind
    solid('M0 52V30H16V52ZM2 30V22H12V30ZM2.6 22 7 14 11.4 22Z', dusk),
    solid('M58 52V36H76V52Z', dusk),
    // the mound and its trees inside the ring wall
    solid('M6 64Q10 44 24 40H52Q66 44 70 64Z', accent),
    solid('M24 30Q24 18 32 20Q36 12 42 18Q50 16 52 26V32H24Z', dusk),
    pen('M30 30V24M38 30V20M46 30V24', ink, 0.8),
    // the round shell keep, its merlons and wall walk
    solid('M20 42V30Q38 34 56 30V42Q38 46 20 42Z', sand),
    solid(repeat(7, (i) => box(n(20.6 + i * 5.2), n(27.6 + Math.abs(i - 3) * -0.4 + 1.2), 3, 2.6)), sand),
    pen('M20 30Q38 34 56 30', ink, 0.8),
    pen('M20 42Q38 46 56 42', ink, 1),
    pen('M50 32V42.6', dusk, 1.8),
    solid(arch(35.6, 44.6, 4.8, 6)),
    // the steps up the mound from the lion gate
    solid('M34 46H42L46 64H30Z', sand),
    pen('M33.6 48H42.4M33 51H43M32.4 54H43.6M31.8 57H44.2M31.2 60H44.8M30.6 63H45.4', dusk, 0.7),
    solid('M26 74V60H50V74Z', white),
    solid('M24 60.4H52V58H24Z', ink),
    solid(arch(33, 74, 10, 10)),
    solid('M30 58 38 54 46 58Z', sand),
    pen('M30 58 38 54 46 58', ink, 0.8),
    pen('M26 66H33M43 66H50', dusk, 0.7),
    // the lane
    solid('M0 74H76V76H0Z', ink),
    pen('M0 64H24M52 64H76', ink, 0.8),
    pen('M4 69H20M56 69H72', sand, 0.9),
  )
}

function valkPlate() {
  // the hub on the mill's axis x = 100; the sails stand in a calm X
  const hub = [100, 36], L = 38
  const rot = (a, pts) => pts.map(([x, y]) => [n(hub[0] + x * Math.cos(a) - y * Math.sin(a)), n(hub[1] + x * Math.sin(a) + y * Math.cos(a))])
  const sailLines = (a) => {
    const frame = rot(a, [[1.5, -7], [8.5, -7], [8.5, -L], [1.5, -L]])
    const whip = rot(a, [[0, 0], [0, -L - 2]])
    const bars = Array.from({ length: 7 }, (_, i) => rot(a, [[1.5, -11.2 - i * 4.2], [8.5, -11.2 - i * 4.2]]))
    return [
      line(`M${whip[0].join(' ')}L${whip[1].join(' ')}`, 1.6),
      line(`M${frame.map((p) => p.join(' ')).join('L')}Z`, 1.2),
      line(bars.map(([p, q]) => `M${p.join(' ')}L${q.join(' ')}`).join(''), 0.95),
    ]
  }
  return [
    // the tall tapering body, broken by the stage that runs round it
    line(sym('M80 110 83.8 85M84.5 80 90 44H100', 100)),
    line(sym('M93 44 89.2 80', 100), 1.05),
    line(opening(94, 110, 12, 16) + 'M97 52h6v9h-6ZM86 98h6v8h-6ZM108 98h6v8h-6Z', 1.15),
    // the stage on its struts, its rail
    line(sym('M60 80H100M60 85H100M60 80V85M60 80V73H100M72 80V73M64 85 82 97', 100), 1.3),
    // the cap
    line(sym('M88 44Q89 31 100 28.5', 100)),
    // the four sails and the hub
    ...[1, 3, 5, 7].flatMap((k) => sailLines((k * Math.PI) / 4)),
    line(circle(hub[0], hub[1], 3), 1.4),
    // the bastion, its trees and the Singel
    line('M2 110H198', 1.6),
    plateTree(18, 110),
    plateTree(182, 110),
    river(116),
  ]
}

// ============================================================================
// Brussels • the Hôtel de Ville and the guild houses, the Mont des Arts garden, the Galeries Saint-Hubert.
// ============================================================================
function grandPlace() {
  const guild = (x, w, top, c) => flat(
    solid(`M${x} 60V${top + 8}Q${x} ${top + 4} ${n(x + w * 0.25)} ${top + 3}Q${n(x + w * 0.3)} ${top} ${n(x + w / 2)} ${top - 1}Q${n(x + w * 0.7)} ${top} ${n(x + w * 0.75)} ${top + 3}Q${x + w} ${top + 4} ${x + w} ${top + 8}V60Z`, c),
    pen(`M${x} ${top + 8}Q${x} ${top + 4} ${n(x + w * 0.25)} ${top + 3}Q${n(x + w * 0.3)} ${top} ${n(x + w / 2)} ${top - 1}Q${n(x + w * 0.7)} ${top} ${n(x + w * 0.75)} ${top + 3}Q${x + w} ${top + 4} ${x + w} ${top + 8}`, ink, 0.8),
    solid(`M${n(x + w / 2 - 1)} ${top - 1}l1-3.4 1 3.4Z`, sun),
    disc(n(x + w / 2), top + 4, 1.4, sun),
    solid(repeat(4, (j) => windows(2, n(x + w * 0.18), top + 9 + j * 7, n(w * 0.38), n(w * 0.26), 4.4)), ink),
    pen(repeat(3, (j) => `M${x} ${top + 15 + j * 7}H${x + w}`), sun, 0.7),
  )
  return flat(
    skyPrint(64, 11, 6, 'M0 9H14M30 6H44M50 24H76'),
    gulls(44, 14, 0.75),
    // the town hall: its roof, two rows of windows and the arcade
    solid('M0 30 4 22H44L48 30Z'),
    solid('M8 26 10 23 12 26ZM32 26 34 23 36 26Z', sand),
    solid('M0 60V30H48V60Z', sand),
    pen('M0 30H48M0 42H48M0 50H48', ink, 0.8),
    solid(arcade(8, 1.4, 41, 6, 2.6, 7, lancet) + arcade(8, 1.4, 49, 6, 2.6, 6, lancet) + arcade(8, 0.8, 60, 6, 4.2, 8.4, lancet)),
    // the tower: its square shaft and the openwork spire with St Michael
    solid(box(19, 18, 10, 42), sand),
    solid(box(26.6, 18, 2.4, 42), white),
    solid(box(20, 11, 8, 7), sand),
    solid(box(21, 6, 6, 5), sand),
    solid('M21.4 6.4 24 0.6 26.6 6.4Z', sand),
    pen('M19 18H29M20 11H28M21 6H27M19 30H29', ink, 0.9),
    pen('M21.4 6.4 24 0.6 26.6 6.4', ink, 0.7),
    solid(lancet(21.6, 17, 1.6, 4.6) + lancet(24.8, 17, 1.6, 4.6) + lancet(22.2, 10.4, 1.2, 3.6) + lancet(24.6, 10.4, 1.2, 3.6) + lancet(21.4, 28, 2, 7) + lancet(24.6, 28, 2, 7) + lancet(21.4, 60, 5.2, 9)),
    solid('M18.4 18.4 19.2 14.6 20 18.4ZM28 18.4 28.8 14.6 29.6 18.4ZM19.6 11.4 20.2 8.4 20.8 11.4ZM27.2 11.4 27.8 8.4 28.4 11.4Z'),
    pen('M24 0.6V-1.6', sun, 1.2),
    // the guild houses, their gables gilded
    guild(48, 10, 14, brick),
    guild(58, 9, 20, white),
    guild(67, 10, 12, ink),
    // the cobbled square
    solid('M0 60H76V76H0Z', ink),
    solid('M0 62H76V76H0Z', sand),
    pen('M2 66H30M38 66H74M8 70H60M14 74H46M52 74H70', white, 0.9),
  )
}

function montDesArts() {
  // the garden stepping down the hill, the old town and the Town Hall spire beyond
  const vx = 38
  const path = (y) => { const t = (y - 44) / 32; return [n(vx - 4 - 10 * t), n(vx + 4 + 10 * t)] }
  const bed = (y0, y1, side) => {
    const [a0, b0] = path(y0), [a1, b1] = path(y1)
    const edge0 = n(13 - (y0 - 44) * 0.4), edge1 = n(13 - (y1 - 44) * 0.4)
    return side < 0
      ? `M${edge0} ${y0}H${n(a0 - 2)}L${n(a1 - 2)} ${y1}H${edge1}Z`
      : `M${n(b0 + 2)} ${y0}H${n(76 - edge0)}L${n(76 - edge1)} ${y1}H${n(b1 + 2)}Z`
  }
  const lamp = (x, y, h) => flat(pen(`M${x} ${y}V${n(y - h)}`, ink, 0.9), disc(x, n(y - h - 1), 1.3, white), pen(circle(x, n(y - h - 1), 1.3), ink, 0.5))
  return flat(
    skyPrint(60, 12, 7, 'M0 8H18M6 11H24M42 22H56'),
    gulls(42, 8, 0.75),
    // the Town Hall spire over the roofs of the lower town
    solid('M0 40V32L6 28 12 32V40ZM34 40V30H40V26H46V40ZM46 40V32L52 27 58 32V40ZM58 40V31H66V40Z', dusk),
    solid('M18 40V22H24V40ZM18.6 22V15H23.4V22ZM19.4 15V10.4H22.6V15ZM19.8 10.6 21 4 22.2 10.6Z', dusk),
    pen('M21 4V1.6', dusk, 0.8),
    solid('M24 40V30L28 26 32 30V40ZM12 40V34H18V40Z', dusk),
    pen('M0 40H76', ink, 0.8),
    // the two halls framing the garden
    solid('M0 76V26H11V76ZM65 76V26H76V76Z', sand),
    solid('M0 26H11V28.4H0ZM65 26H76V28.4H65Z'),
    solid(repeat(5, (j) => windows(2, 2, 32 + j * 9, 4.6, 2.2, 5.4) + windows(2, 67.4, 32 + j * 9, 4.6, 2.2, 5.4))),
    pen('M11 26V76M65 26V76', white, 0.9),
    // the gravel terraces, lawns edged with clipped box, topiary at their corners
    solid('M11 40H65V76H11Z', sand),
    pen('M11 51.4H65M11 61.6H65', white, 0.8),
    ...[[44, 50], [53, 60], [63, 69]].flatMap(([y0, y1]) => [solid(bed(y0, y1, -1), accent), solid(bed(y0, y1, 1), accent)]),
    ...[[44, 50], [53, 60], [63, 69]].flatMap(([y0, y1]) => [pen(bed(y0, y1, -1), ink, 1.1), pen(bed(y0, y1, 1), ink, 1.1)]),
    ...[[44, 50], [53, 60], [63, 69]].map(([y0, y1]) => {
      const r = n(0.9 + (y1 - 44) * 0.04)
      return solid(circle(n(13 - (y1 - 44) * 0.4 + 1), y1 - r, r) + circle(n(63 + (y1 - 44) * 0.4 - 1), y1 - r, r) + circle(n(path(y1)[0] - 3), y1 - r, r) + circle(n(path(y1)[1] + 3), y1 - r, r))
    }),
    pen(`M${path(40)[0]} 40L${path(76)[0]} 76M${path(40)[1]} 40L${path(76)[1]} 76`, white, 0.8),
    // the basins and fountain jets on the axis
    solid(`M${n(vx - 5)} 47H${n(vx + 5)}V49.4H${n(vx - 5)}ZM${n(vx - 7.4)} 57H${n(vx + 7.4)}V60.4H${n(vx - 7.4)}Z`, sky),
    pen(`M${n(vx - 5)} 47H${n(vx + 5)}V49.4H${n(vx - 5)}ZM${n(vx - 7.4)} 57H${n(vx + 7.4)}V60.4H${n(vx - 7.4)}Z`, ink, 0.6),
    pen(`M${vx} 47V43M${vx - 2} 47Q${vx - 2} 44.6 ${vx} 43M${vx + 2} 47Q${vx + 2} 44.6 ${vx} 43M${vx} 57V51.4M${vx - 3} 57Q${vx - 3} 53.6 ${vx} 51.4M${vx + 3} 57Q${vx + 3} 53.6 ${vx} 51.4`, white, 0.8),
    // the steps at the foot of the hill and the lamps beside them
    solid('M11 70H65V76H11Z', sand),
    pen('M11 70H65M11 72.4H65M11 74.6H65', white, 0.7),
    pen('M11 70H65', ink, 0.8),
    lamp(20, 70, 9),
    lamp(56, 70, 9),
    lamp(path(52)[0], 52, 5),
    lamp(path(52)[1], 52, 5),
  )
}

function galeries() {
  // down the glazed arcade to its far end: vanishing point (38, 40)
  const vx = 38, vy = 40
  const P = (s, x, y) => [n(vx + (x - vx) * s), n(vy + (y - vy) * s)]
  const steps = [1, 0.74, 0.55, 0.41, 0.31]
  const wallL = `M0 22L${P(0.22, 0, 22).join(' ')}L${P(0.22, 0, 76).join(' ')}L0 76Z`
  const wallR = `M76 22L${P(0.22, 76, 22).join(' ')}L${P(0.22, 76, 76).join(' ')}L76 76Z`
  const rib = (s) => { const a = P(s, 0, 22), b = P(s, 76, 22), c = P(s, 38, -16); return `M${a.join(' ')}Q${c.join(' ')} ${b.join(' ')}` }
  const bay = (s0, s1, side) => {
    const x = side < 0 ? 0 : 76
    const q = (s, y) => P(s, x, y)
    const shop = [q(s0, 70), q(s0, 54), q(s1, 54), q(s1, 70)]
    const upper = [q(s0, 46), q(s0, 32), q(s1, 32), q(s1, 46)]
    const inset = (pts, f) => { const [a, b, c, d] = pts; const lerp = (p, r, t) => [n(p[0] + (r[0] - p[0]) * t), n(p[1] + (r[1] - p[1]) * t)]; return [lerp(a, d, f), lerp(b, c, f), lerp(c, b, f), lerp(d, a, f)] }
    const poly = (pts) => `M${pts.map((p) => p.join(' ')).join('L')}Z`
    return flat(solid(poly(inset(shop, 0.16)), sun), solid(poly(inset(upper, 0.24)), ink), pen(poly(inset(shop, 0.16)), ink, n(0.7 * s0 + 0.2)))
  }
  return flat(
    // the glass vault and its iron ribs
    solid('M0 0H76V40H0Z', sky),
    pen(repeat(7, (i) => `M${n(-20 + i * 19.3)} -4L${vx} ${vy - 14}`), white, 0.8),
    ...steps.map((s) => pen(rib(s), ink, n(1.4 * s + 0.3))),
    // the two shop fronts running away, the far end arch
    solid(wallL, sand),
    solid(wallR, sand),
    ...steps.slice(0, -1).flatMap((s, i) => [bay(s, steps[i + 1], -1), bay(s, steps[i + 1], 1)]),
    ...steps.map((s) => pen(`M${P(s, 0, 22).join(' ')}L${P(s, 0, 76).join(' ')}M${P(s, 76, 22).join(' ')}L${P(s, 76, 76).join(' ')}`, white, n(2.2 * s))),
    pen(`M0 22L${P(0.22, 0, 22).join(' ')}M76 22L${P(0.22, 76, 22).join(' ')}M0 50L${P(0.22, 0, 50).join(' ')}M76 50L${P(0.22, 76, 50).join(' ')}`, ink, 0.9),
    solid(`M${P(0.22, 0, 76).join(' ')}V${P(0.22, 0, 22)[1]}Q${vx} ${n(vy - 16)} ${P(0.22, 76, 22).join(' ')}V${P(0.22, 76, 76)[1]}Z`, white),
    solid(arch(n(vx - 4.6), n(vy + 7.6), 9.2, 13), accent),
    disc(vx, n(vy - 1.6), 1.6, sun),
    // the patterned floor
    solid(`M0 76L${P(0.22, 0, 76).join(' ')}L${P(0.22, 76, 76).join(' ')}L76 76Z`, white),
    pen(`M${P(0.22, 0, 76).join(' ')}L0 76M${P(0.22, 76, 76).join(' ')}L76 76` + [0.31, 0.41, 0.55, 0.74].map((s) => `M${P(s, 0, 76).join(' ')}L${P(s, 76, 76).join(' ')}`).join('') + `M${vx} ${P(0.22, 0, 76)[1]}V76`, sand, 0.9),
    pen('M30 76 36 47M46 76 40 47', brick, 0.8),
    // passers-by
    ...[[24, 72, 1], [50, 66, 0.8], [33, 56, 0.55]].map(([x, y, s]) => place(x, y, flat(solid('M-1.6 0V-6Q-1.6-8 0-8Q1.6-8 1.6-6V0Z'), disc(0, -9.6, 1.3, ink)), s)),
  )
}

function hotelDeVillePlate() {
  // the wings mirror each other about the tower on x = 100
  return [
    // the long front, its roof and dormers
    line(sym('M8 112V72H100M8 72 16 56H100')),
    line(sym(row(4, 25, 16, (x) => `M${x} 68l3-6 3 6`)), 1.05),
    // the arcade on the ground floor, two rows of windows over it
    line(sym(openings(7, 11.7, 112, 11, 6.6, 14, pointed)), 1.2),
    line(sym(openings(7, 12.3, 94, 11, 5.4, 12, pointed) + 'M8 82H88M8 98H88'), 1.05),
    // the tower: square shaft, three openwork stages, the spire and St Michael
    line(sym('M88 112V44H100M86 44H100')),
    line(pointed(94, 112, 12, 20) + pointed(93, 76, 5, 16) + pointed(102, 76, 5, 16) + pointed(94, 56, 4, 10) + pointed(102, 56, 4, 10), 1.2),
    line(sym('M90 44V32H100M89 32H100'), 1.5),
    line(sym('M93 32V22H100M92 22H100'), 1.4),
    line(sym('M96 22V14H100M95 14H100'), 1.3),
    line(sym('M96 14 100 5'), 1.3),
    line(openings(3, 93, 42, 5.5, 3, 8, pointed) + openings(2, 96, 30, 5, 3, 7, pointed) + 'M100 18v3', 1.05),
    line(sym('M88 44V38L89.5 34 91 38V44M92.5 32V27.5L93.6 24.5 94.7 27.5V32'), 1.05),
    line('M100 5V0.8M98.8 2.6 100 1.4 101.2 2.6 100 3.8Z', 1.05),
    line('M2 112H198', 1.6),
    line('M24 120H176M56 126H144', 1.2),
  ]
}

// ============================================================================
// Antwerp • the cathedral spire over the guild houses, Het Steen on the Scheldt, Antwerpen-Centraal.
// ============================================================================
function kathedraal() {
  const guild = (x, w, top, c, frame) => flat(
    house(x, w, top, 'step', c, frame, 64),
    solid(`M${n(x + w / 2 - 1.2)} ${top + 0.4}h2.4l-1.2-3.4Z`, sun),
  )
  return flat(
    skyPrint(62, 13, 7, 'M0 9H16M6 12H22M46 28H76'),
    gulls(50, 20, 0.8),
    // the nave and the stub of the south tower
    solid('M38 60V36H62V60Z', sand),
    solid('M38 36 41 30H60L62 36Z'),
    solid('M50 60V24H62V60Z', white),
    solid('M50 24.4Q50 18 56 16.4Q62 18 62 24.4Z', accent),
    solid('M55 16.4V13H57V16.4ZM55.4 13 56 10 56.6 13Z'),
    solid(lancet(52.6, 40, 2.4, 9) + lancet(56.8, 40, 2.4, 9)),
    pen('M50 24H62M50 32H62', ink, 0.8),
    // the north tower: stage on stage of stone lace to its needle
    solid(box(26, 30, 14, 30), white),
    solid(box(27, 20, 12, 10), white),
    solid(box(28.6, 12, 8.8, 8), white),
    solid(box(30.2, 6, 5.6, 6), white),
    solid('M30.6 6.4 33 -1 35.4 6.4Z', white),
    pen('M26 30V60M40 30V60M27 20V30M39 20V30M28.6 12V20M37.4 12V20M30.2 6V12M35.8 6V12M30.6 6.4 33 -1 35.4 6.4', ink, 0.8),
    pen('M25.4 30H40.6M26.4 20H39.6M28 12H38M29.6 6H36.4', ink, 1),
    solid(lancet(28.4, 28.6, 2, 7) + lancet(31.6, 28.6, 2, 7) + lancet(34.4, 28.6, 2, 7) + lancet(29.8, 18.8, 1.6, 6) + lancet(32.2, 18.8, 1.6, 6) + lancet(34.6, 18.8, 1.6, 6) + lancet(31, 11, 1.2, 4) + lancet(33.8, 11, 1.2, 4)),
    disc(33, 39, 2.6, sun),
    pen(circle(33, 39, 2.6) + 'M33 37.2V39H34.4', ink, 0.7),
    solid(lancet(29.6, 56, 6.8, 13)),
    solid('M25.4 30.4 26.4 25.6 27.4 30.4ZM38.6 30.4 39.6 25.6 40.6 30.4ZM26.4 20.4 27.2 16.4 28 20.4ZM38 20.4 38.8 16.4 39.6 20.4ZM28 12.4 28.6 9.4 29.2 12.4ZM36.8 12.4 37.4 9.4 38 12.4Z'),
    // the guild houses of the Grote Markt in front, gold on their gables
    guild(-1, 12, 30, brick, white),
    guild(11, 11, 36, sand, ink),
    guild(54, 11, 34, brick, white),
    guild(65, 12, 28, white, ink),
    // the square
    solid('M0 64H76V76H0Z', sand),
    pen('M0 64H76', ink, 1),
    pen('M4 68H28M36 68H70M10 72H50M58 72H72', white, 0.9),
  )
}

function hetSteen() {
  return flat(
    skyPrint(60, 13, 7, 'M0 8H20M6 11H26M40 26H52'),
    gulls(30, 8, 0.75),
    solid('M58 50V40H64V36H70V40H76V50Z', dusk),
    // the castle: the keep, the gatehouse between its round turrets
    solid('M30 50V18H48V50Z', sand),
    solid('M29 18.4 39 6 49 18.4Z'),
    solid('M44 18H48V50H44Z', white),
    solid(windows(2, 33, 24, 6, 2.6, 4) + windows(2, 33, 34, 6, 2.6, 4)),
    pen('M30 29H48M30 40H48', dusk, 0.7),
    solid('M8 54V32H30V54Z', sand),
    solid('M6 32.4H32V30H6Z', ink),
    solid(repeat(5, (i) => box(7 + i * 5, 27.4, 3, 2.8)), sand),
    solid(arch(14.4, 54, 9.2, 14)),
    solid('M15.8 54V44.6Q15.8 41.4 19 41.4Q22.2 41.4 22.2 44.6V54Z', accent),
    ...[6, 30].map((x) => flat(
      solid(box(x - 4, 30, 8, 24), sand),
      solid(box(x + 1.6, 30, 2.4, 24), white),
      solid(`M${x - 4.8} 30.4 ${x} 18 ${x + 4.8} 30.4Z`),
      solid(box(x - 0.8, 36, 1.6, 4) + box(x - 0.8, 44, 1.6, 4)),
    )),
    // the river wall and the quay
    solid('M0 54H76V58H0Z', ink),
    solid('M48 54V44H76V54Z', sand),
    pen('M48 44H76M48 49H76', dusk, 0.7),
    solid(repeat(5, (i) => box(50 + i * 5.4, 46, 2.4, 2.4))),
    water(58),
    // a tug on the Scheldt
    solid('M38 66H64L61 70H41Z'),
    solid('M44 66V61H54V66Z', white),
    solid('M48 61V57H51V61Z', brick),
    solid(windows(2, 45.6, 62.4, 3.4, 2, 1.8)),
    pen('M4 62H24M10 66H30M8 72H28M42 73H62', sun, 1.2),
    pen('M30 60H40M34 63H38', sand, 1.1),
  )
}

function centraal() {
  return flat(
    skyPrint(14, 12, 7, 'M28 8H46M34 11H52M60 24H76'),
    gulls(60, 8, 0.75),
    // the iron train shed behind
    solid('M0 40Q0 22 20 22H56Q76 22 76 40Z', dusk),
    pen('M4 40Q4 26 20 26H56Q72 26 72 40M10 40Q10 30 22 30H54Q66 30 66 40', sky, 0.7),
    // the great dome, its ribs and lantern
    solid('M24 30Q24 12 38 11Q52 12 52 30Z', accent),
    pen('M31 30Q31 16 38 12M45 30Q45 16 38 12M38 12V30', sun, 0.8),
    solid('M35.6 11V6H40.4V11Z', sand),
    solid('M35.4 6.2Q35.4 3.4 38 2.6Q40.6 3.4 40.6 6.2Z', accent),
    pen('M38 2.6V0', ink, 0.9),
    solid(windows(2, 36.4, 7.2, 2, 1, 2.4)),
    // the stone front: the great arched window between two clock towers
    solid('M14 64V30H62V64Z', sand),
    solid('M23 30H53V32H23Z'),
    solid(arch(24, 52, 28, 22), sky),
    pen(arch(24, 52, 28, 22).replace(/Z$/, '') + 'M31 52V38M38 52V31M45 52V38M24 44H52', ink, 0.8),
    solid('M20 64V52H56V64Z', white),
    solid(arcade(3, 24, 64, 10.4, 7, 9)),
    ...[10, 66].map((x) => flat(
      solid(box(x - 5, 22, 10, 42), sand),
      solid(box(x + 2.6, 22, 2.4, 42), white),
      solid(`M${x - 5.6} 22.4Q${x - 5.6} 15 ${x} 13.6Q${x + 5.6} 15 ${x + 5.6} 22.4Z`, accent),
      pen(`M${x} 13.6V9.6`, ink, 0.9),
      disc(x, 28, 2.4, white),
      pen(circle(x, 28, 2.4) + `M${x} 26.4V28H${x + 1.2}`, ink, 0.7),
      solid(lancet(x - 1.6, 44, 3.2, 8) + lancet(x - 1.6, 58, 3.2, 8)),
      pen(`M${x - 5} 22H${x + 5}M${x - 5} 34H${x + 5}`, ink, 0.8),
    )),
    pen('M14 30H62M14 52H62', ink, 0.8),
    // the square and a tram
    solid('M0 64H76V76H0Z'),
    pen('M0 64H76', sand, 0.8),
    solid('M30 74V67Q30 65.4 32 65.4H66Q68 65.4 68 67V74Z', white),
    solid(windows(5, 33, 67, 6.6, 4.6, 3.4), sky),
    pen('M30 71.6H68', brick, 1.2),
    pen('M2 70H24M6 74H20', sand, 0.9),
  )
}

function kathedraalPlate() {
  // the west front on x = 100 between the slender north tower (x = 78) and the stub of the south one (x = 122)
  const N = 78, S = 122
  return [
    // the guild houses either side of the square, the right pair mirroring the left
    ...plateHouse(6, 26, 72, 'step'),
    ...plateHouse(32, 26, 80, 'bell'),
    ...plateHouse(142, 26, 80, 'bell'),
    ...plateHouse(168, 26, 72, 'step'),
    // the north tower: the square foot with its portal and clock
    line(sym('M68 112V74M66 74H78', N)),
    line(pointed(73, 112, 10, 22) + circle(N, 82, 4) + 'M78 79.4V82H80', 1.15),
    // the belfry, its tall lancets and corner pinnacles
    line(sym('M70 74V50M68 50H78', N), 1.6),
    line(pointed(72.5, 70, 4, 16) + pointed(79.5, 70, 4, 16), 1.1),
    line(sym('M68 50V44L70 37 72 44V50', N), 1.1),
    // the lace octagon, its pinnacles, the lantern and the needle
    line(sym('M72 50V32M71 32H78', N), 1.5),
    line(pointed(74, 47, 3, 12) + pointed(79, 47, 3, 12), 1),
    line(sym('M71 32V28L72.5 23 74 28V32', N), 1),
    line(sym('M74.5 32V20M74 20H78', N), 1.35),
    line(pointed(76.5, 30, 3, 7), 1),
    line(sym('M75 20 78 3.5V1', N), 1.35),
    // the west front and its great window
    line(sym('M88 112V80L100 70')),
    line(pointed(93, 104, 14, 26) + 'M100 104V82M93 92H107', 1.2),
    // the south tower, left unfinished under its small cap
    line(sym('M112 112V66M110 66H122', S)),
    line(sym('M114 66V58M113 58H122', S), 1.4),
    line(sym('M116 58Q116 50 122 47.5M120.4 47.8V44H122M121 44 122 40.4V39', S), 1.3),
    line(sym('M112 66V61L114 56 116 61V66', S), 1.05),
    line(pointed(115, 104, 5, 20) + pointed(124, 104, 5, 20) + pointed(116, 84, 4, 14) + pointed(124, 84, 4, 14) + pointed(117, 64.5, 3, 5.5) + pointed(124, 64.5, 3, 5.5), 1.1),
    line('M2 112H198', 1.6),
    line('M24 120H176M56 126H144', 1.2),
  ]
}

export const world01 = [
  {
    id: 'utrecht',
    names: names('Utrecht', 'Утрехт', 'Утрехт'),
    aliases: ['утрехт', 'utreg', 'utreque'],
    latin: 'UTRECHT',
    nation: 'NEDERLAND',
    value: '€1,50',
    engraving: { width: 200, height: 140, layers: domtorenPlate() },
    stamps: [
      stamp('DOMTOREN', names('Dom Tower', 'Башня Дом', 'Вежа Дом'), domtoren()),
      stamp('OUDEGRACHT', names('Wharves of the Oudegracht', 'Причалы Аудеграхт', 'Причали Аудеграхт'), oudegracht()),
      stamp('RIETVELD', names('Rietveld Schröder House', 'Дом Шрёдер Ритвельда', 'Будинок Шредер Рітвельда'), rietveld()),
    ],
  },
  {
    id: 'arnhem',
    names: names('Arnhem', 'Арнем', 'Арнем'),
    aliases: ['арнем', 'арнхем', 'arnheim'],
    latin: 'ARNHEM',
    nation: 'NEDERLAND',
    value: '€1,50',
    engraving: { width: 200, height: 140, layers: eusebiusPlate() },
    stamps: [
      stamp('EUSEBIUSKERK', names('Eusebius Church on the Rhine', 'Церковь Святого Евсевия на Рейне', 'Церква Святого Євсевія на Рейні'), eusebius()),
      stamp('SONSBEEK', names('Watermill in Sonsbeek Park', 'Водяная мельница в парке Сонсбек', 'Водяний млин у парку Сонсбек'), sonsbeek()),
      stamp('TROLLEYBUS', names('Arnhem trolleybus', 'Арнемский троллейбус', 'Арнемський тролейбус'), trolleybus()),
    ],
  },
  {
    id: 'eindhoven',
    names: names('Eindhoven', 'Эйндховен', 'Ейндговен'),
    aliases: ['эйндховен', 'ейндговен', 'ейндховен', 'эндховен'],
    latin: 'EINDHOVEN',
    nation: 'NEDERLAND',
    value: '€1,50',
    engraving: { width: 200, height: 140, layers: evoluonPlate() },
    stamps: [
      stamp('EVOLUON', names('Evoluon', 'Эволюон', 'Еволюон'), evoluon()),
      stamp('LICHTTOREN', names('The Light Tower', 'Световая башня', 'Світлова вежа'), lichttoren()),
      stamp('HOVENRING', names('Hovenring bicycle bridge', 'Велосипедный мост Ховенринг', 'Велосипедний міст Говенрінг'), hovenring()),
    ],
  },
  {
    id: 'maastricht',
    names: names('Maastricht', 'Маастрихт', 'Маастрихт'),
    aliases: ['маастрихт', 'maestricht', 'mestreech'],
    latin: 'MAASTRICHT',
    nation: 'NEDERLAND',
    value: '€1,50',
    engraving: { width: 200, height: 140, layers: servaasPlate() },
    stamps: [
      stamp('VRIJTHOF', names('Vrijthof square', 'Площадь Врейтхоф', 'Площа Врейтгоф'), vrijthof()),
      stamp('SERVAASBRUG', names('St Servatius Bridge', 'Мост Святого Сервация', 'Міст Святого Сервація'), servaasbrug()),
      stamp('HELPOORT', names('Helpoort town gate', 'Городские ворота Хелпорт', 'Міська брама Гелпорт'), helpoort()),
    ],
  },
  {
    id: 'groningen',
    names: names('Groningen', 'Гронинген', 'Гронінген'),
    aliases: ['гронинген', 'гронінген', 'grunn', 'grins', 'groningue'],
    latin: 'GRONINGEN',
    nation: 'NEDERLAND',
    value: '€1,50',
    engraving: { width: 200, height: 140, layers: martiniPlate() },
    stamps: [
      stamp('MARTINITOREN', names('Martini Tower', 'Башня Мартини', 'Вежа Мартіні'), martinitoren()),
      stamp('MUSEUM', names('Groninger Museum', 'Гронингенский музей', 'Гронінгенський музей'), groningerMuseum()),
      stamp('NOORDERHAVEN', names('Houseboats on the Noorderhaven', 'Плавучие дома в Нордерхавене', 'Плавучі будинки в Нордергавені'), noorderhaven()),
    ],
  },
  {
    id: 'haarlem',
    names: names('Haarlem', 'Харлем', 'Гарлем'),
    aliases: ['харлем', 'гарлем'],
    latin: 'HAARLEM',
    nation: 'NEDERLAND',
    value: '€1,50',
    engraving: { width: 200, height: 140, layers: bavoPlate() },
    stamps: [
      stamp('GROTE KERK', names('St Bavo on the Grote Markt', 'Собор Святого Бавона на площади Гроте-Маркт', 'Собор Святого Бавона на площі Гроте-Маркт'), groteKerk()),
      stamp('DE ADRIAAN', names('Windmill De Adriaan', 'Мельница Де Адриан', 'Вітряк Де Адріан'), deAdriaan()),
      stamp('BOLLENVELDEN', names('Bulb fields in bloom', 'Цветущие луковичные поля', 'Квітучі цибулинні поля'), bollenvelden()),
    ],
  },
  {
    id: 'delft',
    names: names('Delft', 'Делфт', 'Делфт'),
    aliases: ['делфт', 'дельфт'],
    latin: 'DELFT',
    nation: 'NEDERLAND',
    value: '€1,50',
    engraving: { width: 200, height: 140, layers: oostpoortPlate() },
    stamps: [
      stamp('NIEUWE KERK', names('Nieuwe Kerk over the canal', 'Новая церковь над каналом', 'Нова церква над каналом'), nieuweKerk()),
      stamp('OOSTPOORT', names('Oostpoort city gate', 'Восточные ворота', 'Східна брама'), oostpoort()),
      stamp('DELFTS BLAUW', names('Delft blue jar', 'Ваза дельфтского фаянса', 'Ваза з делфтського фаянсу'), delftsBlauw()),
    ],
  },
  {
    id: 'leiden',
    names: names('Leiden', 'Лейден', 'Лейден'),
    aliases: ['лейден', 'leyden', 'leyde'],
    latin: 'LEIDEN',
    nation: 'NEDERLAND',
    value: '€1,50',
    engraving: { width: 200, height: 140, layers: valkPlate() },
    stamps: [
      stamp('DE VALK', names('Windmill De Valk', 'Мельница Де Валк', 'Вітряк Де Валк'), deValk()),
      stamp('KORENBEURS', names('Korenbeurs Bridge', 'Мост Коренбёрс', 'Міст Коренберс'), korenbeurs()),
      stamp('BURCHT', names('The Burcht citadel', 'Крепость Бюрхт', 'Фортеця Бюрхт'), burcht()),
    ],
  },
  {
    id: 'brussels',
    names: names('Brussels', 'Брюссель', 'Брюссель'),
    aliases: ['bruxelles', 'brussel', 'brüssel', 'bruselas', 'bruxelas', 'bruksela', 'брюссель', 'bxl'],
    latin: 'BRUXELLES',
    nation: 'BELGIQUE',
    value: '€1,95',
    engraving: { width: 200, height: 140, layers: hotelDeVillePlate() },
    stamps: [
      stamp('GRAND-PLACE', names('Grand-Place and Town Hall', 'Гран-Плас и ратуша', 'Гран-Плас і ратуша'), grandPlace()),
      stamp('MONT DES ARTS', names('Mont des Arts garden', 'Сад на Горе искусств', 'Сад на Горі мистецтв'), montDesArts()),
      stamp('GALERIES', names('Galeries Royales Saint-Hubert', 'Королевские галереи Святого Губерта', 'Королівські галереї Святого Губерта'), galeries()),
    ],
  },
  {
    id: 'antwerp',
    names: names('Antwerp', 'Антверпен', 'Антверпен'),
    aliases: ['antwerpen', 'anvers', 'amberes', 'anversa', 'antwerpia', 'антверпен'],
    latin: 'ANTWERPEN',
    nation: 'BELGIË',
    value: '€1,95',
    engraving: { width: 200, height: 140, layers: kathedraalPlate() },
    stamps: [
      stamp('KATHEDRAAL', names('Cathedral of Our Lady', 'Собор Антверпенской Богоматери', 'Собор Антверпенської Богоматері'), kathedraal()),
      stamp('HET STEEN', names('Het Steen on the Scheldt', 'Замок Стен на Шельде', 'Замок Стен на Шельді'), hetSteen()),
      stamp('CENTRAAL', names('Antwerpen-Centraal station', 'Вокзал Антверпен-Центральный', 'Вокзал Антверпен-Центральний'), centraal()),
    ],
  },
]
