import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeAll, describe, expect, it } from 'vitest'
import artJson from '../src/collage/postcardStampArt.json'
import {
  CardBack, NATION_EM, NATION_WIDTH, STAMP_FOOTER, footerWidths, isFlipSwipe, nationSize, stampFooter, stampTitleSize, startsSwipe,
  swipeFlipHandlers, type BackCopy,
} from '../src/collage/CardBack'
import type { Scene } from '../src/collage/prepare'
import type { PostcardBackStamp } from '../src/collage/postcardBackStamp'
import { CITIES, installStampArt, stampArt } from '../src/collage/postcardStamps'

const argb = (rgb: number) => (0xff000000 | rgb) >>> 0

/** A dark navy front whose sender line reads "From @anna". */
function scene(): Scene {
  return {
    canvasWidth: 360, canvasHeight: 640, styleId: 'press', grammarId: 'g1',
    paper: argb(0x1d2840), ink: argb(0xf4f2ec), sound: argb(0x2e5c9a), soundInk: argb(0xffffff),
    photos: [], note: null, music: null, artwork: null, decor: [],
    provenance: [{
      kind: 'sender', text: 'From @anna', region: { x: 0, y: 0, width: 100, height: 20 }, family: 'StudySans',
      size: 14, weight: 400, italic: false, line: 18, color: argb(0xf4f2ec), tracking: 0, orientation: 'horizontal', align: 'left',
    }],
  } as Scene
}

const copy: BackCopy = { title: 'оборот открытки', from: 'от', stamp: (name, index, count) => `марка «${name}», ${index} из ${count}`, postmark: 'Изменить место и дату' }

function render(letter: string | null, stamp: PostcardBackStamp | null, taps = false, selfAddressed = false): string {
  return renderToStaticMarkup(createElement(CardBack, {
    scene: scene(), letter, stamp, lang: 'ru', copy, selfAddressed,
    ...(taps ? { onStampTap: () => {}, onPostmarkTap: () => {} } : {}),
  }))
}

/** What is written on each ruled line, top to bottom; '' for an empty one. */
function lines(html: string): string[] {
  return [...html.matchAll(/<p class="card-back-line"[^>]*>(.*?)<\/p>/g)].map((match) => match[1]!.replace(/<[^>]*>/g, ''))
}

// Runs first: the module has not been handed the drawing yet, as in a browser before the fetch lands.
describe('the back while the city drawing is on its way', () => {
  it('prints names, postmark and an empty stamp window; no plate and never the V4 mark in its place', () => {
    expect(stampArt()).toBeNull()
    const html = render('Привет из Арнема.', { cityId: 'arnhem', place: null, dateIso: '2026-06-13', variant: 0 })
    expect(html).toContain('data-art="loading"')
    expect(html).toContain('data-plate="arnhem"')
    expect(html).not.toContain('card-back-plate')
    expect(html).toContain('data-motif="EUSEBIUSKERK"')
    expect(html).toContain('ARNHEM')
    expect(html).toContain('NEDERLAND')
    expect(html).toContain('13.06.2026')
    expect(html).toContain('Привет из Арнема.')
  })

  it('a back without a city needs no drawing: the neutral print and the V4 mark at once', () => {
    const html = render(null, { cityId: null, place: 'Bemmel', dateIso: '2026-08-18', variant: 0 })
    expect(html).not.toContain('data-art="loading"')
    expect(html).toContain('card-back-mark')
    expect(html).toContain('data-motif="LAKE"')
  })
})

describe('a look at the stamp of an opened card', () => {
  const arnhem = { cityId: 'arnhem', place: null, dateIso: '2026-06-13', variant: 0 }
  const reader = (open: boolean) => renderToStaticMarkup(createElement(CardBack, {
    scene: scene(), letter: null, stamp: arnhem, lang: 'ru', copy, closeUp: { open, onChange: () => {} },
  }))
  beforeAll(() => { installStampArt(artJson) })

  it('is a plain stamp until it is tapped, then the same print once more, large', () => {
    expect(reader(false)).toMatch(/<button[^>]*class="card-back-stamp"[^>]*aria-expanded="false"/)
    expect(reader(false)).not.toContain('card-back-closeup')
    const up = reader(true)
    expect(up).toMatch(/<button[^>]*class="card-back-closeup"[^>]*data-open="true"/)
    expect(up).toMatch(/class="card-back-stamp"[^>]*data-away="true"/)
    // No words, no icon: the stamp alone says nothing new.
    expect(up.match(/ARNHEM/g)!.length).toBeGreaterThan(reader(false).match(/ARNHEM/g)!.length)
  })

  it('does not exist while a card is being made: there a tap changes the print', () => {
    const making = render(null, arnhem, true)
    expect(making).not.toContain('aria-expanded')
    expect(making).not.toContain('card-back-closeup')
    expect(render(null, arnhem)).toMatch(/<div class="card-back-stamp" role="img"/)
  })
})

describe('the white back of the card', () => {
  beforeAll(() => { installStampArt(artJson) })

  it('a card to oneself has no sender line, letter or not', () => {
    for (const letter of [null, 'Привет из Арнема.']) {
      const html = render(letter, null, false, true)
      expect(html).not.toContain('card-back-sender')
      expect(html).not.toContain('на память')
      expect(html).not.toContain('@anna')
      expect(html).not.toContain('>от<')
    }
  })

  it('always rules four lines and writes one thing on each, with no gap where the sender is missing', () => {
    const arnhem = { cityId: 'arnhem', place: null, dateIso: '2026-06-13', variant: 0 }
    expect(lines(render(null, arnhem, false, true))).toEqual(['Арнем', '13.06.2026', '', ''])
    expect(lines(render(null, { ...arnhem, cityId: null }))).toEqual(['от @anna', '13.06.2026', '', ''])
    expect(lines(render(null, { ...arnhem, dateIso: null }))).toEqual(['от @anna', 'Арнем', '', ''])
    expect(lines(render(null, null, false, true))).toEqual(['', '', '', ''])
    expect(lines(render('Привет.', arnhem))).toEqual([])
  })

  it('with a letter: white stock, stamp and postmark header, the whole text and a quiet sender line', () => {
    const html = render('Дорогая мама,\nпишу из Арнема.', { cityId: 'arnhem', place: null, dateIso: '2026-06-13', variant: 0 })
    expect(html).toContain('data-layout="letter"')
    expect(html).toContain('background:#FAFAF8')
    expect(html).toContain('color:#2B3044')
    expect(html).toContain('class="card-back-text"')
    expect(html).toContain('Дорогая мама,\nпишу из Арнема.')
    expect(html).toMatch(/class="card-back-sender"><small[^>]*>от<\/small> <span>@anna<\/span>/)
    expect(html).toContain('data-motif="EUSEBIUSKERK"')
    expect(html).toContain('ARNHEM')
    expect(html).toContain('13.06.2026')
    // The letter keeps the paper calm: no plate under the text.
    // Every back carries its plate, letter or not (owner, 13 December 2026).
    expect(html).toContain('card-back-plate')
    expect(html).toContain('data-tone="0.08"')
    // Never the front's dark paper, never a printed "front/back" label on the card.
    expect(html).not.toContain('rgba(29, 40, 64')
    expect(html).not.toMatch(/лицевая|оборот<|the front/)
  })

  it('without a letter (Composition A): the sender and place upright over the city engraving', () => {
    const html = render(null, { cityId: 'moscow', place: null, dateIso: '2026-10-19', variant: 2 })
    expect(html).toContain('data-layout="composition-a"')
    expect(html).toContain('data-plate="moscow"')
    expect(html).toContain('card-back-engraving')
    expect(html).toContain('data-tone="0.08"')
    expect(html).toContain('data-motif="MOSKVA-REKA"')
    expect(html).toContain('<span>@anna</span>')
    expect(lines(html)).toEqual(['от @anna', 'Москва', '19.10.2026', ''])
    expect(html).toContain('ROSSIYA')
    // Echo of the navy front: the blue palette's accent tints the postmark.
    expect(html).toContain('color:#305d99')
  })

  it('Bemmel falls back to V4: the large quiet Remanence mark with no city or date on the watermark', () => {
    const html = render(null, { cityId: null, place: 'Bemmel', dateIso: '2026-08-18', variant: 0 })
    expect(html).toContain('data-plate="remanence"')
    const mark = /<svg class="card-back-plate card-back-mark"[^]*?<\/svg>/.exec(html)?.[0] ?? ''
    expect(mark).toContain('data-tone="0.072"')
    expect(mark).toContain('M15,14H35V47C35,57 39,61 49,61H65V81H46C25,81 15,70 15,50V14Z')
    expect(mark).toContain('M47,14H67C76,14 82,20 82,29V48H63V36C63,33 61,31 58,31H47V14Z')
    expect(mark).not.toContain('<text')
    expect(mark).not.toMatch(/BEMMEL|Bemmel|2026/)
    expect(html).toContain('data-motif="LAKE"')
    // The place and date appear once on the paper and once on the postmark.
    expect(lines(html)).toEqual(['от @anna', 'Bemmel', '18.08.2026', ''])
    expect(html).toContain('BEMMEL')
  })

  it('an older card without a stamp still opens on the plain white back with the V4 mark', () => {
    const html = render(null, null)
    expect(html).toContain('data-plate="remanence"')
    expect(html).toContain('REMANENCE')
    expect(html).toContain('<span>@anna</span>')
    expect(lines(html)).toEqual(['от @anna', '', '', ''])
  })

  it('in the creator the stamp and the postmark are the two taps; for the receiver they are print', () => {
    const creator = render(null, { cityId: 'arnhem', place: null, dateIso: '2026-06-13', variant: 1 }, true)
    expect(creator).toMatch(/<button type="button" class="card-back-stamp" aria-label="марка «Водяная мельница в парке Сонсбек», 2 из 3"/)
    expect(creator).toMatch(/<button type="button" class="card-back-post" aria-label="Изменить место и дату"/)
    const receiver = render(null, { cityId: 'arnhem', place: null, dateIso: '2026-06-13', variant: 1 })
    expect(receiver).not.toContain('<button')
    expect(receiver).toContain('role="img" aria-label="марка «Водяная мельница в парке Сонсбек», 2 из 3"')
  })
})

describe('swiping the card over', () => {
  it('a clearly sideways swipe of 48 px or more turns the card, either way; short or vertical ones do not', () => {
    expect(isFlipSwipe(-60, 5)).toBe(true)
    expect(isFlipSwipe(80, -20)).toBe(true)
    expect(isFlipSwipe(40, 0)).toBe(false)
    expect(isFlipSwipe(60, 50)).toBe(false)
    let flips = 0
    const handlers = swipeFlipHandlers({ current: null }, () => { flips++ })
    handlers.onPointerDown({ clientX: 200, clientY: 300, pointerId: 1 })
    handlers.onPointerUp({ clientX: 100, clientY: 310, pointerId: 1 })
    handlers.onPointerDown({ clientX: 200, clientY: 300, pointerId: 1 })
    handlers.onPointerUp({ clientX: 205, clientY: 100, pointerId: 1 })
    expect(flips).toBe(1)
  })

  it('keeps the press across a re-render: the start lives in the ref, not in the handlers', () => {
    let flips = 0
    const start = { current: null }
    // Each render used to build fresh handlers with start = null; a re-render mid-swipe lost the press.
    swipeFlipHandlers(start, () => { flips++ }).onPointerDown({ clientX: 300, clientY: 200, pointerId: 7, pointerType: 'touch' })
    swipeFlipHandlers(start, () => { flips++ }).onPointerUp({ clientX: 180, clientY: 205, pointerId: 7, pointerType: 'touch' })
    expect(flips).toBe(1)
    expect(start.current).toBeNull()
  })

  it('a mouse drag in the letter selects text and never turns the card; touch there still swipes', () => {
    const inLetter = { closest: (selector: string) => (selector === '.card-back-text' ? {} : null) }
    const elsewhere = { closest: () => null }
    expect(startsSwipe({ clientX: 0, clientY: 0, pointerId: 1, pointerType: 'mouse', target: inLetter as unknown as EventTarget })).toBe(false)
    expect(startsSwipe({ clientX: 0, clientY: 0, pointerId: 1, pointerType: 'mouse', target: elsewhere as unknown as EventTarget })).toBe(true)
    expect(startsSwipe({ clientX: 0, clientY: 0, pointerId: 1, pointerType: 'touch', target: inLetter as unknown as EventTarget })).toBe(true)
    expect(startsSwipe({ clientX: 0, clientY: 0, pointerId: 1, pointerType: 'pen', target: inLetter as unknown as EventTarget })).toBe(true)
    let flips = 0
    const handlers = swipeFlipHandlers({ current: null }, () => { flips++ })
    handlers.onPointerDown({ clientX: 300, clientY: 200, pointerId: 1, pointerType: 'mouse', target: inLetter as unknown as EventTarget })
    handlers.onPointerUp({ clientX: 100, clientY: 200, pointerId: 1, pointerType: 'mouse' })
    expect(flips).toBe(0)
    handlers.onPointerDown({ clientX: 300, clientY: 200, pointerId: 2, pointerType: 'touch', target: inLetter as unknown as EventTarget })
    handlers.onPointerUp({ clientX: 100, clientY: 200, pointerId: 2, pointerType: 'touch' })
    expect(flips).toBe(1)
  })

  it('a mouse drag that ends with text selected is a selection, not a flip', () => {
    const globals = globalThis as { window?: unknown }
    const before = globals.window
    globals.window = { getSelection: () => ({ toString: () => 'из Арнема' }) }
    try {
      let flips = 0
      const handlers = swipeFlipHandlers({ current: null }, () => { flips++ })
      handlers.onPointerDown({ clientX: 300, clientY: 200, pointerId: 1, pointerType: 'mouse', target: null })
      handlers.onPointerUp({ clientX: 100, clientY: 200, pointerId: 1, pointerType: 'mouse' })
      expect(flips).toBe(0)
    } finally {
      globals.window = before
    }
  })
})

describe('the postmark nation and the stamp footer fit their space', () => {
  const nationWidth = (nation: string) => {
    const { size, tracking } = nationSize(nation)
    return [...nation].length * (size * NATION_EM + tracking)
  }

  it('sets short nations at 8.6 / 1.2 and shrinks long ones smoothly inside the inner ring', () => {
    expect(nationSize('ITALIA')).toEqual({ size: 8.6, tracking: 1.2 })
    expect(nationSize('NIPPON')).toEqual({ size: 8.6, tracking: 1.2 })
    const long = ['UNITED KINGDOM', 'MAGYARORSZÁG', 'DEUTSCHLAND', 'PRATHET THAI', 'ÖSTERREICH', 'LUXEMBOURG', 'SAKARTVELO', 'AL MAGHRIB', 'NEDERLAND']
    for (const nation of long) expect(nationWidth(nation), nation).toBeLessThanOrEqual(NATION_WIDTH)
    const kingdom = nationSize('UNITED KINGDOM')
    expect(kingdom.tracking).toBe(0.45)
    expect(kingdom.size).toBeGreaterThanOrEqual(4.5)
    expect(kingdom.size).toBeLessThan(5)
    expect(NATION_EM).toBe(0.72)
    // Longer names never get larger type or looser tracking.
    let last = nationSize('ABCDEF')
    for (let length = 7; length <= 16; length++) {
      const next = nationSize('A'.repeat(length))
      expect(next.size).toBeLessThanOrEqual(last.size)
      expect(next.tracking).toBeLessThanOrEqual(last.tracking)
      last = next
    }
    for (const city of CITIES) expect(nationWidth(city.nation), city.nation).toBeLessThanOrEqual(NATION_WIDTH)
  })

  it('sizes the stamp name with its value so the pair never collides', () => {
    const pairs: Array<[string, string]> = [
      ['ZÜRICH', 'Fr. 1.20'], ['WARSZAWA', '4,90 zł'], ['KAMIANETS-PODILSKYI', '23,00'], ['RIO DE JANEIRO', 'R$4,50'],
      ['CIUDAD DE MÉXICO', '$18'], ['BUENOS AIRES', '$1500'], ['MONTPELLIER', '€1,39'], ['REMANENCE', '2026'],
      ...CITIES.map((city): [string, string] => [city.latin, city.value]),
    ]
    for (const [title, value] of pairs) {
      const sizes = stampFooter(title, value)
      const widths = footerWidths(title, value, sizes)
      expect(widths.title + widths.value + 3, `${title} ${value}`).toBeLessThanOrEqual(STAMP_FOOTER + 1e-9)
      expect(sizes.titleSize, title).toBeGreaterThanOrEqual(3.6)
      expect(sizes.titleSize, title).toBeLessThanOrEqual(stampTitleSize(title))
    }
    // Pairs that always fit keep their step and full tracking.
    expect(stampFooter('ROMA', '€1,25')).toEqual({ titleSize: 9.5, titleTracking: 0.6, valueSize: 8.5 })
    // ZÜRICH gives way to its long value: tighter tracking, and the value is set a little smaller.
    expect(stampFooter('ZÜRICH', 'Fr. 1.20')).toEqual({ titleSize: 9.5, titleTracking: 0.3, valueSize: 6.5 })
    // The longest name shrinks below its own step and takes the smallest value size.
    const kamianets = stampFooter('KAMIANETS-PODILSKYI', '23,00')
    expect(kamianets.valueSize).toBe(6)
    expect(kamianets.titleTracking).toBe(0.3)
  })
})

describe('stamp title size', () => {
  it('steps down for short names and shrinks with long ones, like Android', () => {
    expect(stampTitleSize('ROMA')).toBe(9.5)
    expect(stampTitleSize('REMANENCE')).toBe(6.8)
    expect(stampTitleSize('MONTPELLIER')).toBe(5.8)
    expect(stampTitleSize('PALMA DE MALLORCA')).toBe(3.8)
    expect(stampTitleSize('KAMIANETS-PODILSKYI')).toBe(3.6)
  })
})
