package dev.hryshyn.remanence.ui.create.ordered

import android.content.res.AssetManager
import androidx.annotation.StringRes
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Canvas as GraphicsCanvas
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.CanvasDrawScope
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import dev.hryshyn.remanence.R
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject

/** What the sheet says about a style and the name of its drawing: a new style is one more line here. */
internal enum class CoverStyleFace(val style: CoverArtStyle, val art: String, @get:StringRes val label: Int, @get:StringRes val mood: Int) {
    WATERCOLOR(CoverArtStyle.WATERCOLOR, "watercolor", R.string.ordered_style_watercolor, R.string.ordered_mood_watercolor),
    RISOGRAPH(CoverArtStyle.RISOGRAPH, "risograph", R.string.ordered_style_risograph, R.string.ordered_mood_risograph),
    FILM(CoverArtStyle.FILM, "film", R.string.ordered_style_film, R.string.ordered_mood_film),
    LINOCUT(CoverArtStyle.LINOCUT, "linocut", R.string.ordered_style_linocut, R.string.ordered_mood_linocut),
    OIL_PASTEL(CoverArtStyle.OIL_PASTEL, "pastel", R.string.ordered_style_pastel, R.string.ordered_mood_pastel);

    companion object {
        fun of(style: CoverArtStyle): CoverStyleFace = entries.first { it.style == style }
    }
}

/** One vector layer; the fields are described in the site's `tools/cover-style-art.mjs`, which draws them. */
internal class CoverStyleLayer(
    val path: Path,
    val fill: Brush?,
    val stroke: Color?,
    val strokeWidth: Float,
    val opacity: Float,
    val multiply: Boolean,
    val clip: Path?,
)

/**
 * The previews of the art styles: one coast with a lighthouse in each
 * technique, as vector layers in a 720 x 480 box. The asset is the site's
 * `coverStyleArt.json`, byte for byte.
 */
internal class CoverStyleArt(val width: Float, val height: Float, val styles: Map<String, List<CoverStyleLayer>>) {
    /** Fills the canvas with the drawing, centred, as `slice` does on the site. */
    fun DrawScope.drawStyle(face: CoverStyleFace) {
        val layers = styles[face.art] ?: return
        val zoom = maxOf(size.width / this@CoverStyleArt.width, size.height / this@CoverStyleArt.height)
        withTransform({
            translate((size.width - this@CoverStyleArt.width * zoom) / 2f, (size.height - this@CoverStyleArt.height * zoom) / 2f)
            scale(zoom, zoom, Offset.Zero)
        }) {
            layers.forEach { layer ->
                val clip = layer.clip
                if (clip == null) drawLayer(layer) else clipPath(clip) { drawLayer(layer) }
            }
        }
    }

    private fun DrawScope.drawLayer(layer: CoverStyleLayer) {
        val blend = if (layer.multiply) BlendMode.Multiply else BlendMode.SrcOver
        layer.fill?.let { drawPath(layer.path, it, alpha = layer.opacity, blendMode = blend) }
        layer.stroke?.let {
            drawPath(layer.path, it, alpha = layer.opacity, blendMode = blend,
                style = Stroke(layer.strokeWidth, cap = StrokeCap.Round, join = StrokeJoin.Round))
        }
    }

    /** The drawing at exactly [size] pixels, so a scrolling list or a sliding sheet moves one picture. */
    fun render(face: CoverStyleFace, size: IntSize): ImageBitmap {
        val image = ImageBitmap(size.width, size.height)
        // The row and the list may ask for one style at once, and a gradient brush keeps its last shader.
        synchronized(face) {
            CanvasDrawScope().draw(Density(1f), LayoutDirection.Ltr, GraphicsCanvas(image), Size(size.width.toFloat(), size.height.toFloat())) {
                drawStyle(face)
            }
        }
        return image
    }

    companion object {
        const val ASSET = "ordered/cover_style_art.json"

        @Volatile private var cached: CoverStyleArt? = null

        fun cached(): CoverStyleArt? = cached

        /** Parses the asset on first use, blocking the caller: call it off the main thread. */
        fun load(assets: AssetManager): CoverStyleArt = cached ?: synchronized(this) {
            cached ?: parse(assets.open(ASSET).bufferedReader(Charsets.UTF_8).use { it.readText() }).also { cached = it }
        }

        fun parse(json: String): CoverStyleArt {
            val root = JSONObject(json)
            val styles = root.getJSONObject("styles")
            return CoverStyleArt(
                root.getDouble("width").toFloat(), root.getDouble("height").toFloat(),
                styles.keys().asSequence().associateWith { name ->
                    val layers = styles.getJSONArray(name)
                    List(layers.length()) { layer(layers.getJSONObject(it)) }
                },
            )
        }

        private fun layer(o: JSONObject) = CoverStyleLayer(
            path = path(o.getString("d")),
            fill = (o.opt("f") as? String)?.let { SolidColor(color(it)) } ?: o.optJSONObject("f")?.let(::gradient),
            stroke = if (o.has("k")) color(o.getString("k")) else null,
            strokeWidth = o.optDouble("w", 1.0).toFloat(),
            opacity = o.optDouble("o", 1.0).toFloat(),
            multiply = o.optInt("m") == 1,
            clip = if (o.has("c")) path(o.getString("c")) else null,
        )

        private fun path(d: String): Path = PathParser().parsePathString(d).toPath()

        private fun color(hex: String): Color = Color(android.graphics.Color.parseColor(hex))

        private fun floats(a: JSONArray) = FloatArray(a.length()) { a.getDouble(it).toFloat() }

        private fun gradient(o: JSONObject): Brush {
            val stops = o.getJSONArray("s").let { all ->
                Array(all.length()) { i ->
                    val stop = all.getJSONArray(i)
                    stop.getDouble(0).toFloat() to color(stop.getString(1)).copy(alpha = stop.getDouble(2).toFloat())
                }
            }
            if (o.has("l")) {
                val (x1, y1, x2, y2) = floats(o.getJSONArray("l"))
                return Brush.linearGradient(*stops, start = Offset(x1, y1), end = Offset(x2, y2))
            }
            val (x, y, r) = floats(o.getJSONArray("r"))
            return Brush.radialGradient(*stops, center = Offset(x, y), radius = r)
        }
    }
}

/** The drawings, or null until they are read once; after that every composition has them at once. */
@Composable
internal fun rememberCoverStyleArt(): CoverStyleArt? {
    val assets = LocalContext.current.assets
    var art by remember(assets) { mutableStateOf(CoverStyleArt.cached()) }
    if (art == null) LaunchedEffect(assets) {
        art = withContext(Dispatchers.IO) { runCatching { CoverStyleArt.load(assets) }.getOrNull() }
    }
    return art
}

/** What a cover looks like in this style. Decorative: the name beside it says the same. */
@Composable
internal fun CoverStylePreview(face: CoverStyleFace, modifier: Modifier = Modifier) {
    val art = rememberCoverStyleArt()
    var size by remember { mutableStateOf(IntSize.Zero) }
    val picture by produceState<Pair<CoverStyleFace, ImageBitmap>?>(null, art, face, size) {
        if (art != null && size.width > 0 && size.height > 0) value = withContext(Dispatchers.Default) { face to art.render(face, size) }
    }
    Canvas(modifier.onSizeChanged { size = it }) {
        // Another style's picture is never shown under this one's name.
        picture?.takeIf { it.first == face }?.let { drawImage(it.second) }
    }
}
