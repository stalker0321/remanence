#!/usr/bin/env node
/**
 * Builds the postcard-back art registry: colored vector stamps, landmark
 * engravings, the stamp frame, the wavy postmark and the Remanence mark for
 * the V4 watermark. The drawings follow the founder-approved study
 * (astra63_white_back_synthesis / astra63_arnhem_seal_v2): every stamp is a
 * small colour print in a 76 x 76 window, its inks named by role so the
 * device tints them to the front's style.
 *
 * The European issues are drawn in their own modules with the shared kit
 * (kit.mjs) and every curated city's landmark plate is in engravings.mjs;
 * this file holds the study's prints and plates and assembles the registry.
 *
 * The same bytes ship to the site and to Android:
 *   node tools/postcard-stamps/generate.mjs
 * writes web/src/collage/postcardStampArt.json and
 * android/app/src/main/assets/postcard/stamp_art.json. A city that wears
 * generated artwork (postcardRasterManifest.json, tools/import_city_stamps.py)
 * ships its names there but not the drawings nobody would see; they stay here,
 * and come back by themselves when the city leaves the manifest.
 *
 * A layer is { d, fill?, stroke?, w?, o?, t? }: an SVG path, a role
 * (ink, accent, sky, dusk, sun, brick, sand, white) or #rrggbb colour, the
 * stroke width in the layer's own units, an opacity and an affine matrix
 * [a, b, c, d, e, f] applied to the path (stroke widths scale with it).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { europeBatch1 } from './europe-batch1.mjs'
import { europeExtra } from './europe-extra.mjs'
import { engravings } from './engravings.mjs'
import { world01 } from './world-01.mjs'
import { world02 } from './world-02.mjs'
import { world03 } from './world-03.mjs'
import { world04 } from './world-04.mjs'
import { world05 } from './world-05.mjs'
import { world06 } from './world-06.mjs'
import { world07 } from './world-07.mjs'
import { world08 } from './world-08.mjs'
import { world09 } from './world-09.mjs'
import { world10 } from './world-10.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const n = (v) => Math.round(v * 100) / 100
const repeat = (count, draw) => Array.from({ length: count }, (_, i) => draw(i)).join('')

// ---- layer helpers (mirror the study's solid / pen / disc) -----------------
const ink = 'ink', accent = 'accent', sky = 'sky', dusk = 'dusk', sun = 'sun', brick = 'brick', sand = 'sand', white = 'white'
const solid = (d, fill) => [{ d, fill }]
const pen = (d, stroke, w = 1) => [{ d, stroke, w }]
const circle = (x, y, r) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`
const disc = (x, y, r, fill = sun) => solid(circle(x, y, r), fill)
const group = (t, layers) => layers.map((layer) => ({ ...layer, t: layer.t ? multiply(t, layer.t) : t }))
const translate = (x, y) => [1, 0, 0, 1, x, y]
const scale = (sx, sy = sx) => [sx, 0, 0, sy, 0, 0]
function multiply(a, b) {
  return [
    a[0] * b[0] + a[2] * b[1], a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3], a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4], a[1] * b[4] + a[3] * b[5] + a[5],
  ].map(n)
}
const around = (cx, cy, s) => multiply(translate(cx, cy), multiply(scale(s), translate(-cx, -cy)))
const flat = (...parts) => parts.flat()

function skyPrint(x, y, r) {
  return flat(solid('M0 0H76V76H0Z', sky), disc(x, y, r), pen('M2 10H27M9 13H31M45 31H65M59 34H76', white, 0.8))
}
function water(y) {
  return flat(solid(`M0 ${y}H76V76H0Z`, accent), pen(`M2 ${y + 4}h19m11 1h16m5-2h10M10 ${y + 10}h16m17-1h23M22 ${y + 14}h12m4 0h19`, sky, 1))
}
function arch(x, y, w, h) {
  return `M${x} ${y}v${n(w / 2 - h)}a${w / 2} ${w / 2} 0 0 1 ${w} 0V${y}Z`
}
function stepHouse(x, y, w, color) {
  return flat(
    solid(`M${n(x)} 76V${y}h${n(w * 0.2)}v-4h${n(w * 0.2)}v-4h${n(w * 0.2)}v4h${n(w * 0.2)}v4h${n(w * 0.2)}V76Z`, color),
    solid(repeat(3, (i) => `M${n(x + w * 0.15)} ${y + 3 + i * 8}h${n(w * 0.2)}v5h-${n(w * 0.2)}Zm${n(w * 0.48)} 0h${n(w * 0.2)}v5h-${n(w * 0.2)}Z`), color === ink ? sand : ink),
  )
}
function onion(cx, y, r) {
  return `M${n(cx - r)} ${n(y)}Q${n(cx - r * 1.15)} ${n(y - r * 1.2)} ${n(cx)} ${n(y - r * 2.3)}Q${n(cx + r * 1.15)} ${n(y - r * 1.2)} ${n(cx + r)} ${n(y)}Z`
}

// ---- Rome (study) ------------------------------------------------------------
function arena() {
  const holes = repeat(3, (j) => repeat([10, 10, 7][j], (i) => arch(n(5.3 + 6.6 * i), 65 - 11 * j, 3.8, 8.5)))
  return flat(skyPrint(57, 16, 10), solid('M0 43 10 39 22 44 38 38 60 41 76 35V76H0Z', dusk),
    solid('M0 57H76V76H0Z', ink),
    solid('M2 67V21L42 17V23L51 25 53 36 62 38 66 44 72 45V67Z', ink),
    solid('M3 65V22L41 18V24L50 26 52 37 61 39 65 45 71 46V65Z', sand),
    solid('M41 18 42 23 51 25 53 36 62 38 66 44 71 45V65H41Z', brick),
    pen('M2 32 51 30M3 43H63M3 54H71M3 65H72', brick, 2), solid(holes, ink),
    pen('M3 32 50 30M4 43H62M4 54H71M2 66H72', white, 0.8),
    solid(repeat(6, (i) => `M${6 + 6 * i} ${n(25 - i * 0.55)}h2v3h-2Z`), ink),
    pen('M0 68H76M4 71H36M42 71H69', dusk, 0.8), pen('M8 16q2-2 4 0q2-2 4 0M19 11q1.5-1.6 3 0q1.5-1.6 3 0', ink, 0.85))
}
function pantheon() {
  return flat(skyPrint(16, 18, 9), solid('M0 57H76V76H0Z', accent),
    solid('M12 44V34Q38-2 64 34V51Z', ink), solid('M15 35Q38 2 61 35Z', dusk),
    pen('M24 33Q38 3 52 33M38 17V28', sand, 1),
    solid('M5 42 38 26 71 42V65H5Z', ink), solid('M5 42 38 27 71 42V45H5Z', sand),
    solid('M14 40 38 30 62 40Z', brick),
    solid(repeat(8, (i) => `M${8 + i * 8} 46h4v19h-4Z`), sand), pen('M5 44H71M4 65H72M1 68H75', white, 1.3), pen('M0 72H76', ink, 2))
}
function dome() {
  return flat(skyPrint(56, 21, 14), solid('M0 65V54L15 51 35 56 60 47 76 53V76H0Z', dusk),
    solid('M17 45Q18 20 34 18V12Q38 5 42 12V18Q58 20 59 45Z', accent),
    pen('M38 3V11M35 6H41M14 45H62', ink, 1.2), pen('M36 18Q24 29 24 45M37 18Q32 29 32 45M40 18Q51 29 51 45M39 18Q43 30 43 45', sand, 0.9),
    solid('M15 46H61V55L70 60V72H6V60L15 55Z', ink), solid('M6 60 38 49 70 60V62H6Z', sand),
    solid(repeat(9, (i) => `M${9 + i * 7} 63h2.5v9h-2.5Z`), white), pen('M4 72H72M1 75H75', brick, 1.8))
}

// ---- Nijmegen (study) --------------------------------------------------------
function bridge() {
  return flat(skyPrint(56, 19, 10), solid('M0 45 17 42 33 48 49 45 76 42V62H0Z', dusk),
    water(53), pen('M0 50H76M5 50Q39 -15 71 50', ink, 2.7),
    pen('M8 50Q39 -7 68 50', accent, 1.5),
    pen(repeat(14, (i) => `M${n(10 + i * 4.3)} ${n(50 - 114 * ((i + 1) / 15) * (1 - (i + 1) / 15))}V50`), ink, 0.9),
    solid('M3 50H9V59H3ZM67 50H73V59H67Z', ink), pen('M40 58H53M49 61H60M32 70H48', sun, 1.2))
}
function stevens() {
  return flat(skyPrint(18, 23, 11), solid('M0 56 22 37 32 43 50 37 76 54V76H0Z', accent),
    solid('M28 70V27H48V70ZM31 26V18H45V26Z', sand), solid('M42 28H48V64H42Z', brick),
    solid('M27 26H49V29H27ZM29 18Q34 16 35 11L38 4 41 11Q43 16 47 18ZM27 41H49V43H27Z', ink),
    solid(arch(35, 38, 5, 7) + arch(36, 25, 4, 6), ink), disc(37.5, 49, 4, ink), disc(37.5, 49, 2.6, white),
    stepHouse(0, 51, 16, brick), stepHouse(16, 61, 15, ink), stepHouse(47, 56, 16, sand), stepHouse(63, 47, 14, ink))
}
function chapel() {
  return flat(skyPrint(55, 20, 10), solid('M0 44Q14 38 28 45T76 43V76H0Z', dusk),
    solid('M0 66Q32 53 76 63V76H0Z', ink), solid('M12 63V37H64V63Z', brick),
    solid('M23 63V37H50V63Z', sand), solid('M8 38 34 20V14L38 7 42 14V20L68 38Z', ink),
    pen('M37 23 23 37M39 23 51 37', dusk, 1),
    solid(repeat(5, (i) => arch(15 + i * 10, 57, 5, 13)), ink), pen('M5 64H71M11 68H49', sand, 1))
}

// ---- Kyoto (study) -----------------------------------------------------------
function inari() {
  const gate = flat(
    solid('M5 18Q38 25 71 18V23Q38 30 5 23ZM6 32H70V36H6ZM14 23H20V76H14ZM56 23H62V76H56ZM36 24H40V33H36Z', '#c1452a'),
    solid('M1 13Q38 21 75 13L72 18Q38 26 4 18ZM13 68H21V76H13ZM55 68H63V76H55Z', ink),
    pen('M15 25V67M57 25V67M6 32H70', sun, 1))
  return flat(skyPrint(38, 28, 12), solid('M0 26 9 22 22 28 45 42 76 27V76H0Z', accent),
    solid('M6 76 35 46H41L70 76Z', sand), ...[0.36, 0.51, 0.73, 1].map((s) => group(around(38, 48, s), gate)))
}
function yasaka() {
  const tiers = Array.from({ length: 5 }, (_, i) => group(multiply(translate(36, 23 + 10 * i), scale(n(0.63 + 0.095 * i), 1)), flat(
    solid('M-16 0H16Q22 6 29 5L24 8H16V11H-16V8H-24L-29 5Q-21 6-16 0Z', ink),
    pen('M-29 5Q0 10 29 5M-11 9H-6M5 9H11', sun, 0.95))))
  return flat(solid('M0 0H76V76H0Z', accent), disc(53, 22, 14, sand),
    pen('M36 5V24M34 10H38M33 13H39M32 16H40M31 19H41', ink, 1.3),
    solid('M0 63 12 57 29 62 57 54 76 48V76H0Z', dusk), ...tiers,
    solid('M0 76V67L14 64 30 71 53 67 76 69V76Z', ink))
}
function pavilion() {
  const floors = Array.from({ length: 3 }, (_, i) => group(multiply(translate(38, 23 + 12 * i), scale(n(0.64 + i * 0.17), 1)), flat(
    solid('M-24 0H24V13H-24Z', sun), solid('M-19-6H19Q24 0 34 1L28 4H-28L-34 1Q-24 0-19-6Z', ink),
    pen('M-16 8H16', ink, 5), pen('M-10 5V11M0 5V11M10 5V11M-25 12H25', sand, 1.8))))
  return flat(skyPrint(55, 20, 11), solid('M0 42 22 32 46 41 76 33V76H0Z', dusk), water(60), ...floors,
    pen('M11 61H66M17 65H55M29 69H59M22 72H44', sun, 1.5))
}

// ---- Neutral prints for every other place (study) ----------------------------
function lake() {
  return flat(skyPrint(49, 31, 15),
    solid('M0 33 12 30 25 36 42 39 61 34 76 33V50H0Z', dusk), water(42),
    solid('M0 37Q8 38 14 42L30 45 0 46ZM76 37 61 40 56 43 76 43ZM0 70Q10 66 23 69L42 76H0Z', ink),
    pen('M38 43H59M41 46H55M46 49H58M40 52H51M47 55H55M44 59H51M47 63H53', sun, 1.3),
    pen('M7 20q3-3 6 0 3-3 6 0M19 14q2-2 4 0 2-2 4 0', ink, 1))
}
function cottage() {
  return flat(skyPrint(58, 18, 10), solid('M0 47 11 42 46 41 59 44 76 39V61H0Z', dusk),
    solid('M10 55V35L23 22 37 35V55Z', sand), solid('M37 35H61V55H37Z', brick),
    solid('M7 36 23 20H51L64 36H35L23 24 11 36ZM44 21V13H49V21ZM15 42H21V49H15ZM26 42H32V55H26ZM42 42H48V49H42ZM52 42H58V49H52Z', ink),
    pen('M17 44V48M44 44V48M54 44V48', sun, 1.5), solid('M0 54 28 53 60 54 76 50V60H0Z', ink),
    water(58), pen('M11 61H25M18 65H32M43 63H53M49 70H61', sand, 1))
}
function sails() {
  return flat(skyPrint(18, 21, 10), solid('M0 53 19 50 42 53 76 45V60H0Z', dusk), water(55),
    solid('M11 57H67L60 65H19Z', ink), solid('M37 16V54H17Z', brick),
    solid('M41 10Q58 27 64 54H41Z', white), pen('M39 9V57M14 59H65', ink, 1.1), pen('M21 63H58M26 69H50', sun, 1))
}
function river() {
  return flat(skyPrint(46, 27, 13), solid('M0 37Q18 32 43 40T76 34V76H0Z', dusk),
    solid('M0 45Q23 39 40 45T76 42V76H0Z', ink),
    solid('M20 43C98 47 8 54 40 58S77 60 76 67V76H4C-8 56 94 49 20 43Z', sky),
    pen('M25 67H48M31 70H73M38 52H51M52 62H65', sun, 1.3),
    pen('M4 23q4-3 7 0 3-3 7 0M14 17q2.5-2 5 0 2.5-2 5 0', ink, 1.1))
}

// ---- Paris -------------------------------------------------------------------
function eiffel() {
  return flat(skyPrint(57, 17, 10), solid('M0 58 14 54 30 58 52 53 76 57V76H0Z', dusk),
    solid('M22 72 31 44 34 26 37 6H39L42 26 45 44 54 72H47Q38 54 29 72Z', ink),
    solid('M29 42H47V46H29ZM32 24H44V27H32Z', ink),
    pen('M33 34H43M31 52 45 64M45 52 31 64M35 14H41', sand, 0.8),
    water(66), pen('M8 64H24M52 64H70', ink, 1.2))
}
function triomphe() {
  return flat(skyPrint(18, 20, 10), solid('M0 56 20 52 56 54 76 50V76H0Z', dusk),
    solid('M13 66V26H63V66H46V46Q38 34 30 46V66Z', sand), solid('M56 30H63V66H56Z', brick),
    solid('M11 21H65V29H11ZM15 31H61V34H15Z', ink),
    pen('M18 40H26M50 40H58M18 52H26M50 52H58', ink, 1), pen('M14 25H62', sun, 1),
    solid('M0 66H76V76H0Z', ink), pen('M4 70H30M40 72H72', sand, 1))
}
function seine() {
  return flat(skyPrint(60, 15, 9),
    solid('M20 44V22H30V44ZM46 44V22H56V44ZM30 30H46V44H30Z', dusk), pen('M38 30V10M35 16H41', dusk, 1.2),
    solid(arch(35, 40, 6, 7), sky),
    water(50), solid('M0 44H76V49H0Z', ink), solid('M10 49h4v9h-4ZM36 49h4v9h-4ZM62 49h4v9h-4Z', ink),
    pen('M14 54Q25 46 36 54M40 54Q51 46 62 54', ink, 1.6),
    pen('M6 44V37M22 44V37M54 44V37M70 44V37', ink, 0.9), disc(6, 36, 1.5, sun), disc(22, 36, 1.5, sun), disc(54, 36, 1.5, sun), disc(70, 36, 1.5, sun))
}

// ---- Kyiv --------------------------------------------------------------------
function lavra() {
  return flat(skyPrint(16, 16, 9), solid('M0 52Q20 44 40 50T76 46V76H0Z', dusk),
    solid('M14 70V44H62V70Z', sand), solid('M44 44H62V70H44Z', white),
    solid(onion(38, 40, 7) + onion(22, 44, 4.5) + onion(54, 44, 4.5), sun),
    solid('M31 40H45V44H31Z', sand),
    pen('M38 24V18M36 20H40M22 33V29M54 33V29', ink, 1),
    solid(repeat(5, (i) => arch(18 + i * 9, 62, 4, 9)), ink), solid('M0 70H76V76H0Z', ink))
}
function andrii() {
  return flat(skyPrint(58, 18, 10), solid('M0 60 26 50 50 52 76 46V76H0Z', dusk),
    solid('M18 64V40H58V64Z', sand), solid('M14 64H62V68H14Z', ink),
    solid(onion(38, 38, 8), accent), solid(onion(22, 40, 3.2) + onion(54, 40, 3.2), accent),
    solid('M33 38H43V40H33Z', ink), pen('M38 19V13M36 15H40', sun, 1.2),
    solid(arch(35, 64, 6, 12) + arch(23, 58, 4, 9) + arch(49, 58, 4, 9), ink),
    pen('M18 44H58', sun, 1), solid('M0 68H76V76H0Z', brick), pen('M4 72H30M40 72H72', sand, 1))
}
function dnipro() {
  return flat(solid('M0 0H76V76H0Z', sky), disc(56, 30, 12, sun), pen('M2 12H24M40 18H70', white, 0.8),
    solid('M0 44Q12 30 26 34T52 30 76 36V52H0Z', dusk),
    solid('M20 34V18H24V34Z', sand), solid(onion(22, 18, 2.5), sun),
    water(50), solid('M0 50H76V53H0Z', ink), solid('M12 53h3v6h-3ZM36 53h3v6h-3ZM60 53h3v6h-3Z', ink),
    pen('M44 62H60M48 66H66M30 70H44', sun, 1.2))
}

// ---- Tokyo -------------------------------------------------------------------
function tokyoTower() {
  return flat(skyPrint(18, 18, 9), solid('M0 60 16 56 26 58 52 55 76 58V76H0Z', dusk),
    solid('M24 72 33 42 36 20 37.5 6H38.5L40 20 43 42 52 72H46Q38 58 30 72Z', brick),
    solid('M28 56H48V59H28ZM31 42H45V46H31ZM34 26H42V29H34Z', white),
    pen('M30 66 46 66M33 50 43 50', white, 1), solid('M0 70H76V76H0Z', ink),
    solid('M2 70V60h8v10ZM60 70V56h7v14ZM67 70V62h8v8Z', ink))
}
function fuji() {
  return flat(solid('M0 0H76V76H0Z', sky), disc(58, 18, 9, '#c1452a'), pen('M2 12H26M8 16H30', white, 0.8),
    solid('M0 58 26 22H50L76 58Z', dusk), solid('M26 22H50L56 30 50 28 44 32 38 27 32 32 26 28 20 30Z', white),
    solid('M0 58H76V76H0Z', accent),
    solid('M4 64V52h6v12ZM12 64V46h5v18ZM20 64V54h7v10ZM50 64V48h6v16ZM58 64V54h5v10ZM65 64V44h6v20Z', ink),
    solid('M0 64H76V76H0Z', ink), pen('M8 69h16M36 71h28', sun, 1.2))
}
function kaminarimon() {
  return flat(skyPrint(60, 14, 8), solid('M8 30H68V76H8Z', '#c1452a'),
    solid('M2 22Q38 30 74 22L70 30H6ZM4 16H72L74 22H2Z', ink),
    solid('M22 34Q38 30 54 34Q58 50 54 64Q38 68 22 64Q18 50 22 34Z', brick),
    solid('M24 36H52V38H24ZM24 61H52V63H24Z', ink),
    pen('M24 44H52M23 50H53M24 56H52', sun, 0.9), pen('M33 44V58M38 42V60M43 44V58', ink, 1.1),
    solid('M30 64h16v4H30Z', ink), solid('M0 72H76V76H0Z', ink))
}

// ---- Lisbon ------------------------------------------------------------------
function electrico() {
  return flat(skyPrint(58, 16, 10), stepHouse(-3, 28, 20, sand), stepHouse(17, 22, 18, brick), stepHouse(52, 26, 24, sand),
    solid('M0 76V58L76 44V76Z', ink), pen('M0 70 76 56M0 74 76 60', sand, 1),
    group([1, -0.18, 0, 1, 0, -6], flat(
      solid('M14 64V44Q14 40 18 40H54Q58 40 58 44V64Z', sun), solid('M14 52H58V55H14Z', white),
      solid('M18 43h7v7h-7ZM28 43h7v7h-7ZM38 43h7v7h-7ZM48 43h7v7h-7Z', sky),
      pen('M36 40V30M30 30H42', ink, 1), disc(22, 65, 2.5, ink), disc(50, 65, 2.5, ink))))
}
function belem() {
  return flat(skyPrint(16, 18, 9), water(56),
    solid('M22 58V36H54V58ZM28 36V16H48V36Z', sand), solid('M46 16H48V58H46ZM50 36H54V58H50Z', brick),
    solid(repeat(5, (i) => `M${22 + i * 7} 33h4v3h-4Z`) + repeat(3, (i) => `M${28 + i * 8} 13h4v3h-4Z`), sand),
    solid(arch(33, 30, 10, 12) + arch(34, 54, 8, 10), ink), pen('M22 44H54M28 26H48', brick, 1),
    disc(25, 33, 1.8, accent), disc(51, 33, 1.8, accent), pen('M18 58H58', ink, 1.4))
}
function alfama() {
  const roof = (x, y, w) => `M${x} ${y + 6}L${x + w / 2} ${y}L${x + w} ${y + 6}Z`
  return flat(skyPrint(60, 15, 9), water(62),
    solid('M30 40V20H36V40ZM44 40V20H50V40ZM36 28H44V40H36Z', sand), pen('M33 20V16M47 20V16', ink, 1),
    solid('M2 62V44H20V62ZM18 62V50H36V62ZM34 62V46H54V62ZM52 62V52H74V62Z', white),
    solid(roof(1, 38, 20) + roof(17, 44, 20) + roof(33, 40, 22) + roof(51, 46, 24), brick),
    solid(repeat(4, (i) => `M${6 + i * 18} 54h3v4h-3Z`), accent), pen('M0 62H76', ink, 1.4))
}

// ---- Engravings (study plates, 200 x 140) ------------------------------------
function colosseum() {
  const tiers = [[120, 87, 9], [87, 57, 9], [57, 30, 7]]
  const edges = [11, 27, 46, 67, 89, 111, 132, 151, 167, 181]
  const rise = (x, y) => y + (120 - y) * 0.04 * (1 - ((x - 99) / 91) ** 2)
  const bands = tiers.map(([floor, roof, count]) => repeat(count, (i) => {
    const x = edges[i], w = edges[i + 1] - x, r = w * 0.348, m = x + w / 2
    const top = rise(m, roof) + 4, b = rise(m, floor)
    return `M${n(m - r)} ${n(b)}V${n(top + r)}a${n(r)} ${n(r)} 0 0 1 ${n(2 * r)} 0V${n(b)}`
  })).join('')
  return [
    { d: 'M10 120V10Q63 16 127 13V20L134 25 153 29V46L165 50 171 56H182V79L190 84V120Z', w: 1.75 },
    { d: 'M10 30Q75 37 153 32M10 57Q93 63 182 56M10 87Q97 90 190 87', w: 1.75 },
    { d: bands, w: 1.45 },
    { d: repeat(6, (i) => `M${18 + i * 19} ${n(rise(18 + i * 19, 17))}h5.3v6h-5.3Z`), w: 1.35 },
    { d: 'M2 127H198M32 133H168', w: 1.25 },
  ]
}
function waal() {
  const hangers = repeat(14, (i) => {
    const t = (i + 1) / 15
    return `M${n(72 + t * 115)} ${n(99 - 192 * t * (1 - t))}V99`
  })
  return [
    { d: 'M3 113 15 109 30 106 48 106 65 113V117H3M12 109V87L21 78 28 85M43 83 53 73 64 84V112', w: 1.75 },
    { d: 'M28 105V46H44V105M26 46H46M28 69H44M28 84H44M30 46V33H42V46M29 33Q34 30 34 24H38Q38 30 43 33ZM33 24V18Q36 11 39 18V24M36 15V3M34 7H38', w: 1.75 },
    { d: 'M34 63V54a2 2 0 0 1 4 0V63M34 104V93a2 2 0 0 1 4 0V104M21 98V91M52 96V88M58 96V88', w: 1.35 },
    { d: circle(36, 76.5, 3.6), w: 1.75 }, { d: 'M36 74.4V77H38', w: 1.1 },
    { d: 'M57 99H199M60 103H199M68 103V117H76V103M183 103V117H191V103', w: 1.75 },
    { d: 'M69 99Q129.5-12 190 99', w: 2.3 }, { d: 'M72 99Q129.5 3 187 99', w: 1.75 },
    { d: hangers, w: 1.2 },
    { d: 'M3 118H197M17 124H66M91 124H118M147 124H186M54 130H101M123 130H154M84 136H140', w: 1.3 },
  ]
}
function gates() {
  const pagoda = Array.from({ length: 5 }, (_, i) => {
    const y = 114 - i * 16.8, w = n(37 - i * 3.6), wall = n(w * 0.54)
    const t = translate(145, n(y))
    return [
      { d: `M-${wall} 0v-10M${wall} 0v-10M-${wall} -17Q-${n(w * 0.77)} -11 -${w} -12Q0 -5 ${w} -12Q${n(w * 0.77)} -11 ${wall} -17Z`, w: 1.75, t },
      { d: `M-${n(wall * 0.67)} -8V0M${n(wall * 0.67)} -8V0`, w: 1.15, t },
    ]
  }).flat()
  return [
    { d: 'M7 43Q60 54 113 43L109 49Q60 60 11 49ZM15 50V55Q60 65 105 55V50M16 68H104V73H16ZM57 60V68M63 60V68', w: 1.75 },
    { d: 'M27 57 26 68M34 58 33 68M26 73 22 119H30L33 73M93 57 94 68M86 58 87 68M94 73 98 119H90L87 73M22 111H30M90 111H98', w: 1.75 },
    ...pagoda,
    { d: 'M145 4V30M142 10H148M141 14H149M140 18H150M139 22H151M138 26H152', w: 1.75 },
    { d: 'M116 119V114H174V119M4 120H196M37 126H158M68 132H140', w: 1.4 },
  ]
}

// ---- Shared furniture --------------------------------------------------------
function perforations() {
  const run = (k, dx, dy) => repeat(k, () => `l${dx} ${dy}a2 2 0 0 0 ${4 * dx} ${4 * dy}l${dx} ${dy}`)
  return 'M0 0' + run(15, 1, 0) + run(18, 0, 1) + run(15, -1, 0) + run(18, 0, -1) + 'Z'
}
const screen = repeat(38, (i) => `M0 ${n(0.6 + 2 * i)}H76`)
const waves = repeat(5, (i) => `M85 ${26 + i * 12}q9 -5.8 18 0` + 't18 0'.repeat(9))

const names = (en, ru, uk) => ({ en, ru, uk })
const stamp = (motif, label, layers) => ({ motif, names: label, layers })
/** A city with its landmark plate (engravings.mjs) set before its stamps. */
const engraved = ({ stamps, ...city }) => ({ ...city, engraving: { width: 200, height: 140, layers: engravings[city.id] }, stamps })
const extra = (id) => engraved(europeExtra.find((city) => city.id === id))

/** Every drawing, also of the cities that now wear generated artwork. */
export const registry = {
  version: 1,
  stock: '#FAFAF8',
  text: '#2B3044',
  palettes: {
    blue: { ink: '#1d3962', accent: '#305d99', sky: '#c3d9ec', dusk: '#769dc1', sun: '#ecaa49', brick: '#cb754b', sand: '#f5ddaf', white: '#fff8e6' },
    coal: { ink: '#24272d', accent: '#505761', sky: '#dcddd8', dusk: '#8b9b9f', sun: '#dc7d4e', brick: '#b85a35', sand: '#f1d9b1', white: '#fff8e6' },
    wine: { ink: '#501e32', accent: '#842d47', sky: '#edcdd0', dusk: '#b87881', sun: '#eaa53c', brick: '#bb6344', sand: '#f9deb5', white: '#fff8e6' },
    ochre: { ink: '#583912', accent: '#8a5a18', sky: '#f4dfb8', dusk: '#cd9958', sun: '#dc683c', brick: '#b85432', sand: '#ffedc8', white: '#fff8e6' },
    sage: { ink: '#243f2e', accent: '#3d6a4e', sky: '#d3e4d4', dusk: '#8fae97', sun: '#e0a64a', brick: '#b8643f', sand: '#f2e2bb', white: '#fff8e6' },
  },
  frame: { width: 90, height: 108, window: [7, 7, 76, 76], edge: perforations(), screen },
  postmark: { width: 254, height: 98, waves },
  mark: {
    width: 200, height: 150,
    layers: [
      { d: 'M15,14H35V47C35,57 39,61 49,61H65V81H46C25,81 15,70 15,50V14Z', w: 0.94, t: [2, 0, 0, 2, 11, -18] },
      { d: 'M47,14H67C76,14 82,20 82,29V48H63V36C63,33 61,31 58,31H47V14Z', w: 0.94, t: [2, 0, 0, 2, 11, -18] },
    ],
  },
  cities: [
    {
      id: 'rome', names: names('Rome', 'Рим', 'Рим'), aliases: ['roma'], latin: 'ROMA', nation: 'ITALIA', value: '€1,30',
      engraving: { width: 200, height: 140, layers: colosseum() },
      stamps: [
        stamp('COLOSSEO', names('Colosseum', 'Колизей', 'Колізей'), arena()),
        stamp('PANTHEON', names('Pantheon', 'Пантеон', 'Пантеон'), pantheon()),
        stamp('SAN PIETRO', names('St Peter’s dome', 'Купол собора Святого Петра', 'Купол собору Святого Петра'), dome()),
      ],
    },
    {
      id: 'nijmegen', names: names('Nijmegen', 'Неймеген', 'Неймеген'), aliases: ['ниймеген', 'наймеген'], latin: 'NIJMEGEN', nation: 'NEDERLAND', value: '€1,50',
      engraving: { width: 200, height: 140, layers: waal() },
      stamps: [
        stamp('WAALBRUG', names('Waalbrug', 'Мост Ваалбрюг', 'Міст Ваалбрюг'), bridge()),
        stamp('STEVENSKERK', names('Stevenskerk', 'Стевенскерк', 'Стевенскерк'), stevens()),
        stamp('VALKHOF', names('Valkhof chapel', 'Часовня Валкхоф', 'Каплиця Валкгоф'), chapel()),
      ],
    },
    {
      id: 'kyoto', names: names('Kyoto', 'Киото', 'Кіото'), aliases: ['京都'], latin: 'KYOTO', nation: 'NIPPON', value: '¥110',
      engraving: { width: 200, height: 140, layers: gates() },
      stamps: [
        stamp('INARI', names('Fushimi Inari', 'Фусими Инари', 'Фусімі Інарі'), inari()),
        stamp('YASAKA', names('Yasaka pagoda', 'Пагода Ясака', 'Пагода Ясака'), yasaka()),
        stamp('KINKAKU-JI', names('Golden Pavilion', 'Золотой павильон', 'Золотий павільйон'), pavilion()),
      ],
    },
    {
      id: 'paris', names: names('Paris', 'Париж', 'Париж'), aliases: [], latin: 'PARIS', nation: 'FRANCE', value: '€1,39',
      engraving: { width: 200, height: 140, layers: engravings.paris },
      stamps: [
        stamp('TOUR EIFFEL', names('Eiffel Tower', 'Эйфелева башня', 'Ейфелева вежа'), eiffel()),
        stamp('ARC DE TRIOMPHE', names('Arc de Triomphe', 'Триумфальная арка', 'Тріумфальна арка'), triomphe()),
        stamp('LA SEINE', names('The Seine', 'Сена', 'Сена'), seine()),
      ],
    },
    // Amsterdam, redrawn on the second sheet (europe-extra.mjs).
    extra('amsterdam'),
    {
      id: 'kyiv', names: names('Kyiv', 'Киев', 'Київ'), aliases: ['kiev', 'kyiv', 'киев', 'київ'], latin: 'KYIV', nation: 'UKRAЇNA', value: '23,00',
      engraving: { width: 200, height: 140, layers: engravings.kyiv },
      stamps: [
        stamp('LAVRA', names('Lavra domes', 'Купола Лавры', 'Бані Лаври'), lavra()),
        stamp('ANDRIIVSKA', names('St Andrew’s Church', 'Андреевская церковь', 'Андріївська церква'), andrii()),
        stamp('DNIPRO', names('The Dnipro', 'Днепр', 'Дніпро'), dnipro()),
      ],
    },
    {
      id: 'tokyo', names: names('Tokyo', 'Токио', 'Токіо'), aliases: ['東京'], latin: 'TOKYO', nation: 'NIPPON', value: '¥110',
      engraving: { width: 200, height: 140, layers: engravings.tokyo },
      stamps: [
        stamp('TOKYO TOWER', names('Tokyo Tower', 'Токийская башня', 'Токійська вежа'), tokyoTower()),
        stamp('FUJI', names('Mount Fuji', 'Гора Фудзи', 'Гора Фудзі'), fuji()),
        stamp('KAMINARIMON', names('Kaminarimon gate', 'Ворота Каминаримон', 'Ворота Камінарімон'), kaminarimon()),
      ],
    },
    {
      id: 'lisbon', names: names('Lisbon', 'Лиссабон', 'Лісабон'), aliases: ['lisboa'], latin: 'LISBOA', nation: 'PORTUGAL', value: '€0,95',
      engraving: { width: 200, height: 140, layers: engravings.lisbon },
      stamps: [
        stamp('ELÉTRICO 28', names('Tram 28', 'Трамвай 28', 'Трамвай 28'), electrico()),
        stamp('BELÉM', names('Belém Tower', 'Башня Белен', 'Вежа Белен'), belem()),
        stamp('ALFAMA', names('Alfama roofs', 'Крыши Алфамы', 'Дахи Алфами'), alfama()),
      ],
    },
    // The first European issue (europe-batch1.mjs).
    ...europeBatch1.map(engraved),
    // The second sheet (europe-extra.mjs).
    ...europeExtra.filter((city) => city.id !== 'amsterdam').map(engraved),
    // The world sheets carry their plates inline (world-NN.mjs).
    ...world01, ...world02, ...world03, ...world04, ...world05,
    ...world06, ...world07, ...world08, ...world09, ...world10,
  ],
  neutral: [
    stamp('LAKE', names('Evening lake', 'Вечер на озере', 'Вечір на озері'), lake()),
    stamp('COTTAGE', names('House by the water', 'Дом у воды', 'Дім біля води'), cottage()),
    stamp('SAIL', names('Sail', 'Парус', 'Вітрило'), sails()),
    stamp('RIVER', names('River bend', 'Излучина реки', 'Вигин річки'), river()),
  ],
}

const seen = new Map()
for (const city of registry.cities) {
  if (!city.engraving?.layers?.length) throw new Error(`${city.id} has no engraving`)
  // Every typed spelling must lead to exactly one city.
  for (const key of [city.id, ...Object.values(city.names), ...city.aliases].map((k) => k.toLowerCase())) {
    const owner = seen.get(key)
    if (owner && owner !== city.id) throw new Error(`"${key}" names both ${owner} and ${city.id}`)
    seen.set(key, city.id)
  }
}

/** The registry as it ships: without the drawings that generated artwork replaces. */
export function shippedRegistry(manifest) {
  const generated = new Map(manifest.cities.map((city) => [city.slug, city]))
  return {
    ...registry,
    cities: registry.cities.map(({ engraving, stamps, ...city }) => {
      const art = generated.get(city.id)
      return { ...city, ...(art?.engraving ? {} : { engraving }), stamps: art?.stamps?.length ? [] : stamps }
    }),
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const shipped = shippedRegistry(JSON.parse(readFileSync(resolve(root, 'web/src/collage/postcardRasterManifest.json'), 'utf8')))
  const json = JSON.stringify(shipped) + '\n'
  for (const target of ['web/src/collage/postcardStampArt.json', 'android/app/src/main/assets/postcard/stamp_art.json']) {
    const file = resolve(root, target)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, json)
  }
  console.log(`postcard stamp art: ${shipped.cities.length} cities, ${shipped.cities.filter((c) => c.stamps.length).length} still drawn, ${shipped.neutral.length} neutral, ${json.length} bytes`)
}
