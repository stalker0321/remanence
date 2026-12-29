#!/usr/bin/env python3
"""Imports the founder's city art pack (hold_5_prod) into Android and the web.

    python3 tools/import_city_stamps.py --pack DIR            # check and report, write nothing
    python3 tools/import_city_stamps.py --pack DIR --apply    # write the art, then slim the drawn registry

DIR holds manifest.json and <Country>/<city>/stamp_N.png and engraving.png.
This script only names things: which city of the registry a pack city is, its
postmark country, price and spellings (city-stamps/new-cities.tsv for the ones
the registry does not have). pack_postcard_art.py does the pictures.
"""
from __future__ import annotations

import argparse
import json
import subprocess
import sys
import tempfile
from pathlib import Path

import pack_postcard_art as packer

NEW_CITIES = Path(__file__).resolve().parent / "city-stamps/new-cities.tsv"

# Country in the pack -> the postmark's country and the stamp's price, as the drawn registry writes them:
# the country's own name in Latin letters, up to 14 (the postmark's ring; both clients pick a country layout by it), no currency signs the faces lack.
ISSUERS = {
    "Albania": ("SHQIPËRIA", "100 L"), "Argentina": ("ARGENTINA", "$1500"), "Armenia": ("HAYASTAN", "350"),
    "Australia": ("AUSTRALIA", "$1.70"), "Austria": ("ÖSTERREICH", "€1,20"), "Azerbaijan": ("AZERBAIJAN", "1,00"),
    "Belgium": ("BELGIË", "€1,95"), "Bosnia and Herzegovina": ("BIH", "2,70 KM"), "Brazil": ("BRASIL", "R$4,50"),
    "Bulgaria": ("BALGARIA", "€1,00"), "Canada": ("CANADA", "$3.25"), "Chile": ("CHILE", "$900"), "China": ("ZHONGGUO", "¥1.20"),
    "Colombia": ("COLOMBIA", "$5000"), "Croatia": ("HRVATSKA", "€1,30"), "Cuba": ("CUBA", "$15"), "Cyprus": ("KYPROS", "€0,75"),
    "Czechia": ("ČESKO", "44 Kč"), "Denmark": ("DANMARK", "29 kr"), "Ecuador": ("ECUADOR", "$2.00"), "Egypt": ("MISR", "£E 5"),
    "Estonia": ("EESTI", "€1,95"), "Finland": ("SUOMI", "€1,95"), "France": ("FRANCE", "€1,39"), "Georgia": ("SAKARTVELO", "2,40"),
    "Germany": ("DEUTSCHLAND", "€0,95"), "Gibraltar": ("GIBRALTAR", "£1.20"), "Greece": ("ELLAS", "€1,20"),
    "Hong Kong": ("ZHONGGUO", "$2.20"), "Hungary": ("MAGYARORSZÁG", "750 Ft"), "Iceland": ("ÍSLAND", "300 kr"),
    "India": ("BHARAT", "Rs 25"), "Indonesia": ("INDONESIA", "Rp 5000"), "Ireland": ("ÉIRE", "€1.85"), "Israel": ("ISRAEL", "7.40"),
    "Italy": ("ITALIA", "€1,30"), "Japan": ("NIPPON", "¥110"), "Jordan": ("AL URDUN", "0.80 JD"), "Kazakhstan": ("QAZAQSTAN", "300"),
    "Latvia": ("LATVIJA", "€1,50"), "Lebanon": ("LUBNAN", "5000 LL"), "Lithuania": ("LIETUVA", "€1,25"),
    "Luxembourg": ("LUXEMBOURG", "€1,25"), "Macau": ("MACAU", "$6.00"), "Malaysia": ("MALAYSIA", "RM 1.30"), "Malta": ("MALTA", "€0.59"),
    "Mexico": ("MÉXICO", "$18"), "Monaco": ("MONACO", "€2,10"), "Montenegro": ("CRNA GORA", "€1,10"), "Morocco": ("AL MAGHRIB", "7 DH"),
    "Myanmar": ("MYANMAR", "500 K"), "Nepal": ("NEPAL", "Rs 35"), "Netherlands": ("NEDERLAND", "€1,50"),
    "North Macedonia": ("S. MAKEDONIJA", "50 den"), "Norway": ("NORGE", "25 kr"), "Oman": ("OMAN", "250 Bz"),
    "Peru": ("PERÚ", "S/ 6.50"), "Poland": ("POLSKA", "4,90 zł"), "Portugal": ("PORTUGAL", "€0,95"), "Romania": ("ROMÂNIA", "8,50 lei"),
    "San Marino": ("SAN MARINO", "€1,30"), "Serbia": ("SRBIJA", "76 din"), "Singapore": ("SINGAPORE", "60¢"),
    "Slovakia": ("SLOVENSKO", "€1,30"), "Slovenia": ("SLOVENIJA", "€1,20"), "South Africa": ("SOUTH AFRICA", "R15"),
    "South Korea": ("HANGUK", "430"), "Spain": ("ESPAÑA", "€1,75"), "Sweden": ("SVERIGE", "18 kr"), "Switzerland": ("HELVETIA", "Fr. 1.20"),
    "Taiwan": ("TAIWAN", "NT$15"), "Tanzania": ("TANZANIA", "1500 Sh"), "Thailand": ("PRATHET THAI", "5.00"), "Tunisia": ("TUNISIE", "1,500"),
    "Turkey": ("TÜRKİYE", "35 TL"), "Ukraine": ("UKRAЇNA", "23,00"), "United Arab Emirates": ("AL IMARAT", "3 Dhs"),
    "United Kingdom": ("UNITED KINGDOM", "£1.65"), "United States": ("USA", "$1.70"), "Uzbekistan": ("O'ZBEKISTON", "5000"),
    "Vatican City": ("VATICANO", "€1,30"), "Vietnam": ("VIET NAM", "15000"),
}
FRENCH_SPEAKING_BELGIUM = {"dinant"}


def read_new_cities(path: Path = NEW_CITIES) -> dict[str, dict]:
    cities = {}
    for line in path.read_text("utf-8").splitlines():
        if line and not line.startswith("#"):
            pack_id, slug, english, ukrainian, aliases = line.split("|")
            cities[pack_id] = {"slug": slug, "en": english, "uk": ukrainian, "aliases": [a for a in aliases.split(";") if a]}
    return cities


def rows_of(pack: Path, registry: Path) -> list[tuple[dict, dict]]:
    """(cities.json row, pack entry) for every city of the pack."""
    drawn = {city["id"]: city for city in json.loads(registry.read_text("utf-8"))["cities"]}
    keys = packer.registry_keys(registry)
    new = read_new_cities()
    rows, problems = [], []
    for city in json.loads((pack / "manifest.json").read_text("utf-8")):
        known = {keys[k] for k in map(packer.match_key, (city["id"], city["label"], city["ru"])) if k in keys}
        if city["id"] in new and not known:
            more = new.pop(city["id"])
            nation, price = ISSUERS[city["country"]]
            if city["id"] in FRENCH_SPEAKING_BELGIUM:
                nation = "BELGIQUE"
            row = {"slug": more["slug"], "stampLabel": city["label"], "stampPrice": price, "country": nation,
                   "aliases": sorted({city["id"], *more["aliases"]} - {more["slug"]}),
                   "names": {"en": more["en"], "ru": city["ru"], "uk": more["uk"]}}
        elif len(known) == 1 and city["id"] not in new:
            # The stamp and the postmark of one card agree: a city we already postmark keeps its Latin name and price.
            old = drawn[known.pop()]
            row = {"slug": old["id"], "stampLabel": old["latin"], "stampPrice": old["value"], "country": old["nation"]}
        else:
            problems.append(f"{city['id']}: in the registry as {sorted(known) or 'nothing'}, in new-cities.tsv: {city['id'] in new}")
            continue
        rows.append(({**row, "hasStamp": True, "hasEngraving": True}, city))
    problems += [f"{pack_id}: in new-cities.tsv but not in the pack" for pack_id in new]
    if problems:
        raise SystemExit("error: " + "\n".join(problems))
    return rows


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--pack", type=Path, required=True, help="the art pack: manifest.json and <Country>/<city>/*.png")
    parser.add_argument("--apply", action="store_true", help="write into this repository")
    args = parser.parse_args()
    pack = args.pack.resolve()
    with tempfile.TemporaryDirectory() as temp:
        batch = Path(temp)
        for kind in ("stamps", "engravings"):
            (batch / kind).mkdir()
        rows = rows_of(pack, packer.REGISTRY)
        for row, city in rows:
            folder = pack / city["folder"]
            for n, stamp in enumerate(city["stamps"], 1):
                (batch / f"stamps/{row['slug']}-{n}.png").symlink_to(folder / stamp["file"])
            (batch / f"engravings/{row['slug']}.png").symlink_to(folder / city["engraving"]["file"])
        (batch / "cities.json").write_text(json.dumps([row for row, _ in rows], ensure_ascii=False), "utf-8")
        code = packer.main(["--input", str(batch), *(["--apply"] if args.apply else [])])
    if code == 0 and args.apply:
        # Cities that now have generated art leave their drawings out of the shipped registry.
        for script in ("tools/postcard-stamps/generate.mjs", "web/tools/stamp-index.mjs"):
            subprocess.run(["node", str(packer.REPO / script)], check=True)
    return code


if __name__ == "__main__":
    sys.exit(main())
