"""python3 -m unittest tools/test_pack_postcard_art.py

POSTCARD_ART_SAMPLES=<banana_stamps_assets> also packs the real pilot artwork.
"""
import contextlib
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path

from PIL import Image, ImageDraw

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pack_postcard_art as pack  # noqa: E402

SAMPLES = os.environ.get("POSTCARD_ART_SAMPLES")
NAVY, OCHRE, CREAM = (28, 53, 87), (215, 152, 62), (246, 240, 228)


def row(slug, **extra):
    return {"slug": slug, "stampLabel": slug.upper(), "stampPrice": "€1", "country": "Testland", **extra}


def linework(mode):
    image = Image.new(mode, (1024, 768), (255, 255, 255) if mode == "RGB" else (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    ink = NAVY if mode == "RGB" else (*NAVY, 255)
    draw.rectangle((300, 200, 700, 600), outline=ink, width=6)
    draw.line((250, 640, 750, 640), fill=ink, width=5)
    return image


class PackTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.source, self.android, self.web = (self.root / name for name in ("in", "android", "web"))
        for kind in ("stamps", "engravings"):
            (self.source / kind).mkdir(parents=True)

    def art(self, name, image):
        image.save(self.source / name)

    def stamp(self, name="testville.png", size=(768, 1024)):
        image = Image.new("RGB", size, CREAM)
        ImageDraw.Draw(image).rectangle((100, 300, 500, 900), fill=OCHRE, outline=NAVY, width=8)
        self.art(f"stamps/{name}", image)

    def run_pack(self, rows, *extra, write=True):
        (self.source / "cities.json").write_text(json.dumps(rows), "utf-8")
        out, err = io.StringIO(), io.StringIO()
        dirs = ["--android-dir", str(self.android), "--web-dir", str(self.web)] if write else []
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            code = pack.main(["--input", str(self.source), *dirs, *extra])
        return code, out.getvalue() + err.getvalue()

    def manifest(self):
        android = (self.android / "raster_manifest.json").read_bytes()
        self.assertEqual(android, (self.web / "src/collage/postcardRasterManifest.json").read_bytes())
        return {city["slug"]: city for city in json.loads(android)["cities"]}

    def files(self):
        return {str(p.relative_to(self.root)): p.read_bytes() for base in (self.android, self.web) for p in base.rglob("*") if p.is_file()}

    def assert_mask(self, path, plate):
        with Image.open(path) as image:
            self.assertEqual((image.format, image.mode, image.size), ("WEBP", "RGBA", (plate["width"], plate["height"])))
            self.assertLessEqual(image.width, pack.ENGRAVING_BOX[0])
            self.assertLessEqual(image.height, pack.ENGRAVING_BOX[1])
            self.assertEqual([band.getextrema() for band in image.split()[:3]], [(0, 0)] * 3)
            alpha = image.getchannel("A")
            for corner in ((0, 0), (image.width - 1, 0), (0, image.height - 1), (image.width - 1, image.height - 1)):
                self.assertEqual(alpha.getpixel(corner), 0)
            self.assertEqual(alpha.getextrema()[1], 255)
            # Trimmed: the linework reaches almost to every edge.
            left, top, right, bottom = alpha.getbbox()
            self.assertLess(max(left, top, image.width - right, image.height - bottom), 14)

    def test_both_engraving_kinds_become_the_same_mask(self):
        self.art("engravings/aaville.png", linework("RGB"))
        self.art("engravings/bbville.png", linework("RGBA"))
        self.assertEqual(self.run_pack([row("aaville"), row("bbville")])[0], 0)
        cities = self.manifest()
        masks = [self.android / f"raster/engravings/{slug}.webp" for slug in ("aaville", "bbville")]
        for slug, path in zip(("aaville", "bbville"), masks):
            self.assert_mask(path, cities[slug]["engraving"])
            self.assertNotIn("stamps", cities[slug])
        self.assertEqual(masks[0].read_bytes(), masks[1].read_bytes())

    def test_ink_strength_follows_luminance_and_alpha(self):
        image = Image.new("RGBA", (300, 100), (255, 255, 255, 255))
        for index, colour in enumerate(((140, 140, 140, 255), (191, 191, 191, 255), (0, 0, 0, 128))):
            image.paste(colour, (index * 100 + 20, 20, index * 100 + 80, 80))
        data, _ = pack.pack_engraving(image)
        alpha = Image.open(io.BytesIO(data)).getchannel("A")
        self.assertEqual(alpha.getpixel((30, 40)), 255)
        for x in (130, 230):
            self.assertAlmostEqual(alpha.getpixel((x, 40)), 128, delta=255 / 14 + 1)

    def test_stamps_are_three_by_four_whatever_the_source(self):
        self.stamp("aaville.png", (1600, 900))
        self.stamp("bbville.jpg", (768, 1400))
        self.assertEqual(self.run_pack([row("aaville"), row("bbville")])[0], 0)
        for slug in ("aaville", "bbville"):
            with Image.open(self.web / f"public/postcard-art/stamps/{slug}-1.webp") as image:
                self.assertEqual((image.format, image.mode, image.size), ("WEBP", "RGB", pack.STAMP_SIZE))

    def test_numbered_prints_keep_their_order(self):
        for n, size in enumerate(((768, 1024), (1600, 900), (768, 1400)), 1):
            self.stamp(f"aaville-{n}.png", size)
        self.assertEqual(self.run_pack([row("aaville")])[0], 0)
        self.assertEqual(self.manifest()["aaville"]["stamps"],
                         [pack.digest((self.android / f"raster/stamps/aaville-{n}.webp").read_bytes()) for n in (1, 2, 3)])
        (self.source / "stamps/aaville-2.png").unlink()
        self.assertIn("without gaps", self.run_pack([row("aaville")])[1])
        self.stamp("aaville.png")
        self.assertIn("both a single print", self.run_pack([row("aaville")])[1])

    def test_crop_leans_to_the_sky(self):
        image = Image.new("L", (300, 500))
        for y in range(500):
            image.paste(y // 2, (0, y, 300, y + 1))
        self.assertEqual(pack.cover_crop(image, 0.75).getpixel((0, 0)), 35 // 2)  # (500 - 400) * 0.35

    def test_repeat_is_identical_and_stale_art_goes(self):
        self.stamp("aaville.png")
        self.stamp("bbville.png")
        self.run_pack([row("bbville"), row("aaville", aliases=["Z", "A"])])
        first = self.files()
        self.run_pack([row("aaville", aliases=["A", "Z"]), row("bbville")])
        self.assertEqual(first, self.files())
        code, out = self.run_pack([row("aaville")])
        self.assertEqual(code, 0)
        self.assertIn("pruned 1", out)
        self.assertFalse((self.android / "raster/stamps/bbville-1.webp").exists())
        self.run_pack([])
        self.assertEqual(self.manifest(), {})
        self.assertEqual([name for name in self.files() if name.endswith(".webp")], [])

    def test_existing_city_keeps_its_id_and_new_one_gets_names(self):
        self.stamp("parismetro.png")
        self.stamp("testville.png")
        code, out = self.run_pack([row("parismetro", stampLabel="PARIS"), row("testville", names={"ru": "Тест"})])
        self.assertEqual(code, 0, out)
        cities = self.manifest()
        self.assertEqual(sorted(cities), ["paris", "testville"])
        self.assertNotIn("names", cities["paris"])
        self.assertEqual(cities["testville"]["names"], {"en": "Testville", "ru": "Тест", "uk": "Testville"})
        self.assertIn("without names.en/uk", out)

    def test_errors_write_nothing(self):
        self.stamp("aaville.png")
        cases = {
            "bad slug": [row("Bad Slug")],
            "is missing": [row("aaville"), row("bbville", hasEngraving=True)],
            "clashes": [row("aaville"), row("bbville", aliases=["AA ville"])],
            "several drawn cities": [row("aaville", aliases=["paris", "rome"])],
            "stampPrice": [row("aaville", stampPrice="")],
        }
        for message, rows in cases.items():
            with self.subTest(message):
                code, out = self.run_pack(rows)
                self.assertEqual(code, 1)
                self.assertIn(message, out)
                self.assertEqual(self.files(), {})
        Image.new("RGB", (400, 300), "white").save(self.source / "engravings/aaville.png")
        self.assertIn("no linework", self.run_pack([row("aaville")])[1])

    def test_dry_run_flags_and_cities_without_art(self):
        self.stamp("aaville.png")
        code, out = self.run_pack([row("aaville"), row("later"), row("ccville", hasStamp=False)], write=False)
        self.assertEqual((code, self.files()), (0, {}))
        self.assertIn("later: no artwork yet", out)
        self.assertIn("nothing written", out)

    def test_checked_in_manifests_agree(self):
        android = (pack.ANDROID_DIR / "raster_manifest.json").read_bytes()
        self.assertEqual(android, (pack.WEB_DIR / "src/collage/postcardRasterManifest.json").read_bytes())
        self.assertEqual(json.loads(android)["version"], pack.SCHEMA_VERSION)
        for city in json.loads(android)["cities"]:
            hashes = {f"stamps/{city['slug']}-{n}": value for n, value in enumerate(city.get("stamps", []), 1)}
            if "engraving" in city:
                hashes[f"engravings/{city['slug']}"] = city["engraving"]["hash"]
            for art in (pack.ANDROID_DIR / "raster", pack.WEB_DIR / "public/postcard-art"):
                for name, value in hashes.items():
                    self.assertEqual(pack.digest((art / f"{name}.webp").read_bytes()), value, name)

    @unittest.skipUnless(SAMPLES, "set POSTCARD_ART_SAMPLES to pack the real pilot artwork")
    def test_real_samples(self):
        samples = Path(SAMPLES)
        for name, sample in {
            "stamps/kyiv.jpg": "kyiv_v2_art.jpg", "stamps/amsterdam.jpg": "amsterdam_v2_art.jpg",
            "stamps/neworleans.png": "pilot12/stamps/neworleans.png",
            "engravings/kyoto.png": "kyoto_engraving.png", "engravings/paris.png": "pilot12/engravings/paris_arc.png",
        }.items():
            (self.source / name).write_bytes((samples / sample).read_bytes())
        code, out = self.run_pack([row(s) for s in ("kyiv", "amsterdam", "neworleans", "kyoto", "paris")])
        self.assertEqual(code, 0, out)
        print("\n" + out)
        cities = self.manifest()
        for slug in ("kyiv", "amsterdam", "neworleans"):
            path = self.android / f"raster/stamps/{slug}-1.webp"
            self.assertTrue(8 <= path.stat().st_size / 1024 <= 30, slug)
            with Image.open(path) as image:
                self.assertEqual(image.size, pack.STAMP_SIZE)
        for slug in ("kyoto", "paris"):
            path = self.android / f"raster/engravings/{slug}.webp"
            self.assertTrue(4 <= path.stat().st_size / 1024 <= 15, slug)
            self.assert_mask(path, cities[slug]["engraving"])


if __name__ == "__main__":
    unittest.main()
