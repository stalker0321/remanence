package dev.hryshyn.remanence.ui.collage

import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.ui.collage.StyleRegistry.BackTones
import dev.hryshyn.remanence.ui.collage.StyleRegistry.BrandCase
import dev.hryshyn.remanence.ui.collage.StyleRegistry.Palette
import dev.hryshyn.remanence.ui.collage.StyleRegistry.Style
import dev.hryshyn.remanence.ui.collage.StyleRegistry.TextStyle
import dev.hryshyn.remanence.ui.collage.StyleRegistry.Wordmark

/**
 * The founder-approved postcard packs (12 December 2026): twelve styles
 * each for grammars 28–32, 33–37 and 38–42, three or two per grammar, and
 * eight for grammars 43–45; and pack 5 (22 December), twelve for grammars 46–50;
 * and pack 6 (24 December), five each for grammars 51 and 52;
 * and pack 7 (29 December), seven or eight each for grammars 53–59. The
 * site's `styles.json` carries the same records and `style-digests-v1.json`
 * pins their STYD01 digests on both platforms.
 *
 * Pack 1 was authored in canvas units, so its records are normalised to the
 * registry's own: palette hex lower-cased, tracking converted from px to em
 * (px / brand size, three decimals), fractional sizes rounded (10.5 → 11,
 * 16.5 → 17) and the four StudyMono 700 roles set in StudyMono 400, the only
 * bundled mono face. Packs 2 and 3 are copied verbatim (their digests match the packs).
 * Pack 4 is copied verbatim; its wordmark carries the palette ink and the
 * plan's centred alignment (g43's brand runs vertical-up, as its plan does).
 */
internal const val PACK1_VERSION = "postcards-1-v1"
internal const val PACK2_VERSION = "postcards-2-v1"
internal const val PACK3_VERSION = "postcards-3-v1"
internal const val PACK4_VERSION = "postcards-4-v1"
internal const val PACK5_VERSION = "postcards-5-v1"
internal const val PACK6_VERSION = "postcards-6-v1"
internal const val PACK7_VERSION = "postcards-7-v1"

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

internal fun pack3Styles(): List<Style> = listOf(
    // Лак
    Style(
        id = "lacquer-cut", version = PACK3_VERSION, grammar = 38,
        palette = Palette("#bb1027", "#fff7ed", "#ffe6ac", "#331424", "#960c25", "#f4dac0"),
        brand = TextStyle("Narrow", 73, 700, false),
        sender = TextStyle("StudyMono", 15, 400, false),
        note = TextStyle("StudySerif", 21, 400, true),
        music = TextStyle("StudySans", 26, 700, false),
        tracking = -0.032, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#fff7ed", align = GeneratorExpression.MarkAlign.LEFT, orientation = GeneratorExpression.MarkOrientation.VERTICAL_DOWN),
    ),
    // Полюс
    Style(
        id = "polar-cut", version = PACK3_VERSION, grammar = 38,
        palette = Palette("#a6f1ee", "#131c2d", "#18254b", "#bdeaff", "#80dbda", "#17275a"),
        brand = TextStyle("Gothic", 71, 400, false),
        sender = TextStyle("StudySans", 17, 700, false),
        note = TextStyle("StudySans", 18, 400, false),
        music = TextStyle("StudySerif", 26, 700, false),
        tracking = -0.062, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.LOWER, ink = "#131c2d", align = GeneratorExpression.MarkAlign.RIGHT, orientation = GeneratorExpression.MarkOrientation.VERTICAL_DOWN),
    ),
    // Тушь
    Style(
        id = "sumi-cut", version = PACK3_VERSION, grammar = 38,
        palette = Palette("#111112", "#fcf4d6", "#ebebf0", "#1b1622", "#313236", "#f9edbe"),
        brand = TextStyle("StudySerif", 76, 700, false),
        sender = TextStyle("StudySerif", 19, 400, true),
        note = TextStyle("StudySerif", 21, 400, false),
        music = TextStyle("Narrow", 31, 700, false),
        tracking = -0.044, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#fcf4d6", align = GeneratorExpression.MarkAlign.CENTER, orientation = GeneratorExpression.MarkOrientation.VERTICAL_DOWN),
    ),
    // Цианотипия
    Style(
        id = "celluloid-ink", version = PACK3_VERSION, grammar = 39,
        palette = Palette("#06204c", "#e3efff", "#a0ddff", "#001e43", "#17396c", "#a2ddff"),
        brand = TextStyle("StudySans", 61, 400, false),
        sender = TextStyle("StudyMono", 15, 400, false),
        note = TextStyle("StudySerif", 20, 400, false),
        music = TextStyle("Gothic", 23, 700, false),
        tracking = -0.061, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.LOWER, ink = "#e3efff", align = GeneratorExpression.MarkAlign.LEFT),
    ),
    // Люминофор
    Style(
        id = "neon-reel", version = PACK3_VERSION, grammar = 39,
        palette = Palette("#f3ff70", "#222605", "#282732", "#fff686", "#e5f981", "#292e06"),
        brand = TextStyle("Narrow", 62, 700, false),
        sender = TextStyle("Gothic", 16, 400, false),
        note = TextStyle("StudySans", 18, 700, false),
        music = TextStyle("Narrow", 27, 700, false),
        tracking = -0.012, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#222605", align = GeneratorExpression.MarkAlign.RIGHT),
    ),
    // Бассейн
    Style(
        id = "pool-step", version = PACK3_VERSION, grammar = 40,
        palette = Palette("#1d55e4", "#fffad7", "#fdaaa6", "#2c1426", "#143bc3", "#ead5c2"),
        brand = TextStyle("Gothic", 49, 700, false),
        sender = TextStyle("StudySerif", 18, 400, false),
        note = TextStyle("StudySans", 21, 700, false),
        music = TextStyle("StudySerif", 26, 700, false),
        tracking = -0.055, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.LOWER, ink = "#fffad7", align = GeneratorExpression.MarkAlign.RIGHT),
    ),
    // Фисташка
    Style(
        id = "pistachio-step", version = PACK3_VERSION, grammar = 40,
        palette = Palette("#c6ee8f", "#382119", "#813521", "#fcf4e6", "#b1dd73", "#742c21"),
        brand = TextStyle("StudySerif", 51, 400, true),
        sender = TextStyle("StudyMono", 15, 400, false),
        note = TextStyle("StudySerif", 22, 400, false),
        music = TextStyle("StudySans", 24, 700, false),
        tracking = -0.022, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#813521", align = GeneratorExpression.MarkAlign.LEFT),
    ),
    // Ирис
    Style(
        id = "radio-iris", version = PACK3_VERSION, grammar = 41,
        palette = Palette("#341595", "#f3bdff", "#ffb8e5", "#2b0d45", "#280d64", "#efdcff"),
        brand = TextStyle("Gothic", 61, 700, false),
        sender = TextStyle("StudyMono", 15, 400, false),
        note = TextStyle("StudySerif", 22, 400, false),
        music = TextStyle("StudySans", 29, 700, false),
        tracking = -0.063, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.LOWER, ink = "#f3bdff", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Жадеит
    Style(
        id = "mint-vinyl", version = PACK3_VERSION, grammar = 41,
        palette = Palette("#005040", "#f6ffd3", "#e4ffa3", "#133226", "#013f33", "#dcffa0"),
        brand = TextStyle("StudySerif", 62, 400, true),
        sender = TextStyle("StudySans", 16, 700, false),
        note = TextStyle("StudySerif", 23, 400, true),
        music = TextStyle("StudySerif", 30, 700, false),
        tracking = -0.044, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#f6ffd3", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Фуксия
    Style(
        id = "rose-vinyl", version = PACK3_VERSION, grammar = 41,
        palette = Palette("#feacd9", "#38104e", "#6a104e", "#fffce3", "#f699c8", "#321838"),
        brand = TextStyle("Narrow", 61, 700, false),
        sender = TextStyle("Gothic", 16, 400, false),
        note = TextStyle("StudyMono", 17, 400, false),
        music = TextStyle("Narrow", 32, 700, false),
        tracking = -0.006, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#38104e", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Базальт
    Style(
        id = "volcanic-proof", version = PACK3_VERSION, grammar = 42,
        palette = Palette("#231e31", "#ffd4b5", "#ffa362", "#2b1d2b", "#513342", "#eeac7b"),
        brand = TextStyle("StudySerif", 59, 400, false),
        sender = TextStyle("StudyMono", 15, 400, false),
        note = TextStyle("StudySerif", 22, 400, true),
        music = TextStyle("StudySans", 25, 700, false),
        tracking = -0.052, surfaceMode = "edge",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#ffd4b5", align = GeneratorExpression.MarkAlign.LEFT),
    ),
    // Калька
    Style(
        id = "iris-proof", version = PACK3_VERSION, grammar = 42,
        palette = Palette("#cfcaff", "#2e145e", "#821746", "#ffe7fc", "#a9a3df", "#3d256d"),
        brand = TextStyle("StudySans", 51, 700, false),
        sender = TextStyle("Gothic", 16, 400, false),
        note = TextStyle("StudySans", 19, 400, false),
        music = TextStyle("StudySerif", 24, 400, true),
        tracking = -0.06, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#821746", align = GeneratorExpression.MarkAlign.CENTER),
    ),
)

internal fun pack4Styles(): List<Style> = listOf(
    // Спритц
    Style(
        id = "amalfi-spritz", version = PACK4_VERSION, grammar = 43,
        palette = Palette("#fff0cd", "#1a211c", "#ff5028", "#1b130f", "#fff0cd", "#1a211c"),
        brand = TextStyle("Narrow", 59, 700, false),
        sender = TextStyle("StudySans", 14, 700, false),
        note = TextStyle("StudySerif", 25, 400, true),
        music = TextStyle("StudySans", 18, 700, false),
        tracking = -0.018, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#1a211c", align = GeneratorExpression.MarkAlign.CENTER, orientation = GeneratorExpression.MarkOrientation.VERTICAL_UP),
    ),
    // Семафор
    Style(
        id = "marina-signal", version = PACK4_VERSION, grammar = 43,
        palette = Palette("#a4dcf7", "#422321", "#602527", "#fffd99", "#a4dcf7", "#422321"),
        brand = TextStyle("StudySans", 56, 700, false),
        sender = TextStyle("StudySans", 15, 400, false),
        note = TextStyle("Narrow", 24, 700, false),
        music = TextStyle("StudySerif", 21, 400, true),
        tracking = -0.038, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.LOWER, ink = "#422321", align = GeneratorExpression.MarkAlign.CENTER, orientation = GeneratorExpression.MarkOrientation.VERTICAL_UP),
    ),
    // Фондан
    Style(
        id = "fondente", version = PACK4_VERSION, grammar = 43,
        palette = Palette("#382421", "#ffcad9", "#ffcad9", "#382421", "#382421", "#ffcad9"),
        brand = TextStyle("StudySerif", 62, 400, true),
        sender = TextStyle("StudySans", 14, 400, false),
        note = TextStyle("StudySans", 19, 700, false),
        music = TextStyle("Narrow", 21, 700, false),
        tracking = -0.018, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#ffcad9", align = GeneratorExpression.MarkAlign.CENTER, orientation = GeneratorExpression.MarkOrientation.VERTICAL_UP),
    ),
    // Орхидея
    Style(
        id = "dusk-orchid", version = PACK4_VERSION, grammar = 44,
        palette = Palette("#1f172a", "#e9cbff", "#c8a6ff", "#211433", "#1f172a", "#e9cbff"),
        brand = TextStyle("StudySerif", 69, 400, true),
        sender = TextStyle("StudySans", 14, 400, false),
        note = TextStyle("StudySerif", 22, 400, true),
        music = TextStyle("StudySans", 17, 700, false),
        tracking = -0.024, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#e9cbff", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Камелия
    Style(
        id = "camellia-screen", version = PACK4_VERSION, grammar = 44,
        palette = Palette("#fbb5bd", "#67082d", "#870e3b", "#fff0c1", "#fbb5bd", "#67082d"),
        brand = TextStyle("StudySans", 52, 700, false),
        sender = TextStyle("StudySans", 14, 700, false),
        note = TextStyle("StudySans", 20, 400, false),
        music = TextStyle("Narrow", 22, 700, false),
        tracking = -0.04, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#67082d", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Натрий
    Style(
        id = "station-sodium", version = PACK4_VERSION, grammar = 44,
        palette = Palette("#ffac31", "#172654", "#12275c", "#ffd768", "#ffac31", "#172654"),
        brand = TextStyle("Narrow", 71, 700, false),
        sender = TextStyle("StudySans", 14, 700, false),
        note = TextStyle("Narrow", 23, 700, false),
        music = TextStyle("StudySans", 18, 400, false),
        tracking = -0.028, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#172654", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Арника
    Style(
        id = "arnica-lens", version = PACK4_VERSION, grammar = 45,
        palette = Palette("#e3f56a", "#152e25", "#142e27", "#eeff8c", "#e3f56a", "#152e25"),
        brand = TextStyle("StudySans", 50, 700, false),
        sender = TextStyle("StudySans", 14, 700, false),
        note = TextStyle("StudySerif", 24, 400, true),
        music = TextStyle("StudySans", 19, 700, false),
        tracking = -0.04, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#152e25", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Морена
    Style(
        id = "glacier-rust", version = PACK4_VERSION, grammar = 45,
        palette = Palette("#09454d", "#e2f0fe", "#f8ac7c", "#452113", "#09454d", "#e2f0fe"),
        brand = TextStyle("StudySerif", 67, 400, true),
        sender = TextStyle("StudySans", 14, 400, false),
        note = TextStyle("StudySans", 19, 700, false),
        music = TextStyle("StudySerif", 22, 400, true),
        tracking = -0.02, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.LOWER, ink = "#e2f0fe", align = GeneratorExpression.MarkAlign.CENTER),
    ),
)

/**
 * Pack 5 (22 December 2026), grammars 46–50. Its wordmark carries the ink the
 * layout sets the word in; [Style.accents] are the colours the syllables or
 * the slides name by number.
 */
internal fun pack5Styles(): List<Style> = listOf(
    // Лимончелло
    Style(
        id = "limoncello", version = PACK5_VERSION, grammar = 46,
        palette = Palette("#f9d22b", "#fff3c4", "#c22a1b", "#fff3c4", "#1d2e94", "#fff3c4"),
        brand = TextStyle("Gothic", 53, 700, false),
        sender = TextStyle("Gothic", 14, 400, false),
        note = TextStyle("Gothic", 17, 400, false),
        music = TextStyle("Gothic", 18, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#fff3c4", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Малахит
    Style(
        id = "malachite", version = PACK5_VERSION, grammar = 46,
        palette = Palette("#0c5a45", "#5a0f2b", "#f4623a", "#2b0a14", "#ffb9cc", "#5a0f2b"),
        brand = TextStyle("StudySerif", 66, 400, true),
        sender = TextStyle("StudySerif", 15, 400, false),
        note = TextStyle("StudySerif", 18, 400, true),
        music = TextStyle("StudySerif", 21, 400, true),
        tracking = -0.022, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#5a0f2b", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Фуксия
    Style(
        id = "fuchsia-line", version = PACK5_VERSION, grammar = 46,
        palette = Palette("#e3207c", "#ffc27a", "#ffc27a", "#2c0b3e", "#2c0b3e", "#ffc27a"),
        brand = TextStyle("Narrow", 63, 700, false),
        sender = TextStyle("StudySans", 14, 400, false),
        note = TextStyle("StudySans", 17, 700, false),
        music = TextStyle("Narrow", 21, 700, false),
        tracking = 0.0, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#ffc27a", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Киноварь
    Style(
        id = "vermilion-press", version = PACK5_VERSION, grammar = 47,
        palette = Palette("#f0432a", "#17130f", "#f6e6c4", "#17130f", "#17130f", "#f6e6c4"),
        brand = TextStyle("Narrow", 74, 700, false),
        sender = TextStyle("StudySans", 14, 400, false),
        note = TextStyle("StudySans", 16, 700, false),
        music = TextStyle("Narrow", 21, 700, false),
        tracking = -0.025, surfaceMode = "mono",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#f6e6c4", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Дождь
    Style(
        id = "rain-check", version = PACK5_VERSION, grammar = 47,
        palette = Palette("#23106b", "#ffe3dc", "#ffd84a", "#23106b", "#ff6f61", "#1c0b4f"),
        brand = TextStyle("StudySans", 64, 700, false),
        sender = TextStyle("StudySans", 14, 400, false),
        note = TextStyle("StudySerif", 16, 400, true),
        music = TextStyle("StudySans", 17, 700, false),
        tracking = -0.055, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#1c0b4f", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Помада
    Style(
        id = "lipstick", version = PACK5_VERSION, grammar = 48,
        palette = Palette("#ffa9c3", "#8e0a24", "#8e0a24", "#ffd5e0", "#ffa9c3", "#8e0a24"),
        brand = TextStyle("Narrow", 96, 700, false),
        sender = TextStyle("StudySans", 13, 400, false),
        note = TextStyle("StudySans", 18, 700, false),
        music = TextStyle("Narrow", 22, 700, false),
        tracking = -0.025, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#8e0a24", align = GeneratorExpression.MarkAlign.LEFT),
    ),
    // Инжир
    Style(
        id = "fig-serif", version = PACK5_VERSION, grammar = 48,
        palette = Palette("#bbd06c", "#4a1140", "#4a1140", "#e6f0b8", "#bbd06c", "#4a1140"),
        brand = TextStyle("StudySerif", 96, 400, true),
        sender = TextStyle("StudySerif", 15, 400, true),
        note = TextStyle("StudySerif", 21, 400, true),
        music = TextStyle("StudySerif", 21, 400, true),
        tracking = -0.03, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#4a1140", align = GeneratorExpression.MarkAlign.LEFT),
    ),
    // Четыре краски
    Style(
        id = "four-inks", version = PACK5_VERSION, grammar = 48,
        palette = Palette("#14130f", "#f7f0df", "#ffd23c", "#14130f", "#14130f", "#f7f0df"),
        brand = TextStyle("Gothic", 80, 700, false),
        sender = TextStyle("StudySans", 13, 400, false),
        note = TextStyle("StudySans", 18, 400, false),
        music = TextStyle("Gothic", 18, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#f7f0df", align = GeneratorExpression.MarkAlign.LEFT),
        accents = listOf("#ff6a4d", "#ffd23c", "#6fd3ff", "#8be08b"),
    ),
    // Красный фонарь
    Style(
        id = "safelight", version = PACK5_VERSION, grammar = 49,
        palette = Palette("#8f0d16", "#ffe9c4", "#ffc23d", "#3a070b", "#f9e9c8", "#fff8e6"),
        brand = TextStyle("StudySerif", 70, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 19, 700, false),
        tracking = -0.03, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#ffe9c4", align = GeneratorExpression.MarkAlign.CENTER),
        accents = listOf("#b3141c", "#5e0a10", "#d9261c"),
    ),
    // Лайтбокс
    Style(
        id = "lightbox", version = PACK5_VERSION, grammar = 49,
        palette = Palette("#38c2b6", "#08282b", "#142023", "#c9f7ec", "#142023", "#3a4b4f"),
        brand = TextStyle("StudySans", 63, 700, false),
        sender = TextStyle("StudyMono", 11, 400, false),
        note = TextStyle("StudyMono", 14, 400, false),
        music = TextStyle("StudyMono", 15, 400, false),
        tracking = -0.055, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#08282b", align = GeneratorExpression.MarkAlign.CENTER),
        accents = listOf("#a6f5e6", "#c9f7ec", "#ffe36b"),
    ),
    // Сиреневая ось
    Style(
        id = "lilac-axis", version = PACK5_VERSION, grammar = 50,
        palette = Palette("#10382c", "#26100a", "#cdb2ff", "#10382c", "#ff6b45", "#cdb2ff"),
        brand = TextStyle("Gothic", 64, 700, false),
        sender = TextStyle("Gothic", 12, 400, false),
        note = TextStyle("Gothic", 14, 700, false),
        music = TextStyle("Gothic", 18, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#10382c", align = GeneratorExpression.MarkAlign.CENTER, orientation = GeneratorExpression.MarkOrientation.VERTICAL_DOWN),
    ),
    // Вишня
    Style(
        id = "cherry-sky", version = PACK5_VERSION, grammar = 50,
        palette = Palette("#8cc8f2", "#5c0b26", "#7d1033", "#ffe9b0", "#ffe08a", "#7d1033"),
        brand = TextStyle("StudySerif", 64, 700, false),
        sender = TextStyle("StudySerif", 13, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 19, 700, false),
        tracking = -0.035, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#ffe08a", align = GeneratorExpression.MarkAlign.CENTER, orientation = GeneratorExpression.MarkOrientation.VERTICAL_DOWN),
    ),
)

/**
 * Pack 6 (24 December 2026), grammars 51 and 52: eight clean dark palettes,
 * two of them on both layouts. The photos are never tinted. The first accent
 * of the signs is the ink on the mast; the trail's four accents are its sheets
 * from the second nearest to the farthest (the nearest is the edge colour).
 */
internal fun pack6Styles(): List<Style> = listOf(
    // Полночный хром
    Style(
        id = "midnight-chrome", version = PACK6_VERSION, grammar = 51,
        palette = Palette("#14249b", "#dce6ff", "#c9d6f6", "#0a1668", "#080f52", "#c9d6f6"),
        brand = TextStyle("Gothic", 50, 700, false),
        sender = TextStyle("Gothic", 16, 400, false),
        note = TextStyle("Gothic", 16, 400, false),
        music = TextStyle("Gothic", 20, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#0a1668", align = GeneratorExpression.MarkAlign.LEFT, orientation = GeneratorExpression.MarkOrientation.VERTICAL_DOWN),
        accents = listOf("#0a1668"),
        back = BackTones("blue", ink = "#14249b", accent = "#2a3fb4"),
    ),
    // Сажа и апельсин
    Style(
        id = "soot-orange", version = PACK6_VERSION, grammar = 51,
        palette = Palette("#141210", "#f6efe0", "#f6efe0", "#15120e", "#2b2620", "#ff7a1a"),
        brand = TextStyle("Gothic", 50, 700, false),
        sender = TextStyle("Gothic", 16, 400, false),
        note = TextStyle("Gothic", 16, 400, false),
        music = TextStyle("Gothic", 20, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#1a0d02", align = GeneratorExpression.MarkAlign.LEFT, orientation = GeneratorExpression.MarkOrientation.VERTICAL_DOWN),
        accents = listOf("#1a0d02"),
        back = BackTones("ochre", ink = "#7a3305", accent = "#b34e0c"),
    ),
    // Уличный фонарь
    Style(
        id = "street-lamp", version = PACK6_VERSION, grammar = 51,
        palette = Palette("#4b2b07", "#ffd98f", "#ffbe2e", "#2a1702", "#1f1103", "#ffbe2e"),
        brand = TextStyle("Gothic", 50, 700, false),
        sender = TextStyle("Gothic", 16, 400, false),
        note = TextStyle("Gothic", 16, 400, false),
        music = TextStyle("Gothic", 20, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#2a1702", align = GeneratorExpression.MarkAlign.LEFT, orientation = GeneratorExpression.MarkOrientation.VERTICAL_DOWN),
        accents = listOf("#2a1702"),
        back = BackTones("ochre", ink = "#5e3a05", accent = "#8d5c04"),
    ),
    // Фиалка и лайм
    Style(
        id = "violet-lime", version = PACK6_VERSION, grammar = 51,
        palette = Palette("#2a1170", "#e4ff8a", "#ccff12", "#1e0a55", "#150638", "#ccff12"),
        brand = TextStyle("Gothic", 50, 700, false),
        sender = TextStyle("Gothic", 16, 400, false),
        note = TextStyle("Gothic", 16, 400, false),
        music = TextStyle("Gothic", 20, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#1e0a55", align = GeneratorExpression.MarkAlign.LEFT, orientation = GeneratorExpression.MarkOrientation.VERTICAL_DOWN),
        accents = listOf("#1e0a55"),
        back = BackTones("blue", ink = "#2a1170", accent = "#5a2bc8"),
    ),
    // Петроль и розовый
    Style(
        id = "petrol-pink", version = PACK6_VERSION, grammar = 51,
        palette = Palette("#06414a", "#ffd3e0", "#ff6c97", "#2b0411", "#021d22", "#ff6c97"),
        brand = TextStyle("Gothic", 50, 700, false),
        sender = TextStyle("Gothic", 16, 400, false),
        note = TextStyle("Gothic", 16, 400, false),
        music = TextStyle("Gothic", 20, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#2b0411", align = GeneratorExpression.MarkAlign.LEFT, orientation = GeneratorExpression.MarkOrientation.VERTICAL_DOWN),
        accents = listOf("#2b0411"),
        back = BackTones("wine", ink = "#06414a", accent = "#0a6672"),
    ),
    // Бургунди и латунь
    Style(
        id = "burgundy-brass", version = PACK6_VERSION, grammar = 52,
        palette = Palette("#64102d", "#ffe3d6", "#ddb46a", "#38060f", "#64102d", "#ddb46a"),
        brand = TextStyle("Gothic", 60, 700, false),
        sender = TextStyle("Gothic", 16, 400, false),
        note = TextStyle("Gothic", 19, 400, false),
        music = TextStyle("Gothic", 20, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#ffe3d6", align = GeneratorExpression.MarkAlign.LEFT),
        accents = listOf("#c7965f", "#b07854", "#9a5948", "#843b3d"),
        back = BackTones("wine", ink = "#64102d", accent = "#8a1636"),
    ),
    // Хвоя и мята
    Style(
        id = "pine-mint", version = PACK6_VERSION, grammar = 52,
        palette = Palette("#0c3526", "#d6fbe4", "#93edb8", "#062015", "#0c3526", "#93edb8"),
        brand = TextStyle("Gothic", 60, 700, false),
        sender = TextStyle("Gothic", 16, 400, false),
        note = TextStyle("Gothic", 19, 400, false),
        music = TextStyle("Gothic", 20, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#d6fbe4", align = GeneratorExpression.MarkAlign.LEFT),
        accents = listOf("#7acb9d", "#61a982", "#488767", "#30664d"),
        back = BackTones("sage", ink = "#0c3526", accent = "#1c6b47"),
    ),
    // Чёрное и белое
    Style(
        id = "black-white", version = PACK6_VERSION, grammar = 52,
        palette = Palette("#0a0a0b", "#ffffff", "#ffffff", "#0a0a0b", "#0a0a0b", "#ffffff"),
        brand = TextStyle("Gothic", 60, 700, false),
        sender = TextStyle("Gothic", 16, 400, false),
        note = TextStyle("Gothic", 19, 400, false),
        music = TextStyle("Gothic", 20, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#ffffff", align = GeneratorExpression.MarkAlign.LEFT),
        accents = listOf("#d2d2d2", "#a5a5a5", "#787878", "#4b4b4b"),
        back = BackTones("coal", ink = "#17181a", accent = "#46484d"),
    ),
    // Сажа и апельсин
    Style(
        id = "soot-orange-trail", version = PACK6_VERSION, grammar = 52,
        palette = Palette("#141210", "#f6efe0", "#f6efe0", "#15120e", "#141210", "#ff7a1a"),
        brand = TextStyle("Gothic", 60, 700, false),
        sender = TextStyle("Gothic", 16, 400, false),
        note = TextStyle("Gothic", 19, 400, false),
        music = TextStyle("Gothic", 20, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#f6efe0", align = GeneratorExpression.MarkAlign.LEFT),
        accents = listOf("#d46718", "#a95416", "#7d4114", "#522d13"),
        back = BackTones("ochre", ink = "#7a3305", accent = "#b34e0c"),
    ),
    // Фиалка и лайм
    Style(
        id = "violet-lime-trail", version = PACK6_VERSION, grammar = 52,
        palette = Palette("#2a1170", "#ede6ff", "#ccff12", "#1e0a55", "#2a1170", "#ccff12"),
        brand = TextStyle("Gothic", 60, 700, false),
        sender = TextStyle("Gothic", 16, 400, false),
        note = TextStyle("Gothic", 19, 400, false),
        music = TextStyle("Gothic", 20, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#ede6ff", align = GeneratorExpression.MarkAlign.LEFT),
        accents = listOf("#aed323", "#90a735", "#737c46", "#555057"),
        back = BackTones("blue", ink = "#2a1170", accent = "#5a2bc8"),
    ),
)

/**
 * Pack 7 (29 December 2026), grammars 53–59: seven palettes each, eight for
 * the matinee, from a warm sunset and light paper to the sea, the deep night,
 * olive and graphite. `surface` is the word, `edge` the second colour, the
 * alfama's accent its tile. The koto and the pause carry sound on the paper itself.
 */
internal fun pack7Styles(): List<Style> = listOf(
    // Кобальт
    Style(
        id = "alfama-cobalt", version = PACK7_VERSION, grammar = 53,
        palette = Palette("#fbf1dc", "#17347f", "#1b46a4", "#fff3d8", "#1b46a4", "#d9572b"),
        brand = TextStyle("StudySerif", 79, 400, true),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.035, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#1b46a4", align = GeneratorExpression.MarkAlign.CENTER),
        accents = listOf("#fffaf0"),
    ),
    // Зелёная плитка
    Style(
        id = "alfama-green-tile", version = PACK7_VERSION, grammar = 53,
        palette = Palette("#f6f0df", "#184b3b", "#1f6a52", "#fbf3df", "#1f6a52", "#e0a02f"),
        brand = TextStyle("StudySerif", 79, 400, true),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.035, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#1f6a52", align = GeneratorExpression.MarkAlign.CENTER),
        accents = listOf("#fffaf0"),
    ),
    // Ночной Тежу
    Style(
        id = "alfama-night-tejo", version = PACK7_VERSION, grammar = 53,
        palette = Palette("#12224a", "#fbeccb", "#f3c766", "#12224a", "#f3c766", "#e2683c"),
        brand = TextStyle("StudySerif", 79, 400, true),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.035, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#f3c766", align = GeneratorExpression.MarkAlign.CENTER),
        accents = listOf("#1c3370"),
    ),
    // Розовый фасад
    Style(
        id = "alfama-pink-facade", version = PACK7_VERSION, grammar = 53,
        palette = Palette("#f3c3b2", "#6b1724", "#8d2030", "#ffeadb", "#8d2030", "#1f5a86"),
        brand = TextStyle("StudySerif", 79, 400, true),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.035, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#8d2030", align = GeneratorExpression.MarkAlign.CENTER),
        accents = listOf("#fdeee2"),
    ),
    // Закат на мирадору
    Style(
        id = "alfama-miradouro", version = PACK7_VERSION, grammar = 53,
        palette = Palette("#f6a04d", "#5e1531", "#7c1d3f", "#ffe6c2", "#7c1d3f", "#1d4f8c"),
        brand = TextStyle("StudySerif", 79, 400, true),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.035, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#7c1d3f", align = GeneratorExpression.MarkAlign.CENTER),
        accents = listOf("#ffedd2"),
    ),
    // Утро у океана
    Style(
        id = "alfama-atlantic", version = PACK7_VERSION, grammar = 53,
        palette = Palette("#cfe6ea", "#0c4255", "#0f5a74", "#effafa", "#0f5a74", "#e8603c"),
        brand = TextStyle("StudySerif", 79, 400, true),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.035, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#0f5a74", align = GeneratorExpression.MarkAlign.CENTER),
        accents = listOf("#f7fcfa"),
    ),
    // Графит
    Style(
        id = "alfama-graphite", version = PACK7_VERSION, grammar = 53,
        palette = Palette("#ece9e3", "#2b2b2d", "#2b2b2d", "#f3f0ea", "#2b2b2d", "#8a8680"),
        brand = TextStyle("StudySerif", 79, 400, true),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.035, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#2b2b2d", align = GeneratorExpression.MarkAlign.CENTER),
        accents = listOf("#faf8f4"),
    ),
    // Кирпич
    Style(
        id = "gracht-brick", version = PACK7_VERSION, grammar = 54,
        palette = Palette("#b6432a", "#fff0d4", "#14264d", "#fff0d4", "#fff0d4", "#efb23f"),
        brand = TextStyle("Narrow", 66, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("Narrow", 21, 700, false),
        tracking = -0.03, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#fff0d4", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Делфт
    Style(
        id = "gracht-delft", version = PACK7_VERSION, grammar = 54,
        palette = Palette("#e9eef2", "#1b2f66", "#1d3f8f", "#f3f7fa", "#1d3f8f", "#e4692d"),
        brand = TextStyle("Narrow", 66, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("Narrow", 21, 700, false),
        tracking = -0.03, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#1d3f8f", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Зелёные ставни
    Style(
        id = "gracht-green-shutters", version = PACK7_VERSION, grammar = 54,
        palette = Palette("#173b33", "#f4e4c1", "#b83f26", "#fff0d4", "#f4e4c1", "#0f2721"),
        brand = TextStyle("Narrow", 66, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("Narrow", 21, 700, false),
        tracking = -0.03, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#f4e4c1", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Тюльпан
    Style(
        id = "gracht-tulip", version = PACK7_VERSION, grammar = 54,
        palette = Palette("#f4bd3d", "#5c1023", "#7a1730", "#ffe9bd", "#7a1730", "#f4bd3d"),
        brand = TextStyle("Narrow", 66, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("Narrow", 21, 700, false),
        tracking = -0.03, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#7a1730", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Ночной канал
    Style(
        id = "gracht-night-canal", version = PACK7_VERSION, grammar = 54,
        palette = Palette("#101a33", "#ffe9bf", "#ffc65c", "#101a33", "#ffc65c", "#e0532f"),
        brand = TextStyle("Narrow", 66, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("Narrow", 21, 700, false),
        tracking = -0.03, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#ffc65c", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Бумага и сурик
    Style(
        id = "gracht-gable-paper", version = PACK7_VERSION, grammar = 54,
        palette = Palette("#f7efdf", "#4a2318", "#a8361f", "#fff1dc", "#a8361f", "#1d3f8f"),
        brand = TextStyle("Narrow", 66, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("Narrow", 21, 700, false),
        tracking = -0.03, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#a8361f", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Мокрая мостовая
    Style(
        id = "gracht-wet-cobble", version = PACK7_VERSION, grammar = 54,
        palette = Palette("#2a2c2f", "#f1efe9", "#f1efe9", "#232527", "#f1efe9", "#9aa0a6"),
        brand = TextStyle("Narrow", 66, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("Narrow", 21, 700, false),
        tracking = -0.03, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#f1efe9", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Театральный зелёный
    Style(
        id = "vltava-theatre-green", version = PACK7_VERSION, grammar = 55,
        palette = Palette("#0d4a42", "#fbeccb", "#f4c25d", "#0b3a34", "#f4c25d", "#b9382c"),
        brand = TextStyle("StudySerif", 73, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.045, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#f4c25d", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Бархат ложи
    Style(
        id = "vltava-velvet-box", version = PACK7_VERSION, grammar = 55,
        palette = Palette("#5d1220", "#ffe9d3", "#f6c9a4", "#5d1220", "#f6c9a4", "#5d1220"),
        brand = TextStyle("StudySerif", 73, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.045, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#f6c9a4", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Бумага сецессиона
    Style(
        id = "vltava-secession", version = PACK7_VERSION, grammar = 55,
        palette = Palette("#f3ead6", "#3a342b", "#1c1a17", "#f6edda", "#1c1a17", "#a9812c"),
        brand = TextStyle("StudySerif", 73, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.045, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#1c1a17", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Вечернее небо
    Style(
        id = "vltava-evening-sky", version = PACK7_VERSION, grammar = 55,
        palette = Palette("#2b3a66", "#ffe7d6", "#f7b995", "#23305a", "#f7b995", "#d5573b"),
        brand = TextStyle("StudySerif", 73, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.045, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#f7b995", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Золотые крыши
    Style(
        id = "vltava-golden-roofs", version = PACK7_VERSION, grammar = 55,
        palette = Palette("#f2a541", "#4a1423", "#5a1a2b", "#ffe7bf", "#5a1a2b", "#b9382c"),
        brand = TextStyle("StudySerif", 73, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.045, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#5a1a2b", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Утро на Дунае
    Style(
        id = "vltava-danube-morning", version = PACK7_VERSION, grammar = 55,
        palette = Palette("#d5e5ea", "#173a4e", "#1d4a63", "#eff8fa", "#1d4a63", "#c2702e"),
        brand = TextStyle("StudySerif", 73, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.045, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#1d4a63", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Графит
    Style(
        id = "vltava-graphite", version = PACK7_VERSION, grammar = 55,
        palette = Palette("#1d1e20", "#eceae4", "#eceae4", "#1d1e20", "#eceae4", "#8d8f93"),
        brand = TextStyle("StudySerif", 73, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.045, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#eceae4", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Рисовая бумага
    Style(
        id = "koto-rice-paper", version = PACK7_VERSION, grammar = 56,
        palette = Palette("#f4eddc", "#24382d", "#f4eddc", "#24382d", "#1d3a2c", "#c93a22"),
        brand = TextStyle("StudySerif", 64, 400, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 18, 400, false),
        music = TextStyle("StudySerif", 20, 400, false),
        tracking = 0.01, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#1d3a2c", align = GeneratorExpression.MarkAlign.LEFT, orientation = GeneratorExpression.MarkOrientation.VERTICAL_DOWN),
    ),
    // Индиго
    Style(
        id = "koto-indigo", version = PACK7_VERSION, grammar = 56,
        palette = Palette("#1c2b4a", "#f1e8d6", "#1c2b4a", "#f1e8d6", "#f1e8d6", "#e4573d"),
        brand = TextStyle("StudySerif", 64, 400, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 18, 400, false),
        music = TextStyle("StudySerif", 20, 400, false),
        tracking = 0.01, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#f1e8d6", align = GeneratorExpression.MarkAlign.LEFT, orientation = GeneratorExpression.MarkOrientation.VERTICAL_DOWN),
    ),
    // Матча
    Style(
        id = "koto-matcha", version = PACK7_VERSION, grammar = 56,
        palette = Palette("#c9cf9f", "#26351d", "#c9cf9f", "#26351d", "#26351d", "#b7391f"),
        brand = TextStyle("StudySerif", 64, 400, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 18, 400, false),
        music = TextStyle("StudySerif", 20, 400, false),
        tracking = 0.01, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#26351d", align = GeneratorExpression.MarkAlign.LEFT, orientation = GeneratorExpression.MarkOrientation.VERTICAL_DOWN),
    ),
    // Храмовый красный
    Style(
        id = "koto-temple-red", version = PACK7_VERSION, grammar = 56,
        palette = Palette("#bf3a22", "#fdeed3", "#bf3a22", "#fdeed3", "#fdeed3", "#1c1512"),
        brand = TextStyle("StudySerif", 64, 400, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 18, 400, false),
        music = TextStyle("StudySerif", 20, 400, false),
        tracking = 0.01, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#fdeed3", align = GeneratorExpression.MarkAlign.LEFT, orientation = GeneratorExpression.MarkOrientation.VERTICAL_DOWN),
    ),
    // Хурма на закате
    Style(
        id = "koto-persimmon", version = PACK7_VERSION, grammar = 56,
        palette = Palette("#f3b27a", "#4d1f17", "#f3b27a", "#4d1f17", "#4d1f17", "#b3261a"),
        brand = TextStyle("StudySerif", 64, 400, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 18, 400, false),
        music = TextStyle("StudySerif", 20, 400, false),
        tracking = 0.01, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#4d1f17", align = GeneratorExpression.MarkAlign.LEFT, orientation = GeneratorExpression.MarkOrientation.VERTICAL_DOWN),
    ),
    // Утренний туман
    Style(
        id = "koto-morning-mist", version = PACK7_VERSION, grammar = 56,
        palette = Palette("#d6e3e6", "#1f4250", "#d6e3e6", "#1f4250", "#1f4250", "#c93a22"),
        brand = TextStyle("StudySerif", 64, 400, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 18, 400, false),
        music = TextStyle("StudySerif", 20, 400, false),
        tracking = 0.01, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#1f4250", align = GeneratorExpression.MarkAlign.LEFT, orientation = GeneratorExpression.MarkOrientation.VERTICAL_DOWN),
    ),
    // Тушь
    Style(
        id = "koto-sumi", version = PACK7_VERSION, grammar = 56,
        palette = Palette("#1b1b1c", "#eeeae1", "#1b1b1c", "#eeeae1", "#eeeae1", "#c8402b"),
        brand = TextStyle("StudySerif", 64, 400, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 18, 400, false),
        music = TextStyle("StudySerif", 20, 400, false),
        tracking = 0.01, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#eeeae1", align = GeneratorExpression.MarkAlign.LEFT, orientation = GeneratorExpression.MarkOrientation.VERTICAL_DOWN),
    ),
    // Зелёный мрамор
    Style(
        id = "marmo-green-marble", version = PACK7_VERSION, grammar = 57,
        palette = Palette("#f6efe1", "#17453a", "#17453a", "#f9f1e0", "#17453a", "#c56a58"),
        brand = TextStyle("StudySerif", 72, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#17453a", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Розовый из Вероны
    Style(
        id = "marmo-verona-rose", version = PACK7_VERSION, grammar = 57,
        palette = Palette("#e9b9a6", "#4f1a22", "#4f1a22", "#fbe3d6", "#4f1a22", "#fff3e6"),
        brand = TextStyle("StudySerif", 72, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#4f1a22", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Лазурит
    Style(
        id = "marmo-lapis", version = PACK7_VERSION, grammar = 57,
        palette = Palette("#f3ecdc", "#1d3362", "#23407e", "#f7efdd", "#23407e", "#c99a34"),
        brand = TextStyle("StudySerif", 72, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#23407e", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Ночной собор
    Style(
        id = "marmo-night-duomo", version = PACK7_VERSION, grammar = 57,
        palette = Palette("#14302a", "#fbeed0", "#f0d9a8", "#14302a", "#f0d9a8", "#b8523f"),
        brand = TextStyle("StudySerif", 72, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#f0d9a8", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Закат в Сиене
    Style(
        id = "marmo-siena-sunset", version = PACK7_VERSION, grammar = 57,
        palette = Palette("#f0a868", "#4f1a16", "#5c1f1a", "#ffe9cf", "#5c1f1a", "#fff0dc"),
        brand = TextStyle("StudySerif", 72, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#5c1f1a", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Море у Каррары
    Style(
        id = "marmo-carrara-sea", version = PACK7_VERSION, grammar = 57,
        palette = Palette("#dbe8ea", "#1a454f", "#1f5561", "#f1f9f9", "#1f5561", "#b98a5a"),
        brand = TextStyle("StudySerif", 72, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#1f5561", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Серый камень
    Style(
        id = "marmo-pietra-serena", version = PACK7_VERSION, grammar = 57,
        palette = Palette("#e6e5e1", "#2c2f32", "#34373a", "#f3f2ee", "#34373a", "#9a9b98"),
        brand = TextStyle("StudySerif", 72, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("StudySerif", 20, 700, false),
        tracking = -0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#34373a", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Красный титр
    Style(
        id = "matinee-red-title", version = PACK7_VERSION, grammar = 58,
        palette = Palette("#15110f", "#ffe3a6", "#ff6a33", "#17120f", "#ff6a33", "#17120f"),
        brand = TextStyle("Narrow", 67, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("Narrow", 21, 700, false),
        tracking = -0.025, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#ff6a33", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Жёлтый титр
    Style(
        id = "matinee-yellow-title", version = PACK7_VERSION, grammar = 58,
        palette = Palette("#10151b", "#fff2c4", "#ffd34a", "#10151b", "#ffd34a", "#10151b"),
        brand = TextStyle("Narrow", 67, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("Narrow", 21, 700, false),
        tracking = -0.025, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#ffd34a", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Проявка
    Style(
        id = "matinee-developing", version = PACK7_VERSION, grammar = 58,
        palette = Palette("#7c1420", "#ffeadd", "#ffd9c2", "#7c1420", "#ffd9c2", "#7c1420"),
        brand = TextStyle("Narrow", 67, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("Narrow", 21, 700, false),
        tracking = -0.025, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#ffd9c2", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Белый экран
    Style(
        id = "matinee-white-screen", version = PACK7_VERSION, grammar = 58,
        palette = Palette("#f4efe4", "#2a2320", "#2a2320", "#f7f0e2", "#d8432a", "#d8432a"),
        brand = TextStyle("Narrow", 67, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("Narrow", 21, 700, false),
        tracking = -0.025, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#d8432a", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Золотой час
    Style(
        id = "matinee-golden-hour", version = PACK7_VERSION, grammar = 58,
        palette = Palette("#f5a742", "#571318", "#6b1a1f", "#ffe8c4", "#6b1a1f", "#d8432a"),
        brand = TextStyle("Narrow", 67, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("Narrow", 21, 700, false),
        tracking = -0.025, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#6b1a1f", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Бассейн
    Style(
        id = "matinee-pool", version = PACK7_VERSION, grammar = 58,
        palette = Palette("#0d4b57", "#dcf7f1", "#9fe8dc", "#0a3a44", "#9fe8dc", "#0a3a44"),
        brand = TextStyle("Narrow", 67, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("Narrow", 21, 700, false),
        tracking = -0.025, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#9fe8dc", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Оливковый бархат
    Style(
        id = "matinee-olive-velvet", version = PACK7_VERSION, grammar = 58,
        palette = Palette("#2e3a1e", "#f3ebc4", "#e5d27a", "#26301a", "#e5d27a", "#26301a"),
        brand = TextStyle("Narrow", 67, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("Narrow", 21, 700, false),
        tracking = -0.025, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#e5d27a", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Серебряный экран
    Style(
        id = "matinee-silver-screen", version = PACK7_VERSION, grammar = 58,
        palette = Palette("#232427", "#e9e7e1", "#e9e7e1", "#232427", "#e9e7e1", "#8d8f93"),
        brand = TextStyle("Narrow", 67, 700, false),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, true),
        music = TextStyle("Narrow", 21, 700, false),
        tracking = -0.025, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#e9e7e1", align = GeneratorExpression.MarkAlign.CENTER),
    ),
    // Бумага
    Style(
        id = "pause-paper", version = PACK7_VERSION, grammar = 59,
        palette = Palette("#f5f1e8", "#4d463c", "#f5f1e8", "#4d463c", "#2d2a25", "#b4552d"),
        brand = TextStyle("StudySerif", 64, 400, true),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, false),
        music = TextStyle("StudySerif", 20, 400, true),
        tracking = -0.035, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#2d2a25", align = GeneratorExpression.MarkAlign.LEFT),
    ),
    // Шалфей
    Style(
        id = "pause-sage", version = PACK7_VERSION, grammar = 59,
        palette = Palette("#cdd3c0", "#34452f", "#cdd3c0", "#34452f", "#2b3a2c", "#9b4a2c"),
        brand = TextStyle("StudySerif", 64, 400, true),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, false),
        music = TextStyle("StudySerif", 20, 400, true),
        tracking = -0.035, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#2b3a2c", align = GeneratorExpression.MarkAlign.LEFT),
    ),
    // Масло
    Style(
        id = "pause-butter", version = PACK7_VERSION, grammar = 59,
        palette = Palette("#f3dfa2", "#553720", "#f3dfa2", "#553720", "#4a2c17", "#a43d22"),
        brand = TextStyle("StudySerif", 64, 400, true),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, false),
        music = TextStyle("StudySerif", 20, 400, true),
        tracking = -0.035, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#4a2c17", align = GeneratorExpression.MarkAlign.LEFT),
    ),
    // Чернослив
    Style(
        id = "pause-plum", version = PACK7_VERSION, grammar = 59,
        palette = Palette("#33232e", "#f3e3d8", "#33232e", "#f3e3d8", "#f0d6c8", "#d9764f"),
        brand = TextStyle("StudySerif", 64, 400, true),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, false),
        music = TextStyle("StudySerif", 20, 400, true),
        tracking = -0.035, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#f0d6c8", align = GeneratorExpression.MarkAlign.LEFT),
    ),
    // Абрикос
    Style(
        id = "pause-apricot", version = PACK7_VERSION, grammar = 59,
        palette = Palette("#f6c39b", "#5f2c20", "#f6c39b", "#5f2c20", "#56251b", "#a43d22"),
        brand = TextStyle("StudySerif", 64, 400, true),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, false),
        music = TextStyle("StudySerif", 20, 400, true),
        tracking = -0.035, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#56251b", align = GeneratorExpression.MarkAlign.LEFT),
    ),
    // Утро у моря
    Style(
        id = "pause-sea-morning", version = PACK7_VERSION, grammar = 59,
        palette = Palette("#d4e4e8", "#2b4b57", "#d4e4e8", "#2b4b57", "#23424e", "#b4552d"),
        brand = TextStyle("StudySerif", 64, 400, true),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, false),
        music = TextStyle("StudySerif", 20, 400, true),
        tracking = -0.035, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#23424e", align = GeneratorExpression.MarkAlign.LEFT),
    ),
    // Графит
    Style(
        id = "pause-graphite", version = PACK7_VERSION, grammar = 59,
        palette = Palette("#2a2b2d", "#dcdad4", "#2a2b2d", "#dcdad4", "#e8e6e0", "#a9aaa8"),
        brand = TextStyle("StudySerif", 64, 400, true),
        sender = TextStyle("StudySans", 12, 400, false),
        note = TextStyle("StudySerif", 17, 400, false),
        music = TextStyle("StudySerif", 20, 400, true),
        tracking = -0.035, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#e8e6e0", align = GeneratorExpression.MarkAlign.LEFT),
    ),
)
