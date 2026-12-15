package dev.hryshyn.remanence.ui.capsule.music

import dev.hryshyn.remanence.ui.capsule.ActionSheet
import dev.hryshyn.remanence.ui.capsule.ActionRow
import androidx.compose.foundation.layout.size
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.AlertDialog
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
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.core.model.CapsuleTrackSnapshotV1
import dev.hryshyn.remanence.ui.hold.HoldTextButton

/** Shared action for a sealed track, in either the sender preview or an opened capsule. */
@Composable
internal fun rememberTrackServiceAction(
    track: CapsuleTrackSnapshotV1?,
    openUrl: ((String) -> Boolean)? = null,
): (() -> Unit)? {
    val context = LocalContext.current
    var pickerOpen by remember(track) { mutableStateOf(false) }
    var noHandler by remember(track) { mutableStateOf(false) }
    if (track == null) return null
    if (pickerOpen) TrackServicePicker(
        onDismiss = { pickerOpen = false },
        onOpenService = { service ->
            val url = service.searchUrl(track.title, track.artistDisplay)
            if (openUrl != null) openUrl(url) else context.openTrackUrl(url)
        },
        onResult = { opened -> pickerOpen = false; noHandler = !opened },
    )
    if (noHandler) AlertDialog(
        onDismissRequest = { noHandler = false },
        text = { Text(stringResource(R.string.track_no_handler), Modifier.testTag("capsule_track_no_browser")) },
        confirmButton = {
            HoldTextButton(onClick = { noHandler = false }, modifier = Modifier.testTag("capsule_track_error_close")) {
                Text(stringResource(R.string.hold_close))
            }
        },
    )
    return { pickerOpen = true; noHandler = false }
}

/** Uses only the bundled service list; all user text goes through its encoded search URL builder. */
@Composable
internal fun TrackServicePicker(
    onDismiss: () -> Unit,
    onOpenService: (StreamingService) -> Boolean,
    onResult: (Boolean) -> Unit,
) {
    ActionSheet(stringResource(R.string.track_service_title), onDismiss = onDismiss, tag = "capsule_track_service_picker") {
        StreamingService.entries.forEach { service ->
            ActionRow(service.displayName, service.testTag,
                { onResult(runCatching { onOpenService(service) }.getOrDefault(false)) }) {
                // Each service's own mark, unchanged, only as a link to the track there.
                androidx.compose.foundation.Image(androidx.compose.ui.res.painterResource(when (service) {
                    StreamingService.SPOTIFY -> R.drawable.ic_service_spotify
                    StreamingService.APPLE_MUSIC -> R.drawable.ic_service_apple_music
                    StreamingService.YOUTUBE_MUSIC -> R.drawable.ic_service_youtube_music
                }), null, Modifier.size(26.dp))
            }
        }
    }
}
