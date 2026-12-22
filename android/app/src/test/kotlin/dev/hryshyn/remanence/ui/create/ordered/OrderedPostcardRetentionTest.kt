package dev.hryshyn.remanence.ui.create.ordered

import android.content.Context
import android.graphics.Bitmap
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.billing.LocalLabPostcardBilling
import dev.hryshyn.remanence.ui.hold.HoldTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Rotation mid-flow: the state lives outside composition (the Create view
 * model in production), so recreating the composition keeps every step; and
 * the "your collage" cover shows the real collage render wherever a cover is drawn.
 */
@RunWith(AndroidJUnit4::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w390dp-h844dp-mdpi")
class OrderedPostcardRetentionTest {
    @get:Rule val composeRule = createComposeRule()
    private val context: Context = ApplicationProvider.getApplicationContext()
    private lateinit var billing: LocalLabPostcardBilling
    private val gen = PlaceholderPostcardCoverGenerator()
    /** Stands in for viewModelScope: outlives any one composition. */
    private val vmScope = CoroutineScope(SupervisorJob() + Dispatchers.Main)

    /** Stands in for CreateViewModel.orderedPostcardState: one instance per draft, outside composition. */
    private class Retained(private val create: () -> OrderedPostcardState) {
        private var state: OrderedPostcardState? = null
        var created = 0
        fun get(): OrderedPostcardState = state ?: create().also { state = it; created++ }
    }

    @Before fun setUp() {
        context.getSharedPreferences(LocalLabPostcardBilling.PREFS_NAME, Context.MODE_PRIVATE).edit().clear().commit()
        billing = LocalLabPostcardBilling.create(context)
    }

    @After fun tearDown() { vmScope.cancel() }

    /** Drafting hops to Dispatchers.Default and back to Main: let the paused main looper run while waiting. */
    private fun settle(done: () -> Boolean) = composeRule.waitUntil(10_000) {
        org.robolectric.shadows.ShadowLooper.idleMainLooper(); done()
    }

    private fun photos() = List(3) { Bitmap.createBitmap(300, 200, Bitmap.Config.ARGB_8888).apply { eraseColor(android.graphics.Color.RED) } }

    private fun realCover(key: String = "k"): CoverVariant {
        val collage = Bitmap.createBitmap(360, 640, Bitmap.Config.ARGB_8888).apply { eraseColor(android.graphics.Color.BLUE) }
        return OwnCollageCover.variant(OwnCollageCover.fitOnFront(collage, android.graphics.Color.WHITE, 2048, 1366), key)
    }

    private fun attachContent(tester: StateRestorationTester, retained: Retained) = tester.setContent {
        val state = retained.get()
        HoldTheme {
            Column(Modifier.fillMaxSize()) {
                AttachStep(billing, state, onUnlock = {}, camera = { m -> Box(m.testTag("fake_camera")) })
            }
            if (state.sheetOpen) CoverPickerSheet(state, rememberCoroutineScope())
        }
    }

    private fun flowContent(tester: StateRestorationTester, retained: Retained) = tester.setContent {
        HoldTheme { OrderedPostcardFlow(retained.get(), billing, "mykola", onHome = {}) }
    }

    @Test fun rotationKeepsTabSheetPromptStyleDraftsAndPick() {
        val retained = Retained { OrderedPostcardState(gen, null, scope = vmScope) }
        val tester = StateRestorationTester(composeRule)
        attachContent(tester, retained)
        composeRule.onNodeWithTag("attach_mode_order").performClick()
        composeRule.onNodeWithTag("order_pick_cover").performClick()
        composeRule.onNodeWithTag("ordered_prompt").performTextReplacement("lighthouse at dawn")
        composeRule.onNodeWithTag("ordered_style_row").performScrollTo().performClick()
        composeRule.onNodeWithTag("ordered_style_LINOCUT").performClick()
        composeRule.onNodeWithTag("ordered_generate").performClick()
        settle { retained.get().variants.size == 4 && !retained.get().generating }
        val drafts = retained.get().variants
        composeRule.onNodeWithTag("ordered_option_${drafts[2].id}").performScrollTo().performClick()

        tester.emulateSavedInstanceStateRestore()

        val s = retained.get()
        assertEquals(1, retained.created)
        assertEquals(AttachMode.ORDER, s.attachMode)
        assertTrue(s.sheetOpen); assertFalse(s.readyTab)
        assertEquals("lighthouse at dawn", s.prompt); assertEquals(CoverArtStyle.LINOCUT, s.style)
        assertEquals(drafts.map { it.id }, s.variants.map { it.id })
        assertSame(drafts[0].preview, s.variants[0].preview) // same bitmaps, not regenerated
        assertSame(drafts[2], s.picked)
        composeRule.onNodeWithTag("ordered_sheet").assertExists()
        composeRule.onNodeWithTag("ordered_prompt").assertTextContains("lighthouse at dawn")
        composeRule.onNodeWithTag("ordered_style_row").assertTextContains("linocut")
        composeRule.onNodeWithTag("ordered_option_${drafts[2].id}").assertIsSelected()
        composeRule.onNodeWithTag("ordered_choose").assertExists()
    }

    @Test fun rotationKeepsTheReadyTab() {
        val retained = Retained { OrderedPostcardState(gen, null, scope = vmScope) }
        val tester = StateRestorationTester(composeRule)
        attachContent(tester, retained)
        composeRule.onNodeWithTag("attach_mode_order").performClick()
        composeRule.onNodeWithTag("order_pick_cover").performClick()
        composeRule.onNodeWithTag("ordered_tab_ready").performClick()
        tester.emulateSavedInstanceStateRestore()
        assertTrue(retained.get().readyTab)
        composeRule.onNodeWithTag("ordered_tab_ready").assertIsSelected()
    }

    @Test fun rotationKeepsCoverAddressReviewAndDone() {
        val retained = Retained { OrderedPostcardState(gen, null, scope = vmScope) }
        val cover = retained.get().catalog[1]
        retained.get().choose(cover)
        val tester = StateRestorationTester(composeRule)
        flowContent(tester, retained)
        composeRule.onNodeWithTag("ordered_preview").assertExists()
        tester.emulateSavedInstanceStateRestore()
        composeRule.onNodeWithTag("ordered_preview").assertExists()
        assertSame(cover, retained.get().chosen)

        composeRule.onNodeWithTag("ordered_next_address").performClick()
        composeRule.onNodeWithTag("ordered_addr_name").performTextReplacement("Olena")
        composeRule.onNodeWithTag("ordered_addr_street").performTextReplacement("Khreshchatyk 1")
        composeRule.onNodeWithTag("ordered_addr_postal").performTextReplacement("01001")
        composeRule.onNodeWithTag("ordered_addr_city").performTextReplacement("Kyiv")
        tester.emulateSavedInstanceStateRestore()
        composeRule.onNodeWithTag("ordered_address").assertExists()
        composeRule.onNodeWithTag("ordered_addr_name").assertTextContains("Olena")
        composeRule.onNodeWithTag("ordered_addr_city").assertTextContains("Kyiv")
        composeRule.onNodeWithTag("ordered_addr_country").performTextReplacement("UA")
        assertEquals(PostalAddress("Olena", "Khreshchatyk 1", "Kyiv", "01001", "UA"), retained.get().address)

        composeRule.onNodeWithTag("ordered_to_review").performClick()
        tester.emulateSavedInstanceStateRestore()
        composeRule.onNodeWithTag("ordered_review").assertExists()
        assertEquals(OrderedStage.REVIEW, retained.get().stage)

        composeRule.runOnIdle { runBlocking { retained.get().submit(billing) } }
        tester.emulateSavedInstanceStateRestore()
        composeRule.onNodeWithTag("ordered_done").assertExists()
        assertEquals(1, retained.created)
    }

    @Test fun draftingRunsInTheStateScopeSoRecreationCannotStrandIt() {
        val s = OrderedPostcardState(gen, null, scope = vmScope)
        s.prompt = "harbour"
        val composition = CoroutineScope(Job()).apply { cancel() } // a disposed composition's scope
        composeRule.runOnIdle { s.launchGenerate(composition) }
        settle { s.variants.size == 4 }
        assertFalse(s.generating)
    }

    @Test fun ownCollageTileShowsThePhotoFallbackThenTheRealRender() {
        val retained = Retained { OrderedPostcardState(gen, null, ownPhotos = ::photos, scope = vmScope) }
        val tester = StateRestorationTester(composeRule)
        attachContent(tester, retained)
        composeRule.runOnIdle { retained.get().attachMode = AttachMode.ORDER; retained.get().openSheet(); retained.get().selectTab(true) }
        composeRule.onNodeWithTag("ordered_own_collage").assertExists()
        composeRule.onNodeWithTag("ordered_cover_image_own-collage-3", useUnmergedTree = true).assertExists()

        val real = realCover()
        composeRule.runOnIdle { retained.get().offerOwnCollage(real, "k") }
        composeRule.onNodeWithTag("ordered_own_collage").assertExists()
        composeRule.onNodeWithTag("ordered_cover_image_${real.id}", useUnmergedTree = true).assertExists()
        composeRule.onNodeWithTag("ordered_cover_image_own-collage-3", useUnmergedTree = true).assertDoesNotExist()

        // Picked, then rotated: still the real collage, in the sheet and on the intro once chosen.
        composeRule.onNodeWithTag("ordered_own_collage").performClick()
        tester.emulateSavedInstanceStateRestore()
        assertSame(real, retained.get().picked)
        composeRule.onNodeWithTag("ordered_cover_image_${real.id}", useUnmergedTree = true).assertExists()
        composeRule.runOnIdle { retained.get().choose(); retained.get().active = false }
        composeRule.onNodeWithTag("order_intro").assertExists()
        composeRule.onNodeWithTag("ordered_cover_image_${real.id}", useUnmergedTree = true).assertExists()
    }

    @Test fun previewReviewAndDoneDrawTheRealCollage() {
        val real = realCover("p")
        val retained = Retained { OrderedPostcardState(gen, null, scope = vmScope).apply { offerOwnCollage(real, "p"); choose(real) } }
        val tester = StateRestorationTester(composeRule)
        flowContent(tester, retained)
        composeRule.onNodeWithTag("ordered_cover_image_${real.id}", useUnmergedTree = true).assertExists()
        composeRule.runOnIdle {
            retained.get().address = PostalAddress("A", "B 1", "Kyiv", "01001", "UA")
            retained.get().stage = OrderedStage.REVIEW
        }
        composeRule.onNodeWithTag("ordered_review").assertExists()
        composeRule.onNodeWithTag("ordered_cover_image_${real.id}", useUnmergedTree = true).assertExists()
        composeRule.runOnIdle { runBlocking { retained.get().submit(billing) } }
        composeRule.onNodeWithTag("ordered_done").assertExists()
        composeRule.onNodeWithTag("ordered_cover_image_${real.id}", useUnmergedTree = true).assertExists()
        assertSame(real.printSource, retained.get().result!!.bitmap) // the print is the real collage front
    }
}
