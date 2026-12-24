#!/usr/bin/env python3
"""One file per language for a translator, and back into the three surfaces.

    python3 tools/l10n_pack.py export --lang de --out /tmp/de.json
    ... fill every "text" ...
    python3 tools/l10n_pack.py import /tmp/de.json
    python3 tools/l10n_check.py --lang de

The translator writes plain text: real apostrophes, quotes and line breaks.
The import escapes them for Android and keeps the English files' order and
comments. An export of a language that already has files carries its texts, so
the same two commands are used for corrections. Import refuses a pack with
unknown or empty entries and writes nothing then. To offer the language on
Android, add its code to AppLocale.SHIPPED_TAGS and res/xml/locales_config.xml.
"""
from __future__ import annotations

import argparse
import copy
import json
import re
import sys
from pathlib import Path
from xml.sax.saxutils import escape

sys.path.insert(0, str(Path(__file__).resolve().parent))
from l10n_check import PLURALS, Repo, Report, android_strings, android_text, leaves, load_json, plural_bases, web_source  # noqa: E402

BLOCK = re.compile(r'[ \t]*<(string|plurals|string-array)\s+name="([^"]+)"([^>]*)>(.*?)</\1>[ \t]*\n?', re.S)


def android_source(repo: Repo, lang: str) -> dict[str, str]:
    """`name`, `name#form` or `name#index` -> the English text."""
    out: dict[str, str] = {}
    for name, entry in android_strings(repo.values("en"), Report(), "").items():
        if name == "app_name":
            continue
        if entry["kind"] == "plurals":
            for form in PLURALS[lang]:
                out[f"{name}#{form}"] = android_text(entry["raw"]["one" if form == "one" else "other"])
        else:
            for key, raw in entry["raw"].items():
                out[f"{name}#{key}" if key else name] = android_text(raw)
    return out


def android_current(repo: Repo, lang: str) -> dict[str, str]:
    folder = repo.values(lang)
    if not folder.is_dir():
        return {}
    return {(f"{name}#{key}" if key else name): android_text(raw)
            for name, entry in android_strings(folder, Report(), "").items() for key, raw in entry["raw"].items()}


def flat(path: Path) -> dict[str, str]:
    return dict(leaves(load_json(path, path.name, Report()))) if path.is_file() else {}


def sources(repo: Repo, lang: str) -> dict[str, dict[str, str]]:
    english = flat(repo.web / "en.json")
    # In a pack the singular shows the English singular, every other form the plural.
    web = {key: english.get(key, text) if key.endswith("One") else text for key, text in web_source(english, lang).items()}
    return {"android": android_source(repo, lang), "web": web, "landing": flat(repo.landing / "en.json")}


def export(repo: Repo, lang: str) -> dict:
    context = flat(repo.web / "context.json")
    bases = plural_bases(flat(repo.web / "en.json"))
    now = {"android": android_current(repo, lang), "web": flat(repo.web / f"{lang}.json"), "landing": flat(repo.landing / f"{lang}.json")}
    russian = {"android": android_current(repo, "ru"), "web": flat(repo.web / "ru.json"), "landing": flat(repo.landing / "ru.json")}

    def note(key: str) -> str:
        base = next((base for base in bases if re.fullmatch(base + "(Zero|One|Two|Few|Many|Other)", key)), None)
        return context.get(key) or (context.get(base + "Other", "") if base else "")

    pack: dict = {"lang": lang, "plurals": list(PLURALS[lang])}
    for surface, source in sources(repo, lang).items():
        pack[surface] = {}
        for key, text in source.items():
            row = {"en": text, "ru": russian[surface].get(key, "")}
            if surface == "web" and note(key):
                row["where"] = note(key)
            pack[surface][key] = {**row, "text": now[surface].get(key, "")}
    return pack


def android_escape(text: str) -> str:
    text = text.replace("\\", "\\\\").replace("'", "\\'").replace('"', '\\"').replace("\n", "\\n").replace("\t", "\\t")
    if text[:1] in ("@", "?") and len(text) > 1:
        text = "\\" + text
    return escape(text)


def android_files(repo: Repo, lang: str, texts: dict[str, str]) -> dict[str, str]:
    """File name -> content: the English file with every text replaced."""
    files = {}
    for path in sorted(repo.values("en").glob("*.xml")):
        kept = 0

        def swap(match: re.Match) -> str:
            nonlocal kept
            kind, name, attributes, body = match.groups()
            if 'translatable="false"' in attributes or name == "app_name":
                return ""
            kept += 1
            if kind == "string":
                inner = android_escape(texts[name])
            elif kind == "plurals":
                inner = "".join(f'<item quantity="{form}">{android_escape(texts[f"{name}#{form}"])}</item>' for form in PLURALS[lang])
            else:
                rows = "".join(f"        <item>{android_escape(texts[f'{name}#{i}'])}</item>\n" for i in range(body.count("<item")))
                inner = f"\n{rows}    "
            return f'    <{kind} name="{name}"{attributes}>{inner}</{kind}>\n'

        # Comments may quote markup; only real elements are swapped.
        parts = re.split(r"(<!--.*?-->)", path.read_text(encoding="utf-8"), flags=re.S)
        content = "".join(part if part.startswith("<!--") else BLOCK.sub(swap, part) for part in parts)
        if kept:
            files[path.name] = content
    return files


def rebuild(template, texts: dict[str, str], path: str = ""):
    if isinstance(template, dict):
        return {key: rebuild(item, texts, f"{path}.{key}" if path else key) for key, item in template.items()}
    if isinstance(template, list):
        return [rebuild(item, texts, f"{path}[{index}]") for index, item in enumerate(template)]
    return texts[path]


def web_order(english: dict[str, str], lang: str, texts: dict[str, str]) -> dict[str, str]:
    """English key order, each counted line spelled out in the language's own forms."""
    bases, out = plural_bases(english), {}
    for key in english:
        base = next((base for base in bases if key in (base + "One", base + "Other")), None)
        for name in [base + form.capitalize() for form in PLURALS[lang]] if base else [key]:
            out[name] = texts[name]
    return out


def write_pack(repo: Repo, pack: dict) -> list[str]:
    """Problems, or an empty list once everything is written."""
    lang, problems = pack.get("lang"), []
    if lang not in PLURALS or lang == "en":
        return [f"not a translation language: {lang}"]
    texts: dict[str, dict[str, str]] = {}
    for surface, source in sources(repo, lang).items():
        rows = pack.get(surface, {})
        texts[surface] = {key: row.get("text", "") for key, row in rows.items()}
        problems += [f"{surface} {key}: not in English" for key in rows.keys() - source.keys()]
        problems += [f"{surface} {key}: no text" for key in source if not texts[surface].get(key, "").strip()]
        problems += [f"{surface} {key}: English has changed since the export" for key, row in rows.items() if key in source and row.get("en") != source[key]]
    if problems:
        return problems
    out = {repo.values(lang) / name: text for name, text in android_files(repo, lang, texts["android"]).items()}
    english = json.loads((repo.web / "en.json").read_text(encoding="utf-8"))
    landing = json.loads((repo.landing / "en.json").read_text(encoding="utf-8"))
    for path, value in ((repo.web / f"{lang}.json", web_order(english, lang, texts["web"])),
                        (repo.landing / f"{lang}.json", rebuild(copy.deepcopy(landing), texts["landing"]))):
        # No-break spaces are written as \u00a0 so they can be seen in review.
        out[path] = json.dumps(value, ensure_ascii=False, indent=2).replace("\u00a0", "\\u00a0") + "\n"
    repo.values(lang).mkdir(exist_ok=True)
    for path, text in out.items():
        path.write_text(text, encoding="utf-8")
    return []


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Translation packs.")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parent.parent, help=argparse.SUPPRESS)
    commands = parser.add_subparsers(dest="command", required=True)
    out = commands.add_parser("export")
    out.add_argument("--lang", required=True, choices=sorted(PLURALS.keys() - {"en"}))
    out.add_argument("--out", type=Path, required=True)
    back = commands.add_parser("import")
    back.add_argument("pack", type=Path)
    args = parser.parse_args(argv)
    repo = Repo(args.root)
    if args.command == "export":
        pack = export(repo, args.lang)
        args.out.write_text(json.dumps(pack, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        print(f"{args.out}: {sum(len(pack[surface]) for surface in ('android', 'web', 'landing'))} texts")
        return 0
    problems = write_pack(repo, json.loads(args.pack.read_text(encoding="utf-8")))
    for problem in problems:
        print(f"error {problem}")
    print("nothing written" if problems else "written, now run tools/l10n_check.py")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
