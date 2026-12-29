// Writes src/collage/postcardStampIndex.json from src/collage/postcardStampArt.json:
//   node tools/stamp-index.mjs
// Run it whenever the stamp art is regenerated; test/postcard-back-stamp.test.ts
// fails while the two disagree.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/**
 * The postage registry (`postcardStampArt.json`, byte for byte Android's
 * `stamp_art.json`) is mostly drawing: the colour prints and landmark plates
 * of the cities without generated artwork. Searching, matching and labelling a city need none
 * of that, so the bundle carries only this index; the drawing is a separate
 * asset fetched when a city's back is first shown (postcardStamps.ts
 * `loadStampArt`). The four neutral prints, the frame, the postmark and the
 * mark are small and stay whole, so a back without a city never waits.
 */
export function stampIndexOf(art) {
  const { cities, ...rest } = art
  return {
    ...rest,
    cities: cities.map(({ engraving, stamps, ...city }) => ({
      ...city,
      engraved: engraving !== undefined,
      stamps: stamps.map(({ layers: _layers, ...stamp }) => stamp),
    })),
  }
}

export function stampIndexText(artText) {
  return `${JSON.stringify(stampIndexOf(JSON.parse(artText)))}\n`
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const art = fileURLToPath(new URL('../src/collage/postcardStampArt.json', import.meta.url))
  const index = fileURLToPath(new URL('../src/collage/postcardStampIndex.json', import.meta.url))
  writeFileSync(index, stampIndexText(readFileSync(art, 'utf8')))
}
