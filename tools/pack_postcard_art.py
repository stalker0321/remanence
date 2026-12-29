#!/usr/bin/env python3
"""Packs generated city artwork for the white back of the card (docs/postcard-raster-art.md).

    python3 tools/pack_postcard_art.py --input DIR            # check and report, write nothing
    python3 tools/pack_postcard_art.py --input DIR --apply    # write into this repo's android/ and web/

DIR holds cities.json, stamps/<slug>.* (or <slug>-1.* to <slug>-4.*, the prints a
tap cycles through) and engravings/<slug>.*. tools/import_city_stamps.py makes
such a DIR from the founder's art pack. A run replaces
the whole raster set: packed files whose city is gone are deleted. Everything
is read and checked before the first byte is written.
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import re
import sys
import unicodedata
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass, field
from pathlib import Path

from PIL import Image, ImageMath, ImageOps, features

REPO = Path(__file__).resolve().parent.parent
REGISTRY = REPO / "web/src/collage/postcardStampIndex.json"
ANDROID_DIR = REPO / "android/app/src/main/assets/postcard"
WEB_DIR = REPO / "web"

SCHEMA_VERSION = 2
# A stamp is a quarter of the card: its picture is about 220 px wide on a 1080 px phone, 290 on a 1440 px one.
STAMP_SIZE = (288, 384)
STAMP_QUALITY = 82
STAMPS_MAX = 4  # the wire's variant is 0..3
ENGRAVING_BOX = (480, 360)
ENGRAVING_PAD = 10
ENGRAVING_LEVELS = 8
CROP_BIAS = 0.35  # towards the sky: a landmark's top matters more than its pavement
EXTENSIONS = (".png", ".jpg", ".jpeg", ".webp")
# The wire's city_id (PostcardBackStamp): a slug outside it could never be sealed.
SLUG = re.compile(r"^[a-z][a-z0-9-]{1,31}$")
LANGS = ("en", "ru", "uk")


class PackError(Exception):
    """Something in the input directory has to be fixed first."""


@dataclass
class City:
    slug: str
    entry: dict
    stamps: list[bytes] = field(default_factory=list)
    engraving: bytes | None = None


def match_key(value: str) -> str:
    """'New Orleans', 'new-orleans' and 'neworleans' are one place; both clients use the same rule."""
    plain = "".join(c for c in unicodedata.normalize("NFKD", value) if not unicodedata.category(c).startswith("M"))
    return "".join(c for c in plain.lower() if unicodedata.category(c)[0] in "LN")


def cover_crop(image: Image.Image, ratio: float, bias: float = CROP_BIAS) -> Image.Image:
    width, height = image.size
    if width / height > ratio:
        crop = round(height * ratio)
        left = (width - crop) // 2
        return image.crop((left, 0, left + crop, height))
    crop = round(width / ratio)
    top = round((height - crop) * bias)
    return image.crop((0, top, width, top + crop))


def webp(image: Image.Image, **options) -> bytes:
    out = io.BytesIO()
    image.save(out, "WEBP", method=6, **options)
    return out.getvalue()


def pack_stamp(source: Image.Image) -> bytes:
    image = ImageOps.exif_transpose(source).convert("RGBA")
    paper = Image.new("RGBA", image.size, (246, 243, 232, 255))
    image = Image.alpha_composite(paper, image).convert("RGB")
    image = cover_crop(image, STAMP_SIZE[0] / STAMP_SIZE[1]).resize(STAMP_SIZE, Image.Resampling.LANCZOS)
    # Sharp YUV keeps the ink lines' colour from bleeding, which the clients' recolouring would amplify.
    return webp(image, quality=STAMP_QUALITY, use_sharp_yuv=True)


def pack_engraving(source: Image.Image) -> tuple[bytes, tuple[int, int]]:
    image = ImageOps.exif_transpose(source).convert("RGBA")
    red, green, blue, alpha = image.split()
    # inkStrength = clamp((242 - lum) / (242 - 140), 0, 1) * alpha, as the approved preview draws it.
    ink = ImageMath.lambda_eval(
        lambda a: a["convert"](
            a["min"](a["max"]((242 - (0.299 * a["r"] + 0.587 * a["g"] + 0.114 * a["b"])) / 102.0, 0.0), 1.0) * a["a"] + 0.5, "L"),
        r=red.convert("F"), g=green.convert("F"), b=blue.convert("F"), a=alpha.convert("F"))
    ink = ink.point(lambda value: 0 if value < 0.03 * 255 else value)  # paper grain is not ink
    box = ink.getbbox()
    if box is None:
        raise PackError("no linework found (blank image?)")
    if min(ink.crop(box).getextrema()) > 0:
        raise PackError("the image is solid: expected dark lines on white or on transparency")
    ink = ImageOps.expand(ink.crop(box), ENGRAVING_PAD, 0)
    scale = min(ENGRAVING_BOX[0] / ink.width, ENGRAVING_BOX[1] / ink.height, 1.0)
    size = (max(1, round(ink.width * scale)), max(1, round(ink.height * scale)))
    ink = ink.resize(size, Image.Resampling.LANCZOS)
    # Eight ink levels: printed at under a tenth of ink a step is about one percent, and the file is a third smaller.
    top = ENGRAVING_LEVELS - 1
    ink = ink.point(lambda value: round(round(value / 255 * top) * 255 / top))
    black = Image.new("L", size, 0)
    return webp(Image.merge("RGBA", (black, black, black, ink)), lossless=True, quality=100, exact=True), size


def pack_file(kind: str, path: Path) -> tuple[bytes, tuple[int, int]]:
    with Image.open(path) as image:
        return (pack_stamp(image), STAMP_SIZE) if kind == "stamps" else pack_engraving(image)


def find_art(folder: Path, slug: str) -> Path | None:
    found = [folder / f"{slug}{ext}" for ext in EXTENSIONS if (folder / f"{slug}{ext}").is_file()]
    if len(found) > 1:
        raise PackError(f"{folder.name}/{slug}: more than one file ({', '.join(p.name for p in found)})")
    return found[0] if found else None


def find_stamps(folder: Path, slug: str) -> list[Path]:
    """The city's one print, or its numbered ones in order: the order is sealed into cards, so it may not have gaps."""
    single = find_art(folder, slug)
    numbered = [find_art(folder, f"{slug}-{n}") for n in range(1, STAMPS_MAX + 1)]
    found = [path for path in numbered if path is not None]
    if single is not None and found:
        raise PackError(f"{folder.name}/{slug}: both a single print and numbered ones")
    if None in numbered[:len(found)]:
        raise PackError(f"{folder.name}/{slug}: the prints must be numbered from 1 without gaps")
    return [single] if single is not None else found


def registry_keys(registry: Path) -> dict[str, str]:
    """Every spelling of every drawn (SVG) city, to the id it is sealed under."""
    keys: dict[str, str] = {}
    for city in json.loads(registry.read_text("utf-8"))["cities"]:
        for name in (city["id"], city["latin"], *city["aliases"], *city["names"].values()):
            keys.setdefault(match_key(name), city["id"])
    return keys


def text(row: dict, key: str, slug: str, required: bool = True) -> str:
    value = row.get(key, "")
    if not isinstance(value, str) or (required and not value.strip()):
        raise PackError(f"{slug}: {key} must be a non-empty string")
    return value.strip()


def load(source: Path, registry: Path) -> tuple[list[City], list[str]]:
    rows = json.loads((source / "cities.json").read_text("utf-8"))
    if isinstance(rows, dict):
        rows = rows.get("cities")
    if not isinstance(rows, list):
        raise PackError('cities.json must be a list, or {"cities": [...]}')
    drawn = registry_keys(registry)
    cities: list[City] = []
    problems: list[str] = []
    notes: list[str] = []
    owners: dict[str, str] = {}
    used: set[Path] = set()
    # Pillow lets go of the interpreter while it scales and encodes, so threads are enough.
    with ThreadPoolExecutor(min(4, os.cpu_count() or 1)) as pool:
        packed: dict[Path, Future] = {
            path: pool.submit(pack_file, kind, path)
            for kind in ("stamps", "engravings") if (source / kind).is_dir()
            for path in sorted((source / kind).iterdir()) if path.suffix.lower() in EXTENSIONS}
    for row in rows:
        name = row.get("slug") if isinstance(row, dict) else None
        try:
            if not isinstance(name, str) or not SLUG.match(name):
                raise PackError(f"bad slug {name!r}: want {SLUG.pattern}")
            label, price = text(row, "stampLabel", name), text(row, "stampPrice", name)
            country = text(row, "country", name).upper()
            aliases = row.get("aliases", [])
            names = row.get("names", {})
            if not isinstance(aliases, list) or not all(isinstance(a, str) and a.strip() for a in aliases):
                raise PackError(f"{name}: aliases must be a list of strings")
            if not isinstance(names, dict) or not all(k in LANGS and isinstance(v, str) and v.strip() for k, v in names.items()):
                raise PackError(f"{name}: names must map {'/'.join(LANGS)} to strings")
            spellings = {match_key(v): v for v in (name, label, *aliases, *names.values())}
            spellings.pop("", None)

            # The same city as a drawn one keeps the drawn one's id: sealed cards already carry it.
            known = {drawn[key] for key in spellings if key in drawn}
            if len(known) > 1:
                raise PackError(f"{name}: spellings name several drawn cities ({', '.join(sorted(known))})")
            slug = next(iter(known), name)
            if slug != name:
                notes.append(f"{name}: packed as the existing city '{slug}'")
            for key in {match_key(slug), *spellings}:
                if owners.setdefault(key, slug) != slug or any(c.slug == slug for c in cities):
                    raise PackError(f"{name}: clashes with another row of '{owners[key]}' on '{spellings.get(key, slug)}'")

            entry: dict = {"slug": slug, "stampLabel": label, "stampPrice": price, "country": country,
                           "aliases": sorted({a.strip() for a in aliases})}
            if not known:
                missing = [lang for lang in LANGS if lang not in names]
                if missing:
                    notes.append(f"{name}: new city without names.{'/'.join(missing)}; shows {names.get('en', label.title())!r} there")
                english = names.get("en", label.title())
                entry["names"] = {lang: names.get(lang, english).strip() for lang in LANGS}

            city = City(slug, entry)
            for kind, flag in (("stamps", "hasStamp"), ("engravings", "hasEngraving")):
                wanted = row.get(flag)
                if wanted not in (None, True, False):
                    raise PackError(f"{name}: {flag} must be true or false")
                single = find_art(source / kind, name) if kind == "engravings" else None
                paths = find_stamps(source / kind, name) if kind == "stamps" else [single] if single else []
                used.update(paths)
                if wanted is False:
                    continue
                if wanted and not paths:
                    raise PackError(f"{name}: {flag} is true but {kind}/{name}.* is missing")
                for path in paths:
                    try:
                        data, size = packed[path].result()
                        if kind == "stamps":
                            city.stamps.append(data)
                        else:
                            city.engraving = data
                            entry["engraving"] = {"width": size[0], "height": size[1], "hash": digest(data)}
                    except (PackError, OSError) as error:
                        raise PackError(f"{kind}/{path.name}: {error}") from error
            if city.stamps:
                entry["stamps"] = [digest(data) for data in city.stamps]
            if not city.stamps and city.engraving is None:
                notes.append(f"{name}: no artwork yet, skipped")
                continue
            cities.append(city)
        except PackError as error:
            problems.append(str(error))
    for kind in ("stamps", "engravings"):
        folder = source / kind
        for path in sorted(folder.iterdir()) if folder.is_dir() else []:
            if path.suffix.lower() in EXTENSIONS and path not in used:
                notes.append(f"{kind}/{path.name}: no row in cities.json, ignored")
    if problems:
        raise PackError("\n".join(problems))
    return sorted(cities, key=lambda city: city.slug), notes


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()[:10]


def manifest_text(cities: list[City]) -> str:
    """One city to a line, so a new batch reads as a diff."""
    if not cities:
        return f'{{"version":{SCHEMA_VERSION},"cities":[]}}\n'
    rows = ",\n".join(json.dumps(c.entry, ensure_ascii=False, separators=(",", ":")) for c in cities)
    return f'{{"version":{SCHEMA_VERSION},"cities":[\n{rows}\n]}}\n'


def write(path: Path, data: bytes) -> None:
    if path.is_file() and path.read_bytes() == data:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def publish(cities: list[City], manifest: Path, art: Path) -> int:
    """Writes the art, then the manifest that names it, then prunes. Returns how many stale files went."""
    pruned = 0
    keep: set[Path] = set()
    for city in cities:
        files = [(art / "stamps" / f"{city.slug}-{n}.webp", data) for n, data in enumerate(city.stamps, 1)]
        if city.engraving is not None:
            files.append((art / "engravings" / f"{city.slug}.webp", city.engraving))
        for path, data in files:
            write(path, data)
            keep.add(path)
    write(manifest, manifest_text(cities).encode("utf-8"))
    for kind in ("stamps", "engravings"):
        folder = art / kind
        for path in sorted(folder.glob("*.webp")) if folder.is_dir() else []:
            if path not in keep:
                path.unlink()
                pruned += 1
        if folder.is_dir() and not any(folder.iterdir()):
            folder.rmdir()
    if art.is_dir() and not any(art.iterdir()):
        art.rmdir()
    return pruned


def report(cities: list[City], notes: list[str]) -> None:
    print(f"{'city':<28}{'stamps KB':>24}{'engraving KB':>14}  engraving px")
    for city in cities:
        plate = city.entry.get("engraving")
        stamps = " ".join(f"{len(data) / 1024:.1f}" for data in city.stamps) or "-"
        engraving = f"{len(city.engraving) / 1024:.1f}" if city.engraving is not None else "-"
        print(f"{city.slug:<28}{stamps:>24}{engraving:>14}  {'%dx%d' % (plate['width'], plate['height']) if plate else '-'}")
    total = 0
    for title, sizes in (("stamps", [len(data) for c in cities for data in c.stamps]), ("engravings", [len(c.engraving) for c in cities if c.engraving])):
        average = sum(sizes) / len(sizes) / 1024 if sizes else 0
        total += sum(sizes)
        print(f"{title}: {len(sizes)}, {sum(sizes) / 1024:.1f} KB total, {average:.1f} KB average")
    print(f"artwork: {total / 1e6:.2f} MB")
    print(f"manifest: {len(cities)} cities, {len(manifest_text(cities).encode()) / 1024:.1f} KB")
    for note in notes:
        print(f"note: {note}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--input", type=Path, required=True, help="directory with cities.json, stamps/ and engravings/")
    parser.add_argument("--apply", action="store_true", help="write into this repository's Android assets and web sources")
    parser.add_argument("--android-dir", type=Path, help="write Android's postcard assets here instead (raster_manifest.json, raster/)")
    parser.add_argument("--web-dir", type=Path, help="write the web tree here instead (src/collage/postcardRasterManifest.json, public/postcard-art/)")
    parser.add_argument("--registry", type=Path, default=REGISTRY, help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    if not features.check("webp"):
        print("error: this Pillow has no WebP support", file=sys.stderr)
        return 2
    try:
        cities, notes = load(args.input, args.registry)
    except (PackError, OSError, json.JSONDecodeError) as error:
        print(f"error: {error}", file=sys.stderr)
        return 1
    report(cities, notes)
    # An explicit directory redirects that side; --apply fills in the repository for a side not redirected.
    android = args.android_dir or (ANDROID_DIR if args.apply else None)
    web = args.web_dir or (WEB_DIR if args.apply else None)
    if android is not None:
        print(f"android: {android} (pruned {publish(cities, android / 'raster_manifest.json', android / 'raster')})")
    if web is not None:
        print(f"web: {web} (pruned {publish(cities, web / 'src/collage/postcardRasterManifest.json', web / 'public/postcard-art')})")
    if android is None and web is None:
        print("dry run: nothing written (pass --apply)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
