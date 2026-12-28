#!/usr/bin/env python3
"""Checks every translation against the English source. No dependencies.

    python3 tools/l10n_check.py --all             every language that has files
    python3 tools/l10n_check.py --lang de         one language, all three surfaces required
    python3 tools/l10n_check.py --lang de --surface web
    python3 tools/l10n_check.py --all --strict    warnings fail too

Surfaces: android (res/values-<lang>), web (src/i18n/locales), landing
(src/landing/locales). Errors exit 1; warnings are for a person to read.
Words and rules: docs/europe-l10n-glossary.md, docs/copy-style.md.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

ONE_OTHER = ("one", "other")
ONE_MANY_OTHER = ("one", "many", "other")
ONE_FEW_OTHER = ("one", "few", "other")
SLAVIC = ("one", "few", "many", "other")

# CLDR cardinal categories. The web takes them from Intl.PluralRules, CopyStyleTest.kt has the same table.
PLURALS: dict[str, tuple[str, ...]] = {
    "en": ONE_OTHER, "ru": SLAVIC, "uk": SLAVIC,
    "de": ONE_OTHER, "fr": ONE_MANY_OTHER, "es": ONE_MANY_OTHER, "it": ONE_MANY_OTHER,
    "nl": ONE_OTHER, "pt": ONE_MANY_OTHER, "el": ONE_OTHER, "sv": ONE_OTHER,
    "nb": ONE_OTHER, "da": ONE_OTHER, "fi": ONE_OTHER, "pl": SLAVIC, "cs": SLAVIC,
    "sk": SLAVIC, "hu": ONE_OTHER, "ro": ONE_FEW_OTHER, "bg": ONE_OTHER,
    "hr": ONE_FEW_OTHER, "sl": ("one", "two", "few", "other"), "lt": SLAVIC,
    "lv": ("zero", "one", "other"), "et": ONE_OTHER,
}
SURFACES = ("android", "web", "landing")

CYRILLIC = {"ru", "uk", "bg"}
# Letters that prove a string came from the wrong language.
FOREIGN = {
    "ru": r"[іїєґІЇЄҐ]", "uk": r"[ыэъёЫЭЪЁ]", "bg": r"[ыэёіїєґЫЭЁІЇЄҐ]",
    "ro": r"[şţŞŢ]",  # cedilla; Romanian uses the comma letters ș ț
}
# What is inside must stay a surprise on the landing's first screen.
SPOILERS = {
    "en": r"photo|video|voice|letter|note", "ru": r"фото|видео|голос|письм|записк", "uk": r"фото|відео|голос|лист(?!івк)|записк",
    "de": r"foto|video|stimme|sprachn|brief|notiz", "fr": r"photo|vid[ée]o|voix|vocal|lettre|note", "es": r"foto|v[ií]deo|voz|carta|nota",
    "it": r"foto|video|voc[ei]|letter[ae]|not[ae]\b", "nl": r"foto|video|stem|spraak|brief(?!kaart)|notitie", "pt": r"foto|v[ií]deo|voz|carta|nota|bilhete",
    "el": r"φωτο|βίντεο|φων[ήέ]|γράμμα|επιστολ|σημείωμα", "sv": r"foto|video|röst|brev(?!kort)|anteckning", "nb": r"foto|bilder|video|stemme|brev(?!kort)|notat",
    "da": r"foto|video|stemme|brev(?!kort)|note", "fi": r"valokuv|video|ääni|kirje|viesti", "pl": r"zdjęci|fotogra|wideo|film|głos|list(?:u|y|em)?\b|notat",
    "cs": r"fot(?:k|ogra)|video|hlas|dopis(?!nic)|vzkaz", "sk": r"fot(?:k|ogra)|video|hlas|list(?:u|y|om)?\b|odkaz", "hu": r"fotó|fénykép|videó|hang|level(?!ez)|levél|üzenet",
    "ro": r"fotogra|poz[ăe]\b|video|voce|vocal|scriso|bilet", "bg": r"снимк|видео|глас|писм|бележк", "hr": r"fotogra|video|glas|pism|poruk",
    "sl": r"fotogra|video|glas|pism|sporočil", "lt": r"nuotrauk|foto|vaizdo|video|bals|laišk", "lv": r"foto|video|bals|vēstul|zīmīt", "et": r"foto|video|hää?l|kiri\b|kirja\b|märku",
}

ANDROID_HOLE = re.compile(r"%(?:\d+\$)?[-#+ 0,(]*\d*(?:\.\d+)?[a-zA-Z]")
WEB_HOLE = re.compile(r"\{\w+\}")
SLANTED = re.compile(r"_[^_]+_")  # _word_ in a gift title
GOOGLE_KEYS = {"mvp_google_continue", "continueGoogle"}  # Google's wording, capital first
BRAND_START = re.compile(r"[^\w]*(?:Google|JPEG|GIF|PNG|MP4|Android|Apple|iPhone|iOS|Play|Remanence)")
SAME_IS_FINE = re.compile(r"(?i)\b(?:remanence|google|play|jpeg|png|mp4|mb|ok|email|e-mail|gif|passkey|android|iphone|video|audio|foto|photo)\b")


def cldr_key(form: str) -> str:
    return form.capitalize()


class Report:
    def __init__(self) -> None:
        self.errors: list[str] = []
        self.warnings: list[str] = []

    def error(self, where: str, text: str) -> None:
        self.errors.append(f"{where}: {text}")

    def warn(self, where: str, text: str) -> None:
        self.warnings.append(f"{where}: {text}")


class Repo:
    def __init__(self, root: Path) -> None:
        self.root = root
        self.res = root / "android/app/src/main/res"
        self.web = root / "web/src/i18n/locales"
        self.landing = root / "web/src/landing/locales"

    def values(self, lang: str) -> Path:
        return self.res / ("values" if lang == "en" else f"values-{lang}")

    def langs(self, surface: str) -> set[str]:
        if surface == "android":
            found = {m[1] for p in self.res.glob("values-*") if (m := re.fullmatch(r"values-([a-z]{2}(?:-r[A-Z]{2})?)", p.name))}
            return found | {"en"}
        folder = self.web if surface == "web" else self.landing
        return {p.stem for p in folder.glob("*.json")} - {"context"}


# --- Android -----------------------------------------------------------------

def android_strings(folder: Path, report: Report, where: str) -> dict[str, dict]:
    """name -> {kind, file, raw: {form or index or '': text as aapt sees it}, marks}. Untranslatable ones are left out."""
    found: dict[str, dict] = {}
    for path in sorted(folder.glob("*.xml")):
        try:
            root = ET.fromstring(path.read_bytes())
        except ET.ParseError as problem:
            report.error(f"{where}/{path.name}", f"invalid XML: {problem}")
            continue
        for node in root:
            name = node.get("name", "")
            if node.tag not in ("string", "plurals", "string-array"):
                continue
            if node.get("translatable") == "false":
                if folder.name != "values":
                    report.error(f"{where}/{path.name}", f"{name} is not translatable, remove it")
                continue
            if name in found:
                report.error(f"{where}/{path.name}", f"{name} is defined twice")
            items = {"": node} if node.tag == "string" else {
                (item.get("quantity", "?") if node.tag == "plurals" else str(i)): item for i, item in enumerate(node)}
            if node.tag == "plurals" and len(items) != len(node):
                report.error(f"{where}/{path.name}", f"{name} repeats a quantity")
            found[name] = {
                "kind": node.tag, "file": path.name,
                "raw": {key: "".join(item.itertext()) for key, item in items.items()},
                "marks": {key: Counter(child.tag for child in item.iter() if child is not item) for key, item in items.items()},
            }
    return found


def check_android_escapes(where: str, raw: str, report: Report) -> None:
    body = raw.strip()
    quoted = len(body) > 1 and body[0] == body[-1] == '"' and not body.endswith('\\"')
    inner = body[1:-1] if quoted else body
    if re.search(r"\\(?![\\'\"nt@?]|u[0-9a-fA-F]{4})", re.sub(r"\\\\", "", inner)):
        report.error(where, f"unknown escape: {raw}")
    bare = re.sub(r"\\.", "", inner)
    if "'" in bare and not quoted:
        report.error(where, f"apostrophe must be ’ or \\': {raw}")
    if '"' in bare:
        report.error(where, f'straight quote must be \\" or a typographic one: {raw}')
    if inner[:1] in ("@", "?") and len(inner) > 1:
        report.error(where, f"leading {inner[0]} must be escaped: {raw}")


def android_text(raw: str) -> str:
    """What the reader sees."""
    text = raw.strip()
    if len(text) > 1 and text[0] == text[-1] == '"':
        text = text[1:-1]
    text = re.sub(r"\\u([0-9a-fA-F]{4})", lambda m: chr(int(m[1], 16)), text)
    return re.sub(r"\\(.)", lambda m: {"n": "\n", "t": "\t"}.get(m[1], m[1]), text)


def android_holes(text: str) -> Counter:
    return Counter(ANDROID_HOLE.findall(text.replace("%%", "")))


def pending(repo: Repo, surface: str, lang: str) -> set[str]:
    """Keys waiting for the next translation round (tools/l10n_pending.json); en, ru and uk never wait."""
    path = repo.root / "tools" / "l10n_pending.json"
    if lang in ("en", "ru", "uk") or not path.is_file():
        return set()
    return set(json.loads(path.read_text(encoding="utf-8"))[surface])


def check_android(repo: Repo, lang: str, report: Report) -> int:
    where = "android/" + repo.values(lang).name
    if not repo.values(lang).is_dir():
        report.error(where, "no such directory")
        return 0
    english = android_strings(repo.values("en"), Report() if lang != "en" else report, "android/values")
    mine = english if lang == "en" else android_strings(repo.values(lang), report, where)
    for name in sorted(english.keys() - mine.keys() - {"app_name"}):
        say = report.warn if name in pending(repo, "android", lang) else report.error
        say(f"{where}/{english[name]['file']}", f"{name} is missing")
    for name in sorted(mine.keys() - english.keys()):
        report.error(f"{where}/{mine[name]['file']}", f"{name} is not in English")
    for name, entry in mine.items():
        source = english.get(name)
        if source is None or name == "app_name":
            continue
        at = f"{where}/{entry['file']} {name}"
        if source["kind"] != entry["kind"]:
            report.error(at, f"is <{entry['kind']}>, English has <{source['kind']}>")
            continue
        if source["file"] != entry["file"]:
            report.warn(at, f"English keeps it in {source['file']}")
        forms = set(entry["raw"])
        if entry["kind"] == "plurals":
            need = set(PLURALS[lang])
            for form in sorted(need - forms):
                report.error(at, f"needs quantity=\"{form}\"")
            for form in sorted(forms - need):
                report.error(at, f"quantity=\"{form}\" does not exist in {lang}")
        elif forms != set(source["raw"]):
            report.error(at, f"has {len(forms)} items, English has {len(source['raw'])}")
        for form, raw in entry["raw"].items():
            spot = f"{at}#{form}" if form else at
            base = source["raw"].get(form if entry["kind"] != "plurals" or lang == "en" else "other")
            if base is None:
                continue
            check_android_escapes(spot, raw, report)
            if source["marks"].get(form, Counter()) != entry["marks"][form] and entry["kind"] != "plurals":
                report.error(spot, "inline tags differ from English")
            text, original = android_text(raw), android_text(base)
            want, got = android_holes(original), android_holes(text)
            if want != got:
                report.error(spot, f"placeholders {show(got)}, English has {show(want)}")
            elif want and "%" in ANDROID_HOLE.sub("", text.replace("%%", "")):
                report.error(spot, f"a plain percent sign must be %% here: {text}")
            if sum(got.values()) > 1 and any("$" not in hole for hole in got):
                report.error(spot, "several placeholders must be numbered: %1$s, %2$s")
            check_text(spot, name, lang, text, original, report)
    return len(mine)


# --- Web and landing ---------------------------------------------------------

def load_json(path: Path, where: str, report: Report):
    def pairs(items):
        for key, count in Counter(key for key, _ in items).items():
            if count > 1:
                report.error(where, f"{key} is defined twice")
        return dict(items)
    if not path.is_file():
        report.error(where, "no such file")
        return None
    try:
        return json.loads(path.read_text(encoding="utf-8"), object_pairs_hook=pairs)
    except (json.JSONDecodeError, UnicodeDecodeError) as problem:
        report.error(where, f"invalid JSON: {problem}")
        return None


def plural_bases(english: dict[str, str]) -> set[str]:
    """`xOne` with an `xOther` beside it is counted copy; the same rule as web/test/i18n.test.ts."""
    return {key[:-5] for key in english if key.endswith("Other") and key[:-5] + "One" in english}


def web_source(english: dict[str, str], lang: str) -> dict[str, str]:
    """The keys `lang` must have, each with the English text it translates."""
    bases = plural_bases(english)
    counted = {base + end for base in bases for end in ("One", "Other")}
    source = {key: text for key, text in english.items() if key not in counted}
    for base in bases:
        for form in PLURALS[lang]:
            source[base + cldr_key(form)] = english[base + ("One" if lang == "en" and form == "one" else "Other")]
    return source


def check_web(repo: Repo, lang: str, report: Report) -> int:
    where = f"web/{lang}.json"
    english = load_json(repo.web / "en.json", "web/en.json", Report() if lang != "en" else report)
    mine = load_json(repo.web / f"{lang}.json", where, report)
    if not isinstance(english, dict) or mine is None:
        return 0
    if not isinstance(mine, dict):
        report.error(where, "must be one flat object")
        return 0
    source = web_source(english, lang)
    for key in sorted(source.keys() - mine.keys()):
        say = report.warn if key in pending(repo, "web", lang) else report.error
        say(where, f"{key} is missing")
    for key in sorted(mine.keys() - source.keys()):
        report.error(where, f"{key} is not expected (not in English, or not a plural form of {lang})")
    if lang == "en":
        context = load_json(repo.web / "context.json", "web/context.json", report) or {}
        for key in sorted(mine.keys() ^ context.keys()):
            report.error("web/context.json", f"{key} is only in one of en.json and context.json")
    for key, text in mine.items():
        if key not in source:
            continue
        if not isinstance(text, str):
            report.error(f"{where} {key}", "must be a string")
            continue
        check_web_holes(f"{where} {key}", text, source[key], report)
        check_text(f"{where} {key}", key, lang, text, source[key], report)
    return len(mine)


def check_web_holes(where: str, text: str, original: str, report: Report) -> None:
    want, got = Counter(WEB_HOLE.findall(original)), Counter(WEB_HOLE.findall(text))
    if want != got:
        report.error(where, f"placeholders {show(got)}, English has {show(want)}")
    if re.search(r"[{}]", WEB_HOLE.sub("", text)):
        report.error(where, f"broken placeholder braces: {text}")


def leaves(value, path: str = ""):
    """(path, leaf) pairs; lists and objects also yield their shape so parity covers lengths."""
    if isinstance(value, dict):
        for key, item in value.items():
            yield from leaves(item, f"{path}.{key}" if path else key)
    elif isinstance(value, list):
        for index, item in enumerate(value):
            yield from leaves(item, f"{path}[{index}]")
    else:
        yield path, value


def check_landing(repo: Repo, lang: str, report: Report) -> int:
    where = f"landing/{lang}.json"
    english = load_json(repo.landing / "en.json", "landing/en.json", Report() if lang != "en" else report)
    mine = load_json(repo.landing / f"{lang}.json", where, report)
    if english is None or mine is None:
        return 0
    source, copy = dict(leaves(english)), dict(leaves(mine))
    for path in sorted(source.keys() - copy.keys()):
        report.error(where, f"{path} is missing")
    for path in sorted(copy.keys() - source.keys()):
        report.error(where, f"{path} is not in English")
    for path, text in copy.items():
        if path not in source:
            continue
        at = f"{where} {path}"
        if not isinstance(text, str):
            report.error(at, "must be a string")
            continue
        check_web_holes(at, text, source[path], report)
        # The landing is set in ordinary sentence case: no house-style check.
        check_text(at, path, lang, text, source[path], report, house=False)
        if path in ("title", "description", "headlineA", "headlineB") and re.search(rf"\b(?:{SPOILERS[lang]})", text, re.I):
            report.error(at, f"the first screen must not say what is inside: {text}")
        if path.startswith("steps") and re.search(r"\d", text):
            report.error(at, f"no numbers in the steps: {text}")
        if path == "gotPostcard" and len(text) > 21:
            report.error(at, f"{len(text)} characters; two buttons share a row at 360px, 21 at most: {text}")
        if path == "title" and not text.startswith("Remanence · "):
            report.error(at, "must start with “Remanence · ”")
    return len(copy)


# --- Every surface -----------------------------------------------------------

def show(holes: Counter) -> str:
    return " ".join(sorted(holes.elements())) or "none"


def check_text(where: str, key: str, lang: str, text: str, original: str, report: Report, house: bool = True) -> None:
    if not text.strip():
        report.error(where, "is empty")
        return
    if text != text.strip():
        report.error(where, f"has a space at the edge: “{text}”")
    if "'" in text:
        report.warn(where, f"use the typographic apostrophe ’: {text}")
    if "  " in text:
        report.warn(where, f"double space: {text}")
    if len(SLANTED.findall(text)) != len(SLANTED.findall(original)) or text.count("_") != original.count("_"):
        report.error(where, f"_slanted_ marks differ from English: {text}")
    plain = WEB_HOLE.sub(" ", ANDROID_HOLE.sub(" ", text))
    if house and key not in GOOGLE_KEYS:
        first = next((char for char in text if char.isalpha() or char in "%{"), "")
        if lang != "de" and first.isupper() and not BRAND_START.match(text):
            report.error(where, f"starts with a capital: {text}")
        if re.search(r"[^. ]\.$", text):
            report.error(where, f"drop the closing period: {text}")
    if lang in FOREIGN and re.search(FOREIGN[lang], plain):
        report.error(where, f"letters of another language: {text}")
    if lang not in CYRILLIC and re.search(r"[\u0400-\u04FF]", plain):
        report.error(where, f"Cyrillic letters: {text}")
    if lang != "el" and re.search(r"[\u0370-\u03FF]", plain):
        report.error(where, f"Greek letters: {text}")
    for word in re.findall(r"[^\W\d_]+", plain):
        scripts = {"latin" if char < "\u0370" else "greek" if char < "\u0400" else "cyrillic" for char in word}
        if len(scripts) > 1:
            report.error(where, f"“{word}” mixes alphabets")
    if lang == "en":
        return
    if lang not in ("ru", "uk") and re.search(r"remanence", original, re.I) and not re.search(r"remanence", text, re.I):
        report.warn(where, f"the name remanence is gone: {text}")
    left = SAME_IS_FINE.sub("", WEB_HOLE.sub("", ANDROID_HOLE.sub("", original)))
    if text == original and len(re.findall(r"[^\W\d_]", left)) > 3:
        report.warn(where, f"same as English: {text}")
    # Short English is a button, a tab or a label: room for about half as much again on a 320px screen.
    if len(original) <= 24 and len(text) > max(16, round(len(original) * 1.6) + 5):
        report.warn(where, f"{len(text)} characters for {len(original)} in English, check it at 320px: {text}")
    elif len(original) > 24 and len(text) > len(original) * 1.7:
        report.warn(where, f"{len(text)} characters for {len(original)} in English: {text}")


def check_registry(repo: Repo, report: Report) -> None:
    """The three lists of languages, and what is shipped where, must agree."""
    known = set(PLURALS)
    source = (repo.root / "web/src/i18n/languages.ts").read_text(encoding="utf-8")
    names = dict(re.findall(r"^  (\w{2}): '([^']+)',$", source, re.M))
    kotlin = (repo.root / "android/app/src/main/kotlin/dev/hryshyn/remanence/ui/locale/AppLocale.kt").read_text(encoding="utf-8")
    enum = dict(re.findall(r'^    [A-Z]+\("(\w{2})", "([^"]+)"\),$', kotlin, re.M))
    for where, listed in (("web/src/i18n/languages.ts", names), ("AppLocale.kt", enum)):
        if set(listed) != known:
            report.error(where, f"languages differ from tools/l10n_check.py: {' '.join(sorted(set(listed) ^ known))}")
    for code in sorted(names.keys() & enum.keys()):
        if names[code] != enum[code]:
            report.error("AppLocale.kt", f"{code} is “{enum[code]}”, the web says “{names[code]}”")
    if list(names) != list(enum):
        report.error("AppLocale.kt", "the order differs from web/src/i18n/languages.ts")

    folders = repo.langs("android")
    shipped = re.search(r"SHIPPED_TAGS: Set<String> = setOf\(([^)]*)\)", kotlin)
    tags = set(re.findall(r'"([\w-]+)"', shipped[1])) if shipped else set()
    system = set(re.findall(r'<locale android:name="([^"]+)"', (repo.res / "xml/locales_config.xml").read_text(encoding="utf-8")))
    for where, listed in (("AppLocale.SHIPPED_TAGS", tags), ("locales_config.xml", system)):
        if listed != folders:
            report.error(where, f"differs from the values-<lang> directories: {' '.join(sorted(listed ^ folders))}")
    for surface in SURFACES:
        for code in sorted(repo.langs(surface) - known):
            report.error(surface, f"unknown language “{code}”")
    if repo.langs("web") != repo.langs("landing"):
        report.error("web", f"the app and the landing carry different languages: {' '.join(sorted(repo.langs('web') ^ repo.langs('landing')))}")
    if repo.langs("web") != folders:
        report.warn("registry", f"Android and the web carry different languages: {' '.join(sorted(repo.langs('web') ^ folders))}")


CHECKS = {"android": check_android, "web": check_web, "landing": check_landing}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Check translations against English.")
    what = parser.add_mutually_exclusive_group(required=True)
    what.add_argument("--lang", action="append", choices=sorted(PLURALS), help="a language code; may be repeated")
    what.add_argument("--all", action="store_true", help="every language that has files, and the registries")
    parser.add_argument("--surface", action="append", choices=SURFACES, help="only this surface; may be repeated")
    parser.add_argument("--strict", action="store_true", help="warnings fail too")
    parser.add_argument("--quiet", action="store_true", help="hide warnings")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent, help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    repo, surfaces = Repo(args.root), args.surface or SURFACES

    errors = warnings = 0

    def tell(title: str, report: Report) -> None:
        nonlocal errors, warnings
        errors += len(report.errors)
        warnings += len(report.warnings)
        print(f"{'FAIL' if report.errors else 'ok  '} {title}" + (f", {len(report.warnings)} warnings" if report.warnings else ""))
        for line in report.errors:
            print(f"  error   {line}")
        for line in [] if args.quiet else report.warnings:
            print(f"  warning {line}")

    if args.all:
        report = Report()
        check_registry(repo, report)
        tell("registries", report)
    for lang in PLURALS if args.all else args.lang:
        for surface in surfaces:
            if args.all and lang not in repo.langs(surface):
                continue
            report = Report()
            count = CHECKS[surface](repo, lang, report)
            tell(f"{lang} {surface}: {count} strings", report)
    print(f"{errors} errors, {warnings} warnings")
    return 1 if errors or (args.strict and warnings) else 0


if __name__ == "__main__":
    sys.exit(main())
