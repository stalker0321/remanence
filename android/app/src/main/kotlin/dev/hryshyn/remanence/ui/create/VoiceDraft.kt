package dev.hryshyn.remanence.ui.create

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.foundation.clickable
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.core.crypto.ManifestVoice
import dev.hryshyn.remanence.ui.capsule.MediaVoicePlayer
import dev.hryshyn.remanence.ui.capsule.VoicePlayer
import dev.hryshyn.remanence.ui.capsule.VoiceSound
import dev.hryshyn.remanence.ui.collage.SongBand
import dev.hryshyn.remanence.ui.hold.HoldColors
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** The two tabs of the sound section (ADR-021): a song or a voice note. */
@Composable
internal fun SoundTabs(voiceTab: Boolean, onVoiceTab: (Boolean) -> Unit) {
    Row(
        Modifier.padding(bottom = 10.dp).clip(RoundedCornerShape(10.dp)).background(HoldColors.Field).padding(2.dp),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        SoundTab(stringResource(R.string.create_sound_voice), voiceTab, "create_sound_voice") { onVoiceTab(true) }
        SoundTab(stringResource(R.string.create_sound_song), !voiceTab, "create_sound_song") { onVoiceTab(false) }
    }
}

@Composable
private fun SoundTab(label: String, chosen: Boolean, tag: String, onClick: () -> Unit) {
    androidx.compose.material3.TextButton(
        onClick = onClick,
        shape = RoundedCornerShape(8.dp),
        colors = androidx.compose.material3.ButtonDefaults.textButtonColors(
            containerColor = if (chosen) HoldColors.Paper else HoldColors.Field,
            contentColor = HoldColors.Ink,
        ),
        modifier = Modifier.heightIn(min = 44.dp).semantics { role = Role.Tab; selected = chosen }.testTag(tag),
    ) {
        Text(label, style = MaterialTheme.typography.labelLarge)
    }
}

/**
 * The voice tab, the owner's look of 23 November: tap to record, tap to stop,
 * at most a minute; then listen, record again or delete. The recording
 * replaces the song.
 */
@Composable
internal fun VoiceDraft(
    voice: RecordedVoice?,
    onVoice: (RecordedVoice?) -> Unit,
    songChosen: Boolean,
    enabled: Boolean,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var recorder by remember { mutableStateOf<VoiceRecorder?>(null) }
    var measuring by remember { mutableStateOf(false) }
    var elapsed by remember { mutableLongStateOf(0L) }
    var failure by rememberSaveable { mutableStateOf<Int?>(null) }

    fun stop() {
        val current = recorder ?: return
        recorder = null
        measuring = true
        scope.launch {
            try {
                onVoice(withContext(Dispatchers.IO) { current.finish() })
            } catch (_: VoiceRecorder.VoiceTooLarge) {
                failure = R.string.voice_too_large
            } catch (_: Exception) {
                failure = R.string.voice_failed
            } finally {
                measuring = false
            }
        }
    }

    fun record() {
        failure = null
        val next = VoiceRecorder(context)
        try {
            next.start(onLimit = { scope.launch { stop() } })
            elapsed = 0L
            recorder = next
        } catch (_: Exception) {
            failure = R.string.voice_failed
        }
    }

    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) record() else failure = R.string.voice_denied
    }
    val askAndRecord = {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            record()
        } else {
            permission.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    LaunchedEffect(recorder) {
        val current = recorder ?: return@LaunchedEffect
        while (recorder === current) {
            current.sample()
            elapsed = current.elapsedMs
            delay(VoiceRecorder.SAMPLE_MS)
        }
    }
    // Leaving the step drops a recording in progress and frees the microphone.
    DisposableEffect(Unit) { onDispose { recorder?.cancel() } }

    // Astra's voice tab: a heading and one wide action; recording shows the
    // clock and a wave; a saved take is a card with a player under it.
    Column(Modifier.fillMaxWidth().testTag("voice_draft"), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        when {
            recorder != null -> {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(9.dp).clip(CircleShape).background(RecordRed))
                    Spacer(Modifier.width(8.dp))
                    Text(
                        stringResource(R.string.voice_elapsed, SongBand.voiceLength(maxOf(1000, elapsed.toInt())), SongBand.voiceLength(ManifestVoice.MAX_MS)),
                        style = MaterialTheme.typography.bodyMedium, color = HoldColors.Ink, modifier = Modifier.testTag("voice_elapsed"),
                    )
                }
                StaticWave(47, Modifier.fillMaxWidth().height(68.dp))
                WideAction(null, stringResource(R.string.content_voice_finish), "voice_stop", primary = true, onClick = ::stop)
            }
            voice != null -> RecordedRow(voice, enabled && !measuring, onRerecord = askAndRecord, onDelete = { onVoice(null) })
            else -> {
                Column {
                    Text(stringResource(R.string.content_voice_title), style = MaterialTheme.typography.titleMedium,
                        color = HoldColors.Ink)
                    Text(stringResource(if (songChosen) R.string.voice_replaces_song else R.string.voice_hint),
                        style = MaterialTheme.typography.bodyMedium, color = HoldColors.Muted,
                        modifier = Modifier.padding(top = 4.dp).testTag("voice_hint"))
                }
                WideAction(ContentGlyph.MIC, stringResource(R.string.content_voice_record), "voice_record",
                    enabled = enabled && !measuring, onClick = askAndRecord)
            }
        }
        if (failure != null) Text(
            stringResource(failure!!), color = MaterialTheme.colorScheme.error,
            style = MaterialTheme.typography.bodySmall, modifier = Modifier.testTag("voice_failure"),
        )
    }
}

@Composable
private fun RecordedRow(voice: RecordedVoice, enabled: Boolean, onRerecord: () -> Unit, onDelete: () -> Unit) {
    val player: VoicePlayer = remember(voice) { MediaVoicePlayer(VoiceSound(voice.sound())) }
    DisposableEffect(player) { onDispose { player.release() } }
    val length = SongBand.voiceLength(voice.durationMs)
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        NowCard(stringResource(R.string.content_sound_voice, length), stringResource(R.string.content_voice_title), null,
            stringResource(R.string.voice_delete), "voice_delete", enabled, onDelete) {
            Glyph(ContentGlyph.MIC, size = 26.dp, color = HoldColors.Accent)
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            val listen = stringResource(if (player.playing) R.string.voice_pause_own else R.string.voice_listen_own)
            Box(Modifier.size(44.dp).clip(CircleShape).background(HoldColors.Accent)
                .clickable(role = androidx.compose.ui.semantics.Role.Button, onClick = player::toggle)
                .semantics { contentDescription = listen }.testTag("voice_listen"),
                contentAlignment = Alignment.Center) {
                if (player.playing) Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    repeat(2) { Box(Modifier.width(4.dp).height(14.dp).background(HoldColors.OnAccent)) }
                } else androidx.compose.foundation.Canvas(Modifier.size(16.dp)) {
                    val p = androidx.compose.ui.graphics.Path().apply {
                        moveTo(size.width * .2f, 0f); lineTo(size.width, size.height / 2); lineTo(size.width * .2f, size.height); close()
                    }
                    drawPath(p, HoldColors.OnAccent)
                }
            }
            Spacer(Modifier.width(10.dp))
            StaticWave(30, Modifier.weight(1f).height(28.dp))
            Spacer(Modifier.width(10.dp))
            Text(length, style = MaterialTheme.typography.bodySmall,
                color = HoldColors.Muted, modifier = Modifier.testTag("voice_length"))
        }
        WideAction(ContentGlyph.MIC, stringResource(R.string.voice_rerecord), "voice_rerecord", enabled = enabled, onClick = onRerecord)
    }
}
