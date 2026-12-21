package dev.hryshyn.remanence.ui.create.ordered

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.RadialGradient
import android.graphics.Shader
import kotlin.math.PI
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.random.Random
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

enum class CoverArtStyle { WATERCOLOR, RISOGRAPH, FILM, LINOCUT, OIL_PASTEL }

/** One candidate cover. [preview] is a ~720px bitmap; [seed]/[style]/[prompt] fully determine the print master. */
class CoverVariant(
    val id: String,
    val style: CoverArtStyle,
    val seed: Int,
    val prompt: String,
    val preview: Bitmap,
    /** A ready print-size front (the real "your collage" render); null for generated art. Kept in memory only. */
    val printSource: Bitmap? = null,
) {
    override fun equals(other: Any?) = other is CoverVariant && other.id == id
    override fun hashCode() = id.hashCode()
}

class PrintMasterResult(
    val bitmap: Bitmap,
    val width: Int,
    val height: Int,
    /** Local texture suitability: true unless the picture is blank/flat. */
    val textureOk: Boolean,
    val textureScore: Double,
    /** Stable hash of sampled pixels, for determinism checks. */
    val fingerprint: Long,
)

/** The single seam to swap in Nano Banana / Imagen / any image API later. */
interface PostcardCoverGenerator {
    suspend fun generatePreviews(prompt: String, style: CoverArtStyle, seed: Int): List<CoverVariant>
    suspend fun renderPrintMaster(variant: CoverVariant): PrintMasterResult
    fun readyCatalog(): List<CoverVariant>

    /**
     * Fallback for the "your collage" tile while the real collage render is
     * not ready (or cannot be drawn): the sender's photos as a quiet
     * three-up; null when there is nothing to show.
     */
    fun ownCollageCover(photos: List<Bitmap>): CoverVariant? = null
}

/** Deterministic, offline, painterly procedural covers. Zero network. */
class PlaceholderPostcardCoverGenerator : PostcardCoverGenerator {
    override suspend fun generatePreviews(prompt: String, style: CoverArtStyle, seed: Int): List<CoverVariant> =
        withContext(Dispatchers.Default) {
            List(4) { i -> variant("gen-${style.name}-${mix(prompt.hashCode(), seed, i)}", style, mix(prompt.hashCode(), seed, i), prompt) }
        }

    override suspend fun renderPrintMaster(variant: CoverVariant): PrintMasterResult = withContext(Dispatchers.Default) {
        val source = variant.printSource
        val bmp = when {
            source != null && source.width == PRINT_W && source.height == PRINT_H -> source
            source != null -> Bitmap.createScaledBitmap(source, PRINT_W, PRINT_H, true)
            variant.id.startsWith(OWN_COLLAGE_ID) -> Bitmap.createScaledBitmap(variant.preview, PRINT_W, PRINT_H, true)
            else -> render(PRINT_W, PRINT_H, variant.style, variant.seed)
        }
        val (score, fp) = analyse(bmp)
        PrintMasterResult(bmp, PRINT_W, PRINT_H, score >= MIN_TEXTURE, score, fp)
    }

    override fun readyCatalog(): List<CoverVariant> {
        val styles = CoverArtStyle.values()
        return List(6) { i -> variant("ready-$i", styles[i % styles.size], 9000 + i * 17, "") }
    }

    override fun ownCollageCover(photos: List<Bitmap>): CoverVariant? {
        val shots = photos.take(3).ifEmpty { return null }
        val bmp = Bitmap.createBitmap(PREVIEW_W, PREVIEW_H, Bitmap.Config.ARGB_8888)
        val c = Canvas(bmp)
        c.drawColor(Color.WHITE)
        val pad = PREVIEW_W * 0.04f
        val gap = pad / 2f
        // One large frame on the left, the rest stacked on the right: a quiet three-up on white card.
        val frames = when (shots.size) {
            1 -> listOf(android.graphics.RectF(pad, pad, PREVIEW_W - pad, PREVIEW_H - pad))
            2 -> listOf(android.graphics.RectF(pad, pad, PREVIEW_W / 2f - gap / 2, PREVIEW_H - pad),
                android.graphics.RectF(PREVIEW_W / 2f + gap / 2, pad, PREVIEW_W - pad, PREVIEW_H - pad))
            else -> listOf(android.graphics.RectF(pad, pad, PREVIEW_W * 0.6f - gap / 2, PREVIEW_H - pad),
                android.graphics.RectF(PREVIEW_W * 0.6f + gap / 2, pad, PREVIEW_W - pad, PREVIEW_H / 2f - gap / 2),
                android.graphics.RectF(PREVIEW_W * 0.6f + gap / 2, PREVIEW_H / 2f + gap / 2, PREVIEW_W - pad, PREVIEW_H - pad))
        }
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        shots.zip(frames).forEach { (photo, dst) ->
            // Centre-crop each photo into its frame.
            val scale = maxOf(dst.width() / photo.width, dst.height() / photo.height)
            val sw = dst.width() / scale; val sh = dst.height() / scale
            val sx = (photo.width - sw) / 2f; val sy = (photo.height - sh) / 2f
            c.drawBitmap(photo, android.graphics.Rect(sx.toInt(), sy.toInt(), (sx + sw).toInt(), (sy + sh).toInt()), dst, paint)
        }
        return CoverVariant("$OWN_COLLAGE_ID-${shots.size}", CoverArtStyle.FILM, 0, "", bmp)
    }

    private fun variant(id: String, style: CoverArtStyle, seed: Int, prompt: String) =
        CoverVariant(id, style, seed, prompt, render(PREVIEW_W, PREVIEW_H, style, seed))

    companion object {
        const val PREVIEW_W = 720
        const val PREVIEW_H = 480
        const val PRINT_W = 2048
        const val PRINT_H = 1366
        const val MIN_TEXTURE = 4.0
        const val OWN_COLLAGE_ID = "own-collage"

        private fun mix(a: Int, b: Int, c: Int): Int = ((a * 31 + b) * 31 + c) * 0x2545F491 xor (a shl 7)

        /** Luminance std-dev on a 64x64 sample grid plus a stable fingerprint. */
        internal fun analyse(bmp: Bitmap): Pair<Double, Long> {
            val n = 64
            var sum = 0.0; var sq = 0.0; var fp = 1125899906842597L
            for (gy in 0 until n) for (gx in 0 until n) {
                val p = bmp.getPixel((gx * (bmp.width - 1)) / (n - 1), (gy * (bmp.height - 1)) / (n - 1))
                val l = 0.299 * Color.red(p) + 0.587 * Color.green(p) + 0.114 * Color.blue(p)
                sum += l; sq += l * l; fp = fp * 31 + (p.toLong() and 0xFFFFFFFFL)
            }
            val cnt = (n * n).toDouble(); val mean = sum / cnt
            return sqrt((sq / cnt - mean * mean).coerceAtLeast(0.0)) to fp
        }

        internal fun render(w: Int, h: Int, style: CoverArtStyle, seed: Int): Bitmap {
            val bmp = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
            val c = Canvas(bmp)
            val r = Random(seed)
            val hue = r.nextFloat() * 360f
            fun hsv(dh: Float, s: Float, v: Float, a: Int = 255) = Color.HSVToColor(a, floatArrayOf((hue + dh + 360f) % 360f, s, v))
            val p = Paint(Paint.ANTI_ALIAS_FLAG)
            val u = w / 100f
            val sunX = w * (0.2f + r.nextFloat() * 0.6f); val sunY = h * (0.2f + r.nextFloat() * 0.2f)
            val sunR = u * (7f + r.nextFloat() * 6f)
            fun hills(layers: Int, colorOf: (Int) -> Int, alpha: Int, jitter: Float = 0f) {
                for (i in 0 until layers) {
                    val base = h * (0.52f + i * 0.13f); val amp = h * (0.05f + r.nextFloat() * 0.07f)
                    val f = 1f + r.nextFloat() * 2f; val ph = r.nextFloat() * 6.28f
                    val path = Path().apply {
                        moveTo(0f, h.toFloat())
                        var x = 0f
                        while (x <= w) { lineTo(x, base + amp * sin(x / w * f * 2 * PI.toFloat() + ph) + jitter * (r.nextFloat() - .5f)); x += u }
                        lineTo(w.toFloat(), h.toFloat()); close()
                    }
                    p.style = Paint.Style.FILL; p.color = colorOf(i); p.alpha = alpha; c.drawPath(path, p)
                }
            }
            when (style) {
                CoverArtStyle.WATERCOLOR -> {
                    c.drawColor(Color.rgb(250, 246, 236))
                    repeat(26) { // soft overlapping washes
                        p.color = hsv(r.nextFloat() * 70f - 35f, 0.25f + r.nextFloat() * .3f, 0.9f, 38)
                        c.drawCircle(r.nextFloat() * w, r.nextFloat() * h * .7f, u * (10f + r.nextFloat() * 22f), p)
                    }
                    p.color = hsv(40f, .5f, 1f, 200); c.drawCircle(sunX, sunY, sunR, p)
                    hills(3, { hsv(i0(it) * 25f, .45f, .85f - it * .1f) }, 120, u * .8f)
                }
                CoverArtStyle.RISOGRAPH -> {
                    c.drawColor(Color.rgb(247, 243, 233))
                    val pink = Color.rgb(255, 72, 144); val teal = Color.rgb(0, 150, 160)
                    p.xfermode = PorterDuffXfermode(PorterDuff.Mode.MULTIPLY)
                    p.color = pink; c.drawCircle(sunX, sunY, sunR * 1.4f, p)
                    hills(2, { if (it % 2 == 0) teal else pink }, 210, u)
                    p.color = Color.argb(90, 0, 150, 160) // halftone dots
                    var y = h * .1f; while (y < h) { var x = (y / (u * 2f)).toInt() % 2 * u; while (x < w) { c.drawCircle(x, y, u * .35f, p); x += u * 2f }; y += u * 2f }
                    p.xfermode = null
                }
                CoverArtStyle.FILM -> {
                    p.shader = LinearGradient(0f, 0f, 0f, h.toFloat(), hsv(20f, .35f, .95f), hsv(-20f, .55f, .55f), Shader.TileMode.CLAMP)
                    c.drawRect(0f, 0f, w.toFloat(), h.toFloat(), p); p.shader = null
                    p.color = Color.rgb(255, 236, 190); c.drawCircle(sunX, sunY, sunR, p)
                    hills(3, { hsv(-10f * it, .6f, .5f - it * .1f) }, 235)
                    repeat(w * h / 70) { // grain
                        p.color = if (r.nextBoolean()) Color.argb(26, 255, 255, 255) else Color.argb(30, 0, 0, 0)
                        c.drawPoint(r.nextFloat() * w, r.nextFloat() * h, p)
                    }
                    p.shader = RadialGradient(w / 2f, h / 2f, w * .65f, Color.TRANSPARENT, Color.argb(150, 20, 10, 0), Shader.TileMode.CLAMP)
                    c.drawRect(0f, 0f, w.toFloat(), h.toFloat(), p); p.shader = null
                    p.style = Paint.Style.STROKE; p.strokeWidth = u * 3.2f; p.color = Color.rgb(246, 242, 232)
                    c.drawRect(0f, 0f, w.toFloat(), h.toFloat(), p)
                }
                CoverArtStyle.LINOCUT -> {
                    val paper = Color.rgb(240, 232, 214); val ink = Color.rgb(28, 32, 48)
                    c.drawColor(paper)
                    p.color = ink; c.drawCircle(sunX, sunY, sunR, p)
                    hills(3, { if (it % 2 == 0) ink else paper }, 255, u * 1.2f)
                    p.style = Paint.Style.STROKE; p.strokeCap = Paint.Cap.ROUND; p.strokeWidth = u * .35f
                    repeat(220) { // carved gouges
                        p.color = if (r.nextBoolean()) paper else ink
                        val x = r.nextFloat() * w; val y = r.nextFloat() * h; val l = u * (2f + r.nextFloat() * 6f)
                        c.drawLine(x, y, x + l, y - l * .4f, p)
                    }
                }
                CoverArtStyle.OIL_PASTEL -> {
                    c.drawColor(Color.rgb(34, 36, 52))
                    p.style = Paint.Style.STROKE; p.strokeCap = Paint.Cap.ROUND; p.strokeWidth = u * 1.3f
                    repeat(2600) {
                        val x = r.nextFloat() * w; val y = r.nextFloat() * h
                        val wave = h * (0.55f + 0.08f * sin(x / w * 5f + hue))
                        p.color = when {
                            kotlin.math.hypot(x - sunX, y - sunY) < sunR * 1.5f -> hsv(40f, .6f, 1f)
                            y < wave -> hsv(r.nextFloat() * 50f - 25f, .55f, .55f + r.nextFloat() * .4f)
                            else -> hsv(150f + r.nextFloat() * 40f, .5f, .35f + r.nextFloat() * .4f)
                        }
                        val l = u * (1.5f + r.nextFloat() * 3f); val a = r.nextFloat() * .6f - .3f
                        c.drawLine(x, y, x + l * kotlin.math.cos(a), y + l * sin(a), p)
                    }
                }
            }
            return bmp
        }

        private fun i0(i: Int) = i.toFloat()
    }
}
