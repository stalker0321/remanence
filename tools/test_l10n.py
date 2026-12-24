"""python3 -m unittest tools/test_l10n.py: the checker catches what it should, and packs survive the round trip."""
import contextlib
import io
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import l10n_check as check  # noqa: E402
import l10n_pack as pack  # noqa: E402

COPIED = ("android/app/src/main/res", "web/src/i18n", "web/src/landing/locales", "android/app/src/main/kotlin/dev/hryshyn/remanence/ui/locale")
SAMPLE = {"el": "λέξη", "ru": "слово", "uk": "слово", "bg": "дума"}


class Base(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root)
        for part in COPIED:
            shutil.copytree(ROOT / part, self.root / part, ignore=shutil.ignore_patterns("font", "raw", "drawable*", "mipmap*"))
        self.repo = check.Repo(self.root)

    def run_check(self, *args):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = check.main(["--root", str(self.root), *args])
        return code, out.getvalue()

    def fake(self, lang):
        """A complete pack: one word of the right script and every placeholder of the English line."""
        full = pack.export(self.repo, lang)
        for surface in ("android", "web", "landing"):
            for key, row in full[surface].items():
                holes = check.android_holes(row["en"]).elements() if surface == "android" else check.WEB_HOLE.findall(row["en"])
                row["text"] = " ".join([SAMPLE.get(lang, "l'été \"x\""), *holes])
                if "_" in row["en"]:
                    row["text"] += " _x_" if check.SLANTED.search(row["en"]) else " _"
        full["landing"]["title"]["text"] = "Remanence · x"
        return full


class Checker(Base):
    def assert_error(self, path, old, new, message, lang="ru"):
        file = self.root / path
        text = file.read_text(encoding="utf-8")
        self.assertIn(old, text)
        file.write_text(text.replace(old, new, 1), encoding="utf-8")
        code, out = self.run_check("--lang", lang)
        file.write_text(text, encoding="utf-8")
        self.assertEqual(1, code, out)
        self.assertIn(message, out)

    def test_the_repository_is_clean(self):
        code, out = self.run_check("--all")
        self.assertEqual(0, code, out)

    def test_android(self):
        path = "android/app/src/main/res/values-ru/hold_strings.xml"
        line = '<string name="hold_language_label">язык</string>'
        self.assert_error(path, line, "", "hold_language_label is missing")
        self.assert_error(path, line, line + line, "defined twice")
        self.assert_error(path, line, line.replace("язык", "яз'ык"), "apostrophe")
        self.assert_error(path, line, line.replace("язык", "яз&apos;ык"), "apostrophe")
        self.assert_error(path, line, line.replace("язык", "Язык"), "starts with a capital")
        self.assert_error(path, line, line.replace("язык", "язык."), "closing period")
        self.assert_error(path, line, line.replace("язык", "язык %1$s"), "placeholders %1$s")
        self.assert_error(path, line, line.replace("язык", "яzык"), "mixes alphabets")
        self.assert_error(path, line, line.replace("язык", ""), "is empty")
        self.assert_error(path, line, line.replace("</string>", ""), "invalid XML")
        self.assert_error(path, line, line + '<string name="extra">да</string>', "extra is not in English")
        path = "android/app/src/main/res/values-ru/ordered_postcard_strings.xml"
        self.assert_error(path, '<item quantity="few">%1$d марки</item>', "", 'needs quantity="few"')
        self.assert_error(path, 'quantity="few">%1$d марки', 'quantity="two">%1$d марки', 'quantity="two" does not exist')
        self.assert_error(path, "%1$d марка<", "%d марка<", "placeholders %d")

    def test_web_and_landing(self):
        path = "web/src/i18n/locales/ru.json"
        self.assert_error(path, '"composerPrev"', '"composerPreviously"', "composerPrev is missing")
        self.assert_error(path, "вариант {index} из {total}", "вариант {index} из {all}", "placeholders {all} {index}")
        self.assert_error(path, "ветка {branch}", "ветка {branch} }", "broken placeholder")
        self.assert_error(path, '"composerPrev": ', '"composerPrev": "а", "composerPrev": ', "defined twice")
        self.assert_error(path, '"orderedPostcardsFew"', '"orderedPostcardsTwo"', "orderedPostcardsFew is missing")
        self.assert_error(path, "открытка с кодом", "_открытка_ с кодом", "_slanted_ marks")
        path = "web/src/landing/locales/ru.json"
        self.assert_error(path, "внутри кое-что спрятано", "внутри голос", "must not say what is inside")
        self.assert_error(path, '    "Рим",\n', "", "cities[3] is missing")
        self.assert_error(path, '"Мне пришла открытка"', '"Мне пришла открытка по почте"', "21 at most")

    def test_registries(self):
        shutil.copytree(self.repo.values("ru"), self.repo.values("bg"))
        code, out = self.run_check("--all")
        self.assertEqual(1, code)
        self.assertIn("AppLocale.SHIPPED_TAGS: differs", out)
        self.assertIn("locales_config.xml: differs", out)

    def test_a_language_without_files_fails_when_asked_for(self):
        missing = next((lang for lang in check.PLURALS if not self.repo.values(lang).is_dir()), None)
        if missing is None:
            self.skipTest("every language is translated")
        self.assertEqual(1, self.run_check("--lang", missing)[0])


class Packs(Base):
    def test_a_translated_language_survives_the_round_trip(self):
        for lang in ("ru", "uk"):
            files = [*self.repo.values(lang).glob("*.xml"), self.repo.web / f"{lang}.json", self.repo.landing / f"{lang}.json"]
            before = pack.export(self.repo, lang)
            for file in files:
                file.unlink()
            self.assertEqual([], pack.write_pack(self.repo, before))
            self.assertEqual(before, pack.export(self.repo, lang))
            self.assertEqual({file.name for file in files}, {file.name for file in files if file.is_file()})

    def test_every_planned_language_imports_cleanly(self):
        for lang in check.PLURALS.keys() - {"en", "ru", "uk"}:
            self.assertEqual([], pack.write_pack(self.repo, self.fake(lang)), lang)
            code, out = self.run_check("--quiet", "--lang", lang)
            self.assertEqual(0, code, out)

    def test_an_incomplete_pack_writes_nothing(self):
        broken = self.fake("de")
        broken["web"]["composerPrev"]["text"] = " "
        broken["web"]["nope"] = {"text": "x"}
        problems = pack.write_pack(self.repo, broken)
        self.assertIn("web composerPrev: no text", problems)
        self.assertIn("web nope: not in English", problems)
        self.assertFalse((self.repo.web / "de.json").exists() and not (ROOT / "web/src/i18n/locales/de.json").exists())


if __name__ == "__main__":
    unittest.main()
