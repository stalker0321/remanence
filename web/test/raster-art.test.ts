import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import artJson from '../src/collage/postcardStampArt.json'
import manifestJson from '../src/collage/postcardRasterManifest.json'
import { CardBack } from '../src/collage/CardBack'
import { PlacePill } from '../src/collage/PlacePill'
import type { Scene } from '../src/collage/prepare'
import type { PostcardBackStamp } from '../src/collage/postcardBackStamp'
import {
  CITIES, STAMP_INDEX, backFace, installRasterManifest, installStampArt, matchCity, paletteOf, searchCities,
} from '../src/collage/postcardStamps'
import {
  Lru, NATIVE_PALETTE, RASTER_STAMP, coverCrop, drawFramedStamp, drawTintedMask, loadRasterImage, parseRasterManifest, rasterFooter,
  rasterImage, rasterPalette, recolorPixels, stampBucket,
} from '../src/collage/rasterArt'

const STAMP = { width: 360, height: 480, hash: 'aaaa' }
const PLATE = { width: 600, height: 400, hash: 'bbbb' }
const MANIFEST = {
  version: 1,
  cities: [
    { slug: 'paris', stampLabel: 'PARIS', stampPrice: '€1,99', country: 'FRANCE', aliases: ['Lutetia'], stamp: STAMP, engraving: PLATE },
    { slug: 'rome', stampLabel: 'ROMA', stampPrice: '€1,30', country: 'ITALIA', aliases: [], engraving: PLATE },
    { slug: 'kyoto', stampLabel: 'KYOTO', stampPrice: '¥120', country: 'NIPPON', aliases: [], stamp: STAMP },
    { slug: 'new-orleans', stampLabel: 'NEW ORLEANS', stampPrice: '68¢', country: 'USA', aliases: ['NOLA'],
      names: { en: 'New Orleans', ru: 'Новый Орлеан', uk: 'Новий Орлеан' }, stamp: STAMP },
  ],
}
const at = (cityId: string | null, place: string | null = null, variant = 0): PostcardBackStamp => ({ cityId, place, dateIso: '2026-06-14', variant })
const scene = {
  canvasWidth: 360, canvasHeight: 640, paper: 0xfff6efe0, ink: 0xff2d3550, sound: 0xff59649b, soundInk: 0xffffffff,
  photos: [], note: null, music: null, artwork: null, decor: [], provenance: [], art: null,
} as unknown as Scene
const copy = { title: 'back', from: 'from', stamp: (name: string, index: number, count: number) => `${name} ${index}/${count}` }
const back = (stamp: PostcardBackStamp) =>
  renderToStaticMarkup(createElement(CardBack, { scene, letter: null, stamp, lang: 'en', copy, onStampTap: () => {} }))

beforeAll(() => { installStampArt(artJson) })
afterEach(() => { installRasterManifest(manifestJson) })

describe('the raster manifest', () => {
  it('ships as Android ships it, and every city in it has its files', () => {
    const android = resolve(import.meta.dirname, '../../android/app/src/main/assets/postcard/raster_manifest.json')
    if (existsSync(android)) expect(JSON.parse(readFileSync(android, 'utf8'))).toEqual(manifestJson)
    for (const city of parseRasterManifest(manifestJson)) {
      if (city.stamp) expect(existsSync(resolve(import.meta.dirname, `../public/postcard-art/stamps/${city.slug}.webp`))).toBe(true)
      if (city.engraving) expect(existsSync(resolve(import.meta.dirname, `../public/postcard-art/engravings/${city.slug}.webp`))).toBe(true)
    }
  })

  it('an unknown schema or no manifest leaves the drawn cities alone', () => {
    for (const manifest of [null, {}, { version: 2, cities: MANIFEST.cities }, { version: 1, cities: [] }]) {
      installRasterManifest(manifest)
      expect(CITIES).toEqual(STAMP_INDEX.cities)
    }
  })

  it('finds a city by slug, label, alias and any language, spaces and hyphens aside', () => {
    installRasterManifest(MANIFEST)
    for (const query of ['new-orleans', 'New Orleans', 'neworleans', 'nola', 'новый орлеан']) expect(matchCity(query)?.id, query).toBe('new-orleans')
    expect(matchCity('lutetia')?.id).toBe('paris')
    expect(matchCity('Париж')?.id).toBe('paris')
    expect(matchCity('New')).toBeNull()
    expect(searchCities('orlea').map((city) => city.id)).toEqual(['new-orleans'])
    expect(CITIES.length).toBe(STAMP_INDEX.cities.length + 1)
  })

  it('gives each part its artwork and draws the rest', () => {
    installRasterManifest(MANIFEST)
    const paris = backFace(at('paris', null, 2), 'en')
    expect(paris).toMatchObject({ rasterStamp: { url: '/postcard-art/stamps/paris.webp?v=aaaa', label: 'PARIS', price: '€1,99' }, variant: 0, count: 1, engraving: null, plateLoading: false })
    expect(paris.rasterPlate?.url).toBe('/postcard-art/engravings/paris.webp?v=bbbb')
    const rome = backFace(at('rome', null, 1), 'en')
    expect(rome).toMatchObject({ rasterStamp: null, variant: 1, art: { motif: 'PANTHEON' } })
    expect(rome.rasterPlate).not.toBeNull()
    const kyoto = backFace(at('kyoto'), 'en')
    expect(kyoto.rasterPlate).toBeNull()
    expect(kyoto.engraving).not.toBeNull()
    expect(backFace(at('new-orleans'), 'ru')).toMatchObject({ place: 'Новый Орлеан', inscription: 'NEW ORLEANS', nation: 'USA', engraving: null, plateLoading: false })
  })

  it('a place sealed in the sender\'s own words finds the artwork and keeps the words', () => {
    expect(backFace(at(null, 'Nola'), 'en').city).toBeNull()
    installRasterManifest(MANIFEST)
    expect(backFace(at(null, 'Nola'), 'en')).toMatchObject({ place: 'Nola', inscription: 'NOLA', rasterStamp: { label: 'NEW ORLEANS' } })
    expect(backFace(at(null, 'Our dacha'), 'en')).toMatchObject({ city: null, rasterStamp: null, rasterPlate: null })
  })

  it('missing files fall back to the drawn stamp and plate, or to the neutral print and the mark', () => {
    const plain = backFace(at('paris', null, 2), 'en')
    installRasterManifest(MANIFEST)
    const paris = backFace(at('paris', null, 2), 'en', undefined, { stamp: true, plate: true })
    for (const key of ['art', 'layers', 'variant', 'count', 'engraving', 'stampTitle', 'stampValue', 'stampLine', 'rasterStamp', 'rasterPlate'] as const)
      expect(paris[key], key).toEqual(plain[key])
    const orleans = backFace(at('new-orleans'), 'en', undefined, { stamp: true })
    expect(orleans.layers?.length).toBeGreaterThan(0)
    expect(orleans).toMatchObject({ count: 4, stampTitle: 'NEW ORLEANS' })
  })
})

describe('the back and the place pill', () => {
  it('print canvases for a city with artwork and the same SVG as before for any other', () => {
    const before = { venice: back(at('venice')), none: back(at(null, 'Bemmel')) }
    installRasterManifest(MANIFEST)
    expect(back(at('venice'))).toBe(before.venice)
    expect(back(at(null, 'Bemmel'))).toBe(before.none)
    const html = back(at('paris'))
    expect(html).toMatch(/<canvas class="raster-stamp"[^>]*data-raster="PARIS"/)
    expect(html).toMatch(/<canvas class="card-back-plate card-back-raster" width="600" height="400" style="opacity:0.08"/)
    expect(html).toContain('data-plate="paris"')
    expect(html).not.toContain('data-motif')
    expect(html).not.toContain('<button')  // one print: nothing to tap through
    expect(back(at('rome'))).toMatch(/card-back-raster[\s\S]*<button[\s\S]*data-motif="COLOSSEO"/)
    const pill = (stamp: PostcardBackStamp) => renderToStaticMarkup(createElement(PlacePill, { scene, stamp, lang: 'en', label: 'place', onClick: () => {} }))
    expect(pill(at('paris'))).toContain('data-raster="PARIS"')
    expect(pill(at('rome'))).toContain('data-motif="COLOSSEO"')
  })
})

describe('colour', () => {
  // Computed by the approved preview's own recolorImageData; Android RasterArtTest holds the same table.
  const WINE = { recolor: true, ink: [80, 30, 50], mid: [184, 120, 129], warm: [234, 165, 60], paper: [245, 238, 229] } as const
  const VECTORS = [[[28,53,87],[95,43,62]],[[100,138,174],[196,142,148]],[[215,152,62],[214,151,55]],[[246,243,232],[245,238,229]],[[255,255,255],[245,238,229]],[[0,0,0],[80,30,50]],[[180,150,120],[213,150,55]],[[120,100,60],[199,140,51]],[[94,94,94],[109,55,72]],[[150,150,150],[202,155,158]],[[230,200,150],[227,160,58]],[[60,40,10],[93,41,60]]] as const

  it('maps the four paints as the approved preview does', () => {
    for (const [from, to] of VECTORS) {
      const data = Uint8ClampedArray.from([...from, 255])
      recolorPixels(data, WINE)
      expect([...data], String(from)).toEqual([...to, 255])
    }
  })

  it('leaves transparent pixels and the artwork\'s own palette alone', () => {
    const clear = Uint8ClampedArray.from([1, 2, 3, 0])
    recolorPixels(clear, WINE)
    expect([...clear]).toEqual([1, 2, 3, 0])
    const native = Uint8ClampedArray.from([9, 99, 199, 255])
    recolorPixels(native, rasterPalette('blue', paletteOf('blue')))
    expect([...native]).toEqual([9, 99, 199, 255])
  })

  it('takes the paints from the card\'s palette', () => {
    expect(rasterPalette('blue', paletteOf('blue'))).toBe(NATIVE_PALETTE)
    expect(rasterPalette('wine', paletteOf('wine'))).toEqual({ ink: [80, 30, 50], mid: [184, 120, 129], warm: [234, 165, 60], paper: [245, 238, 229], recolor: true })
  })
})

/** Records what a drawing asks of the canvas; every character is 0.7 em wide. */
function recorder() {
  const calls: Array<{ name: string; args: unknown[]; op: string; fill: string; font: string }> = []
  const state: Record<string, unknown> = { globalCompositeOperation: 'source-over', fillStyle: '', font: '' }
  const ctx = new Proxy(state, {
    get: (target, key: string) => key === 'measureText'
      ? (text: string) => ({ width: [...text].length * 0.7 * Number(/(\d+(?:\.\d+)?)px/.exec(String(target.font))![1]) })
      : key in target ? target[key] : (...args: unknown[]) => {
        calls.push({ name: key, args, op: String(target.globalCompositeOperation), fill: String(target.fillStyle), font: String(target.font) })
      },
  })
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls, named: (name: string) => calls.filter((call) => call.name === name) }
}

describe('the framed stamp', () => {
  it('scales the 600 x 800 stamp, letters its footer and cuts every notch last', () => {
    const { ctx, calls, named } = recorder()
    drawFramedStamp(ctx, 288, { source: {} as CanvasImageSource, width: 360, height: 480 }, { label: 'KYIV', price: '₴20' }, NATIVE_PALETTE)
    expect(named('scale')[0]!.args).toEqual([0.48, 0.48])
    expect(named('drawImage')[0]!.args.slice(5)).toEqual([56, 56, 488, 600])
    expect(named('strokeRect').map((call) => call.args)).toEqual([[46, 46, 508, 708], [56, 56, 488, 688]])
    expect(named('fillText').map((call) => call.args[0])).toEqual(['KYIV', '₴20'])
    const cuts = named('arc')
    expect(cuts).toHaveLength(2 * (RASTER_STAMP.columns - 1) + 2 * (RASTER_STAMP.rows - 1))
    expect(cuts.every((call) => call.op === 'destination-out')).toBe(true)
    expect(calls.findIndex((call) => call.name === 'arc')).toBeGreaterThan(calls.map((call) => call.name).lastIndexOf('fillText'))
  })

  it('stands with an empty window until the picture lands', () => {
    const { ctx, named } = recorder()
    drawFramedStamp(ctx, 96, null, { label: 'KYIV', price: '₴20' }, NATIVE_PALETTE)
    expect(named('drawImage')).toEqual([])
    expect(named('fillText')).toHaveLength(2)
  })

  it('shrinks long names into the room the price leaves, whatever the length', () => {
    expect(rasterFooter('KYIV', 2.6, 1.5)).toEqual({ label: 48, price: 44 })
    expect(rasterFooter('AMSTERDAM', 6.6, 2.1).label).toBe(38)
    expect(rasterFooter('NEW ORLEANS', 7.7, 1.5).label).toBe(31)
    for (const [label, price] of [['KAMIANETS-PODILSKYI', '23,00'], ['SAN CRISTÓBAL DE LAS CASAS', 'MX$ 15.00'], ['X'.repeat(48), '€1,30']] as const) {
      const [labelWidth, priceWidth] = [[...label].length * 0.75, [...price].length * 0.55]
      const sizes = rasterFooter(label, labelWidth, priceWidth)
      expect(sizes.label * labelWidth + sizes.price * priceWidth, label).toBeLessThanOrEqual(446.001)
      expect(sizes.label).toBeGreaterThan(0)
    }
  })

  it('covers the window with a slight lean to the sky', () => {
    const crop = coverCrop(360, 480)
    expect(crop).toMatchObject({ x: 0, width: 360 })
    expect(crop.width / crop.height).toBeCloseTo(488 / 600)
    expect(crop.y).toBeCloseTo((480 - crop.height) * 0.35)
    expect(coverCrop(1000, 480).x).toBeGreaterThan(0)
  })

  it('shares prints between nearby sizes and forgets the oldest', () => {
    expect([10, 96, 97, 264, 9999].map(stampBucket)).toEqual([96, 96, 192, 288, 576])
    const cache = new Lru<number>(2)
    cache.set('a', 1); cache.set('b', 2); cache.get('a'); cache.set('c', 3)
    expect([cache.get('a'), cache.get('b'), cache.get('c')]).toEqual([1, undefined, 3])
  })
})

describe('the engraving and its loading', () => {
  it('tints the mask in one pass', () => {
    const { ctx, calls } = recorder()
    drawTintedMask(ctx, {} as CanvasImageSource, 640, 480, '#501e32')
    expect(calls.map((call) => [call.name, call.op])).toEqual([['clearRect', 'source-over'], ['drawImage', 'source-over'], ['fillRect', 'source-in']])
    expect(calls[2]!.fill).toBe('#501e32')
  })

  it('reports a missing file, and tries it again for the next back', async () => {
    const image = (ok: boolean) => ({ src: '', decode: () => ok ? Promise.resolve() : Promise.reject(new Error('404')) }) as unknown as HTMLImageElement
    expect(rasterImage('/x.webp').status).toBe('loading')
    await loadRasterImage('/x.webp', () => image(false))
    expect(rasterImage('/x.webp').status).toBe('failed')
    await loadRasterImage('/x.webp', () => image(true))
    expect(rasterImage('/x.webp').status).toBe('ready')
  })
})
