package dev.hryshyn.remanence.ui.locale

import java.io.File
import javax.xml.parsers.DocumentBuilderFactory
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.w3c.dom.Element

/** Every string file against docs/copy-style.md: parity, plurals, placeholders and house style. */
class CopyStyleTest {
    private val res = generateSequence(File("").absoluteFile) { it.parentFile }.flatMap { base ->
        sequenceOf(File(base, "src/main/res"), File(base, "app/src/main/res"), File(base, "android/app/src/main/res"))
    }.first { File(it, "values/hold_strings.xml").exists() }

    /** name -> text; plural forms are `name#quantity`, array items `name#index`. */
    private fun copy(locale: String): Map<String, String> = buildMap {
        File(res, locale).listFiles { f -> f.extension == "xml" }!!.sorted().forEach { file ->
            val root = DocumentBuilderFactory.newInstance().newDocumentBuilder().parse(file).documentElement
            root.children().filter { it.getAttribute("translatable") != "false" }.forEach { node ->
                val name = node.getAttribute("name")
                when (node.tagName) {
                    "string" -> if (name != "app_name") put(name, node.textContent)
                    "plurals" -> node.children().forEach { put("$name#${it.getAttribute("quantity")}", it.textContent) }
                    "string-array" -> node.children().forEachIndexed { i, it -> put("$name#$i", it.textContent) }
                }
            }
        }
    }

    private fun Element.children() = (0 until childNodes.length).mapNotNull { childNodes.item(it) as? Element }

    private val en = copy("values")
    private val ru = copy("values-ru")
    private val uk = copy("values-uk")
    /** Every shipped translation, by language tag. */
    private val translations = AppLocale.SHIPPED_TAGS.filter { it != "en" }.associateWith { copy("values-$it") }

    /** CLDR categories a `<plurals>` needs; the same table is in tools/l10n_check.py. */
    private fun pluralForms(tag: String): Set<String> = when (tag) {
        "fr", "es", "it", "pt" -> setOf("one", "many", "other")
        "ru", "uk", "pl", "cs", "sk", "lt" -> setOf("one", "few", "many", "other")
        "ro", "hr" -> setOf("one", "few", "other")
        "sl" -> setOf("one", "two", "few", "other")
        "lv" -> setOf("zero", "one", "other")
        else -> setOf("one", "other")
    }

    @Test fun translationsHaveTheSameKeysPlaceholdersAndAllPluralForms() {
        val holes = Regex("%[1-9]\\$[ds]")
        for ((locale, map) in translations) {
            assertEquals(locale, en.keys.map { it.substringBefore('#') }.toSet(), map.keys.map { it.substringBefore('#') }.toSet())
            map.forEach { (key, text) ->
                val source = en[key] ?: en.getValue(key.substringBefore('#') + "#other")
                assertEquals("$locale $key", holes.findAll(source).map { it.value }.sorted().toList(), holes.findAll(text).map { it.value }.sorted().toList())
            }
            en.keys.filter { it.endsWith("#other") }.map { it.substringBefore('#') }.forEach { name ->
                val forms = map.keys.filter { it.substringBefore('#') == name }.map { it.substringAfter('#') }.toSet()
                assertEquals("$locale $name", pluralForms(locale), forms)
            }
        }
    }

    @Test fun everyStringStartsLowercaseAndHasNoClosingPeriod() {
        // Google's button carries Google's wording; a rule lists "." as a symbol; German nouns are always capitals.
        val exempt = setOf("mvp_google_continue")
        for ((locale, map) in translations + ("en" to en)) map.filterKeys { it !in exempt }.forEach { (key, text) ->
            val first = text.first { it.isLetter() || it == '%' }
            assertFalse("$locale $key: $text", locale != "de" && first.isUpperCase())
            assertFalse("$locale $key: $text", Regex("[^. ]\\.$").containsMatchIn(text))
        }
    }

    @Test fun languagesDoNotLeakIntoEachOtherAndGlossaryHolds() {
        ru.forEach { (key, text) ->
            assertFalse("ru $key: $text", Regex("[іїєґ]|лицев|коллаж", RegexOption.IGNORE_CASE).containsMatchIn(text))
        }
        uk.forEach { (key, text) ->
            assertFalse("uk $key: $text", Regex("[ыэъё]|отримувач|лицьов|колаж", RegexOption.IGNORE_CASE).containsMatchIn(text))
        }
    }
}
