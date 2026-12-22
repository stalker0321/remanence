import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { PlacePill } from '../src/collage/PlacePill'
import type { PostcardBackStamp } from '../src/collage/postcardBackStamp'
import type { Scene } from '../src/collage/prepare'

const scene = { paper: 0xfff6efe0, ink: 0xff2d3550, sound: 0xff59649b, soundInk: 0xffffffff, note: null, decor: [], art: null } as unknown as Scene
const LABEL = { en: 'place & date', ru: 'место и дата', uk: 'місце й дата' } as const
const pill = (stamp: PostcardBackStamp | null, lang: 'en' | 'ru' | 'uk' = 'ru') =>
  renderToStaticMarkup(createElement(PlacePill, { scene, stamp, lang, label: LABEL[lang], onClick: () => {} }))
const words = (html: string) => [...html.slice(html.indexOf('place-pill-line')).matchAll(/<span>([^<]*)<\/span>/g)].map((m) => m[1])

describe('place pill', () => {
  it('names the action, beside a stamp, until something is chosen', () => {
    for (const lang of ['en', 'ru', 'uk'] as const) {
      const out = pill(null, lang)
      expect(words(out)).toEqual([LABEL[lang].replace('&', '&amp;')])
      expect(out).toContain('data-motif=')
    }
  })

  it('keeps the place and the date as two words, so the date can take its own line', () => {
    const out = pill({ cityId: 'kamianets-podilskyi', place: null, dateIso: '2026-05-09', variant: 0 })
    expect(words(out)).toEqual(['Каменец-Подольский', '09.05.2026'])
    expect(out).toContain('aria-label="место и дата: Каменец-Подольский · 09.05.2026"')
  })

  it('shows a date alone, and a place alone, without a dot', () => {
    expect(words(pill({ cityId: null, place: null, dateIso: '2026-05-09', variant: 0 }))).toEqual(['09.05.2026'])
    expect(words(pill({ cityId: null, place: 'Дача у озера', dateIso: null, variant: 0 }))).toEqual(['Дача у озера'])
  })
})
