package dev.hryshyn.remanence.ui.capsule

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.ui.create.ContentSheet
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.hold.HoldIconButton

/**
 * A short list of choices in the content screen's bottom sheet: a title and a
 * close mark, an optional quiet note, then one row per choice.
 */
@Composable
internal fun ActionSheet(
    title: String,
    onDismiss: () -> Unit,
    tag: String,
    note: String? = null,
    rows: @Composable ColumnScope.() -> Unit,
) {
    Dialog(onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        // The sheet brings its own scrim.
        (LocalView.current.parent as? DialogWindowProvider)?.window?.setDimAmount(0f)
        ContentSheet(onDismiss, tag) {
            Row(Modifier.fillMaxWidth().padding(top = 8.dp, bottom = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(title, style = MaterialTheme.typography.headlineSmall, color = HoldColors.Ink, modifier = Modifier.weight(1f))
                HoldIconButton(R.drawable.ic_close, stringResource(R.string.hold_close), onDismiss, Modifier.testTag("${tag}_close"))
            }
            if (note != null) {
                Text(note, style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted,
                    modifier = Modifier.padding(bottom = 12.dp))
            } else {
                Spacer(Modifier.size(8.dp))
            }
            Column(Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(8.dp), content = rows)
            Spacer(Modifier.size(4.dp))
        }
    }
}

/** One choice: its mark on a small tile, the words, and a quiet line under them. */
@Composable
internal fun ActionRow(
    label: String,
    tag: String,
    onClick: () -> Unit,
    detail: String? = null,
    icon: @Composable () -> Unit,
) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 60.dp).clip(RoundedCornerShape(16.dp)).background(HoldColors.Field)
            .clickable(role = Role.Button, onClick = onClick).padding(horizontal = 14.dp, vertical = 10.dp).testTag(tag),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(40.dp).clip(RoundedCornerShape(12.dp)).background(HoldColors.Paper), contentAlignment = Alignment.Center) {
            icon()
        }
        Spacer(Modifier.width(14.dp))
        Column(Modifier.weight(1f)) {
            Text(label, style = MaterialTheme.typography.titleMedium, color = HoldColors.Ink)
            if (detail != null) Text(detail, style = MaterialTheme.typography.bodySmall, color = HoldColors.Muted)
        }
    }
}
