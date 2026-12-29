# Generated city artwork on the back

308 cities wear generated stamps (630, two to four each) and a generated engraving
instead of the drawn SVG ones. `tools/pack_postcard_art.py` turns the originals
into small WebP files and one manifest, for Android and the web. Twelve cities
without generated art are still drawn.

## Import the founder's pack

```
python3 tools/import_city_stamps.py --pack hold_5_prod            # check and report only
python3 tools/import_city_stamps.py --pack hold_5_prod --apply    # about three minutes
```

The pack is `manifest.json` and `<Country>/<city>/stamp_N.png`, `engraving.png`
(612 MB, outside the repository). The script maps each city to the registry, adds
the postmark country and price, and takes the English and Ukrainian names and the
spellings of new cities from `tools/city-stamps/new-cities.tsv`. A city we already
postmark keeps its Latin name (KÖLN, not COLOGNE), so its stamp and postmark agree.
It then rewrites `stamp_art.json` without the drawings nobody would see.
`protocol/fixtures/city-stamps-v1.json` lists what both clients must find.

## Import any other batch

```
batch/
  cities.json
  stamps/<slug>.png|jpg|jpeg|webp       full-bleed 3:4 picture, no frame, no text
  stamps/<slug>-1.png ... <slug>-4.png  or several, in the order a tap shows them
  engravings/<slug>.png|jpg|jpeg|webp   dark lines on white or on transparency, about 4:3
```

```json
[{ "slug": "new-orleans", "stampLabel": "NEW ORLEANS", "stampPrice": "68¢", "country": "USA",
   "aliases": ["nola"], "names": { "en": "New Orleans", "ru": "Новый Орлеан", "uk": "Новий Орлеан" } }]
```

```
python3 tools/pack_postcard_art.py --input batch            # check and report only
python3 tools/pack_postcard_art.py --input batch --apply    # write into android/ and web/
```

- Needs Python 3 and Pillow with WebP. Originals stay out of the repository.
- **A run replaces the whole set.** Keep every city in the batch directory; packed
  files whose city is gone are deleted. An empty list turns the feature off.
- Any error stops the run before anything is written.
- The slug is sealed into cards (`city_id`): lower-case Latin letters, digits and
  hyphens, 2 to 32 characters. Never rename one that has shipped.
- So is the number of the print (`variant`, 0 to 3): never reorder prints that have
  shipped. A variant past the end wraps round.
- A city that is already drawn is recognised by any spelling and keeps its id:
  `parismetro` labelled `PARIS` is packed as `paris`. The note in the report says so.
  Its names and postmark country stay as they are; the label and price are yours.
- A new city needs `names` in all three languages; the report lists the missing ones.
- `hasStamp` / `hasEngraving` are optional: `true` makes a missing file an error,
  `false` ignores a file that is there. A city may have only one of the two.
- `--android-dir` and `--web-dir` write to another place, for a trial.

Colours: indigo ink `28,53,87`, slate `100,138,174`, ochre `215,152,62`, cream
paper `246,243,232`. The clients map these four to the card's palette by
lightness and warmth, so other hues will not survive on most cards.

## What is written

| | Android `app/src/main/assets/postcard/` | Web |
|---|---|---|
| Manifest | `raster_manifest.json` | `src/collage/postcardRasterManifest.json` (same bytes) |
| Stamps, 288 x 384, `<slug>-<n>.webp` | `raster/stamps/` | `public/postcard-art/stamps/` |
| Engravings, up to 480 x 360, `<slug>.webp` | `raster/engravings/` | `public/postcard-art/engravings/` |

The whole set is 13.9 MB: about 19 KB a stamp and 4 KB an engraving. An engraving
is black with the ink in its alpha, so a client tints it with one draw.

## How a card uses it

- The frame, footer, notches and colours are drawn by the client: `RasterArt.kt`
  and `rasterArt.ts` keep the same numbers. The blue palette is the artwork's own.
- Generated stamps replace all of their city's drawn prints, also on cards already
  sent. A tap in the creator shows the next one; the sealed `variant` alone picks
  the file, so Android and the web always print the same stamp.
- The engraving is printed at 12% of ink (`RASTER_PLATE_TONE`), as on the approved preview.
- Stamp and engraving fall back separately: drawn SVG, else the neutral print and
  the Remanence mark. So does a file that is missing or cannot be fetched.
- A place typed before its city was added gets the artwork too, and keeps its words.
- The web fetches a file when its back is first shown; nothing is precached.

## Serving

Production Caddy serves listed paths only; `/postcard-art/*` is in its `@static`
list, with `Cache-Control: no-store`. The address changes with the content
(`?v=<hash>`), so a rule of its own with `public, max-age=604800` would be safe and
would save repeat downloads. Check with
`curl -I https://remanence.to/postcard-art/stamps/rome-1.webp`.

## Tests

```
python3 -m unittest tools/test_pack_postcard_art.py     # POSTCARD_ART_SAMPLES=<dir> adds the pilot artwork
cd web && npx vitest run test/raster-art.test.ts test/city-stamps.test.ts
cd android && ./gradlew :app:testDebugUnitTest --tests '*RasterArtTest' --tests '*CityStampsTest'
```
