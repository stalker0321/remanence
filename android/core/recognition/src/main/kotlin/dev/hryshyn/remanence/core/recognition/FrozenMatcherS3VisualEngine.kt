package dev.hryshyn.remanence.core.recognition

import dev.hryshyn.remanence.core.model.SiftRootSiftFingerprint

/**
 * Visual decision for an S3 query against the locally indexed candidates,
 * returned in the [LocalMatchEngine] result shape so crypto verification and
 * grant issue stay with [LocalMatchEngine.completeVisual].
 *
 * Candidates that are not S3 fingerprints are ignored. One card opens; the
 * same postcard from several senders becomes a chooser; anything uncertain
 * asks for a recapture.
 */
class FrozenMatcherS3VisualEngine(private val vocabulary: FrozenMatcherS3.Vocabulary) {

    /**
     * Visual-word histograms of one candidate index (tens of milliseconds
     * each), kept as long as that index: while aiming it is matched against
     * again and again. Whoever owns the index calls [wipe] with it.
     */
    class Histograms {
        private val known = java.util.IdentityHashMap<SiftRootSiftFingerprint, FloatArray>()

        @Synchronized
        internal fun of(front: SiftRootSiftFingerprint, compute: () -> FloatArray): FloatArray = known.getOrPut(front, compute)

        @Synchronized
        fun wipe() {
            known.values.forEach { it.fill(0f) }
            known.clear()
        }
    }

    /** Everything of matching against [candidate] that needs no photo. */
    fun warm(candidate: IndexedCandidate, histograms: Histograms) {
        if (FrozenMatcherS3Fingerprint.isS3(candidate.front)) reference(candidate, histograms)
    }

    private fun reference(candidate: IndexedCandidate, histograms: Histograms?): FrozenMatcherS3.Reference {
        val features = FrozenMatcherS3Fingerprint.features(candidate.front)
        val compute = { vocabulary.histogram(features, query = false) }
        return FrozenMatcherS3.Reference(
            candidate.capsuleId.toString(), features, histograms?.of(candidate.front, compute) ?: compute(),
        )
    }

    /**
     * [strict]: nobody pressed the shutter, so only the full strict gate may
     * answer, never the decisive-winner relaxation.
     */
    fun evaluate(
        query: SiftRootSiftFingerprint,
        candidates: List<IndexedCandidate>,
        histograms: Histograms? = null,
        strict: Boolean = false,
    ): VisualScanResult {
        val frame = FrozenMatcherS3Fingerprint.queryFrame(query)
            ?: return VisualScanResult.RecaptureRequired(MatchDiagnosticOutcome.RECAPTURE)
        val usable = candidates.filter { FrozenMatcherS3Fingerprint.isS3(it.front) }
        if (usable.isEmpty()) return VisualScanResult.RecaptureRequired(MatchDiagnosticOutcome.RECAPTURE)
        val references = ArrayList<FrozenMatcherS3.Reference>(usable.size)
        val decision = try {
            for (candidate in usable) {
                references.add(reference(candidate, histograms))
            }
            FrozenMatcherS3.match(
                FrozenMatcherS3Fingerprint.features(query),
                references,
                vocabulary,
                frame.components,
                requireCentred = true,
                allowDecisive = !strict,
            )
        } finally {
            references.forEach { it.release() }
        }
        if (decision.ambiguousIds.size >= 2) {
            // The same postcard from several senders: the recipient chooses.
            val scores = decision.candidates.groupBy { it.id }.mapValues { (_, c) -> c.maxOf { it.finalScore } }
            val rows = decision.ambiguousIds.map { id -> java.util.UUID.fromString(id) to scores.getValue(id) }
            val origin = if (usable.any { it.recipientPreferred && it.capsuleId.toString() in decision.ambiguousIds }) {
                CandidateOrigin.RECIPIENT_PREFERRED
            } else {
                CandidateOrigin.SENDER_FALLBACK
            }
            return VisualScanResult.Ambiguous(origin, rows, singleRecaptureFirst = false)
        }
        val id = decision.id ?: return VisualScanResult.RecaptureRequired(MatchDiagnosticOutcome.RECAPTURE)
        val winner = usable.filter { it.capsuleId.toString() == id }
        val origin = if (winner.any { it.recipientPreferred }) CandidateOrigin.RECIPIENT_PREFERRED else CandidateOrigin.SENDER_FALLBACK
        return VisualScanResult.Accepted(winner.first().capsuleId, origin, decision.best?.finalScore ?: 0.0)
    }
}
