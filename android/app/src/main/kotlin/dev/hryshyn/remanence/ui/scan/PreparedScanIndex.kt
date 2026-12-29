package dev.hryshyn.remanence.ui.scan

import dev.hryshyn.remanence.core.recognition.FrozenMatcherS3VisualEngine

/**
 * The decrypted candidate index of one viewfinder visit with what matching
 * derived from it. It is read by the camera's analysis thread and by the match
 * itself, so its fingerprints are wiped only once it is [close]d and the last
 * reader has [release]d it.
 */
internal class PreparedScanIndex(val index: ScanCandidateIndex, val atMillis: Long) {
    val histograms = FrozenMatcherS3VisualEngine.Histograms()
    private var readers = 0
    private var wiped = false

    @get:Synchronized
    var closed = false
        private set

    /** False once closed; every true needs one [release]. */
    @Synchronized
    fun acquire(): Boolean {
        if (closed) return false
        readers++
        return true
    }

    @Synchronized
    fun release() {
        check(readers > 0) { "release without acquire" }
        readers--
        wipeIfDone()
    }

    /** The owner is done with it. Idempotent. */
    @Synchronized
    fun close() {
        closed = true
        wipeIfDone()
    }

    private fun wipeIfDone() {
        if (!closed || readers > 0 || wiped) return
        wiped = true
        histograms.wipe()
        index.wipeFingerprints()
    }
}
