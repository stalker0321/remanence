/**
 * European city postage, second sheet (December 2026): Amsterdam redrawn at
 * the first issue's detail, and Rotterdam, The Hague, Hamburg, Dnipro and
 * Moscow, three colour prints each in the 76 x 76 window. Landmarks and
 * street scenes only: no flags, emblems or anything military.
 * generate.mjs adds the cities to the registry.
 */
import {
  accent, arcade, arch, box, brick, circle, clock, cross, disc, dusk, flat, gulls, ink, lancet,
  n, names, pen, place, polar, radial, repeat, row, sand, sky, skyPrint, solid, stamp, sun, water, white, windows,
} from './kit.mjs'

/** A parked bicycle, wheels on the line y, centred on x. */
function bike(x, y, s = 1, color = ink) {
  return place(x, y, flat(
    pen(`${circle(-5, 0, 3.3)}${circle(5, 0, 3.3)}`, color, 0.85),
    pen('M-5 0-1.5-5.5H3.5L5 0M-1.5-5.5 0 0 3.5-5.5M-2.6-6.6H0M3 -7.4h2.4', color, 0.95),
  ), s)
}

/** A narrow canal house: its gable (step, bell, neck or spout), white-framed windows and a hoist beam. */
function canalHouse(x, w, top, kind, wall, frame, base = 56) {
  const m = n(x + w / 2)
  const body = n(top + 9)
  const gables = {
    step: `M${x} ${base}V${body}h${n(w * 0.12)}v-3h${n(w * 0.13)}v-3h${n(w * 0.13)}v-3h${n(w * 0.24)}v3h${n(w * 0.13)}v3h${n(w * 0.13)}v3h${n(w * 0.12)}V${base}Z`,
    bell: `M${x} ${base}V${body}Q${x} ${n(body - 3)} ${n(x + w * 0.2)} ${n(body - 4)}Q${n(x + w * 0.24)} ${n(top + 1)} ${m} ${top}Q${n(x + w * 0.76)} ${n(top + 1)} ${n(x + w * 0.8)} ${n(body - 4)}Q${n(x + w)} ${n(body - 3)} ${n(x + w)} ${body}V${base}Z`,
    neck: `M${x} ${base}V${body}q${n(w * 0.16)} 0 ${n(w * 0.22)}-4V${n(top + 1)}h${n(w * 0.56)}V${n(body - 4)}q${n(w * 0.06)} 4 ${n(w * 0.22)} 4V${base}Z`,
    spout: `M${x} ${base}V${body}L${m} ${top}L${n(x + w)} ${body}V${base}Z`,
  }
  const cols = [n(x + w * 0.2), n(x + w * 0.58)]
  const ww = n(w * 0.22)
  const panes = [0, 1, 2, 3].map((i) => n(body + 2.5 + i * 7.6))
  return flat(
    solid(gables[kind], wall),
    pen(gables[kind].replace(/V(\d+(\.\d+)?)Z$/, ''), ink, 0.9),
    solid(panes.map((y) => cols.map((cx) => box(cx, y, ww, 4.6)).join('')).join(''), frame),
    pen(panes.map((y) => cols.map((cx) => `M${cx} ${n(y + 2.3)}h${ww}`).join('')).join(''), frame === ink ? sky : ink, 0.5),
    solid(box(n(m - 1.4), n(top + 3.2), 2.8, 3), frame),
    pen(`M${m} ${n(top + 2.6)}V${n(top + 0.6)}`, ink, 0.9),
  )
}

// Amsterdam • gables along the Herengracht, the Skinny Bridge lit at dusk, bikes on a canal bridge.
function grachten() {
  return flat(
    skyPrint(64, 13, 8, 'M0 7H22M6 10H30M44 24H60'),
    gulls(34, 6, 0.8),
    canalHouse(-1, 16, 15, 'step', brick, white),
    canalHouse(15, 15, 9, 'bell', white, ink),
    canalHouse(30, 14, 17, 'neck', ink, white),
    canalHouse(44, 16, 12, 'spout', sand, ink),
    canalHouse(60, 17, 18, 'step', brick, white),
    solid('M0 55H76V59H0Z'),
    pen('M0 55.6H76', sand, 0.8),
    bike(10, 54.2, 0.62),
    bike(55, 54.2, 0.62),
    water(59),
    pen('M4 62h9m4 0h6M33 62h5m7 0h10M62 62h11', brick, 1.2),
    solid('M14 64H60L56 70H19Z'),
    solid('M21 64V60.5Q21 59 23 59H51Q54 59 54 61V64Z', sky),
    pen('M27 59V64M33 59V64M39 59V64M45 59V64M21 61.5H54', white, 0.8),
    pen('M17 72H56M24 75H48', sun, 1.2),
  )
}

function magereBrug() {
  // Night on the Amstel: the white drawbridge outlined in bulbs.
  const lights = (points) => solid(points.map(([x, y]) => circle(x, y, 0.8)).join(''), sun)
  const along = (x0, y0, x1, y1, k) => Array.from({ length: k + 1 }, (_, i) => [n(x0 + ((x1 - x0) * i) / k), n(y0 + ((y1 - y0) * i) / k)])
  const gantry = (x) => flat(
    solid(box(x - 3, 18, 1.8, 26) + box(x + 1.2, 18, 1.8, 26), white),
    pen(`M${x - 1.5} 22 ${x + 1.5} 28M${x + 1.5} 22 ${x - 1.5} 28M${x - 1.5} 28 ${x + 1.5} 34M${x + 1.5} 28 ${x - 1.5} 34M${x - 1.5} 34 ${x + 1.5} 40M${x + 1.5} 34 ${x - 1.5} 40`, white, 0.9),
  )
  return flat(
    skyPrint(66, 8.5, 4.6, 'M2 10H24M10 13H31M40 26H56', accent),
    disc(66, 8.5, 4.6, white),
    solid('M0 41V27H6V23H11V29H16V41ZM60 41V25H65V20H70V26H76V41Z'),
    solid(windows(2, 2, 30, 6, 1.6, 2.4) + windows(2, 2, 35, 6, 1.6, 2.4) + windows(2, 63, 29, 6, 1.6, 2.4) + windows(2, 63, 34, 6, 1.6, 2.4), sun),
    // the river at night, dark under the lit bridge
    solid(box(0, 47, 76, 29)),
    pen('M2 71h12m18-1h10m12 1h20M9 75h17m11-1h14', dusk, 0.95),
    // the deck and its low arches either side of the lifting span
    solid('M0 43H76V47H0Z', white),
    solid('M0 47H23V58H0ZM53 47H76V58H53Z', white),
    solid(arch(2.5, 58, 8, 7) + arch(13, 58, 8, 7) + arch(55, 58, 8, 7) + arch(65.5, 58, 8, 7)),
    pen('M0 47H76M23 47V56M53 47V56', ink, 0.7),
    gantry(24),
    gantry(52),
    pen('M6 17.5H38.5M37.5 17.5H70', white, 2.4),
    pen('M8 18V43M36 18V43M40 18V43M68 18V43', white, 0.8),
    lights([
      ...along(6, 15.8, 70, 15.8, 16), ...along(22, 20, 22, 42, 5), ...along(26.5, 20, 26.5, 42, 5),
      ...along(50, 20, 50, 42, 5), ...along(54.5, 20, 54.5, 42, 5), ...along(0, 45, 76, 45, 19),
    ]),
    lights([[6.5, 52], [17, 52], [59, 52], [69.5, 52]]),
    pen('M4 61h8m-5 3h6M64 61h9m-4 3h5M30 56h16m-12 4h8m-6 5h10m-5 4h7', sun, 1.3),
    pen('M18 66h9m-6 3h5M50 66h9m-6 3h5', white, 0.9),
  )
}

function fietsen() {
  return flat(
    skyPrint(17, 15, 9, 'M0 25H24M50 12H76M58 15H72'),
    gulls(48, 20, 0.8),
    // Westerkerk tower: brick base, stone stages, the lantern and its needle.
    solid('M33 46V24H43V46Z', brick),
    solid('M34 24V15H42V24Z', sand),
    solid('M35 15V9H41V15Z', accent),
    solid('M34.5 9 38 1.5 41.5 9Z'),
    disc(38, 20, 2.1, white),
    pen('M38 19V20.4H39', ink, 0.6),
    pen('M33 24H43M34 15H42M35 9H41M33 33H43', ink, 1),
    solid(lancet(35.6, 31, 1.8, 4) + lancet(38.6, 31, 1.8, 4) + box(37, 11, 2, 3)),
    canalHouse(-2, 14, 18, 'bell', sand, ink, 50),
    canalHouse(12, 13, 24, 'step', brick, white, 50),
    canalHouse(51, 13, 22, 'neck', white, ink, 50),
    canalHouse(64, 14, 16, 'step', ink, white, 50),
    solid('M25 50V38H33V50ZM43 50V40H51V50Z', dusk),
    water(50),
    // The bridge: a brick arch, white rail, bikes leaning on it.
    solid('M0 76V60Q38 50 76 60V76H62Q61 61 38 60Q15 61 14 76Z', brick),
    solid('M0 60Q38 50 76 60V62.5Q38 52.5 0 62.5Z', white),
    pen('M18 76Q19 63 38 62.5Q57 63 58 76', sand, 1.2),
    pen('M0 55Q38 45 76 55M5 59.4V54M14 57.4V52M24 55.6V50.2M34 54.6V49.4M44 54.6V49.4M54 55.6V50.2M63 57.2V52M72 59V54', ink, 1),
    bike(15, 59.2, 0.88),
    bike(33, 56.7, 0.88),
    bike(55, 57.6, 0.88, accent),
    pen('M28 70h20m-14 3h8', sky, 1),
  )
}

// Rotterdam • the Swan over the Maas, the yellow cube houses, the Markthal's painted vault.
function erasmusbrug() {
  const cables = repeat(9, (i) => {
    const t = i / 8
    return `M${n(30.4 + 2.8 * t)} ${n(8 + 15 * t)}L${n(74 - 28 * t)} 46`
  })
  return flat(
    skyPrint(15, 16, 9, 'M0 25H22M5 28H30M50 10H76'),
    gulls(54, 22, 0.75),
    // De Rotterdam and the Kop van Zuid towers behind.
    solid('M42 44V22H48V16H53V44ZM53 44V27H58V19H63V44ZM63 44V30H68V24H72V44ZM0 44V33H6V28H11V44ZM16 44V36H22V44Z', dusk),
    pen('M42 28H53M53 32H63M63 36H72', sky, 0.7),
    water(47),
    // backstays, then the cable fan of the main span
    pen('M30 6 10 46M30.4 8.4 14 46', ink, 0.7),
    pen(cables, ink, 0.6),
    // the pylon with its knee
    pen('M29.5 46 34 26 30 4.5', ink, 4.4),
    pen('M29.5 46 34 26 30 4.5', white, 2.6),
    pen('M0 46H76', ink, 3.4),
    pen('M0 45.4H76', white, 1.1),
    solid('M27 47H34V54H27ZM58 47H62V52H58Z'),
    pen('M0 58H76', dusk, 0.8),
    // a water taxi
    solid('M44 63H62L58 67H47Z', brick),
    solid('M48 63V60H56L58 63Z', white),
    pen('M47 69H60M51 72H63M8 62H24M14 66H30', sun, 1.2),
  )
}

function kubus() {
  const cube = (cx, cy, s) => {
    const h = n(s * 0.87)
    const top = `M${cx} ${n(cy - s)}L${n(cx + h)} ${n(cy - s / 2)}L${cx} ${cy}L${n(cx - h)} ${n(cy - s / 2)}Z`
    const left = `M${n(cx - h)} ${n(cy - s / 2)}L${cx} ${cy}L${cx} ${n(cy + s)}L${n(cx - h)} ${n(cy + s / 2)}Z`
    const right = `M${cx} ${cy}L${n(cx + h)} ${n(cy - s / 2)}L${n(cx + h)} ${n(cy + s / 2)}L${cx} ${n(cy + s)}Z`
    // windows follow the faces' slopes
    const down = (x, y, k) => `M${n(x)} ${n(y)}l${n(k)} ${n(k * 0.58)}v${n(k * 0.7)}l${n(-k)} ${n(-k * 0.58)}Z`
    const up = (x, y, k) => `M${n(x)} ${n(y)}l${n(k)} ${n(-k * 0.58)}v${n(k * 0.7)}l${n(-k)} ${n(k * 0.58)}Z`
    return flat(
      solid(box(n(cx - 2.6), n(cy + s - 1), 5.2, n(70 - cy - s + 1)), white),
      pen(`M${n(cx - 2.6)} ${n(cy + s)}V70M${n(cx + 2.6)} ${n(cy + s)}V70`, ink, 0.7),
      solid(top, sun),
      solid(left, white),
      solid(right, sand),
      solid(down(cx - h + 1.8, cy - s / 2 + 2.2, s * 0.3) + down(cx - h + 1.8, cy - s / 2 + 7.2, s * 0.3) + down(cx - h / 2 + 0.6, cy + 2.4, s * 0.26), accent),
      solid(up(cx + 2, cy + 1.6, s * 0.3) + up(cx + 2, cy + 6.6, s * 0.3) + up(cx + h / 2 + 0.4, cy - 1.6, s * 0.26), ink),
      pen(`${top}${left}${right}`, ink, 0.8),
    )
  }
  return flat(
    skyPrint(17, 14, 9, 'M0 24H26M40 9H58M48 12H66'),
    solid('M0 52V34H8V29H14V52ZM30 52V38H38V52Z', dusk),
    // het Potlood: the pencil tower behind the cubes
    solid('M60 54V22H72V54Z', sand),
    solid('M59 22 66 4 73 22Z', ink),
    solid(windows(3, 61.5, 25, 3.6, 2, 26), accent),
    pen('M60 22H72', ink, 1.2),
    cube(14, 38, 13),
    cube(37, 44, 13),
    cube(60, 50, 12),
    solid('M0 70H76V76H0Z'),
    pen('M0 70H76', sand, 1),
    pen('M6 73H30M40 73H70', sand, 0.9),
  )
}

function markthal() {
  const fruit = [
    [22, 34, 2.6, sun], [29, 27, 2.2, brick], [37, 23, 2.8, sun], [46, 25, 2.2, white], [53, 31, 2.6, brick],
    [19, 44, 2.2, white], [57, 41, 2.4, sun], [26, 40, 1.8, sand], [49, 37, 1.8, sand], [33, 33, 2, white],
    [42, 31, 2.4, brick], [38, 39, 1.6, sun],
  ]
  return flat(
    skyPrint(62, 13, 8, 'M0 8H22M6 11H30M46 26H58'),
    gulls(6, 16, 0.8),
    solid('M0 66V44H6V40H12V66ZM64 66V42H70V38H76V66Z', dusk),
    // the horseshoe: grey flats wrapped round the market's vault
    solid('M6 68V38Q6 10 38 10Q70 10 70 38V68Z', sand),
    pen(repeat(5, (i) => `M${n(9 + i * 3)} 66V${n(38 - i * 1.5)}M${n(67 - i * 3)} 66V${n(38 - i * 1.5)}`), white, 0.9),
    pen('M8 42Q8 13 38 13Q68 13 68 42M11 41Q11 17 38 17Q65 17 65 41', white, 0.9),
    solid('M14 68V40Q14 20 38 20Q62 20 62 40V68Z', accent),
    // the painted vault: fruit, leaves and flowers
    solid('M24 30q4-6 9-3-4 6-9 3ZM44 22q5-3 8 2-5 3-8-2ZM16 50q3-5 8-3-3 5-8 3ZM52 47q5-2 7 2-5 2-7-2Z', dusk),
    ...fruit.map(([x, y, r, c]) => disc(x, y, r, c)),
    pen('M22 31.6v-2M37 20.4v-2M53 28.6v-2', ink, 0.8),
    // the cable-net glass front over it
    pen('M14 40Q14 20 38 20Q62 20 62 40M22 68V25M30 68V21M38 68V20M46 68V21M54 68V25M14 46H62M14 56H62', white, 0.7),
    // market stalls under the vault
    solid('M16 68V60H60V68Z', ink),
    solid('M16 60l3-4h38l3 4Z', brick),
    pen('M21 56.4 19 60M27 56.4 26 60M33 56.4V60M39 56.4 40 60M45 56.4 46 60M51 56.4 53 60', white, 1.1),
    solid('M0 68H76V76H0Z'),
    pen('M4 71H34M42 73H72', sand, 1),
  )
}

// The Hague • the Binnenhof across the Hofvijver, the Peace Palace, the pier and Kurhaus at Scheveningen.
function binnenhof() {
  const turret = (x) => flat(
    solid(box(x - 2.2, 14, 4.4, 26), sand),
    solid(`M${x - 2.8} 14.5 ${x} 5 ${x + 2.8} 14.5Z`),
    pen(`M${x - 2.2} 21H${x + 2.2}M${x - 2.2} 29H${x + 2.2}`, brick, 1),
    solid(box(x - 0.7, 23, 1.4, 4)),
  )
  return flat(
    skyPrint(61, 14, 9, 'M0 9H22M6 12H28M48 28H76'),
    gulls(4, 22, 0.8),
    // the Ridderzaal's gable between its two turrets
    solid('M29 42V24L38 11 47 24V42Z', brick),
    pen('M30 26H46M32 34H44', sand, 1.1),
    disc(38, 22, 3.4, white),
    pen(circle(38, 22, 3.4) + 'M38 18.6V25.4M34.6 22H41.4', ink, 0.8),
    solid(lancet(33, 33, 3, 5) + lancet(40, 33, 3, 5)),
    turret(27.5),
    turret(48.5),
    // the long front along the water, dark roofs and dormers
    solid('M0 42 5 36H58L62 42Z'),
    solid('M0 56V42H62V56Z', sand),
    solid('M2 40 4 37.5 6 40ZM14 40 16 37.5 18 40ZM26 40 28 37.5 30 40ZM42 40 44 37.5 46 40ZM54 40 56 37.5 58 40Z', white),
    solid(windows(10, 2, 44, 6, 2.6, 4) + windows(10, 2, 50, 6, 2.6, 4)),
    // het Torentje on the water's edge
    solid('M60 56V36H70V56Z', white),
    solid('M59 36 65 23 71 36Z', accent),
    solid('M58.5 36.5H71.5V38H58.5Z'),
    solid(arcade(2, 61.6, 44, 4, 2.6, 5) + arcade(2, 61.6, 52, 4, 2.6, 5)),
    pen('M65 23V20', ink, 1),
    solid('M70 56V42H76V56Z', brick),
    solid(windows(1, 72, 45, 0, 2.4, 4)),
    solid('M0 55H76V57H0Z'),
    water(57),
    // reflections and the fountain
    pen('M30 60h16M33 63h10M36 66h4M60 60h10M62 63h6M4 60h18M8 63h10', sand, 1.1),
    pen('M38 69V60M38 60Q35 62 34 66M38 60Q41 62 42 66M38 62Q36 64 36 68M38 62Q40 64 40 68', white, 0.9),
    pen('M33 70H43', white, 1.2),
  )
}

function vredespaleis() {
  return flat(
    skyPrint(52, 16, 9, 'M0 10H18M6 13H26M40 31H70M56 34H76'),
    gulls(30, 8, 0.8),
    solid('M0 52 12 46 30 48 52 44 76 47V62H0Z', dusk),
    // the main block: brick with stone bands under a dark roof
    solid('M20 62V36H70V62Z', brick),
    solid('M18 36 24 28H66L72 36Z'),
    solid('M30 33V29h4v4ZM42 33V29h4v4ZM54 33V29h4v4Z', sand),
    pen('M20 41H70M20 50H70', sand, 1.4),
    solid(windows(8, 23, 43, 6, 3, 5)),
    solid(arcade(8, 22.5, 61, 6, 4, 8)),
    // the right corner tower and its copper cap
    solid('M60 36V26H68V36Z', sand),
    solid('M59 26Q64 16 69 26Z', accent),
    pen('M64 20V15M59 26H69', ink, 1.1),
    // the great clock tower
    solid('M8 62V18H20V62Z', brick),
    solid('M9 18V11H19V18Z', sand),
    solid('M8.5 11 14 -1 19.5 11Z', accent),
    pen('M14 -1V4M8 18H20M8 33H20M8 47H20', ink, 1.2),
    clock(14, 25, 3.6),
    solid(arcade(2, 10.6, 17, 4, 2.6, 5) + lancet(11, 44, 6, 9) + lancet(11, 59, 6, 9)),
    pen('M8 40H20', sand, 1.4),
    // lawn and railings
    solid('M0 62H76V76H0Z', accent),
    pen('M0 68H76M0 64H76', ink, 0.8),
    pen(repeat(26, (i) => `M${1 + i * 3} 64V70`), ink, 0.7),
    solid('M30 62h3v10h-3ZM43 62h3v10h-3Z'),
    disc(31.5, 61.5, 1.4, sun),
    disc(44.5, 61.5, 1.4, sun),
    pen('M4 73H28M48 73H72', sand, 1),
  )
}

function scheveningen() {
  const chair = (x, c) => flat(
    solid(`M${x} 71V63Q${x} 58.5 ${x + 3.5} 58.5Q${x + 7.5} 58.5 ${x + 7.5} 62.5L${x + 6} 64V71Z`, c),
    solid(`M${x + 1.3} 70V64Q${x + 1.3} 61.5 ${x + 3.5} 61.5Q${x + 5.2} 61.5 ${x + 5.2} 64V70Z`),
    pen(`M${x} 66H${x + 6}`, white, 0.7),
  )
  return flat(
    // the sun going down over the North Sea
    skyPrint(14, 24, 10, 'M24 8H48M32 11H56M0 36H10'),
    gulls(44, 18, 0.8),
    water(40),
    pen('M6 43H24M9 46H21M11 49H19M13 52H17', sun, 1.3),
    // the pier on its piles, out to the island and its tower
    pen(repeat(9, (i) => `M${26 + i * 4} 45.5V54`), ink, 1),
    solid('M24 43H58V46H24Z'),
    solid('M36 43V39.5H54V43Z', white),
    pen('M39 39.5V43M43 39.5V43M47 39.5V43M51 39.5V43', accent, 0.7),
    solid('M24 46H40V43.5Q32 40.5 24 43.5Z', white),
    pen('M24 43.5Q32 40.5 40 43.5', ink, 0.9),
    pen('M32 42V12', ink, 1.5),
    disc(32, 17, 3.2, white),
    pen(circle(32, 17, 3.2), ink, 0.8),
    solid(box(29.6, 16.2, 4.8, 1.6), accent),
    disc(32, 10.6, 1.1, brick),
    // the Kurhaus on the boulevard
    solid('M48 54V38H76V54Z', white),
    solid('M54 38Q54 28 62 28Q70 28 70 38Z', accent),
    solid('M60.5 28V25H63.5V28ZM47 39 52 34H72L77 39Z'),
    pen('M62 24V21M54 33H70', ink, 1),
    solid(windows(6, 50, 41, 4.4, 2, 3) + arch(59, 54, 6, 7) + windows(2, 50, 47, 4.4, 2, 3) + windows(2, 67, 47, 4.4, 2, 3)),
    solid('M46 53H76V56H46Z', brick),
    // the beach, a windbreak and the hooded chairs
    solid('M0 58Q40 52 76 56V76H0Z', sand),
    pen('M0 57.6Q40 51.6 76 55.6', white, 1.4),
    solid('M44 71V62H68V71Z', white),
    pen('M47 62V71M53 62V71M59 62V71M65 62V71', brick, 2.2),
    pen('M44 62H68', ink, 0.8),
    chair(8, brick),
    chair(19, accent),
    chair(30, sun),
    pen('M2 74H40M46 74H74', brick, 0.9),
  )
}

// Hamburg • the Elbphilharmonie on its warehouse, the Speicherstadt's Wasserschloss, the Landungsbrücken.
function elphi() {
  const wave = 'M6 36V27Q11 21 17 25Q24 13 34 20Q42 9 51 15Q60 2 71 11V36Z'
  return flat(
    skyPrint(17, 14, 8, 'M0 26H14M30 6H50M40 9H60'),
    gulls(26, 25, 0.75),
    // a crane across the water
    pen('M70 52V20M64 22H76M70 20 76 24M66 22V26', dusk, 1.3),
    solid('M0 52V44H6V40H10V52Z', dusk),
    // the glass wave over the plaza gap
    solid(wave, white),
    pen('M6 29H71M6 32H71M8 26H18M18 23H33M30 20H46M44 17H56M52 14H68', sky, 0.8),
    solid('M10 34q2-5 4 0ZM20 34q2-6 4 0ZM30 34q2-5 4 0ZM40 34q2-6 4 0ZM50 34q2-5 4 0ZM60 34q2-6 4 0ZM15 27q2-4 4 0ZM35 24q2-5 4 0ZM55 21q2-5 4 0Z', accent),
    pen(wave, ink, 1.2),
    solid('M6 36H71V39H6Z'),
    pen('M12 36V39M24 36V39M36 36V39M48 36V39M60 36V39', white, 0.7),
    // the Kaispeicher's brick
    solid('M7 56V39H70V56Z', brick),
    solid(windows(12, 9.5, 41, 5, 2.2, 2.6) + windows(12, 9.5, 46, 5, 2.2, 2.6) + windows(12, 9.5, 51, 5, 2.2, 2.6)),
    pen('M7 39V56M70 39V56', ink, 1),
    water(56),
    // a harbour ferry
    solid('M18 64H52L48 69H22Z'),
    solid('M24 64V60H44L47 64Z', white),
    solid(windows(4, 27, 61, 4.4, 2.6, 2)),
    pen('M30 60V56', ink, 1.1),
    pen('M20 71H50M27 74H44', sun, 1.2),
  )
}

function speicher() {
  const warehouse = (x, w, top, side) => flat(
    solid(`M${x} 58V${top + 8}l${n(w * 0.25)}-8h${n(w * 0.5)}l${n(w * 0.25)} 8V58Z`, brick),
    solid(`M${n(x + w * 0.25 - 1)} ${top + 0.5}l${n(w * 0.25 + 1)}-6 ${n(w * 0.25 + 1)} 6Z`, accent),
    solid(arcade(3, n(x + w * 0.16), top + 16, n(w * 0.25), n(w * 0.14), 7, lancet) + arcade(3, n(x + w * 0.16), top + 26, n(w * 0.25), n(w * 0.14), 7, lancet) + arcade(3, n(x + w * 0.16), top + 36, n(w * 0.25), n(w * 0.14), 7, lancet)),
    pen(`M${x} ${top + 18}H${x + w}M${x} ${top + 28}H${x + w}`, sand, 0.9),
    pen(`M${side} ${top + 8}V58`, ink, 1),
  )
  return flat(
    skyPrint(38, 13, 8, 'M0 7H20M6 10H24M48 22H76'),
    gulls(52, 8, 0.8),
    // the Wasserschloss at the fork of two fleets
    solid('M30 54V22H46V54Z', brick),
    solid('M29 22 33 14H43L47 22Z', accent),
    solid('M27.5 26V16H32V26ZM44 26V16H48.5V26Z', brick),
    solid('M27 16.5 29.75 10 32.5 16.5ZM43.5 16.5 46.25 10 49 16.5Z', accent),
    solid(arcade(3, 32.4, 32, 4.4, 2.6, 6, lancet) + arcade(3, 32.4, 41, 4.4, 2.6, 6, lancet) + arcade(3, 32.4, 50, 4.4, 2.6, 6, lancet)),
    pen('M30 35H46M30 44H46M29 22H47', sand, 1),
    pen('M38 14V9', ink, 1.1),
    warehouse(-4, 26, 18, 22),
    warehouse(54, 26, 14, 54),
    // the two fleets meeting in front of it
    water(54),
    solid('M30 54H46L49 57H27Z', ink),
    pen('M0 54H22M54 54H76', ink, 1.6),
    pen('M30 58H46M33 61H43M8 60H20M58 60H70', brick, 1.6),
    pen('M18 66H38M40 69H58M24 72H36', sun, 1.2),
    // a barge moored along the quay
    solid('M54 64H74L72 68H56Z'),
    solid('M58 64V61.5H66V64Z', sand),
  )
}

function hafen() {
  const dome = (x, r) => flat(
    solid(`M${x - r} 42Q${x - r} ${42 - r * 1.3} ${x} ${42 - r * 1.3}Q${x + r} ${42 - r * 1.3} ${x + r} 42Z`, accent),
    pen(`M${x} ${n(42 - r * 1.3)}V${n(39 - r * 1.3)}`, ink, 1),
    pen(`M${x - r} 42H${x + r}`, ink, 1),
  )
  return flat(
    skyPrint(30, 15, 9, 'M0 9H18M44 8H66M50 11H74'),
    gulls(42, 20, 0.8),
    // the Michel on the hill behind
    solid('M8 44V24H16V44Z', brick),
    solid('M8.5 24V16H15.5V24Z', sand),
    solid('M9 16Q9 12 12 11Q15 12 15 16Z', accent),
    solid('M10 11V7H14V11Z', sand),
    solid('M10.5 7Q12 1 13.5 7Z', accent),
    pen('M12 1V-2M8 24H16M8.5 16H15.5', ink, 1),
    clock(12, 20, 2.2),
    solid('M0 44Q10 39 24 41T52 38L76 40V48H0Z', dusk),
    // the Landungsbrücken and their copper domes
    solid('M0 56V42H62V56Z', sand),
    dome(10, 5),
    dome(30, 6),
    dome(50, 5),
    solid(arcade(10, 2, 55, 6, 3.6, 8)),
    pen('M0 46H62', brick, 1.4),
    // the Pegelturm with its clock
    solid('M62 56V22H72V56Z', sand),
    solid('M61 22Q67 12 73 22Z', accent),
    pen('M67 15V10M61 22H73', ink, 1.2),
    clock(67, 29, 3.2),
    solid(lancet(64.5, 44, 5, 8)),
    pen('M62 36H72', brick, 1.4),
    solid('M72 56V40H76V56Z', brick),
    water(56),
    // the pontoons and a ferry
    solid('M0 56H76V59H0Z'),
    pen('M10 59V63M30 59V63M50 59V63', ink, 1.2),
    solid('M40 66H70L66 71H44Z'),
    solid('M46 66V62H62L65 66Z', white),
    solid(windows(4, 48.5, 63, 3.6, 2.2, 1.8)),
    pen('M50 62V58', ink, 1.1),
    pen('M6 66H30M12 70H26M44 73H66', sun, 1.2),
  )
}

/** An onion dome standing on the line y, r its half-width at the waist. */
function onion(cx, y, r) {
  return `M${n(cx - r * 0.72)} ${n(y)}C${n(cx - r * 1.3)} ${n(y - r * 0.55)} ${n(cx - r * 1.05)} ${n(y - r * 1.5)} ${n(cx)} ${n(y - r * 2.4)}C${n(cx + r * 1.05)} ${n(y - r * 1.5)} ${n(cx + r * 1.3)} ${n(y - r * 0.55)} ${n(cx + r * 0.72)} ${n(y)}Z`
}

// Dnipro • the long embankment at sundown, St Nicholas on Monastyrskyi Island, the Transfiguration Cathedral.
function naberezhna() {
  const lamp = (x, y, h) => flat(
    pen(`M${x} ${y}V${y - h}M${x - 3} ${y - h + 1.2}Q${x} ${y - h - 1} ${x + 3} ${y - h + 1.2}`, ink, 1.1),
    disc(x - 3, y - h + 2.6, 1.3, white), disc(x + 3, y - h + 2.6, 1.3, white), disc(x, y - h - 0.8, 1.1, white),
  )
  return flat(
    skyPrint(52, 22, 11, 'M0 12H26M8 15H34M58 7H76'),
    gulls(18, 24, 0.8),
    // the far bank and the long bridge across the river
    solid('M0 38 10 35 26 37 40 33 58 36 76 34V42H0Z', dusk),
    water(40),
    pen('M0 39H76', ink, 1.8),
    pen(repeat(8, (i) => `M${4 + i * 10} 39V45`), ink, 1.2),
    pen('M40 46H64M44 49H60M47 52H57M49 55H55', sun, 1.4),
    // a river boat
    solid('M8 52H30L27 56H11Z'),
    solid('M12 52V49H26L28 52Z', white),
    solid(windows(3, 14, 50, 4, 2.2, 1.6)),
    // the embankment: balustrade, lamps and poplars
    solid('M0 60H76V64H0Z', sand),
    pen(repeat(19, (i) => `M${1.5 + i * 4} 64V69`), sand, 1.6),
    solid('M0 69H76V76H0Z', sand),
    pen('M0 60H76M0 69H76', ink, 1),
    pen('M0 72H76', brick, 0.9),
    lamp(14, 60, 30),
    lamp(40, 60, 30),
    solid('M66 60Q59 42 65 18Q71 42 72 60ZM57 60Q53 46 58.5 32Q63 46 61.5 60Z'),
    pen('M65 58V34M58.6 58V44', accent, 0.8),
  )
}

function monastyrskyi() {
  return flat(
    skyPrint(17, 17, 9, 'M0 28H26M38 9H62M50 12H76'),
    gulls(30, 22, 0.8),
    solid('M0 44 14 40 30 43 44 39 60 42 76 38V48H0Z', dusk),
    water(46),
    // the island's trees round the church
    solid('M28 52Q27 42 34 41Q36 34 43 37Q48 33 54 37Q61 35 63 41Q71 41 70 52Z', accent),
    // St Nicholas: white walls, one gilded onion, its small porch
    solid('M38 50V33H54V50Z', white),
    solid('M42 33V27H50V33Z', white),
    solid(onion(46, 27, 4.2), sun),
    pen(cross(46, 13.4, 4.6) + 'M38 33H54M42 27H50', ink, 1),
    solid('M34 50V40H38V50Z', white),
    solid(onion(36, 40, 2.2), sun),
    pen('M36 34.6V32', ink, 0.8),
    solid(arch(44, 50, 4, 7) + arch(40, 44, 2.4, 4.5) + arch(49.6, 44, 2.4, 4.5) + arch(44.6, 31.5, 2.8, 3.4)),
    solid('M26 52Q48 47 72 52V55H26Z'),
    // the footbridge from the embankment
    pen('M0 48Q16 41 30 50', ink, 1.8),
    pen('M0 44.6Q16 37.6 30 46.6M3 47V43.4M7.5 45.6V42M12 44.6V41M16.5 44.2V40.6M21 44.6V41M25.5 45.8V42.2', ink, 0.7),
    pen('M38 58H58M42 61H54M45 64H51', sun, 1.4),
    pen('M4 66H24M54 70H72', sky, 1),
    solid('M0 68Q10 64 22 68L30 76H0Z'),
  )
}

function sobor() {
  return flat(
    skyPrint(58, 17, 9, 'M0 12H24M8 15H30M40 30H54'),
    gulls(6, 22, 0.8),
    solid('M0 52 14 47 34 49 56 45 76 48V76H0Z', dusk),
    // the drum, its dome and gilded lantern
    solid('M26 34V26H50V34Z', white),
    solid(arcade(6, 28, 33, 4, 2.4, 5)),
    solid('M24 26Q24 12 38 12Q52 12 52 26Z', accent),
    pen('M24 26H52M31 25Q31 15 38 13M45 25Q45 15 38 13', white, 0.9),
    solid('M35.5 12V8H40.5V12Z', white),
    solid(onion(38, 8, 2.6), sun),
    pen(cross(38, -1.4, 4.6), ink, 1),
    // the body and its columned portico
    solid('M12 62V34H64V62Z', sand),
    solid('M22 40 38 31 54 40Z', white),
    pen('M22 40 38 31 54 40Z', ink, 1),
    solid('M22 41H54V43H22Z'),
    solid(repeat(6, (i) => box(24 + i * 5.4, 43, 2.6, 17)), white),
    solid('M12 34H64V36H12ZM20 60H56V62H20Z'),
    solid(windows(2, 14.5, 42, 3.6, 2, 7) + windows(2, 56.5, 42, 3.6, 2, 7) + arch(35.6, 60, 4.8, 9)),
    // chestnuts in front and the square
    solid('M0 64Q0 52 7 52Q14 52 14 64ZM62 64Q62 50 69 50Q77 50 76 64Z', accent),
    pen('M7 64V70M69 64V70', ink, 1.4),
    solid('M0 68H76V76H0Z'),
    pen('M4 71H30M40 72H70', sand, 1),
  )
}

// Moscow • the painted onions of St Basil's, a vaulted metro hall, a river tram under the embankment high-rise.
function pokrovsky() {
  const dome = (cx, y, r, fill, stripe, kind) => {
    const shape = onion(cx, y, r)
    const lines = kind === 'twist'
      ? [-0.55, 0, 0.55].map((k) => `M${n(cx + k * r * 1.2)} ${n(y)}Q${n(cx + k * r * 1.5 + r * 0.45)} ${n(y - r * 1.2)} ${n(cx)} ${n(y - r * 2.3)}`).join('')
      : kind === 'zig'
        ? [0.35, 0.85, 1.35].map((t) => { const w = r * (1.05 - t * 0.28); return `M${n(cx - w)} ${n(y - r * t)}l${n(w / 2)} ${n(-r * 0.3)} ${n(w / 2)} ${n(r * 0.3)} ${n(w / 2)} ${n(-r * 0.3)} ${n(w / 2)} ${n(r * 0.3)}` }).join('')
        : [0.4, 0.95, 1.5].map((t) => { const w = r * (1.08 - t * 0.3); return `M${n(cx - w)} ${n(y - r * t)}H${n(cx + w)}` }).join('')
    return flat(solid(shape, fill), pen(lines, stripe, n(r * 0.24)), pen(shape, ink, 0.8), pen(`M${cx} ${n(y - r * 2.4)}v${n(-r * 0.7)}`, ink, 0.9))
  }
  const drum = (x, top, w, c) => flat(
    solid(box(x, top, w, 52 - top), c),
    solid(arcade(2, n(x + w * 0.18), n(top + 7), n(w * 0.38), n(w * 0.26), 4.5), ink),
    pen(`M${x} ${n(top + 1)}H${x + w}`, white, 1.2),
  )
  return flat(
    skyPrint(60, 13, 8, 'M0 8H18M6 11H24M44 26H66'),
    gulls(4, 26, 0.8),
    // the central tent and its little gilded onion
    solid('M34 40 38 9 42 40Z', sand),
    pen('M35.5 32 38 12 40.5 32M34.8 36H41.2M35.6 28H40.4M36.4 20H39.6', brick, 0.9),
    solid(onion(38, 9, 1.6), sun),
    pen('M38 5.2V2', ink, 0.9),
    drum(10, 30, 12, brick),
    drum(54, 30, 12, brick),
    drum(22, 34, 10, white),
    drum(44, 34, 10, white),
    dome(16, 30, 6.2, sun, ink, 'twist'),
    dome(60, 30, 6.2, accent, white, 'zig'),
    dome(27, 34, 5.2, brick, white, 'twist'),
    dome(49, 34, 5.2, white, accent, 'band'),
    solid('M30 52V36H46V52Z', brick),
    solid(arch(35, 50, 6, 9)),
    pen('M30 36H46M30 42H46', white, 1),
    // the gallery and the square
    solid('M4 60V50H72V60Z', sand),
    solid(arcade(10, 6, 60, 6.6, 3.8, 6)),
    pen('M4 50H72', brick, 1.6),
    solid('M0 60H76V76H0Z'),
    pen('M2 64H30M36 64H74M8 68H44M50 68H68M14 72H62', sand, 0.9),
  )
}

function metro() {
  // a vaulted station hall seen down its length, vanishing at (38, 44)
  const k = (s) => [1, 0.7, 0.48, 0.32].map((v) => v * s)
  const archAt = (s) => {
    const x0 = n(38 - 34 * s), x1 = n(38 + 34 * s), spring = n(44 + (34 - 44) * s), top = n(44 + (6 - 44) * s)
    return `M${x0} ${n(44 + 32 * s)}V${spring}Q${x0} ${top} 38 ${top}Q${x1} ${top} ${x1} ${spring}V${n(44 + 32 * s)}`
  }
  return flat(
    solid('M0 0H76V76H0Z', sand),
    // the receding vault and its stucco frames
    solid('M0 0H76V30Q76 10 60 8Q38 4 16 8Q0 10 0 30Z', white),
    ...k(1).map((s, i) => pen(archAt(s), i === 0 ? brick : white, n(3.2 * s + 0.6))),
    pen(archAt(1), ink, 0.8),
    // mosaic panels set in the vault between the arches
    solid('M10 22Q12 13 20 10.5L21.5 14Q15 16.5 13.5 23ZM66 22Q64 13 56 10.5L54.5 14Q61 16.5 62.5 23Z', accent),
    pen('M10 22Q12 13 20 10.5L21.5 14Q15 16.5 13.5 23ZM66 22Q64 13 56 10.5L54.5 14Q61 16.5 62.5 23Z', sun, 0.6),
    // the far tunnel mouth and a train's lamps coming out of it
    solid(arch(33, 50, 10, 8)),
    solid('M35 50V46.5Q35 44.6 38 44.6Q41 44.6 41 46.5V50Z', accent),
    disc(36.3, 48.4, 0.8, sun),
    disc(39.7, 48.4, 0.8, sun),
    // chandeliers
    ...[[38, 15, 3.6, 0], [21, 26, 2.4, 12], [55, 26, 2.4, 12], [38, 33, 1.8, 26]].map(([x, y, r, from]) => flat(
      pen(`M${x} ${from}V${n(y - r)}`, ink, 0.6),
      solid(`M${x - r} ${y}Q${x} ${n(y + r * 1.4)} ${x + r} ${y}Z`, sun),
      pen(`M${n(x - r * 1.2)} ${y}H${n(x + r * 1.2)}`, ink, 0.8),
      disc(x, n(y + r * 1.05), n(r * 0.35), white),
    )),
    // pillars and the granite floor
    solid('M0 76V40H4V76ZM72 76V40H76V76Z', white),
    solid('M0 60 38 50 76 60V76H0Z', brick),
    pen('M0 64 38 50 76 64M0 70 38 50 76 70M10 76 38 50M24 76 38 50M52 76 38 50M66 76 38 50', sand, 0.9),
    pen('M0 60 38 50 76 60', ink, 1),
  )
}

function moskvaReka() {
  const tier = (x, y, w, h) => flat(solid(box(x, y, w, h), sand), solid(windows(Math.floor(w / 3.2), n(x + 1), n(y + 2), 3.2, 1.4, n(h - 4)), ink), pen(`M${x} ${y}H${x + w}`, brick, 1.2))
  return flat(
    skyPrint(61, 16, 9, 'M0 9H20M6 12H26M44 30H70'),
    gulls(48, 8, 0.8),
    // the embankment high-rise, tier on tier to its needle
    tier(10, 40, 56, 16),
    tier(16, 32, 12, 8),
    tier(48, 32, 12, 8),
    tier(29, 22, 18, 18),
    tier(32, 14, 12, 8),
    tier(34.5, 9, 7, 5),
    solid('M35 9 38 2.5 41 9Z', brick),
    pen('M38 2.5V-1', sun, 1.1),
    solid('M16 32 22 28 28 32ZM48 32 54 28 60 32Z', brick),
    pen('M22 28V25M54 28V25', ink, 0.9),
    // the embankment wall and its lamps
    solid('M0 56H76V60H0Z', brick),
    pen('M0 56H76', ink, 1),
    pen('M8 56V48M30 56V48M52 56V48M72 56V48', ink, 0.9),
    disc(8, 47.4, 1.2), disc(30, 47.4, 1.2), disc(52, 47.4, 1.2), disc(72, 47.4, 1.2),
    water(60),
    // a river tram
    solid('M14 67H56L52 72H18Z'),
    solid('M20 67V63H50L52 67Z', white),
    solid(windows(6, 22, 64, 4.4, 2.6, 2)),
    pen('M18 67H54', sun, 1),
    pen('M20 74H48M60 64H72M64 67H70', sun, 1.2),
  )
}

export const europeExtra = [
  {
    id: 'amsterdam',
    names: names('Amsterdam', 'Амстердам', 'Амстердам'),
    aliases: ['амстердам', 'mokum', 'a’dam', "a'dam", 'amsterdão', 'amszterdam'],
    latin: 'AMSTERDAM',
    nation: 'NEDERLAND',
    value: '€1,50',
    stamps: [
      stamp('GRACHTEN', names('Canal houses', 'Дома на каналах', 'Будинки на каналах'), grachten()),
      stamp('MAGERE BRUG', names('Magere Brug at dusk', 'Мост Магере Брюг вечером', 'Міст Магере Брюг увечері'), magereBrug()),
      stamp('FIETSEN', names('Bikes on a canal bridge', 'Велосипеды на мосту через канал', 'Велосипеди на мосту через канал'), fietsen()),
    ],
  },
  {
    id: 'rotterdam',
    names: names('Rotterdam', 'Роттердам', 'Роттердам'),
    aliases: ['роттердам', 'rotterdão', 'rotterdami'],
    latin: 'ROTTERDAM',
    nation: 'NEDERLAND',
    value: '€1,50',
    stamps: [
      stamp('ERASMUSBRUG', names('Erasmus Bridge', 'Мост Эразма', 'Міст Еразма'), erasmusbrug()),
      stamp('KUBUSWONING', names('Cube houses', 'Кубические дома', 'Кубічні будинки'), kubus()),
      stamp('MARKTHAL', names('Markthal market hall', 'Рынок Маркхал', 'Ринок Маркгал'), markthal()),
    ],
  },
  {
    id: 'the-hague',
    names: names('The Hague', 'Гаага', 'Гаага'),
    aliases: ['den haag', 'the hague', 'hague', '’s-gravenhage', "'s-gravenhage", 's-gravenhage', 'гаага', 'ден хааг', 'la haye', 'la haya', 'l’aia', "l'aia", 'haga', 'haag'],
    latin: 'DEN HAAG',
    nation: 'NEDERLAND',
    value: '€1,50',
    stamps: [
      stamp('BINNENHOF', names('Binnenhof on the Hofvijver', 'Бинненхоф над прудом Хофвейвер', 'Бінненгоф над ставком Гофвейвер'), binnenhof()),
      stamp('VREDESPALEIS', names('Peace Palace', 'Дворец Мира', 'Палац Миру'), vredespaleis()),
      stamp('KURHAUS', names('Scheveningen pier & Kurhaus', 'Пирс и Курхаус в Схевенингене', 'Пірс і Кургауз у Схевенінгені'), scheveningen()),
    ],
  },
  {
    id: 'hamburg',
    names: names('Hamburg', 'Гамбург', 'Гамбург'),
    aliases: ['гамбург', 'hambourg', 'amburgo', 'hamburgo', 'hamburk'],
    latin: 'HAMBURG',
    nation: 'DEUTSCHLAND',
    value: '€0,95',
    stamps: [
      stamp('ELPHI', names('Elbphilharmonie', 'Эльбская филармония', 'Ельбська філармонія'), elphi()),
      stamp('SPEICHER', names('Speicherstadt', 'Шпайхерштадт', 'Шпайхерштадт'), speicher()),
      stamp('HAFEN', names('Landungsbrücken & the Michel', 'Ландунгсбрюккен и Михель', 'Ландунгсбрюкен і Міхель'), hafen()),
    ],
  },
  {
    id: 'dnipro',
    names: names('Dnipro', 'Днепр', 'Дніпро'),
    aliases: ['днипро', 'днепр', 'dnepr', 'dniepr', 'dnjepr', 'dnipropetrovsk', 'dnepropetrovsk', 'днепропетровск', 'дніпропетровськ'],
    latin: 'DNIPRO',
    nation: 'UKRAЇNA',
    value: '23,00',
    stamps: [
      stamp('NABEREZHNA', names('Riverfront at sundown', 'Набережная на закате', 'Набережна на заході сонця'), naberezhna()),
      stamp('MONASTYRSKYI', names('Monastyrskyi Island', 'Монастырский остров', 'Монастирський острів'), monastyrskyi()),
      stamp('SOBOR', names('Transfiguration Cathedral', 'Спасо-Преображенский собор', 'Спасо-Преображенський собор'), sobor()),
    ],
  },
  {
    id: 'moscow',
    names: names('Moscow', 'Москва', 'Москва'),
    aliases: ['moskva', 'moskau', 'moscou', 'mosca', 'moscú', 'moskwa', 'moskou', 'moszkva', 'мск'],
    latin: 'MOSKVA',
    nation: 'ROSSIYA',
    value: '45,00',
    stamps: [
      stamp('POKROVSKY', names('St Basil’s Cathedral', 'Храм Василия Блаженного', 'Собор Василя Блаженного'), pokrovsky()),
      stamp('METRO', names('Metro station hall', 'Зал станции метро', 'Зал станції метро'), metro()),
      stamp('MOSKVA-REKA', names('River tram on the Moskva', 'Речной трамвай на Москве-реке', 'Річковий трамвай на Москві-ріці'), moskvaReka()),
    ],
  },
]
