package dev.hryshyn.remanence.ui.collage

import android.graphics.Bitmap
import kotlin.math.abs

/**
 * The mood of a photo set and how well each bundled style's palette suits it.
 * Plain arithmetic over a few thousand sampled pixels; the web's `photoMood.ts`
 * is the same code with the same constants, and both have the same golden test.
 *
 * The result only orders the chooser. It never hides, changes or seals a style.
 */
internal data class PhotoMood(
    /** 0 bright … 1 dark. */
    val darkness: Double,
    /** 0 grey … 1 saturated, loud colour. */
    val vividness: Double,
    /** 0 cold … 0.5 neutral … 1 warm. */
    val warmth: Double,
    /** 0 flat haze … 1 full range from black to white. */
    val contrast: Double,
) {
    companion object {
        /** Photos are read as a grid of at most this many points per side. */
        private const val GRID = 48

        /** One photo's mood from packed sRGB colours; alpha is ignored. Null when there are none. */
        fun ofPixels(argb: IntArray): PhotoMood? {
            if (argb.isEmpty()) return null
            val count = argb.size
            val lumas = DoubleArray(count)
            val chromas = DoubleArray(count)
            var lumaSum = 0.0
            var chromaSum = 0.0
            var warmthSum = 0.0
            for (index in 0 until count) {
                val r = ((argb[index] shr 16) and 255) / 255.0
                val g = ((argb[index] shr 8) and 255) / 255.0
                val b = (argb[index] and 255) / 255.0
                lumas[index] = luma(r, g, b)
                chromas[index] = maxOf(r, g, b) - minOf(r, g, b)
                lumaSum += lumas[index]
                chromaSum += chromas[index]
                warmthSum += r - b
            }
            lumas.sort()
            chromas.sort()
            fun at(sorted: DoubleArray, part: Double) = sorted[(part * (count - 1)).toInt()]
            // Neon on black is mostly black: the loud tenth of the pixels counts as much as the average.
            val vivid = (chromaSum / count + at(chromas, 0.9)) / 2
            return PhotoMood(
                darkness = ((0.7 - lumaSum / count) / 0.5).coerceIn(0.0, 1.0),
                vividness = ((vivid - 0.08) / 0.42).coerceIn(0.0, 1.0),
                warmth = (0.5 + (warmthSum / count) * 1.6).coerceIn(0.0, 1.0),
                contrast = ((at(lumas, 0.95) - at(lumas, 0.05) - 0.3) / 0.6).coerceIn(0.0, 1.0),
            )
        }

        /** The set's mood: every photo counts the same. */
        fun combine(moods: List<PhotoMood>): PhotoMood? = if (moods.isEmpty()) null else PhotoMood(
            darkness = moods.sumOf { it.darkness } / moods.size,
            vividness = moods.sumOf { it.vividness } / moods.size,
            warmth = moods.sumOf { it.warmth } / moods.size,
            contrast = moods.sumOf { it.contrast } / moods.size,
        )

        /** Samples already decoded photos; a photo that cannot be read is left out. */
        fun ofBitmaps(bitmaps: Collection<Bitmap>): PhotoMood? =
            combine(bitmaps.mapNotNull { bitmap -> runCatching { ofPixels(sample(bitmap)) }.getOrNull() })

        /** The middle pixel of each grid cell. */
        private fun sample(bitmap: Bitmap): IntArray {
            val columns = minOf(GRID, bitmap.width)
            val rows = minOf(GRID, bitmap.height)
            val row = IntArray(bitmap.width)
            val out = IntArray(columns * rows)
            for (y in 0 until rows) {
                bitmap.getPixels(row, 0, bitmap.width, 0, (2 * y + 1) * bitmap.height / (2 * rows), bitmap.width, 1)
                for (x in 0 until columns) out[y * columns + x] = row[(2 * x + 1) * bitmap.width / (2 * columns)]
            }
            return out
        }
    }
}

internal object StyleMood {
    /** Darkness leads, contrast matters least. */
    private val WEIGHTS = doubleArrayOf(0.4, 0.25, 0.2, 0.15)

    /** How much closer the after-dark styles (pack 6) stand to a night set than their palettes alone say. */
    private const val NIGHT_LIFT = 0.15

    /** 0 by day … 1 for a set shot after dark: concerts, clubs, night streets. */
    fun nightness(mood: PhotoMood): Double = ((mood.darkness - 0.6) / 0.3).coerceIn(0.0, 1.0)

    /** Warm light on a scene that is neither night nor grey: late sun. */
    fun goldenHour(mood: PhotoMood): Boolean = mood.warmth >= 0.62 && nightness(mood) < 0.5 && mood.vividness >= 0.25

    /** How many palettes of a pack 7 layout a photo set is offered. */
    const val PALETTES_SHOWN = 4

    /**
     * The [count] palettes among [ids] that suit the photos best, best first;
     * without a mood the first ones in the registry's own order.
     */
    fun bestPalettes(ids: List<String>, mood: PhotoMood?, count: Int = PALETTES_SHOWN): List<String> {
        val fit = mood?.let(::fit) ?: return ids.take(count)
        return ids.sortedByDescending { fit[it] ?: 0.0 }.take(count)
    }

    /** The palette decides more than chance, yet the draft's own order still shows through. */
    private const val MOOD_SHARE = 0.65

    private val ids: List<String> by lazy { StyleRegistry.ids.sorted() }

    /** Each dimension of every style, as its place among all styles. */
    private val dims: List<DoubleArray> by lazy {
        val raw = ids.map(::rawProfile)
        List(4) { dim -> places(DoubleArray(raw.size) { raw[it][dim] }) }
    }

    /**
     * How well each bundled style suits the mood: 1 the best of the whole registry,
     * 0 the worst. It depends on the mood alone, so a style keeps its fit whichever
     * layouts happen to be drawable.
     */
    fun fit(mood: PhotoMood): Map<String, Double> {
        val wanted = doubleArrayOf(mood.darkness, mood.vividness, mood.warmth, mood.contrast)
        val lift = NIGHT_LIFT * nightness(mood)
        val near = DoubleArray(ids.size) { index ->
            var distance = if (StyleRegistry.style(ids[index])!!.version == PACK6_VERSION) -lift else 0.0
            for (dim in 0 until 4) distance += WEIGHTS[dim] * abs(dims[dim][index] - wanted[dim])
            -distance
        }
        val places = places(near)
        return ids.indices.associate { ids[it] to places[it] }
    }

    /** Lower comes first. [chance] is the draft's seeded place, 0…1. */
    fun orderKey(fit: Double?, chance: Double): Double =
        MOOD_SHARE * (1 - (fit ?: 0.5)) + (1 - MOOD_SHARE) * chance

    /** What the card looks like at arm's length: mostly paper, some surface and band, a little edge. */
    private fun rawProfile(id: String): DoubleArray {
        val palette = StyleRegistry.style(id)!!.palette
        val paper = channels(palette.paper)
        val surface = channels(palette.surface)
        val sound = channels(palette.sound)
        val edge = channels(palette.edge)
        val ink = channels(palette.ink)
        fun mix(of: (DoubleArray) -> Double) = 0.5 * of(paper) + 0.2 * of(surface) + 0.2 * of(sound) + 0.1 * of(edge)
        val brightness = { c: DoubleArray -> luma(c[0], c[1], c[2]) }
        return doubleArrayOf(
            1 - mix(brightness),
            mix { c -> maxOf(c[0], c[1], c[2]) - minOf(c[0], c[1], c[2]) },
            mix { c -> c[0] - c[2] },
            abs(brightness(ink) - brightness(paper)),
        )
    }

    private fun channels(hex: String): DoubleArray {
        val value = hex.removePrefix("#").toInt(16)
        return doubleArrayOf(((value shr 16) and 255) / 255.0, ((value shr 8) and 255) / 255.0, (value and 255) / 255.0)
    }

    /** Places each value among all of them, 0 lowest … 1 highest; equal values share their middle place. */
    private fun places(values: DoubleArray): DoubleArray {
        if (values.size < 2) return DoubleArray(values.size) { 0.5 }
        return DoubleArray(values.size) { index ->
            val less = values.count { it < values[index] }
            val equal = values.count { it == values[index] }
            (less + (equal - 1) / 2.0) / (values.size - 1)
        }
    }
}

private fun luma(r: Double, g: Double, b: Double): Double = 0.2126 * r + 0.7152 * g + 0.0722 * b
