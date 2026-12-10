package dev.hryshyn.remanence.ui.create

import android.content.Context
import java.io.File
import java.nio.file.Files
import java.util.UUID

/**
 * Dedicated app-private staging directory for transient plaintext voice/video
 * recordings and selfie poster frames (C-8). Swept on cold start and logout so
 * crash-orphaned or cross-account media files never linger in cacheDir.
 */
internal object MediaTempFiles {
    private const val DIR_NAME = "remanence-media-temp"
    private val LEGACY_PREFIXES = listOf("voice-", "video-", "video-first-frame-")

    fun dir(context: Context): File = File(context.cacheDir, DIR_NAME).apply { mkdirs() }

    fun create(context: Context, prefix: String, suffix: String): File =
        File(dir(context), "$prefix-${UUID.randomUUID()}$suffix")

    /** Symlink-safe cleanup of the media temp directory and legacy cacheDir leftovers. */
    fun sweep(context: Context) {
        val cache = context.cacheDir
        val tempDir = File(cache, DIR_NAME)
        if (tempDir.exists() && !Files.isSymbolicLink(tempDir.toPath())) {
            tempDir.listFiles()?.forEach { child ->
                if (!Files.isSymbolicLink(child.toPath())) {
                    child.delete()
                }
            }
        }
        // Also sweep any legacy unscoped voice/video/poster files left in cacheDir root.
        if (cache.exists() && !Files.isSymbolicLink(cache.toPath())) {
            cache.listFiles()?.forEach { child ->
                if (child.isFile &&
                    !Files.isSymbolicLink(child.toPath()) &&
                    LEGACY_PREFIXES.any { child.name.startsWith(it) }
                ) {
                    child.delete()
                }
            }
        }
    }
}
