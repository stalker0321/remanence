/**
 * European city postage, first issue (Astra, December 2026): sixteen cities,
 * three colour prints each, in the 76 x 76 window of the study's stamp. The
 * drawings came from the design handoff (stamps/europe_city_stamps_batch1.mjs)
 * and were reviewed before they shipped: Lviv's tram runs under one thin
 * overhead wire with a pantograph, Milan's wire no longer cuts the clock
 * tower. generate.mjs adds the cities to the registry.
 */
import {
  accent, arcade, arch, box, brick, circle, clock, cross, cypress, disc, dusk, flat, gulls, ink, lancet,
  n, names, pen, place, polar, radial, repeat, row, sand, sky, skyPrint, solid, stamp, sun, water, white, windows,
} from './kit.mjs'

// London • Parliament across the river, high-level walkways, a Routemaster.
function westminster() {
  return flat(
    skyPrint(19, 22, 12, 'M0 27H23M6 30H34M57 15H76'),
    gulls(5, 9),
    solid('M0 43 7 39 15 43 25 37 37 41 59 42 70 35 76 41V62H0Z', dusk),
    solid('M0 60V40H4L6 32 8 40H14L16 32 18 40V45H24L27 35 30 45H37L40 38 43 45H64L67 41 69 47H76V60Z', ink),
    solid('M0 42H17V48H76V60H0Z', sand),
    solid(arcade(16, 1, 57, 4.7, 2.6, 8, lancet) + windows(3, 3, 43, 4, 2, 4)),
    pen('M0 58H76M18 46H43M0 41H17', brick, 1.5),
    solid('M40 60V22H60V60ZM42 22V18L46 13 49 3 52 13 57 18V22Z'),
    solid('M42 25H56V60H42ZM44 18H54V22H44Z', sand),
    solid('M56 25 59 23V60H56ZM50 9 55 18H51Z', brick),
    pen('M49 1V9M39 21V26M60 21V26M45 18V22M49 18V22M53 18V22', ink, 1.2),
    pen('M39 23H61M40 40H59M40 55H59', sun, 1.7),
    solid(windows(4, 43, 42, 3.5, 1.7, 12), accent),
    clock(49, 32, 6.5),
    solid('M0 59H76V64H0Z'),
    water(63),
    pen('M40 65h20m-16 3h12m-16 3h10m-5 3h10M4 67h15', sun, 1.4),
  )
}

function towerBridge() {
  const pier = flat(
    solid('M-9 60V55H-7V28L-9 25H-7L-5 15-3 25H3L5 15 7 25H9L7 28V55H9V60Z'),
    solid('M-6 28H6V54H-6Z', sand),
    solid('M3 28H6V54H3Z', brick),
    solid('M-4 25-2 21 0 12 2 21 4 25Z'),
    pen('M0 9V15M-8 26H8M-8 39H8', ink, 1.4),
    solid('M0 9V5L7 7Z', brick),
    solid(lancet(-3.3, 51, 6.6, 10) + arcade(3, -4.5, 36, 3.4, 2.1, 6, lancet)),
    pen('M-7 28H7M-7 38H7M-8 56H8', white, 1.2),
    pen('M-5 40V51M5 40V51', accent, 0.9),
  )
  return flat(
    skyPrint(37, 19, 11, 'M0 16H11M28 13H54M43 16H64M64 35H76'),
    solid('M0 45 9 42 22 46 32 41 36 42 39 35 42 41 49 43 65 40 76 44V56H0Z', dusk),
    water(53),
    pen('M0 48Q9 45 17 26M76 48Q67 45 59 26', accent, 2.6),
    pen('M4 46V51M9 40V51M13 34V51M72 46V51M67 40V51M63 34V51', ink, 1),
    solid('M16 26H60V32H16Z'),
    pen('M24 27H52M24 31H52', white, 0.85),
    pen('M24 30l3-2 3 2 3-2 3 2 3-2 3 2 3-2 3 2 3-2', sand, 0.9),
    place(17, 0, pier),
    place(59, 0, pier),
    pen('M0 52H76', ink, 4),
    pen('M0 51H76', sky, 1.4),
    pen('M10 62h11m-7 4h13m-18 3h10M51 62h16m-12 3h7m-12 4h10', ink, 1.7),
    pen('M29 57h18m-14 3h12m-16 6h12m-8 4h8', sun, 1.3),
  )
}

function londonEye() {
  const spokes = radial(16, (a) => `M47 29L${polar(47, 29, 23, a).join(' ')}`)
  const capsules = radial(20, (a) => circle(...polar(47, 29, 24, a), 1.45))
  return flat(
    skyPrint(15, 23, 10, 'M0 12H24M5 15H18M60 39H76'),
    gulls(4, 8, 0.78),
    pen(spokes, accent, 0.7),
    pen(circle(47, 29, 23), ink, 1.7),
    solid(capsules),
    pen('M34 57 47 29 60 57', ink, 3),
    disc(47, 29, 3),
    disc(47, 29, 1.55, ink),
    solid('M0 47V39H10V35H16V43H26V40H34V47H46V43H55V47H67V38H76V57H0Z', dusk),
    water(53),
    pen('M54 57h17M60 61h14', sun, 1.3),
    solid('M0 65H76V76H0Z'),
    pen('M0 71H76', sand),
    solid('M6 66V41Q6 35 13 35H45Q51 35 51 41V55H55V66Z', '#c1452a'),
    solid(windows(5, 9, 39, 7, 5, 8) + box(44, 39, 5, 8) + windows(4, 9, 52, 7, 5, 8) + box(38, 52, 5, 14) + box(45, 52, 4, 5)),
    pen('M9 49.5H49M10 63H36M50 60H55', sand, 1.4),
    pen('M10 40H13M17 40H20M24 40H27M31 40H34M38 40H41M45 40H48', sky),
    solid(circle(16, 65, 4.2) + circle(46, 65, 4.2)),
    solid(circle(16, 65, 1.65) + circle(46, 65, 1.65), sand),
  )
}

// Barcelona • pierced belfries, trencadís and the dragon's back.
function sagrada() {
  const belfry = (x, y, h) =>
    place(
      x,
      y,
      flat(
        solid('M-6 55Q-5 18-1 5H1Q5 18 6 55Z', brick),
        solid('M-5 54Q-4 20-1 6L1 54Z', sand),
        solid(repeat(5, (i) => `M-1.6 ${13 + i * 7}h1.2v5h-1.2Zm2.7 0h1.2v5H1.1Z`)),
        pen('M-3.5 31H3.5M-4.5 45H4.5M0 0V7', ink, 1.1),
        solid('M0 0 2.8 3 0 7-2.8 3Z', sun),
        disc(0, 3, 1.2, accent),
      ),
      1,
      n(h / 55),
    )
  return flat(
    skyPrint(59, 19, 12, 'M1 11H17M7 14H23M44 28H76'),
    gulls(3, 6, 0.8),
    solid('M0 54 11 46 21 51 39 40 56 50 68 42 76 46V76H0Z', dusk),
    belfry(15, 18, 45),
    belfry(61, 18, 45),
    belfry(29, 6, 56),
    belfry(47, 6, 56),
    solid('M5 70 15 46 22 51 28 40 32 45 38 24 44 45 48 40 54 51 61 46 71 70Z', ink),
    solid('M9 70 16 50 23 56 29 44 32 49 38 32 44 49 47 44 54 56 60 50 67 70Z', sand),
    solid('M25 69 38 41 51 69Z', brick),
    solid(lancet(32, 70, 12, 20) + lancet(15, 70, 8, 14) + lancet(53, 70, 8, 14)),
    disc(38, 45, 2.4, sun),
    pen(cross(38, 20, 7) + 'M38 57V70M19 62V70M57 62V70', sun, 1.1),
    solid('M0 76V60Q4 50 11 59L13 69H63L65 59Q69 51 76 57V76Z', ink),
    pen('M8 70H68M17 73H58', sand, 1.2),
  )
}

function guell() {
  const crest = 'M0 47Q11 39 28 49T58 49Q69 42 76 45'
  const tiles = repeat(19, (i) => {
    const x = 2 + 4 * i,
      y = n(53 - 4.5 * Math.cos(((x - 10) * Math.PI) / 31))
    return `M${x} ${y}l1.9 2.6-1.9 2.6-1.9-2.6Z`
  })
  return flat(
    skyPrint(54, 16, 11, 'M0 20H13M33 8H50M42 11H62'),
    gulls(38, 22, 0.82),
    solid('M0 36Q18 26 33 33T76 28V58H0Z', dusk),
    solid('M0 42 17 37 29 41 45 33 60 39 76 34V58H0Z', accent),
    solid('M16 40 19 18 22 14 25 18 28 40Z', white),
    solid(box(19.6, 20, 2.4, 2.4) + box(22, 22.4, 2.4, 2.4) + box(19.3, 24.8, 2.4, 2.4) + box(21.7, 27.2, 2.4, 2.4) + box(19, 29.6, 2.4, 2.4) + box(23.8, 29.6, 2.4, 2.4) + box(21.4, 32, 2.4, 2.4), accent),
    solid('M17 19Q20 9 22 11Q26 10 27 19Z'),
    pen(cross(22, 4, 9), ink, 2),
    solid('M4 52V39Q7 31 16 32L22 27 29 33Q38 32 40 43V58ZM44 57V41Q44 35 52 34L57 26 63 33Q71 34 71 43V54Z', brick),
    pen('M3 41Q6 29 15 33Q22 21 28 33Q37 30 40 44M44 42Q45 33 52 35Q58 20 63 34Q70 32 72 42', white, 3.2),
    solid(arch(18, 50, 8, 13) + arch(9, 46, 4, 7) + arch(30, 48, 4, 8) + arch(55, 50, 6, 12)),
    disc(57.5, 26, 2, white),
    solid(crest + 'V76H0Z', white),
    pen(crest, ink, 2),
    pen('M0 51Q11 43 28 53T58 53Q69 46 76 49', accent, 2.4),
    solid(tiles, brick),
    pen('M0 60Q11 52 28 62T58 62Q69 55 76 58', sun, 2.6),
    solid('M0 63Q11 55 28 65T58 65Q69 58 76 61V76H0Z'),
    solid('M2 62 12 61 10 76H5ZM21 64 29 67 27 76H22ZM45 69 54 67 52 76H47ZM65 63 74 61 72 76H67Z', sand),
  )
}

function batllo() {
  const balconies = row(2, 33, 19, (x) => repeat(3, (i) => `M${x} ${30 + i * 10}q5 3 11 0l-2 5-3.5 1-3.5-1Z`))
  const eyes = row(2, 36, 19, (x) => repeat(3, (i) => circle(x, 33 + i * 10, 1.15) + circle(x + 5, 33 + i * 10, 1.15)))
  return flat(
    skyPrint(17, 17, 11, 'M0 9H28M56 11H76'),
    solid('M0 49 16 43 27 46 64 29 76 34V76H0Z', dusk),
    solid('M23 76V25Q42 2 70 22V76Z', accent),
    solid('M22 30C38 11 48 5 60 12Q68 17 70 27Q56 19 47 23T22 30Z', brick),
    pen('M23 28Q45 0 60 12L70 24', sun, 2.3),
    pen('M24 31Q35 28 45 24T70 27', white, 2.8),
    solid('M24 30V19Q20 15 27 10Q33 15 30 19V28Z', sand),
    pen(cross(27, 4, 9), ink, 1.7),
    solid(windows(2, 34, 26, 19, 9, 7) + windows(2, 34, 37, 19, 8, 6) + windows(2, 34, 47, 19, 8, 6)),
    solid(balconies, white),
    solid(eyes),
    solid('M23 76V57Q36 61 47 57T70 57V76Z', sand),
    solid(arcade(4, 27, 73, 10.5, 8, 12)),
    pen('M24 66Q45 62 69 66', white, 1.3),
    solid(
      'M5 76Q14 53 13 34H16Q17 52 11 76ZM14 34Q3 32 0 43Q0 33 9 31Q3 27 0 30Q5 22 13 28Q8 19 4 20Q13 17 16 28Q20 17 29 20Q21 23 18 30Q28 24 33 35Q25 30 19 33Q27 35 24 46Q21 37 15 34Q10 37 6 46Q4 37 14 34Z',
    ),
    pen('M9 68 12 65M11 59 14 56M13 50 15 48', sand, 1.1),
  )
}

// Venice • the stepped arcade, the piazzetta and a single oar.
function rialto() {
  return flat(
    skyPrint(15, 14, 9, 'M1 22H29M45 10H70M58 13H76'),
    gulls(49, 20),
    solid('M0 31 8 26 16 30V40H57V31L69 25 76 30V56H0Z', dusk),
    water(48),
    solid('M0 55V35L27 25V20L38 13 49 20V25L76 35V55H66C59 35 17 35 10 55Z'),
    solid('M0 49V36L29 25V21L38 15 47 21V25L76 36V49C60 32 16 32 0 49Z', sand),
    solid(
      arch(33, 34, 10, 14) +
        row(4, 2, 6.8, (x, i) => arch(x, n(43 - i * 2.7), 4.4, 8.5) + arch(n(71.6 - x), n(43 - i * 2.7), 4.4, 8.5)),
    ),
    pen('M1 45 31 33H45L75 45M0 34 27 23M49 23 76 34', white, 1.4),
    pen('M4 53C15 31 61 31 72 53', brick, 2.4),
    pen('M8 54C17 34 59 34 68 54', white, 1.3),
    solid('M0 53H11V57H0ZM65 53H76V57H65ZM14 59Q27 64 46 58L40 63H21Z'),
    pen('M4 60H14M51 62H71M14 66H38M25 70H48M30 74H40', sand, 1.3),
    pen('M57 66 59 42M63 70 65 47', ink, 2.8),
    pen('M58 51l2 2m-2 3 2 2m3-2 2 2m-2 3 2 2', white, 1.2),
  )
}

function sanMarco() {
  const cupola = (x, y, r) =>
    place(
      x,
      y,
      flat(
        solid('M-9 5V0Q-9-7-2-9L0-13 2-9Q9-7 9 0V5Z', accent),
        pen('M0-9Q-4-7-4 0M-9 0H9', sand, 1.2),
        pen(cross(0, -16, 5), ink, 1.2),
      ),
      r,
      r,
    )
  return flat(
    skyPrint(56, 17, 10, 'M0 14H21M32 12H54M62 15H76'),
    gulls(31, 19, 0.74),
    cupola(48, 42, 1.1),
    cupola(33, 46, 0.73),
    cupola(64, 46, 0.83),
    solid('M0 65V46H30Q35 39 41 46Q48 32 56 46Q63 38 70 46H76V65Z', sand),
    solid(
      arcade(4, 61, 62, 4, 2.5, 12) +
        arcade(4, 0, 62, 4, 2.5, 13) +
        arch(43, 63, 11, 17) +
        arch(29, 63, 10, 14) +
        arch(57, 63, 10, 14),
    ),
    pen('M29 56H76M31 63H75', white, 1.5),
    solid('M10 65V28H26V65Z', brick),
    solid('M21 29H26V65H21Z', ink),
    pen('M13 34V63M16 34V63M19 34V63', sand, 0.9),
    solid('M9 31V19H27V31Z', white),
    solid(arcade(4, 11, 26, 3.8, 2.5, 6)),
    solid('M8 19 13 15 18 4 23 15 28 19ZM8 27H28V29H8Z'),
    pen('M18 2V7M13 16H23', sun, 2),
    solid('M0 63H76V67H0Z'),
    water(66),
    pen('M9 68H26M13 71H23M9 74H18M37 69H62', sun, 1.4),
  )
}

function gondola() {
  return flat(
    skyPrint(43, 17, 11, 'M10 9H40M16 12H26M44 24H70'),
    gulls(23, 20, 0.8),
    solid('M0 30 14 26 31 37 43 31 59 36 76 20V54H0Z', dusk),
    solid('M0 13 21 23V52H0Z', sand),
    solid('M0 11 22 21 22 25 0 15ZM0 31 21 36V39L0 34Z', brick),
    solid(arcade(3, 1, 30, 6.6, 4.2, 9, lancet) + arch(11, 51, 8, 12)),
    solid('M76 11 57 23V52H76Z', brick),
    solid('M76 8 55 22V26L76 15Z'),
    solid(arcade(3, 59, 35, 6, 3.6, 9) + arch(63, 52, 9, 12)),
    pen('M58 38 76 33M15 44V49', sand, 1.6),
    water(49),
    pen('M26 51H53M37 54H48M29 69H51M21 72H44', sun, 1.2),
    solid('M4 45Q16 62 49 58Q65 57 71 47Q68 61 55 64Q23 70 8 56Z'),
    solid('M3.6 47.5 2.6 39Q2.4 35.6 5.6 35.2L8 35.6Q5.2 37 5.4 39.6L6.4 47.5Z'),
    pen('M3 39.6H0.4M3.2 42H0.6M3.4 44.4H0.8M5.6 37.4 7.6 38.6', ink, 1.15),
    pen('M15 59Q35 67 62 59', sand, 1.25),
    solid('M19 57Q21 51 26 51H36L43 58ZM49 58 51 47 49 41Q49 36 54 37L57 47 59 58H56L53 49 52 58Z'),
    disc(51, 34, 2.65, ink),
    pen('M46 32H56', ink, 1.6),
    pen('M49 31H54', sun, 2),
    pen('M51 39 47 45 42 44M36 40 68 67', ink, 1.5),
    pen('M51 41H55M51 44H56', white, 1.4),
  )
}

// Florence • octagonal ribs, goldsmiths' shops and the Torre d'Arnolfo.
function duomo() {
  return flat(
    skyPrint(58, 18, 11, 'M0 9H18M5 12H27M51 31H76'),
    solid('M0 51 9 46 14 50 39 40 56 48 69 44 76 48V76H0Z', dusk),
    solid('M17 56V43Q20 21 37 15H45Q61 21 65 43V56Z'),
    solid('M18 42Q22 21 38 16H44Q60 22 64 42L53 45H29Z', brick),
    pen('M38 16Q27 29 28 44M44 16Q55 29 54 44M41 16V45M18 42 29 45H53L64 42', white, 1.5),
    solid('M36 16V10L41 4 46 10V16Z', sand),
    solid(arch(39, 15, 4, 6)),
    pen('M41 2V7M35 16H47', ink, 1.6),
    disc(41, 4, 1.6),
    solid('M18 44 29 47H53L65 44V70H18Z', sand),
    solid(circle(25, 51, 2.4) + circle(41, 52, 3.2) + circle(57, 51, 2.4)),
    solid('M15 68V59L30 53H51L59 57 67 52 76 58V76H0V68Z', brick),
    solid('M20 76V62L33 56 47 62 57 59 68 55 76 60V76Z', white),
    solid(arcade(5, 24, 73, 10.5, 5.5, 11, lancet)),
    solid('M4 73V22H20V73Z', sand),
    solid('M16 23H21V73H16Z', brick),
    solid(
      'M2 21H22V25H2ZM3 40H21V43H3ZM3 54H21V57H3Z' +
        arcade(2, 6, 38, 5.5, 4, 11, lancet) +
        arcade(2, 6, 52, 5.5, 4, 8, lancet) +
        box(8, 60, 6, 8),
    ),
    pen('M4 23H20M5 71H21M23 60 33 55 48 61', accent, 1.2),
    pen('M0 74H76', ink, 4),
  )
}

function vecchioBridge() {
  const shop = (x, y, w, c) =>
    flat(
      solid(box(x, y, w, 45 - y), c),
      solid(`M${x - 1} ${y}l3-3h${w - 4}l3 3v1h${-w - 2}Z`, brick),
      solid(windows(2, x + 2, y + 3, (w - 3) / 2, 2.5, 5)),
      pen(`M${x + 1} 44l4 4m${w - 6} -4-3 4`, ink, 1.5),
    )
  return flat(
    skyPrint(33, 16, 11, 'M0 16H17M3 19H25M44 10H65'),
    gulls(50, 14),
    solid('M0 27Q13 19 29 29T62 26L76 23V52H0Z', dusk),
    water(48),
    solid('M0 31H76V49H0Z', sand),
    solid(arcade(3, 27, 42, 8, 6, 10)),
    pen('M0 30H76M0 44H76', ink, 2.5),
    pen('M21 28H55', brick, 2),
    shop(0, 22, 12, white),
    shop(12, 31, 13, sun),
    shop(52, 26, 12, sand),
    shop(64, 21, 12, white),
    solid(windows(2, 2, 34, 4.4, 2.5, 5) + windows(2, 66, 34, 4.4, 2.5, 5)),
    pen('M0 32H11M53 36H76', brick, 1.3),
    solid('M0 47H76V51Q64 51 60 61H54C51 46 25 46 22 61H16Q12 51 0 51Z'),
    pen('M0 47H76M0 50Q14 50 18 59M20 59C26 45 50 45 56 59M58 59Q63 50 76 50', sand, 2),
    solid('M13 57H24L25 63H12ZM52 57H63L64 63H51Z', brick),
    pen('M12 63H25M51 63H64M16 67H23M53 67H61', ink, 2),
    pen('M28 56H48M31 59H42M30 64H45M35 68H43M28 72H40', sun, 1.25),
  )
}

function signoria() {
  return flat(
    skyPrint(20, 21, 12, 'M1 27H30M50 14H71M59 17H76'),
    gulls(8, 9, 0.87),
    solid('M0 44Q14 33 33 44T76 39V76H0Z', dusk),
    cypress(67, 61, 1.45, accent),
    cypress(73, 61, 1),
    cypress(13, 59, 1.09, accent),
    solid('M17 68V38L50 35 61 39V68ZM37 39V19H50V41Z', brick),
    solid('M50 36 61 39V68H50ZM46 19H50V39H46Z', accent),
    solid('M15 37 51 34 63 38V43L50 40 15 43ZM34 16H53V21H34Z'),
    solid(windows(5, 34, 13, 4, 2.6, 4) + windows(7, 15, 34, 5.5, 3.2, 5) + windows(2, 54, 35, 5, 3, 4), brick),
    solid('M38 14V9L43 4 49 9V14Z', sand),
    solid('M36 9 43 3 51 9Z' + arch(41, 14, 4, 5)),
    clock(42, 27, 4.35),
    solid(arcade(5, 20, 52, 6, 3.6, 7) + arcade(3, 20, 63, 6, 3.6, 7) + arch(39, 68, 8, 13)),
    pen('M18 44 49 41M18 54 49 52M39 18H48M43 1V5', sand, 1.2),
    solid('M0 65Q13 61 32 67L51 66Q66 60 76 61V76H0Z'),
    cypress(6, 68, 1.6),
    pen('M10 69H26M24 72H53M55 68H72', sun, 1.2),
  )
}

// Milan • marble tracery, the iron barrel vault and a streetcar in the square.
function milanCathedral() {
  const tips = [
    [6, 29],
    [15, 22],
    [24, 18],
    [31, 23],
    [38, 6],
    [45, 23],
    [52, 18],
    [61, 22],
    [70, 29],
  ]
  const needles = tips.map(([x, y]) => `M${x - 3} 46V${y + 13}l2-4 1-9 1 9 2 4V46Z`).join('')
  return flat(
    skyPrint(17, 14, 10, 'M0 23H28M48 13H72M55 16H76'),
    gulls(44, 8, 0.78),
    solid('M0 52V39L14 33 27 30 38 15 52 33 65 28 76 42V76H0Z', dusk),
    solid(needles, white),
    pen(tips.map(([x, y]) => `M${x} ${y + 9}v17`).join(''), accent, 0.9),
    solid('M36 9 38 2 40 9Z', sun),
    solid('M3 67V43L15 36 24 33 38 24 52 33 61 36 73 43V67Z', ink),
    solid('M4 66V44L16 37 25 34 38 26 51 34 60 37 72 44V66Z', white),
    solid('M28 64V38L38 30 48 38V64Z', sand),
    solid(lancet(33, 49, 10, 16) + arcade(2, 8, 52, 11, 5, 12, lancet) + arcade(2, 52, 52, 11, 5, 12, lancet)),
    pen('M36 38V49M40 38V49M33 42H43M10.5 44V52M21.5 44V52M54.5 44V52M65.5 44V52', sky, 1),
    solid(arch(32, 66, 12, 14) + arcade(2, 7, 66, 11, 7, 11) + arcade(2, 51, 66, 11, 7, 11)),
    pen('M5 43V66M16 37V66M27 33V66M49 33V66M60 37V66M71 43V66', dusk, 1.6),
    pen('M0 67H76M0 71H76M0 75H76', ink, 2.5),
    pen('M4 69H72', sun),
  )
}

function galleria() {
  const rays = repeat(9, (i) => `M38 44L${polar(38, 44, 22, Math.PI + (i * Math.PI) / 8).join(' ')}`)
  return flat(
    skyPrint(60, 12, 9, 'M0 11H26M9 14H33'),
    solid('M0 71V26H11V15H16V10H60V15H65V26H76V71Z', sand),
    solid('M0 29H11V66H0ZM65 29H76V66H65Z', brick),
    solid(arch(13, 69, 50, 51)),
    solid(arch(16, 66, 44, 44), accent),
    solid('M16 44A22 22 0 0 1 60 44Z', sky),
    pen(rays, accent, 1.1),
    pen('M23 44A15 15 0 0 1 53 44M30 44A8 8 0 0 1 46 44M15 44H61', ink, 1.6),
    solid('M16 45 34 54V60L16 68ZM60 45 42 54V60L60 68Z', brick),
    solid('M16 69 34 60H42L60 69Z', sand),
    pen('M16 49 34 55M60 49 42 55M20 48V66M56 48V66M26 51V63M50 51V63M31 53V61M45 53V61', white, 1.4),
    solid(arch(34, 60, 8, 10) + windows(2, 2, 34, 65, 6, 11) + windows(2, 2, 51, 65, 6, 14)),
    pen('M9 15H67M0 28H12M64 28H76M0 68H76', ink, 2.5),
    pen('M18 12H58M10 29V65M66 29V65', white, 1.6),
    solid('M0 70H76V76H0Z', accent),
    pen('M34 61 12 76M42 61 64 76M24 72H52', white, 1.2),
  )
}

function milanTram() {
  return flat(
    skyPrint(56, 15, 10, 'M0 14H13M35 10H56M62 27H76'),
    solid('M0 50V32H19V18H34V32H61V24H74V50Z', brick),
    solid('M17 18H36V21H17ZM21 19V10H32V19ZM19 10 24 7 26 2 29 7 34 10ZM59 25 67 17 76 25Z'),
    solid(windows(4, 0, 29, 5, 3, 4) + windows(6, 34, 29, 5, 3, 4) + windows(3, 60, 22, 5, 3, 4), brick),
    solid(arcade(2, 23, 16, 4.4, 2.7, 5), sand),
    clock(26, 25, 4.5),
    solid(arch(21, 46, 11, 12) + arcade(4, 38, 43, 6, 3, 7)),
    solid('M0 45 76 55V76H0Z', accent),
    pen('M0 49 62 76M0 54 42 76', sky, 1.4),
    // The contact wire, thin, and a single-arm pantograph rising to it.
    pen('M0 9 76 34', ink, 0.7),
    solid('M48.5 33.6 57.5 33.6 57.5 35.2 48.5 35.2Z'),
    pen('M51 34.4 58.5 30.2 53.6 26.9', ink, 1.05),
    pen('M50 25.4 57.4 27.8', ink, 1.4),
    solid('M8 38 44 35H64L68 40V65L63 70H44L8 57Z'),
    solid('M10 39 44 37H64L66 41V63H44L10 55Z', sun),
    solid('M11 41 43 40V51L11 48ZM46 40H64V51H46Z'),
    pen('M17 40V50M24 40V50M32 40V51M40 39V51M55 40V51M10 50 44 54H66', sand, 1.4),
    pen('M44 38V64M46 64H67', ink, 1.8),
    disc(55, 59, 3.1, ink),
    disc(55, 59, 2, white),
    pen('M48 67H62', sand, 1.1),
  )
}

// Naples • stone pine above the bay, the outline of Megaride, a clothesline.
function vesuvio() {
  return flat(
    skyPrint(51, 26, 15, 'M25 14H47M41 17H62M58 10H76', dusk),
    solid('M0 49 24 40 33 33 43 23 48 26 55 25 61 34 76 42V57H0Z', accent),
    solid('M19 48 36 34 44 24 48 27 55 26 46 34 44 33 33 42Z', brick),
    pen('M36 34 44 24 48 27 55 26M52 32 60 41M42 35 32 45', sand, 1.3),
    solid('M0 47 21 41 34 47 59 44 76 46V51H0Z'),
    solid(windows(5, 25, 46, 5.5, 4, 3) + windows(4, 51, 45, 6, 3, 4), white),
    water(50),
    pen('M38 52H65M44 55H61M42 58H56M49 61H55M42 66H58M46 69H54M48 73H58', sun, 1.6),
    solid('M0 58Q23 56 41 76H0ZM8 66Q16 49 14 29L5 22 17 26 25 16 17 34Q18 49 14 65Z'),
    solid('M0 8Q6 4 14 8C22 0 34 6 35 11Q46 10 43 20Q38 25 25 22L15 26Q8 23 0 26Z'),
    pen('M4 13Q10 10 16 13Q23 7 28 11M32 17Q35 15 39 17', dusk, 1.1),
    solid('M59 61H74L70 65H62Z'),
    solid('M66 49 66 60H58ZM68 52 73 60H68Z', white),
    gulls(59, 20, 0.72),
  )
}

function ovo() {
  return flat(
    skyPrint(20, 19, 12, 'M0 24H36M4 27H18M38 9H61'),
    gulls(47, 15),
    solid('M0 44 15 38 23 41 42 39 53 34 76 41V56H0Z', dusk),
    water(51),
    solid('M0 54 11 49 60 49 76 54V59L66 57 59 61 34 60 27 62 8 59 0 60Z'),
    solid('M8 53 11 29 27 27V21H43V26H54V34H66L70 55 48 58 26 55Z', sand),
    solid('M32 29 43 26 54 29V36L66 34 70 55 50 58 36 54Z', brick),
    solid('M5 53 8 36 24 33 33 37 36 55 21 57Z', brick),
    solid('M8 36 24 33 21 57 5 53ZM39 36 55 33 53 58 36 54Z', sand),
    pen('M7 36 24 33 34 37M37 36 55 33 67 34M10 29 34 27 43 25M27 21H44', ink, 1.7),
    solid(
      windows(3, 10, 40, 4, 2, 4) + windows(3, 42, 39, 4, 2, 4) + arch(56, 57, 7, 13) + box(30, 23, 3, 3) + box(38, 23, 3, 3),
    ),
    pen('M33 21V10', ink, 1.2),
    solid('M34 10 44 13 34 16Z', brick),
    pen('M7 50 21 53M37 51 53 54M27 45h4M61 39h4', white, 1.1),
    pen('M6 62H22M16 65H35M40 63H65M38 67H52M54 70H68M25 71H36', sun, 1.5),
  )
}

function napoli() {
  return flat(
    skyPrint(58, 22, 10, 'M38 9H60M51 12H76'),
    water(38),
    solid('M24 39 44 35 54 30 63 31 76 26V39Z', dusk),
    solid('M0 20 25 32 44 48 65 62 76 65V76H0Z', accent),
    solid('M0 30H18V41H37V55H54V63H64V76H0Z', sand),
    solid('M0 30 8 24 21 30V32H0ZM13 42 23 35 39 41V44H13ZM31 55 42 48 57 55V57H31ZM47 64 58 57 67 63V66H47Z', brick),
    solid(windows(2, 2, 35, 6, 3, 6) + windows(3, 17, 46, 7, 3, 6) + windows(3, 33, 60, 7, 3, 6) + windows(2, 53, 68, 6, 3, 6)),
    solid('M0 50 22 59V76H0ZM17 76V67L33 60 46 66V76Z', brick),
    solid('M0 48 23 58V61L0 52ZM14 69 33 59 48 66V69L33 63Z' + arch(26, 76, 8, 10) + windows(2, 3, 60, 8, 4, 9)),
    pen('M0 7Q41 23 76 5', ink, 1.35),
    solid('M6 10 18 13 17 23 12 22 13 17 11 17 10 22 5 20Z', accent),
    solid('M25 13 29 14Q32 18 35 14H39L44 20 40 23 38 21V31L26 30 27 21 23 23 20 19Z', white),
    solid('M47 14 56 12 57 23 47 24Z', brick),
    solid('M61 11 72 7 73 18 64 21Z', sand),
    pen('M7 8V13M17 11V16M25 11V16M39 12V17M48 11V16M55 10V14M61 8V13M70 5V10', ink, 1.15),
    solid('M52 49H73L68 53H56Z'),
    solid('M63 40V48H55Z', white),
    pen('M56 56H69M65 59H74', sun, 1.2),
  )
}

// Prague • statuary on cutwaters, Týn's satellite turrets, the castle ridge.
function karluv() {
  const saint = flat(
    solid('M-3 0V-3H-2L-1-10 1-11 3-6 2-3H3V0Z'),
    disc(0, -12, 1.9, ink),
    pen(circle(0, -12, 2.7), sun, 0.8),
    pen('M-2-9-4-10M-4-13V-6', ink, 0.9),
  )
  return flat(
    skyPrint(54, 22, 12, 'M0 19H13M33 12H58M39 15H69'),
    gulls(41, 9, 0.76),
    solid('M0 38 11 31 20 39 39 34 52 39 62 26 66 36 76 39V55H0Z', dusk),
    solid('M6 51V24H30V51Z', sand),
    solid('M24 24H30V51H24Z', brick),
    solid(
      'M4 24 8 11 10 19 14 8H23L27 19 29 11 32 24ZM5 28H31V30H5Z' + lancet(11, 49, 13, 16) + arcade(3, 10, 35, 6, 3, 5, lancet),
    ),
    pen('M14 4V10M23 4V10M8 8V14M29 8V14', ink, 1.1),
    pen('M10 25H27M15 12H23', sand, 1.3),
    water(51),
    place(36, 45, saint, 0.8),
    place(49, 44, saint),
    place(66, 43, saint, 1.2),
    solid('M0 47 76 41V61H72C70 43 48 45 47 63H40C38 46 18 48 16 64H10Q8 54 0 54Z'),
    solid('M0 48 76 42V52H73Q62 40 46 55H41Q30 45 15 57H10Q7 53 0 52Z', brick),
    pen('M0 47 76 41M13 57Q27 41 44 55Q59 38 75 52', sand, 1.8),
    solid('M8 67V62.5L13 56.5 18 62.5V67ZM37.5 66V61.5L43 55 48.5 61.5V66Z', brick),
    pen('M8.6 62.6 13 57.4 17.4 62.6M38.1 61.6 43 55.9 47.9 61.6', sand, 1),
    pen('M6 67.6H20M35.5 66.6H50.5', sky, 0.9),
    pen('M8 69H18M40 68H51M53 62H67M56 66H63M51 71H61', sun, 1.4),
  )
}

function tyn() {
  const tower = flat(
    solid('M-8 66V32H8V66Z', sand),
    solid('M2 32H8V66H2Z', brick),
    solid('M-10 34-7 19-5 28-4 18-6 14-4 8-2 13 0 1 2 13 4 8 6 14 4 18 5 28 7 19 10 34ZM-9 36H9V38H-9Z'),
    pen('M-4 17H4M0 8V30', accent, 1.25),
    solid(arcade(2, -5.5, 49, 6.6, 4, 10, lancet)),
    disc(0, 14, 1.6),
  )
  return flat(
    skyPrint(37, 23, 12, 'M0 15H14M31 10H56M62 27H76', dusk),
    place(19, 3, tower),
    place(57, 3, tower),
    solid('M23 68V51H26V46H30V41H34V36L38 30 42 36V41H46V46H50V51H53V68Z'),
    solid('M26 69V54L38 37 50 54V69Z', sand),
    disc(38, 49, 5, ink),
    disc(38, 49, 3),
    pen(cross(38, 25, 8), ink, 1.4),
    solid(lancet(33, 68, 10, 12) + lancet(15, 66, 8, 11) + lancet(53, 66, 8, 11)),
    solid('M0 62 9 54 19 62 31 57 42 65 52 59 61 62 68 51 76 60V76H0Z', brick),
    solid('M0 66 9 59 18 66 31 61 42 69 53 63 62 66 68 56 76 64V76H0Z', white),
    solid(windows(8, 3, 68, 9.5, 4, 8)),
  )
}

function hradcany() {
  return flat(
    skyPrint(18, 16, 10, 'M0 20H34M4 23H17M55 12H76'),
    gulls(54, 19, 0.9),
    solid('M0 41 13 32 34 27 51 36 76 34V62H0Z', dusk),
    solid('M19 40V24L25 20 27 7 30 20 33 17 36 5 39 18V23H46L49 10 52 23 57 30V40Z'),
    solid('M22 30H54V39H22Z', brick),
    pen('M26 6V12M36 3V10M49 7V14M43 23V18', ink, 1.1),
    pen('M26 23V32M36 20V32M49 24V32M26 18H28M34 16H38M47 22H51M40 27H45', sand, 1.5),
    solid('M2 42V34H18V31H37V35H59V30H72V46L2 52Z', sand),
    pen('M2 34H18V31H37V35H59V30H72', brick, 2.4),
    solid(windows(14, 4, 37, 5, 2.4, 4) + windows(3, 20, 34, 5, 2.4, 2)),
    solid('M0 46Q17 44 27 49Q45 40 62 44L76 40V60H0Z', accent),
    solid('M0 54 7 49 13 56 20 52 29 59 37 54 45 56 57 47 67 53 76 48V62H0Z', brick),
    water(57),
    solid('M0 56H76V66H72Q64 53 55 66H51Q43 53 34 66H30Q22 53 13 66H9Q5 60 0 61Z'),
    pen('M0 56H76M6 68H14M30 68H37M52 68H57', white, 1.2),
    pen('M14 64H26M16 69H25M11 73H21', sun, 1.6),
  )
}

// Vienna • the tiled roof, suspended cabins and the Upper Belvedere parterre.
function stephansdom() {
  const zigzag = repeat(3, (i) => `M${18 - i * 3} ${35 + i * 5}l5 4 5-4 5 4 5-4 5 4 5-4`)
  return flat(
    skyPrint(19, 18, 11, 'M0 24H30M10 27H39M61 14H76'),
    gulls(26, 9, 0.8),
    solid('M0 46 8 41 18 42 21 29 40 37 62 44 69 29 76 41V76H0Z', dusk),
    solid('M3 66V51L19 30H52L62 51V66Z', sand),
    solid('M2 52 19 29H48L53 52Z', accent),
    pen(zigzag, white, 2),
    pen('M16 40 21 44 26 40 31 44 36 40 41 44', sun, 2),
    solid(arcade(5, 6, 66, 8, 5, 12, lancet)),
    solid('M37 68 41 48V39L45 42 46 27 48 31 52 12 54 2 56 12 60 31 62 27 63 42 67 39V48L71 68Z'),
    solid('M41 67 45 49 48 46V36L51 34 54 14 57 34 60 36V46L63 49 67 67Z', sand),
    solid(lancet(50, 67, 8, 17) + lancet(52, 47, 4, 13)),
    pen('M47 48H61M50 32H58M54 23V32M54 55V67M44 56V64M64 56V64', brick, 1.4),
    solid('M0 66H76V76H0Z'),
    pen('M2 69H43M49 73H75', sand, 1.1),
  )
}

function riesenrad() {
  const rim = (r, a) => polar(38, 33, r, a).join(' ')
  const truss = radial(
    15,
    (a) => `M38 33L${rim(26, a)} ${rim(22, a + Math.PI / 15)} ${rim(26, a + (2 * Math.PI) / 15)}`,
    -Math.PI / 2,
  )
  const cabins = radial(
    15,
    (a) => {
      const [x, y] = polar(38, 33, 27, a)
      return box(x - 3.5, y - 1.6, 7, 5.6)
    },
    -Math.PI / 2,
  )
  return flat(
    skyPrint(18, 27, 13, 'M0 15H27M6 18H21M47 38H76'),
    solid('M0 56Q9 48 19 56L33 48 45 53 56 49 64 54 76 45V76H0Z', dusk),
    pen(truss, accent, 0.85),
    pen(circle(38, 33, 26) + circle(38, 33, 22), ink, 1.45),
    pen('M21 68 38 33 55 68M29 66 38 33 47 66', ink, 2.4),
    disc(38, 33, 4.7, ink),
    disc(38, 33, 2, sun),
    solid(cabins, brick),
    pen(
      radial(
        15,
        (a) => {
          const [x, y] = polar(38, 33, 27, a)
          return `M${n(x - 2.6)} ${n(y + 0.35)}h5.2`
        },
        -Math.PI / 2,
      ),
      white,
      1.6,
    ),
    solid('M0 76V61Q7 51 15 64Q20 61 24 68H51Q55 61 64 63Q69 53 76 57V76Z'),
    pen('M4 71H26M36 72H69', sand, 1.5),
  )
}

function belvedere() {
  const pavilion = flat(
    solid('M-7 54V36H7V54Z', sand),
    solid('M-8 36Q-5 33-5 29Q-4 26-1 25L0 21 1 25Q5 26 5 29Q5 33 8 36Z', accent),
    pen('M-7 36H7M0 27V33M-6 44H6', white, 1.1),
    solid(arcade(2, -4.5, 43, 5.5, 3.4, 6) + windows(2, -4.5, 46, 5.5, 3.4, 6)),
  )
  return flat(
    skyPrint(55, 16, 11, 'M0 14H32M8 17H28M56 23H76'),
    gulls(9, 8),
    solid('M0 46 14 41 36 44 56 39 76 45V76H0Z', dusk),
    solid('M7 54V36H24V29H52V36H69V54Z', white),
    solid('M6 36 13 30H63L70 36ZM22 31 26 22H30Q38 11 46 22H50L54 31Z', accent),
    solid(windows(11, 12, 39, 5, 2.6, 5) + windows(11, 12, 47, 5, 2.6, 5)),
    place(8, 0, pavilion),
    place(68, 0, pavilion),
    solid('M22 54V34Q29 33 32 28Q38 22 44 28Q47 33 54 34V54Z', sand),
    solid(arcade(5, 25, 53, 5.7, 3.3, 9) + arcade(3, 30, 41, 6, 4, 7)),
    disc(38, 30, 2, brick),
    pen('M23 43H53M0 54H76', ink, 1.4),
    solid('M0 56H76V76H0Z', accent),
    solid('M28 56H48L69 76H7Z', sand),
    solid('M32 58H44L56 74H20Z', sky),
    pen('M30 64H46M32 69H50', white, 1.5),
    solid('M0 64Q5 58 16 61L4 69H0ZM76 64Q71 58 60 61L72 69H76Z'),
  )
}

// Berlin • four horses over six columns, the ball and needle, two U-Bahn turrets.
function tor() {
  const team = solid('M-3 21-1 16-2 13-4 14-5 12-3 10-3 8-1 9Q2 9 2 14L3 21H1L0 17-1 21Z')
  return flat(
    skyPrint(22, 17, 11, 'M0 23H12M50 11H73M61 14H76'),
    gulls(59, 19, 0.8),
    solid('M0 48 10 43 23 48 39 39 54 48 67 40 76 46V76H0Z', dusk),
    solid('M0 63V42H14V64ZM62 63V42H76V63Z', accent),
    place(22, 0, team),
    place(31, 0, team),
    place(45, 0, team, -1, 1),
    place(54, 0, team, -1, 1),
    solid('M34 21 37 14 33 11 31 6 36 9 38 12 40 9 45 6 43 11 39 14 42 21Z'),
    pen('M38 5V20M33 4 38 6 43 4M19 21H57', ink, 1.6),
    disc(38, 5, 2.8, ink),
    disc(38, 5, 1.3, sun),
    disc(38, 11, 1.9, ink),
    solid('M6 37V27H13V21H63V27H70V37Z', sand),
    solid('M3 27H73V30H3ZM6 34H70V37H6ZM12 21H64V23H12Z'),
    pen('M17 25H59M9 32H67', brick, 1.5),
    solid('M8 37H68V63H8Z', accent),
    solid('M33 37H43V63H33Z', sky),
    solid([9, 19, 29, 42, 52, 62].map((x) => box(x, 37, 5, 26) + box(x - 1, 37, 7, 3) + box(x - 1, 61, 7, 3)).join(''), sand),
    pen([9, 19, 29, 42, 52, 62].map((x) => `M${x + 4} 40V61`).join(''), brick, 1.3),
    solid('M0 63H76V76H0Z'),
    pen('M5 64H71M0 68H76M22 72H55', white, 1.25),
  )
}

function fernsehturm() {
  return flat(
    skyPrint(51, 26, 17, 'M0 12H25M6 16H19M45 31H76M60 34H72'),
    solid('M0 52V42H10V36H16V48H24V43H43V50H53V39H66V45H76V76H0Z', dusk),
    solid('M29 70 33 31H37L42 70Z', sand),
    solid('M35 32H37L42 70H36Z'),
    pen('M35 2V24', ink, 1.15),
    pen('M35 8V24', white, 2.5),
    pen('M35 7V11M35 14V17M35 20V23', brick, 2.6),
    disc(35, 28, 10, ink),
    disc(34.6, 27.7, 8.85, white),
    solid('M26 30Q37 32 40 21Q46 27 41 34Q31 40 26 30Z', accent),
    pen('M25 26H45M26 30H44M31 38H39', ink, 1.8),
    pen('M28 28H42', dusk, 1),
    solid('M0 76V59H8V47L14 38 19 46V55H24V66H46V58H51V53H61V58H65V47L69 43 73 47V57H76V76Z'),
    pen('M14 33V43M68 40V46', ink, 1.2),
    solid(windows(4, 4, 62, 5, 2, 5) + windows(5, 50, 61, 5, 2, 5), sun),
    pen('M4 71H33M40 71H74', sky, 1.25),
    gulls(6, 23, 1),
  )
}

function oberbaum() {
  const turret = flat(
    solid('M-6 49V28H6V49Z', brick),
    solid('M-7 28-4 23 0 9 4 23 7 28ZM-7 30H7V32H-7Z'),
    solid(arcade(2, -4, 40, 5, 3, 7, lancet)),
    pen('M0 5V13M-7 28H7', ink, 1.4),
    pen('M-1 17 2 19M-2 21 3 24M-5 42H5M-6 46H6', sand, 1.45),
  )
  return flat(
    skyPrint(38, 22, 12, 'M0 15H17M41 12H69M59 16H76'),
    gulls(26, 10, 0.8),
    solid('M0 42 13 32 24 39 32 33 39 36 52 30 64 40 76 34V57H0Z', dusk),
    water(53),
    solid('M0 44H76V60H72Q67 46 60 60H55Q48 45 41 60H36Q29 45 21 60H16Q10 46 4 60H0Z'),
    solid('M0 38H76V55H73Q66 44 59 55H55Q48 43 40 55H36Q29 43 21 55H16Q10 44 3 55H0Z', brick),
    solid(arcade(13, 1, 45, 5.8, 3.6, 6, lancet)),
    solid('M26 38V32H51L54 38Z', sun),
    solid(windows(5, 28, 33, 4.7, 3, 3)),
    place(18, 0, turret),
    place(58, 0, turret),
    pen('M0 47H76M27 37H50', sand, 1.2),
    solid('M13 60 17 52 21 60ZM54 60 58 52 62 60Z', brick),
    pen('M10 62h12m-7 4h9m-13 4h7M53 62h12m-10 4h7m-12 4h10', brick, 2),
    pen('M28 61H45M33 64H42M29 68H39M36 71H45', sun, 1.25),
  )
}

// Budapest • the red ribbed dome, chains dropping into the foreground, Halászbástya.
function parliament() {
  const pinnacles = [4, 11, 18, 24, 52, 58, 65, 72]
    .map((x, i) => {
      const y = [26, 35, 19, 30, 30, 19, 35, 26][i]
      return `M${x - 3} 46V${y + 10}l2-4 1-6 1 6 2 4V46Z`
    })
    .join('')
  return flat(
    skyPrint(57, 15, 10, 'M0 13H23M9 16H31M49 22H76'),
    gulls(5, 9, 0.76),
    solid('M0 40Q13 33 31 39T76 32V59H0Z', dusk),
    solid('M0 56V43L10 36 21 41 38 29 55 41 66 36 76 43V56Z', brick),
    solid(pinnacles, white),
    pen('M4 35V42M18 29V38M58 29V38M72 35V42', ink, 1.3),
    solid('M25 35C25 22 30 18 36 15L38 8 40 15Q52 19 51 35Z', brick),
    pen('M38 15V33M36 16Q30 24 31 35M40 16Q46 24 45 34', sand, 1.25),
    pen('M38 5V13M25 34H51', ink, 1.5),
    solid('M0 56V44H13L18 37 23 43 27 33H49L53 43 58 37 63 44H76V56Z', white),
    solid(arcade(5, 1, 55, 5, 3, 9, lancet) + arcade(5, 52, 55, 5, 3, 9, lancet) + arcade(5, 28, 42, 4.4, 2.6, 7, lancet)),
    solid('M24 56 29 45 38 38 47 45 52 56Z', sand),
    solid(lancet(34, 56, 8, 14) + lancet(29, 56, 3, 8) + lancet(44, 56, 3, 8)),
    pen('M0 57H76', ink, 3),
    water(59),
    pen('M28 61H49M32 64H45M30 67H46M35 70H41M35 74H40M12 63H21M54 63H64', brick, 2),
    pen('M6 60H20M24 63H37M37 69H49M15 71H28M56 70H68', sand, 1.2),
  )
}

function chainBridge() {
  return flat(
    skyPrint(19, 22, 12, 'M0 30H28M10 33H37M41 11H62'),
    gulls(7, 11, 0.82),
    solid('M0 40 12 36 18 39 21 30 24 38 42 46 58 37 67 34 76 37V59H0Z', dusk),
    water(54),
    solid('M0 51 18 48 40 52 63 48 76 49V54H0Z', accent),
    pen('M1 56H24M60 57H75', sand, 1.2),
    solid('M29 60V51H32V18H60V51H63V60H52V36C52 24 40 24 40 36V60Z', sand),
    solid('M54 50V26H60V51H63V60H53ZM29 51H63V60H29Z', brick),
    solid('M29 17H63V21H29ZM31 24H61V26H31ZM27 58H65V62H27Z'),
    pen('M38 50V36C38 22 54 22 54 36V49M30 51H62', ink, 1.7),
    disc(46, 22, 2.1, sun),
    pen('M34 21Q30 45 0 53M57 21Q56 45 76 53', ink, 3.8),
    pen('M34 21Q30 45 0 53M57 21Q56 45 76 53', sand, 0.85),
    pen('M4 52V70M12 49V65M20 44V60M27 37V55M32 29V51M59 37V57M64 44V62M70 50V68M75 53V73', ink, 1.55),
    pen('M0 72 40 47M52 47 76 73', ink, 3),
    pen('M0 70 40 46M52 46 76 70', sand, 1.1),
    solid('M40 47H52L76 76H0Z', accent),
    solid('M40 47H43L10 76H0ZM49 47H52L76 76H66Z'),
    pen('M40 47 0 76M52 47 76 76M39 73 40 69M41 66 42 63M43 60 43.5 58', sand, 1.25),
    pen('M2 62H13M66 60H73M28 19H63', sun, 1.15),
  )
}

function bastion() {
  const cone = flat(
    solid('M-9 0V-22L-12-27H12L9-22V0Z', white),
    solid('M3 0V-22L9-27H12L9-22V0Z', sand),
    solid('M-12-27Q-3-37 0-51Q3-37 12-27Z', accent),
    pen('M0-54V-46M-12-27H12M-9-22H9', ink, 1.6),
    solid(arcade(3, -7, -9, 5.3, 3.4, 10)),
    pen('M-6-32H6M-3-37H3', sky, 1),
  )
  return flat(
    skyPrint(54, 18, 11, 'M0 16H18M38 11H63M47 14H71'),
    gulls(5, 24, 0.8),
    solid('M0 51 11 42 24 47 48 37 63 44 76 36V76H0Z', dusk),
    place(31, 59, cone),
    place(12, 61, cone, 0.77),
    place(64, 58, cone, 0.66),
    solid('M0 52 20 48 33 51 76 44V76H0Z', white),
    pen('M0 52 20 48 33 51 76 44', ink, 1.6),
    solid(arcade(3, 3, 69, 8, 5.4, 15) + row(5, 32, 9, (x, i) => arch(x, 67 - i, 5.8, 14 + i * 0.4))),
    solid('M0 76V67L20 64 30 66 76 58V76Z', sand),
    solid('M0 76V71L32 66 37 68 76 62V76Z'),
    pen('M35 70H50M29 73H44M41 67H56', white, 1.1),
  )
}

// Athens • a corner view of the peristyle, fallen drums, the chapel on the peak.
function parthenon() {
  const columns = row(8, 6, 6, (x, i) => `M${x} 32h3.4l0.65 20h-4.7Z`)
  return flat(
    skyPrint(57, 18, 12, 'M0 13H23M34 10H59M44 13H67'),
    gulls(7, 18, 0.82),
    solid('M0 46 12 41 22 47 37 41 59 44 76 35V76H0Z', dusk),
    solid('M5 54V28L28 15 71 26V50L52 55Z'),
    solid('M5 28 28 16 53 28V33H5Z', white),
    solid('M53 28 28 16 47 18 71 26V30L53 33Z', brick),
    solid('M12 27 28 19 46 27Z', brick),
    solid(columns + windows(8, 5.4, 32, 6, 4.6, 2), sand),
    solid('M55 32 58 31V52L55 53ZM61 31 64 30V51L61 52ZM67 30 70 29V50L67 51Z', brick),
    pen('M4 29H53L71 26M4 53H53L72 50M3 56H53L74 52', white, 1.4),
    solid('M0 76V62L8 57H49L67 52 76 57V76Z', brick),
    solid('M0 76V69L14 62 12 70 24 65 35 67 47 59 62 58 56 65 76 60V76Z'),
    pen('M4 64 12 60H33M28 71 38 68M52 72 67 68M50 61 46 66', sand, 1.25),
  )
}

function olympieion() {
  const column = flat(
    solid('M-3.8 0-3-34H3L3.8 0Z', sand),
    solid('M1 0 1-34H3L3.8 0ZM-4-34-6-40H6L4-34Z', brick),
    pen('M-6-41H6M-4-34H4M-5 0H5', ink, 2),
    pen('M-4-39-2-36 0-39 2-36 4-39M-1.6-32V-3', white, 1.25),
  )
  return flat(
    skyPrint(22, 24, 12, 'M0 14H24M3 17H16M41 8H69'),
    gulls(16, 8, 0.79),
    solid('M0 41Q10 35 22 42T42 39L52 34 76 45V63H0Z', dusk),
    solid('M0 53Q22 45 38 51T76 46V76H0Z', accent),
    place(10, 55, column, 0.8),
    place(24, 56, column, 0.72),
    place(64, 53, column, 0.84),
    place(40, 58, column, 1.18),
    place(55, 58, column, 1.18),
    solid('M32 6H63L70 15V20L61 13H32Z', sand),
    solid('M61 7 70 15V20L61 13Z', brick),
    pen('M31 6H63M32 12H61', ink, 1.55),
    solid('M0 58 31 56 54 59 76 55V76H0Z', sand),
    solid('M0 69 44 64 60 68 19 74ZM45 62 76 61V66H57Z'),
    solid(
      repeat(6, (i) => `M${4 + i * 7} ${62 - i * 0.6}l6-1 1 7-6 1Z`),
      brick,
    ),
    pen('M7 63 42 60M52 70H69', white, 1.3),
    cypress(72, 56, 0.88),
  )
}

function plaka() {
  return flat(
    skyPrint(19, 22, 12, 'M0 29H29M7 32H42M50 10H76'),
    gulls(6, 10, 0.88),
    solid('M0 45 13 40 22 42 30 38 56 37 76 30V76H0Z', dusk),
    solid('M4 52Q26 39 34 28T44 19L50 20Q53 24 56 25L67 42 76 46V62Z', accent),
    solid('M36 29 43 20H49L56 26 58 34 50 30 47 24 42 25ZM29 41 37 32 42 30 38 36Z', brick),
    solid('M40 20V14L44 11 48 14V9H51V20Z', white),
    pen(cross(49.5, 5, 5) + 'M39 14 44 11 48 14M44 16V20', ink, 1.1),
    solid('M0 51 9 44H25L32 51 39 44H56L64 51 71 45 76 48V76H0Z', white),
    solid('M0 51 10 43H25L33 51H17L10 47 4 51ZM32 51 40 43H55L65 51H49L40 47 36 51ZM62 52 71 44 76 47V51L71 48 67 52Z', brick),
    solid(windows(8, 4, 53, 9, 3.8, 6)),
    cypress(30, 65, 1.1),
    cypress(65, 65, 0.89),
    solid('M0 66 8 61H20L28 69 47 59H59L76 67V76H0Z', sand),
    solid('M0 66 8 60H20L30 68H16L8 63 0 69ZM26 69 46 58H59L76 66V69H55L46 62 32 69Z', brick),
    solid(arch(5, 76, 6, 10) + windows(4, 17, 70, 6, 3, 6) + arch(42, 76, 8, 11) + windows(2, 56, 70, 9, 4, 6)),
  )
}

// Santorini • white plaster against dark water, a wheel of triangular sails.
function oia() {
  return flat(
    skyPrint(37, 18, 10, 'M0 11H25M6 14H19M38 26H65'),
    gulls(5, 18, 0.84),
    solid('M0 35 11 32 24 36 35 33 46 37 67 29 76 34V51H0Z', dusk),
    water(39),
    pen('M30 43H48M35 46H45M30 51H44M34 54H41', sun, 1.3),
    solid('M46 63V24Q46 10 56 10Q66 10 66 24V63Z', white),
    solid(arch(51, 32, 10, 16)),
    pen(cross(56, 4, 8) + 'M56 16V22', accent, 1.6),
    solid('M52 28Q54 26 54 23Q56 19 58 23Q58 26 60 28Z', sun),
    disc(56, 29, 1.3, sun),
    solid('M43 32H69V36H43Z', accent),
    solid('M0 76V65H8V46H37V63H48V53H76V76Z', white),
    solid('M26 48H37V70L26 76ZM62 52H76V76H62Z', sky),
    solid('M5 48Q5 29 22 29Q39 29 39 48ZM43 54Q43 38 58 38Q73 38 73 54Z', accent),
    solid('M22 29Q39 29 39 48H31Q31 34 22 29ZM58 38Q73 38 73 54H66Q66 42 58 38Z'),
    pen(cross(22, 22, 9) + cross(58, 33, 6), ink, 1.55),
    pen('M5 48H39M43 54H73', ink, 2),
    solid(arch(12, 65, 7, 12) + arch(49, 76, 8, 15), accent),
    solid('M0 72 19 65 29 69 44 63V76H0Z', white),
    pen('M24 75H38M29 72H41M35 69H44', accent, 1.1),
  )
}

function anemomylos() {
  const sail = (r, a) => polar(29, 28, r, a).join(' ')
  const cloth = radial(10, (a) => `M${sail(5, a)}L${sail(24, a)} ${sail(21, a + 0.32)}Z`, 0.18)
  return flat(
    skyPrint(60, 17, 11, 'M0 19H17M50 24H76'),
    solid('M0 40 22 35 39 43 57 37 66 39 76 35V52H0Z', dusk),
    water(44),
    pen('M53 48H69M58 51H67M51 56H63', sun, 1.5),
    solid('M0 58 17 51 47 54 57 63 76 65V76H0Z', brick),
    solid('M13 57 18 30H40L45 57Z', white),
    solid('M32 31H40L45 57H34Z', sky),
    solid('M14 31 29 16 44 31Z', brick),
    pen('M14 31H44', ink, 2),
    solid(arch(23, 58, 8, 14) + box(35, 36, 4, 5), accent),
    solid(cloth, white),
    solid(`M${sail(5, 1.437)}L${sail(24, 1.437)} ${sail(21, 1.757)}Z`, sky),
    pen(
      radial(10, (a) => `M29 28L${sail(25, a)}`, 0.18),
      ink,
      1.05,
    ),
    disc(29, 28, 2.7, ink),
    solid('M0 54H13V60H46V55H55V64H68V69H76V76H0Z', white),
    pen('M0 54H13V60H46M46 55H55M55 64H68', accent, 1.5),
    solid('M0 65H12V76H0ZM41 64H52V76H41ZM55 69H61V76H55Z', sky),
    pen('M24 64H37M20 68H33M16 72H29', accent, 1.6),
  )
}

function caldera() {
  return flat(
    skyPrint(39, 34, 21, 'M0 19H27M9 22H34M50 29H76M60 32H72', dusk),
    solid('M0 26 14 30 22 41 37 46 54 44 66 36 76 34V58H0Z', accent),
    solid('M0 33 11 35 18 46 31 48 42 45 57 49 69 42 76 40V57H0Z'),
    water(50),
    pen('M24 51H55M27 54H52M33 57H54M26 60H42M33 65H45M30 70H39M36 74H49', sun, 1.8),
    solid('M27 56Q45 61 70 54L62 63H36Z'),
    solid('M47 24V55L31 54ZM50 18Q63 30 67 52L50 55Z', white),
    solid('M51 24Q60 37 61 50L51 53Z', sand),
    pen('M48 17V59M32 59Q49 63 66 58', ink, 1.25),
    solid('M48 18 40 20 48 22Z', brick),
    pen('M46 66H65M50 69H61', white, 1.2),
    gulls(8, 12, 1),
    gulls(54, 8, 0.79),
    solid('M0 60 14 63 21 70 27 76H0Z'),
  )
}

// Istanbul • six minarets, Galata's conical roof, a two-deck Bosphorus ferry.
function sultanahmet() {
  const minaret = flat(
    solid('M-1.6 0-1.2-43 0-55 1.2-43 1.6 0Z', sand),
    solid('M-1.5-42 0-56 1.5-42ZM-2.6-36H2.6L1-33H-1ZM-2.6-27H2.6L1-24H-1ZM-2.6-18H2.6L1-15H-1Z'),
    pen('M1-41V0', brick, 0.7),
  )
  const halfDome = (x, y, r) =>
    place(
      x,
      y,
      flat(
        solid('M-10 4V0Q-9-9 0-9Q9-9 10 0V4Z', accent),
        pen('M-10 0H10M0-12V-9M-2-8Q-6-4-6-1', sand, 0.94),
        solid(windows(5, -8, 1, 3.55, 1.9, 3)),
      ),
      r,
    )
  return flat(
    skyPrint(25, 20, 10, 'M0 23H21M9 26H28M41 12H76', dusk),
    ...[5, 71, 13, 63, 21, 55].map((x, i) => place(x, 60, minaret, [0.81, 0.81, 1, 1, 0.68, 0.68][i])),
    solid('M7 64V54L18 47H26V35H50V47H58L69 54V64Z', sand),
    halfDome(38, 35, 1.49),
    halfDome(23, 46, 0.94),
    halfDome(53, 46, 0.94),
    halfDome(38, 48, 1.14),
    disc(38, 16, 2.4, sun),
    disc(39, 15, 2, dusk),
    solid('M7 63V56H18V51H58V56H69V63Z', sand),
    solid(arcade(9, 12, 63, 6, 3.8, 8, lancet)),
    solid('M0 76V58Q4 54 11 61L26 63 36 61 47 64 66 60Q71 53 76 56V76Z'),
    pen('M2 66H72M12 69H49M35 73H68', sand, 1.15),
  )
}

function galata() {
  return flat(
    skyPrint(53, 21, 13, 'M0 19H17M43 14H68M58 17H76'),
    gulls(43, 8, 0.83),
    solid('M0 40 14 33 23 38 41 36 59 44 66 37 76 42V64H0Z', dusk),
    solid('M16 57V31H38V57Z', sand),
    solid('M30 31H38V53H30Z', brick),
    solid('M14 30V23H40V30L37 35H17Z', sand),
    solid('M12 24Q22 15 27 3Q33 16 42 24ZM12 31H42V34H12Z'),
    pen('M27 1V6M16 22H37', sun, 1.3),
    solid(arcade(5, 15, 30, 5.1, 3.4, 5) + arcade(3, 19, 44, 6, 3.4, 7)),
    pen('M17 46H38', brick, 1.2),
    solid('M0 46 8 40 18 46 26 49 34 44 42 47 51 39 61 46 69 44 76 48V61H0Z', brick),
    solid('M0 48 8 44 15 48V54L24 50 32 54 43 50 52 43 60 49V54L68 47 76 51V61H0Z', white),
    solid(windows(10, 3, 54, 7, 3, 5) + box(50, 48, 4, 4) + box(6, 48, 4, 4)),
    water(60),
    pen('M0 60H76M4 64H26M16 67H31M10 71H25', ink, 1.6),
    solid('M36 63H68L62 68H42Z'),
    solid('M42 62V57H57L62 62Z', sand),
    pen('M40 70H62M44 73H55', sun, 1.3),
  )
}

function bogaz() {
  return flat(
    skyPrint(55, 18, 11, 'M0 15H31M4 18H20M52 27H76'),
    solid('M0 39 14 34 30 39 45 37 64 32 76 35V53H0Z', dusk),
    pen('M0 28 13 10Q38 49 66 10L76 23M0 35H76', ink, 1.6),
    pen('M13 7V45M66 7V45', ink, 2.8),
    pen(
      repeat(10, (i) => {
        const t = (i + 1) / 11
        return `M${n(13 + 50 * t + 3 * t * t)} ${n(10 + 78 * t * (1 - t))}V35`
      }),
      accent,
      1,
    ),
    water(46),
    solid('M5 53H72Q67 65 54 65H17Z'),
    solid('M9 54V48H15V40H57L62 48H66V54Z', white),
    solid('M26 41 24 30H32L34 41ZM43 41 41 30H49L51 41Z', sun),
    pen('M24 31H32M41 31H49M13 41H58M9 48H64', ink, 2),
    solid(windows(7, 17, 43, 6, 4, 3) + windows(9, 12, 50, 6, 3.6, 3)),
    pen('M20 39V26M56 39V28', ink, 1.15),
    solid('M20 26 13 28 20 30Z', brick),
    pen('M10 57H68M6 66H60M24 70H54', white, 1.3),
    pen('M31 61H55M55 68H70', sun, 1.45),
    gulls(24, 10, 0.88),
  )
}

// Kraków • the hejnal tower and its crown, Wawel Hill, the cloth market.
function mariacki() {
  return flat(
    skyPrint(41, 20, 12, 'M0 24H16M33 12H57M45 15H74'),
    gulls(4, 10, 0.74),
    solid('M0 56 12 47 30 50 40 37 59 45 70 40 76 46V76H0Z', dusk),
    solid('M10 68V28H29V42L38 30 47 42V33H66V68Z', brick),
    solid('M23 32H29V68H23ZM60 34H66V68H60Z', accent),
    solid('M7 30 10 16 13 24 15 10 17 20 20 2 23 20 25 10 27 24 30 16 32 30ZM45 35V31Q53 28 52 24H61Q60 28 68 31V35Z'),
    solid('M52 25V20Q47 15 56 9Q65 15 61 20V25Z', accent),
    pen('M56 6V12M50 24H63M9 31H31M45 35H68M28 43 38 29 49 43', ink, 1.6),
    pen('M15 22 17 25 20 22 23 25 25 22M50 21H63M10 47H28M47 48H66', sun, 1.65),
    solid(
      arcade(2, 13, 44, 7, 4.4, 10, lancet) +
        arcade(2, 50, 46, 7, 4.4, 9, lancet) +
        lancet(15, 63, 7, 12) +
        lancet(52, 63, 6, 12),
    ),
    disc(38, 45, 6.1, sand),
    disc(38, 45, 4.4, ink),
    disc(38, 45, 2.2, sun),
    solid('M25 67V58L38 51 51 58V67Z', sand),
    solid(arch(33, 67, 10, 11)),
    solid('M0 65H76V76H0Z'),
    pen('M9 66H68M3 70H37M46 72H68', sand, 1.2),
  )
}

function wawel() {
  return flat(
    skyPrint(55, 17, 11, 'M0 15H14M31 13H57M44 16H76'),
    gulls(36, 8, 0.8),
    solid('M0 45Q14 36 36 44T76 42V76H0Z', dusk),
    solid('M15 48V28H31V34H47V27H62V43H72V53Z', sand),
    solid('M10 32 19 23H31L38 32ZM39 33 49 23H61L67 33Z', brick),
    solid('M17 36V19H28V35ZM42 41V29H52V41Z', white),
    solid('M14 20Q20 16 18 13Q18 10 22 8Q28 10 26 14Q26 17 30 20ZM40 29Q39 20 46 19L47 14 49 19Q55 21 54 29Z', accent),
    pen(cross(22, 4, 5) + 'M16 21H29M41 29H54', ink, 1.2),
    solid(arch(20, 30, 5, 7) + windows(4, 29, 35, 8, 3, 5) + box(45, 30, 4, 4)),
    solid('M3 50V37L11 29 18 37V43H55V38L62 29 71 38V52L45 56Z', brick),
    solid('M2 38 11 25 20 38ZM53 39 63 25 73 39Z' + arch(7, 49, 6, 9) + arch(59, 50, 6, 9) + windows(6, 20, 45, 6, 3, 3)),
    solid('M0 53Q18 45 36 50T76 47V76H0Z', accent),
    solid('M0 57Q45 50 71 59C85 65 34 66 55 76H0C-2 66 85 60 0 57Z', sky),
    pen('M6 60H29M29 64H50M10 69H38M23 73H49', white, 1.4),
    pen('M0 55H22M56 55H73M50 68H64M3 73H16', ink, 1.2),
  )
}

function sukiennice() {
  const attic = repeat(6, (i) => `M${2 + i * 12} 38V29q3 5 5-2l1-5 1 5q2 7 5 2v9Z`)
  return flat(
    skyPrint(24, 16, 10, 'M0 21H29M36 11H62M45 14H70'),
    gulls(44, 18),
    solid('M0 41H76V76H0Z', dusk),
    solid(attic, sand),
    pen(
      repeat(6, (i) => `M${2 + i * 12} 29q3 5 5-2l1-5 1 5q2 7 5 2`),
      brick,
      1.15,
    ),
    pen('M2 36H74M2 40H74', brick, 2),
    solid(windows(12, 4, 33, 6, 2.5, 4)),
    solid('M2 42H74V64H2Z', white),
    solid(arcade(8, 3.5, 63, 9, 6.4, 18)),
    pen('M1 43H75M2 53H74', brick, 1.7),
    solid('M28 64V34L38 28 48 34V64Z', brick),
    solid('M26 36Q30 34 30 29H33Q33 25 38 21Q43 25 43 29H46Q46 34 50 36Z', white),
    disc(38, 31, 2.7, ink),
    solid(arch(32, 64, 12, 19) + arcade(3, 31, 44, 5, 3.6, 6)),
    pen('M26 36H50M29 46H47M0 64H76', sand, 1.35),
    solid('M0 65H76V76H0Z', accent),
    pen('M4 69H69M12 73H50M23 65 13 76M53 65 63 76', sky, 1),
    pen('M7 68V46M69 68V46', ink, 1.6),
    solid(circle(7, 46, 2.45) + circle(69, 46, 2.45), sun),
  )
}

// Lviv • winged Glory, the Rynok clock, russet roofs above a vintage tram.
function opera() {
  const figure = flat(solid('M0 0-3 0-1-6-5-8-7-13Q-2-12 0-8Q3-12 7-13L5-8 1-6 3 0Z'), disc(0, -10, 1.8, ink))
  return flat(
    skyPrint(17, 18, 11, 'M0 24H29M45 10H66M58 13H76'),
    gulls(53, 21, 0.8),
    solid('M0 50Q11 39 22 46L47 43 62 47 76 41V76H0Z', dusk),
    solid('M13 38 16 24Q22 13 38 13Q54 13 60 24L63 38Z', accent),
    pen('M20 33Q24 14 38 14Q52 14 56 33M30 30 33 15M46 30 43 15M16 24H60', sky, 1),
    place(38, 20, figure),
    place(11, 33, figure, 0.68),
    place(65, 33, figure, 0.68),
    solid('M5 67V33H16L38 19 60 33H71V67Z', sand),
    solid('M17 33 38 21 59 33ZM5 36H71V38H5Z', brick),
    pen('M23 32 38 24 53 32M4 35H72', white, 1.3),
    solid(arcade(3, 19, 51, 14, 10, 12) + arch(8, 51, 6, 11) + arch(62, 51, 6, 11)),
    pen('M24 43V51M38 43V51M52 43V51M6 52H70', white, 1.2),
    solid(arcade(3, 18, 67, 14, 12, 13) + arch(7, 67, 7, 12) + arch(62, 67, 7, 12)),
    pen('M16 38V66M31 38V65M45 38V65M60 38V66', white, 1.5),
    solid('M0 66H76V76H0Z'),
    pen('M4 67H72M9 70H67M17 73H59', sand, 1.3),
  )
}

function rynok() {
  return flat(
    skyPrint(57, 21, 11, 'M2 14H29M12 17H23M46 27H76'),
    gulls(6, 23, 0.9),
    solid('M0 44 14 40 29 47 52 43 67 38 76 42V76H0Z', dusk),
    solid('M21 62V48H29V16H48V44H61V63Z', sand),
    solid('M43 17 49 14V45L43 49ZM48 48 61 43V61H48Z', brick),
    pen('M37 18V4', ink, 1.3),
    solid('M38 4Q43 2 50 5V11Q44 8 38 10Z', accent),
    solid('M38 7Q43 5 50 8V11Q44 8 38 10Z', sun),
    solid('M27 16 43 16 50 13V18L43 21H27ZM28 31H43L49 28V31L43 34H28Z'),
    solid(windows(5, 28, 13, 3.3, 1.9, 4) + windows(3, 31, 37, 4.4, 2.4, 7) + windows(6, 22, 51, 5, 2.6, 6)),
    clock(36, 26, 5.3),
    pen('M19 48H47L62 43', ink, 1.5),
    solid('M0 29 14 33V42L24 45V68H0ZM54 68V47L62 42V36L76 30V68Z', brick),
    solid('M0 39 12 43V69H0ZM56 51 66 44V69H56Z', white),
    solid(
      windows(2, 2, 47, 5, 3, 7) +
        windows(2, 14, 49, 5, 3, 7) +
        windows(2, 67, 40, 5, 3, 7) +
        arch(58, 66, 6, 12) +
        arch(4, 67, 6, 10) +
        arch(15, 67, 6, 10) +
        arch(32, 63, 8, 7),
    ),
    solid('M0 65 34 61 76 65V76H0Z', accent),
    pen('M2 70 29 65M74 70 46 65M17 73H58M33 69H49', sky, 1.3),
  )
}

function lvivTram() {
  return flat(
    skyPrint(20, 19, 12, 'M1 23H32M7 26H24M39 10H64'),
    solid('M0 42 13 36 25 41 34 27 47 38 65 27 76 34V76H0Z', dusk),
    solid('M4 49V33H15V43H21V30H29V40H43V21H55V42H61V29H70V50Z', sand),
    solid('M2 33 9 14 17 33ZM19 30 25 7 31 30ZM40 22Q43 20 44 16Q40 10 49 6Q58 10 54 16L58 22ZM58 30Q59 21 65 18Q71 21 73 30Z'),
    pen('M49 2V9M42 25H56M62 15H68M65 12V19', ink, 1.25),
    solid(arch(46, 36, 6, 9) + arch(23, 39, 4, 7) + arch(63, 40, 5, 8)),
    solid('M0 44 10 36 21 43 31 35 45 45 56 36 68 42 76 35V61H0Z', brick),
    solid('M0 48 10 41 21 48V61H0ZM54 43 62 37 76 43V61H54Z', sand),
    solid(windows(3, 2, 49, 6, 3, 7) + windows(3, 59, 46, 6, 3, 7)),
    // One thin overhead wire, met by a single-arm pantograph on the roof.
    pen('M0 29H76', ink, 0.7),
    solid(box(31.5, 38.4, 9, 1.8)),
    pen('M34 39 42 34.2 37 29.9', ink, 1.05),
    pen('M33 29.5H41', ink, 1.4),
    solid('M0 60H76V76H0Z'),
    pen('M30 67 10 76M46 67 66 76', sky, 1.55),
    solid('M18 65V46Q18 40 25 40H51Q58 40 58 46V65Q38 74 18 65Z', brick),
    solid('M21 60V47Q21 43 25 43H51Q55 43 55 47V60Z', sand),
    solid('M23 56V46H53V56Z'),
    pen('M32 46V56M44 46V56', sky, 1.65),
    pen('M21 60H55M25 67H51M26 41H50', sun, 1.6),
    disc(38, 62, 3.5, ink),
    disc(38, 62, 2.2, white),
  )
}

// Stockholm • the openwork spire, three crowns and a white archipelago steamer.
function gamla() {
  const house = (x, y, w, c, h) =>
    flat(
      solid(`M${x} 59V${y}l${w / 2} ${-h} ${w / 2} ${h}V59Z`, c),
      pen(`M${x} ${y}l${w / 2} ${-h} ${w / 2} ${h}`, ink, 1.4),
      solid(windows(2, x + 2, y + 2, w / 2, 2.5, 5) + windows(2, x + 2, y + 10, w / 2, 2.5, 5) + circle(x + w / 2, y - 2, 1.3)),
    )
  return flat(
    skyPrint(21, 19, 11, 'M0 25H37M9 28H31M53 16H76'),
    gulls(6, 9, 0.85),
    solid('M0 42 13 31 21 36 36 29 51 40 68 30 76 36V60H0Z', dusk),
    solid('M32 48V34L39 26 41 31V23H52V31L59 37V53Z', brick),
    solid('M40 25 42 15 44 21 47 2 50 21 52 15 54 25Z'),
    pen('M47 12V20M41 25H53', sky, 1),
    solid(arcade(2, 43, 33, 5, 3, 6)),
    house(0, 39, 13, sand, 7),
    house(13, 34, 13, brick, 9),
    house(26, 41, 12, white, 6),
    house(38, 43, 13, sun, 6),
    house(51, 37, 12, sand, 8),
    house(63, 40, 13, brick, 6),
    water(59),
    pen('M0 59H76', ink, 2.2),
    pen('M2 63H11M6 67H14M27 63H38M32 67H36M53 63H61M55 70H64', sand, 1.9),
    pen('M14 62H26M16 65H23M12 69H24M16 73H21M63 63H76M67 67H74M62 72H71', brick, 2),
  )
}

function stadshuset() {
  const crown = (x, y) => `M${x} ${y}l-1-3 2 1 1-2 1 2 2-1-1 3Z`
  return flat(
    skyPrint(21, 22, 11, 'M0 13H25M6 16H39M54 25H76'),
    gulls(24, 7, 0.87),
    solid('M0 44 14 39 25 42 37 37 56 44 76 37V60H0Z', dusk),
    solid('M3 56V39L45 35V25H64V56Z', brick),
    solid('M0 40 7 34 45 31V37ZM57 27 65 25V56H57Z'),
    solid('M44 27 48 21V15L54 9 61 15V21L65 27Z', accent),
    pen('M54 6V12M46 22H63M43 27H65', ink, 1.5),
    solid(crown(48, 9) + crown(56, 9) + crown(52, 5), sun),
    solid(arcade(3, 48, 21, 4.4, 2.6, 6) + arcade(7, 5, 55, 5.6, 3.6, 10) + windows(2, 48, 32, 5, 2, 7)),
    pen('M5 43 43 40M46 47H57', sand, 1),
    solid('M0 55H76V59H0Z'),
    water(59),
    pen('M4 61H41M10 65H24M28 66H38M43 62H66M47 65H60M41 68H61M48 71H56M51 74H60', brick, 1.9),
    pen('M16 69H30M10 73H23M41 70H50', sun, 1.1),
  )
}

function skargard() {
  const firs = [
    [1, 38, 10],
    [6, 39, 17],
    [12, 39, 12],
    [17, 40, 8],
    [54, 41, 9],
    [60, 37, 13],
    [66, 38, 20],
    [72, 38, 14],
  ]
  return flat(
    skyPrint(26, 20, 12, 'M0 17H26M8 20H19M41 12H76'),
    gulls(42, 19),
    solid('M0 29Q15 29 30 35T56 31L76 28V49H0Z', dusk),
    water(39),
    solid(
      firs.map(([x, y, h]) => `M${x - 4} ${y}l3 ${-h / 2}h-2l3 ${-h / 2} 3 ${h / 2}h-2l3 ${h / 2}Z`).join('') +
        'M0 36Q21 35 25 43H0ZM48 44Q59 34 76 36V44Z',
    ),
    solid('M6 55Q29 58 71 52L61 65H18Z', white),
    solid('M8 58Q35 61 68 56L61 65H18Z'),
    solid('M16 56V45H29V39H53L57 45H62V55Z', white),
    solid('M21 46 19 32H27L29 46Z', brick),
    pen('M19 33H27M13 46H63M26 39H55', ink, 2),
    pen('M39 26V38M35 32H45M57 35V45', ink, 1.15),
    solid('M39 27 49 29 39 32Z', sun),
    solid(windows(8, 18, 48, 5.4, 3.6, 5) + windows(4, 31, 41, 5.5, 3.4, 3)),
    solid(
      row(6, 25, 6.1, (x) => circle(x, 61, 1.05)),
      sand,
    ),
    pen('M0 64H14M5 67H52M54 66H69M12 71H35', white, 1.3),
    pen('M29 70H54M22 74H44', sun, 1.3),
  )
}

export const europeBatch1 = [
  {
    id: 'london',
    names: names('London', 'Лондон', 'Лондон'),
    aliases: ['london', 'лондон', 'londres', 'londra', 'londen', 'londyn', 'greater london'],
    latin: 'LONDON',
    nation: 'UNITED KINGDOM',
    value: '£1.65',
    stamps: [
      stamp('BIG BEN', names('Big Ben & Westminster', 'Биг-Бен и Вестминстер', 'Біг-Бен і Вестмінстер'), westminster()),
      stamp('THAMES', names('Tower Bridge', 'Тауэрский мост', 'Тауерський міст'), towerBridge()),
      stamp(
        'RED BUS',
        names('London Eye & red bus', 'Лондонский глаз и красный автобус', 'Лондонське око й червоний автобус'),
        londonEye(),
      ),
    ],
  },
  {
    id: 'barcelona',
    names: names('Barcelona', 'Барселона', 'Барселона'),
    aliases: ['barcelona', 'барселона', 'barna', 'bcn', 'barcelone', 'barcellona'],
    latin: 'BARCELONA',
    nation: 'ESPAÑA',
    value: '€1,75',
    stamps: [
      stamp('SAGRADA FAMÍLIA', names('Sagrada Família', 'Саграда Фамилия', 'Саграда Фамілія'), sagrada()),
      stamp('PARK GÜELL', names('Park Güell terrace', 'Терраса парка Гуэль', 'Тераса парку Ґуель'), guell()),
      stamp('CASA BATLLÓ', names('Casa Batlló & palm', 'Дом Бальо и пальма', 'Будинок Бальо й пальма'), batllo()),
    ],
  },
  {
    id: 'venice',
    names: names('Venice', 'Венеция', 'Венеція'),
    aliases: ['venezia', 'venice', 'венеция', 'венеція', 'venise', 'venecia', 'venedig', 'venesia'],
    latin: 'VENEZIA',
    nation: 'ITALIA',
    value: '€1,30',
    stamps: [
      stamp('RIALTO', names('Rialto Bridge', 'Мост Риальто', 'Міст Ріальто'), rialto()),
      stamp('SAN MARCO', names('St Mark’s Campanile', 'Кампанила Сан-Марко', 'Кампаніла Сан-Марко'), sanMarco()),
      stamp('CANAL GRANDE', names('Gondola on the Grand Canal', 'Гондола на Гранд-канале', 'Гондола на Гранд-каналі'), gondola()),
    ],
  },
  {
    id: 'florence',
    names: names('Florence', 'Флоренция', 'Флоренція'),
    aliases: ['firenze', 'florence', 'флоренция', 'флоренція', 'фиренце', 'фіренце', 'florenz', 'florencia'],
    latin: 'FIRENZE',
    nation: 'ITALIA',
    value: '€1,30',
    stamps: [
      stamp('DUOMO', names('Brunelleschi’s dome', 'Купол Брунеллески', 'Купол Брунеллескі'), duomo()),
      stamp('PONTE VECCHIO', names('Ponte Vecchio', 'Мост Понте-Веккьо', 'Міст Понте-Веккйо'), vecchioBridge()),
      stamp('PALAZZO VECCHIO', names('Palazzo Vecchio', 'Палаццо Веккьо', 'Палаццо Веккйо'), signoria()),
    ],
  },
  {
    id: 'milan',
    names: names('Milan', 'Милан', 'Мілан'),
    aliases: ['milano', 'milan', 'милан', 'мілан', 'милано', 'мілано', 'mailand', 'milán'],
    latin: 'MILANO',
    nation: 'ITALIA',
    value: '€1,30',
    stamps: [
      stamp('DUOMO DI MILANO', names('Milan Cathedral', 'Миланский собор', 'Міланський собор'), milanCathedral()),
      stamp(
        'GALLERIA',
        names('Galleria Vittorio Emanuele II', 'Галерея Виктора Эммануила II', 'Галерея Віктора Еммануїла II'),
        galleria(),
      ),
      stamp('TRAM E CASTELLO', names('Tram & Sforza Castle', 'Трамвай и замок Сфорца', 'Трамвай і замок Сфорца'), milanTram()),
    ],
  },
  {
    id: 'naples',
    names: names('Naples', 'Неаполь', 'Неаполь'),
    aliases: ['napoli', 'naples', 'неаполь', 'наполи', 'наполі', 'napule', 'neapel', 'nápoles'],
    latin: 'NAPOLI',
    nation: 'ITALIA',
    value: '€1,30',
    stamps: [
      stamp(
        'VESUVIO',
        names('Vesuvius & Bay of Naples', 'Везувий и Неаполитанский залив', 'Везувій і Неаполітанська затока'),
        vesuvio(),
      ),
      stamp('CASTEL DELL’OVO', names('Castel dell’Ovo', 'Кастель-дель-Ово', 'Кастель-дель-Ово'), ovo()),
      stamp('PANNI AL SOLE', names('Laundry above the bay', 'Бельё над заливом', 'Білизна над затокою'), napoli()),
    ],
  },
  {
    id: 'prague',
    names: names('Prague', 'Прага', 'Прага'),
    aliases: ['praha', 'prague', 'прага', 'prag', 'praga'],
    latin: 'PRAHA',
    nation: 'ČESKO',
    value: '44 Kč',
    stamps: [
      stamp('KARLŮV MOST', names('Charles Bridge', 'Карлов мост', 'Карлів міст'), karluv()),
      stamp('TÝN', names('Týn Church', 'Тынский храм', 'Тинський храм'), tyn()),
      stamp('HRADČANY', names('Prague Castle & Vltava', 'Пражский Град и Влтава', 'Празький Град і Влтава'), hradcany()),
    ],
  },
  {
    id: 'vienna',
    names: names('Vienna', 'Вена', 'Відень'),
    aliases: ['wien', 'vienna', 'вена', 'відень', 'viena', 'vienne', 'wiedeń', 'vídeň'],
    latin: 'WIEN',
    nation: 'ÖSTERREICH',
    value: '€1,20',
    stamps: [
      stamp('ST. STEPHAN', names('St Stephen’s Cathedral', 'Собор Святого Стефана', 'Собор Святого Стефана'), stephansdom()),
      stamp('RIESENRAD', names('Giant Ferris Wheel', 'Венское колесо обозрения', 'Віденське колесо огляду'), riesenrad()),
      stamp('BELVEDERE', names('Upper Belvedere', 'Верхний Бельведер', 'Верхній Бельведер'), belvedere()),
    ],
  },
  {
    id: 'berlin',
    names: names('Berlin', 'Берлин', 'Берлін'),
    aliases: ['berlin', 'берлин', 'берлін', 'berlín', 'berlino', 'berlijn'],
    latin: 'BERLIN',
    nation: 'DEUTSCHLAND',
    value: '€0,95',
    stamps: [
      stamp('QUADRIGA', names('Brandenburg Gate', 'Бранденбургские ворота', 'Бранденбурзькі ворота'), tor()),
      stamp('TV-TURM', names('Berlin TV Tower', 'Берлинская телебашня', 'Берлінська телевежа'), fernsehturm()),
      stamp('OBERBAUM', names('Oberbaum Bridge', 'Мост Обербаумбрюкке', 'Міст Обербаумбрюке'), oberbaum()),
    ],
  },
  {
    id: 'budapest',
    names: names('Budapest', 'Будапешт', 'Будапешт'),
    aliases: ['budapest', 'будапешт', 'budapeszt', 'budapeste', 'budapešť'],
    latin: 'BUDAPEST',
    nation: 'MAGYARORSZÁG',
    value: '750 Ft',
    stamps: [
      stamp('KUPOLA', names('Hungarian Parliament', 'Венгерский парламент', 'Угорський парламент'), parliament()),
      stamp('LÁNCHÍD', names('Széchenyi Chain Bridge', 'Цепной мост Сечени', 'Ланцюговий міст Сечені'), chainBridge()),
      stamp('BÁSTYA', names('Fisherman’s Bastion', 'Рыбацкий бастион', 'Рибальський бастіон'), bastion()),
    ],
  },
  {
    id: 'athens',
    names: names('Athens', 'Афины', 'Афіни'),
    aliases: [
      'αθήνα',
      'αθηνα',
      'αθήναι',
      'athens',
      'athina',
      'athína',
      'athinai',
      'афины',
      'афіни',
      'athènes',
      'athen',
      'atenas',
    ],
    latin: 'ATHENS',
    nation: 'ELLAS',
    value: '€1,20',
    stamps: [
      stamp('PARTHENON', names('Parthenon on the Acropolis', 'Парфенон на Акрополе', 'Парфенон на Акрополі'), parthenon()),
      stamp('OLYMPIEION', names('Temple of Olympian Zeus', 'Храм Зевса Олимпийского', 'Храм Зевса Олімпійського'), olympieion()),
      stamp('LYCABETTUS', names('Lycabettus & Plaka', 'Ликавит и Плака', 'Лікавіт і Плака'), plaka()),
    ],
  },
  {
    id: 'santorini',
    names: names('Santorini', 'Санторини', 'Санторіні'),
    aliases: ['σαντορίνη', 'θήρα', 'santorini', 'thira', 'thera', 'санторини', 'санторіні', 'санторин', 'санторін', 'santorin'],
    latin: 'SANTORINI',
    nation: 'ELLAS',
    value: '€1,20',
    stamps: [
      stamp('OIA', names('Blue domes of Oia', 'Синие купола Ии', 'Сині куполи Ії'), oia()),
      stamp('ANEMOMYLOS', names('Cliffside windmill', 'Ветряная мельница на скале', 'Вітряк на скелі'), anemomylos()),
      stamp('CALDERA', names('Sunset in the caldera', 'Закат в кальдере', 'Захід сонця в кальдері'), caldera()),
    ],
  },
  {
    id: 'istanbul',
    names: names('Istanbul', 'Стамбул', 'Стамбул'),
    aliases: ['istanbul', 'ıstanbul', 'стамбул', 'істамбул', 'stamboul', 'constantinople', 'константинополь'],
    latin: 'İSTANBUL',
    nation: 'TÜRKİYE',
    value: '₺35',
    stamps: [
      stamp('SULTANAHMET', names('Blue Mosque', 'Голубая мечеть', 'Блакитна мечеть'), sultanahmet()),
      stamp(
        'GALATA',
        names('Galata Tower & Golden Horn', 'Галатская башня и Золотой Рог', 'Галатська вежа й Золотий Ріг'),
        galata(),
      ),
      stamp('BOĞAZİÇİ', names('Bosphorus ferry', 'Паром на Босфоре', 'Пором на Босфорі'), bogaz()),
    ],
  },
  {
    id: 'krakow',
    names: names('Kraków', 'Краков', 'Краків'),
    aliases: ['kraków', 'krakow', 'краков', 'краків', 'cracow', 'krakau', 'cracovie', 'cracovia', 'krakiv'],
    latin: 'KRAKÓW',
    nation: 'POLSKA',
    value: '4,90 zł',
    stamps: [
      stamp('MARIACKI', names('St Mary’s Basilica', 'Мариацкий костёл', 'Маріацький костел'), mariacki()),
      stamp('WAWEL', names('Wawel Castle & Vistula', 'Вавельский замок и Висла', 'Вавельський замок і Вісла'), wawel()),
      stamp('SUKIENNICE', names('Cloth Hall', 'Суконные ряды', 'Суконні ряди'), sukiennice()),
    ],
  },
  {
    id: 'lviv',
    names: names('Lviv', 'Львов', 'Львів'),
    aliases: ['львів', 'львов', 'lviv', 'lvov', 'lwów', 'lwow', 'lemberg', 'lwiw', 'lʹviv'],
    latin: 'LVIV',
    nation: 'UKRAЇNA',
    value: '23,00',
    stamps: [
      stamp('OPERA', names('Lviv Opera House', 'Львовская опера', 'Львівська опера'), opera()),
      stamp('RYNOK', names('Town Hall on Rynok Square', 'Ратуша на площади Рынок', 'Ратуша на площі Ринок'), rynok()),
      stamp('STARYI TRAMVAI', names('Old Town tram', 'Трамвай в Старом городе', 'Трамвай у Старому місті'), lvivTram()),
    ],
  },
  {
    id: 'stockholm',
    names: names('Stockholm', 'Стокгольм', 'Стокгольм'),
    aliases: ['stockholm', 'стокгольм', 'sthlm', 'stokholm', 'estocolmo', 'stoccolma', 'sztokholm'],
    latin: 'STOCKHOLM',
    nation: 'SVERIGE',
    value: '18 kr',
    stamps: [
      stamp('GAMLA STAN', names('Gamla Stan waterfront', 'Набережная Гамла-Стан', 'Набережна Гамла-Стан'), gamla()),
      stamp('STADSHUSET', names('Stockholm City Hall', 'Стокгольмская ратуша', 'Стокгольмська ратуша'), stadshuset()),
      stamp('SKÄRGÅRD', names('Archipelago ferry', 'Паром среди островов', 'Пором серед островів'), skargard()),
    ],
  },
]

