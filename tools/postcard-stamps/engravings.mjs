/**
 * Landmark engravings for the back of the card, one per curated city, in
 * the study plates' manner (Rome, Nijmegen, Kyoto in generate.mjs): a
 * 200 x 140 plate of open line work, strokes only, round caps, about 1.75
 * for outlines, 1.1 to 1.45 for detail and the ground lines under it. The
 * back presses the plate at 8% of the front's ink in one fixed place.
 */

const n = (v) => Math.round(v * 100) / 100
const repeat = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join('')
const row = (count, x, pitch, draw) => repeat(count, (i) => draw(n(x + pitch * i), i))

/** A layer: path data and its stroke width. */
const line = (d, w = 1.75) => ({ d, w })
const rect = (x, y, w, h) => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`
const circle = (x, y, r) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`
/** A round-headed opening standing on y, open at the sill. */
const opening = (x, y, w, h) => `M${n(x)} ${n(y)}V${n(y - h + w / 2)}a${n(w / 2)} ${n(w / 2)} 0 0 1 ${n(w)} 0V${n(y)}`
/** A pointed (gothic) opening standing on y. */
const pointed = (x, y, w, h) => `M${n(x)} ${n(y)}V${n(y - h + w * 0.8)}Q${n(x)} ${n(y - h + w * 0.15)} ${n(x + w / 2)} ${n(y - h)}Q${n(x + w)} ${n(y - h + w * 0.15)} ${n(x + w)} ${n(y - h + w * 0.8)}V${n(y)}`
const openings = (count, x, y, pitch, w, h, shape = opening) => row(count, x, pitch, (a) => shape(a, y, w, h))
const windows = (count, x, y, pitch, w, h) => row(count, x, pitch, (a) => rect(a, y, w, h))
/** An onion dome on the line y, r its half-width at the waist. */
const onion = (cx, y, r) =>
  `M${n(cx - r * 0.72)} ${n(y)}C${n(cx - r * 1.3)} ${n(y - r * 0.55)} ${n(cx - r * 1.05)} ${n(y - r * 1.5)} ${n(cx)} ${n(y - r * 2.4)}C${n(cx + r * 1.05)} ${n(y - r * 1.5)} ${n(cx + r * 1.3)} ${n(y - r * 0.55)} ${n(cx + r * 0.72)} ${n(y)}`
const cross = (x, y, h) => `M${n(x)} ${n(y)}v${n(h)}M${n(x - h * 0.3)} ${n(y + h * 0.32)}h${n(h * 0.6)}`
/** y = f(x) drawn as a polyline from x0 to x1. */
const trace = (f, x0, x1, step = 4) => {
  const xs = []
  for (let x = x0; x < x1; x += step) xs.push(x)
  xs.push(x1)
  return xs.map((x, i) => `${i ? 'L' : 'M'}${n(x)} ${n(f(x))}`).join('')
}
/** The plate's ground: a long rule and a shorter one under it. */
const ground = (y = 127) => line(`M2 ${y}H198M32 ${y + 6}H168`, 1.25)
/** Water under a bridge or a quay, the study's broken lines. */
const river = (y = 118) =>
  line(`M3 ${y}H197M17 ${y + 6}H66M91 ${y + 6}H118M147 ${y + 6}H186M54 ${y + 12}H101M123 ${y + 12}H154M84 ${y + 18}H140`, 1.3)

// ---- London: Tower Bridge ------------------------------------------------------
function towerBridge() {
  const tower = (x) => [
    line(`M${x - 13} 112V44H${x + 13}V112M${x - 14} 44H${x + 14}M${x - 13} 40V32H${x - 8}V40M${x + 8} 40V32H${x + 13}V40M${x - 9} 44 ${x} 20 ${x + 9} 44`),
    line(`M${x - 14} 32 ${x - 10.5} 22 ${x - 7} 32M${x + 7} 32 ${x + 10.5} 22 ${x + 14} 32M${x} 20V12M${x - 10.5} 22V18M${x + 10.5} 22V18`, 1.35),
    line(pointed(x - 7, 78, 5, 16) + pointed(x + 2, 78, 5, 16) + pointed(x - 4, 100, 8, 14) + `M${x - 13} 60H${x + 13}M${x - 13} 82H${x + 13}`, 1.3),
    line(`M${x - 17} 120V112H${x + 17}V120`),
  ]
  const lattice = repeat(8, (i) => `M${82 + i * 5} 50l2.5 6 2.5-6`)
  return [
    ...tower(64),
    ...tower(136),
    line('M77 48H123M77 56H123', 1.75),
    line(lattice, 1.1),
    line('M2 96H51M77 96H123M149 96H198M2 100H51M149 100H198', 1.45),
    line('M51 54Q30 84 4 92M149 54Q170 84 196 92', 2),
    line('M44 63V96M36 74V96M28 82V96M20 87V96M12 90V96M156 63V96M164 74V96M172 82V96M180 87V96M188 90V96', 1.05),
    river(120),
  ]
}

// ---- Barcelona: Sagrada Família ------------------------------------------------
function sagrada() {
  const spire = (x, top, w) => {
    const slits = Math.floor((112 - top - 34) / 13)
    return [
      line(`M${x - w} 112Q${x - w * 0.8} ${top + 40} ${x} ${top}Q${x + w * 0.8} ${top + 40} ${x + w} 112`),
      line(repeat(slits, (i) => `M${n(x - 1.6)} ${top + 26 + i * 13}v6M${n(x + 1.6)} ${top + 26 + i * 13}v6`), 1.2),
      line(`M${x} ${top}v-6M${x - 3} ${top - 3}h6`, 1.35),
      line(circle(x, top - 8, 1.8), 1.2),
    ]
  }
  return [
    // the Nativity front: four bell towers, the portals between them
    ...spire(50, 34, 9),
    ...spire(78, 12, 10),
    ...spire(122, 12, 10),
    ...spire(150, 34, 9),
    line('M88 112 100 60 112 112'),
    line(pointed(93, 112, 14, 30) + circle(100, 74, 3.2), 1.35),
    line('M100 60V50M97 53H103', 1.35),
    line('M59 112 64 92 69 112M131 112 136 92 141 112', 1.4),
    line(pointed(61.5, 112, 5, 10) + pointed(133.5, 112, 5, 10), 1.2),
    line('M22 112V84Q29 74 36 84V112M164 112V84Q171 74 178 84V112M16 112H184', 1.5),
    ground(120),
  ]
}

// ---- Venice: the Rialto --------------------------------------------------------
function rialto() {
  // y on a symmetric quadratic arc from (x0, y0) to (x1, y0) over a control at height yc
  const arc = (x0, x1, y0, yc) => (x) => { const t = (x - x0) / (x1 - x0); return y0 - 2 * t * (1 - t) * (y0 - yc) }
  const roof = arc(8, 192, 94, 20)
  const sill = arc(20, 180, 104, 52)
  const shops = [26, 36, 46, 56, 66, 76, 124, 134, 144, 154, 164, 174].map((x) => {
    const top = roof(x) + 4.5, bottom = sill(x) - 1.5
    return opening(x - 3, n(bottom), 6, n(bottom - top))
  }).join('')
  return [
    line(trace(roof, 8, 86) + trace(roof, 114, 192)),
    line(trace(sill, 20, 86) + trace(sill, 114, 180), 1.4),
    line('M30 118Q100 50 170 118'),
    line('M8 94V120M20 104V120M192 94V120M180 104V120'),
    line('M86 80V44L100 34 114 44V80M84 44H116', 1.75),
    line(opening(92, 80, 16, 28) + 'M86 52H114', 1.35),
    line(shops, 1.2),
    river(120),
  ]
}

// ---- Florence: the Duomo and Giotto's tower ------------------------------------
function duomo() {
  return [
    // the campanile
    line('M20 120V22H44V120M18 22H46M20 46H44M20 74H44M20 98H44'),
    line(pointed(25, 42, 5, 14) + pointed(34, 42, 5, 14) + pointed(26, 70, 12, 20) + pointed(27, 94, 4, 14) + pointed(33, 94, 4, 14), 1.3),
    line('M22 22V16H42V22', 1.4),
    // the dome on its drum, the lantern
    line('M84 66V56H156V66M82 56H158'),
    line(circle(98, 61.5, 2.5) + circle(120, 61.5, 2.5) + circle(142, 61.5, 2.5), 1.2),
    line('M86 56Q88 22 112 14H128Q152 22 154 56'),
    line('M112 14Q101 30 102 56M128 14Q139 30 138 56M120 14V56', 1.35),
    line('M112 14V8H128V14M114 8 120 1.5 126 8', 1.5),
    // the nave and the tribunes round the drum
    line('M52 120V82L66 72H174L188 82V120M66 72V66H84M156 66H174V72'),
    line('M70 72Q72 62 84 62M170 72Q168 62 156 62', 1.3),
    line(pointed(60, 104, 8, 18) + pointed(80, 104, 8, 18) + pointed(152, 104, 8, 18) + pointed(172, 104, 8, 18) + circle(120, 84, 6), 1.3),
    line(pointed(112, 120, 16, 20), 1.5),
    ground(120),
  ]
}

// ---- Milan: the cathedral front and its spires --------------------------------
function milan() {
  const buttresses = [[34, 50], [54, 38], [76, 28], [124, 28], [146, 38], [166, 50]]
  return [
    line('M28 120V62L100 36 172 62V120'),
    line(buttresses.map(([x, top]) => `M${x - 3} 120V${top + 10}L${x} ${top}L${x + 3} ${top + 10}V120`).join(''), 1.4),
    line(buttresses.map(([x, top]) => `M${x} ${top}v-5`).join('') + 'M100 36V10M97 14H103', 1.3),
    line(circle(100, 7, 2.2), 1.2),
    line(opening(88, 120, 24, 36) + opening(58.5, 120, 13, 24) + opening(128.5, 120, 13, 24) + opening(38.5, 120, 11, 20) + opening(150.5, 120, 11, 20), 1.5),
    line(pointed(93, 74, 14, 24) + pointed(61, 88, 8, 16) + pointed(131, 88, 8, 16) + pointed(40, 90, 8, 14) + pointed(152, 90, 8, 14), 1.3),
    ground(120),
  ]
}

// ---- Naples: Vesuvius over the bay, the Castel dell'Ovo, a stone pine -------
function vesuvio() {
  return [
    line('M48 84 74 64 92 46 100 52 110 44 116 48 138 64 176 84'),
    line('M92 46Q96 40 100 44M110 44Q113 40 116 44M100 52 104 60M118 52 112 62', 1.2),
    line('M40 86H196', 1.3),
    line('M150 86V80H158V86M162 86V78H168V86M172 86V81H180V86', 1.1),
    // the castle on its rock
    line('M112 112V96H130V90H152V96H164V112M106 114H172'),
    line(windows(3, 116, 100, 5, 2.5, 4) + windows(3, 134, 94, 5, 2.5, 4) + opening(152, 112, 6, 9) + 'M130 90V86H138V90', 1.2),
    line('M172 112H198', 1.4),
    // the pine
    line('M34 126Q38 98 30 70M30 70Q34 66 42 64M30 74Q24 70 18 70', 1.6),
    line('M4 66Q8 52 22 54Q30 44 46 50Q56 46 64 54Q70 62 58 66Q46 72 34 68Q18 74 4 66Z', 1.6),
    line('M14 60Q22 56 30 58M38 56Q46 54 52 58', 1.1),
    // a sail on the bay
    line('M70 110V92L84 110ZM66 112H88', 1.3),
    river(120),
  ]
}

// ---- Prague: Charles Bridge and the Old Town Bridge Tower ------------------------
function karluv() {
  const saint = (x) => `M${x - 2} 84V74l1-5h2l1 5V84M${x} 69V66` + circle(x, 64.4, 1.8)
  return [
    // the bridge tower
    line('M18 120V44H56V120M14 44H60'),
    line('M14 44 37 10 60 44M14 44V34L18 26 22 34V44M52 44V34L56 26 60 34V44', 1.6),
    line(opening(28, 120, 18, 32) + 'M18 62H56M18 82H56', 1.4),
    line(pointed(24, 58, 6, 10) + pointed(44, 58, 6, 10) + pointed(33, 76, 8, 12), 1.2),
    line('M37 10V2', 1.3),
    // the deck, parapet and arches
    line('M56 84H198M56 88H198'),
    line('M60 120Q80 96 100 120M110 120Q130 96 150 120M160 120Q179 96 198 120', 1.75),
    line('M98 120 105 112 112 120M148 120 155 112 162 120', 1.4),
    line(saint(76) + saint(104) + saint(132) + saint(160) + saint(188), 1.2),
    river(120),
  ]
}

// ---- Vienna: St Stephen's, its tiled roof and the south tower -------------------
function stephansdom() {
  const chevrons = [44, 52, 60, 68].map((y, j) => {
    const x0 = 46 - (y - 40) * 0.6, x1 = 134 + (y - 40) * 0.15
    const count = Math.floor((x1 - x0) / 8)
    return `M${n(x0)} ${y}` + repeat(count, () => 'l4 4 4-4')
  }).join('')
  return [
    // the roof and its zigzag tiles
    line('M22 80 48 34H134L144 80'),
    line(chevrons, 1.15),
    line('M22 80V120M144 80V120M22 80H144'),
    line(pointed(32, 112, 8, 20) + pointed(52, 112, 8, 20) + pointed(72, 112, 8, 20) + pointed(92, 112, 8, 20) + pointed(112, 112, 8, 20), 1.3),
    // the north tower's cap
    line('M8 120V66H26V120M8 66Q17 52 26 66M14 56V48H20V56M17 48V42', 1.5),
    // the south tower, tapering to its needle
    line('M146 120V76L150 60 154 36 158 6 162 36 166 60 170 76V120'),
    line('M146 76H170M150 60H166M154 36H162', 1.3),
    line(pointed(152, 112, 12, 24) + pointed(154, 70, 3, 8) + pointed(159, 70, 3, 8) + 'M158 6V2', 1.25),
    line('M150 60 146 52M166 60 170 52M154 36 151 30M162 36 165 30', 1.15),
    ground(120),
  ]
}

// ---- Berlin: the Brandenburg Gate ---------------------------------------------
function brandenburg() {
  const columns = [30, 50, 74, 118, 142, 162]
  return [
    line('M8 120H192M14 116H186', 1.4),
    line(columns.map((x) => `M${x} 114V64M${x + 8} 114V64M${x - 2} 64H${x + 10}M${x - 2} 114H${x + 10}`).join(''), 1.5),
    line('M22 64H178V50H22ZM20 50H180', 1.75),
    line(repeat(13, (i) => `M${30 + i * 12} 52v10`), 1.1),
    line('M44 50V36H156V50M42 36H158', 1.75),
    line(rect(70, 39, 60, 8), 1.2),
    // the quadriga: four horses, the chariot and Victoria with her staff
    line([[84, -1], [72, -1], [116, 1], [128, 1]].map(([x, k]) => {
      const p = (dx, y) => `${n(x + k * dx)} ${y}`
      return `M${p(0, 36)}L${p(1.5, 29)}Q${p(1, 24)} ${p(6, 24.5)}L${p(11, 24)}L${p(14, 17.5)}Q${p(16, 15)} ${p(19, 16.5)}L${p(21, 19)}L${p(19.5, 20.5)}L${p(16, 20.5)}L${p(14, 26)}Q${p(14.5, 28)} ${p(13.5, 29.5)}L${p(14, 36)}M${p(3, 29.5)}H${n(x + k * 13.5)}M${p(12, 29.5)}L${p(11, 36)}M${p(3, 29.5)}L${p(4, 36)}`
    }).join(''), 1.15),
    // Victoria in her chariot, wings spread, a wreath raised on her staff
    line('M91 36V31H109V36M96 31Q97.5 24 100 21Q102.5 24 104 31', 1.25),
    line(circle(100, 18.6, 1.9) + 'M99 23Q93 17 89 21M101 23Q107 17 111 21M102.6 23 107 9', 1.2),
    line(circle(107.6, 6.6, 2.2), 1.1),
    line('M2 120V84H16V120M184 120V84H198V120M2 84 9 78 16 84M184 84 191 78 198 84', 1.4),
    ground(126),
  ]
}

// ---- Budapest: the Parliament on the Danube ------------------------------------
function parliament() {
  const pinnacles = [8, 18, 28, 38, 48, 58, 142, 152, 162, 172, 182, 192].map((x) => `M${x} 80V72L${x + 1.2} 68L${x + 2.4} 72V80`).join('')
  return [
    // the dome on its drum and the needle above it
    line('M80 66V56H120V66M84 56Q84 30 100 24Q116 30 116 56'),
    line('M92 54Q92 34 100 26M108 54Q108 34 100 26M100 24V6', 1.3),
    line(openings(5, 84, 66, 7.4, 4, 8, pointed), 1.2),
    // the two spires either side of it
    line('M62 80V50L66 34 70 50V80M130 80V50L134 34 138 50V80', 1.5),
    // the long front and its roofline
    line('M4 104V80H196V104M2 80H198'),
    line(pinnacles, 1.2),
    line('M70 80V66H130V80', 1.5),
    line(openings(13, 7, 100, 6.6, 3.4, 12, pointed) + openings(13, 110.4, 100, 6.6, 3.4, 12, pointed), 1.15),
    line(pointed(94, 104, 12, 18) + openings(3, 76, 78, 8, 4, 8, pointed) + openings(3, 104, 78, 8, 4, 8, pointed), 1.25),
    line('M2 106H198', 1.6),
    river(114),
  ]
}

// ---- Athens: the Parthenon on the Acropolis -------------------------------------
function parthenon() {
  const columns = row(8, 46, 15, (x) => `M${x} 92V58M${n(x + 6)} 92V58M${n(x - 1)} 58H${n(x + 7)}`)
  return [
    line('M2 119Q18 108 34 104L46 98H158L170 102Q186 106 198 117'),
    line('M20 116Q34 110 50 108M150 108Q168 110 180 114', 1.15),
    line('M38 98H166M40 94H164M42 92H162', 1.5),
    line(columns, 1.5),
    line('M40 58H164M40 51H164M40 51V58M164 51V58'),
    line(repeat(13, (i) => `M${46 + i * 9} 52.5v4`), 1.05),
    line('M40 51 102 36 164 51', 1.75),
    ground(124),
  ]
}

// ---- Santorini: a blue dome and its bell gable above the caldera ----------------
function oia() {
  return [
    // the sea far below
    line('M2 70H44M2 76H30M6 82H38', 1.2),
    line('M14 66V52L24 66ZM10 67H28', 1.2),
    // the church and its dome
    line('M54 112V78H98V112'),
    line('M52 78Q54 52 76 52Q98 52 100 78M50 78H102'),
    line(cross(76, 38, 13) + opening(70, 112, 12, 18) + opening(58.5, 98, 6, 10) + opening(87.5, 98, 6, 10), 1.35),
    line('M62 64Q68 58 76 57', 1.1),
    // the bell gable with its two bells
    line('M108 112V72H138V112M106 72H140M108 72Q108 50 123 46Q138 50 138 72'),
    line(opening(112, 92, 10, 16) + opening(124, 92, 10, 16) + cross(123, 30, 12), 1.35),
    line('M115 84Q117 80 119 84ZM127 84Q129 80 131 84Z', 1.1),
    // the white houses stepping down the cliff
    line('M140 112V90H162V112M162 112V100H186V112M144 90V82Q151 76 158 82V90', 1.5),
    line(rect(146, 100, 5, 6) + rect(170, 104, 5, 6) + opening(150, 112, 5, 7), 1.2),
    line('M30 112H196M20 118H72M82 118H180', 1.3),
    line('M30 124H120M140 124H190', 1.2),
  ]
}

// ---- Istanbul: the Blue Mosque, its cascade of domes and minarets --------------
function sultanahmet() {
  const minaret = (x, top) => [
    line(`M${x - 2.4} 116V${top + 16}M${x + 2.4} 116V${top + 16}M${x - 2.6} ${top + 16}L${x} ${top}L${x + 2.6} ${top + 16}`, 1.4),
    line(`M${x - 4} ${top + 30}H${x + 4}M${x - 4} ${top + 50}H${x + 4}M${x - 4} ${top + 70}H${x + 4}M${x} ${top}v-5`, 1.2),
  ]
  return [
    ...minaret(14, 14),
    ...minaret(38, 26),
    ...minaret(162, 26),
    ...minaret(186, 14),
    // the great dome, the half-domes and the small ones round them
    line('M72 64Q74 36 100 32Q126 36 128 64M70 64H130'),
    line('M100 32V24M98 26H102', 1.3),
    line(openings(9, 74, 63, 6, 3, 6), 1.15),
    line('M52 78Q54 64 72 64M128 64Q146 64 148 78M84 72Q86 64 100 64Q114 64 116 72'),
    line('M48 90Q50 80 60 80Q70 80 72 90M128 90Q130 80 140 80Q150 80 152 90', 1.6),
    line('M50 78H150', 1.4),
    // the prayer hall and its arcade
    line('M44 116V90H156V116M42 90H158'),
    line(openings(9, 50, 116, 12, 7, 14) + openings(9, 52, 100, 12, 3, 6), 1.25),
    ground(122),
  ]
}

// ---- Kraków: St Mary's Basilica, its two unequal towers ------------------------
function mariacki() {
  return [
    // the bugle tower and its gothic crown of turrets
    line('M44 120V40H76V120'),
    line('M40 40 46 26 50 34 54 18 60 4 66 18 70 34 74 26 80 40Z', 1.6),
    line('M60 4V1.5M54 18 60 22 66 18M44 64H76M44 92H76', 1.3),
    line(pointed(52, 60, 6, 14) + pointed(62, 60, 6, 14) + pointed(54, 88, 12, 20), 1.3),
    // the bell tower and its renaissance cap
    line('M118 120V58H144V120M116 58Q131 38 146 58M126 46V38H136V46M131 38V30'),
    line(onion(131, 30, 2.6) + pointed(125, 82, 4, 12) + pointed(133, 82, 4, 12) + 'M118 70H144M118 96H144', 1.25),
    // the west front between them
    line('M76 120V70L97 52 118 70V120'),
    line(pointed(89, 104, 16, 28) + pointed(91, 120, 12, 14), 1.35),
    line('M92 92 97 76 102 92M97 76V104', 1.1),
    line('M20 120V92H44M144 92H182V120', 1.4),
    line(pointed(26, 116, 6, 14) + pointed(156, 116, 6, 14) + pointed(168, 116, 6, 14), 1.2),
    ground(120),
  ]
}

// ---- Lviv: the Opera, Glory and her palm on the attic ---------------------------
function opera() {
  const statue = (x, s) => `M${n(x - 3 * s)} 56L${x} ${n(56 - 10 * s)}L${n(x + 3 * s)} 56Z` + circle(x, n(54 - 12 * s), n(1.9 * s))
  return [
    // the dome behind the attic
    line('M56 56Q58 34 100 32Q142 34 144 56', 1.6),
    // Glory: robe, spread wings, the palm raised high
    line('M96 40 100 24 104 40Z', 1.25),
    line(circle(100, 21.6, 2) + 'M99 27Q91 20 85 24Q91 25 99 30M101 27Q109 20 115 24Q109 25 101 30', 1.2),
    line('M101.6 25 106 12M106 12Q111 8 115 11M106 12Q108 6 106 3M106 12Q102 7 100 9', 1.1),
    line(statue(28, 1) + statue(172, 1) + statue(20, 0.75) + statue(180, 0.75), 1.2),
    // the front: pediment, loggia and arcade
    line('M16 120V56H184V120M14 56H186'),
    line('M56 56 100 40 144 56', 1.6),
    line('M16 64H184M16 90H184', 1.3),
    line(row(6, 62, 15.2, (x) => `M${x} 64V90M${n(x + 4)} 64V90`), 1.25),
    line(openings(3, 22, 86, 11, 6, 14) + openings(3, 148, 86, 11, 6, 14), 1.2),
    line(openings(5, 62, 120, 16, 12, 22) + opening(22, 120, 10, 18) + opening(168, 120, 10, 18) + opening(44, 120, 10, 20) + opening(146, 120, 10, 20), 1.35),
    ground(120),
  ]
}

// ---- Stockholm: Riddarholmen's iron spire over the Gamla Stan waterfront ------
function riddarholmen() {
  const house = (x, w, top, kind) => {
    const gable = kind === 'step'
      ? `M${x} ${top + 12}h${n(w * 0.2)}v-4h${n(w * 0.2)}v-4h${n(w * 0.2)}v4h${n(w * 0.2)}v4h${n(w * 0.2)}`
      : `M${x} ${top + 12}L${n(x + w / 2)} ${top}L${x + w} ${top + 12}`
    return [
      line(`${gable}M${x} ${top + 12}V106M${x + w} ${top + 12}V106`, 1.6),
      line(windows(2, n(x + w * 0.22), top + 18, n(w * 0.34), n(w * 0.2), 6) + windows(2, n(x + w * 0.22), top + 32, n(w * 0.34), n(w * 0.2), 6) + windows(2, n(x + w * 0.22), top + 46, n(w * 0.34), n(w * 0.2), 6), 1.1),
    ]
  }
  return [
    ...house(8, 20, 36, 'step'),
    ...house(28, 18, 30, 'spout'),
    ...house(46, 22, 40, 'step'),
    ...house(68, 18, 34, 'spout'),
    ...house(86, 20, 44, 'step'),
    // the church: brick tower and the openwork cast-iron spire
    line('M126 106V56H156V106M106 106V70L116 62H126M156 70H178V106'),
    line('M124 56H158L141 4Z', 1.6),
    line(repeat(5, (i) => { const y = 50 - i * 9, h = (y - 4) * 17 / 52; return `M${n(141 - h)} ${y}H${n(141 + h)}` }) + 'M141 4V1.5', 1.2),
    line(repeat(4, (i) => { const y0 = 50 - i * 9, y1 = y0 - 9, h0 = (y0 - 4) * 17 / 52, h1 = (y1 - 4) * 17 / 52; return `M${n(141 - h0)} ${y0}L${n(141 + h1)} ${y1}M${n(141 + h0)} ${y0}L${n(141 - h1)} ${y1}` }), 0.95),
    line(pointed(134, 90, 14, 24) + pointed(112, 100, 8, 18) + pointed(164, 100, 8, 18), 1.25),
    line('M2 106H198', 1.6),
    river(114),
  ]
}

// ---- Amsterdam: gables along a canal and the bridge over it -------------------
function grachten() {
  const house = (x, w, top, kind) => {
    const m = x + w / 2, body = top + 14
    const gable = {
      step: `M${x} ${body}h${n(w * 0.14)}v-5h${n(w * 0.14)}v-5h${n(w * 0.14)}v-4h${n(w * 0.16)}v4h${n(w * 0.14)}v5h${n(w * 0.14)}v5h${n(w * 0.14)}`,
      bell: `M${x} ${body}Q${x} ${body - 4} ${n(x + w * 0.2)} ${body - 5}Q${n(x + w * 0.22)} ${top + 1} ${m} ${top}Q${n(x + w * 0.78)} ${top + 1} ${n(x + w * 0.8)} ${body - 5}Q${x + w} ${body - 4} ${x + w} ${body}`,
      neck: `M${x} ${body}q${n(w * 0.16)} 0 ${n(w * 0.22)}-5V${top + 1}h${n(w * 0.56)}V${body - 5}q${n(w * 0.06)} 5 ${n(w * 0.22)} 5`,
      spout: `M${x} ${body}L${m} ${top}L${x + w} ${body}`,
    }[kind]
    return [
      line(`${gable}M${x} ${body}V90M${x + w} ${body}V90`, 1.6),
      line(windows(2, n(x + w * 0.18), body + 4, n(w * 0.38), n(w * 0.26), 7) + windows(2, n(x + w * 0.18), body + 17, n(w * 0.38), n(w * 0.26), 7) + windows(2, n(x + w * 0.18), body + 30, n(w * 0.38), n(w * 0.26), 7) + rect(m - 2.4, top + 5, 4.8, 5), 1.1),
      line(`M${m} ${top + 4}v-3`, 1.2),
    ]
  }
  return [
    ...house(16, 30, 26, 'step'),
    ...house(46, 26, 14, 'bell'),
    ...house(72, 26, 30, 'neck'),
    ...house(98, 28, 20, 'spout'),
    ...house(126, 28, 30, 'bell'),
    ...house(154, 30, 22, 'step'),
    line('M8 90H192', 1.7),
    // the canal bridge and its railing
    line('M6 118Q100 78 194 118', 1.4),
    line('M6 124Q100 86 194 124'),
    line(repeat(14, (i) => { const x = 19 + i * 12, t = (x - 6) / 188; return `M${x} ${n(118 - 2 * t * (1 - t) * 40)}V${n(124 - 2 * t * (1 - t) * 38 - 0.8)}` }), 1.1),
    line('M56 130Q100 98 144 130', 1.6),
    line('M2 132H54M146 132H198M72 137H128', 1.2),
  ]
}

// ---- Rotterdam: the Erasmus Bridge ----------------------------------------------
function erasmusbrug() {
  const cables = repeat(11, (i) => {
    const t = i / 10
    return `M${n(74 + 5 * t)} ${n(10 + 34 * t)}L${n(194 - 92 * t)} 92`
  })
  return [
    // backstays, the cable fan, the bent pylon
    line('M73 8 16 92M75 14 26 92', 1.1),
    line(cables, 0.95),
    line('M70 92 82 46 72 4', 2.4),
    line('M2 92H198M2 97H198'),
    line('M64 97V114H78V97M150 97V112M156 97V112', 1.5),
    river(116),
  ]
}

// ---- The Hague: the Ridderzaal between its two turrets ---------------------------
function ridderzaal() {
  const turret = (x) => [
    line(`M${x - 6} 118V36H${x + 6}V118M${x - 7} 36 ${x} 12 ${x + 7} 36M${x - 7} 36H${x + 7}`, 1.6),
    line(`M${x} 12V6M${x - 6} 60H${x + 6}M${x - 6} 86H${x + 6}` + pointed(x - 2, 54, 4, 10) + pointed(x - 2, 80, 4, 10), 1.2),
  ]
  const spokes = repeat(8, (i) => { const a = (i * Math.PI) / 4; return `M${n(100 + 4 * Math.cos(a))} ${n(56 + 4 * Math.sin(a))}L${n(100 + 10 * Math.cos(a))} ${n(56 + 10 * Math.sin(a))}` })
  return [
    line('M74 118V62L100 22 126 62V118'),
    line('M78 60 100 28 122 60', 1.2),
    line(circle(100, 56, 10) + circle(100, 56, 4), 1.35),
    line(spokes, 1.05),
    line(pointed(84, 98, 8, 18) + pointed(108, 98, 8, 18) + pointed(92, 118, 16, 16), 1.3),
    ...turret(68),
    ...turret(132),
    // the low wings of the Binnenhof either side
    line('M14 118V80L22 70H62M138 70H178L186 80V118M14 80H62M138 80H186', 1.5),
    line(windows(3, 20, 88, 14, 6, 10) + windows(3, 146, 88, 14, 6, 10) + windows(3, 20, 104, 14, 6, 8) + windows(3, 146, 104, 14, 6, 8), 1.1),
    ground(120),
  ]
}

// ---- Hamburg: the Elbphilharmonie on its warehouse --------------------------------
function elphi() {
  return [
    // the glass wave
    line('M22 72V50Q34 38 46 46Q62 22 84 36Q100 14 120 28Q142 0 178 24V72'),
    line('M26 60H174M30 54H70M100 44H170', 1.05),
    line(['M34 70v-4a4 4 0 0 1 8 0v4', 'M58 70v-5a4 4 0 0 1 8 0v5', 'M86 70v-4a4 4 0 0 1 8 0v4', 'M112 70v-5a4 4 0 0 1 8 0v5', 'M138 70v-4a4 4 0 0 1 8 0v4', 'M160 70v-5a4 4 0 0 1 8 0v5'].join(''), 1.15),
    // the plaza gap and the brick Kaispeicher
    line('M20 72H180M20 77H180', 1.5),
    line(row(9, 32, 17.5, (x) => `M${x} 72V77`), 1),
    line('M24 77V112H176V77'),
    line(windows(16, 30, 82, 9.2, 4, 5) + windows(16, 30, 92, 9.2, 4, 5) + windows(16, 30, 102, 9.2, 4, 5), 1),
    line('M2 112H198', 1.6),
    river(118),
  ]
}

// ---- Dnipro: the Transfiguration Cathedral ------------------------------------
function sobor() {
  return [
    // the dome, its drum and lantern
    line('M76 40Q78 20 100 18Q122 20 124 40M74 40H126'),
    line('M88 39Q90 24 100 19M112 39Q110 24 100 19', 1.15),
    line('M95 18V12H105V18', 1.4),
    line(onion(100, 12, 2.8) + cross(100, 1.6, 4.4), 1.25),
    line('M76 40V60M124 40V60', 1.75),
    line(openings(6, 80, 56, 7.4, 3.6, 10), 1.2),
    // the body and its portico
    line('M36 118V70H164V118M34 70H166'),
    line('M60 70 100 58 140 70', 1.6),
    line('M62 74H138M62 78H138', 1.3),
    line(row(6, 66, 13.2, (x) => `M${x} 78V114M${n(x + 4)} 78V114`), 1.3),
    line('M60 114H140M58 118H142', 1.4),
    line(opening(42, 106, 8, 18) + opening(150, 106, 8, 18) + rect(44, 80, 6, 8) + rect(150, 80, 6, 8), 1.2),
    // chestnuts either side
    line('M4 118V96Q2 80 14 78Q26 76 26 92Q30 100 22 104Q16 108 10 104M14 104V118', 1.4),
    line('M196 118V96Q198 80 186 78Q174 76 174 92Q170 100 178 104Q184 108 190 104M186 104V118', 1.4),
    ground(120),
  ]
}

// ---- Moscow: St Basil's and its painted onions ---------------------------------
function pokrovsky() {
  const dome = (cx, y, r, kind) => {
    const pattern = kind === 'twist'
      ? [-0.5, 0, 0.5].map((k) => `M${n(cx + k * r * 1.3)} ${n(y)}Q${n(cx + k * r * 1.6 + r * 0.5)} ${n(y - r * 1.2)} ${n(cx)} ${n(y - r * 2.3)}`).join('')
      : kind === 'zig'
        ? [0.45, 1, 1.5].map((t) => { const w = r * (1.06 - t * 0.3); return `M${n(cx - w)} ${n(y - r * t)}` + repeat(2, () => `l${n(w / 2)} ${n(-r * 0.28)} ${n(w / 2)} ${n(r * 0.28)}`) }).join('')
        : [0.45, 1, 1.5].map((t) => { const w = r * (1.08 - t * 0.3); return `M${n(cx - w)} ${n(y - r * t)}H${n(cx + w)}` }).join('')
    return [
      line(onion(cx, y, r), 1.6),
      line(pattern, 1.05),
      line(cross(cx, n(y - r * 2.4 - 7), 7), 1.2),
    ]
  }
  const drum = (cx, top, w) => line(`M${cx - w} 84V${top}H${cx + w}V84` + openings(2, n(cx - w * 0.6), top + 12, n(w * 0.75), n(w * 0.45), 7), 1.4)
  return [
    // the central tent
    line('M90 84V64H110V84M88 64 100 16 112 64'),
    line('M94 56 100 30 106 56M92 48H108M95 36H105', 1.1),
    line(onion(100, 16, 2.6) + cross(100, 2.5, 7), 1.2),
    drum(44, 60, 9), ...dome(44, 60, 9, 'twist'),
    drum(156, 60, 9), ...dome(156, 60, 9, 'zig'),
    drum(70, 54, 7.5), ...dome(70, 54, 7.5, 'band'),
    drum(130, 54, 7.5), ...dome(130, 54, 7.5, 'twist'),
    // the gallery and its arcade
    line('M20 118V84H180V118M18 84H182'),
    line(openings(5, 26, 104, 13, 6, 12) + openings(5, 117, 104, 13, 6, 12) + opening(92, 118, 16, 22), 1.25),
    ground(120),
  ]
}

// ---- Paris: the Eiffel Tower ----------------------------------------------------
function eiffel() {
  const lattice = (x0, y0, x1, y1, k) => repeat(k, (i) => {
    const a = y0 + ((y1 - y0) * i) / k, b = y0 + ((y1 - y0) * (i + 1)) / k
    const at = (y) => x0 + ((x1 - x0) * (y - y0)) / (y1 - y0)
    return `M${n(at(a))} ${n(a)}L${n(200 - at(b))} ${n(b)}M${n(200 - at(a))} ${n(a)}L${n(at(b))} ${n(b)}`
  })
  return [
    line('M58 120Q82 96 88 72L94 44 98 10H102L106 44 112 72Q118 96 142 120'),
    line('M70 120Q100 86 130 120', 1.6),
    line('M80 72H120M82 76H118M90 44H110M92 47H108M96 20H104', 1.5),
    line(lattice(88, 76, 72, 104, 2) + lattice(94, 47, 90, 72, 2) + lattice(97.5, 20, 95, 44, 2), 1),
    line('M100 10V2', 1.3),
    // the Seine and the trees of the Champ de Mars
    line('M2 120H198', 1.4),
    line('M8 120V108Q6 96 16 96Q26 96 24 108V120M176 120V108Q174 96 184 96Q194 96 192 108V120M16 120V112M184 120V112', 1.2),
    line('M20 126H180M44 132H156', 1.2),
  ]
}

// ---- Kyiv: St Andrew's Church above the Descent ----------------------------------
function andrii() {
  const tower = (x) => [
    line(`M${x - 5} 78V52H${x + 5}V78`, 1.5),
    line(onion(x, 52, 4.2) + cross(x, 34.5, 6), 1.3),
    line(opening(x - 2, 72, 4, 10), 1.1),
  ]
  return [
    // the main dome on its drum, lantern and cross
    line('M84 62V46H116V62'),
    line('M82 46Q82 30 100 26Q118 30 118 46'),
    line('M95 26V20H105V26', 1.4),
    line(onion(100, 20, 3) + cross(100, 5, 8), 1.25),
    line(openings(4, 87, 60, 7, 4, 10), 1.2),
    ...tower(62),
    ...tower(138),
    // the church body and its curved gables
    line('M50 104V78H150V104M48 78H152'),
    line('M84 78Q84 66 100 64Q116 66 116 78', 1.4),
    line(opening(94, 104, 12, 18) + openings(2, 58, 98, 14, 7, 14) + openings(2, 122, 98, 14, 7, 14), 1.25),
    // the terrace, its steps and the hill
    line('M40 104H160M44 108H156', 1.4),
    line('M2 123Q40 112 64 110H136Q160 112 198 123', 1.6),
    line('M88 108V112M96 108V112M104 108V112M112 108V112M80 112H120', 1.1),
    line('M30 132H170', 1.2),
  ]
}

// ---- Tokyo: Tokyo Tower ------------------------------------------------------------
function tokyoTower() {
  const lattice = (x0, y0, x1, y1, k) => repeat(k, (i) => {
    const a = y0 + ((y1 - y0) * i) / k, b = y0 + ((y1 - y0) * (i + 1)) / k
    const at = (y) => x0 + ((x1 - x0) * (y - y0)) / (y1 - y0)
    return `M${n(at(a))} ${n(a)}L${n(200 - at(b))} ${n(b)}M${n(200 - at(a))} ${n(a)}L${n(at(b))} ${n(b)}`
  })
  return [
    line('M70 120 87 74 93 44 97.5 14H102.5L107 44 113 74 130 120'),
    line('M80 120Q100 98 120 120', 1.6),
    line('M84 74H116V64H84ZM90 44H110V38H90Z', 1.5),
    line(lattice(87, 74, 74, 112, 3) + lattice(93, 44, 88, 64, 2) + lattice(97, 14, 94, 38, 2), 1),
    line('M100 14V2', 1.3),
    // the low city round its feet
    line('M2 120V102H16V94H30V120M34 120V106H50V120M150 120V104H168V96H180V120M184 120V108H198V120', 1.3),
    line(windows(2, 6, 106, 6, 3, 4) + windows(2, 20, 98, 6, 3, 4) + windows(2, 154, 108, 6, 3, 4) + windows(2, 170, 100, 6, 3, 4), 1),
    ground(122),
  ]
}

// ---- Lisbon: the Belém Tower on the Tagus ------------------------------------------
function belem() {
  const sentry = (x, y) => line(`M${x - 4} ${y}V${y - 8}Q${x - 4} ${y - 14} ${x} ${y - 16}Q${x + 4} ${y - 14} ${x + 4} ${y - 8}V${y}`, 1.3)
  const merlons = (x0, x1, y) => repeat(Math.floor((x1 - x0) / 8), (i) => `M${x0 + 2 + i * 8} ${y}v-4a2 2 0 0 1 4 0v4`)
  return [
    // the bastion
    line('M36 114V78H150V114'),
    line(merlons(40, 98, 78) + merlons(142, 150, 78), 1.2),
    sentry(36, 78), sentry(150, 78),
    line(openings(5, 44, 106, 10, 5, 12) + rect(120, 92, 8, 10), 1.2),
    // the tower, its loggia and battlements
    line('M98 78V26H142V78'),
    line(merlons(100, 140, 26), 1.2),
    sentry(98, 26), sentry(142, 26),
    line('M98 44H142M98 48H142', 1.3),
    line(openings(4, 104, 62, 9, 5, 12) + opening(113, 78, 14, 12) + rect(108, 31, 6, 8) + rect(126, 31, 6, 8), 1.2),
    line('M28 114H160', 1.6),
    river(120),
  ]
}

export const engravings = {
  london: towerBridge(),
  barcelona: sagrada(),
  venice: rialto(),
  florence: duomo(),
  milan: milan(),
  naples: vesuvio(),
  prague: karluv(),
  vienna: stephansdom(),
  berlin: brandenburg(),
  budapest: parliament(),
  athens: parthenon(),
  santorini: oia(),
  istanbul: sultanahmet(),
  krakow: mariacki(),
  lviv: opera(),
  stockholm: riddarholmen(),
  amsterdam: grachten(),
  rotterdam: erasmusbrug(),
  'the-hague': ridderzaal(),
  hamburg: elphi(),
  dnipro: sobor(),
  moscow: pokrovsky(),
  paris: eiffel(),
  kyiv: andrii(),
  tokyo: tokyoTower(),
  lisbon: belem(),
}
