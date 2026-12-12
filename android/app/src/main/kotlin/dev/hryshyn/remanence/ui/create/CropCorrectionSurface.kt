package dev.hryshyn.remanence.ui.create

import android.graphics.BitmapFactory
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.calculateCentroid
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.layout.layout
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.geometry.isSpecified
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.key.*
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.ui.collage.CropTransform
import dev.hryshyn.remanence.ui.collage.FixedFrameCropCorrection
import dev.hryshyn.remanence.ui.collage.NormalizedCrop
import dev.hryshyn.remanence.ui.hold.HoldButton
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.hold.HoldTextButton
import kotlin.math.min
import kotlin.math.roundToInt

@Composable
fun CropSlotPicker(
    sources: List<GeneratorPreviewSource>,
    corrections: Map<String, CreateViewModel.CropCorrection>,
    onOpen: (String) -> Unit,
    modifier: Modifier = Modifier,
) {
    Row(
        modifier = modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).testTag("crop_slots"),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        sources.forEachIndexed { index, source ->
            HoldTextButton(onClick = { onOpen(source.contentId) }, modifier = Modifier.testTag("crop_slot_$index")) {
                Text(stringResource(R.string.crop_photo_number, index + 1) +
                    if (corrections.containsKey(source.contentId)) " ✓" else "")
            }
        }
    }
}

/** Static slot-aspect frame; the full upright photo pans and zooms beneath it (dimmed outside the frame). */
@Composable
fun CropStageContent(
    source: GeneratorPreviewSource,
    slotAspect: Float,
    baseCrop: GeneratorExpression.CropWindow?,
    correction: CreateViewModel.CropCorrection?,
    onUpdate: (zoom: Float, panX: Float, panY: Float) -> Unit,
    onReset: () -> Unit,
    onDone: () -> Unit,
    onBack: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val bitmap = remember(source) {
        BitmapFactory.decodeByteArray(source.jpegBytes, 0, source.jpegBytes.size)?.asImageBitmap()
    }
    val sourceAspect = source.widthPx.coerceAtLeast(1).toDouble() / source.heightPx.coerceAtLeast(1)
    val base = remember(baseCrop, slotAspect, sourceAspect) {
        baseCrop?.let { FixedFrameCropCorrection.normalizedCrop(it) } ?: run {
            val ratio = slotAspect.takeIf { it.isFinite() && it > 0 }?.toDouble() ?: sourceAspect
            val width = min(1.0, ratio / sourceAspect)
            val height = min(1.0, sourceAspect / ratio)
            NormalizedCrop((1 - width) / 2, (1 - height) / 2, width, height)
        }
    }
    val transform = CropTransform(
        correction?.zoom?.toDouble() ?: 1.0,
        correction?.panX?.toDouble() ?: 0.0,
        correction?.panY?.toDouble() ?: 0.0,
    )
    val retained = CropEditorGeometry.window(base, transform) ?: base
    val currentTransform by rememberUpdatedState(transform)
    val currentUpdate by rememberUpdatedState(onUpdate)
    val density = LocalDensity.current
    val cropGridDescription = stringResource(R.string.create_audit_crop_grid)
    val cropPosition = stringResource(R.string.media_crop_position,
        (retained.x * 100).roundToInt(), (retained.y * 100).roundToInt(),
        (retained.width * 100).roundToInt(), (retained.height * 100).roundToInt())
    // Alternative inputs feed exactly the touch gesture geometry and clamp.
    fun adjust(dx: Double = 0.0, dy: Double = 0.0, zoom: Double = 1.0): Boolean {
        val window = CropEditorGeometry.window(base, currentTransform) ?: return false
        val next = CropEditorGeometry.gesture(base, currentTransform, dx, dy, zoom,
            window.x + window.width / 2, window.y + window.height / 2) ?: return false
        currentUpdate(next.z.toFloat(), next.xPercent.toFloat(), next.yPercent.toFloat())
        return true
    }
    val actions = listOf(
        CustomAccessibilityAction(stringResource(R.string.media_crop_left)) { adjust(dx = -.05) },
        CustomAccessibilityAction(stringResource(R.string.media_crop_right)) { adjust(dx = .05) },
        CustomAccessibilityAction(stringResource(R.string.media_crop_up)) { adjust(dy = -.05) },
        CustomAccessibilityAction(stringResource(R.string.media_crop_down)) { adjust(dy = .05) },
        CustomAccessibilityAction(stringResource(R.string.media_crop_zoom_in)) { adjust(zoom = 1.1) },
        CustomAccessibilityAction(stringResource(R.string.media_crop_zoom_out)) { adjust(zoom = 1 / 1.1) },
    )
    BoxWithConstraints(modifier.fillMaxWidth().testTag("crop_stage")) {
        // Production provides bounded height; the fallback supports embedded previews.
        val editorHeight = if (constraints.hasBoundedHeight) maxHeight else 540.dp
        Column(Modifier.fillMaxWidth().height(editorHeight), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(
                    stringResource(R.string.crop_one_photograph),
                    modifier = Modifier.weight(1f),
                    style = MaterialTheme.typography.bodySmall,
                    color = HoldColors.Muted,
                )
                HoldTextButton(onClick = onBack, modifier = Modifier.testTag("crop_back")) {
                    Text(stringResource(R.string.crop_cancel))
                }
            }
            Text(stringResource(R.string.hold_crop_title),
                style = MaterialTheme.typography.headlineLarge, modifier = Modifier.testTag("crop_stage_label"))
            Text(
                stringResource(R.string.media_crop_hint), style = MaterialTheme.typography.bodyMedium,
                color = HoldColors.Muted, modifier = Modifier.testTag("crop_stage_hint"),
            )
            BoxWithConstraints(
                Modifier.fillMaxWidth().weight(1f).clipToBounds().background(HoldColors.Field).testTag("crop_workspace"),
            ) {
                val workspaceW = constraints.maxWidth.toDouble()
                val workspaceH = constraints.maxHeight.toDouble()
                val slotPixelAspect = (base.width * sourceAspect) / base.height
                val frame = CropEditorGeometry.frameRect(workspaceW, workspaceH, slotPixelAspect,
                    with(density) { 20.dp.toPx() }.toDouble())
                val photo = CropEditorGeometry.photoRect(frame, retained)
                var isInteracting by remember { mutableStateOf(false) }
                val gridAlpha by animateFloatAsState(if (isInteracting) 1f else 0f, tween(150), label = "crop_grid")
                Box(
                    Modifier.fillMaxSize()
                        .pointerInput(source.contentId, base, frame) {
                            awaitEachGesture {
                                awaitFirstDown(requireUnconsumed = false)
                                var gestureTransform = currentTransform
                                isInteracting = true
                                try {
                                    do {
                                        val event = awaitPointerEvent()
                                        if (event.changes.any { it.isConsumed }) break
                                        val pan = event.calculatePan()
                                        val zoom = event.calculateZoom()
                                        val centroid = event.calculateCentroid(useCurrent = false)
                                        if (pan != Offset.Zero || zoom != 1f) {
                                            var next: CropTransform? = gestureTransform
                                            if (zoom != 1f && centroid.isSpecified) {
                                                next = CropEditorGeometry.pinch(base, gestureTransform,
                                                    zoom.toDouble(), Offset2(centroid.x.toDouble(), centroid.y.toDouble()), frame)
                                                    ?: next
                                            }
                                            if (pan != Offset.Zero) {
                                                next = CropEditorGeometry.panPhoto(base, next ?: gestureTransform,
                                                    pan.x.toDouble(), pan.y.toDouble(), frame) ?: next
                                            }
                                            next?.let {
                                                gestureTransform = it
                                                currentUpdate(it.z.toFloat(), it.xPercent.toFloat(), it.yPercent.toFloat())
                                            }
                                            event.changes.forEach { it.consume() }
                                        }
                                    } while (event.changes.any { it.pressed })
                                } finally {
                                    isInteracting = false
                                }
                            }
                        }.testTag("crop_source_surface"),
                ) {
                    if (bitmap != null) {
                        Image(
                            bitmap = bitmap,
                            contentDescription = stringResource(R.string.crop_original_photo),
                            contentScale = ContentScale.FillBounds,
                            modifier = Modifier.layout { measurable, _ ->
                                val placeable = measurable.measure(Constraints.fixed(
                                    photo.width.roundToInt().coerceAtLeast(1), photo.height.roundToInt().coerceAtLeast(1)))
                                layout(0, 0) { placeable.place(photo.left.roundToInt(), photo.top.roundToInt()) }
                            }.testTag("crop_image"),
                        )
                    }
                    Canvas(Modifier.matchParentSize()) {
                        val left = frame.left.toFloat()
                        val top = frame.top.toFloat()
                        val right = (frame.left + frame.width).toFloat()
                        val bottom = (frame.top + frame.height).toFloat()
                        val shade = Color.Black.copy(alpha = .50f)
                        drawRect(shade, Offset.Zero, Size(size.width, top))
                        drawRect(shade, Offset(0f, bottom), Size(size.width, (size.height - bottom).coerceAtLeast(0f)))
                        drawRect(shade, Offset(0f, top), Size(left, bottom - top))
                        drawRect(shade, Offset(right, top), Size((size.width - right).coerceAtLeast(0f), bottom - top))
                    }
                    Canvas(
                        Modifier.offset { IntOffset(frame.left.roundToInt(), frame.top.roundToInt()) }.size(
                            with(density) { frame.width.toFloat().toDp() },
                            with(density) { frame.height.toFloat().toDp() },
                        ).semantics {
                            contentDescription = cropGridDescription
                            stateDescription = cropPosition
                            customActions = actions
                        }.onKeyEvent { event ->
                            if (event.type != KeyEventType.KeyDown) false else when (event.key) {
                                Key.DirectionLeft -> adjust(dx = -.05)
                                Key.DirectionRight -> adjust(dx = .05)
                                Key.DirectionUp -> adjust(dy = -.05)
                                Key.DirectionDown -> adjust(dy = .05)
                                Key.Equals, Key.Plus -> adjust(zoom = 1.1)
                                Key.Minus -> adjust(zoom = 1 / 1.1)
                                else -> false
                            }
                        }.focusable().testTag("crop_frame"),
                    ) {
                        if (gridAlpha > 0f) {
                            val grid = Color.White.copy(alpha = .35f * gridAlpha)
                            for (third in 1..2) {
                                drawLine(grid, Offset(size.width * third / 3, 0f),
                                    Offset(size.width * third / 3, size.height), 1.dp.toPx())
                                drawLine(grid, Offset(0f, size.height * third / 3),
                                    Offset(size.width, size.height * third / 3), 1.dp.toPx())
                            }
                        }
                        val stroke = 1.5.dp.toPx()
                        drawRect(Color.White, Offset(stroke / 2, stroke / 2),
                            Size((size.width - stroke).coerceAtLeast(0f), (size.height - stroke).coerceAtLeast(0f)),
                            style = Stroke(stroke))
                        val tick = 14.dp.toPx()
                        val tickStroke = 2.5.dp.toPx()
                        val w = size.width
                        val h = size.height
                        val inset = tickStroke / 2
                        for ((cx, dx) in listOf(inset to 1f, (w - inset) to -1f)) {
                            for ((cy, dy) in listOf(inset to 1f, (h - inset) to -1f)) {
                                drawLine(Color.White, Offset(cx - dx * inset, cy), Offset(cx + dx * tick, cy), tickStroke)
                                drawLine(Color.White, Offset(cx, cy - dy * inset), Offset(cx, cy + dy * tick), tickStroke)
                            }
                        }
                    }
                }
            }
            HoldButton(onClick = onDone, modifier = Modifier.fillMaxWidth().testTag("crop_done")) {
                Text(stringResource(R.string.crop_done), Modifier.weight(1f))
                Text("→", style = MaterialTheme.typography.titleLarge)
            }
            HoldTextButton(onClick = onReset, modifier = Modifier.fillMaxWidth().testTag("crop_reset")) {
                Text(stringResource(R.string.crop_reset))
            }
        }
    }
}
