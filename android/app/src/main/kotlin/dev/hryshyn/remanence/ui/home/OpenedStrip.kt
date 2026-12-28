package dev.hryshyn.remanence.ui.home

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.MutableTransitionState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalAccessibilityManager
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewModelScope
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.core.data.network.OpenedEvent
import dev.hryshyn.remanence.opened.openedText
import dev.hryshyn.remanence.session.SessionBoundary
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.hold.HoldIconButton
import dev.hryshyn.remanence.ui.motion.AstraMotionSpec
import dev.hryshyn.remanence.ui.motion.rememberAstraMotion
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** What Home's note says now; empty is no note. Lives through a rotation, ends with the account. */
class OpenedPostcardsViewModel internal constructor(
    private val takeNew: suspend (ownerUserId: String) -> List<OpenedEvent>,
    boundary: SessionBoundary,
    scope: CoroutineScope? = null,
) : ViewModel() {
    private val scope = scope ?: viewModelScope
    private var job: Job? = null
    private val _state = MutableStateFlow<List<OpenedEvent>>(emptyList())
    val state = _state.asStateFlow()
    private val unregister = boundary.register {
        job?.cancel()
        dismiss()
    }

    fun check(ownerUserId: String) {
        if (job?.isActive == true) return
        job = scope.launch { takeNew(ownerUserId).takeIf { it.isNotEmpty() }?.let { _state.value = it } }
    }

    fun dismiss() {
        _state.value = emptyList()
    }

    override fun onCleared() = unregister()
}

private const val SHOWN_MS = 6_000L
private const val FADE_MS = 400

/** The site's warm card colour for this note. */
private val NotePaper = Color(0xFFFDF8EC)

/** Home's quiet note that sent postcards were opened: over the page, above the tab bar, gone by itself. */
@Composable
fun OpenedStrip(events: List<OpenedEvent>, onOpen: () -> Unit, onGone: () -> Unit, modifier: Modifier = Modifier) {
    if (events.isEmpty()) return
    // getString below follows a language switched while the note is up.
    LocalConfiguration.current
    val text = openedText(LocalContext.current.resources, events)
    val shown = remember(events) { MutableTransitionState(false).apply { targetState = true } }
    val gone by rememberUpdatedState(onGone)
    // Longer for people who asked the phone for more time to read or to reach a button.
    val shownMs = LocalAccessibilityManager.current
        ?.calculateRecommendedTimeoutMillis(SHOWN_MS, containsIcons = true, containsText = true, containsControls = true) ?: SHOWN_MS
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(shown, shownMs) {
        // Only time on the screen counts.
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            delay(shownMs)
            shown.targetState = false
        }
    }
    LaunchedEffect(shown.isIdle, shown.currentState) { if (shown.isIdle && !shown.currentState) gone() }
    val fade = when (rememberAstraMotion()) {
        AstraMotionSpec.Resolved.FULL -> FADE_MS
        AstraMotionSpec.Resolved.REDUCED_SHORT -> AstraMotionSpec.REDUCED_CROSSFADE_MS
        AstraMotionSpec.Resolved.INSTANT -> 0
    }
    val rise = with(LocalDensity.current) { if (fade == FADE_MS) 12.dp.roundToPx() else 0 }
    AnimatedVisibility(
        visibleState = shown,
        modifier = modifier.padding(horizontal = 18.dp, vertical = 12.dp),
        enter = fadeIn(tween(fade)) + slideInVertically(tween(fade)) { rise },
        exit = fadeOut(tween(fade)),
    ) {
        Surface(
            modifier = Modifier.widthIn(max = 480.dp).testTag("opened_strip").semantics { liveRegion = LiveRegionMode.Polite },
            shape = RoundedCornerShape(16.dp),
            color = NotePaper,
            contentColor = HoldColors.Ink,
            border = BorderStroke(1.dp, HoldColors.LilacEdge),
            shadowElevation = 6.dp,
        ) {
            Row(Modifier.padding(start = 6.dp, top = 4.dp, bottom = 4.dp, end = 4.dp), verticalAlignment = Alignment.CenterVertically) {
                Row(
                    Modifier.weight(1f, fill = false).heightIn(min = 48.dp)
                        .clickable(onClickLabel = stringResource(R.string.history_title), role = Role.Button, onClick = onOpen)
                        .testTag("opened_strip_open").padding(horizontal = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    Icon(painterResource(R.drawable.ic_opened_mark), contentDescription = null,
                        tint = HoldColors.Accent, modifier = Modifier.rotate(-6f))
                    Text(text, Modifier.weight(1f, fill = false), style = MaterialTheme.typography.bodyMedium)
                }
                HoldIconButton(R.drawable.ic_close, stringResource(R.string.hold_close), { shown.targetState = false },
                    Modifier.testTag("opened_strip_close"), tint = HoldColors.Muted)
            }
        }
    }
}
