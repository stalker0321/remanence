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

    @Test fun translationsHaveTheSameKeysPlaceholdersAndAllPluralForms() {
        val holes = Regex("%[1-9]\\$[ds]")
        for ((locale, map) in listOf("ru" to ru, "uk" to uk)) {
            assertEquals(locale, en.keys.map { it.substringBefore('#') }.toSet(), map.keys.map { it.substringBefore('#') }.toSet())
            map.forEach { (key, text) ->
                val source = en[key] ?: en.getValue(key.substringBefore('#') + "#other")
                assertEquals("$locale $key", holes.findAll(source).map { it.value }.sorted().toList(), holes.findAll(text).map { it.value }.sorted().toList())
            }
            en.keys.filter { it.endsWith("#other") }.map { it.substringBefore('#') }.forEach { name ->
                for (form in listOf("one", "few", "many", "other")) assertTrue("$locale $name#$form", "$name#$form" in map)
            }
        }
    }

    @Test fun everyStringStartsLowercaseAndHasNoClosingPeriod() {
        // Google's button carries Google's wording; language names keep their own case; a rule lists "." as a symbol.
        val exempt = setOf("mvp_google_continue", "hold_language_english", "hold_language_russian", "hold_language_ukrainian")
        for ((locale, map) in listOf("en" to en, "ru" to ru, "uk" to uk)) map.filterKeys { it !in exempt }.forEach { (key, text) ->
            val first = text.first { it.isLetter() || it == '%' }
            assertFalse("$locale $key: $text", first.isUpperCase())
            assertFalse("$locale $key: $text", Regex("[^. ]\\.$").containsMatchIn(text))
        }
    }

    @Test fun languagesDoNotLeakIntoEachOtherAndGlossaryHolds() {
        ru.filterKeys { !it.startsWith("hold_language_") }.forEach { (key, text) ->
            assertFalse("ru $key: $text", Regex("[іїєґ]|лицев|коллаж", RegexOption.IGNORE_CASE).containsMatchIn(text))
        }
        uk.filterKeys { !it.startsWith("hold_language_") }.forEach { (key, text) ->
            assertFalse("uk $key: $text", Regex("[ыэъё]|отримувач|лицьов|колаж", RegexOption.IGNORE_CASE).containsMatchIn(text))
        }
    }
}
