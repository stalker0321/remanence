import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { CardBack, stampTitleSize, type BackCopy } from '../src/collage/CardBack'
import type { Scene } from '../src/collage/prepare'
import type { PostcardBackStamp } from '../src/collage/postcardBackStamp'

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

const copy: BackCopy = { title: 'оборот открытки', from: 'от', self: 'себе на память', stamp: (name, index, count) => `марка «${name}», ${index} из ${count}`, postmark: 'Изменить место и дату' }

function render(letter: string | null, stamp: PostcardBackStamp | null, taps = false, selfAddressed = false): string {
  return renderToStaticMarkup(createElement(CardBack, {
    scene: scene(), letter, stamp, lang: 'ru', copy, selfAddressed,
    ...(taps ? { onStampTap: () => {}, onPostmarkTap: () => {} } : {}),
  }))
}

describe('the white back of the card', () => {
  it('a card to oneself reads "to myself" in the sender\'s place, letter or not', () => {
    for (const letter of [null, 'Привет из Рима.']) {
      const html = render(letter, null, false, true)
      expect(html).toContain('<span>себе на память</span>')
      expect(html).not.toContain('@anna')
      expect(html).not.toContain('>от<')
    }
  })

  it('with a letter: white stock, stamp and postmark header, the whole text and a quiet sender line', () => {
    const html = render('Дорогая мама,\nпишу из Рима.', { cityId: 'rome', place: null, dateIso: '2026-06-13', variant: 0 })
    expect(html).toContain('data-layout="letter"')
    expect(html).toContain('background:#FAFAF8')
    expect(html).toContain('color:#2B3044')
    expect(html).toContain('class="card-back-text"')
    expect(html).toContain('Дорогая мама,\nпишу из Рима.')
    expect(html).toMatch(/class="card-back-sender"><small[^>]*>от<\/small> <span>@anna<\/span>/)
    expect(html).toContain('data-motif="COLOSSEO"')
    expect(html).toContain('ROMA')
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
    const html = render(null, { cityId: 'kyoto', place: null, dateIso: '2026-10-19', variant: 2 })
    expect(html).toContain('data-layout="composition-a"')
    expect(html).toContain('data-plate="kyoto"')
    expect(html).toContain('card-back-engraving')
    expect(html).toContain('data-tone="0.08"')
    expect(html).toContain('data-motif="KINKAKU-JI"')
    expect(html).toContain('<span>@anna</span>')
    expect(html).toContain('<span>Киото · 19.10.2026</span>')
    expect(html).toContain('NIPPON')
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
    expect(html).toContain('<span>Bemmel · 18.08.2026</span>')
    expect(html).toContain('BEMMEL')
  })

  it('an older card without a stamp still opens on the plain white back with the V4 mark', () => {
    const html = render(null, null)
    expect(html).toContain('data-plate="remanence"')
    expect(html).toContain('REMANENCE')
    expect(html).toContain('<span>@anna</span>')
    expect(html).not.toContain('card-back-where')
  })

  it('in the creator the stamp and the postmark are the two taps; for the receiver they are print', () => {
    const creator = render(null, { cityId: 'rome', place: null, dateIso: '2026-06-13', variant: 1 }, true)
    expect(creator).toMatch(/<button type="button" class="card-back-stamp" aria-label="марка «Пантеон», 2 из 3"/)
    expect(creator).toMatch(/<button type="button" class="card-back-post" aria-label="Изменить место и дату"/)
    const receiver = render(null, { cityId: 'rome', place: null, dateIso: '2026-06-13', variant: 1 })
    expect(receiver).not.toContain('<button')
    expect(receiver).toContain('role="img" aria-label="марка «Пантеон», 2 из 3"')
  })
})

describe('swiping the card over', () => {
  it('a clearly sideways swipe of 48 px or more turns the card, either way; short or vertical ones do not', async () => {
    const { isFlipSwipe, swipeFlip } = await import('../src/collage/CardBack')
    expect(isFlipSwipe(-60, 5)).toBe(true)
    expect(isFlipSwipe(80, -20)).toBe(true)
    expect(isFlipSwipe(40, 0)).toBe(false)
    expect(isFlipSwipe(60, 50)).toBe(false)
    let flips = 0
    const handlers = swipeFlip(() => { flips++ })
    handlers.onPointerDown({ clientX: 200, clientY: 300, pointerId: 1 })
    handlers.onPointerUp({ clientX: 100, clientY: 310, pointerId: 1 })
    handlers.onPointerDown({ clientX: 200, clientY: 300, pointerId: 1 })
    handlers.onPointerUp({ clientX: 205, clientY: 100, pointerId: 1 })
    expect(flips).toBe(1)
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
