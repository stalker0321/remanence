# Generated city artwork on the back

A city can wear a generated stamp and a generated engraving instead of the drawn
SVG ones. `tools/pack_postcard_art.py` turns the originals into small WebP files
and one manifest, for Android and the web. The checked-in manifest is empty, so
every city is still drawn.

## Import a batch

```
batch/
  cities.json
  stamps/<slug>.png|jpg|jpeg|webp       full-bleed 3:4 picture, no frame, no text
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
| Stamps, 360 x 480 | `raster/stamps/` | `public/postcard-art/stamps/` |
| Engravings, up to 640 x 480 | `raster/engravings/` | `public/postcard-art/engravings/` |

The pilot samples pack to 16-28 KB a stamp and 6-16 KB an engraving. An engraving
is black with the ink in its alpha, so a client tints it with one draw.

## How a card uses it

- The frame, footer, notches and colours are drawn by the client: `RasterArt.kt`
  and `rasterArt.ts` keep the same numbers. The blue palette is the artwork's own.
- A generated stamp replaces all of its city's drawn prints, also on cards already
  sent, and a tap no longer cycles it.
- Stamp and engraving fall back separately: drawn SVG, else the neutral print and
  the Remanence mark. So does a file that is missing or cannot be fetched.
- A place typed before its city was added gets the artwork too, and keeps its words.
- The web fetches a file when its back is first shown; nothing is precached.

## Before the first batch goes live

Production Caddy serves listed paths only, and `/postcard-art/*` is not one of
them: until it is added, the site quietly shows the SVG art. The address changes
with the content (`?v=<hash>`), so new art is never hidden by an old cache:

```
@postcardArt path /postcard-art/*
handle @postcardArt {
	root * /var/www/remanence/current
	header {
		Cache-Control "public, max-age=604800"
		X-Content-Type-Options "nosniff"
	}
	file_server
}
```

Then check with `curl -I https://remanence.to/postcard-art/stamps/<slug>.webp`.

## Tests

```
python3 -m unittest tools/test_pack_postcard_art.py     # POSTCARD_ART_SAMPLES=<dir> adds the pilot artwork
cd web && npx vitest run test/raster-art.test.ts
cd android && ./gradlew :app:testDebugUnitTest --tests '*RasterArtTest'
```
