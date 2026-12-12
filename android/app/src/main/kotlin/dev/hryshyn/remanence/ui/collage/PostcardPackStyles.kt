package dev.hryshyn.remanence.ui.collage

import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.ui.collage.StyleRegistry.BrandCase
import dev.hryshyn.remanence.ui.collage.StyleRegistry.Palette
import dev.hryshyn.remanence.ui.collage.StyleRegistry.Style
import dev.hryshyn.remanence.ui.collage.StyleRegistry.TextStyle
import dev.hryshyn.remanence.ui.collage.StyleRegistry.Wordmark

/**
 * The two founder-approved postcard packs (12 December 2026): twelve styles for
 * grammars 28–32 and twelve for grammars 33–37, three or two per grammar. The
 * site's `styles.json` carries the same records and `style-digests-v1.json`
 * pins their STYD01 digests on both platforms.
 *
 * Pack 1 was authored in canvas units, so its records are normalised to the
 * registry's own: palette hex lower-cased, tracking converted from px to em
 * (px / brand size, three decimals), fractional sizes rounded (10.5 → 11,
 * 16.5 → 17) and the four StudyMono 700 roles set in StudyMono 400, the only
 * bundled mono face. Pack 2 is copied verbatim (its digests match the pack).
 */
internal const val PACK1_VERSION = "postcards-1-v1"
internal const val PACK2_VERSION = "postcards-2-v1"

internal fun pack1Styles(): List<Style> = listOf(
    // Лён
    Style(
        id = "salt-linen", version = PACK1_VERSION, grammar = 28,
        palette = Palette("#fbf5e9", "#302620", "#af3821", "#fff8ed", "#ede0ca", "#cd5734"),
        brand = TextStyle("StudySerif", 26, 700, false),
        sender = TextStyle("StudyMono", 10, 400, false),
        note = TextStyle("StudySerif", 19, 400, true),
        music = TextStyle("StudySans", 15, 700, false),
        tracking = -0.035, surfaceMode = "soft",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#302620", align = GeneratorExpression.MarkAlign.LEFT),
    ),
    // Эгейский
    Style(
        id = "aegean", version = PACK1_VERSION, grammar = 28,
        palette = Palette("#ddebed", "#122f41", "#215666", "#f3faf5", "#bed7dd", "#598792"),
        brand = TextStyle("StudySans", 23, 700, false),
        sender = TextStyle("StudySerif", 13, 400, true),
        note = TextStyle("StudySans", 15, 400, false),
        music = TextStyle("StudyMono", 13, 400, false),
        tracking = -0.034, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.LOWER, ink = "#122f41", align = GeneratorExpression.MarkAlign.LEFT),
    ),
    // Уголь
    Style(
        id = "carbon-print", version = PACK1_VERSION, grammar = 28,
        palette = Palette("#232523", "#f4ebd8", "#f2b981", "#292420", "#373b37", "#d29065"),
        brand = TextStyle("Narrow", 22, 700, false),
        sender = TextStyle("StudyMono", 10, 400, false),
        note = TextStyle("StudySerif", 18, 400, false),
        music = TextStyle("StudySerif", 17, 700, false),
        tracking = 0.027, surfaceMode = "edge",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#f4ebd8", align = GeneratorExpression.MarkAlign.LEFT),
    ),
    // Селадон
    Style(
        id = "celadon-mist", version = PACK1_VERSION, grammar = 29,
        palette = Palette("#e5efdf", "#22342b", "#305344", "#fafaef", "#f4f7e9", "#719477"),
        brand = TextStyle("StudySerif", 24, 400, false),
        sender = TextStyle("StudySans", 11, 400, false),
        note = TextStyle("StudySerif", 18, 400, true),
        music = TextStyle("StudySans", 14, 700, false),
        tracking = -0.025, surfaceMode = "raised",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#22342b", align = GeneratorExpression.MarkAlign.LEFT),
    ),
    // Глина
    Style(
        id = "clay-veil", version = PACK1_VERSION, grammar = 29,
        palette = Palette("#f6ddd1", "#53252b", "#77333b", "#fff0dc", "#fbe9dc", "#c67867"),
        brand = TextStyle("StudyMono", 14, 400, false),
        sender = TextStyle("StudySerif", 12, 400, false),
        note = TextStyle("StudySerif", 19, 400, false),
        music = TextStyle("StudySerif", 16, 400, true),
        tracking = 0.089, surfaceMode = "soft",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#77333b", align = GeneratorExpression.MarkAlign.RIGHT, swapWithSender = true),
    ),
    // Кедр
    Style(
        id = "kyoto-cedar", version = PACK1_VERSION, grammar = 30,
        palette = Palette("#f0e7d5", "#38221b", "#703529", "#fbf0d9", "#d9c9ac", "#b64831"),
        brand = TextStyle("Narrow", 25, 700, false),
        sender = TextStyle("StudyMono", 11, 400, false),
        note = TextStyle("StudySerif", 19, 400, false),
        music = TextStyle("StudySans", 16, 700, false),
        tracking = 0.018, surfaceMode = "edge",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#38221b", align = GeneratorExpression.MarkAlign.LEFT, orientation = GeneratorExpression.MarkOrientation.VERTICAL_UP),
    ),
    // Дымка
    Style(
        id = "violet-fog", version = PACK1_VERSION, grammar = 30,
        palette = Palette("#e8e3f7", "#2b2551", "#443775", "#f7f3ff", "#d4cceb", "#9184c3"),
        brand = TextStyle("StudySerif", 29, 400, true),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySans", 16, 400, false),
        music = TextStyle("StudySerif", 18, 400, true),
        tracking = -0.03, surfaceMode = "soft",
        wordmark = Wordmark(BrandCase.LOWER, ink = "#2b2551", align = GeneratorExpression.MarkAlign.CENTER, orientation = GeneratorExpression.MarkOrientation.VERTICAL_UP),
    ),
    // Киноварь
    Style(
        id = "red-sun", version = PACK1_VERSION, grammar = 31,
        palette = Palette("#fff5db", "#302826", "#b32b16", "#fff8e4", "#f6dfc4", "#df4526"),
        brand = TextStyle("StudySerif", 34, 700, false),
        sender = TextStyle("StudyMono", 10, 400, false),
        note = TextStyle("StudySerif", 19, 400, false),
        music = TextStyle("StudyMono", 12, 400, false),
        tracking = -0.042, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#b32b16", align = GeneratorExpression.MarkAlign.LEFT),
    ),
    // Серебро
    Style(
        id = "silver-tide", version = PACK1_VERSION, grammar = 31,
        palette = Palette("#c9d0da", "#162336", "#1c3048", "#f7fafc", "#dfe4eb", "#586881"),
        brand = TextStyle("StudyMono", 21, 400, false),
        sender = TextStyle("StudySerif", 12, 400, true),
        note = TextStyle("StudySerif", 18, 400, true),
        music = TextStyle("StudyMono", 12, 400, false),
        tracking = -0.021, surfaceMode = "edge",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#162336", align = GeneratorExpression.MarkAlign.RIGHT, swapWithSender = true),
    ),
    // Инжир
    Style(
        id = "fig-leaf", version = PACK1_VERSION, grammar = 31,
        palette = Palette("#353e25", "#f5f5cc", "#d9e9b3", "#253119", "#475033", "#eeb36a"),
        brand = TextStyle("StudySerif", 32, 400, false),
        sender = TextStyle("StudyMono", 10, 400, false),
        note = TextStyle("StudyMono", 13, 400, false),
        music = TextStyle("StudySerif", 14, 700, false),
        tracking = -0.029, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.LOWER, ink = "#f5f5cc", align = GeneratorExpression.MarkAlign.LEFT),
    ),
    // Олива
    Style(
        id = "olive-stone", version = PACK1_VERSION, grammar = 32,
        palette = Palette("#ddd9be", "#352c20", "#504c2d", "#fcf7e6", "#f8f0d8", "#a38a56"),
        brand = TextStyle("StudySans", 20, 700, false),
        sender = TextStyle("StudyMono", 10, 400, false),
        note = TextStyle("StudySerif", 16, 400, true),
        music = TextStyle("StudySerif", 17, 700, false),
        tracking = -0.031, surfaceMode = "raised",
        wordmark = Wordmark(BrandCase.LOWER, ink = "#352c20", align = GeneratorExpression.MarkAlign.LEFT),
    ),
    // Хурма
    Style(
        id = "persimmon", version = PACK1_VERSION, grammar = 32,
        palette = Palette("#f6ce99", "#472211", "#7b3319", "#fff1d9", "#ffe9c5", "#ce6032"),
        brand = TextStyle("StudySerif", 21, 700, false),
        sender = TextStyle("StudySans", 11, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySans", 15, 700, false),
        tracking = -0.031, surfaceMode = "raised",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#472211", align = GeneratorExpression.MarkAlign.RIGHT, swapWithSender = true),
    ),
)

internal fun pack2Styles(): List<Style> = listOf(
    // Петроль
    Style(
        id = "porto-petrol", version = PACK2_VERSION, grammar = 33,
        palette = Palette("#073e42", "#fff4da", "#ffc070", "#202b26", "#125157", "#ffd594"),
        brand = TextStyle("StudySerif", 36, 400, true),
        sender = TextStyle("StudyMono", 14, 400, false),
        note = TextStyle("StudySerif", 19, 400, true),
        music = TextStyle("StudySerif", 26, 700, false),
        tracking = -0.035, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#ffd594"),
    ),
    // Шафран
    Style(
        id = "turmeric-reel", version = PACK2_VERSION, grammar = 33,
        palette = Palette("#f4b82f", "#301e0c", "#271d26", "#fff0b6", "#f6cc62", "#4a220b"),
        brand = TextStyle("Narrow", 32, 700, false),
        sender = TextStyle("StudySans", 15, 700, false),
        note = TextStyle("StudySans", 16, 400, false),
        music = TextStyle("Narrow", 25, 700, false),
        tracking = -0.012, surfaceMode = "edge",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#301e0c"),
    ),
    // Пленэр
    Style(
        id = "daylight-blue", version = PACK2_VERSION, grammar = 33,
        palette = Palette("#99c5f1", "#102658", "#172f72", "#fbf3de", "#acd2f8", "#132f70"),
        brand = TextStyle("Gothic", 30, 700, false),
        sender = TextStyle("StudySans", 15, 400, false),
        note = TextStyle("StudySerif", 18, 400, false),
        music = TextStyle("Gothic", 23, 700, false),
        tracking = -0.045, surfaceMode = "soft",
        wordmark = Wordmark(BrandCase.LOWER, ink = "#102658"),
    ),
    // Кобальт
    Style(
        id = "reflex-blue", version = PACK2_VERSION, grammar = 34,
        palette = Palette("#243cab", "#fff9d8", "#f9d969", "#151b41", "#12226e", "#fbf5ce"),
        brand = TextStyle("Gothic", 29, 700, false),
        sender = TextStyle("StudySans", 15, 400, false),
        note = TextStyle("StudySans", 17, 700, false),
        music = TextStyle("Gothic", 22, 700, false),
        tracking = -0.045, surfaceMode = "edge",
        wordmark = Wordmark(BrandCase.LOWER, ink = "#f9d969"),
    ),
    // Гуава
    Style(
        id = "pink-guava", version = PACK2_VERSION, grammar = 34,
        palette = Palette("#ff8897", "#350d28", "#431130", "#ffe6bb", "#ffb2aa", "#561631"),
        brand = TextStyle("StudySerif", 33, 700, false),
        sender = TextStyle("StudySerif", 17, 400, true),
        note = TextStyle("StudySerif", 20, 400, true),
        music = TextStyle("StudySerif", 24, 700, false),
        tracking = -0.04, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#350d28"),
    ),
    // Бордо
    Style(
        id = "opera-wine", version = PACK2_VERSION, grammar = 35,
        palette = Palette("#711632", "#ffe5e3", "#ffb9cf", "#460e2b", "#50112c", "#ffd0b5"),
        brand = TextStyle("StudySerif", 65, 700, false),
        sender = TextStyle("StudySerif", 19, 400, true),
        note = TextStyle("StudySerif", 34, 400, true),
        music = TextStyle("StudySerif", 29, 700, false),
        tracking = -0.06, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#ffe5e3"),
    ),
    // Абрикос
    Style(
        id = "apricot-press", version = PACK2_VERSION, grammar = 35,
        palette = Palette("#ff995c", "#341329", "#301331", "#ffe5b0", "#ffba80", "#441126"),
        brand = TextStyle("Narrow", 59, 700, false),
        sender = TextStyle("StudyMono", 15, 400, false),
        note = TextStyle("Narrow", 34, 700, false),
        music = TextStyle("StudySans", 25, 700, false),
        tracking = -0.03, surfaceMode = "edge",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#341329"),
    ),
    // Шалфей
    Style(
        id = "willow-chalk", version = PACK2_VERSION, grammar = 36,
        palette = Palette("#95bc9e", "#102f24", "#173f34", "#e5ffd9", "#b8d5bd", "#26503c"),
        brand = TextStyle("StudySerif", 36, 400, false),
        sender = TextStyle("StudySerif", 18, 400, true),
        note = TextStyle("StudySerif", 21, 400, false),
        music = TextStyle("StudySerif", 24, 400, false),
        tracking = -0.035, surfaceMode = "soft",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#102f24"),
    ),
    // Травертин
    Style(
        id = "sunlit-travertine", version = PACK2_VERSION, grammar = 36,
        palette = Palette("#f8e9ac", "#1d253c", "#2541a2", "#f8f6d0", "#fff5cc", "#253996"),
        brand = TextStyle("StudySerif", 39, 400, true),
        sender = TextStyle("StudyMono", 15, 400, false),
        note = TextStyle("StudySans", 17, 400, false),
        music = TextStyle("StudySerif", 24, 400, true),
        tracking = -0.035, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#253996"),
    ),
    // Хвоя
    Style(
        id = "pine-velvet", version = PACK2_VERSION, grammar = 36,
        palette = Palette("#113a21", "#f1ffd9", "#cde978", "#153018", "#1d4b30", "#dbf59b"),
        brand = TextStyle("Gothic", 33, 400, false),
        sender = TextStyle("StudySans", 15, 700, false),
        note = TextStyle("StudySerif", 21, 400, true),
        music = TextStyle("Gothic", 21, 400, false),
        tracking = -0.045, surfaceMode = "edge",
        wordmark = Wordmark(BrandCase.LOWER, ink = "#dbf59b"),
    ),
    // Эспрессо
    Style(
        id = "coffee-flash", version = PACK2_VERSION, grammar = 37,
        palette = Palette("#301813", "#fff0ce", "#ff8349", "#30140f", "#492a1d", "#ffd186"),
        brand = TextStyle("Narrow", 53, 700, false),
        sender = TextStyle("StudyMono", 15, 400, false),
        note = TextStyle("StudySans", 17, 400, false),
        music = TextStyle("Narrow", 25, 700, false),
        tracking = -0.02, surfaceMode = "edge",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#ff8349"),
    ),
    // Слива
    Style(
        id = "violet-smoke", version = PACK2_VERSION, grammar = 37,
        palette = Palette("#462950", "#fff1fd", "#e6b9ff", "#3f1548", "#57385f", "#f4ced5"),
        brand = TextStyle("StudySerif", 61, 400, true),
        sender = TextStyle("StudySans", 16, 400, false),
        note = TextStyle("StudySerif", 20, 400, true),
        music = TextStyle("StudySerif", 23, 400, false),
        tracking = -0.05, surfaceMode = "soft",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#e6b9ff"),
    ),
)
