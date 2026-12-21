package dev.hryshyn.remanence.ui.collage

import dev.hryshyn.remanence.ui.collage.StyleRegistry.BrandCase
import dev.hryshyn.remanence.ui.collage.StyleRegistry.Palette
import dev.hryshyn.remanence.ui.collage.StyleRegistry.Style
import dev.hryshyn.remanence.ui.collage.StyleRegistry.TextStyle
import dev.hryshyn.remanence.ui.collage.StyleRegistry.Wordmark

/**
 * The founder-approved refinements of the 33 frozen treatments (Astra's
 * "old styles overhaul", 12 December 2026, reviewed 21 December 2026).
 *
 * A refinement is a new record under a new id, never new bytes under an old
 * id: sealed capsules pin the STYD01 digest, so every original record stays
 * bundled and readable. A refinement that [REFINED_REPLACES] an original takes
 * its place in the sender's choice; `saffron-r2` and `tidal-light` sit beside
 * their originals. The grammars are untouched, so each record draws on its
 * grammar's existing layouts. The site's `styles.json` carries the same
 * records and `style-digests-v1.json` pins their digests on both platforms.
 *
 * Seven records are Astra's verbatim (their digests match the handoff).
 * nocturne-r2 also keeps the lamp yellow in its word: a one-line song
 * caption has no plate, and without it the card lost its light. Four follow
 * the review: aubergine-r2 keeps the original record and takes
 * only the music band colours; lacquer-r2 keeps the original red word and
 * brand type while the note and name go dark; ultraviolet-r2 keeps the
 * original Gothic sender; registration-r2 keeps the original wordmark type
 * and tracking (no [Wordmark], so the mark fits exactly as before).
 */
internal const val REFINED_VERSION = "edition-2"

/** Old receivers cannot open these records; senders get them while this is on. */
internal val REFINED_STYLES_OFFERED: Boolean get() = true

/** Original id → the refinement that takes its place for senders. */
internal val REFINED_REPLACES: Map<String, String> = mapOf(
    "folio" to "tracing-paper",
    "aubergine" to "aubergine-r2",
    "lacquer" to "lacquer-r2",
    "correspondence" to "correspondence-r2",
    "brass" to "brass-r2",
    "ultraviolet" to "ultraviolet-r2",
    "orchid" to "amaranth-ink",
    "rose-stock" to "rose-stock-r2",
    "registration" to "registration-r2",
    "nocturne" to "nocturne-r2",
)

internal fun refinedStyles(): List<Style> = listOf(
    // Калька: cool tracing paper instead of three browns (#10)
    Style(
        id = "tracing-paper", version = REFINED_VERSION, grammar = 12,
        palette = Palette("#e5e9e3", "#243748", "#385367", "#f9f2da", "#e5e9e3", "#243748"),
        brand = TextStyle("StudySerif", 21, 400, true),
        sender = TextStyle("StudyMono", 16, 400, false),
        note = TextStyle("StudySerif", 22, 400, false),
        music = TextStyle("StudySans", 18, 400, false),
        tracking = 0.0, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE),
    ),
    // Баклажан: original record, only the berry music band (#12)
    Style(
        id = "aubergine-r2", version = REFINED_VERSION, grammar = 17,
        palette = Palette("#302637", "#f1d2dc", "#d6a5b2", "#381e36", "#302637", "#f1d2dc"),
        brand = TextStyle("StudySerif", 58, 700, false),
        sender = TextStyle("StudySerif", 18, 400, true),
        note = TextStyle("StudySerif", 24, 400, false),
        music = TextStyle("StudySerif", 22, 400, false),
        tracking = -0.055, surfaceMode = "flat",
    ),
    // Сургуч: red wordmark kept, note and name in dark ink (#13)
    Style(
        id = "lacquer-r2", version = REFINED_VERSION, grammar = 17,
        palette = Palette("#f6f1e6", "#2c2823", "#a72e22", "#fff5df", "#f6f1e6", "#2c2823"),
        brand = TextStyle("Gothic", 54, 700, false),
        sender = TextStyle("StudySans", 16, 400, false),
        note = TextStyle("StudySans", 22, 400, false),
        music = TextStyle("StudySans", 19, 700, false),
        tracking = -0.065, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE, ink = "#b32b24"),
    ),
    // Поле письма: one serif for name and letter (#19)
    Style(
        id = "correspondence-r2", version = REFINED_VERSION, grammar = 21,
        palette = Palette("#f3e7d6", "#562d25", "#823d2d", "#fff1db", "#f3e7d6", "#562d25"),
        brand = TextStyle("StudyMono", 16, 400, false),
        sender = TextStyle("StudySerif", 25, 400, true),
        note = TextStyle("StudySerif", 23, 400, false),
        music = TextStyle("StudySans", 19, 400, false),
        tracking = 0.025, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER),
    ),
    // Старая латунь: book serif name, near-white text (#22)
    Style(
        id = "brass-r2", version = REFINED_VERSION, grammar = 22,
        palette = Palette("#29343a", "#f6ead2", "#c9a76b", "#282a26", "#29343a", "#f6ead2"),
        brand = TextStyle("StudyMono", 18, 400, false),
        sender = TextStyle("StudySerif", 28, 400, false),
        note = TextStyle("StudySans", 22, 400, false),
        music = TextStyle("StudySans", 19, 400, false),
        tracking = 0.05, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER),
    ),
    // Копирка: violet stays on the ribbon, graphite text, original Gothic name (#24)
    Style(
        id = "ultraviolet-r2", version = REFINED_VERSION, grammar = 23,
        palette = Palette("#f3f0e9", "#302d37", "#4c3980", "#fbf4e7", "#f3f0e9", "#302d37"),
        brand = TextStyle("Gothic", 26, 700, false),
        sender = TextStyle("Gothic", 18, 400, false),
        note = TextStyle("StudySerif", 23, 400, false),
        music = TextStyle("StudySans", 19, 400, false),
        tracking = -0.018, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.LOWER),
    ),
    // Амарант: powder paper, both bands one wine tone (#25)
    Style(
        id = "amaranth-ink", version = REFINED_VERSION, grammar = 24,
        palette = Palette("#efe2d9", "#3c2330", "#74334e", "#fff2df", "#efe2d9", "#3c2330"),
        brand = TextStyle("StudySerif", 30, 400, true),
        sender = TextStyle("StudySans", 16, 400, false),
        note = TextStyle("StudySans", 22, 400, false),
        music = TextStyle("StudySans", 19, 400, false),
        tracking = -0.012, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.TITLE),
    ),
    // Розовая бумага: lighter matte stock, one italic (#28)
    Style(
        id = "rose-stock-r2", version = REFINED_VERSION, grammar = 25,
        palette = Palette("#e8c9c6", "#4c2938", "#603447", "#f9ebe1", "#fbf3ea", "#b4888b"),
        brand = TextStyle("StudySerif", 20, 400, false),
        sender = TextStyle("StudySerif", 19, 400, true),
        note = TextStyle("StudySerif", 23, 400, false),
        music = TextStyle("StudySans", 19, 400, false),
        tracking = -0.012, surfaceMode = "print",
        wordmark = Wordmark(BrandCase.TITLE),
    ),
    // Красный карандаш: proofreader red band, original wordmark (#29)
    Style(
        id = "registration-r2", version = REFINED_VERSION, grammar = 25,
        palette = Palette("#dddcd1", "#252925", "#963c2b", "#fff5df", "#f7f4e9", "#3e4239"),
        brand = TextStyle("StudySans", 22, 700, false),
        sender = TextStyle("StudyMono", 16, 400, false),
        note = TextStyle("StudySans", 22, 400, false),
        music = TextStyle("StudySans", 19, 400, false),
        tracking = -0.04, surfaceMode = "edge",
    ),
    // Шафран на муке: added beside saffron (#30)
    Style(
        id = "saffron-r2", version = REFINED_VERSION, grammar = 26,
        palette = Palette("#f4ecd8", "#293844", "#e7bb52", "#24303b", "#f4ecd8", "#293844"),
        brand = TextStyle("Narrow", 28, 700, false),
        sender = TextStyle("StudySans", 16, 400, false),
        note = TextStyle("StudySans", 22, 400, false),
        music = TextStyle("StudySans", 19, 700, false),
        tracking = 0.045, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER),
    ),
    // Прилив: added beside blue-hour (#31)
    Style(
        id = "tidal-light", version = REFINED_VERSION, grammar = 26,
        palette = Palette("#bfced9", "#233443", "#284459", "#f6eedc", "#bfced9", "#233443"),
        brand = TextStyle("StudySerif", 27, 400, false),
        sender = TextStyle("StudySerif", 19, 400, true),
        note = TextStyle("StudySans", 22, 400, false),
        music = TextStyle("StudySerif", 20, 400, false),
        tracking = -0.012, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.LOWER),
    ),
    // Ноктюрн: warm white text, lamp yellow on the plate and the word (#32)
    Style(
        id = "nocturne-r2", version = REFINED_VERSION, grammar = 27,
        palette = Palette("#1c2629", "#f1ead9", "#e6ca77", "#20272a", "#1c2629", "#f1ead9"),
        brand = TextStyle("Narrow", 22, 700, false),
        sender = TextStyle("StudySans", 16, 400, false),
        note = TextStyle("StudySans", 22, 400, false),
        music = TextStyle("StudySans", 19, 400, false),
        tracking = 0.045, surfaceMode = "flat",
        wordmark = Wordmark(BrandCase.UPPER, ink = "#e6ca77"),
    ),
)
