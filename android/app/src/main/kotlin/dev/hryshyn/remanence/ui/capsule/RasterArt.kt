package dev.hryshyn.remanence.ui.capsule

import android.content.res.AssetManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Typeface
import android.util.LruCache
import androidx.annotation.VisibleForTesting
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.platform.LocalContext
import java.io.InputStream
import java.text.Normalizer
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/**
 * Generated city artwork for the back: a full-bleed 3:4 picture that is framed,
 * recoloured, lettered and perforated here, and a landmark engraving kept as an
 * alpha mask. `tools/pack_postcard_art.py` writes the manifest and the files
 * (docs/postcard-raster-art.md). The site's `rasterArt.ts` keeps the same numbers.
 */
internal data class RasterFile(val width: Int, val height: Int, val hash: String)

internal data class RasterCity(
    val slug: String,
    val stampLabel: String,
    val stampPrice: String,
    val country: String,
    val aliases: List<String> = emptyList(),
    /** Only for a city the drawn registry does not have. */
    val names: Map<StampLang, String> = emptyMap(),
    /** The content hashes of its prints, in the order a tap shows them; the sealed variant picks one. */
    val stamps: List<String> = emptyList(),
    val engraving: RasterFile? = null,
) {
    /** The print a [variant] names; files are numbered from 1. */
    fun stampAsset(variant: Int): String = "postcard/raster/stamps/$slug-${variant + 1}.webp"
    val engravingAsset: String get() = "postcard/raster/engravings/$slug.webp"
}

/** The manifest's cities; none from a schema this build does not know. */
internal fun parseRasterManifest(text: String): List<RasterCity> {
    val root = Json.parseToJsonElement(text).jsonObject
    if (root["version"]?.jsonPrimitive?.int != RASTER_VERSION) return emptyList()
    fun JsonObject.str(key: String) = getValue(key).jsonPrimitive.content
    fun JsonObject.file(key: String) = get(key)?.jsonObject?.let {
        RasterFile(it.getValue("width").jsonPrimitive.int, it.getValue("height").jsonPrimitive.int, it.str("hash"))
    }
    return root.getValue("cities").jsonArray.map { element ->
        val o = element.jsonObject
        RasterCity(
            slug = o.str("slug"), stampLabel = o.str("stampLabel"), stampPrice = o.str("stampPrice"), country = o.str("country"),
            aliases = o["aliases"]?.jsonArray?.map { it.jsonPrimitive.content }.orEmpty(),
            names = o["names"]?.jsonObject?.let { names ->
                StampLang.entries.mapNotNull { lang -> names[lang.name.lowercase(Locale.ROOT)]?.let { lang to it.jsonPrimitive.content } }.toMap()
            }.orEmpty(),
            stamps = o["stamps"]?.jsonArray?.map { it.jsonPrimitive.content }.orEmpty(), engraving = o.file("engraving"),
        )
    }
}

internal const val RASTER_VERSION = 2

private val MARKS = Regex("\\p{M}+")
private val NOT_WORD = Regex("[^\\p{L}\\p{N}]+")

/** "New Orleans", "new-orleans" and "neworleans" are one place (`match_key` in the packer). */
internal fun rasterKey(value: String): String =
    Normalizer.normalize(value, Normalizer.Form.NFKD).replace(MARKS, "").lowercase(Locale.ROOT).replace(NOT_WORD, "")

/** The artwork's four paints. [recolor] is false for the inks it is already painted in. */
internal data class RasterPalette(val ink: Int, val mid: Int, val warm: Int, val paper: Int, val recolor: Boolean) {
    companion object {
        /** The inks the artwork is generated in. */
        val NATIVE = RasterPalette(0xFF1C3557.toInt(), 0xFF648AAE.toInt(), 0xFFD7983E.toInt(), 0xFFF6F3E8.toInt(), recolor = false)

        /**
         * The card's palette as the artwork's paints. The blue palette is the artwork's
         * own, so it is left alone; the paper takes a breath of the palette's sky.
         */
        fun of(palette: StampPalette): RasterPalette {
            if (palette.id == "blue") return NATIVE
            val sky = palette.roles.getValue("sky")
            fun paper(shift: Int): Int {
                val base = (NATIVE.paper ushr shift) and 255
                return (base + (((sky ushr shift) and 255) - base) * 0.12).roundToInt() shl shift
            }
            return RasterPalette(palette.ink, palette.roles.getValue("dusk"), palette.roles.getValue("sun"),
                (0xFF shl 24) or paper(16) or paper(8) or paper(0), recolor = true)
        }
    }
}

/** The approved mapping (`recolorImageData`): paper, warm accent, ink and mid tones by luminance and warmth, in place. */
internal fun recolorPixels(pixels: IntArray, palette: RasterPalette) {
    if (!palette.recolor) return
    for (i in pixels.indices) {
        val pixel = pixels[i]
        val alpha = pixel ushr 24
        if (alpha < 10) continue
        val r = (pixel ushr 16) and 255
        val g = (pixel ushr 8) and 255
        val b = pixel and 255
        val lum = 0.299 * r + 0.587 * g + 0.114 * b
        // Every branch is from + (to - from) * t.
        var from = palette.paper
        var to = palette.paper
        var t = 0.0
        var shade = 1.0
        when {
            lum > 224 && maxOf(r, g, b) - minOf(r, g, b) < 26 -> Unit
            r - b > 28 && lum > 95 -> {
                from = palette.warm; to = palette.warm
                shade = 0.85 + 0.15 * ((lum - 110) / 115).coerceIn(0.0, 1.0)
            }
            lum < 95 -> { from = palette.ink; to = palette.mid; t = lum / 95 * 0.28 }
            else -> { from = palette.mid; t = ((lum - 95) / 135).coerceAtMost(1.0) * 0.72 }
        }
        var out = alpha
        for (shift in intArrayOf(16, 8, 0)) {
            val start = (from ushr shift) and 255
            out = (out shl 8) or ((start + (((to ushr shift) and 255) - start) * t) * shade).roundToInt()
        }
        pixels[i] = out
    }
}

internal data class RasterFooter(val label: Float, val price: Float)

/** The footer's run on the 600 x 800 stamp, and the least space between the city and its price. */
private const val FOOTER_LEFT = 70f
private const val FOOTER_RIGHT = 530f
internal const val RASTER_FOOTER_ROOM = FOOTER_RIGHT - FOOTER_LEFT - 14f
private const val FOOTER_MIDDLE = 656f + 88f * 0.54f
private const val PRICE_SIZE = 44f
private const val LABEL_MIN = 22f
/** Half the cap height of Nimbus Roman Bold: capitals stand centred on the footer's middle line. */
private const val HALF_CAPS = 0.338f

/**
 * Sizes for the city and its price on one line. The city starts at the preview's
 * steps (48, 38 past seven letters, 31 past nine) and shrinks into the room the
 * price leaves; past its floor both shrink together, so they never meet.
 * [labelWidth] and [priceWidth] are the widths at 1 px of type.
 */
internal fun rasterFooter(label: String, labelWidth: Float, priceWidth: Float): RasterFooter {
    val length = label.codePointCount(0, label.length)
    val base = if (length > 9) 31f else if (length > 7) 38f else 48f
    val fitted = if (labelWidth > 0f) minOf(base, (RASTER_FOOTER_ROOM - priceWidth * PRICE_SIZE) / labelWidth) else base
    if (fitted >= LABEL_MIN) return RasterFooter(fitted, PRICE_SIZE)
    val both = minOf(1f, RASTER_FOOTER_ROOM / (labelWidth * LABEL_MIN + priceWidth * PRICE_SIZE))
    return RasterFooter(LABEL_MIN * both, PRICE_SIZE * both)
}

/** The part of the picture that covers the stamp's window, kept a little towards the sky. */
internal fun rasterCoverCrop(width: Int, height: Int): Rect {
    val ratio = 488f / 600f
    if (width.toFloat() / height > ratio) {
        val crop = (height * ratio).roundToInt()
        val left = (width - crop) / 2
        return Rect(left, 0, left + crop, height)
    }
    val crop = (width / ratio).roundToInt().coerceAtMost(height)
    val top = ((height - crop) * 0.35f).roundToInt()
    return Rect(0, top, width, top + crop)
}

/** The whole stamp, [width] px wide and 3:4: paper, picture, double frame, footer, and its notches cut out. */
internal fun framedStamp(art: Bitmap, label: String, price: String, palette: RasterPalette, serif: Typeface, width: Int): Bitmap {
    var picture = art
    if (palette.recolor) {
        val pixels = IntArray(art.width * art.height)
        art.getPixels(pixels, 0, art.width, 0, 0, art.width, art.height)
        recolorPixels(pixels, palette)
        picture = Bitmap.createBitmap(pixels, art.width, art.height, Bitmap.Config.ARGB_8888)
    }
    // Filtering reads four pixels: halve first, or the fine lines of a small print would flicker out.
    while (picture.width >= 2 * width * 488 / 600 && picture.width > 1) {
        picture = Bitmap.createScaledBitmap(picture, picture.width / 2, picture.height / 2, true)
    }
    val print = Bitmap.createBitmap(width, width * 4 / 3, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(print)
    canvas.scale(width / 600f, width / 600f)
    canvas.drawColor(palette.paper)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    canvas.drawBitmap(picture, rasterCoverCrop(picture.width, picture.height), RectF(56f, 56f, 544f, 656f), paint)
    paint.color = palette.ink
    paint.style = Paint.Style.STROKE
    paint.strokeWidth = 4.5f
    canvas.drawRect(46f, 46f, 554f, 754f, paint)
    paint.strokeWidth = 2.2f
    canvas.drawRect(56f, 56f, 544f, 744f, paint)
    paint.strokeWidth = 3.2f
    canvas.drawLine(56f, 656f, 544f, 656f, paint)

    paint.style = Paint.Style.FILL
    paint.typeface = serif
    paint.isSubpixelText = true
    paint.isLinearText = true
    paint.textSize = 100f
    val footer = rasterFooter(label, paint.measureText(label) / 100f, paint.measureText(price) / 100f)
    paint.textSize = footer.label
    canvas.drawText(label, FOOTER_LEFT, FOOTER_MIDDLE + footer.label * HALF_CAPS, paint)
    paint.textSize = footer.price
    paint.textAlign = Paint.Align.RIGHT
    canvas.drawText(price, FOOTER_RIGHT, FOOTER_MIDDLE + footer.price * HALF_CAPS, paint)

    paint.xfermode = PorterDuffXfermode(PorterDuff.Mode.CLEAR)
    for (i in 1 until 13) for (y in floatArrayOf(0f, 800f)) canvas.drawCircle(600f / 13 * i, y, 13.5f, paint)
    for (j in 1 until 17) for (x in floatArrayOf(0f, 600f)) canvas.drawCircle(x, 800f / 17 * j, 13.5f, paint)
    return print
}

/** A city's finished prints. What is null is drawn as SVG, unless it is still [loading]. */
internal class RasterPrints(val stamp: Bitmap? = null, val plate: Bitmap? = null, val loading: Boolean = false) {
    companion object { val NONE = RasterPrints() }
}

/** Reads, prints and keeps the artwork. [prints] blocks: call it off the main thread. */
internal object RasterArt {
    const val MANIFEST = "postcard/raster_manifest.json"

    private val stamps = object : LruCache<String, Bitmap>(8 * 1024 * 1024) {
        override fun sizeOf(key: String, value: Bitmap) = value.byteCount
    }
    private val plates = LruCache<String, Bitmap>(3)
    /** Assets do not change while the app runs: a missing one stays missing. */
    private val missing = ConcurrentHashMap.newKeySet<String>()

    /** Stands in for the app's assets in tests. */
    @VisibleForTesting
    @Volatile internal var source: ((String) -> InputStream)? = null

    @VisibleForTesting
    internal fun forget() { stamps.evictAll(); plates.evictAll(); missing.clear() }

    fun open(assets: AssetManager): (String) -> InputStream = source ?: { path -> assets.open(path) }

    /** The drawn width for [target] px: a few steps, so nearby sizes share one print. */
    fun bucket(target: Float): Int = BUCKETS.firstOrNull { it >= target } ?: BUCKETS.last()
    private val BUCKETS = intArrayOf(96, 192, 288, 384, 576, 768)

    private fun key(city: RasterCity, variant: Int, palette: RasterPalette, bucket: Int) =
        "${city.slug}|$variant|${palette.hashCode()}|$bucket"

    /** What is ready at once; [RasterPrints.loading] when [prints] has something to add. */
    fun cached(city: RasterCity, palette: StampPalette, bucket: Int, plate: Boolean, variant: Int = 0): RasterPrints {
        val stamped = variant in city.stamps.indices
        val stamp = if (stamped) stamps.get(key(city, variant, RasterPalette.of(palette), bucket)) else null
        val mask = if (plate && city.engraving != null) plates.get(city.engravingAsset) else null
        val waiting = (stamped && stamp == null && city.stampAsset(variant) !in missing) ||
            (plate && city.engraving != null && mask == null && city.engravingAsset !in missing)
        return RasterPrints(stamp, mask, waiting)
    }

    fun prints(
        open: (String) -> InputStream, city: RasterCity, palette: StampPalette, bucket: Int, serif: Typeface, plate: Boolean = true,
        variant: Int = 0,
    ): RasterPrints {
        val inks = RasterPalette.of(palette)
        val stamp = if (variant !in city.stamps.indices) null else {
            val key = key(city, variant, inks, bucket)
            stamps.get(key) ?: read(open, city.stampAsset(variant)) { framedStamp(it, city.stampLabel, city.stampPrice, inks, serif, bucket) }
                ?.also { print -> print.prepareToDraw(); stamps.put(key, print) }
        }
        val mask = if (!plate || city.engraving == null) null else {
            plates.get(city.engravingAsset) ?: read(open, city.engravingAsset) { it.setHasMipMap(true); it }
                ?.also { print -> print.prepareToDraw(); plates.put(city.engravingAsset, print) }
        }
        return RasterPrints(stamp, mask)
    }

    private fun read(open: (String) -> InputStream, path: String, print: (Bitmap) -> Bitmap): Bitmap? = try {
        val art = open(path).use { BitmapFactory.decodeStream(it) }
        if (art == null) missing += path
        art?.let(print)
    } catch (_: java.io.IOException) {
        missing += path
        null
    } catch (_: OutOfMemoryError) {
        null
    }
}

/**
 * The prints of [face]'s city with the stamp [stampWidth] px wide: at once from the cache,
 * else a moment later from [Dispatchers.IO]. No city, or one without artwork, has none.
 * With [ahead] the print a tap would show is made too, so the tap changes the stamp at once.
 */
@Composable
internal fun rememberRasterPrints(
    face: BackFace?, palette: StampPalette?, stampWidth: Float, fonts: BackFonts, plate: Boolean = true, ahead: Boolean = false,
): RasterPrints {
    val city = face?.raster
    if (city == null || palette == null) return RasterPrints.NONE
    val variant = face.variant
    val assets = LocalContext.current.assets
    val bucket = RasterArt.bucket(stampWidth)
    var prints by remember(city, palette, bucket, plate, variant) { mutableStateOf(RasterArt.cached(city, palette, bucket, plate, variant)) }
    if (prints.loading) {
        LaunchedEffect(city, palette, bucket, plate, variant) {
            prints = withContext(Dispatchers.IO) { RasterArt.prints(RasterArt.open(assets), city, palette, bucket, fonts.serifBold, plate, variant) }
        }
    } else if (ahead && city.stamps.size > 1) {
        LaunchedEffect(city, palette, bucket, variant) {
            withContext(Dispatchers.IO) {
                RasterArt.prints(RasterArt.open(assets), city, palette, bucket, fonts.serifBold, plate = false, variant = (variant + 1) % city.stamps.size)
            }
        }
    }
    return prints
}

/** The stamp's height over its width: 3:4 for a generated one, the drawn frame's else. */
internal fun stampAspect(art: PostcardStampArt, face: BackFace, prints: RasterPrints): Float =
    if (prints.stamp != null || (prints.loading && face.raster?.stamps?.isNotEmpty() == true)) 4f / 3f else art.frame.height / art.frame.width

/** A generated stamp across the whole width, with the drawn stamps' soft shadow under its paper. */
internal fun DrawScope.drawRasterStamp(print: Bitmap) {
    val image = print.asImageBitmap()
    val k = size.width / image.width
    translate(0f, 0.01f * size.width) {
        scale(k, k, Offset.Zero) { drawImage(image, colorFilter = ColorFilter.tint(Color(0x22142030))) }
    }
    scale(k, k, Offset.Zero) { drawImage(image) }
}

/**
 * Where a generated engraving stands, in card widths: as wide as the drawn plates at
 * most, on their ground line. The site's `.card-back-raster` is the same box.
 */
private const val RASTER_PLATE_WIDTH = 65f
private const val RASTER_PLATE_HEIGHT = 48.75f
private const val RASTER_PLATE_BOTTOM = 113.5f

/**
 * The engraving's tone, as approved on the preview (its slider stood at 12%, December 2026). It is stronger than
 * the drawn plates' [PLATE_TONE]: those are pressed in three passes, this one is a single thin line.
 * The site's `RASTER_PLATE_TONE` is the same.
 */
internal const val RASTER_PLATE_TONE = 0.12f

/** The mask in [ink] at [RASTER_PLATE_TONE], one tinted draw; [px] is a hundredth of the card's width. */
internal fun DrawScope.drawRasterPlate(mask: Bitmap, ink: Int, px: Float) {
    val k = minOf(RASTER_PLATE_WIDTH * px / mask.width, RASTER_PLATE_HEIGHT * px / mask.height)
    translate(50f * px - mask.width * k / 2f, RASTER_PLATE_BOTTOM * px - mask.height * k) {
        scale(k, k, Offset.Zero) { drawImage(mask.asImageBitmap(), alpha = RASTER_PLATE_TONE, colorFilter = ColorFilter.tint(Color(ink))) }
    }
}
