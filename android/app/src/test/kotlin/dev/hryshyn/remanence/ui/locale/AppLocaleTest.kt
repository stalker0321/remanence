package dev.hryshyn.remanence.ui.locale

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Pure mapping contract for the in-app language switch: BCP-47 tags are the
 * single source of truth, SYSTEM is the blank-tag default/reset, and unknown
 * input can never strand the UI outside the shipped languages. The shipped
 * list, the `values-<tag>` directories and the system's list are one set.
 */
class AppLocaleTest {

    @Test
    fun supportedLocalesMapToBcp47Tags() {
        assertEquals("", AppLocale.SYSTEM.languageTag)
        assertEquals("en", AppLocale.ENGLISH.languageTag)
        assertEquals("ru", AppLocale.RUSSIAN.languageTag)
        assertEquals("uk", AppLocale.UKRAINIAN.languageTag)
    }

    @Test
    fun optionsAreSystemThenExactlyTheShippedLanguages() {
        assertEquals(listOf(AppLocale.SYSTEM, AppLocale.ENGLISH), AppLocale.options.take(2))
        assertEquals(AppLocale.SHIPPED_TAGS, AppLocale.options.drop(1).map { it.languageTag }.toSet())
        assertEquals(AppLocale.options.sorted(), AppLocale.options)
    }

    @Test
    fun shippedLanguagesHaveStringsAndAreInTheSystemList() {
        val res = generateSequence(File("").absoluteFile) { it.parentFile }.flatMap { base ->
            sequenceOf(File(base, "src/main/res"), File(base, "app/src/main/res"), File(base, "android/app/src/main/res"))
        }.first { File(it, "xml/locales_config.xml").exists() }
        val folders = res.list()!!.mapNotNull { Regex("values-([a-z]{2})").matchEntire(it)?.groupValues?.get(1) }
        assertEquals(AppLocale.SHIPPED_TAGS, folders.toSet() + "en")
        val system = Regex("android:name=\"([^\"]+)\"").findAll(File(res, "xml/locales_config.xml").readText())
        assertEquals(AppLocale.SHIPPED_TAGS, system.map { it.groupValues[1] }.toSet())
    }

    @Test
    fun everyPlannedLanguageHasItsOwnTagAndName() {
        val planned = AppLocale.entries - AppLocale.SYSTEM
        assertEquals(25, planned.size)
        assertEquals(25, planned.map { it.languageTag }.toSet().size)
        assertEquals(25, planned.map { it.endonym }.toSet().size)
        assertTrue(planned.all { it.endonym.isNotBlank() && it.endonym.first().isUpperCase() })
    }

    @Test
    fun fromTagRoundTripsEverySupportedTag() {
        for (locale in AppLocale.options) {
            assertEquals(locale, AppLocale.fromLanguageTag(locale.languageTag))
        }
    }

    @Test
    fun blankTagMeansSystemDefault() {
        assertEquals(AppLocale.SYSTEM, AppLocale.fromLanguageTag(null))
        assertEquals(AppLocale.SYSTEM, AppLocale.fromLanguageTag(""))
        assertEquals(AppLocale.SYSTEM, AppLocale.fromLanguageTag("   "))
    }

    @Test
    fun unknownTagFallsBackToSystem() {
        assertEquals(AppLocale.SYSTEM, AppLocale.fromLanguageTag("ja"))
        assertEquals(AppLocale.SYSTEM, AppLocale.fromLanguageTag("zh-TW"))
        assertEquals(AppLocale.SYSTEM, AppLocale.fromLanguageTag("xx"))
    }

    @Test
    fun tagMatchingIsCaseInsensitiveAndTrimmed() {
        assertEquals(AppLocale.RUSSIAN, AppLocale.fromLanguageTag(" RU "))
        assertEquals(AppLocale.UKRAINIAN, AppLocale.fromLanguageTag("UK"))
        assertEquals(AppLocale.ENGLISH, AppLocale.fromLanguageTag("En"))
    }

    @Test
    fun plannedButNotShippedTagFallsBackToSystem() {
        for (locale in AppLocale.entries - AppLocale.options.toSet()) {
            assertEquals(AppLocale.SYSTEM, AppLocale.fromLanguageTag(locale.languageTag))
        }
    }

    @Test
    fun systemMapsToEmptyListForReset() {
        assertTrue(AppLocale.SYSTEM.toLocaleListCompat().isEmpty)
    }

    @Test
    fun englishRussianUkrainianMapToSingleBareTags() {
        assertEquals("en", AppLocale.ENGLISH.toLocaleListCompat().toLanguageTags())
        assertEquals("ru", AppLocale.RUSSIAN.toLocaleListCompat().toLanguageTags())
        assertEquals("uk", AppLocale.UKRAINIAN.toLocaleListCompat().toLanguageTags())
    }
}
