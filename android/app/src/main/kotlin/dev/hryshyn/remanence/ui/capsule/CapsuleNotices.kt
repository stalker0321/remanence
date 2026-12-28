package dev.hryshyn.remanence.ui.capsule

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.ui.hold.HoldButton
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.hold.HoldNotice
import dev.hryshyn.remanence.ui.hold.HoldSecondaryButton
import dev.hryshyn.remanence.ui.hold.HoldTextButton
import dev.hryshyn.remanence.ui.hold.VeiledPostcard

/** The listing of the released app; debug builds carry a suffix the store does not know. */
private const val STORE_ID = "dev.hryshyn.remanence"
private const val WEB_SCAN_URL = "https://remanence.to/scan"

private fun Context.view(uri: String): Boolean = try {
    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(uri)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    true
} catch (_: ActivityNotFoundException) {
    false
}

/** Google Play itself, or its page in a browser on a phone without the store. */
private fun Context.openStoreListing(): Boolean =
    view("market://details?id=$STORE_ID") || view("https://play.google.com/store/apps/details?id=$STORE_ID")

/**
 * A postcard this version really cannot show: nothing of it is rendered, only
 * a veiled card, what to do, and the way back. Never used for photos that did
 * not load ([CapsuleMediaFailedNotice]). [reason] is an internal English token
 * and is never shown.
 */
@Composable
internal fun Ber1UnsupportedPresentation(
    @Suppress("UNUSED_PARAMETER") reason: String,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
    onRetry: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    var noHandler by remember { mutableStateOf(false) }
    HoldNotice(
        title = stringResource(R.string.capsule_audit_unsupported),
        detail = stringResource(R.string.capsule_audit_unsupported_detail),
        titleTag = "capsule_unsupported_notice",
        detailTag = "capsule_unsupported_reason",
        modifier = modifier,
        art = { VeiledPostcard(Modifier.size(width = 208.dp, height = 156.dp)) },
    ) {
        HoldButton(onClick = { noHandler = !context.openStoreListing() },
            modifier = Modifier.fillMaxWidth().testTag("capsule_unsupported_update")) {
            Text(stringResource(R.string.capsule_unsupported_update))
        }
        HoldSecondaryButton(onClick = { noHandler = !context.view(WEB_SCAN_URL) },
            modifier = Modifier.fillMaxWidth().testTag("capsule_unsupported_browser")) {
            Text(stringResource(R.string.capsule_unsupported_browser))
        }
        if (noHandler) Text(stringResource(R.string.capsule_unsupported_no_browser), color = HoldColors.Error,
            style = MaterialTheme.typography.bodyMedium, textAlign = TextAlign.Center,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }.testTag("capsule_unsupported_no_browser"))
        if (onRetry != null) HoldTextButton(onClick = onRetry, modifier = Modifier.testTag("capsule_unsupported_retry")) {
            Text(stringResource(R.string.hold_retry))
        }
        HoldTextButton(onClick = onClose, modifier = Modifier.testTag("capsule_unsupported_close")) {
            Text(stringResource(R.string.hold_close))
        }
    }
}

/** The photos, voice or video did not arrive or could not be read this time: check the connection, try again. */
@Composable
internal fun CapsuleMediaFailedNotice(onRetry: (() -> Unit)?, onClose: () -> Unit, modifier: Modifier = Modifier) {
    HoldNotice(
        title = stringResource(R.string.capsule_media_failed_title),
        detail = stringResource(R.string.capsule_media_failed_detail),
        titleTag = "capsule_media_failed",
        detailTag = "capsule_media_failed_detail",
        modifier = modifier,
    ) {
        if (onRetry != null) HoldButton(onClick = onRetry, modifier = Modifier.fillMaxWidth().testTag("capsule_media_retry")) {
            Text(stringResource(R.string.hold_retry))
        }
        HoldTextButton(onClick = onClose, modifier = Modifier.testTag("capsule_media_close")) {
            Text(stringResource(R.string.hold_close))
        }
    }
}

/**
 * The postcard's media could not be fetched right now; the grant is still good
 * and the same open can be tried again. Thrown by a content source, shown as
 * [CapsuleRouteFailure.MEDIA].
 */
internal class CapsuleMediaUnavailableException(message: String, cause: Throwable? = null) :
    IllegalStateException(message, cause)
