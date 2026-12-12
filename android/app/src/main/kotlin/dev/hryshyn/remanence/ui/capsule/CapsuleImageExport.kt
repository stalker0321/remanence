package dev.hryshyn.remanence.ui.capsule

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.size
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.hold.HoldIconButton
import dev.hryshyn.remanence.ui.hold.HoldTextButton
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Narrow provider root; never expose identity, ciphertext, databases or all cache files. */
internal object CapsuleExportFiles {
    private const val MAX_FILES = 3
    internal const val TTL_MILLIS = 60 * 60 * 1000L
    const val MAX_BYTES = 16 * 1024 * 1024

    @Synchronized
    fun write(context: Context, png: ByteArray, now: Long = System.currentTimeMillis()): File {
        require(png.isNotEmpty() && png.size <= MAX_BYTES)
        val directory = File(context.cacheDir, "capsule-exports").apply { check(mkdirs() || isDirectory) }
        directory.listFiles()?.filter { it.isFile && it.name.endsWith(".png") }
            ?.sortedByDescending { it.lastModified() }?.forEachIndexed { index, file ->
                if (index >= MAX_FILES - 1 || now - file.lastModified() >= TTL_MILLIS) remove(context, file)
            }
        val target = File(directory, "remanence-${UUID.randomUUID()}.png")
        try {
            target.outputStream().use { it.write(png) }
            return target
        } catch (failure: Throwable) {
            target.delete()
            throw failure
        }
    }

    /** URI readers get a short lease; expiry does not depend on another export. */
    @Synchronized
    fun sweep(context: Context, now: Long = System.currentTimeMillis(), clearAll: Boolean = false) {
        File(context.cacheDir, "capsule-exports").listFiles()
            ?.filter { it.isFile && it.name.matches(EXPORT_NAME) }
            ?.forEach { file ->
                if (clearAll || now - file.lastModified() >= TTL_MILLIS || file.lastModified() > now) {
                    remove(context, file)
                }
            }
    }

    private fun remove(context: Context, file: File) {
        val uri = FileProvider.getUriForFile(context, context.packageName + ".capsuleexport", file)
        context.revokeUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        check(file.delete() || !file.exists())
    }

    private val EXPORT_NAME = Regex("remanence-[a-f0-9-]+\\.png")

    fun shareIntent(context: Context, file: File): Intent {
        val uri = FileProvider.getUriForFile(context, context.packageName + ".capsuleexport", file)
        return Intent(Intent.ACTION_SEND).apply {
            type = "image/png"
            putExtra(Intent.EXTRA_STREAM, uri)
            clipData = ClipData.newRawUri("Remanence", uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    }
}

/**
 * ADR-021 §6: the whole postcard as one archive, so nothing the picture cannot
 * hold is lost: postcard.png, the letter as letter.txt, voice.m4a and video.mp4.
 * The site's `encodeWhole` writes the same names.
 */
internal object CapsuleWholeArchive {
    fun build(png: ByteArray, extras: List<Pair<String, ByteArray>>): ByteArray =
        ByteArrayOutputStream().use { out ->
            java.util.zip.ZipOutputStream(out).use { zip ->
                for ((name, bytes) in listOf("postcard.png" to png) + extras) {
                    zip.putNextEntry(java.util.zip.ZipEntry(name).apply { time = FIXED_TIME })
                    zip.write(bytes)
                    zip.closeEntry()
                }
            }
            out.toByteArray()
        }

    /** 1 January 2026, so the same postcard gives the same bytes. */
    private const val FIXED_TIME = 1_767_225_600_000L
}

/** Explicit export only. Captures a content layer, never the window or its system bars. */
internal class CapsuleImageExport(
    val contentModifier: Modifier,
    val capture: suspend () -> ByteArray,
    val validate: () -> Unit,
)

@Composable
internal fun rememberCapsuleImageExport(validate: () -> Unit): CapsuleImageExport {
    val layer = rememberGraphicsLayer()
    val currentValidate by rememberUpdatedState(validate)
    return remember(layer) {
        CapsuleImageExport(
            contentModifier = Modifier.drawWithContent {
                layer.record {
                    drawRect(HoldColors.Paper)
                    this@drawWithContent.drawContent()
                }
                drawLayer(layer)
            },
            validate = { currentValidate() },
            capture = {
                currentValidate()
                check(layer.size.width > 0 && layer.size.height > 0)
                check(layer.size.width.toLong() * layer.size.height <= 8_000_000L)
                val bitmap = layer.toImageBitmap().asAndroidBitmap()
                try {
                    withContext(Dispatchers.IO) {
                        ByteArrayOutputStream().use { stream ->
                            check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, stream))
                            check(stream.size() <= CapsuleExportFiles.MAX_BYTES)
                            stream.toByteArray()
                        }
                    }.also { png ->
                        try { currentValidate() } catch (failure: Throwable) { png.fill(0); throw failure }
                    }
                } finally {
                    // This is a dedicated exported bitmap, never a bitmap used by the renderer.
                    bitmap.recycle()
                }
            },
        )
    }
}

@Composable
internal fun CapsuleImageExportButton(
    export: CapsuleImageExport,
    enabled: Boolean,
    modifier: Modifier = Modifier,
    /** The letter and recordings of this card, owned copies; null when there are none. */
    extras: (() -> List<Pair<String, ByteArray>>)? = null,
    /** Archive entry names behind [extras]; the dialog lists only what is really there. */
    extraNames: List<String> = emptyList(),
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var menu by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    var interrupted by remember { mutableStateOf(false) }
    // Not saved state. A cancelled document picker or disposed route clears the bytes.
    val pending = remember { mutableStateOf<ByteArray?>(null) }
    val title = stringResource(R.string.capsule_export_share)
    val working = stringResource(R.string.capsule_export_working)
    DisposableEffect(export) { onDispose { pending.value?.fill(0); pending.value = null } }
    fun writeOrForget(bytes: ByteArray?, uri: android.net.Uri?) {
        if (bytes != null) scope.launch {
            try {
                if (uri != null) {
                    export.validate()
                    withContext(Dispatchers.IO) {
                        checkNotNull(context.contentResolver.openOutputStream(uri, "wt")).use { it.write(bytes) }
                    }
                }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { failed = true }
            finally { bytes.fill(0); busy = false }
        } else {
            busy = false
            // A restored registry may deliver a document after our transient
            // pixels were disposed. Never imply success or persist plaintext
            // to bridge that boundary. A cancelled picker remains silent.
            if (uri != null) interrupted = true
        }
    }
    val save = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("image/png")) { uri ->
        val bytes = pending.value
        pending.value = null
        writeOrForget(bytes, uri)
    }
    val saveWhole = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/zip")) { uri ->
        val bytes = pending.value
        pending.value = null
        writeOrForget(bytes, uri)
    }
    fun performWhole() {
        menu = false
        busy = true
        failed = false
        interrupted = false
        scope.launch {
            try {
                val png = export.capture()
                val zip = try {
                    val parts = checkNotNull(extras)()
                    try {
                        withContext(Dispatchers.Default) { CapsuleWholeArchive.build(png, parts) }
                    } finally {
                        parts.forEach { it.second.fill(0) }
                    }
                } finally {
                    png.fill(0)
                }
                pending.value = zip
                saveWhole.launch("remanence.zip")
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { pending.value?.fill(0); pending.value = null; failed = true; busy = false }
        }
    }
    fun perform(toFile: Boolean) {
        menu = false
        busy = true
        failed = false
        interrupted = false
        scope.launch {
            var bytes: ByteArray? = null
            var file: File? = null
            try {
                bytes = export.capture()
                if (toFile) {
                    pending.value = bytes
                    bytes = null // ownership transferred to picker callback / disposal
                    save.launch("remanence.png")
                } else {
                    val png = checkNotNull(bytes)
                    withContext(Dispatchers.IO) { file = CapsuleExportFiles.write(context, png) }
                    CapsuleExportCleanupWorker.schedule(context)
                    export.validate() // expiry/account switch while writing must not hand the URI out
                    context.startActivity(Intent.createChooser(CapsuleExportFiles.shareIntent(context, checkNotNull(file)), title))
                    file = null // intentional plaintext export; recipient owns its external copy
                    busy = false
                }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { pending.value?.fill(0); pending.value = null; failed = true; busy = false }
            finally { bytes?.fill(0); file?.delete() }
        }
    }
    if (busy) Box(modifier.size(48.dp).testTag("capsule_share")
        .semantics { contentDescription = working }, contentAlignment = Alignment.Center) {
        CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
    } else HoldIconButton(R.drawable.ic_share, title, { menu = true }, modifier.testTag("capsule_share"), enabled = enabled)
    if (menu) AlertDialog(onDismissRequest = { menu = false },
        title = { Text(title) },
        text = { Column {
            Text(stringResource(R.string.capsule_export_warning))
            HoldTextButton(onClick = { perform(false) }, modifier = Modifier.testTag("capsule_export_apps")) {
                Text(stringResource(R.string.capsule_export_apps))
            }
            HoldTextButton(onClick = { perform(true) }, modifier = Modifier.testTag("capsule_export_file")) {
                Text(stringResource(R.string.capsule_export_file))
            }
            if (extras != null) {
                HoldTextButton(onClick = ::performWhole, modifier = Modifier.testTag("capsule_export_whole")) {
                    val wholeItems = capsuleExportSummary(
                        items = capsuleExportItems(extraNames),
                        label = { item ->
                            context.getString(when (item) {
                                CapsuleExportItem.PICTURE -> R.string.capsule_export_item_picture
                                CapsuleExportItem.LETTER -> R.string.capsule_export_item_letter
                                CapsuleExportItem.VOICE -> R.string.capsule_export_item_voice
                                CapsuleExportItem.VIDEO -> R.string.capsule_export_item_video
                            })
                        },
                        and = { head, last -> context.getString(R.string.capsule_export_item_and, head, last) },
                    )
                    Text(stringResource(R.string.capsule_export_whole, wholeItems))
                }
            }
        } }, confirmButton = {}, dismissButton = {
            HoldTextButton(onClick = { menu = false }) { Text(stringResource(R.string.hold_close)) }
        })
    if (failed || interrupted) AlertDialog(onDismissRequest = { failed = false; interrupted = false },
        text = { Text(stringResource(if (interrupted) R.string.media_export_interrupted else R.string.capsule_export_failed)) },
        confirmButton = { HoldTextButton(onClick = { failed = false; interrupted = false }) { Text(stringResource(R.string.hold_close)) } })
}
