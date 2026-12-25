#!/usr/bin/env python3
"""Update the Google Play store listing: texts, phone screenshots, feature graphic.

Usage:
  play_listing.py --assets DIR [--langs de,fr] [--apply]

DIR holds listing.md and, for each language, <lang>/store/*.png (2-8 phone
screenshots) plus <lang>/banner-desk.png. Languages are the app's own codes
(nb, not no-NO). Without --langs it takes every language in listing.md.
Without --apply it only prints what would change. Each language's screenshots
and feature graphic are replaced, not appended; other languages stay as they are.
Credentials: the same service account as play_publish.py.
"""
import argparse
import re
import struct
import sys
from pathlib import Path

# App language code -> Google Play listing language.
LANGS = {
    "en": "en-US", "ru": "ru-RU", "uk": "uk", "de": "de-DE", "fr": "fr-FR",
    "es": "es-ES", "it": "it-IT", "nl": "nl-NL", "pt": "pt-PT", "el": "el-GR",
    "sv": "sv-SE", "nb": "no-NO", "da": "da-DK", "fi": "fi-FI", "pl": "pl-PL",
    "cs": "cs-CZ", "sk": "sk", "hu": "hu-HU", "ro": "ro", "bg": "bg",
    "hr": "hr", "sl": "sl", "lt": "lt", "lv": "lv", "et": "et",
}
LIMITS = {"title": 30, "shortDescription": 80, "fullDescription": 4000}
SHOTS = range(2, 9)
BANNER_SIZE = (1024, 500)


def parse_listing(md: str) -> tuple[dict, list]:
    """listing.md: '## <lang>' sections, each with three bold headers in order: title, short, full."""
    texts, problems = {}, []
    for lang, body in re.findall(r"^## (\w+)[ \t]*\n(.*?)(?=^## |\Z)", md, flags=re.S | re.M):
        parts = re.split(r"^\*\*.+?\*\*[ \t]*\n", body, flags=re.M)[1:]
        if lang in texts:
            problems.append(f"{lang}: two sections in listing.md")
        if len(parts) != 3:
            problems.append(f"{lang}: expected title, short and full description, got {len(parts)} parts")
            parts = (parts + [""] * 3)[:3]
        texts[lang] = dict(zip(LIMITS, (p.strip() for p in parts)))
    return texts, problems


def png_size(path: Path):
    with open(path, "rb") as f:
        head = f.read(24)
    if len(head) < 24 or head[:8] != b"\x89PNG\r\n\x1a\n":
        return None
    return struct.unpack(">II", head[16:24])


def check_texts(lang: str, texts: dict) -> list:
    return [f"{lang} {key}: empty" if not texts[key] else f"{lang} {key}: {len(texts[key])} > {limit} characters"
            for key, limit in LIMITS.items() if not 0 < len(texts[key]) <= limit]


def check_images(lang: str, shots: list, banner: Path) -> list:
    problems = []
    if len(shots) not in SHOTS:
        problems.append(f"{lang}: {len(shots)} screenshots in {lang}/store, Play takes 2 to 8")
    for shot in shots:
        size = png_size(shot)
        # Play: each side 320-3840 px, the long one at most twice the short one.
        if size is None:
            problems.append(f"{lang}: {shot.name} is not a PNG")
        elif min(size) < 320 or max(size) > 3840 or max(size) > 2 * min(size):
            problems.append(f"{lang}: {shot.name} is {size[0]}x{size[1]}, Play refuses that size")
    if not banner.exists():
        problems.append(f"{lang}: no {lang}/{banner.name}")
    elif png_size(banner) != BANNER_SIZE:
        problems.append(f"{lang}: {banner.name} must be a PNG of {BANNER_SIZE[0]}x{BANNER_SIZE[1]}")
    return problems


def upload_image(s, edit, play_lang, kind, path):
    from play_publish import UPLOAD, call
    with open(path, "rb") as f:
        call(s, "POST", f"{UPLOAD}/edits/{edit}/listings/{play_lang}/{kind}?uploadType=media",
             data=f, headers={"Content-Type": "image/png"})


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--assets", required=True, type=Path)
    p.add_argument("--langs", help="comma list of app codes, e.g. de,fr,nb (default: every language in listing.md)")
    p.add_argument("--apply", action="store_true")
    a = p.parse_args()

    listing = a.assets / "listing.md"
    if not listing.exists():
        sys.exit(f"no {listing}")
    texts, problems = parse_listing(listing.read_text(encoding="utf-8"))
    if a.langs is None:
        langs = list(texts)
    else:
        langs = list(dict.fromkeys(x.strip() for x in a.langs.split(",") if x.strip()))
        # Trouble in a language that was not asked for does not stop this run.
        problems = [x for x in problems if x.split(":")[0] in langs]
    if not langs:
        sys.exit("no languages to update")

    plan = {}
    for lang in langs:
        if lang not in LANGS:
            problems.append(f"{lang}: unknown language, known: {' '.join(LANGS)}")
            continue
        if lang not in texts:
            problems.append(f"{lang}: no section in listing.md")
            continue
        t, shots = texts[lang], sorted((a.assets / lang / "store").glob("*.png"))
        banner = a.assets / lang / "banner-desk.png"
        found = check_texts(lang, t) + check_images(lang, shots, banner)
        problems += found
        plan[LANGS[lang]] = (t, shots, banner)
        print(f"{LANGS[lang]:<6} title {len(t['title'])}/30 {t['title']!r}, short {len(t['shortDescription'])}/80, "
              f"full {len(t['fullDescription'])}/4000, {len(shots)} screenshots{'  <- see below' if found else ''}")
    if problems:
        sys.exit("\nnothing was sent, fix first:\n  " + "\n  ".join(problems))
    print(f"{len(plan)} languages ready")
    if not a.apply:
        print("dry run; pass --apply to update Play")
        return

    # Imported here so that a dry run needs no Google libraries.
    from play_publish import API, call, session
    s = session()
    edit = call(s, "POST", f"{API}/edits")["id"]
    committed = False
    try:
        for play_lang, (text, shots, banner) in plan.items():
            call(s, "PUT", f"{API}/edits/{edit}/listings/{play_lang}", json={"language": play_lang, **text})
            for kind in ("phoneScreenshots", "featureGraphic"):
                call(s, "DELETE", f"{API}/edits/{edit}/listings/{play_lang}/{kind}")
            for shot in shots:
                upload_image(s, edit, play_lang, "phoneScreenshots", shot)
            upload_image(s, edit, play_lang, "featureGraphic", banner)
            print(f"{play_lang}: listing, {len(shots)} screenshots and feature graphic staged")
        call(s, "POST", f"{API}/edits/{edit}:commit")
        committed = True
        print("listing committed")
    finally:
        if not committed:
            s.delete(f"{API}/edits/{edit}", timeout=60)


if __name__ == "__main__":
    main()
