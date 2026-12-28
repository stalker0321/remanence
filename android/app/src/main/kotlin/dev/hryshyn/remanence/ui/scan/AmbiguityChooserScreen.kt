package dev.hryshyn.remanence.ui.scan

import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.hold.HoldSecondaryButton as OutlinedButton
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

/**
 * One chooser hint row (docs/recognition.md section 9): only the locally
 * decrypted sender handle snapshot, full date, and optional place label.
 * No thumbnails, notes, photo counts, or any gallery affordance exists here.
 */
data class ChooserHintRow(
    val candidateId: String,
    /**
     * IP-01 primary label. It is derived ONLY from the trusted verified
     * sender-UUID -> handle mapping cached at acceptance, or the explicit
     * unverified label. A sender-chosen manifest name never appears here.
     */
    val primarySenderLabel: String,
    /** True only when [primarySenderLabel] came from the trusted mapping. */
    val senderIdentityVerified: Boolean,
    /** Sender-supplied manifest claim; rendered only as secondary text. */
    val claimedSenderHandle: String?,
    /** The full day the postcard was made, in the reader's language. */
    val yearAndDateLabel: String,
    val placeLabel: String?,
    /** Sent by the reader to themselves: [primarySenderLabel] says so. */
    val own: Boolean = false,
)

/** The full day in the reader's language; null for a missing or absurd timestamp. */
internal fun chooserDate(epochSeconds: Long?, locale: Locale, zone: ZoneId): String? =
    epochSeconds?.takeIf { it > 0 }?.let { seconds ->
        runCatching {
            Instant.ofEpochSecond(seconds).atZone(zone)
                .format(DateTimeFormatter.ofLocalizedDate(FormatStyle.LONG).withLocale(locale))
        }.getOrNull()
    }

/** One matched postcard in words. The sender's claim is shown only where it adds to the trusted name. */
@Composable
internal fun chooserHintRow(row: ChooserRow): ChooserHintRow {
    val locale = LocalConfiguration.current.locales[0] ?: Locale.getDefault()
    val trusted = chooserTrustedHandle(row.trustedSenderHandle)
    return ChooserHintRow(
        candidateId = row.candidateId,
        primarySenderLabel = if (row.own) stringResource(R.string.hold_chooser_own) else chooserPrimaryLabel(trusted),
        senderIdentityVerified = row.own || trusted != null,
        claimedSenderHandle = row.senderHandleSnapshot?.takeUnless { row.own || it == trusted },
        yearAndDateLabel = chooserDate(row.createdAtEpochSeconds, locale, ZoneId.systemDefault())
            ?: stringResource(R.string.hold_chooser_unknown_date),
        placeLabel = row.placeLabel,
        own = row.own,
    )
}

/** FSI/PDI first-strong isolation for user-controlled placeholder runs. */
internal fun bidiIsolated(value: String): String = "\u2068$value\u2069"

/**
 * IP-01 trusted-mapping policy: a sender-supplied name never becomes the
 * primary identity. Returns the trusted handle only when non-blank.
 */
internal fun chooserTrustedHandle(trustedSenderHandle: String?): String? =
    trustedSenderHandle?.takeIf { it.isNotBlank() }

/**
 * Primary sender identity comes only from the trusted mapping. When it is
 * absent, show the explicit unverified label instead of any sender-supplied
 * name. The user-controlled handle is bidi-isolated.
 */
@Composable
internal fun chooserPrimaryLabel(trustedSenderHandle: String?): String {
    val handle = chooserTrustedHandle(trustedSenderHandle)
    return if (handle == null) {
        stringResource(R.string.hold_chooser_unverified)
    } else {
        stringResource(R.string.hold_chooser_from, bidiIsolated("@$handle"))
    }
}

/** Secondary, clearly-marked claim text; null when the sender supplied none. */
@Composable
internal fun chooserClaimLabel(claimedSenderHandle: String?): String? {
    val claimed = claimedSenderHandle?.takeIf { it.isNotBlank() } ?: return null
    return stringResource(R.string.hold_chooser_claim, bidiIsolated(claimed))
}

/** How far the next postcard lies over the one above it; no word is ever under it. */
private val STACK_OVERLAP = 34.dp

/**
 * M1-M13 scan-scoped ambiguity chooser: the matching postcards lie in a loose
 * stack, backs up, every sender, date and place in sight, and a tap opens one.
 * Rows are ordered by score (the ViewModel guarantees it) and reveal the
 * minimum hints required to let the recipient recognize their own postcard -
 * nothing more.
 */
@Composable
fun AmbiguityChooserScreen(
    rows: List<ChooserHintRow>,
    onSelected: (ChooserHintRow) -> Unit,
    onRecapture: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier.fillMaxWidth()) {
        Text(
            stringResource(R.string.hold_chooser_title),
            style = MaterialTheme.typography.headlineSmall,
            color = HoldColors.Ink,
            modifier = Modifier.semantics { heading() }.testTag("chooser_title"),
        )
        Spacer(Modifier.height(8.dp))
        Text(
            stringResource(R.string.hold_chooser_detail),
            style = MaterialTheme.typography.bodyMedium,
            color = HoldColors.Muted,
        )
        Spacer(Modifier.height(24.dp))
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(-STACK_OVERLAP)) {
            rows.forEachIndexed { index, row ->
                StackedPostcard(row, tilt = if (index % 2 == 0) -1f else 1f, last = index == rows.lastIndex) { onSelected(row) }
            }
        }
        Spacer(Modifier.height(28.dp))
        OutlinedButton(
            onClick = onRecapture,
            modifier = Modifier
                .fillMaxWidth()
                .testTag("chooser_recapture_button"),
        ) {
            Text(stringResource(R.string.hold_chooser_rescan))
        }
    }
}

/** One postcard, back up. Pressing straightens it and lifts it out of the stack. */
@Composable
private fun StackedPostcard(row: ChooserHintRow, tilt: Float, last: Boolean, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val angle by animateFloatAsState(if (pressed) 0f else tilt, label = "postcard tilt")
    val lift by animateDpAsState(if (pressed) 6.dp else 0.dp, label = "postcard lift")
    val shape = RoundedCornerShape(10.dp)
    Row(
        Modifier
            .fillMaxWidth()
            .graphicsLayer { rotationZ = angle; translationY = -lift.toPx() }
            .shadow(if (pressed) 8.dp else 3.dp, shape, ambientColor = HoldColors.SandEdge, spotColor = HoldColors.SandEdge)
            .clip(shape)
            .background(HoldColors.OnAccent)
            .border(1.dp, HoldColors.SandEdge, shape)
            .clickable(interaction, null, role = Role.Button, onClick = onClick)
            .testTag("chooser_row_${row.candidateId}")
            // The bottom strip is what the next postcard covers.
            .padding(start = 18.dp, end = 16.dp, top = 16.dp, bottom = 18.dp + if (last) 0.dp else STACK_OVERLAP),
        horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                row.primarySenderLabel,
                style = MaterialTheme.typography.titleMedium,
                color = HoldColors.Ink,
                modifier = Modifier.testTag("chooser_primary_${row.candidateId}"),
            )
            chooserClaimLabel(row.claimedSenderHandle)?.let { claim ->
                Text(
                    claim,
                    style = MaterialTheme.typography.bodySmall,
                    color = HoldColors.Muted,
                    modifier = Modifier.testTag("chooser_claim_${row.candidateId}"),
                )
            }
            Text(
                row.yearAndDateLabel,
                style = MaterialTheme.typography.bodyMedium,
                color = HoldColors.Ink,
                modifier = Modifier.testTag("chooser_date_${row.candidateId}"),
            )
            if (!row.placeLabel.isNullOrEmpty()) {
                Text(
                    bidiIsolated(row.placeLabel),
                    style = MaterialTheme.typography.bodyMedium,
                    color = HoldColors.Muted,
                    modifier = Modifier.testTag("chooser_place_${row.candidateId}"),
                )
            }
        }
        BackCorner(own = row.own)
    }
}

/** The stamp corner and address lines of a postcard's back; an own postcard has a lilac stamp. Decorative. */
@Composable
private fun BackCorner(own: Boolean) {
    Canvas(Modifier.size(width = 56.dp, height = 72.dp)) {
        val stamp = Size(30.dp.toPx(), 37.dp.toPx())
        val at = Offset(size.width - stamp.width, 0f)
        val inset = 3.dp.toPx()
        drawRoundRect(if (own) HoldColors.Lilac else HoldColors.Sand, at, stamp, CornerRadius(2.dp.toPx()))
        drawRoundRect(if (own) HoldColors.LilacEdge else HoldColors.SandEdge, at, stamp, CornerRadius(2.dp.toPx()),
            style = Stroke(1.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(2.dp.toPx(), 2.dp.toPx()))))
        drawRoundRect(if (own) HoldColors.LilacEdge else HoldColors.SandEdge, at + Offset(inset, inset),
            Size(stamp.width - 2 * inset, stamp.height - 2 * inset), CornerRadius(1.dp.toPx()), alpha = .55f)
        for (line in 0 until 2) {
            val y = 54.dp.toPx() + line * 11.dp.toPx()
            drawLine(HoldColors.SandEdge, Offset(0f, y), Offset(size.width, y), 1.dp.toPx(), StrokeCap.Round)
        }
    }
}
