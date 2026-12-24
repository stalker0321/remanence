package dev.hryshyn.remanence.ui.create

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.window.Dialog
import dev.hryshyn.remanence.ui.hold.HoldButton
import dev.hryshyn.remanence.ui.hold.HoldIconButton
import dev.hryshyn.remanence.ui.hold.HoldTextButton
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.core.model.PostcardBackStamp
import dev.hryshyn.remanence.ui.capsule.PostcardStampArt
import dev.hryshyn.remanence.ui.capsule.StampLang
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.haptics.HapticCue
import dev.hryshyn.remanence.ui.haptics.rememberRemanenceHaptics
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

/**
 * What "Place & date" writes: a typed place that names a curated city becomes
 * that city (any language, a few spellings), anything else stays the sender's
 * own place; the date defaults to today. Null when nothing is left. The site's
 * `PlaceDateEditor.finish` is the same rule.
 */
internal fun placeDateStamp(art: PostcardStampArt, query: String, dateIso: String, today: String): PostcardBackStamp {
    val trimmed = query.trim()
    val city = art.matchCity(trimmed)
    val place = if (city == null && trimmed.isNotEmpty()) {
        val points = trimmed.codePoints().toArray()
        String(points, 0, minOf(points.size, PostcardBackStamp.PLACE_MAX_CHARS)).trim()
    } else {
        null
    }
    val date = if (PostcardBackStamp.dateIsoValid(dateIso)) dateIso else today
    return PostcardBackStamp(
        cityId = city?.id,
        place = place?.takeIf { PostcardBackStamp.placeValid(it) },
        dateIso = date,
    )
}

internal fun todayIso(): String = LocalDate.now().toString()

/**
 * "Place and date": one field that finds a curated city or keeps whatever the
 * sender typed as their own place, and a date that starts at today. Done
 * writes the stamp; reset clears it; the cross closes without change. The stamp picture itself is chosen by
 * tapping the stamp on the card, never here.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PlaceDateDialog(
    stamp: PostcardBackStamp?,
    art: PostcardStampArt,
    onDone: (PostcardBackStamp?) -> Unit,
    onCancel: () -> Unit,
    today: String = remember { todayIso() },
) {
    val lang = StampLang.of(LocalConfiguration.current.locales[0])
    val initialCity = art.cityById(stamp?.cityId)
    val haptics = rememberRemanenceHaptics()
    var query by remember { mutableStateOf(stamp?.place ?: initialCity?.names?.get(lang) ?: "") }
    var dateIso by remember { mutableStateOf(stamp?.dateIso ?: today) }
    var picking by remember { mutableStateOf(false) }
    val trimmed = query.trim()
    val matched = art.matchCity(trimmed)
    val results = art.searchCities(trimmed).take(8)
    val own = trimmed.isNotEmpty() && matched == null && PostcardBackStamp.placeValid(trimmed)
    val finish = { onDone(placeDateStamp(art, query, dateIso, today)) }
    // A sheet of our own rather than a system alert: heading with a close cross, the place, the date,
    // then "reset" quietly on the left and a filled "done" that reads as the way out.
    Dialog(onDismissRequest = onCancel) {
        Column(
            Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(HoldColors.Paper)
                .verticalScroll(rememberScrollState())
                .padding(start = 24.dp, end = 12.dp, top = 12.dp, bottom = 20.dp).testTag("place_date_dialog"),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(stringResource(R.string.place_date_title), style = MaterialTheme.typography.headlineSmall,
                    color = HoldColors.Ink, modifier = Modifier.weight(1f).padding(top = 8.dp))
                HoldIconButton(R.drawable.ic_close, stringResource(R.string.place_date_cancel), onCancel,
                    Modifier.testTag("place_date_cancel"))
            }
            Column(Modifier.padding(end = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(stringResource(R.string.place_date_place), style = MaterialTheme.typography.bodySmall,
                    color = HoldColors.Ink, modifier = Modifier.padding(top = 4.dp))
                OutlinedTextField(
                    value = query,
                    onValueChange = { value ->
                        val points = value.codePoints().toArray()
                        query = if (points.size <= PostcardBackStamp.PLACE_MAX_CHARS) value
                            else String(points, 0, PostcardBackStamp.PLACE_MAX_CHARS)
                    },
                    singleLine = true,
                    placeholder = { Text(stringResource(R.string.place_date_place_hint), color = HoldColors.Muted) },
                    textStyle = MaterialTheme.typography.bodyLarge.copy(color = HoldColors.Ink),
                    shape = RoundedCornerShape(8.dp),
                    colors = OutlinedTextFieldDefaults.colors(
                        unfocusedContainerColor = HoldColors.Field, focusedContainerColor = HoldColors.Field,
                        unfocusedBorderColor = Color.Transparent, focusedBorderColor = HoldColors.Accent),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                    keyboardActions = KeyboardActions(onDone = { finish() }),
                    modifier = Modifier.fillMaxWidth().testTag("place_date_input"),
                )
                // Cities are suggested only for what is being typed, never as a ready-made list to pick from.
                if (trimmed.isNotEmpty() && matched == null && results.isNotEmpty()) {
                    Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        results.forEach { city ->
                            val name = city.names[lang] ?: city.latin
                            FilterChip(selected = false, onClick = { haptics.perform(HapticCue.Tick); query = name },
                                label = { Text(name) }, modifier = Modifier.testTag("place_date_city_${city.id}"))
                        }
                    }
                }
                if (own) {
                    Text(stringResource(R.string.place_date_own_place, trimmed), style = MaterialTheme.typography.bodySmall,
                        color = HoldColors.Muted, modifier = Modifier.testTag("place_date_own"))
                }
                Text(stringResource(R.string.place_date_date), style = MaterialTheme.typography.bodySmall,
                    color = HoldColors.Ink, modifier = Modifier.padding(top = 8.dp))
                FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    FilterChip(selected = dateIso == today, onClick = { if (dateIso != today) haptics.perform(HapticCue.Tick); dateIso = today },
                        label = { Text(stringResource(R.string.place_date_today)) }, modifier = Modifier.testTag("place_date_today"))
                    FilterChip(selected = dateIso != today, onClick = { picking = true },
                        label = { Text(if (dateIso != today) PostcardBackStamp.postmarkDate(dateIso) else stringResource(R.string.place_date_pick)) },
                        modifier = Modifier.testTag("place_date_pick"))
                }
                Row(Modifier.fillMaxWidth().padding(top = 16.dp), verticalAlignment = Alignment.CenterVertically) {
                    HoldTextButton(onClick = { onDone(null) }, modifier = Modifier.testTag("place_date_reset")) {
                        Text(stringResource(R.string.place_date_reset))
                    }
                    Spacer(Modifier.weight(1f))
                    HoldButton(onClick = finish, modifier = Modifier.widthIn(min = 140.dp).testTag("place_date_done")) {
                        Text(stringResource(R.string.place_date_done))
                    }
                }
            }
        }
    }
    if (picking) {
        val initial = runCatching { LocalDate.parse(dateIso) }.getOrNull() ?: LocalDate.now()
        val state = rememberDatePickerState(
            initialSelectedDateMillis = initial.atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli(),
            yearRange = 1900..2199,
        )
        DatePickerDialog(
            onDismissRequest = { picking = false },
            confirmButton = {
                TextButton(onClick = {
                    state.selectedDateMillis?.let { millis ->
                        val picked = Instant.ofEpochMilli(millis).atZone(ZoneOffset.UTC).toLocalDate().toString()
                        if (PostcardBackStamp.dateIsoValid(picked)) {
                            if (picked != dateIso) haptics.perform(HapticCue.Tick)
                            dateIso = picked
                        }
                    }
                    picking = false
                }) { Text(stringResource(R.string.place_date_done)) }
            },
            dismissButton = { TextButton(onClick = { picking = false }) { Text(stringResource(R.string.place_date_cancel)) } },
        ) { DatePicker(state) }
    }
}
