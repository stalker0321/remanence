package dev.hryshyn.remanence.ui.locale

import androidx.core.os.LocaleListCompat
import java.util.Locale

/**
 * In-app language choice for the discoverable Home/Auth language switch.
 *
 * SYSTEM (empty BCP-47 tag) follows the device locale and is the default and
 * the reset target. Any other entry pins the app to that language regardless
 * of the system setting. Tags are the single source of truth shared by the
 * AppCompat/platform store ([AppLocaleRepository]) and [AppLocaleController].
 *
 * Every planned language is listed, in the web's picker order
 * (`web/src/i18n/languages.ts`): English, then by [endonym], Latin scripts
 * before Greek and Cyrillic. Only those in [SHIPPED_TAGS] are offered.
 *
 * [endonym] is the language's name for itself. It reads the same in every
 * locale, so it lives here and not in the string files.
 */
enum class AppLocale(val languageTag: String, val endonym: String) {
    SYSTEM("", ""),
    ENGLISH("en", "English"),
    CZECH("cs", "Čeština"),
    DANISH("da", "Dansk"),
    GERMAN("de", "Deutsch"),
    ESTONIAN("et", "Eesti"),
    SPANISH("es", "Español"),
    FRENCH("fr", "Français"),
    CROATIAN("hr", "Hrvatski"),
    ITALIAN("it", "Italiano"),
    LATVIAN("lv", "Latviešu"),
    LITHUANIAN("lt", "Lietuvių"),
    HUNGARIAN("hu", "Magyar"),
    DUTCH("nl", "Nederlands"),
    NORWEGIAN("nb", "Norsk bokmål"),
    POLISH("pl", "Polski"),
    PORTUGUESE("pt", "Português"),
    ROMANIAN("ro", "Română"),
    SLOVAK("sk", "Slovenčina"),
    SLOVENIAN("sl", "Slovenščina"),
    FINNISH("fi", "Suomi"),
    SWEDISH("sv", "Svenska"),
    GREEK("el", "Ελληνικά"),
    BULGARIAN("bg", "Български"),
    RUSSIAN("ru", "Русский"),
    UKRAINIAN("uk", "Українська"),
    ;

    /**
     * AppCompat/platform list form. SYSTEM maps to the empty list, which both
     * LocaleManager and AppCompatDelegate interpret as "reset to system".
     * Pure mapping (no statics, no Context): safe in plain unit tests.
     */
    fun toLocaleListCompat(): LocaleListCompat =
        if (this == SYSTEM) {
            LocaleListCompat.getEmptyLocaleList()
        } else {
            LocaleListCompat.create(Locale.forLanguageTag(languageTag))
        }

    companion object {
        /**
         * The languages this build speaks. To ship one: add its `values-<tag>`
         * directory, its tag here and in `res/xml/locales_config.xml`.
         * AppLocaleTest and `tools/l10n_check.py` fail when the three differ.
         */
        val SHIPPED_TAGS: Set<String> = setOf(
            "en", "cs", "da", "de", "et", "es", "fr", "hr", "it", "lv", "lt", "hu", "nl",
            "nb", "pl", "pt", "ro", "sk", "sl", "fi", "sv", "el", "bg", "ru", "uk",
        )

        /** Ordered options as rendered by [LanguageSwitchRow]: SYSTEM, then the shipped languages. */
        val options: List<AppLocale> = entries.filter { it == SYSTEM || it.languageTag in SHIPPED_TAGS }

        /**
         * Resolves a persisted tag. Blank, unknown or not yet shipped tags
         * fall back to SYSTEM so a corrupt or future value can never strand
         * the UI in an untranslated state.
         */
        fun fromLanguageTag(tag: String?): AppLocale {
            if (tag.isNullOrBlank()) return SYSTEM
            return options.firstOrNull { it.languageTag == tag.trim().lowercase() } ?: SYSTEM
        }
    }
}
