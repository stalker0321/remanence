/**
 * World issue, batch 03 (December 2026): Munich, Cologne, Frankfurt,
 * Dresden, Düsseldorf, Heidelberg, Zurich, Geneva, Bern and Salzburg. Three
 * colour prints per city in the 76 x 76 window, drawn with the shared kit
 * at the second sheet's detail, and each city's landmark plate (200 x 140,
 * strokes only) in the engravings' manner. Landmarks, streets, water and
 * local details only: no flags, emblems or state symbols.
 * generate.mjs adds the cities to the registry.
 */
import {
  accent, arcade, arch, box, brick, circle, clock, disc, dusk, flat, group, gulls, ink, lancet,
  n, names, pen, place, polar, radial, repeat, row, sand, sky, skyPrint, solid, stamp, sun, water, white, windows,
} from './kit.mjs'

// ---- shapes shared by the prints and the plates ---------------------------------
/** An onion dome standing on the line y, r its half-width at the waist. */
function onion(cx, y, r) {
  return `M${n(cx - r * 0.72)} ${n(y)}C${n(cx - r * 1.3)} ${n(y - r * 0.55)} ${n(cx - r * 1.05)} ${n(y - r * 1.5)} ${n(cx)} ${n(y - r * 2.4)}C${n(cx + r * 1.05)} ${n(y - r * 1.5)} ${n(cx + r * 1.3)} ${n(y - r * 0.55)} ${n(cx + r * 0.72)} ${n(y)}Z`
}
/** Munich's "welsche Haube": a round helmet swelling over the tower, drawn in to a neck at y - 2r. */
function helm(cx, y, r) {
  return `M${n(cx - r)} ${n(y)}C${n(cx - r * 1.25)} ${n(y - r * 0.95)} ${n(cx - r * 0.55)} ${n(y - r * 1.55)} ${n(cx - r * 0.2)} ${n(y - r * 2)}H${n(cx + r * 0.2)}C${n(cx + r * 0.55)} ${n(y - r * 1.55)} ${n(cx + r * 1.25)} ${n(y - r * 0.95)} ${n(cx + r)} ${n(y)}Z`
}

// ---- symmetry: draw the left half, mirror it -----------------------------------
/** Rewrites every x of a path: absolute x through f, relative dx through g (arcs flip their sweep when g flips). */
function mapX(d, f, g) {
  const flip = g(1) < 0
  return d.replace(/([MLHVCSQTAZmlhvcsqtaz])([^MLHVCSQTAZmlhvcsqtaz]*)/g, (_, cmd, args) => {
    const v = (args.match(/-?(?:\d+\.?\d*|\.\d+)/g) ?? []).map(Number)
    const x = cmd === cmd.toUpperCase() ? f : g
    const k = cmd.toUpperCase()
    const out = k === 'V' || k === 'Z' ? v
      : k === 'H' ? v.map(x)
      : k === 'A' ? v.map((a, i) => (i % 7 === 5 ? x(a) : flip && i % 7 === 4 ? 1 - a : flip && i % 7 === 2 ? -a : a))
      : v.map((a, i) => (i % 2 === 0 ? x(a) : a))
    return cmd + out.map(n).join(' ')
  })
}
/** The path's mirror image across the vertical line x = c. */
const mirror = (d, c) => mapX(d, (x) => 2 * c - x, (x) => -x)
/** The path moved sideways by dx. */
const shift = (d, dx) => mapX(d, (x) => x + dx, (x) => x)
/** A left half and its mirror image across x = c, as one path. Fills: only for shapes that don't cross the axis. */
const both = (d, c = 100) => d + mirror(d, c)

// ---- plate helpers (engravings.mjs keeps its own; the plates share its manner) --
const line = (d, w = 1.75) => ({ d, w })
const rect = (x, y, w, h) => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`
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

// Munich • the Neues Rathaus over Marienplatz, a surfer on the Eisbach, the Chinese Tower's beer garden.
function rathaus() {
  const frauentor = (x) => flat(
    solid(box(x, 17, 8, 24), dusk),
    solid(helm(x + 4, 17, 4.4) + box(x + 3.1, 5.6, 1.8, 3.2), accent),
    pen(`M${x + 4} 5.6V2.6`, ink, 0.8),
    pen(`M${x} 17H${x + 8}`, ink, 0.8),
  )
  const gable = (x, w) => flat(
    solid(`M${x} 39 ${n(x + w / 2)} 28 ${x + w} 39Z`, sand),
    pen(`M${x} 39 ${n(x + w / 2)} 28 ${x + w} 39M${n(x + w / 2)} 28V25.5`, ink, 0.9),
    solid(lancet(n(x + w / 2 - 1.3), 37, 2.6, 5)),
  )
  return flat(
    skyPrint(64, 14, 8, 'M0 30H10M16 9H32M54 28H76'),
    gulls(51, 3.5, 0.7),
    frauentor(3), frauentor(14),
    solid('M11 30 12.5 25 14 30Z', dusk),
    gable(0, 11), gable(12, 11), gable(24, 11), gable(51, 11), gable(63, 11),
    solid(box(0, 38, 76, 26), sand),
    solid('M0 37H76V39.5H0Z'),
    pen('M0 47H76M0 56H76', brick, 1),
    solid(arcade(12, 1.6, 46, 6.3, 2.8, 5.5, lancet) + arcade(12, 1.6, 55, 6.3, 2.8, 5.5, lancet) + arcade(12, 1.2, 64, 6.3, 3.6, 6)),
    // the tower, the Glockenspiel's oriel and the spire
    solid(box(38, 18, 10, 46), sand),
    pen('M38 18V64M48 18V64', ink, 0.9),
    solid(box(36.5, 35, 13, 11), white),
    solid('M36 35.4 43 31.5 50 35.4Z'),
    pen(box(36.5, 35, 13, 11) + 'M36.5 40.5H49.5', ink, 0.8),
    solid(circle(39.2, 38.4, 1) + circle(46.8, 38.4, 1) + circle(41.7, 43.6, 1) + circle(44.3, 43.6, 1), brick),
    solid(circle(43, 38.4, 1) + circle(39.2, 43.6, 1) + circle(46.8, 43.6, 1), accent),
    disc(43, 25.5, 3.4, ink), disc(43, 25.5, 2.6, white), pen('M43 23.8V25.5H44.4', ink, 0.7),
    solid(lancet(40.2, 55, 2.4, 6) + lancet(43.4, 55, 2.4, 6) + arch(41, 64, 4, 6)),
    solid(box(37, 15.8, 12, 2.4) + 'M37 16 38.2 10 39.4 16ZM46.6 16 47.8 10 49 16Z'),
    solid(box(40.5, 10, 5, 6), sand),
    solid(lancet(41.4, 15, 1.2, 3.4) + lancet(43.4, 15, 1.2, 3.4)),
    solid('M40 10.6 43 1 46 10.6Z', accent),
    pen('M40 10.6H46', ink, 0.9),
    // Marienplatz
    solid(box(0, 64, 76, 12)),
    pen('M4 68H30M38 68H72M10 72H62', sand, 0.9),
  )
}

function eisbach() {
  const fan = repeat(7, (i) => { const t = i / 6; return `M${n(26 + 24 * t)} 47L${n(8 + 60 * t)} 76` })
  return flat(
    skyPrint(60, 13, 8, 'M0 7H20M6 10H28M44 26H58'),
    gulls(22, 18, 0.75),
    // the Englischer Garten, the far canopy and the near trees
    solid('M0 40V22Q6 16 13 20Q19 11 28 17Q34 13 39 18Q46 12 53 18Q61 12 67 19Q72 16 76 19V40Z', dusk),
    solid('M0 52V20Q5 13 12 17Q20 14 22 22Q27 26 24 33Q22 40 14 42L0 52Z', accent),
    solid('M76 52V18Q70 12 63 17Q55 15 54 23Q50 28 53 34Q56 41 64 42L76 52Z', accent),
    pen('M8 46V34M68 46V34', ink, 1.4),
    // the bridge the wave comes out under
    solid(box(14, 33, 48, 14), sand),
    solid('M22 47V43Q22 38 38 38Q54 38 54 43V47Z'),
    pen('M14 33H62M14 36H62M18 33V36M26 33V36M34 33V36M42 33V36M50 33V36M58 33V36', ink, 0.8),
    // lawns, the stone edge and the channel
    solid('M0 76V47H24L6 76Z', dusk),
    solid('M76 76V47H52L70 76Z', dusk),
    solid('M24 47H52L70 76H6Z', accent),
    pen('M24 47 6 76M52 47 70 76', sand, 1.6),
    pen(fan, sky, 0.7),
    // the standing wave and its spray
    ...place(0, 6, flat(
      solid('M10 66Q22 56 38 57Q54 56 66 66Q54 61.5 38 62.4Q22 61.5 10 66Z', white),
      pen('M16 58.5l-1-2M22 56l-.6-2.4M54 56l.6-2.4M60 58.5l1-2', white, 0.9),
      // the surfer, crouched across the wave
      solid('M25.6 60.6Q35 56.6 48 58Q45.5 60.8 36 61.6Q29.5 62 25.6 60.6Z', sun),
      pen('M32 59.4 30.6 55.2 34.6 51.8M40.4 58.6 37.6 54.6 38.6 51.4', ink, 2.2),
      solid('M33.6 52.8 39.4 51.8 36.6 45.2 32.8 46.2Z'),
      pen('M33.6 46.8 28.6 48.2 25.8 50.8M35.8 46.2 40.2 45.6 43.4 42.8', ink, 1.5),
      disc(33.8, 43.4, 2, ink),
    )),
    // people on the bank, watching
    solid('M2 64V59.4Q2 57.6 3.6 57.6Q5.2 57.6 5.2 59.4V64ZM6.6 62.4V57.8Q6.6 56 8.2 56Q9.8 56 9.8 57.8V62.4Z'),
    disc(3.6, 55.8, 1.25, ink), disc(8.2, 54.2, 1.25, ink),
  )
}

function biergarten() {
  const tiers = [0, 1, 2, 3, 4].map((i) => ({ y: 14 + i * 8.6, wide: n(7 + i * 4.6), wall: n(4 + i * 2.6) }))
  const walls = tiers.map(({ y, wall }, i) => {
    const bottom = i < 4 ? tiers[i + 1].y : 58
    return flat(
      solid(box(38 - wall, y, 2 * wall, bottom - y), brick),
      pen(`M${n(38 - wall)} ${n(y + 4)}H${n(38 + wall)}`, white, 0.9),
      pen(repeat(Math.round(wall / 1.6), (k) => `M${n(38 - wall + 1.6 + k * 3.2)} ${n(y + 4)}V${n(bottom - 0.5)}`), white, 0.55),
    )
  })
  const roofs = tiers.map(({ y, wide }) => flat(
    solid(`M${n(38 - wide)} ${n(y + 0.6)}Q${n(38 - wide * 0.55)} ${n(y - 1)} 38 ${n(y - 5.6)}Q${n(38 + wide * 0.55)} ${n(y - 1)} ${n(38 + wide)} ${n(y + 0.6)}L${n(38 + wide - 1.6)} ${n(y + 1.4)}H${n(38 - wide + 1.6)}Z`, accent),
    pen(`M${n(38 - wide + 1.4)} ${n(y + 1.3)}H${n(38 + wide - 1.4)}`, ink, 0.9),
  ))
  const mug = (x) => flat(
    solid(`M${x} 57h5.4l-.3 8h-4.8Z`, white),
    solid(`M${x + 0.6} 59h4.2l-.2 5.4h-3.8Z`, sun),
    solid(`M${x - 0.3} 57.4q1.5-2.4 3-1q1.5-1.4 3 1Z`, white),
    pen(`M${x + 5.4} 59h1.6v3.8h-1.8`, white, 1),
  )
  return flat(
    skyPrint(60, 11, 7, 'M0 22H16M54 26H76'),
    pen('M38 8.4V3', ink, 1), disc(38, 3, 1.2, sun),
    ...walls, ...roofs,
    // the chestnuts and their blossom candles, the lanterns strung between
    solid('M0 0H22Q28 4 26 10Q30 16 24 20Q20 26 12 23Q6 28 0 24Z', accent),
    solid('M76 0H54Q48 4 50 10Q46 16 52 20Q56 26 64 23Q70 28 76 24Z', accent),
    solid('M6 10l1.2-3.6 1.2 3.6ZM15 6l1.2-3.6 1.2 3.6ZM18 16l1.2-3.6 1.2 3.6ZM8 19l1.2-3.6 1.2 3.6ZM58 6l1.2-3.6 1.2 3.6ZM67 12l1.2-3.6 1.2 3.6ZM57 17l1.2-3.6 1.2 3.6ZM69 20l1.2-3.6 1.2 3.6Z', white),
    pen('M20 23Q38 34 56 23', ink, 0.6),
    disc(26, 26.6, 1.2, sun), disc(32, 28.6, 1.2, sun), disc(44, 28.6, 1.2, sun), disc(50, 26.6, 1.2, sun),
    // the gravel and the long table
    solid('M0 58H76V76H0Z', sand),
    pen('M4 61H20M54 61H72', brick, 0.9),
    solid('M2 65H74V68H2Z'),
    solid('M8 68h2.4v8H8ZM65.6 68H68v8h-2.4ZM0 72H76V74H0Z'),
    mug(13), mug(25), mug(46), mug(58),
  )
}

function frauenkirche() {
  const tower = (x) => [
    line(`M${x} 120V52H${x + 26}V120M${x + 3} 52V36H${x + 23}V52M${x + 1.5} 36H${x + 24.5}`),
    line(helm(x + 13, 36, 10.6) + rect(x + 10.2, 9.2, 5.6, 5.6) + onion(x + 13, 9.2, 2.4).replace(/Z$/, '') + `M${x + 13} 3.4V1`, 1.6),
    line(`M${x + 9} 52V36M${x + 17} 52V36M${x} 80H${x + 26}` + pointed(x + 9.5, 72, 7, 16) + pointed(x + 9.5, 112, 7, 24) + pointed(x + 4.6, 49, 2.8, 8) + pointed(x + 18.6, 49, 2.8, 8), 1.25),
  ]
  return [
    ...tower(56),
    ...tower(118),
    // the front between the towers, the high roof behind it
    line('M82 120V74L100 54 118 74V120'),
    line('M82 64 100 26 118 64', 1.35),
    line(pointed(92, 120, 16, 22) + pointed(94, 94, 12, 22) + 'M100 54V48', 1.3),
    // the aisles either side
    line('M16 120V82L56 66M184 120V82L144 66', 1.6),
    line(pointed(24, 114, 7, 22) + pointed(40, 114, 7, 22) + pointed(153, 114, 7, 22) + pointed(169, 114, 7, 22), 1.2),
    ground(120),
  ]
}

// Cologne • the cathedral over the Hohenzollern Bridge, Groß St. Martin over the Fischmarkt, love locks on the bridge.
/** A quadratic arch from x0 to x1 standing on y with its crown at top. */
const span = (x0, x1, y, top) => `M${x0} ${y}Q${n((x0 + x1) / 2)} ${n(2 * top - y)} ${x1} ${y}`
const spanAt = (x0, x1, y, top, x) => { const t = (x - x0) / (x1 - x0); return n(y - 4 * t * (1 - t) * (y - top)) }

function dom() {
  const spire = (cx, top) => {
    const ticks = repeat(5, (i) => { const y = top + ((25 - top) * (i + 0.6)) / 5, h = (5.4 * (y - top)) / (25 - top); return `M${n(cx - h)} ${n(y)}l-1.3-.8M${n(cx + h)} ${n(y)}l1.3-.8` })
    return flat(
      solid(box(cx - 5.6, 25, 11.2, 30)),
      solid(`M${n(cx - 5.4)} 25.4 ${cx} ${top} ${n(cx + 5.4)} 25.4Z`),
      pen(ticks, ink, 0.8),
      pen(`M${n(cx - 3.8)} 20H${n(cx + 3.8)}M${n(cx - 2.6)} 14.5H${n(cx + 2.6)}M${n(cx - 1.5)} 9H${n(cx + 1.5)}`, dusk, 0.7),
      solid(`M${n(cx - 6.4)} 25.6 ${n(cx - 5.4)} 19.6 ${n(cx - 4.4)} 25.6ZM${n(cx + 4.4)} 25.6 ${n(cx + 5.4)} 19.6 ${n(cx + 6.4)} 25.6Z`),
      solid(lancet(n(cx - 3.8), 46, 2.6, 14) + lancet(n(cx + 1.2), 46, 2.6, 14) + lancet(n(cx - 1.3), 31.5, 2.6, 5), dusk),
      disc(cx, top - 0.6, 0.9, ink),
    )
  }
  return flat(
    skyPrint(15, 16, 9, 'M0 30H12M26 7H34M60 8H76'),
    gulls(4, 33, 0.7),
    solid('M0 50V40H5V37H12V41H17V36H22V42H28V50Z', dusk),
    // the nave running back behind the towers
    solid('M62 50V36L66 31H76V50Z'),
    pen('M66 38V50M70 37V50M74 36V50', dusk, 0.7),
    solid('M45 50V33L49.5 27 54 33V50Z'),
    solid(lancet(47.8, 44, 3.4, 11), dusk),
    spire(39, 3),
    spire(60, 3),
    // the Hohenzollern Bridge's three arches
    ...[[-8, 22], [22, 52], [52, 82]].map(([a, b]) => flat(
      pen(repeat(7, (k) => { const x = n(a + ((b - a) * (k + 1)) / 8); return `M${x} ${spanAt(a, b, 50, 35, x)}V50` }), ink, 0.75),
      pen(span(a, b, 50, 35), ink, 2.6),
      pen(span(a, b, 50, 35), white, 0.9),
      pen(span(a + 2, b - 2, 50, 39), ink, 1),
    )),
    solid('M0 49H76V53H0Z'),
    pen('M0 50.4H76', sand, 0.8),
    solid('M20 53h4v6h-4ZM50 53h4v6h-4Z'),
    water(56),
    pen('M30 60h14M34 63h8M54 61h10M6 62h10M10 66h8', sun, 1.2),
  )
}

function altstadt() {
  const house = (x, w, top, wall, kind) => {
    const body = top + (kind === 'step' ? 7 : 6)
    const m = n(x + w / 2)
    const outline = kind === 'step'
      ? `M${x} 62V${body}h${n(w * 0.2)}v-2.4h${n(w * 0.2)}v-2.4h${n(w * 0.2)}v2.4h${n(w * 0.2)}v2.4h${n(w * 0.2)}V62`
      : `M${x} 62V${body}L${m} ${top}L${n(x + w)} ${body}V62`
    const frame = wall === brick || wall === accent ? white : ink
    const rows = Math.floor((60 - body - 2) / 5.6)
    return flat(
      solid(outline + 'Z', wall),
      pen(outline, ink, 0.8),
      solid(repeat(rows, (r) => box(n(x + w * 0.2), n(body + 2.4 + r * 5.6), n(w * 0.2), 2.8) + box(n(x + w * 0.6), n(body + 2.4 + r * 5.6), n(w * 0.2), 2.8)), frame),
      solid(box(n(m - 0.8), n(body - 3.6), 1.6, 2), frame),
    )
  }
  return flat(
    skyPrint(63, 12, 8, 'M0 9H22M6 12H24M46 26H76'),
    gulls(50, 30, 0.7),
    // Groß St. Martin: the steep roof, its four gables and corner turrets
    solid('M27 22 35 2.6 43 22Z'),
    pen('M35 2.6V.4', ink, 0.8),
    solid(box(27, 22, 16, 22), sand),
    solid('M27 22.4 35 14.6 43 22.4Z', sand),
    pen('M27 22.4 35 14.6 43 22.4M27 22.4V44M43 22.4V44', ink, 0.9),
    solid(box(24.6, 15, 3.2, 29) + box(42.2, 15, 3.2, 29), sand),
    solid('M24.2 15.4 26.2 8.4 28.2 15.4ZM41.8 15.4 43.8 8.4 45.8 15.4Z'),
    pen('M24.6 15V44M27.8 15V44M42.2 15V44M45.4 15V44', ink, 0.7),
    solid(arcade(3, 29.6, 31, 3.9, 2.2, 5.6) + arcade(3, 29.6, 40, 3.9, 2.2, 5.6) + arch(34, 20.6, 2, 3.4)),
    pen('M27 33H43', brick, 1),
    // the Fischmarkt houses along the Rhine
    house(-1, 9, 27, brick, 'step'),
    house(8, 8.4, 31, sun, 'point'),
    house(16.4, 9, 26, white, 'point'),
    house(25.4, 8, 38, sand, 'point'),
    house(33.4, 8.2, 40, accent, 'point'),
    house(41.6, 9, 33, brick, 'step'),
    house(50.6, 8.4, 28, white, 'point'),
    house(59, 8.6, 32, sun, 'step'),
    house(67.6, 9, 27, sand, 'point'),
    solid('M0 61H76V64H0Z'),
    water(64),
    pen('M2 67h5M10 67h5M19 67h4M44 67h5M53 67h4M62 67h5', sun, 1.2),
    pen('M4 70h4M27 69h4M36 69h4M70 70h4', brick, 1.2),
  )
}

function schloesser() {
  const shades = [sun, brick, white, accent, sand, brick, sun, white]
  const spots = [
    [3, 44], [10, 43], [17, 45], [24, 43], [31, 44], [38, 43], [45, 45], [52, 43], [59, 44], [66, 43], [72, 45],
    [6, 51], [13, 50], [20, 52], [27, 50], [34, 51], [41, 50], [48, 52], [55, 50], [62, 51], [69, 50],
    [2, 58], [9, 57], [16, 59], [23, 57], [30, 58], [37, 57], [44, 59], [51, 57], [58, 58], [65, 57], [72, 59],
  ]
  const lock = ([x, y], i) => flat(
    pen(`M${n(x + 1)} ${y}V${n(y - 1.2)}a1.2 1.2 0 0 1 2.4 0V${y}`, ink, 0.7),
    solid(`M${x} ${y}h4.4v3.1q0 .9-.9.9h-2.6q-.9 0-.9-.9Z`, shades[(i * 5) % shades.length]),
    solid(box(n(x + 1.9), n(y + 1.2), 0.6, 1.4)),
  )
  return flat(
    skyPrint(18, 17, 9, 'M0 30H14M30 9H48M40 12H56'),
    // the cathedral far off through the bridge
    solid('M50 40V22l1.6-2 2-14 2 14 1.6 2V40ZM60 40V22l1.6-2 2-14 2 14 1.6 2V40ZM57 40V27l1.4-2 1.4 2V40ZM67 40V32H76V40Z', dusk),
    // the arch overhead and its hangers
    pen('M8 22V39M18 15V39M28 10V39M38 7V39', ink, 0.9),
    pen('M-4 31Q22 0 80 2', ink, 3.4),
    pen('M-4 31Q22 0 80 2', white, 1),
    pen('M-4 38Q30 9 80 9', ink, 1.2),
    // the fence and its locks
    solid('M0 38H76V40.6H0Z'),
    pen(repeat(16, (i) => `M${-12 + i * 6} 40.6l22 26.4M${-12 + i * 6} 67l22-26.4`), dusk, 0.5),
    solid('M0 40V68H2V40ZM37 40V68h2V40ZM74 40V68h2V40Z'),
    ...spots.map(lock),
    solid('M0 67H76V76H0Z'),
    pen('M4 71H30M40 71H72M14 74H58', sand, 0.9),
  )
}

function koelnerDom() {
  const tower = (x) => {
    const cx = x + 18, half = (y) => ((y - 4) * 13) / 46
    const bands = repeat(4, (i) => { const y = 42 - i * 9, h = half(y); return `M${n(cx - h)} ${y}H${n(cx + h)}` })
    const crockets = repeat(6, (i) => { const y = 46 - i * 7, h = half(y); return `M${n(cx - h)} ${y}l-2.4-1.6M${n(cx + h)} ${y}l2.4-1.6` })
    return [
      line(`M${x} 120V60H${x + 36}V120M${x + 3} 60V50H${x + 33}V60`),
      line(`M${x + 5} 50 ${cx} 4 ${x + 31} 50`),
      line(bands + crockets, 1.1),
      line(circle(cx, 2.4, 1.6), 1.1),
      line(`M${x + 6} 120V60M${x + 30} 120V60M${x + 1} 50l2-11 2 11M${x + 31} 50l2-11 2 11`, 1.2),
      line(pointed(x + 9, 108, 7, 34) + pointed(x + 20, 108, 7, 34) + pointed(x + 10.5, 70, 5, 9) + pointed(x + 20.5, 70, 5, 9), 1.25),
    ]
  }
  return [
    ...tower(46),
    ...tower(118),
    // the front between the towers
    line('M82 120V76L100 54 118 76V120'),
    line(pointed(90, 120, 20, 34) + pointed(93, 84, 14, 20) + circle(100, 66, 3.4), 1.35),
    line('M100 54V47', 1.3),
    // the aisles' low walls either side
    line('M14 120V92L46 84M186 120V92L154 84', 1.5),
    line(pointed(22, 116, 6, 16) + pointed(34, 116, 6, 16) + pointed(160, 116, 6, 16) + pointed(172, 116, 6, 16), 1.15),
    ground(120),
  ]
}

// Frankfurt • the towers over the Main and the Eiserner Steg, the Römerberg, apple wine in a Bembel.
function skyline() {
  const truss = (a, b, lift) => repeat(6, (k) => { const x0 = n(a + ((b - a) * k) / 6), x1 = n(a + ((b - a) * (k + 1)) / 6); return `M${x0} 55L${x1} ${lift(x1)}M${x0} ${lift(x0)}L${x1} 55` })
  const chord = (x) => n(51 - 9 * Math.max(0, 1 - Math.min(Math.abs(x - 25), Math.abs(x - 51)) / 13))
  return flat(
    skyPrint(14, 15, 8, 'M0 30H10M28 6H40M58 30H76'),
    gulls(2, 4, 0.7),
    solid('M0 48V30H6V48ZM18 48V26H23V48ZM52 48V20H58V48ZM68 48V24H76V48Z', dusk),
    // Main Tower, the Commerzbank, the twin glass towers, the Messeturm
    solid('M7 48V14Q7 11 11 11Q15 11 15 14V48Z', accent),
    pen('M11 11V3M7 20H15M7 26H15M7 32H15M7 38H15', white, 0.7),
    solid('M24 48V8L27 5 30 7 33 5V48Z'),
    pen('M30 7V0M24 14H33M24 20H33M24 26H33M24 32H33M24 38H33', sky, 0.7),
    solid('M36 48V16L41 14V48ZM42.6 48V18L47.6 16V48Z', dusk),
    pen('M36.6 20H40.4M36.6 25H40.4M36.6 30H40.4M36.6 35H40.4M43.2 22H47M43.2 27H47M43.2 32H47M43.2 37H47', white, 0.8),
    solid('M60 48V16H66V48Z', brick),
    solid('M60 16 63 7 66 16Z'),
    pen('M63 7V3M62 18V48M64 18V48', ink, 0.7),
    // the old town front on the river
    solid('M0 54V46L4 43 8 46H14V44L18 41 22 44V46H30L34 42 38 46H52L56 43 60 46H76V54Z', sand),
    solid('M0 53H76V55H0Z'),
    water(55),
    // the Eiserner Steg on its two piers
    pen(truss(-1, 25, chord) + truss(25, 51, chord) + truss(51, 77, chord), ink, 0.7),
    pen(`M-1 ${chord(-1)}` + repeat(78, (k) => `L${k} ${chord(k)}`), ink, 1.6),
    solid('M0 55H76V57H0Z'),
    solid('M23 57h4v7h-4ZM49 57h4v7h-4Z'),
    pen('M32 62h12M36 65h8M58 63h12M4 63h12', sun, 1.2),
  )
}

function roemerberg() {
  const stepped = (x, w, top, eave) => {
    const k = 4, sw = n(w / 2 / (k + 0.6)), sh = n((eave - top) / k)
    let d = `M${x} 64V${eave}`
    for (let i = 0; i < k; i++) d += `h${sw}v${-sh}`
    d += `h${n(w - 2 * k * sw)}`
    for (let i = 0; i < k; i++) d += `v${sh}h${sw}`
    return d + 'V64'
  }
  const timber = (x, w, top) => flat(
    solid(`M${x} 64V${top + 8}L${n(x + w / 2)} ${top}L${x + w} ${top + 8}V64Z`, white),
    solid(`M${n(x - 1)} ${top + 8.6}L${n(x + w / 2)} ${top - 0.8}L${n(x + w + 1)} ${top + 8.6}L${n(x + w / 2)} ${top + 2}Z`),
    pen(`M${x} ${top + 18}H${x + w}M${x} ${top + 28}H${x + w}M${x + 1} ${top + 8}V64M${x + w - 1} ${top + 8}V64M${n(x + w / 2)} ${top + 8}V${top + 28}` +
      `M${x + 1} ${top + 18}l${n(w / 2 - 1)} 10M${x + w - 1} ${top + 18}l${n(-w / 2 + 1)} 10`, brick, 1.1),
    solid(box(n(x + 2.4), top + 11, 2.6, 4) + box(n(x + w - 5), top + 11, 2.6, 4) + box(n(x + 2.4), top + 21, 2.6, 4) + box(n(x + w - 5), top + 21, 2.6, 4)),
  )
  return flat(
    skyPrint(62, 12, 7, 'M0 8H16M30 6H46M50 24H76'),
    timber(-2, 12, 22),
    timber(66, 12, 20),
    // the Römer's three gables, the balcony and the clock on the middle one
    ...[[10, 18, 12, 30, sand], [28, 20, 8, 28, brick], [48, 18, 12, 30, sand]].map(([x, w, top, eave, c]) => flat(
      solid(stepped(x, w, top, eave) + 'Z', c),
      pen(stepped(x, w, top, eave), ink, 0.9),
      solid(lancet(n(x + w / 2 - 1.4), eave - 1, 2.8, 6), c === brick ? ink : ink),
      solid(arcade(3, n(x + 2.4), 43, n((w - 4.6) / 2.6), 2.4, 6, lancet) + arcade(3, n(x + 2.4), 53, n((w - 4.6) / 2.6), 2.4, 6, lancet)),
      solid(arch(n(x + w / 2 - 3), 64, 6, 8)),
    )),
    clock(38, 21.5, 3),
    solid('M28 45H48V46.6H28Z'),
    pen('M30 46.6V49M34 46.6V49M38 46.6V49M42 46.6V49M46 46.6V49M28 49H48', ink, 0.8),
    pen('M10 34.4H66', white, 0.9),
    solid('M0 64H76V76H0Z'),
    pen('M4 68H28M36 68H72M10 72H62', sand, 0.9),
  )
}

function ebbelwoi() {
  const jug = 'M19 66Q10 62 11 48Q12 36 20 31L21 24H31L32 31Q40 36 41 48Q42 62 33 66Z'
  return flat(
    solid('M0 0H76V76H0Z', accent),
    // the garden's chestnut and its strung lights
    solid('M0 0H76V10Q66 16 56 12Q46 18 36 12Q26 18 16 12Q8 16 0 12Z'),
    pen('M0 14Q20 26 40 16Q58 26 76 16', ink, 0.6),
    disc(8, 17.6, 1.3, sun), disc(18, 20.4, 1.3, sun), disc(30, 19.4, 1.3, sun), disc(48, 19.6, 1.3, sun), disc(60, 21.4, 1.3, sun), disc(70, 19, 1.3, sun),
    // the pine wreath that says the tavern is open
    pen('M62 12V24', ink, 0.8),
    pen(circle(62, 30, 5.4), dusk, 3),
    pen(repeat(10, (i) => { const [x, y] = polar(62, 30, 5.4, (i * Math.PI) / 5); const [u, v] = polar(62, 30, 7.4, (i * Math.PI) / 5 + 0.4); return `M${x} ${y}L${u} ${v}` }), ink, 0.7),
    solid('M60 35l2-1.6 2 1.6-.6 3.6-1.4-1.6-1.4 1.6Z', brick),
    // the table
    solid('M0 64H76V76H0Z', sand),
    pen('M0 64H76', brick, 1.4),
    pen('M0 68H76M0 72H76M6 64V76M18 64V76M30 64V76M42 64V76M54 64V76M66 64V76', brick, 0.5),
    // the Bembel: grey stoneware, cobalt painting
    solid(jug, sky),
    solid('M21 26 15 22.6 21.6 29.6Z', sky),
    pen(jug + 'M21 26 15 22.6 21.6 29.6', ink, 0.9),
    pen('M31 31Q43 27 40.4 45', ink, 2.2),
    pen('M31 31Q43 27 40.4 45', sky, 0.9),
    pen('M20.4 26H31.6M13.4 40H38.6M12 56H40', accent, 1.1),
    pen(circle(26, 48, 3.4) + 'M26 44.6Q22 41 18 43M26 44.6Q30 41 34 43M22.6 48Q18 50 16 53M29.4 48Q34 50 36 53', accent, 0.9),
    disc(26, 48, 1.2, accent),
    // the ribbed glass, and an apple
    solid('M46 44H58L57 66H47Z', white),
    solid('M46.4 48H57.6L56.8 65.4H47.2Z', sun),
    pen('M46.6 52 57 60M46.8 58 56.6 66M50 48 57.4 54M46.6 60 52 52M47 66 56.6 52M52 48 46.6 54M57.4 50 54 54', white, 0.6),
    pen('M46 44H58L57 66H47Z', ink, 0.8),
    disc(67, 61, 4.2, brick),
    pen('M67 57V54.6', ink, 0.9),
    solid('M67.4 56q3-3 5-1-3 2.6-5 1Z', dusk),
  )
}

function roemer() {
  const house = (x) => {
    let d = `M${x} 120V56`
    for (let i = 0; i < 5; i++) d += 'h3.2v-8'
    d += 'h8'
    for (let i = 0; i < 5; i++) d += 'v8h3.2'
    return [
      line(d + 'V120'),
      line(pointed(x + 7, 120, 9, 22) + pointed(x + 24, 120, 9, 22) + pointed(x + 6, 94, 6, 14) + pointed(x + 17, 94, 6, 14) + pointed(x + 28, 94, 6, 14), 1.25),
      line(panes(3, x + 7, 64, 10, 6, 9) + rect(x + 16.5, 32, 7, 10), 1.15),
    ]
  }
  return [
    ...house(40), ...house(80), ...house(120),
    line(circle(100, 22, 4) + 'M100 20V22H101.6', 1.1),
    line('M82 98H118M84 98V104M92 98V104M100 98V104M108 98V104M116 98V104M82 104H118', 1.2),
    // the houses either side
    line('M4 120V72L22 52 40 72M160 72 178 52 196 72V120', 1.5),
    line(panes(2, 12, 80, 14, 6, 8) + panes(2, 168, 80, 14, 6, 8) + 'M4 92H40M160 92H196M10 92V120M34 92V120M166 92V120M190 92V120M10 92l12 14 12-14M166 92l12 14 12-14', 1.1),
    ground(120),
  ]
}

// Dresden • the Zwinger's crown gate, a paddle steamer under the Canaletto view, the Semperoper.
function zwinger() {
  return flat(
    skyPrint(62, 12, 8, 'M0 8H18M4 11H24M48 26H76'),
    gulls(6, 20, 0.75),
    // the long galleries and the statues on their balustrade
    solid('M0 56V38H25V56ZM51 56V38H76V56Z', sand),
    solid('M0 38V35.6H25V38ZM51 38V35.6H76V38Z', accent),
    solid(both(repeat(5, (i) => box(1.4 + i * 5, 32, 1.2, 3.6)), 38)),
    disc(2, 31.4, 0.9, ink), disc(74, 31.4, 0.9, ink),
    solid(both(arcade(4, 2.2, 54, 6, 3.4, 12), 38)),
    pen('M0 42H25M51 42H76', white, 0.8),
    // the Kronentor, its swelling copper roof and the crown
    solid(box(26, 29, 24, 27), sand),
    solid(arch(32, 56, 12, 16)),
    solid(arcade(3, 29, 38, 7, 4, 6)),
    pen('M26 40H50M26 29H50M28 29V56M48 29V56', white, 0.8),
    solid('M25 29.6Q25 23 31 21.4Q35.6 20 36.6 12.6H39.4Q40.4 20 45 21.4Q51 23 51 29.6Z', accent),
    pen('M30.4 22.6Q35.6 22 37.2 13M45.6 22.6Q40.4 22 38.8 13', sand, 0.7),
    solid('M34.4 12.8V8.6L35.6 10.2 36.8 7.4 38 10 39.2 7.4 40.4 10.2 41.6 8.6V12.8Z', sun),
    disc(38, 6.4, 1.1, sun),
    solid(box(25, 28, 2, 2.4) + box(49, 28, 2, 2.4)),
    // the moat and the bridge over it
    water(56),
    solid('M28 56H48V59.4H28Z', sand),
    pen('M32 63h12M35 66h6M6 61h12M58 61h12M10 66h6M62 66h6', sun, 1.2),
  )
}

/** Canaletto's view from the Neustadt meadows: the academy's glass dome, the Frauenkirche, the Hofkirche, the Augustus Bridge. */
function elbwiesen() {
  const fk = 38
  return flat(
    skyPrint(55, 9, 6, 'M0 7H14M4 10H20M40 22H50', sky),
    gulls(20, 14, 0.6),
    // the Kunstakademie and its ribbed glass dome under the gilded Fama
    solid('M0 46V34H20V46Z', sand),
    pen('M0 34H20M0 38H20', ink, 0.8),
    solid(windows(4, 1.6, 40, 5, 2, 3.4)),
    solid(box(5.6, 30, 8.8, 4), sand),
    pen(box(5.6, 30, 8.8, 4), ink, 0.7),
    solid('M5 30.4Q5 22.6 10 20.6Q15 22.6 15 30.4Z', white),
    pen('M5 30.4Q5 22.6 10 20.6Q15 22.6 15 30.4ZM7.4 30.4Q7.6 23.4 10 20.6Q12.4 23.4 12.6 30.4M10 20.6V30.4M5.6 26.4H14.4', ink, 0.6),
    pen('M10 20.6V17.4M8 17.6 10 18.8 12 17.6', sun, 1),
    disc(10, 16.6, 0.9, sun),
    // the Frauenkirche: the stone bell over its body, the four stair towers, the lantern
    solid(box(fk - 11, 34, 22, 12), sand),
    solid(`M${fk - 11.6} 34.6C${fk - 7} 34 ${fk - 5} 30.6 ${fk - 4.8} 25.6C${fk - 4.6} 19.4 ${fk - 2.4} 16 ${fk} 15.8C${fk + 2.4} 16 ${fk + 4.6} 19.4 ${fk + 4.8} 25.6C${fk + 5} 30.6 ${fk + 7} 34 ${fk + 11.6} 34.6Z`, sand),
    pen(`M${fk - 11.6} 34.6C${fk - 7} 34 ${fk - 5} 30.6 ${fk - 4.8} 25.6C${fk - 4.6} 19.4 ${fk - 2.4} 16 ${fk} 15.8C${fk + 2.4} 16 ${fk + 4.6} 19.4 ${fk + 4.8} 25.6C${fk + 5} 30.6 ${fk + 7} 34 ${fk + 11.6} 34.6M${fk - 12} 34.4H${fk + 12}M${fk - 4.6} 24.6Q${fk} 23.6 ${fk + 4.6} 24.6`, ink, 0.8),
    solid(box(fk - 1.8, 11.8, 3.6, 4.2), sand),
    pen(box(fk - 1.8, 11.8, 3.6, 4.2), ink, 0.6),
    solid(`M${fk - 2} 12Q${fk} 8.6 ${fk + 2} 12Z`),
    pen(`M${fk} 9.4V5.6M${fk - 1.2} 6.8H${fk + 1.2}`, ink, 0.7),
    solid(box(fk - 15, 31, 3.6, 15) + box(fk + 11.4, 31, 3.6, 15), sand),
    solid(`M${fk - 15.2} 31.2Q${fk - 15.2} 28 ${fk - 13.2} 27.4Q${fk - 11.2} 28 ${fk - 11.2} 31.2ZM${fk + 11.2} 31.2Q${fk + 11.2} 28 ${fk + 13.2} 27.4Q${fk + 15.2} 28 ${fk + 15.2} 31.2Z`),
    pen(`M${fk - 13.2} 27.4V25.4M${fk + 13.2} 27.4V25.4`, ink, 0.7),
    solid(arch(fk - 6.4, 44, 2.6, 5) + arch(fk + 3.8, 44, 2.6, 5) + arch(fk - 1.6, 46, 3.2, 7) + arch(fk - 14, 40, 1.6, 3.4) + arch(fk + 12.4, 40, 1.6, 3.4)),
    // the Hofkirche: its nave with the saints on the balustrade, the openwork tower
    solid('M54 46V34H76V46Z', sand),
    pen('M54 34H76', ink, 0.9),
    solid(repeat(5, (i) => box(55 + i * 4.6, 31, 1.2, 3) + circle(55.6 + i * 4.6, 30.4, 0.8))),
    solid(lancet(56, 44, 2.2, 6) + lancet(72, 44, 2.2, 6)),
    solid(box(62, 22, 10, 24), sand),
    solid(box(63, 14.6, 8, 7.6) + box(64.2, 9, 5.6, 5.8), sand),
    pen('M62 22H72M62 46V22M72 46V22M63 22V14.6H71V22M62.6 14.6H71.4M64.2 14.6V9H69.8V14.6M63.8 9H70.2', ink, 0.8),
    solid(arch(64.6, 20.6, 1.8, 4.4) + arch(67.6, 20.6, 1.8, 4.4) + arch(66.1, 13.4, 1.8, 3.4) + arch(65.4, 38, 3.2, 7)),
    solid('M64.6 9.2Q64.6 6.4 67 5.4Q69.4 6.4 69.4 9.2Z'),
    pen('M67 5.4V2.4', ink, 0.8),
    clock(67, 27, 2),
    // the Augustus Bridge's sandstone arches across the Elbe
    water(52),
    solid('M0 44.6H76V54H0Z', sand),
    solid(row(6, -4, 14, (x) => `M${x} 54V51.4Q${x} 47.6 ${n(x + 5)} 47.4Q${n(x + 10)} 47.6 ${n(x + 10)} 51.4V54Z`), accent),
    pen(row(6, -4, 14, (x) => `M${x} 54V51.4Q${x} 47.6 ${n(x + 5)} 47.4Q${n(x + 10)} 47.6 ${n(x + 10)} 51.4V54`), ink, 0.6),
    solid(row(5, 6, 14, (x) => `M${n(x - 0.6)} 54h5.2l-2.6 2.6Z`), sand),
    pen('M0 44.6H76M0 46.2H76', ink, 0.8),
    pen('M10 58h10M30 59h14M54 58h10M2 61h6', sun, 1.1),
    pen('M24 57h4M46 61h6M66 61h6', sky, 0.9),
    // the meadows on the near bank and the path down to the water
    solid('M0 76V64Q20 61 40 62.6Q60 64 76 61V76Z', dusk),
    pen('M0 64Q20 61 40 62.6Q60 64 76 61', accent, 1.2),
    solid('M30 76Q32 69 42 66Q48 64.2 52 63.6L55 63.8Q46 66 41 69.4Q37 72.4 38 76Z', sand),
    pen('M8 70v-2.4M12 73v-2.4M18 68v-2.4M22 74v-2.4M62 70v-2.4M66 74v-2.4M70 67v-2.4M58 74v-2.4M4 66v-2', accent, 0.9),
    disc(10, 67.4, 0.8, white), disc(20, 71, 0.8, sun), disc(64, 67.4, 0.8, white), disc(69, 71.6, 0.8, sun), disc(14, 75, 0.8, white), disc(60, 72, 0.8, white),
  )
}

function dampfer() {
  return flat(
    skyPrint(13, 14, 8, 'M0 28H10M26 6H40M58 6H76'),
    // the Hofkirche, the Frauenkirche's stone bell, the academy's glass dome, the Ständehaus
    solid('M10 42V22H17V42ZM11 22V14H16V22ZM12 14V9H15V14Z', sand),
    solid('M12 9 13.5 4.6 15 9Z'),
    solid(arch(12.2, 30, 2.6, 5) + arch(12.6, 20, 1.8, 3.6)),
    solid('M17 42V31H30V42Z', sand),
    pen('M17 31H30', ink, 0.9),
    solid(repeat(4, (i) => box(18 + i * 3.4, 28.4, 0.9, 2.6))),
    solid('M36 42V27H54V42Z', sand),
    solid('M35.6 28Q41 26.4 41.4 19Q41.8 11 45 9.6Q48.2 11 48.6 19Q49 26.4 54.4 28Z', sand),
    pen('M35.6 28Q41 26.4 41.4 19Q41.8 11 45 9.6Q48.2 11 48.6 19Q49 26.4 54.4 28M41.6 20H48.4', ink, 0.8),
    solid('M44 9.8V6.4H46V9.8ZM44.2 6.6Q45 4.4 45.8 6.6Z'),
    solid('M35 42V24.6L36.6 22.4 38.2 24.6V42ZM51.8 42V24.6L53.4 22.4 55 24.6V42Z', sand),
    pen('M35 24.6H38.2M51.8 24.6H55', ink, 0.8),
    solid(arch(43.4, 40, 3.2, 6) + arch(39, 36, 1.8, 4) + arch(49.2, 36, 1.8, 4)),
    solid('M58 42V34H68V42Z', sand),
    solid('M58.6 34Q63 26 67.4 34Z', white),
    pen('M58.6 34Q63 26 67.4 34M61 33Q63 28.6 65 33', ink, 0.7),
    pen('M63 28.4V25.6', ink, 1),
    solid('M69 42V20H74V42Z', sand),
    solid('M69 20 71.5 14 74 20Z'),
    // Brühl's Terrace and the river
    solid('M0 48V41H76V48Z', brick),
    pen('M0 41H76', ink, 1),
    pen(repeat(13, (i) => `M${2 + i * 6} 41V39`), ink, 0.8),
    water(48),
    // the paddle steamer
    solid('M4 60H64L59 66H9Z', white),
    pen('M8 64H60', ink, 1.6),
    solid(box(14, 54, 38, 6), white),
    pen(box(14, 54, 38, 6), ink, 0.7),
    solid(windows(9, 16, 56, 4, 2.2, 2.4)),
    solid(box(15, 51.6, 36, 2.4), accent),
    pen('M15 51.6V54M51 51.6V54', ink, 0.7),
    solid(box(36, 41, 4, 11)),
    pen('M36 44H40', sun, 1.4),
    solid('M18 60a7 7 0 0 1 14 0Z', accent),
    pen('M25 60V54.4M25 60 20.4 55.6M25 60 29.6 55.6M25 60 19 58M25 60 31 58', sky, 0.6),
    pen('M18 60a7 7 0 0 1 14 0', ink, 0.9),
    pen('M12 69H40M20 72H32M48 69H62', sun, 1.2),
  )
}

function semperoper() {
  return flat(
    skyPrint(62, 11, 7, 'M0 8H16M4 11H22M50 24H76'),
    gulls(4, 22, 0.7),
    // the stage house behind
    solid('M20 34 38 13 56 34Z', accent),
    pen('M20 34 38 13 56 34', ink, 0.9),
    // the curving wings, two storeys of round arches
    solid('M2 64V38Q16 32 28 32H48Q60 32 74 38V64Z', sand),
    solid('M2 38Q16 32 28 32V29.6Q15 30 2 35.6ZM74 38Q60 32 48 32V29.6Q61 30 74 35.6Z', accent),
    pen('M2 38Q16 32 28 32M48 32Q60 32 74 38M2 49H28M48 49H74', ink, 0.9),
    solid(both(arcade(4, 4.4, 47, 6, 3, 7) + arcade(4, 4, 63, 6, 3.8, 9), 38)),
    // the exedra and the panther quadriga on top
    solid(box(28, 22, 20, 42), sand),
    pen('M28 22V64M48 22V64M27 22H49', ink, 1),
    solid(arch(31, 50, 14, 26), dusk),
    pen('M33.4 50V32M38 50V27M42.6 50V32M31 40H45', sand, 0.9),
    solid(arch(33.4, 64, 9, 12)),
    solid('M30 21.6V19.6H46V21.6Z'),
    solid(both('M31 19.6Q31 16.6 33.6 16L35 14.4 35.6 16.6Q37 17 37 19.6Z', 38)),
    pen('M38 19.6V13.6M36.4 15.6 38 14.6 39.6 15.6', ink, 1),
    disc(38, 12.6, 1.1, ink),
    // Theaterplatz
    solid('M0 64H76V76H0Z'),
    pen('M4 68H30M46 68H72M10 72H66', sand, 0.9),
    pen('M8 64V57M68 64V57', ink, 0.9),
    disc(8, 56.4, 1.3, sun), disc(68, 56.4, 1.3, sun),
  )
}

/** The Frauenkirche front-on, every part drawn as its left half and mirrored about x = 100. */
function frauenkircheDresden() {
  return [
    // the stone bell: the skirt flaring out over the cornice, the shoulder, the gallery under the lantern
    line(both('M61 76C72 74.6 78 67 79 54C80 37 88 27.6 100 27')),
    line(both('M79.4 52Q90 49.6 100 49.6M85.4 37Q92 34.6 100 34.6'), 1.2),
    // the lantern, its cupola, the orb and cross
    line(both('M91.6 27V15H100M89.6 15H100M91.6 15Q93 8.6 100 7.6'), 1.5),
    line(openings(3, 93.5, 25, 5, 3, 8) + 'M100 7.6V.8M98 2.6H102', 1.1),
    // the body, its cornice and its portal under a curved pediment
    line(both('M60 120V80H100M57.6 80H100M59.4 76H100')),
    line(both(opening(66, 114, 6, 18) + opening(78, 114, 6, 18) + opening(66, 91, 6, 8) + opening(78, 91, 6, 8)), 1.2),
    line(opening(92, 120, 16, 24) + both('M87 92H100M87 92Q92 85.6 100 85.2'), 1.4),
    // the four stair towers at the corners, each with its cupola and spike
    line(both('M44 120V64H60M42.6 64H60'), 1.6),
    line(both('M45 64Q45 54.6 52 53Q59 54.6 59 64M50 53V48.4H54V53M49.2 48.4H54.8M52 48.4V43.6' + circle(52, 42.2, 1.4)), 1.25),
    line(both(opening(49, 88, 6, 12) + opening(49, 110, 6, 14)), 1.2),
    ground(120),
  ]
}

// Düsseldorf • Gehry's Zollhof under the Rheinturm, the Kö's canal, a boy cartwheeling on the promenade.
const rotate = (deg, x, y) => { const a = (deg * Math.PI) / 180, c = n(Math.cos(a)), s = n(Math.sin(a)); return [c, s, -s, c, x, y] }
const oval = (x, y, rx, ry) => `M${n(x - rx)} ${n(y)}a${rx} ${ry} 0 1 0 ${n(2 * rx)} 0a${rx} ${ry} 0 1 0 ${n(-2 * rx)} 0Z`

function zollhof() {
  const punched = (cells, frame) => flat(
    solid(cells.map(([x, y]) => box(x - 0.5, y - 0.5, 3.4, 4.2)).join(''), frame),
    solid(cells.map(([x, y]) => box(x, y, 2.4, 3.2)).join('')),
  )
  return flat(
    skyPrint(16, 14, 8, 'M0 28H12M28 8H46M36 11H52'),
    gulls(26, 26, 0.7),
    solid('M62 58V40H66V36H72V30H76V58Z', dusk),
    // the Rheinturm
    solid('M58 58 58.9 20H60.1L61 58Z', dusk),
    solid('M54 18.6Q54 15.2 59.5 14.6Q65 15.2 65 18.6Q65 21 59.5 21.4Q54 21 54 18.6Z', dusk),
    pen('M54.6 18H64.4', sky, 0.8),
    solid('M56.4 23.4Q59.5 22 62.6 23.4Q59.5 24.6 56.4 23.4Z', dusk),
    solid('M59.1 14.8 59.3 4H59.7L59.9 14.8Z', dusk),
    pen('M59.5 4V.6', ink, 0.7),
    // the white house, the steel house, the brick house
    solid('M3 59Q1 46 4 33Q9 27 15 29Q21 31 20.4 41Q20 51 21.6 59Z', white),
    pen('M3 59Q1 46 4 33Q9 27 15 29Q21 31 20.4 41Q20 51 21.6 59', ink, 0.8),
    punched([[5.4, 35], [10.4, 33.6], [15.2, 34.4], [5, 42], [10, 41], [15.2, 41.6], [5.4, 49], [10.2, 48.4], [15.4, 49], [5.8, 55]], ink),
    solid('M21.6 59Q24 46 22 34Q21 23 28.4 20.4Q36 19 37.6 27Q39 38 36.4 59Z', dusk),
    pen('M23 30Q30 27 37.2 30M22.4 38Q30 35 37.8 38M22.4 46Q30 43 37.6 46M23 53Q30 50 37 53', white, 1),
    pen('M21.6 59Q24 46 22 34Q21 23 28.4 20.4Q36 19 37.6 27Q39 38 36.4 59', ink, 0.8),
    solid('M36.4 59Q35 47 38.4 36Q41 28 47 28.6Q55 29.6 54.6 39Q54 50 56.4 59Z', brick),
    pen('M36.4 59Q35 47 38.4 36Q41 28 47 28.6Q55 29.6 54.6 39Q54 50 56.4 59', ink, 0.8),
    punched([[40.4, 34], [45.4, 32.6], [50.2, 33.6], [39.6, 41], [44.8, 40.2], [50, 41], [39.8, 48], [45, 47.6], [50.2, 48.4], [44.6, 54.6]], white),
    // the harbour
    solid('M0 58H76V61H0Z'),
    water(61),
    pen('M5 64h12M8 67h8M24 64h12M28 67h6M40 64h14M44 67h8', white, 1),
    pen('M40 70h8M8 71h6', brick, 1.2),
  )
}

function koe() {
  const tree = (x, y, r) => flat(pen(`M${x} ${n(y + r * 0.6)}V${n(y + r * 1.8)}`, ink, n(r * 0.24)), disc(x, y, r, accent), disc(n(x - r * 0.3), n(y - r * 0.25), n(r * 0.55), dusk))
  return flat(
    skyPrint(58, 11, 7, 'M0 8H18M6 11H24M44 24H76'),
    // the shop fronts down either side, their awnings
    solid('M0 40V12H12V16H22V40ZM76 40V12H64V16H54V40Z', sand),
    solid(windows(2, 2, 16, 5, 2.4, 3.6) + windows(2, 2, 23, 5, 2.4, 3.6) + windows(2, 67, 16, 5, 2.4, 3.6) + windows(2, 67, 23, 5, 2.4, 3.6) + windows(2, 13, 20, 4, 2, 3) + windows(2, 57, 20, 4, 2, 3)),
    solid('M0 31H22L21 34H0ZM76 31H54L55 34H76Z', brick),
    pen('M2 34V31M6 34V31M10 34V31M14 34V31M18 34V31M74 34V31M70 34V31M66 34V31M62 34V31M58 34V31', white, 0.8),
    // the Triton fountain at the head of the canal
    solid('M33 38Q34 33 38 33Q42 33 43 38Z', dusk),
    pen('M38 33V27M38 28Q34 29 33 33M38 28Q42 29 43 33', white, 0.9),
    // the avenue, the canal and the bridge over it
    solid('M0 76V38H34L10 76ZM76 76V38H42L66 76Z', sand),
    solid('M34 38H42L66 76H10Z', accent),
    pen('M34 38 10 76M42 38 66 76', ink, 0.9),
    pen('M36 44h4M33 50h10M30 57h6M42 57h4M26 65h8M44 66h10M22 72h10', sky, 0.9),
    pen('M37 41h2M36 47h4M38 61h3M37 69h6', sun, 1.2),
    solid('M22 52H54V55.4H22Z', sand),
    solid('M27 55.4H49Q46 52 38 52.4Q30 52 27 55.4Z', sand),
    pen('M22 52H54', ink, 0.9),
    pen('M24 52V49.6M28 52V49.6M32 52V49.6M36 52V49.6M40 52V49.6M44 52V49.6M48 52V49.6M52 52V49.6M22 49.6H54', ink, 0.7),
    solid('M27 55.4Q38 50.6 49 55.4V56.6Q38 52 27 56.6Z'),
    // the chestnuts along both banks
    tree(24, 36, 3.2), tree(52, 36, 3.2), tree(18, 40, 4.4), tree(58, 40, 4.4),
    tree(11, 46, 6), tree(65, 46, 6), tree(2, 56, 8), tree(74, 56, 8),
  )
}

function radschlag() {
  // the Radschläger, drawn upright and turned over into the wheel
  const boy = flat(
    pen('M-1.6-1 -6.4 9.6M1.6-1 6.4 9.6', ink, 3),
    solid('M-8.6 9.4h4.2v2.2h-4.6ZM4.4 9.4h4.2l.4 2.2H4.4Z'),
    pen('M-2.2-9.6-8.4-16.6M2.2-9.6 8.4-16.6', brick, 2.2),
    disc(-8.8, -17.2, 1.7, ink), disc(8.8, -17.2, 1.7, ink),
    disc(-8.8, -17.2, 1.1, white), disc(8.8, -17.2, 1.1, white),
    solid('M-2.8-11.2Q0-12.4 2.8-11.2L2.4-.4H-2.4Z', brick),
    disc(0, -14.4, 3.2, ink),
    disc(0, -14, 2.4, white),
    solid('M-2.8-14.4Q0-19 2.8-14.4Q1.4-16.2 0-16.2Q-1.4-16.2-2.8-14.4Z'),
  )
  return flat(
    skyPrint(14, 24, 10, 'M24 8H44M32 11H50M0 38H8'),
    gulls(28, 18, 0.75),
    // the far bank and the Rhine
    solid('M0 48 12 45 26 47 40 44V50H0Z', dusk),
    solid('M0 49H42V58H0Z', accent),
    pen('M2 52h10M18 54h12M6 56h8M30 51h8', sky, 0.9),
    pen('M6 51h8M9 53.6h4', sun, 1.2),
    // the Schlossturm and St. Lambertus with its twisted spire
    solid('M38 58V40H76V58Z', dusk),
    solid('M42 58V30H52V58Z', sand),
    solid('M41 30.6Q41 24 47 22.4Q53 24 53 30.6Z', accent),
    solid('M45.6 22.6V19H48.4V22.6Z', sand),
    solid('M45.8 19.2Q47 15 48.2 19.2Z', accent),
    pen('M47 15.4V13M41 30.6H53M42 44H52', ink, 0.9),
    solid(arch(45.4, 40, 3.2, 5) + arch(45.4, 52, 3.2, 5)),
    solid('M56 58V36L59 33H74V58Z', brick),
    solid('M61 36V24H69V36Z', brick),
    solid('M60.6 24.4 65 1.6 69.4 24.4Z'),
    pen('M62 22Q64 14 63.8 6M64.6 23Q67 15 65.6 5M66.8 23.4Q68.6 17 67 10', dusk, 0.8),
    pen('M56 36H74M61 30H69', ink, 0.9),
    solid(lancet(58.6, 52, 2.6, 8) + lancet(70, 52, 2.6, 8) + lancet(64, 34, 2, 5)),
    // the promenade and the cartwheeling boy
    solid('M0 58H76V76H0Z', sand),
    pen('M0 58H76', ink, 1.2),
    pen('M0 64H76M0 70H76M10 58V64M30 58V64M50 58V64M70 58V64M20 64V70M40 64V70M60 64V70M4 70V76M24 70V76M44 70V76M64 70V76', brick, 0.5),
    ...group(rotate(160, 21, 51), boy),
  )
}

function zollhofPlate() {
  const rows = (cells) => cells.map(([x, y]) => rect(x, y, 5, 7)).join('')
  return [
    // the Rheinturm
    line('M157 112 158.6 34M161.4 34 163 112'),
    line('M148 28Q148 20 160 19Q172 20 172 28Q172 33 160 34Q148 33 148 28ZM151 39Q160 41.6 169 39', 1.5),
    line('M160 19V2M149 26H171', 1.2),
    // the white house, the steel house, the brick house
    line('M12 112Q8 80 13 52Q22 40 36 44Q52 48 50 70Q48 92 52 112'),
    line(rows([[17, 56], [28, 54], [39, 56], [16, 70], [27, 69], [38, 70], [17, 84], [28, 84], [39, 85], [18, 98], [29, 98], [40, 99]]), 1.15),
    line('M54 112Q58 88 55 62Q52 34 70 28Q90 24 96 42Q100 60 96 84Q94 100 98 112'),
    line('M57 50Q76 44 97 50M56 64Q76 58 98 64M57 78Q76 72 97 78M58 92Q76 86 96 92M60 104Q76 98 96 104', 1.1),
    line('M102 112Q98 92 102 70Q106 52 120 50Q136 50 138 66Q140 86 144 112'),
    line(rows([[107, 60], [118, 58], [129, 60], [106, 74], [117, 73], [128, 74], [107, 88], [118, 88], [129, 89], [108, 101], [119, 101], [130, 102]]), 1.15),
    line('M2 112H198', 1.6),
    river(118),
  ]
}

// Heidelberg • the castle ruin over the old town, the bridge gate on the Neckar, the Great Tun.
function schloss() {
  const gable = (x) => `M${x} 22V18q2 0 2-2V14q2 0 2-2V10h6v2q0 2 2 2v2q0 2 2 2v4Z`
  return flat(
    skyPrint(64, 11, 7, 'M0 8H18M4 11H22M44 26H58'),
    // the wooded hill
    solid('M0 46V24Q10 14 24 13Q40 12 52 18Q64 22 76 18V46Z', accent),
    solid('M58 20q3-4 7-2 4-3 7 1 4 0 4 4V30H58Z', dusk),
    // the Dicker Turm, the palace's gables, the roofless wing, the bell tower
    solid('M3 40V23L5 21.4 7 22.6 9 20.8 11 22.4 13 21 15 22.4V40Z', brick),
    pen('M3 28Q9 30 15 28M3 35Q9 37 15 35', sand, 0.8),
    solid(arch(7.6, 33, 2.6, 4)),
    solid(gable(17) + gable(29) + 'M15 22H43V40H15Z', brick),
    solid(windows(4, 17, 25, 6.4, 2.4, 3.6) + windows(4, 17, 32, 6.4, 2.4, 3.6) + box(20.8, 14, 1.6, 2.6) + box(32.8, 14, 1.6, 2.6)),
    pen(gable(17) + gable(29), ink, 0.7),
    solid('M43 40V22H56V40Z', brick),
    solid(arcade(3, 44.6, 29, 4, 2.6, 5) + arcade(3, 44.6, 37, 4, 2.6, 5), sky),
    pen('M43 22H56', ink, 0.9),
    solid('M56 40V14H62V40Z', brick),
    solid('M56.6 14 57 10H61L61.4 14Z', brick),
    solid('M57 10Q59 5 61 10Z'),
    pen('M59 6V3.4', ink, 0.9),
    solid(arch(57.8, 22, 2.4, 4) + arch(57.8, 32, 2.4, 4)),
    solid('M0 40H66V44H0Z', sand),
    pen('M0 40H66', ink, 0.9),
    // the old town and the Heiliggeistkirche's tower
    solid('M0 60V49L6 45 12 49V60ZM12 60V50L18 46 24 50V60ZM48 60V50L54 46 60 50V60ZM60 60V48L67 44 74 48V60ZM74 60V48H76V60Z', white),
    solid('M-1 49.4 6 44.4 13 49.4ZM11 50.4 18 45.4 25 50.4ZM47 50.4 54 45.4 61 50.4ZM59 48.4 67 43.4 75 48.4Z', brick),
    solid(windows(2, 2, 52, 5, 2, 3) + windows(2, 14, 53, 5, 2, 3) + windows(2, 50, 53, 5, 2, 3) + windows(2, 63, 51, 5, 2, 3)),
    solid('M24 60V48H48V60Z', sand),
    solid('M23 48.6 28 43H44L49 48.6Z'),
    solid(lancet(27, 58, 2.6, 6) + lancet(33, 58, 2.6, 6) + lancet(39, 58, 2.6, 6)),
    solid('M42 60V34H48V60Z', sand),
    solid('M41.4 34.4Q41.4 30 45 28.6Q48.6 30 48.6 34.4Z', accent),
    solid('M44 28.8V26H46V28.8ZM44.2 26.2Q45 23.4 45.8 26.2Z', accent),
    pen('M45 23.6V21.6M42 40H48', ink, 0.9),
    solid(arch(43.8, 39, 2.4, 3.6)),
    water(60),
    pen('M8 63h10M12 66h6M40 63h12M44 66h8M60 64h10', sun, 1.2),
  )
}

function brueckentor() {
  const tower = (x) => flat(
    solid(box(x, 22, 9, 30), white),
    pen(`M${x} 22V52M${x + 9} 22V52M${x} 30Q${n(x + 4.5)} 32 ${x + 9} 30`, ink, 0.8),
    solid(`M${n(x - 0.6)} 22.4Q${n(x - 0.6)} 16 ${n(x + 4.5)} 14Q${n(x + 9.6)} 16 ${n(x + 9.6)} 22.4Z`),
    solid(`M${n(x + 3.6)} 14.4Q${n(x + 4.5)} 10.4 ${n(x + 5.4)} 14.4Z`),
    pen(`M${n(x + 4.5)} 11V6.4`, ink, 0.9),
    disc(n(x + 4.5), 6.2, 0.9, sun),
    solid(box(n(x + 3.4), 36, 2.2, 4)),
  )
  return flat(
    skyPrint(64, 12, 7, 'M0 8H16M30 6H48M40 9H58'),
    gulls(20, 4, 0.7),
    // the hill, the castle on it, the roofs below
    solid('M0 44V26Q16 16 36 20Q54 24 76 18V44Z', dusk),
    solid('M42 29V23H45V19.6H48V23H52V21L56 18 60 21V24H62V21.6L63.6 19 65.2 21.6V29Z', sand),
    solid(windows(3, 46, 25, 4, 1.4, 2) + box(62.8, 23, 1.4, 2)),
    solid('M0 46V38L5 35 10 38H14L19 35 24 38V46ZM36 46V38L42 34 48 38H52L58 34 64 38H68L72 35 76 38V46Z', white),
    solid('M-1 38.4 5 34.4 11 38.4ZM13 38.4 19 34.4 25 38.4ZM35 38.4 42 33.4 49 38.4ZM51 38.4 58 33.4 65 38.4ZM67 38.4 72 34.4 77 38.4Z', brick),
    // the gate and its two white towers
    solid(box(17, 28, 10, 24), white),
    solid('M16.4 28.6 22 24 27.6 28.6Z'),
    solid(arch(18.6, 52, 6.8, 9)),
    pen('M17 36H27', ink, 0.8),
    solid(box(20.6, 31, 2.8, 3)),
    tower(9), tower(26),
    // the old bridge's red sandstone arches
    water(58),
    solid('M27 60V44H76V60Z', brick),
    solid(arch(33, 60, 13, 12) + arch(51, 60, 13, 12) + arch(69, 60, 13, 12), accent),
    pen('M33 58h13M51 58h13M69 58h7M35 55h9M53 55h9M71 55h5', sky, 0.8),
    solid('M27 44V41H76V44Z', brick),
    pen('M27 41H76M27 44H76', ink, 0.8),
    pen(repeat(12, (i) => `M${28 + i * 4} 41V39.4`), brick, 1),
    pen('M27 39.4H76', brick, 1),
    solid('M46 60l2.5-5 2.5 5ZM64 60l2.5-5 2.5 5Z', sand),
    pen('M6 63h14M10 66h8M36 64h10M56 64h10M42 68h6', sun, 1.2),
    pen('M12 68h6M60 68h6', white, 1),
  )
}

function weinfass() {
  const face = oval(30, 42, 18, 24)
  const staves = repeat(7, (i) => { const x = 16 + i * 4.67, dy = n(24 * Math.sqrt(Math.max(0, 1 - ((x - 30) / 18) ** 2)) - 1.4); return `M${n(x)} ${n(42 - dy)}V${n(42 + dy)}` })
  return flat(
    solid('M0 0H76V76H0Z'),
    // the cellar's vaults
    pen('M-2 30Q14 4 38 4Q62 4 78 30M-2 40Q6 22 20 16', sand, 0.9),
    pen('M54 18Q70 24 78 40', sand, 0.9),
    // the barrel's long side, its hoops and staves
    solid('M30 18 78 15V69L30 66Z', brick),
    pen('M34 26 78 24.4M34 34 78 33.4M34 50 78 50.6M34 58 78 59.6', ink, 0.6),
    pen('M44 17.2Q53 42 44 66.8M58 16.4Q67 42 58 67.6M72 15.4Q81 42 72 68.6', ink, 2),
    // the head, ringed and carved
    solid(face, sand),
    pen(staves, brick, 0.6),
    pen(oval(30, 42, 15.4, 20.6), brick, 1),
    pen(face, ink, 2.4),
    disc(30, 40, 4.6, sun),
    pen(circle(30, 40, 4.6) + circle(30, 40, 2), ink, 0.8),
    solid(box(28.4, 58, 3.2, 3.6), sun),
    // the dance floor on top and the stair up to it
    solid('M22 15.4H78V17.6H22Z', sand),
    pen('M22 10.6H78M24 15.4V10.6M30 15.4V10.6M36 15.4V10.6M42 15.4V10.6M48 15.4V10.6M54 15.4V10.6M60 15.4V10.6M66 15.4V10.6M72 15.4V10.6', sand, 0.8),
    pen('M1 70 13.4 16.4M6 70 18.4 16.4', sand, 1),
    pen(repeat(9, (i) => { const y = 66 - i * 6, x = 1 + (70 - y) * (12.4 / 53.6); return `M${n(x)} ${y}h5` }), sand, 0.8),
    // the floor and a visitor for scale
    solid('M0 68H76V76H0Z', brick),
    pen('M0 68H76M8 72H30M44 72H70', sand, 0.8),
    solid('M61.4 68V62.6Q61.4 61 63 61Q64.6 61 64.6 62.6V68Z', white),
    disc(63, 59.4, 1.3, white),
  )
}

function schlossPlate() {
  const gable = (x) => `M${x} 66V58a4 4 0 0 0 4-4V48a4 4 0 0 0 4-4V38h12v6a4 4 0 0 0 4 4v6a4 4 0 0 0 4 4v8`
  return [
    // the Dicker Turm
    line('M18 120V64L22 60 26 63 31 58 35 62 40 59 45 63 50 60V120'),
    line('M18 84Q34 90 50 84M18 102Q34 108 50 102' + opening(30, 100, 8, 12) + opening(30, 78, 6, 9), 1.25),
    // the palace and its two scroll gables
    line(`M50 120V66H122V120${gable(54)}${gable(90)}`),
    line(panes(5, 56, 74, 13.6, 6, 10) + panes(5, 56, 92, 13.6, 6, 10) + opening(80, 120, 12, 16) + panes(1, 63, 46, 0, 4, 7) + panes(1, 99, 46, 0, 4, 7), 1.15),
    // the bell tower
    line('M126 120V42H142V120M128 42V32H140V42M128 32Q134 22 140 32M134 26V18', 1.6),
    line(opening(131, 66, 6, 10) + opening(131, 92, 6, 10) + opening(131.5, 40, 5, 6), 1.15),
    // the split powder tower and its fallen half
    line('M150 120V76L155 70 159 76 164 66 168 74 174 68V120', 1.6),
    line('M174 120 178 98H192L195 120M180 104H190M181 112H192', 1.4),
    line('M150 92Q162 96 174 92M150 108Q162 112 174 108', 1.1),
    ground(120),
  ]
}

// Zurich • the Grossmünster over the Limmat, St. Peter's great clock, sails on the lake under the Alps.
function swan(x, y, s = 1) {
  return place(x, y, flat(
    solid('M-5 0Q-4.6-3 .4-2.6Q3.2-2.2 3.6-4.6L4.6-4Q4.6-.4 2.6.8H-3.4Q-5 .8-5 0Z', white),
    pen('M3.6-3.2Q4.8-7.4 2.6-8.4', white, 1.1),
    solid('M2.8-8.8 .8-8 2.6-7.4Z', sun),
  ), s)
}

function grossmuenster() {
  const tower = (x) => flat(
    solid(box(x, 24, 10, 32), sand),
    solid(box(x + 1.4, 13, 7.2, 11.4), sand),
    solid(`M${x + 1} 13.4Q${x + 1} 7 ${x + 5} 4Q${x + 9} 7 ${x + 9} 13.4Z`),
    pen(`M${x + 5} 4V1.6M${x} 24H${x + 10}M${x + 1} 13.4H${x + 9}`, ink, 0.9),
    disc(x + 5, 1.6, 0.8, sun),
    solid(arch(x + 2.6, 22, 1.8, 5) + arch(x + 5.6, 22, 1.8, 5) + arch(x + 3.6, 46, 2.8, 6)),
    clock(x + 5, 30, 2.4),
  )
  return flat(
    skyPrint(14, 15, 8, 'M0 28H10M26 7H34M56 10H76'),
    gulls(58, 22, 0.75),
    // the church between its towers, the houses along the quay
    solid('M14 56V38H62V56Z', sand),
    solid('M13 38.6 18 34H58L63 38.6Z'),
    solid('M33 40 38 33 43 40Z', sand),
    pen('M33 40 38 33 43 40', ink, 0.8),
    solid(arch(36, 50, 4, 8) + windows(2, 16, 42, 4.6, 2.2, 6) + windows(2, 54.6, 42, 4.6, 2.2, 6)),
    tower(23), tower(43),
    solid('M0 56V36H13V56Z', white),
    solid('M-1 36.6 6.5 30 14 36.6Z', brick),
    solid('M63 56V34H76V56Z', sun),
    solid('M62 34.6 69.5 28 77 34.6Z'),
    solid(windows(2, 2, 40, 5, 2.4, 3.6) + windows(2, 2, 47, 5, 2.4, 3.6) + windows(2, 65, 38, 5, 2.4, 3.6) + windows(2, 65, 45, 5, 2.4, 3.6)),
    // the Limmatquai and the river
    solid('M0 55H76V58H0Z'),
    water(58),
    pen('M24 61h10M28 64h6M44 61h10M46 64h6', sand, 1.1),
    swan(20, 70, 0.9), swan(58, 66, 0.75),
  )
}

function stPeter() {
  return flat(
    skyPrint(12, 13, 7, 'M0 26H8M22 6H36M46 30H54'),
    gulls(4, 34, 0.7),
    // the Fraumünster's needle spire
    solid('M57 56V27H63V56Z', sand),
    solid('M56.6 27.4 60 1 63.4 27.4Z', accent),
    pen('M57 27.4H63', ink, 0.9),
    disc(60, 31, 1.6, ink), disc(60, 31, 1, white),
    // St. Peter and the largest church clock face in Europe
    solid(box(21, 22, 22, 46), sand),
    solid('M20 22.4 22 18H42L44 22.4Z'),
    solid('M23 18.4 32 2 41 18.4Z', accent),
    pen('M32 2V-.4M23 18.4H41M21 22V68M43 22V68', ink, 0.9),
    solid('M23 18.4 24.4 14.4 25.8 18.4ZM38.2 18.4 39.6 14.4 41 18.4Z'),
    disc(32, 34, 9, ink),
    pen(radial(12, (a) => { const [x0, y0] = polar(32, 34, 6.6, a), [x1, y1] = polar(32, 34, 8.2, a); return `M${x0} ${y0}L${x1} ${y1}` }), sun, 1.1),
    pen(circle(32, 34, 9), sun, 0.7),
    pen('M32 34 28.4 30.4M32 34 36.8 29.2', sun, 1.4),
    disc(32, 34, 1, sun),
    solid(lancet(29.6, 54, 4.8, 9)),
    // roofs of the old town round it
    solid('M0 76V54L7 47 14 54V76ZM14 76V58L20 52 26 58V76ZM38 76V58L46 50 54 58V76ZM54 76V56L61 50 68 56V76ZM68 76V54L76 48V76Z', white),
    solid('M-1 54.4 7 46 15 54.4ZM13 58.4 20 51 27 58.4ZM37 58.4 46 49 55 58.4ZM53 56.4 61 49 69 56.4ZM67 54.4 76 47 77 48V54.4Z', brick),
    solid(windows(2, 3, 58, 5, 2.2, 3.4) + windows(2, 3, 65, 5, 2.2, 3.4) + windows(2, 16, 62, 5, 2.2, 3.4) + windows(3, 40, 62, 5, 2.2, 3.4) + windows(2, 56, 60, 5, 2.2, 3.4) + windows(2, 56, 67, 5, 2.2, 3.4) + windows(1, 71, 58, 0, 2.2, 3.4)),
    solid('M26 76V66H38V76Z', sand),
    solid('M25 66.6 32 61 39 66.6Z', brick),
    solid(windows(2, 28.4, 69, 5, 2.2, 3.4)),
  )
}

function zuerisee() {
  const sail = (x, y, s) => place(x, y, flat(
    solid('M0 0V-22L-11 0Z', white),
    solid('M1.2 0V-18Q7 -10 8 -1Z', white),
    pen('M.6 1V-23', ink, 0.9),
    solid('M-10 1H10L7.6 4H-7.6Z', brick),
  ), s)
  return flat(
    skyPrint(60, 12, 7, 'M0 8H20M6 11H26M36 20H48'),
    // the Alps over the far shore
    solid('M0 46V34L8 28 13 31 22 20 30 28 36 24 44 32 50 27 58 33 66 26 76 33V46Z', dusk),
    solid('M19.4 23.4 22 20 24.6 23 22.6 24 21.4 22.8ZM33.6 26 36 24 38.6 26.6 36.4 27ZM63.6 28 66 26 68.4 28.4 66 29.2ZM5.8 29.8 8 28 10 29.6 8.4 30.6Z', white),
    solid('M0 46Q12 39 28 44V47H0ZM50 47V44Q62 38 76 41V47Z', accent),
    water(46),
    pen('M54 50h10M58 53h6M4 52h10', sun, 1.2),
    sail(24, 60, 0.95),
    sail(52, 53, 0.55),
    // the near shore, a jetty and a swan
    solid('M0 68H30V70.4H0Z', sand),
    pen('M4 70.4V75M12 70.4V75M20 70.4V75M28 70.4V75', sand, 1.2),
    pen('M0 68H30', ink, 0.8),
    swan(60, 68, 1.2),
  )
}

function grossmuensterPlate() {
  const tower = (x) => [
    line(`M${x} 120V54H${x + 24}V120M${x + 3} 54V30H${x + 21}V54M${x + 1} 30H${x + 23}`),
    line(`M${x + 3} 30Q${x + 3} 15 ${x + 12} 9Q${x + 21} 15 ${x + 21} 30M${x + 12} 9V4` + circle(x + 12, 2.6, 1.4), 1.6),
    line(circle(x + 12, 66, 5) + `M${x + 12} 63V66H${x + 14}M${x} 78H${x + 24}` + openings(2, x + 7, 50, 6, 4, 13) + opening(x + 8, 108, 8, 18), 1.2),
  ]
  return [
    ...tower(64), ...tower(112),
    line('M88 120V74L100 64 112 74V120'),
    line(opening(94, 120, 12, 22) + circle(100, 88, 5), 1.3),
    // the nave either side, the quay houses
    line('M30 120V88L40 80H64M136 80H160L170 88V120', 1.6),
    line(openings(3, 36, 114, 9, 5, 14) + openings(3, 140, 114, 9, 5, 14), 1.2),
    line('M2 120V94L14 84 26 94V120M174 120V92L186 82 198 92V120', 1.3),
    river(120),
  ]
}

// Geneva • the Jet d'Eau, the flower clock in the Jardin Anglais, St-Pierre over the old town.
/** The Jet d'Eau filling the frame: a white column off the end of the jetty, its crown bent over by the wind and the spray falling away downwind. */
function jetDeau() {
  const column = 'M33 57.4 32 12Q32.2 5.6 35.4 4.6Q38.8 5 39.6 10.4Q39.8 13.6 38 16.4L36 57.4Z'
  const veil = 'M37.4 5.6Q42.6 6.6 45 14Q47.4 22 51.6 30Q56 38 58.6 45Q61 51 64 57.4H43Q41.4 48 40.4 38Q39.4 26 38.4 16Z'
  return flat(
    solid('M0 0H76V76H0Z', dusk),
    disc(61, 14, 7.4, sun),
    pen('M0 9H14M4 12H22M50 27H64M58 30H76', sky, 0.85),
    // the Salève across the lake, the Eaux-Vives shore at its foot
    solid('M0 57V48Q8 44 18 44.6Q24 45 28 47V57ZM40 57V44Q48 38 60 37.6Q70 37.4 76 39V57Z', sky),
    solid('M0 57V51H4V49H9V51.4H14V48.6H18V51H23V50H27V57ZM44 57V50H48V48H53V50.4H58V49H63V51H68V48.4H76V57Z', accent),
    water(56),
    // the plume: the spray blown off downwind, the column, its crown and the foam at its foot
    { d: veil, fill: white, o: 0.5 },
    { d: 'M39.6 10Q43.6 19 46.4 28Q49 34.6 52 40Q47.6 36 45 29Q42.6 22 40 15Z', fill: white, o: 0.85 },
    solid(column, white),
    pen('M34.5 54V15', sky, 0.7),
    solid(circle(50.4, 24.6, 0.7) + circle(54.6, 32.4, 0.7) + circle(58.2, 39.6, 0.7) + circle(61.4, 46.6, 0.7) + circle(64.6, 52.6, 0.7) + circle(47.6, 17.6, 0.6) + circle(56, 47, 0.6) + circle(52, 41.4, 0.6), white),
    solid('M27.6 57.6Q29.4 53.4 32.4 54.2Q34 50.6 35.8 54Q39 53 41.4 57.6Z', white),
    // the jetty from the shore and its little lighthouse; the jet's reflection
    solid('M0 56.6H28V59.6H0Z'),
    pen(repeat(7, (i) => `M${2 + i * 4.2} 59.6V62`), ink, 0.9),
    solid(box(19, 49, 3.6, 7.6), white),
    pen(box(19, 49, 3.6, 7.6), ink, 0.6),
    solid('M18.4 49.2 20.8 45.6 23.2 49.2Z', brick),
    pen('M19 52.6H22.6', brick, 0.9),
    pen('M34.4 61V66M33.2 68.4H36M34 70.6h1.4', white, 1.1),
    pen('M42 64H58M46 67H54M6 66H18M10 69H16M50 72H64', sun, 1.1),
  )
}

function horloge() {
  const ring = (r, k) => radial(k, (a) => circle(...polar(0, 0, r, a), 0.55))
  const onDial = (f, deg) => { const a = (deg * Math.PI) / 180; return `${n(38 + 23 * f * Math.cos(a))} ${n(52 + 14 * f * Math.sin(a))}` }
  return flat(
    skyPrint(62, 8, 6, 'M0 6H18M4 9H22M38 4H50'),
    // the far shore, the lake and the jet on it
    solid('M0 22 10 17 22 20 36 15 50 19 64 16 76 20V24H0Z', dusk),
    solid('M0 23H76V30H0Z', accent),
    solid('M38.6 24 38.9 11.6Q39.2 10.4 39.8 11.4Q41 17 44 22Q41.6 19.6 40 15.6L39.6 24Z', white),
    pen('M6 26H18M50 27H62', sky, 0.8),
    // the lawn and the trees either side
    solid('M0 30H76V76H0Z', dusk),
    solid('M0 42V18Q6 12 12 16Q19 14 19 22Q23 28 15 33Q9 40 0 42Z', accent),
    solid('M76 42V18Q70 12 64 16Q57 14 57 22Q53 28 61 33Q67 40 76 42Z', accent),
    pen('M7 44V36M69 44V36', ink, 1.4),
    // the clock of flowers: a red rim, a ring of marigolds, a pale dial
    solid(oval(38, 52, 32, 20), brick),
    ...group([1, 0, 0, 0.62, 38, 52], solid(ring(29.6, 36), white)),
    solid(oval(38, 52, 28, 17.2), sun),
    solid(oval(38, 52, 24.4, 14.8), white),
    ...group([1, 0, 0, 0.6, 38, 52], solid(radial(12, (a) => circle(...polar(0, 0, 20.6, a), 1.5)), accent)),
    pen(`M38 52L${onDial(0.55, -150)}`, ink, 2.4),
    pen(`M38 52L${onDial(0.86, -30)}`, ink, 1.6),
    pen(`M38 52L${onDial(0.9, 100)}`, brick, 0.8),
    disc(38, 52, 1.6, ink),
    // the hedge in front
    solid('M0 76V71Q20 67 38 69Q56 67 76 71V76Z', accent),
  )
}

function stPierre() {
  const house = (x, w, top, wall) => flat(
    solid(box(x, top, w, 66 - top), wall),
    solid(`M${n(x - 0.8)} ${n(top + 0.4)}L${n(x + w / 2)} ${n(top - 3.6)}L${n(x + w + 0.8)} ${n(top + 0.4)}Z`, brick),
    solid(windows(Math.max(1, Math.floor(w / 4.4)), n(x + 1.4), top + 3, 4.4, 2, 2.8)),
  )
  return flat(
    skyPrint(13, 14, 8, 'M0 28H8M24 6H34M58 10H76'),
    gulls(58, 22, 0.75),
    // the cathedral: two square towers, the green needle between them
    solid('M18 44V30H60V44Z', sand),
    solid('M17 30.4 22 26H56L61 30.4Z'),
    solid(box(22, 14, 10, 30) + box(46, 14, 10, 30), sand),
    solid('M21.4 14.4 27 10.4 32.6 14.4ZM45.4 14.4 51 10.4 56.6 14.4Z'),
    pen('M22 14V44M32 14V44M46 14V44M56 14V44M22 22H32M46 22H56', ink, 0.8),
    solid(arcade(2, 24.2, 21, 3.4, 2, 5) + arcade(2, 48.2, 21, 3.4, 2, 5) + lancet(25.6, 38, 2.8, 8) + lancet(49.6, 38, 2.8, 8)),
    solid('M36.4 30V22H41.6V30Z', sand),
    pen('M36.4 22H41.6M36.4 26H41.6', ink, 0.8),
    solid('M36 22.4 39 1.6 42 22.4Z', accent),
    pen('M39 1.6V-.4', ink, 0.8),
    disc(39, 1.4, 0.9, sun),
    // the old town stepping down to the lake, the Treille's chestnuts
    house(0, 10, 46, white), house(10, 12, 50, sun), house(22, 10, 48, white), house(32, 12, 52, sand),
    house(44, 10, 47, white), house(54, 11, 50, sun), house(65, 11, 46, white),
    solid('M-2 62Q4 54 10 58Q16 52 22 58Q26 56 28 62V66H-2Z', accent),
    solid('M56 62Q60 55 66 58Q72 53 78 58V66H56Z', accent),
    solid('M0 64H76V67H0Z'),
    water(67),
    pen('M30 70h12M34 73h6M8 71h10', sun, 1.2),
  )
}

/** St-Pierre from the Cour Saint-Pierre: Alfieri's columned portico and its dome, the two transept towers either side, the copper spire behind; mirrored about x = 100. */
function stPierrePlate() {
  const column = (x) => `M${n(x - 2.2)} 112V81M${n(x + 2.2)} 112V81M${n(x - 3.4)} 81H${n(x + 3.4)}M${n(x - 3)} 78.6H${n(x + 3)}M${n(x - 3.2)} 112H${n(x + 3.2)}`
  return [
    // the spire rising behind the dome, the dome on its drum, the lantern
    line('M97.4 20 100 1.4 102.6 20', 1.3),
    line(both('M83 60.8V42M81 42H100M82 42Q83.6 27.4 100 26.4'), 1.6),
    line(both('M84.4 38H100' + opening(86.4, 53, 3, 7.5) + opening(93, 53, 3, 7.5)), 1.15),
    line(both('M96 26.4V20H100M95 20H100'), 1.3),
    // the portico: steps, six columns, the entablature and the pediment
    line(both('M60 120V116H100M62.6 116V112H100M61 78.6H100M61 72H100M61 72V78.6M58.4 72 100 53')),
    line(both(column(70) + column(82) + column(94)), 1.2),
    line(opening(96.6, 112, 6.8, 18), 1.15),
    // the transept towers either side, their belfries and low pyramid roofs
    line(both('M30 120V30H56V120M28 30H58M29.6 30 43 20.4 56.4 30M43 20.4V16.6')),
    line(both(opening(35.4, 50, 6, 13) + opening(44.6, 50, 6, 13) + 'M30 54H56' + opening(40, 82, 6, 14) + opening(40, 112, 6, 14)), 1.2),
    // the old town's roofs at the foot of the hill
    line(both('M2 120V98L12 90 22 98V120M2 98H22' + panes(2, 5.6, 103, 9, 3.8, 5.6) + panes(2, 5.6, 112, 9, 3.8, 5.6)), 1.25),
    ground(120),
  ]
}

// Bern • the Zytglogge over the Kramgasse arcades, swimmers drifting down the Aare, a bear at the Bärenpark.
function zytglogge() {
  const side = (x, w) => flat(
    solid(box(x, 28, w, 48), sand),
    solid(windows(3, n(x + 2), 33, n((w - 4) / 3), 3, 4.6) + windows(3, n(x + 2), 43, n((w - 4) / 3), 3, 4.6) + windows(3, n(x + 2), 53, n((w - 4) / 3), 3, 4.6)),
    solid(arcade(3, n(x + 1), 76, n(w / 3), n(w / 3 - 2), 11)),
    pen(`M${x} 62H${x + w}`, brick, 1),
  )
  return flat(
    skyPrint(64, 10, 6, 'M0 8H16M4 11H20M52 22H76'),
    gulls(4, 18, 0.7),
    side(0, 24), side(52, 24),
    solid('M0 28.4V23H24L26 28.4ZM76 28.4V23H52L50 28.4Z', brick),
    pen('M0 28.4H26M50 28.4H76', ink, 0.9),
    // the clock tower
    solid(box(26, 22, 24, 54), sand),
    pen('M26 22V76M50 22V76M26 44H50', ink, 0.9),
    disc(38, 33, 8, sun),
    disc(38, 33, 6.6, accent),
    pen(radial(12, (a) => { const [x0, y0] = polar(38, 33, 4.8, a), [x1, y1] = polar(38, 33, 6, a); return `M${x0} ${y0}L${x1} ${y1}` }), sun, 0.9),
    pen('M38 33 34.6 30M38 33 41.4 28', sun, 1.3),
    disc(34.2, 29.6, 1.2, sun),
    disc(38, 54, 6, white),
    disc(38, 54, 4.8, accent),
    pen(circle(38.8, 53, 3) + 'M38 54 41.4 50.6', sun, 0.8),
    disc(38, 54, 0.9, sun),
    solid(arch(31.5, 76, 13, 12)),
    // the roof, its dormer and the bell in its turret
    solid('M24.6 22.4 31 9H45L51.4 22.4Z', brick),
    pen('M24.6 22.4H51.4', ink, 1.2),
    solid(box(36, 14.4, 4, 4), sand),
    solid(box(37.2, 15.4, 1.6, 2.4)),
    solid(box(35.6, 3.4, 4.8, 5.8)),
    solid('M36.6 8.6Q38 4.4 39.4 8.6Z', sun),
    solid('M34.6 3.8 38 -1 41.4 3.8Z', brick),
  )
}

function aare() {
  const ridge = (x, y, w, h = 6) => `M${x} ${y}L${n(x + 3)} ${n(y - h)}H${n(x + w - 3)}L${x + w} ${y}Z`
  const swimmer = (x, y, bag) => flat(
    solid(`M${n(x + 2.6)} ${y}q2.6-2.2 5.4 0l1.8-1.6v3.2l-1.8-1.6q-2.8 2.2-5.4 0Z`, bag),
    disc(x, y, 1.6, sand),
    pen(`M${n(x - 1.6)} ${n(y + 0.6)}l-2.2-1.6`, sand, 0.9),
    pen(`M${n(x - 4)} ${n(y + 2.4)}h9`, white, 0.8),
  )
  return flat(
    skyPrint(14, 13, 7, 'M0 26H8M24 6H36M62 8H76'),
    gulls(26, 22, 0.7),
    // the Münster's tower and its openwork spire
    solid('M48 46V20H58V46Z', sand),
    solid('M49.4 20V13H56.6V20Z', sand),
    solid('M49.8 13.4 53 1 56.2 13.4Z', sand),
    pen('M49.8 13.4 53 1 56.2 13.4M48 20H58M49.4 13H56.6M48 30H58', ink, 0.8),
    pen('M50.8 9.6H55.2M51.8 5.8H54.2', ink, 0.6),
    solid('M47.4 20.4 48.4 15.6 49.4 20.4ZM56.6 20.4 57.6 15.6 58.6 20.4Z'),
    solid(lancet(50.4, 28, 2, 6) + lancet(53.6, 28, 2, 6) + lancet(51.2, 18.6, 1.4, 4) + lancet(53.4, 18.6, 1.4, 4)),
    // the long roofs of the old town, rank on rank down to the river
    solid(ridge(0, 38, 30) + ridge(62, 38, 14), brick),
    solid('M0 38H30V42H0ZM62 38H76V42H62Z', white),
    solid(windows(6, 2, 39, 5, 2, 2)),
    solid(ridge(-2, 44, 26) + ridge(26, 44, 34) + ridge(60, 44, 18), brick),
    solid('M0 44H76V48H0Z', white),
    solid(windows(14, 2, 45, 5.4, 2, 2)),
    solid(ridge(4, 50, 30) + ridge(36, 50, 34), brick),
    solid('M4 50H70V55H4Z', white),
    solid(windows(12, 6, 51, 5.4, 2, 2.4)),
    pen('M0 38H30M62 38H76M0 44H76M4 50H70', ink, 0.7),
    // trees on the bank and the river
    solid('M0 58V52Q4 48 8 51Q12 49 14 53V58ZM64 58V53Q68 48 72 51Q76 49 78 53V58Z', accent),
    solid('M0 56H76V58H0Z', sand),
    water(58),
    swimmer(16, 64, brick), swimmer(36, 70, sun), swimmer(56, 63, white),
  )
}

function baerenpark() {
  const body = 'M2 9Q0 8 1 6Q3 4 6 4L8 2Q9 0 11 1.4Q12 .4 13 2Q18-1 26 0Q34 0 38 5Q41 9 39 14L40 22H35.6L34.4 16Q30 17.6 25 17L24 22H19.6L19.8 16.4Q16 16 14 14.6L13 22H8.6L9.4 13.6Q7.6 11 6.6 10Q4 10.4 2 9Z'
  const bear = flat(
    solid(body, brick),
    pen(body, ink, 0.8),
    pen('M30 17V21.4M15 15.4V21.4', ink, 0.6),
    disc(7.4, 5.2, 0.6, ink),
    disc(1.2, 6.6, 0.9, ink),
    pen('M3 8.6Q5 9.6 7 8.8', ink, 0.5),
  )
  return flat(
    skyPrint(62, 12, 7, 'M0 8H18M40 4H52M50 22H76'),
    // the Nydegg church and the old town over the bridge
    solid('M0 30V22H10V30ZM20 30V20H28V30ZM40 30V22H52V30Z', white),
    solid('M-1 22.4 5 17 11 22.4ZM19 20.4 24 16 29 20.4ZM39 22.4 46 17 53 22.4Z', brick),
    solid('M30 30V10H36V30Z', sand),
    solid('M29.6 10.4 33 1 36.4 10.4Z'),
    pen('M30 18H36', ink, 0.8),
    solid(windows(2, 2, 25, 4, 2, 2.6) + windows(2, 21, 23, 3.4, 2, 2.6) + windows(3, 41, 25, 3.6, 2, 2.6) + arch(32, 16, 2, 3.6)),
    // the Nydeggbrücke's great stone arch over the Aare
    solid('M0 30H56V44H0Z', sand),
    pen('M0 30H56M0 32.4H56', ink, 0.8),
    solid('M6 46Q28 22 50 46Z', accent),
    pen('M6 46Q28 22 50 46', ink, 0.9),
    solid('M0 44H76V50H0Z', accent),
    pen('M8 46h12M34 47h12M56 46h14', sky, 0.9),
    solid('M56 44V34Q62 30 68 34Q74 30 78 34V44Z', accent),
    // the bear's slope, a rock and a young tree
    solid('M0 52Q30 45 76 49V76H0Z', dusk),
    solid('M52 66Q54 58 62 57Q71 57 73 66Z', sand),
    pen('M57 60q3-1 6 0', white, 0.8),
    pen('M68 57V48', ink, 1.2),
    disc(68, 45, 5, accent),
    pen('M0 72H76', accent, 0.9),
    ...place(10, 50, bear, 1.05),
  )
}

function zytgloggePlate() {
  return [
    // the tower, its two dials and the gate under them
    line('M72 120V40H128V120'),
    line('M68 40 84 15H116L132 40M68 40H132'),
    line('M95 15V6H105V15M93 6H107M94 6 100 1 106 6', 1.4),
    line('M98 14Q100 9 102 14M100 9V8', 1.1),
    line(rect(96, 24, 8, 7), 1.1),
    line(circle(100, 56, 12) + circle(100, 56, 9.4) + 'M100 56 94.6 50.6M100 56 106 48.4', 1.3),
    line(circle(100, 84, 8) + circle(101.4, 82.4, 4.6), 1.2),
    line(opening(87, 120, 26, 22), 1.6),
    // the arcaded houses either side
    line('M4 120V52L12 44H72M128 44H188L196 52V120', 1.5),
    line(openings(3, 8, 120, 21.4, 14, 18) + openings(3, 133, 120, 21.4, 14, 18), 1.25),
    line(panes(3, 12, 60, 21.4, 6, 10) + panes(3, 137, 60, 21.4, 6, 10) + panes(3, 12, 80, 21.4, 6, 10) + panes(3, 137, 80, 21.4, 6, 10) + 'M4 96H72M128 96H196', 1.1),
    ground(120),
  ]
}

// Salzburg • the Dom and the fortress over the Salzach, the Mirabell garden, Mozart's birth house.
function salzach() {
  return flat(
    skyPrint(12, 14, 7, 'M0 28H8M22 6H34M60 30H76'),
    gulls(26, 22, 0.7),
    // the Festungsberg and the fortress along its crest
    solid('M14 42Q22 26 34 21Q48 16 62 18Q72 20 76 25V42Z', dusk),
    solid('M14 42Q18 34 24 30Q28 34 26 42ZM62 42Q64 30 70 28Q76 28 76 32V42Z', accent),
    solid('M30 22V17H35V14H42V10H46V6H54V10H58V14H64V12H68V18H72V23Z', white),
    solid('M45 6.4 50 2 55 6.4ZM63.6 12.4 66 9 68.4 12.4ZM34.6 14.4 38.5 11 42.4 14.4Z'),
    pen('M30 22H72', ink, 0.8),
    solid(windows(3, 47, 9, 2.6, 1.2, 1.8) + windows(4, 44, 14, 3, 1.2, 1.8) + windows(3, 58, 16, 3, 1.2, 1.8) + windows(2, 36, 17, 3, 1.2, 1.8)),
    // the Dom: its two towers, the dome behind; the Kollegienkirche's dome
    solid('M24 36Q24 27 29 25.6Q34 27 34 36Z', accent),
    solid('M28 25.8V23.4H30V25.8ZM28.2 23.6Q29 21.4 29.8 23.6Z', accent),
    solid('M18 50V28H23V50ZM35 50V28H40V50ZM23 50V36H35V50Z', sand),
    solid('M17.6 28.4Q20.5 22 23.4 28.4ZM34.6 28.4Q37.5 22 40.4 28.4Z', accent),
    pen('M20.5 24V21.6M37.5 24V21.6M23 36 29 32 35 36', ink, 0.8),
    solid(arch(19.4, 34, 2.2, 3.6) + arch(36.4, 34, 2.2, 3.6) + arch(27.4, 48, 3.2, 6) + arch(27.6, 41, 2.8, 3.4)),
    solid('M46 40Q46 32 51 30.6Q56 32 56 40Z', accent),
    solid('M50 30.8V28.6H52V30.8Z', accent),
    solid('M44 50V40H58V50Z', sand),
    // the houses along the quay
    solid('M0 56V42H10V56ZM58 56V44H66V56ZM66 56V42H76V56Z', white),
    solid('M10 56V44H18V56ZM40 56V46H44V56ZM44 56V46H58V56Z', sun),
    solid('M18 56V50H40V56Z', white),
    pen('M0 42H10M10 44H18M58 44H66M66 42H76', ink, 0.9),
    solid(windows(2, 2, 45, 4, 2, 2.8) + windows(2, 2, 50.4, 4, 2, 2.8) + windows(2, 11.4, 47, 3.4, 2, 2.8) + windows(6, 20, 51.6, 3.4, 2, 2.6) + windows(3, 45.4, 48, 4, 2, 2.8) + windows(2, 59.2, 47, 3.4, 2, 2.8) + windows(2, 68, 45, 4, 2, 2.8) + windows(2, 68, 50.4, 4, 2, 2.8)),
    solid('M0 55H76V57H0Z'),
    water(57),
    // the Makartsteg
    pen('M0 64Q38 59.6 76 64', ink, 1.8),
    pen('M0 61Q38 56.6 76 61' + repeat(13, (i) => { const x = 3 + i * 6, y = n(61 - 4.4 * 4 * (x / 76) * (1 - x / 76)); return `M${x} ${y}V${n(y + 3)}` }), ink, 0.6),
    pen('M10 68h12M14 71h6M48 69h14M52 72h6', sun, 1.2),
  )
}

function mirabell() {
  const bed = (d) => flat(solid(d, accent), pen(d, sand, 0.9))
  return flat(
    skyPrint(14, 11, 7, 'M0 24H10M24 5H38M56 26H76'),
    // the Dom and the fortress over the garden
    solid('M30 34Q38 20 50 16Q62 14 76 19V34Z', dusk),
    solid('M46 18V14H50V11H56V8H62V12H66V15H70V19Z', white),
    solid('M55.6 8.4 59 5 62.4 8.4Z', dusk),
    solid('M14 36V24H18V36ZM26 36V24H30V36ZM18 36V30H26V36Z', dusk),
    solid('M13.6 24.4Q16 19.6 18.4 24.4ZM25.6 24.4Q28 19.6 30.4 24.4ZM18.6 30.6Q18.6 25 22 24Q25.4 25 25.4 30.6Z', dusk),
    // the hedges and trees framing it
    solid('M0 44V16Q5 10 10 14Q15 12 15 20Q18 26 12 30Q12 38 0 44Z', accent),
    solid('M76 44V22Q71 16 66 20Q61 18 61 25Q58 31 64 34Q64 40 76 44Z', accent),
    // the parterre, its scrolled beds and the path to the fountain
    solid('M0 40H76V76H0Z', dusk),
    solid('M34 40H42L54 76H22Z', sand),
    bed('M2 46H31L30 52H1Z'), bed('M45 46H74L75 52H46Z'),
    bed('M0 56H29L26.6 74H0Z'), bed('M47 56H76V74H49.4Z'),
    pen('M5 49q3-2.6 6 0t6 0 6 0 6 0M47 49q3-2.6 6 0t6 0 6 0 6 0', sun, 1),
    pen('M3 62q4-4 8 0t8 0M3 68q4-4 8 0t8 0M51 62q4-4 8 0t8 0M51 68q4-4 8 0t8 0', sun, 1.1),
    solid(circle(24, 65, 1.4) + circle(6, 65, 1.4) + circle(15, 65, 1.4) + circle(70, 65, 1.4) + circle(52, 65, 1.4) + circle(61, 65, 1.4), brick),
    // the fountain
    solid(oval(38, 46, 11, 3.6), white),
    solid(oval(38, 46, 9.4, 2.6), accent),
    solid('M37.2 45.6 37.7 31Q38 29.6 38.3 31L38.8 45.6Z', white),
    pen('M38 31.6Q33.4 33 32 41M38 31.6Q42.6 33 44 41M38 35Q35 36.4 34.4 42M38 35Q41 36.4 41.6 42', white, 0.8),
  )
}

function mozart() {
  const pane = (x, y) => box(x, y, 3.6, 5)
  const pretzel = (x, y) => `M${n(x - 3)} ${n(y + 3)}Q${n(x - 6.4)} ${n(y - 3)} ${x} ${n(y - 3.4)}Q${n(x + 6.4)} ${n(y - 3)} ${n(x + 3)} ${n(y + 3)}M${n(x - 3)} ${n(y + 3)}L${n(x + 1.6)} ${n(y - 0.8)}M${n(x + 3)} ${n(y + 3)}L${n(x - 1.6)} ${n(y - 0.8)}`
  const cells = []
  for (const y of [9, 18, 27, 36, 45, 54]) for (const x of [25.2, 32.2, 40.2, 47.2]) cells.push([x, y])
  return flat(
    solid('M0 0H76V76H0Z', sky),
    disc(68, 6, 5, sun),
    pen('M58 2H66', white, 0.85),
    // the neighbours
    solid('M0 76V12H22V76Z', white),
    solid('M54 76V8H76V76Z', sand),
    solid(windows(3, 2.4, 17, 6.6, 3.4, 5) + windows(3, 2.4, 49, 6.6, 3.4, 5) + windows(3, 2.4, 59, 6.6, 3.4, 5) + windows(3, 56.6, 14, 6.6, 3.4, 5) + windows(3, 56.6, 49, 6.6, 3.4, 5) + windows(3, 56.6, 59, 6.6, 3.4, 5)),
    pen('M0 12H22M54 8H76', ink, 1),
    // Mozart's birth house, its windows framed in white
    solid('M22 76V4H54V76Z', sun),
    pen('M22 4H54M22 4V76M54 4V76M22 61.4H54', ink, 0.9),
    solid(cells.map(([x, y]) => box(x - 0.8, y - 0.8, 5.2, 6.6)).join(''), white),
    solid(cells.map(([x, y]) => pane(x, y)).join('')),
    pen(cells.map(([x, y]) => `M${x} ${n(y + 2.4)}h3.6`).join(''), white, 0.5),
    solid('M24 63H52V65.4H24Z', white),
    pen('M26 64.2h4m2 0h5m2 0h3m2 0h6', ink, 0.7),
    solid(arch(27, 76, 8, 9) + arch(42, 76, 6, 8)),
    // wrought-iron signs with gilded emblems
    pen('M0 33H17M3 33Q3 36.6 6.4 36.6Q10 36.6 10 33M17 33V36M13 33Q15 30 17 31', ink, 1),
    pen(pretzel(17, 41.4), sun, 1.4),
    pen('M76 30H60M73 30Q73 33.6 69.6 33.6Q66 33.6 66 30M60 30V33M63 30Q61 27 59 28', ink, 1),
    pen(circle(60, 35.6, 2) + 'M60 37.6V44.6M60 42.6h2.4M60 44.6h3', sun, 1.4),
    // the narrow street
    solid('M0 70H76V76H0Z'),
    pen('M4 73H22M30 73H46M54 73H72', sand, 0.9),
  )
}

function festungPlate() {
  return [
    // the Festungsberg's rock
    line('M2 120Q18 114 30 102Q42 88 56 82L66 78H156L168 84Q182 94 190 108Q194 116 198 120'),
    line('M38 104l8-7M50 94l8-7M172 96l6 7M182 106l6 7M60 100l6-5', 1.1),
    // the walls, the high palace with its steep roof, the bell tower, the watchtower
    line('M58 82V66H72V58H84V82M132 82V60H148V82'),
    line('M84 82V34H130V82M82 34 92 20H122L132 34'),
    line(onion(76, 58, 5) + 'M76 46V42M72 58V48H80V58', 1.4),
    line('M136 60V46H146V60M134 46Q141 36 148 46M141 39V33', 1.4),
    line(panes(4, 89, 42, 10, 5, 7) + panes(4, 89, 56, 10, 5, 7) + panes(4, 89, 70, 10, 5, 7) + rect(103, 25, 8, 5), 1.15),
    line('M148 82V70H168V84M40 92V84H56M40 84H46V80H52V84', 1.3),
    line('M58 66h3v-3h3v3h3v-3h3v3h2M148 70h3v-3h3v3h3v-3h3v3h3v-3h3v3', 1.1),
    line(panes(2, 136, 66, 6, 3, 5) + panes(2, 152, 74, 6, 3, 5), 1.05),
    ground(126),
  ]
}

export const world03 = [
  {
    id: 'munich',
    names: names('Munich', 'Мюнхен', 'Мюнхен'),
    aliases: ['münchen', 'muenchen', 'munchen', 'minga', 'múnich', 'monaco di baviera', 'monachium', 'mnichov'],
    latin: 'MÜNCHEN',
    nation: 'DEUTSCHLAND',
    value: '€0,95',
    engraving: { width: 200, height: 140, layers: frauenkirche() },
    stamps: [
      stamp('RATHAUS', names('Neues Rathaus on Marienplatz', 'Новая ратуша на Мариенплац', 'Нова ратуша на Марієнплац'), rathaus()),
      stamp('EISBACH', names('Surfing the Eisbach', 'Сёрфинг на Айсбахе', 'Серфінг на Айсбаху'), eisbach()),
      stamp('CHINATURM', names('Beer garden at the Chinese Tower', 'Пивной сад у Китайской башни', 'Пивний сад біля Китайської вежі'), biergarten()),
    ],
  },
  {
    id: 'cologne',
    names: names('Cologne', 'Кёльн', 'Кельн'),
    aliases: ['köln', 'koeln', 'kölle', 'colonia', 'keulen', 'kolonia', 'kolín nad rýnem', 'colònia'],
    latin: 'KÖLN',
    nation: 'DEUTSCHLAND',
    value: '€0,95',
    engraving: { width: 200, height: 140, layers: koelnerDom() },
    stamps: [
      stamp('DOM', names('Cathedral over the Hohenzollern Bridge', 'Собор над мостом Гогенцоллернов', 'Собор над мостом Гогенцоллернів'), dom()),
      stamp('ALTSTADT', names('Groß St. Martin and the Fischmarkt', 'Гросс-Санкт-Мартин и Фишмаркт', 'Гросс-Санкт-Мартін і Фішмаркт'), altstadt()),
      stamp('SCHLÖSSER', names('Love locks on the bridge', 'Замки любви на мосту', 'Замки кохання на мосту'), schloesser()),
    ],
  },
  {
    id: 'frankfurt',
    names: names('Frankfurt', 'Франкфурт', 'Франкфурт'),
    aliases: ['frankfurt am main', 'frankfurt a. m.', 'frankfurt/main', 'ffm', 'mainhattan', 'франкфурт-на-майне', 'франкфурт-на-майні', 'francfort', 'francoforte', 'fráncfort', 'frankfurt nad mohanem', 'frankfurt nad menem'],
    latin: 'FRANKFURT',
    nation: 'DEUTSCHLAND',
    value: '€0,95',
    engraving: { width: 200, height: 140, layers: roemer() },
    stamps: [
      stamp('SKYLINE', names('The towers over the Main', 'Небоскрёбы над Майном', 'Хмарочоси над Майном'), skyline()),
      stamp('RÖMERBERG', names('The Römer on the Römerberg', 'Ратуша Рёмер на Рёмерберге', 'Ратуша Ремер на Ремерберзі'), roemerberg()),
      stamp('EBBELWOI', names('Apple wine in a Bembel', 'Яблочное вино в бембеле', 'Яблучне вино в бембелі'), ebbelwoi()),
    ],
  },
  {
    id: 'dresden',
    names: names('Dresden', 'Дрезден', 'Дрезден'),
    aliases: ['dresde', 'dresda', 'drezno', 'drážďany', 'drezda', 'elbflorenz'],
    latin: 'DRESDEN',
    nation: 'DEUTSCHLAND',
    value: '€0,95',
    engraving: { width: 200, height: 140, layers: frauenkircheDresden() },
    stamps: [
      stamp('ZWINGER', names('The Zwinger’s Crown Gate', 'Коронные ворота Цвингера', 'Коронна брама Цвінгера'), zwinger()),
      stamp('ELBWIESEN', names('The old town from the Elbe meadows', 'Старый город с лугов на Эльбе', 'Старе місто з лук над Ельбою'), elbwiesen()),
      stamp('OPER', names('Semperoper', 'Земперопер', 'Земперопер'), semperoper()),
    ],
  },
  {
    id: 'dusseldorf',
    names: names('Düsseldorf', 'Дюссельдорф', 'Дюссельдорф'),
    aliases: ['dusseldorf', 'duesseldorf', 'düsseldorp'],
    latin: 'DÜSSELDORF',
    nation: 'DEUTSCHLAND',
    value: '€0,95',
    engraving: { width: 200, height: 140, layers: zollhofPlate() },
    stamps: [
      stamp('ZOLLHOF', names('Gehry buildings under the Rheinturm', 'Дома Гери под Райнтурмом', 'Будинки Гері під Райнтурмом'), zollhof()),
      stamp('KÖ', names('The Königsallee canal', 'Канал на Кёнигсаллее', 'Канал на Кенігсаллее'), koe()),
      stamp('RADSCHLAG', names('Cartwheeler on the Rhine promenade', 'Мальчик делает колесо на набережной Рейна', 'Хлопчик робить колесо на набережній Рейну'), radschlag()),
    ],
  },
  {
    id: 'heidelberg',
    names: names('Heidelberg', 'Гейдельберг', 'Гайдельберг'),
    aliases: ['хайдельберг', 'гайдельберґ'],
    latin: 'HEIDELBERG',
    nation: 'DEUTSCHLAND',
    value: '€0,95',
    engraving: { width: 200, height: 140, layers: schlossPlate() },
    stamps: [
      stamp('SCHLOSS', names('The castle over the old town', 'Замок над Старым городом', 'Замок над Старим містом'), schloss()),
      stamp('BRÜCKE', names('Old Bridge gate on the Neckar', 'Ворота Старого моста на Неккаре', 'Брама Старого мосту на Неккарі'), brueckentor()),
      stamp('WEINFASS', names('The Great Heidelberg Tun', 'Большая Гейдельбергская бочка', 'Велика Гайдельберзька бочка'), weinfass()),
    ],
  },
  {
    id: 'zurich',
    names: names('Zurich', 'Цюрих', 'Цюрих'),
    aliases: ['zürich', 'zuerich', 'züri', 'zueri', 'цюріх', 'zurigo', 'zúrich', 'zurych', 'curych'],
    latin: 'ZÜRICH',
    nation: 'HELVETIA',
    value: 'Fr. 1.20',
    engraving: { width: 200, height: 140, layers: grossmuensterPlate() },
    stamps: [
      stamp('GROSSMÜNSTER', names('Grossmünster on the Limmat', 'Гросмюнстер на Лиммате', 'Гросмюнстер на Лімматі'), grossmuenster()),
      stamp('ST. PETER', names('St. Peter’s great clock', 'Большие часы церкви Святого Петра', 'Великий годинник церкви Святого Петра'), stPeter()),
      stamp('ZÜRISEE', names('Sails on Lake Zurich', 'Паруса на Цюрихском озере', 'Вітрила на Цюрихському озері'), zuerisee()),
    ],
  },
  {
    id: 'geneva',
    names: names('Geneva', 'Женева', 'Женева'),
    aliases: ['genève', 'genf', 'ginevra', 'ginebra', 'genebra', 'genewa', 'ženeva', 'cenevre'],
    latin: 'GENÈVE',
    nation: 'HELVETIA',
    value: 'Fr. 1.20',
    engraving: { width: 200, height: 140, layers: stPierrePlate() },
    stamps: [
      stamp('JET D’EAU', names('The Jet d’Eau', 'Женевский фонтан', 'Женевський фонтан'), jetDeau()),
      stamp('HORLOGE', names('The flower clock', 'Цветочные часы', 'Квітковий годинник'), horloge()),
      stamp('ST-PIERRE', names('St-Pierre over the old town', 'Собор Святого Петра над Старым городом', 'Собор Святого Петра над Старим містом'), stPierre()),
    ],
  },
  {
    id: 'bern',
    names: names('Bern', 'Берн', 'Берн'),
    aliases: ['berne', 'berna', 'bärn'],
    latin: 'BERN',
    nation: 'HELVETIA',
    value: 'Fr. 1.20',
    engraving: { width: 200, height: 140, layers: zytgloggePlate() },
    stamps: [
      stamp('ZYTGLOGGE', names('Zytglogge clock tower', 'Часовая башня Цитглогге', 'Годинникова вежа Цитглогге'), zytglogge()),
      stamp('AARE', names('Swimmers on the Aare', 'Пловцы на Аре', 'Плавці на Аре'), aare()),
      stamp('BÄRENPARK', names('A bear in the Bärenpark', 'Медведь в Медвежьем парке', 'Ведмідь у Ведмежому парку'), baerenpark()),
    ],
  },
  {
    id: 'salzburg',
    names: names('Salzburg', 'Зальцбург', 'Зальцбург'),
    aliases: ['salisburgo', 'salzburgo', 'salzbourg', 'salcburk'],
    latin: 'SALZBURG',
    nation: 'ÖSTERREICH',
    value: '€1,20',
    engraving: { width: 200, height: 140, layers: festungPlate() },
    stamps: [
      stamp('SALZACH', names('Fortress and Dom over the Salzach', 'Крепость и собор над Зальцахом', 'Фортеця і собор над Зальцахом'), salzach()),
      stamp('MIRABELL', names('Mirabell Gardens', 'Сады Мирабель', 'Сади Мірабель'), mirabell()),
      stamp('MOZART', names('Mozart’s birthplace', 'Дом, где родился Моцарт', 'Будинок, де народився Моцарт'), mozart()),
    ],
  },
]
