package dev.hryshyn.remanence.ui.capsule

import android.content.ClipData
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import android.util.Log
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.RequiresApi
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.withResumed
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.ui.create.SegmentTabs
import dev.hryshyn.remanence.ui.hold.HoldColors
import dev.hryshyn.remanence.ui.hold.HoldIconButton
import dev.hryshyn.remanence.ui.hold.HoldTextButton
import java.io.ByteArrayOutputStream
import java.io.File
import java.util.UUID
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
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
        val target = place(context, "png", now)
        try {
            target.outputStream().use { it.write(png) }
            return target
        } catch (failure: Throwable) {
            target.delete()
            throw failure
        }
    }

    /** A free name for a story's film; whoever writes it deletes it if it fails. */
    @Synchronized
    fun video(context: Context, now: Long = System.currentTimeMillis()): File = place(context, "mp4", now)

    private fun place(context: Context, extension: String, now: Long): File {
        val directory = File(context.cacheDir, "capsule-exports").apply { check(mkdirs() || isDirectory) }
        directory.listFiles()?.filter { it.isFile && it.name.matches(EXPORT_NAME) }
            ?.sortedByDescending { it.lastModified() }?.forEachIndexed { index, file ->
                if (index >= MAX_FILES - 1 || now - file.lastModified() >= TTL_MILLIS) remove(context, file)
            }
        return File(directory, "remanence-${UUID.randomUUID()}.$extension")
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

    private val EXPORT_NAME = Regex("remanence-[a-f0-9-]+\\.(png|mp4)")

    fun shareIntent(context: Context, file: File): Intent {
        val uri = FileProvider.getUriForFile(context, context.packageName + ".capsuleexport", file)
        return Intent(Intent.ACTION_SEND).apply {
            type = if (file.extension == "mp4") "video/mp4" else "image/png"
            putExtra(Intent.EXTRA_STREAM, uri)
            clipData = ClipData.newRawUri("Remanence", uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
    }
}

/** The phone's own gallery. Needs no permission from Android 10; older phones ask where to save instead. */
internal object CapsuleGallery {
    const val FOLDER = "Movies/Remanence"

    /** Copies [film] into the gallery. Other apps see it only once it is whole; a failed or stopped copy leaves nothing. */
    @RequiresApi(Build.VERSION_CODES.Q)
    fun saveVideo(context: Context, film: File, checkActive: () -> Unit = {}): Uri {
        val resolver = context.contentResolver
        val uri = checkNotNull(resolver.insert(MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL_PRIMARY), ContentValues().apply {
            put(MediaStore.Video.Media.DISPLAY_NAME, film.name)
            put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
            put(MediaStore.Video.Media.RELATIVE_PATH, FOLDER)
            put(MediaStore.Video.Media.IS_PENDING, 1)
        }))
        try {
            checkNotNull(resolver.openOutputStream(uri, "w")).use { out -> film.inputStream().use { it.copyTo(out) } }
            checkActive()
            check(resolver.update(uri, ContentValues().apply { put(MediaStore.Video.Media.IS_PENDING, 0) }, null, null) == 1)
            return uri
        } catch (failure: Throwable) {
            runCatching { resolver.delete(uri, null, null) }
            throw failure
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
    /** The card's film, when it has a video square; [capture] stays the picture for when it does not come out. */
    val story: CapsuleStory? = null,
) {
    /**
     * The same card at 1080×1920 whatever the phone's screen: painted off
     * screen by [paint] instead of taken from the screen's own layer.
     */
    fun atStorySize(paint: suspend () -> Bitmap?, story: CapsuleStory?): CapsuleImageExport = CapsuleImageExport(
        contentModifier = contentModifier,
        capture = {
            validate()
            paint()?.let { encodeCapsulePng(it, validate) } ?: capture()
        },
        validate = validate,
        story = story,
    )
}

/** PNG bytes of [bitmap], which is recycled: a dedicated exported bitmap, never one the renderer uses. */
private suspend fun encodeCapsulePng(bitmap: Bitmap, validate: () -> Unit): ByteArray = try {
    withContext(Dispatchers.IO) {
        ByteArrayOutputStream().use { stream ->
            check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, stream))
            check(stream.size() <= CapsuleExportFiles.MAX_BYTES)
            stream.toByteArray()
        }
    }.also { png ->
        try { validate() } catch (failure: Throwable) { png.fill(0); throw failure }
    }
} finally {
    bitmap.recycle()
}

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
                encodeCapsulePng(layer.toImageBitmap().asAndroidBitmap()) { currentValidate() }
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
    // The film takes seconds: its share is shown, and a tap on it stops the export.
    var filming by remember { mutableStateOf<Float?>(null) }
    var filmJob by remember { mutableStateOf<Job?>(null) }
    // A card with a video square goes out as its film unless the picture is chosen.
    var filmChosen by remember { mutableStateOf(true) }
    var filmFailed by remember { mutableStateOf(false) }
    val asFilm = export.story != null && filmChosen
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    // Not saved state. A cancelled document picker or disposed route clears the bytes.
    val pending = remember { mutableStateOf<ByteArray?>(null) }
    val title = stringResource(R.string.capsule_export_share)
    val working = stringResource(R.string.capsule_export_working)
    // A finished film waiting for the document picker (Android 9 and older).
    val pendingFilm = remember { mutableStateOf<File?>(null) }
    DisposableEffect(export) { onDispose {
        pending.value?.fill(0); pending.value = null
        pendingFilm.value?.delete(); pendingFilm.value = null
    } }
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
    val saveFilm = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("video/mp4")) { uri ->
        val film = pendingFilm.value
        pendingFilm.value = null
        if (film == null) {
            busy = false
            if (uri != null) interrupted = true
        } else scope.launch {
            try {
                if (uri != null) {
                    export.validate()
                    withContext(Dispatchers.IO) {
                        checkNotNull(context.contentResolver.openOutputStream(uri, "wt")).use { out -> film.inputStream().use { it.copyTo(out) } }
                    }
                }
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (_: Exception) { filmFailed = true; filmChosen = false }
            finally { film.delete(); busy = false }
        }
    }
    fun performWhole() {
        menu = false
        busy = true
        failed = false
        filmFailed = false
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
    /** The card's film in the export folder, or null when this phone could not make it. */
    suspend fun film(): File? {
        val story = export.story ?: return null
        val target = withContext(Dispatchers.IO) { CapsuleExportFiles.video(context) }
        var kept = false
        try {
            filming = 0f
            var shown = 0
            story.write(target) { share ->
                // Whole per cent only; the writer calls from its own thread on every frame.
                val percent = (share * 100).toInt()
                if (percent > shown) {
                    shown = percent
                    scope.launch { if (filming != null) filming = share }
                }
            }
            check(target.length() > 0)
            kept = true
            return target
        } catch (cancelled: CancellationException) { throw cancelled }
        catch (failure: Throwable) { // out of memory included: the picture needs far less
            Log.w("CapsuleStory", "no film: ${failure.javaClass.simpleName} ${failure.message}")
            return null
        } finally {
            filming = null
            if (!kept) target.delete()
        }
    }
    fun saveAsFilm() {
        menu = false
        busy = true
        failed = false
        filmFailed = false
        interrupted = false
        filmJob = scope.launch {
            var file: File? = null
            try {
                export.validate()
                file = film()
                val made = checkNotNull(file)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    export.validate() // expiry/account switch while the film was made must not let it out
                    withContext(Dispatchers.IO) { CapsuleGallery.saveVideo(context, made) { ensureActive() } }
                    Toast.makeText(context, R.string.capsule_export_video_saved, Toast.LENGTH_SHORT).show()
                    busy = false
                } else {
                    CapsuleExportCleanupWorker.schedule(context)
                    lifecycle.withResumed {
                        pendingFilm.value = made
                        saveFilm.launch("remanence.mp4")
                    }
                    file = null // the picker's answer or disposal deletes it
                }
            } catch (cancelled: CancellationException) { busy = false; throw cancelled }
            catch (_: Exception) { pendingFilm.value = null; filmFailed = true; filmChosen = false; busy = false }
            finally { file?.delete() }
        }
    }
    fun perform(toFile: Boolean) {
        val wantsFilm = asFilm && !toFile
        menu = false
        busy = true
        failed = false
        filmFailed = false
        interrupted = false
        val job = scope.launch {
            var bytes: ByteArray? = null
            var file: File? = null
            try {
                export.validate()
                if (wantsFilm) {
                    file = film()
                    // The picture goes out instead, and the person is told why.
                    if (file == null) Toast.makeText(context, R.string.capsule_export_video_failed, Toast.LENGTH_LONG).show()
                }
                if (file == null) bytes = export.capture()
                if (toFile) {
                    pending.value = bytes
                    bytes = null // ownership transferred to picker callback / disposal
                    save.launch("remanence.png")
                } else {
                    bytes?.let { png -> withContext(Dispatchers.IO) { file = CapsuleExportFiles.write(context, png) } }
                    CapsuleExportCleanupWorker.schedule(context)
                    // A film may finish while another app is in front; Android would drop the share sheet then.
                    lifecycle.withResumed {
                        export.validate() // expiry/account switch while writing must not hand the URI out
                        context.startActivity(Intent.createChooser(CapsuleExportFiles.shareIntent(context, checkNotNull(file)), title))
                    }
                    file = null // intentional plaintext export; recipient owns its external copy
                    busy = false
                }
            } catch (cancelled: CancellationException) { busy = false; throw cancelled }
            catch (_: Exception) { pending.value?.fill(0); pending.value = null; failed = true; busy = false }
            finally { bytes?.fill(0); file?.delete() }
        }
        filmJob = job
    }
    val share = filming
    if (busy && share != null) Box(modifier.size(48.dp).testTag("capsule_share_cancel")
        .clip(CircleShape)
        .clickable(role = Role.Button, onClickLabel = stringResource(R.string.video_cancel)) { filmJob?.cancel() }
        .semantics { contentDescription = "$working ${(share * 100).toInt()}%" }, contentAlignment = Alignment.Center) {
        CircularProgressIndicator(progress = { share }, modifier = Modifier.size(28.dp), strokeWidth = 2.dp)
        Icon(painterResource(R.drawable.ic_close), null, Modifier.size(14.dp))
    } else if (busy) Box(modifier.size(48.dp).testTag("capsule_share")
        .semantics { contentDescription = working }, contentAlignment = Alignment.Center) {
        CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
    } else HoldIconButton(R.drawable.ic_share, title, { menu = true }, modifier.testTag("capsule_share"), enabled = enabled)
    if (menu) ActionSheet(title, onDismiss = { menu = false }, tag = "capsule_share_sheet",
        note = stringResource(if (export.story != null) R.string.capsule_export_warning_video else R.string.capsule_export_warning)) {
        val ink = dev.hryshyn.remanence.ui.hold.HoldColors.Accent
        if (export.story != null) SegmentTabs(
            tabs = listOf(
                Triple(stringResource(R.string.capsule_export_item_video), "capsule_export_format_video", false),
                Triple(stringResource(R.string.capsule_export_format_picture), "capsule_export_format_picture", false),
            ),
            selected = if (asFilm) 0 else 1,
            onSelect = { filmChosen = it == 0 },
        )
        ActionRow(stringResource(R.string.capsule_export_apps), "capsule_export_apps", { perform(false) }) {
            androidx.compose.material3.Icon(androidx.compose.ui.res.painterResource(R.drawable.ic_share), null,
                tint = ink, modifier = Modifier.size(22.dp))
        }
        ActionRow(stringResource(if (asFilm) R.string.capsule_export_video else R.string.capsule_export_file), "capsule_export_file",
            { if (asFilm) saveAsFilm() else perform(true) }) {
            dev.hryshyn.remanence.ui.create.Glyph(
                if (asFilm) dev.hryshyn.remanence.ui.create.ContentGlyph.VIDEO else dev.hryshyn.remanence.ui.create.ContentGlyph.IMAGE, color = ink)
        }
        if (extras != null) {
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
            ActionRow(stringResource(R.string.capsule_export_whole, wholeItems), "capsule_export_whole", ::performWhole) {
                dev.hryshyn.remanence.ui.create.Glyph(dev.hryshyn.remanence.ui.create.ContentGlyph.FOLDER, color = ink)
            }
        }
    }
    val closeNotice = { failed = false; filmFailed = false; interrupted = false }
    if (failed || filmFailed || interrupted) AlertDialog(onDismissRequest = closeNotice,
        text = { Text(stringResource(when {
            interrupted -> R.string.media_export_interrupted
            filmFailed -> R.string.capsule_export_video_failed
            else -> R.string.capsule_export_failed
        })) },
        confirmButton = { HoldTextButton(onClick = closeNotice) { Text(stringResource(R.string.hold_close)) } })
}
