package dev.hryshyn.remanence.ui.capsule

import dev.hryshyn.remanence.ui.motion.rememberAstraMotion
import dev.hryshyn.remanence.ui.motion.AstraMotionSpec
import androidx.compose.runtime.getValue
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.ui.create.ordered.PeekingStamp
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.hold.HoldIconButton

/** Fit the complete authored sheet, not the surrounding phone viewport. */
internal fun capsuleSheetSize(width: Dp, height: Dp, ratio: Float): Pair<Dp, Dp> {
    require(width > 0.dp && height > 0.dp && ratio > 0f && ratio.isFinite())
    val sheetWidth = minOf(width, height * ratio)
    return sheetWidth to sheetWidth / ratio
}

/**
 * The opened postcard [capsuleId] has a reply stamp behind it. Closing the card, by the stamp or not,
 * gives it; [leaving] goes 0 -> 1 while the card slides away.
 */
internal class ReplyStampBehind(val capsuleId: String, val leaving: () -> Float = { 0f })

/** Viewer furniture is deliberately outside the exported content layer. */
@Composable
internal fun CapsuleSheetFrame(export: CapsuleImageExport, enabled: Boolean, ratio: Float,
    onClose: () -> Unit, modifier: Modifier = Modifier, closeTag: String,
    extras: (() -> List<Pair<String, ByteArray>>)? = null,
    extraNames: List<String> = emptyList(),
    actions: @Composable () -> Unit = {},
    /** False when the sheet draws its own shadow (a card that turns over). */
    cardShadow: Boolean = true,
    /** Opens the stamp that waits behind this card; null when none does. The card gives up a little room for it. */
    replyStamp: ReplyStampBehind? = null,
    overlay: @Composable BoxScope.() -> Unit = {},
    sheet: @Composable (Modifier) -> Unit) {
    // The stamp may be heard of after the card is already shown: the card moves over, it does not jump.
    val room by animateFloatAsState(if (replyStamp == null) 0f else 1f,
        if (rememberAstraMotion() == AstraMotionSpec.Resolved.FULL) tween(300) else snap(), label = "stampRoom")
    Column(modifier.fillMaxSize().background(HoldColors.Field).then(
        if (replyStamp == null) Modifier else Modifier.graphicsLayer {
            val gone = replyStamp.leaving()
            translationY = size.height * .38f * gone
            alpha = 1f - gone
        })) {
        Row(Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 8.dp),
            horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
            CapsuleImageExportButton(export, enabled, extras = extras, extraNames = extraNames)
            HoldIconButton(R.drawable.ic_close, stringResource(R.string.hold_close), onClose, Modifier.testTag(closeTag))
        }
        BoxWithConstraints(Modifier.weight(1f).fillMaxWidth().padding(horizontal = 16.dp, vertical = 16.dp),
            contentAlignment = Alignment.Center) {
            if (maxWidth > 0.dp && maxHeight > 0.dp) {
                val (width, height) = capsuleSheetSize((maxWidth - 20.dp * room).coerceAtLeast(1.dp), (maxHeight - 48.dp * room).coerceAtLeast(1.dp), ratio)
                Box(Modifier.size(width, height).then(if (cardShadow) Modifier.shadow(8.dp, RoundedCornerShape(2.dp), clip = false) else Modifier)
                    .testTag("capsule_sheet")) {
                    // First in the box, so the card lies on it; outside the exported layer.
                    if (replyStamp != null) PeekingStamp(replyStamp.capsuleId, onTake = onClose)
                    sheet(Modifier.fillMaxSize().then(export.contentModifier))
                    overlay()
                }
            }
        }
        // The actions keep clear of the screen's bottom edge and the gesture bar.
        Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(bottom = 16.dp),
            horizontalAlignment = Alignment.CenterHorizontally) { actions() }
    }
}
