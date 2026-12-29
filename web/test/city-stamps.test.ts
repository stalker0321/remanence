import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { EMPTY_BACK_STAMP, encodeBackStamp, parseBackStamp } from '../src/collage/postcardBackStamp'
import { CITIES, backFace, cityById, cityOf, matchCity, nextVariant, searchCities, variantCount } from '../src/collage/postcardStamps'
import { countryGrammar } from '../src/collage/stylePicker'

/** The shipped postage against `protocol/fixtures/city-stamps-v1.json`; Android `CityStampsTest` reads the same file. */
const FIXTURE = JSON.parse(readFileSync(resolve(import.meta.dirname, '../../protocol/fixtures/city-stamps-v1.json'), 'utf8')) as {
  prints: Record<string, number>
  drawn: string[]
  spellings: Record<string, string[]>
  variants: [string, number, number][]
  countries: Record<string, string[]>
  noCountry: string[]
  unknown: string[]
}
const at = (cityId: string, variant = 0) => ({ ...EMPTY_BACK_STAMP, cityId, variant })

describe('the 308 cities with generated stamps', () => {
  it('are all here with their prints and an engraving, beside the cities still drawn', () => {
    expect(Object.keys(FIXTURE.prints)).toHaveLength(308)
    expect(Object.values(FIXTURE.prints).reduce((sum, count) => sum + count, 0)).toBe(630)
    expect(new Set(CITIES.map((city) => city.id))).toEqual(new Set([...Object.keys(FIXTURE.prints), ...FIXTURE.drawn]))
    for (const [id, count] of Object.entries(FIXTURE.prints)) {
      expect(cityById(id)!.raster!.stamps, id).toHaveLength(count)
      expect(variantCount(at(id)), id).toBe(count)
      expect(backFace(at(id), 'en', null), id).toMatchObject({ rasterStamp: { price: expect.stringMatching(/\d/) }, rasterPlate: { file: { width: expect.any(Number) } }, plateLoading: false })
    }
    for (const id of FIXTURE.drawn) {
      expect(cityById(id), id).toMatchObject({ engraved: true, stamps: { length: 3 } })
      expect(cityById(id)!.raster, id).toBeUndefined()
    }
  })

  it('answer to every one of their spellings, and to no other city\'s', () => {
    for (const [id, spellings] of Object.entries(FIXTURE.spellings)) for (const spelling of spellings) expect(matchCity(spelling)?.id, spelling).toBe(id)
    for (const city of CITIES) {
      for (const name of [city.id, city.latin, ...city.aliases, ...Object.values(city.names)]) expect(matchCity(name)?.id, name).toBe(city.id)
      expect(searchCities(city.names.ru).map((found) => found.id), city.names.ru).toContain(city.id)
    }
    for (const place of FIXTURE.unknown) {
      expect(matchCity(place), place).toBeNull()
      expect(backFace({ ...EMPTY_BACK_STAMP, place }, 'en', null), place).toMatchObject({ city: null, rasterStamp: null, rasterPlate: null, engraving: null, place, count: 4 })
    }
  })

  it('print the file the sealed variant names, the same on both platforms', () => {
    for (const [id, variant, file] of FIXTURE.variants) {
      const opened = parseBackStamp(encodeBackStamp(at(id, variant))!)
      expect(backFace(opened, 'en', null).rasterStamp?.url, `${id} ${variant}`).toMatch(new RegExp(`/postcard-art/stamps/${id}-${file}\\.webp\\?v=[0-9a-f]{10}$`))
    }
    let stamp = at('kyiv')
    const seen = [0, 1, 2, 3].map(() => { const { variant } = stamp; stamp = { ...stamp, variant: nextVariant(stamp) }; return variant })
    expect(seen).toEqual([0, 1, 2, 0])
  })

  it('bring their country\'s layout', () => {
    for (const [grammar, ids] of Object.entries(FIXTURE.countries)) for (const id of ids) expect(countryGrammar(cityOf(at(id))?.nation), id).toBe(grammar)
    for (const id of FIXTURE.noCountry) expect(countryGrammar(cityOf(at(id))!.nation), id).toBeNull()
  })
})
