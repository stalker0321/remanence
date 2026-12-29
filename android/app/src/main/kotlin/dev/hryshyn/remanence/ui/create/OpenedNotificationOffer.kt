package dev.hryshyn.remanence.ui.create

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.hold.HoldIconButton
import dev.hryshyn.remanence.ui.hold.HoldTextButton

private const val PREFS = "opened_notification_offer_v1"
private const val ANSWERED = "answered"

/**
 * The only place that asks for the notification permission: under a postcard
 * just sent to someone else, and only on a tap. Below Android 13 there is
 * nothing to ask. Any answer (allowed, refused, closed) ends the offer for good.
 */
@Composable
internal fun OpenedNotificationOffer(modifier: Modifier = Modifier) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return
    val context = LocalContext.current
    val preferences = remember(context) { context.getSharedPreferences(PREFS, Context.MODE_PRIVATE) }
    fun wanted() = !preferences.getBoolean(ANSWERED, false) &&
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
    var shown by remember { mutableStateOf(wanted()) }
    fun answered() {
        preferences.edit { putBoolean(ANSWERED, true) }
        shown = false
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { answered() }
    // Allowed in the phone's settings meanwhile.
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { shown = wanted() }
    if (!shown) return
    Row(modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(HoldColors.Field)
        .padding(start = 16.dp, top = 6.dp, end = 4.dp, bottom = 2.dp).testTag("opened_offer")) {
        Column(Modifier.weight(1f).padding(top = 8.dp)) {
            Text(stringResource(R.string.opened_offer), style = MaterialTheme.typography.bodyMedium, color = HoldColors.Ink)
            HoldTextButton(onClick = { permission.launch(Manifest.permission.POST_NOTIFICATIONS) }, modifier = Modifier.testTag("opened_offer_enable")) {
                Text(stringResource(R.string.opened_offer_enable), color = HoldColors.Accent)
            }
        }
        HoldIconButton(R.drawable.ic_close, stringResource(R.string.hold_close), ::answered, Modifier.testTag("opened_offer_close"), tint = HoldColors.Muted)
    }
}
