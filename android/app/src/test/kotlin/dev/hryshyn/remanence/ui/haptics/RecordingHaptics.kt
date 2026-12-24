package dev.hryshyn.remanence.ui.haptics

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider

/** The cues in the order they were felt. */
class RecordingHaptics : RemanenceHaptics {
    val cues = mutableListOf<HapticCue>()

    override fun perform(cue: HapticCue) {
        cues += cue
    }

    @Composable
    fun Provide(content: @Composable () -> Unit) = CompositionLocalProvider(LocalRemanenceHaptics provides this, content = content)
}
