package dev.hryshyn.remanence.ui.capsule

import android.content.res.AssetManager
import dev.hryshyn.remanence.core.model.PostcardBackStamp
import dev.hryshyn.remanence.ui.collage.CollageRenderer
import dev.hryshyn.remanence.ui.collage.CardArt
import java.text.Normalizer
import java.util.Locale
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.float
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * The bundled postage for the white back. 308 cities wear generated artwork
 * (`RasterArt.kt`, `assets/postcard/raster_manifest.json`): two to four stamps
 * and an engraving each. Twelve more are still drawn, with three colour stamps
 * and a landmark plate; four neutral stamps and the large Remanence mark (V4)
 * serve every other place. The drawings come from
 * `tools/postcard-stamps/generate.mjs` in `assets/postcard/stamp_art.json`,
 * byte-for-byte the site's `postcardStampArt.json`; the rules below are the
 * site's `postcardStamps.ts`. The stamp and the engraving stand each on its
 * own: whatever is not there is drawn, by the neutral print and the mark for a
 * city without drawings.
 */
internal enum class StampLang { EN, RU, UK;
    companion object {
        fun of(locale: Locale): StampLang = when (locale.language) {
            "ru" -> RU
            "uk" -> UK
            else -> EN
        }
    }
}

/** One drawn path: SVG path data, a fill or stroke (a palette role or `#hex`), width, opacity, matrix. */
internal data class ArtLayer(
    val d: String,
    val fill: String? = null,
    val stroke: String? = null,
    val w: Float? = null,
    val o: Float? = null,
    /** SVG `matrix(a b c d e f)`, or null. */
    val t: FloatArray? = null,
)

internal data class StampArt(val motif: String, val names: Map<StampLang, String>, val layers: List<ArtLayer>)

internal data class Plate(val width: Float, val height: Float, val layers: List<ArtLayer>)

internal data class StampCity(
    val id: String,
    val names: Map<StampLang, String>,
    val aliases: List<String>,
    val latin: String,
    val nation: String,
    val value: String,
    val engraving: Plate?,
    /** Its drawn prints; none for a city with generated stamps. */
    val stamps: List<StampArt>,
    val raster: RasterCity? = null,
)

/** One tested ink set; roles are `ink accent sky dusk sun brick sand white`. */
internal data class StampPalette(val id: String, val roles: Map<String, Int>) {
    val ink: Int get() = roles.getValue("ink")
    val accent: Int get() = roles.getValue("accent")

    /** A role name or a literal colour from the drawing, in this palette. */
    fun inkOf(value: String?): Int? = when {
        value == null -> null
        value.startsWith("#") -> parseHex(value)
        else -> roles[value]
    }
}

internal data class StampFrame(
    val width: Float,
    val height: Float,
    val window: List<Float>,
    val edge: String,
    val screen: String,
)

internal data class PostmarkArt(val width: Float, val height: Float, val waves: String)

/** What the back prints, resolved once for both layouts (the site's `BackFace`). */
internal data class BackFace(
    val city: StampCity?,
    val art: StampArt,
    val variant: Int,
    val count: Int,
    /** The landmark plate for curated cities; null draws the large quiet Remanence mark (V4). */
    val engraving: Plate?,
    /** "Rome" / "Дача у озера" in the reader's language, or null. */
    val place: String?,
    /** dd.mm.yyyy, or "" when no date was chosen. */
    val date: String,
    val inscription: String,
    /** The postmark's bottom line, "" for places outside the registry. */
    val nation: String,
    val stampTitle: String,
    val stampValue: String,
    val stampLine: String,
) {
    /** The city's generated artwork; [art] and [engraving] stand in for what of it is missing. */
    val raster: RasterCity? get() = city?.raster

    /** "Rome · 13.06.2026", "Rome", "13.06.2026", or null. */
    val placeLine: String?
        get() = listOfNotNull(place, date.takeIf { it.isNotEmpty() }).takeIf { it.isNotEmpty() }?.joinToString(" · ")
}

internal class PostcardStampArt(
    val stock: Int,
    val text: Int,
    val palettes: Map<String, StampPalette>,
    val frame: StampFrame,
    val postmark: PostmarkArt,
    val mark: Plate,
    val cities: List<StampCity>,
    val neutral: List<StampArt>,
) {
    fun cityById(id: String?): StampCity? = id?.let { wanted -> cities.firstOrNull { it.id == wanted } }

    /** A typed place that names a curated city (any language, a few spellings), or null. */
    fun matchCity(query: String): StampCity? {
        val wanted = fold(query)
        if (wanted.isEmpty()) return null
        return cities.firstOrNull { city -> keys(city).any { it == wanted } } ?: matchRasterCity(query)
    }

    /** A city with generated artwork by any spelling, spaces and hyphens aside. */
    fun matchRasterCity(query: String?): StampCity? {
        val wanted = rasterKey(query ?: return null)
        if (wanted.isEmpty()) return null
        return cities.firstOrNull { city -> city.raster != null && names(city).any { rasterKey(it) == wanted } }
    }

    /**
     * The city on this back: the one sealed by id, else one with generated artwork that the
     * id or the sender's own words name (a card sealed before the city was curated).
     */
    fun cityOf(stamp: PostcardBackStamp?): StampCity? = cityById(stamp?.cityId) ?: matchRasterCity(stamp?.cityId ?: stamp?.place)

    /** The drawn cities with their generated artwork attached, then the cities only the manifest knows. */
    fun withRaster(raster: List<RasterCity>): PostcardStampArt {
        if (raster.isEmpty()) return this
        val bySlug = raster.associateBy { it.slug }
        val merged = cities.map { city -> bySlug[city.id]?.let { city.copy(aliases = city.aliases + it.aliases, raster = it) } ?: city }
        val ids = cities.mapTo(HashSet()) { it.id }
        val added = raster.filter { it.slug !in ids }.map {
            StampCity(
                id = it.slug, names = StampLang.entries.associateWith { lang -> it.names[lang] ?: it.stampLabel }, aliases = it.aliases,
                latin = it.stampLabel, nation = it.country, value = it.stampPrice, engraving = null, stamps = emptyList(), raster = it,
            )
        }
        return PostcardStampArt(stock, text, palettes, frame, postmark, mark, merged + added, neutral)
    }

    /** Cities whose name, Latin name or spelling starts with or contains the query; all when empty. */
    fun searchCities(query: String): List<StampCity> {
        val wanted = fold(query)
        if (wanted.isEmpty()) return cities
        val starts = cities.filter { city -> keys(city).any { it.startsWith(wanted) } }
        val within = cities.filter { city -> city !in starts && keys(city).any { it.contains(wanted) } }
        return starts + within
    }

    private fun printsOf(city: StampCity?): List<StampArt> = city?.stamps?.ifEmpty { null } ?: neutral

    private fun countOf(city: StampCity?): Int =
        minOf(PostcardBackStamp.VARIANTS, city?.raster?.stamps?.size?.takeIf { it > 0 } ?: printsOf(city).size)

    /** How many prints a tap on the stamp cycles through: the city's generated ones, else its drawn or the neutral ones. */
    fun variantCount(stamp: PostcardBackStamp?): Int = countOf(cityOf(stamp))

    /** The next variant a tap on the stamp shows, wrapping at the end of the set. */
    fun nextVariant(stamp: PostcardBackStamp?): Int = ((stamp?.variant ?: 0) + 1) % variantCount(stamp)

    fun backFace(stamp: PostcardBackStamp?, lang: StampLang): BackFace {
        val city = cityOf(stamp)
        val stamps = printsOf(city)
        // The sealed variant alone picks the print, on both platforms.
        val count = countOf(city)
        val variant = minOf(stamp?.variant ?: 0, PostcardBackStamp.VARIANTS - 1) % count
        val art = stamps[variant % stamps.size]
        val custom = stamp?.place
        // A slug from a newer registry still names the place, set in title case.
        val unknownSlug = if (city == null) stamp?.cityId?.let(::titleSlug) else null
        val place = custom ?: city?.names?.get(lang) ?: unknownSlug
        val date = PostcardBackStamp.postmarkDate(stamp?.dateIso)
        val inscription = when {
            city != null && custom == null -> city.latin
            place != null -> place.uppercase(lang.locale)
            else -> "REMANENCE"
        }
        return BackFace(
            city = city,
            art = art,
            variant = variant,
            count = count,
            engraving = city?.engraving,
            place = place,
            date = date,
            inscription = inscription,
            nation = city?.nation ?: "",
            stampTitle = city?.latin ?: "REMANENCE",
            stampValue = city?.value ?: (stamp?.dateIso?.take(4) ?: ""),
            stampLine = if (city != null) "${city.nation} · ${art.motif}" else art.motif,
        )
    }

    fun palette(id: String): StampPalette = palettes[id] ?: palettes.getValue("coal")

    /** The back's inks for a front: the style's own when it names them, else the palette the front's paints pick. */
    fun palette(scene: CollageRenderer.Scene): StampPalette {
        val tones = scene.art?.back ?: return palette(PostcardStamps.paletteFor(PostcardStamps.frontColors(scene)))
        // Its own id: these are not the inks the generated artwork was painted in.
        return StampPalette("${tones.base}/${tones.ink}",
            palette(tones.base).roles + mapOf("ink" to parseHex(tones.ink), "accent" to parseHex(tones.accent)))
    }

    private fun names(city: StampCity): List<String> = listOf(city.id, city.latin) + city.aliases + city.names.values

    private fun keys(city: StampCity): List<String> = names(city).map(::fold)

    companion object {
        fun parse(text: String): PostcardStampArt {
            val root = Json.parseToJsonElement(text).jsonObject
            val palettes = root.obj("palettes").mapValues { (id, value) ->
                StampPalette(id, value.jsonObject.mapValues { parseHex(it.value.jsonPrimitive.content) })
            }
            val frame = root.obj("frame").let {
                StampFrame(it.num("width"), it.num("height"), it.arr("window").map { v -> v.jsonPrimitive.float },
                    it.str("edge"), it.str("screen"))
            }
            val postmark = root.obj("postmark").let { PostmarkArt(it.num("width"), it.num("height"), it.str("waves")) }
            return PostcardStampArt(
                stock = parseHex(root.str("stock")),
                text = parseHex(root.str("text")),
                palettes = palettes,
                frame = frame,
                postmark = postmark,
                mark = plate(root.obj("mark")),
                cities = root.arr("cities").map { city(it.jsonObject) },
                neutral = root.arr("neutral").map { stamp(it.jsonObject) },
            ).also {
                require(it.neutral.isNotEmpty() && "coal" in it.palettes) { "stamp art is incomplete" }
            }
        }

        private fun city(o: JsonObject) = StampCity(
            id = o.str("id"),
            names = names(o.obj("names")),
            aliases = o["aliases"]?.jsonArray?.map { it.jsonPrimitive.content } ?: emptyList(),
            latin = o.str("latin"),
            nation = o.str("nation"),
            value = o.str("value"),
            engraving = o["engraving"]?.let { plate(it.jsonObject) },
            stamps = o.arr("stamps").map { stamp(it.jsonObject) },
        )

        private fun stamp(o: JsonObject) = StampArt(o.str("motif"), names(o.obj("names")), layers(o.arr("layers")))

        private fun plate(o: JsonObject) = Plate(o.num("width"), o.num("height"), layers(o.arr("layers")))

        private fun layers(array: JsonArray) = array.map { element ->
            val o = element.jsonObject
            ArtLayer(
                d = o.str("d"),
                fill = o["fill"]?.jsonPrimitive?.content,
                stroke = o["stroke"]?.jsonPrimitive?.content,
                w = o["w"]?.jsonPrimitive?.doubleOrNull?.toFloat(),
                o = o["o"]?.jsonPrimitive?.doubleOrNull?.toFloat(),
                t = o["t"]?.jsonArray?.map { it.jsonPrimitive.float }?.toFloatArray()?.takeIf { it.size == 6 },
            )
        }

        private fun names(o: JsonObject): Map<StampLang, String> = buildMap {
            o["en"]?.jsonPrimitive?.content?.let { put(StampLang.EN, it) }
            o["ru"]?.jsonPrimitive?.content?.let { put(StampLang.RU, it) }
            o["uk"]?.jsonPrimitive?.content?.let { put(StampLang.UK, it) }
        }

        private fun JsonObject.obj(key: String) = getValue(key).jsonObject
        private fun JsonObject.arr(key: String) = getValue(key).jsonArray
        private fun JsonObject.str(key: String) = (getValue(key) as JsonPrimitive).content
        private fun JsonObject.num(key: String) = getValue(key).jsonPrimitive.float

        private fun fold(value: String): String =
            Normalizer.normalize(value, Normalizer.Form.NFKD).replace(Regex("\\p{M}+"), "").lowercase(Locale.ROOT).trim()

        private fun titleSlug(slug: String): String =
            slug.split('-').joinToString(" ") { part -> part.replaceFirstChar { it.uppercaseChar() } }
    }
}

internal val StampLang.locale: Locale
    get() = when (this) {
        StampLang.EN -> Locale.ENGLISH
        StampLang.RU -> Locale.forLanguageTag("ru")
        StampLang.UK -> Locale.forLanguageTag("uk")
    }

internal fun parseHex(value: String): Int {
    val hex = value.removePrefix("#")
    val rgb = hex.take(6).toLong(16).toInt()
    val alpha = if (hex.length == 8) hex.substring(6, 8).toInt(16) else 0xff
    return (alpha shl 24) or (rgb and 0xffffff)
}

/**
 * The cached registry. The assets are 0.3 MB of JSON, so the UI reads them off the
 * main thread ([art] from a background dispatcher, `rememberPostcardStampArt`)
 * and takes [cachedArt] synchronously once it is there. JVM tests (and anything
 * without a context) can [install] a parsed copy, e.g. from the source tree.
 */
internal object PostcardStamps {
    const val ASSET = "postcard/stamp_art.json"

    @Volatile private var cached: PostcardStampArt? = null

    /** The registry if it is already parsed, else null; never reads the asset. */
    fun cachedArt(): PostcardStampArt? = cached

    /** Parses the asset on first use, blocking the caller: call it off the main thread. */
    fun art(assets: AssetManager): PostcardStampArt = cached ?: synchronized(this) {
        cached ?: PostcardStampArt.parse(assets.text(ASSET)).withRaster(rasterCities(assets)).also { cached = it }
    }

    private fun AssetManager.text(path: String) = open(path).bufferedReader(Charsets.UTF_8).use { it.readText() }

    /** An unreadable manifest costs the generated artwork, never the drawn cities. */
    private fun rasterCities(assets: AssetManager): List<RasterCity> =
        runCatching { parseRasterManifest(assets.text(RasterArt.MANIFEST)) }.getOrDefault(emptyList())

    fun install(art: PostcardStampArt) { synchronized(this) { cached = art } }

    /** Drops the cached registry, so a test can watch the first read again. */
    @androidx.annotation.VisibleForTesting
    internal fun forget() { synchronized(this) { cached = null } }

    /**
     * The front's style echoed in the back's inks: the most colourful of the
     * front's paints picks a tested palette (blue, wine, ochre or sage), a front
     * without colour gets coal. The site's `paletteFor` is the same rule.
     */
    fun paletteFor(colors: List<Int>): String {
        var bestChroma = 0f
        var bestHue = 0f
        for (color in colors) {
            val alpha = ((color ushr 24) and 255) / 255f
            if (alpha < 0.5f) continue
            val r = ((color ushr 16) and 255) / 255f
            val g = ((color ushr 8) and 255) / 255f
            val b = (color and 255) / 255f
            val max = maxOf(r, g, b)
            val min = minOf(r, g, b)
            val chroma = max - min
            if (chroma <= bestChroma) continue
            val hue = when (max) {
                r -> ((g - b) / chroma) % 6f
                g -> (b - r) / chroma + 2f
                else -> (r - g) / chroma + 4f
            }
            bestChroma = chroma
            bestHue = (hue * 60f + 360f) % 360f
        }
        if (bestChroma < 0.16f) return "coal"
        return when {
            bestHue >= 15f && bestHue < 70f -> "ochre"
            bestHue >= 70f && bestHue < 170f -> "sage"
            bestHue >= 170f && bestHue < 285f -> "blue"
            else -> "wine"
        }
    }

    /** The front's paints, from which the back takes its palette (the site's `frontColors`). */
    fun frontColors(scene: CollageRenderer.Scene): List<Int> =
        listOf(scene.paper, scene.ink, scene.sound, scene.soundInk, scene.note?.color ?: 0) + scene.decor.map { it.background } +
            listOfNotNull(scene.art?.inks?.get(CardArt.Ink.SURFACE), scene.art?.inks?.get(CardArt.Ink.EDGE))

    private val HANDLE = Regex("@?([\\p{L}\\p{N}._-]+)")
    /** An `@handle` token: the `@` opens the line or follows white space. */
    private val AT_HANDLE = Regex("(?:^|[\\s\\p{Z}])@([\\p{L}\\p{N}._-]+)")

    /**
     * The front's sender line → "@anna". Sealed lines read `From anna`
     * (`GeneratorExpression.senderMarkText` takes the normalized handle, no
     * `@`); older, translated or hand-made lines may already carry one
     * ("from @anna", "От @anna"), and then that `@handle` wins over the
     * line's first word. Web `senderHandle` is the same rule.
     */
    fun senderHandle(scene: CollageRenderer.Scene): String? =
        scene.provenance.firstOrNull { it.kind == dev.hryshyn.remanence.core.model.GeneratorExpression.ProvenanceKind.SENDER }
            ?.let { senderHandle(it.text) }

    internal fun senderHandle(line: String): String? {
        AT_HANDLE.find(line)?.let { return "@" + it.groupValues[1] }
        val prefix = dev.hryshyn.remanence.core.model.GeneratorExpression.SENDER_PREFIX
        val rest = if (line.startsWith(prefix)) line.substring(prefix.length) else line
        return HANDLE.find(rest.trim())?.groupValues?.get(1)?.let { "@$it" }
    }
}
