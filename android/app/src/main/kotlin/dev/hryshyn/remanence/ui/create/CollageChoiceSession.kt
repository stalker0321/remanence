package dev.hryshyn.remanence.ui.create

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import dev.hryshyn.remanence.ui.collage.CollageCandidate
import dev.hryshyn.remanence.ui.collage.StylePicker
import java.util.UUID

/**
 * Sender collage chooser state. The built candidate list is stable: it only
 * changes through [replaceCandidates] (an explicit rebuild) or [clear] (an edit
 * invalidation). [showLayout] and [showMore] move the cursor without rebuilding,
 * and no candidate becomes publishable until the user calls [select]
 * explicitly.
 */
class CollageChoiceSession {

    private var draftId = UUID.randomUUID().toString()
    private var variantOrder = CollageVariantOrder(draftId)

    internal var draftGeneration: Long by mutableStateOf(0L)
        private set

    /** New capsule only; repeated entry/rotation and ordinary edits keep its order. */
    fun beginDraft(capsuleId: String) {
        if (capsuleId == draftId) return
        draftId = capsuleId
        variantOrder = CollageVariantOrder(capsuleId)
        draftGeneration += 1
        clear()
        onCandidatesReplaced?.invoke()
    }

    /** How the present candidates were ordered, so a city named later can order them again. */
    private class Arrangement(val signals: StylePicker.Signals, val whole: (CollageCandidate) -> Boolean)

    private var arrangement: Arrangement? = null

    /** Layouts that show the [whole] text come first; those that send part of it to the back follow. */
    internal fun arrangePreparedCandidates(
        built: List<CollageCandidate>,
        signals: StylePicker.Signals,
        whole: (CollageCandidate) -> Boolean = { true },
    ): List<CollageCandidate> {
        arrangement = Arrangement(signals, whole)
        return built.partition(whole).let { (all, cut) -> variantOrder.arrangePrepared(all, signals) + variantOrder.arrangePrepared(cut, signals) }
    }

    /**
     * The sender named another city (or none): its [country] layout joins the first
     * five. Nothing is built again. A layout already chosen, or on screen with
     * [keepPlace], stays; otherwise the best one opens.
     */
    internal fun arrangeForCountry(country: String?, keepPlace: Boolean) {
        val last = arrangement ?: return
        if (last.signals.country == country || candidates.isEmpty()) return
        val shown = displayed
        val chosen = selected
        candidates = arrangePreparedCandidates(candidates, last.signals.copy(country = country), last.whole)
        // Positions are part of what telemetry reported; the cohort starts over.
        onTelemetryInvalidated?.invoke()
        selectedIndex = chosen?.let { candidates.indexOf(it) }?.takeIf { it >= 0 }
        displayIndex = (if (keepPlace || chosen != null) candidates.indexOf(shown) else 0).coerceAtLeast(0)
        page = pageOf(displayIndex)
    }

    var candidates: List<CollageCandidate> by mutableStateOf(emptyList())
        private set

    /**
     * Browse cursor: always valid (0-based) once candidates exist, so the first
     * candidate is displayed as soon as it is ready — independent of any
     * explicit selection. Never null while [candidates] is non-empty.
     */
    var displayIndex: Int by mutableStateOf(0)
        private set

    /** Null until the user explicitly selects a candidate. */
    var selectedIndex: Int? by mutableStateOf(null)
        private set

    /**
     * Fired after every fresh candidate build ([replaceCandidates]); the
     * creation session uses it to drop its frozen selection even when IDs
     * happen to overlap. Null by default (no-op).
     */
    var onCandidatesReplaced: (() -> Unit)? = null
    /** Privacy observer only: clearing a cohort must discard optional collection immediately. */
    internal var onTelemetryInvalidated: (() -> Unit)? = null
    /** Drawable evidence belongs to a live host, not to retained authored edits. */
    internal var onReadinessInvalidated: (() -> Unit)? = null

    private var preparedInputs: CollagePreparationInputs? = null
    private var attachedHost: Any? = null

    internal fun attachHost(host: Any) {
        attachedHost = host
        invalidatePreparation()
    }

    internal fun detachHost(host: Any) {
        if (attachedHost !== host) return
        attachedHost = null
        invalidatePreparation()
    }

    internal fun isCurrentHost(host: Any): Boolean = attachedHost === host

    private fun invalidatePreparation() {
        preparationGeneration += 1
        isPreparing = false
        onReadinessInvalidated?.invoke()
    }

    internal fun retainedCandidates(inputs: CollagePreparationInputs): List<CollageCandidate>? =
        candidates.takeIf { it.isNotEmpty() && preparedInputs == inputs }

    internal fun finishPreparing(inputs: CollagePreparationInputs) {
        preparedInputs = inputs
        isPreparing = false
    }

    internal fun isPreparedFor(inputs: CollagePreparationInputs): Boolean =
        !isPreparing && preparedInputs == inputs

    /** Typed invalidation/unavailability copy; non-null means no candidates. */
    var notice: String? by mutableStateOf(null)
        private set

    var isPreparing: Boolean by mutableStateOf(false)
        private set

    private var preparationGeneration = 0L

    fun isCurrentPreparation(generation: Long): Boolean = preparationGeneration == generation

    fun beginPreparing(retainCandidates: Boolean = false): Long {
        if (retainCandidates) {
            invalidatePreparation()
        } else {
            val place = returnTo
            clear()
            returnTo = place
            onCandidatesReplaced?.invoke()
        }
        isPreparing = true
        return preparationGeneration
    }

    /**
     * Monotonic fresh-build generation, incremented on every
     * [replaceCandidates] (and only there — in-place
     * [replaceCandidate] corrections must not invalidate carry-over
     * proofs). The host's readiness-report effect keys on this so a
     * value-equal rebuild still forces one fresh report after the
     * proofs were cleared.
     */
    var buildGeneration: Long by mutableStateOf(0L)
        private set

    /** The candidate currently shown to the user (browse cursor), if any. */
    val displayed: CollageCandidate?
        get() = candidates.getOrNull(displayIndex)

    val selected: CollageCandidate?
        get() = selectedIndex?.let(candidates::getOrNull)

    val hasSelection: Boolean
        get() = selected != null

    /** A fresh build resets the browse cursor to the first candidate (or the place kept by
     *  [clearKeepingPlace]) and drops any explicit selection; it never auto-freezes. */
    fun replaceCandidates(built: List<CollageCandidate>) {
        preparedInputs = null
        isPreparing = false
        candidates = built
        displayIndex = returnTo?.let { place -> built.indexOfFirst { it.variantKey() == place } }?.coerceAtLeast(0) ?: 0
        returnTo = null
        page = pageOf(displayIndex)
        selectedIndex = null
        notice = null
        buildGeneration += 1
        onCandidatesReplaced?.invoke()
    }

    fun showNotice(reason: String) {
        clear()
        onCandidatesReplaced?.invoke()
        notice = reason
    }

    /** Explicit user selection; out-of-range indices are refused. */
    fun select(index: Int): Boolean {
        if (index !in candidates.indices) return false
        selectedIndex = index
        return true
    }

    /** Return to browsing the same expression without retaining a selection. */
    fun clearSelection() {
        selectedIndex = null
    }

    /**
     * Integration rebuild: replaces one entry in place (corrected-crop
     * application), keeping the browse position and selection. Unlike
     * [replaceCandidates] this is not a fresh build, so
     * [onCandidatesReplaced] is not fired.
     */
    fun replaceCandidate(index: Int, candidate: CollageCandidate): Boolean {
        if (index !in candidates.indices) return false
        candidates = candidates.toMutableList().also { it[index] = candidate }
        return true
    }

    /**
     * Layouts in chooser order. [CollageVariantOrder] opens the list with one
     * card per grammar, so a grammar's first index is its browse card; its
     * other styles are its [styleSiblings].
     */
    val layouts: List<String>
        get() = candidates.map { it.variantKey().grammarId }.distinct()

    /** Which five of [layouts] are on screen. */
    var page: Int by mutableIntStateOf(0)
        private set

    val pageCount: Int
        get() = StylePicker.pages(layouts.size)

    /** The layouts on screen, five at a time. */
    val pageLayouts: List<String>
        get() = StylePicker.page(layouts, page)

    private fun pageOf(index: Int): Int =
        layouts.indexOf(candidates.getOrNull(index)?.variantKey()?.grammarId).coerceAtLeast(0) / StylePicker.SIZE

    /** The candidate a layout's thumbnail stands for: the one shown, or its opening style. */
    fun cardOf(grammar: String): CollageCandidate? =
        displayed?.takeIf { it.variantKey().grammarId == grammar } ?: candidates.firstOrNull { it.variantKey().grammarId == grammar }

    /** Shows another layout; browsing drops any explicit selection. */
    fun showLayout(grammar: String): Boolean {
        val card = cardOf(grammar) ?: return false
        displayIndex = candidates.indexOf(card)
        selectedIndex = null
        return true
    }

    /** The next five layouts, none of them seen yet; after the last ones the first return. */
    fun showMore() {
        if (pageCount < 2) return
        page = (page + 1) % pageCount
        showLayout(pageLayouts.first())
    }

    /** Shows another palette of the displayed layout without choosing it. */
    fun showStyle(index: Int): Boolean {
        if (index !in styleSiblings()) return false
        displayIndex = index
        selectedIndex = null
        return true
    }

    /** Indices of every style of the displayed grammar, in chooser order. */
    fun styleSiblings(): List<Int> {
        val grammar = displayed?.variantKey()?.grammarId ?: return emptyList()
        return candidates.indices.filter { candidates[it].variantKey().grammarId == grammar }
    }

    /** Shows and selects another style of the displayed grammar. */
    fun selectStyle(index: Int): Boolean {
        if (index !in styleSiblings()) return false
        displayIndex = index
        selectedIndex = index
        return true
    }

    /** The variant the next build shows first, if it is still offered. */
    private var returnTo: CollageVariantKey? = null

    /** Drops the candidates for a rebuild the sender did not ask for; the shown layout is found again. */
    internal fun clearKeepingPlace() {
        val place = displayed?.variantKey() ?: returnTo
        clear()
        returnTo = place
    }

    /** Source/note/music edit invalidation: drops candidates and selection. */
    fun clear() {
        onTelemetryInvalidated?.invoke()
        invalidatePreparation()
        returnTo = null
        preparedInputs = null
        candidates = emptyList()
        arrangement = null
        displayIndex = 0
        page = 0
        selectedIndex = null
        notice = null
    }
}
