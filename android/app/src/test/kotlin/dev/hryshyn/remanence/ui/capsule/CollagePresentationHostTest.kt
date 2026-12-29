package dev.hryshyn.remanence.ui.capsule

import dev.hryshyn.remanence.ui.haptics.HapticCue
import dev.hryshyn.remanence.ui.haptics.RecordingHaptics
import android.graphics.Bitmap
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.click
import androidx.compose.ui.test.swipeLeft
import androidx.compose.ui.test.swipeRight
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.assertIsDisplayed
import dev.hryshyn.remanence.ui.capsule.music.StreamingService
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import dev.hryshyn.remanence.core.data.network.ArtworkFetchResult
import dev.hryshyn.remanence.core.data.network.ArtworkFetcher
import dev.hryshyn.remanence.core.model.CapsuleTrackSnapshotV1
import dev.hryshyn.remanence.core.model.GeneratorExpression
import dev.hryshyn.remanence.ui.collage.CollageRenderer
import dev.hryshyn.remanence.ui.collage.FontRegistry
import dev.hryshyn.remanence.ui.collage.StyleRegistry
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertTrue
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Robolectric Compose coverage for [CollagePresentationHost]: success paints
 * only the collage canvas (no v1 pager, no track card), every decode/prepare
 * failure shows the shared unsupported notice with no canvas, and the close
 * affordance releases the state and calls back.
 *
 * Environment note: rendered pixels are not asserted (Robolectric); the canvas
 * presence is pinned by the content/root tags and the deterministic math by
 * the collage package's pure tests.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class CollagePresentationHostTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Before
    fun preloadStampArt() {
        // The back reads its stamps off the main thread; have them parsed before it is first shown.
        PostcardStamps.art(ApplicationProvider.getApplicationContext<android.content.Context>().assets)
    }

    private val contentIds = listOf("p0", "p1", "p2")

    private fun okDecoder() = Ber1PhotoDecoder { Bitmap.createBitmap(4, 4, Bitmap.Config.ARGB_8888).asImageBitmap() }

    private fun snapshot() = CapsuleTrackSnapshotV1.parse(
        trackId = "be30e36b-1111-4111-8111-000000000001",
        title = "505",
        artistDisplay = "Arctic Monkeys",
        version = null,
        durationMs = 253000L,
    )

    private fun artwork() = GeneratorExpression.ArtworkRef(
        provider = "catalog-sample",
        url = "https://art.example.org/cover/ab12.webp",
        sha256 = ByteArray(32) { it.toByte() },
        mimeType = "image/webp",
        width = 4,
        height = 4,
    )

    private fun expressionV3(
        note: String? = null,
        noteRegion: GeneratorExpression.NoteRegion? = null,
        musicRegion: GeneratorExpression.MusicRegion? = null,
    ) = GeneratorExpression.ResolvedExpression(
        canvasVersion = 1,
        grammarId = "g-hold",
        grammarVersion = 3,
        branchId = "b-rows",
        input = GeneratorExpression.GeneratorInput(
            ownerId = "owner-1",
            epoch = 7L,
            photos = contentIds.mapIndexed { index, id ->
                GeneratorExpression.PhotoRef(
                    contentId = id, ordinal = index, widthPx = 1000, heightPx = 1000,
                    contentHash = ('a' + index).toString().repeat(64),
                )
            },
            note = note,
            music = null,
        ),
        placements = contentIds.mapIndexed { index, id ->
            GeneratorExpression.Placement(
                contentId = id, x = index * 120, y = 0, width = 120, height = 213,
                crop = GeneratorExpression.CropWindow(0, 0, 10000, 10000),
                maskId = null,
                contentRect = null,
            )
        },
        noteTreatment = "regular-region",
        diagnostics = emptyList(),
        fontVersion = FontRegistry.VERSION,
        paletteVersion = CollageRenderer.PALETTE_REGISTRY_VERSION,
        expressionContractVersion = GeneratorExpression.EXPRESSION_CONTRACT_V3,
        noteRegion = noteRegion,
        style = GeneratorExpression.StyleBinding(
            styleId = "press",
            styleVersion = "style-study-1",
            digest = requireNotNull(StyleRegistry.digest("press")),
        ),
        noteType = GeneratorExpression.TextType("StudySans", 16, 400, false, 18),
        musicRegion = musicRegion,
    )

    private fun loadedState(
        expression: GeneratorExpression.ResolvedExpression,
        note: String? = null,
        track: CapsuleTrackSnapshotV1? = null,
        decoder: Ber1PhotoDecoder = okDecoder(),
        artworkFetcher: ArtworkFetcher? = null,
        letter: String? = null,
        backStamp: dev.hryshyn.remanence.core.model.PostcardBackStamp? = null,
        selfAddressed: Boolean = false,
    ): CollagePresentationState {
        val state = CollagePresentationState(
            expression = expression,
            loadPhoto = { contentId -> contentId.toByteArray() },
            note = note,
            track = track,
            letter = letter,
            backStamp = backStamp,
            selfAddressed = selfAddressed,
            decoder = decoder,
            artworkFetcher = artworkFetcher,
        )
        runBlocking { state.load() }
        return state
    }

    @Test
    fun loadingStateRendersNothing() {
        val state = CollagePresentationState(
            expression = expressionV3(),
            loadPhoto = { it.toByteArray() },
            decoder = okDecoder(),
        )
        composeRule.setContent { CollagePresentationHost(state, "collage", onClose = {}) }
        composeRule.onNodeWithTag("collage_canvas").assertDoesNotExist()
        composeRule.onNodeWithTag("capsule_unsupported_notice").assertDoesNotExist()
    }

    @Test
    fun readyStatePaintsCanvasAndNoPagerOrTrackCard() {
        val state = loadedState(expressionV3())
        composeRule.setContent { CollagePresentationHost(state, "collage", onClose = {}) }
        composeRule.onNodeWithTag("collage_canvas").assertExists()
        composeRule.onNodeWithTag("capsule_page_0").assertDoesNotExist()
        composeRule.onNodeWithTag("capsule_underlayer").assertDoesNotExist()
        composeRule.onNodeWithTag("capsule_track_card").assertDoesNotExist()
        composeRule.onNodeWithTag("capsule_music_region").assertDoesNotExist()
        composeRule.onNodeWithTag("collage_music_play_cue", useUnmergedTree = true).assertDoesNotExist()
    }

    @Test
    fun photoOpensOriginalPagerAndCloseReturnsToSealedCanvas() {
        val state = loadedState(expressionV3())
        var validations = 0
        composeRule.setContent { CollagePresentationHost(state, "collage", onClose = {}, validateExport = { validations++ }) }
        composeRule.onNodeWithTag("capsule_photo_region_0").performClick()
        composeRule.onNodeWithTag("capsule_photo_dialog").assertIsDisplayed()
        composeRule.onNodeWithTag("capsule_photo_page_count").assertTextEquals("1 / 3")
        composeRule.onNodeWithTag("capsule_photo_pager").performTouchInput { swipeLeft() }
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("capsule_photo_page_count").assertTextEquals("2 / 3")
        assertTrue(validations >= 2)
        composeRule.onNodeWithTag("capsule_photo_close").performClick()
        composeRule.onNodeWithTag("capsule_photo_dialog").assertDoesNotExist()
        composeRule.onNodeWithTag("collage_canvas").assertExists()
        assertTrue(state.status is CollagePresentationState.Status.Ready)
    }

    @Test
    fun letterTurnsTheCardOverAndBack() {
        val front = "Hello, mum."
        val whole = "Hello, mum.\n\nThe rest of the letter."
        val expression = expressionV3(note = front, noteRegion = GeneratorExpression.NoteRegion(0, 400, 360, 200))
        val state = loadedState(expression, note = front, letter = whole)
        composeRule.setContent { CollagePresentationHost(state, "collage", onClose = {}) }
        composeRule.onNodeWithTag("capsule_letter_back").assertDoesNotExist()
        composeRule.onNodeWithTag("capsule_letter_mark").performClick()
        composeRule.onNodeWithTag("capsule_letter_text").assertTextEquals(whole)
        composeRule.onNodeWithTag("capsule_letter_mark").assertDoesNotExist()
        // The front stays composed under the back, so "save picture" still has it,
        // but TalkBack does not reach it there.
        composeRule.onNodeWithTag("collage_canvas", useUnmergedTree = true).assertExists()
        composeRule.onNodeWithTag("collage_canvas").assertDoesNotExist()
        // The flip lives in the chrome outside the card, never on its surface.
        composeRule.onNodeWithTag("capsule_flip").performClick()
        composeRule.onNodeWithTag("capsule_letter_back").assertDoesNotExist()
        composeRule.onNodeWithTag("capsule_letter_mark").assertExists()
    }

    @Test
    fun backFromTheLetterTurnsTheCardToItsFrontBeforeLeaving() {
        val front = "Hello, mum."
        val whole = "Hello, mum.\n\nThe rest of the letter."
        val expression = expressionV3(note = front, noteRegion = GeneratorExpression.NoteRegion(0, 400, 360, 200))
        val state = loadedState(expression, note = front, letter = whole)
        var left = 0
        var dispatcher: androidx.activity.OnBackPressedDispatcher? = null
        composeRule.setContent {
            dispatcher = androidx.activity.compose.LocalOnBackPressedDispatcherOwner.current!!.onBackPressedDispatcher
            // The route's own handler is registered first, like in the app.
            androidx.activity.compose.BackHandler { left++ }
            CollagePresentationHost(state, "collage", onClose = {})
        }
        composeRule.onNodeWithTag("capsule_letter_mark").performClick()
        composeRule.onNodeWithTag("capsule_letter_back").assertExists()
        composeRule.runOnIdle { dispatcher!!.onBackPressed() }
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("capsule_letter_back").assertDoesNotExist()
        composeRule.onNodeWithTag("capsule_letter_mark").assertExists()
        assertEquals(0, left)
        composeRule.runOnIdle { dispatcher!!.onBackPressed() }
        assertEquals(1, left)
    }

    @Test
    fun cardWithoutLetterStillFlipsToItsWhiteBackAndBackReturnsToTheFront() {
        val state = loadedState(expressionV3(note = "Hello, mum.", noteRegion = GeneratorExpression.NoteRegion(0, 400, 360, 200)),
            note = "Hello, mum.")
        var left = 0
        var dispatcher: androidx.activity.OnBackPressedDispatcher? = null
        composeRule.setContent {
            dispatcher = androidx.activity.compose.LocalOnBackPressedDispatcherOwner.current!!.onBackPressedDispatcher
            androidx.activity.compose.BackHandler { left++ }
            CollagePresentationHost(state, "collage", onClose = {})
        }
        composeRule.onNodeWithTag("capsule_card_back").assertDoesNotExist()
        composeRule.onNodeWithTag("capsule_flip").assertIsDisplayed().performClick()
        composeRule.onNodeWithTag("capsule_card_back").assertExists()
        // Composition A: no letter, a neutral stamp and the large Remanence mark (V4) under the metadata.
        composeRule.onNodeWithTag("capsule_letter_back").assertDoesNotExist()
        composeRule.onNodeWithTag("card_back_plate_remanence").assertExists()
        composeRule.onNodeWithTag("card_back_stamp").assertExists()
        composeRule.onNodeWithTag("collage_canvas", useUnmergedTree = true).assertExists()
        composeRule.onNodeWithTag("collage_canvas").assertDoesNotExist()
        composeRule.runOnIdle { dispatcher!!.onBackPressed() }
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("capsule_card_back").assertDoesNotExist()
        assertEquals(0, left)
        composeRule.runOnIdle { dispatcher!!.onBackPressed() }
        assertEquals(1, left)
    }

    @Test
    fun stampedBackShowsTheCityEngravingAndPlaceLine() {
        val stamp = dev.hryshyn.remanence.core.model.PostcardBackStamp(cityId = "rome", dateIso = "2026-06-13", variant = 1)
        val state = loadedState(expressionV3(), backStamp = stamp)
        composeRule.setContent { CollagePresentationHost(state, "collage", onClose = {}) }
        composeRule.onNodeWithTag("capsule_flip").performClick()
        composeRule.onNodeWithTag("card_back_plate_rome").assertExists()
        composeRule.onNodeWithTag("card_back_place", useUnmergedTree = true).assertTextEquals("Rome")
        composeRule.onNodeWithTag("card_back_date", useUnmergedTree = true).assertTextEquals("13.06.2026")
        // The reader cannot change the sender's stamp.
        composeRule.onNodeWithTag("card_back_postmark_tap").assertDoesNotExist()
        composeRule.onNodeWithTag("capsule_flip").performClick()
        composeRule.onNodeWithTag("capsule_card_back").assertDoesNotExist()
    }

    @Test
    fun theStampOfAnOpenedCardComesUpToBeLookedAt() {
        val stamp = dev.hryshyn.remanence.core.model.PostcardBackStamp(cityId = "rome", dateIso = "2026-06-13", variant = 1)
        val state = loadedState(expressionV3(), backStamp = stamp)
        val haptics = RecordingHaptics()
        var left = 0
        var dispatcher: androidx.activity.OnBackPressedDispatcher? = null
        composeRule.setContent {
            dispatcher = androidx.activity.compose.LocalOnBackPressedDispatcherOwner.current!!.onBackPressedDispatcher
            androidx.activity.compose.BackHandler { left++ }
            haptics.Provide { CollagePresentationHost(state, "collage", onClose = {}) }
        }
        fun up(there: Boolean) = composeRule.onNodeWithTag("card_back_stamp_close_up").run { if (there) assertExists() else assertDoesNotExist() }
        composeRule.onNodeWithTag("capsule_flip").performClick()
        up(false)
        composeRule.onNodeWithTag("card_back_stamp").performClick()
        up(true)
        // Another tap, anywhere on the card, puts it back.
        composeRule.onNodeWithTag("card_back_stamp_close_up").performTouchInput { click(Offset(20f, height - 20f)) }
        composeRule.waitForIdle()
        up(false)
        assertEquals(listOf(HapticCue.CardFlip, HapticCue.StampOut, HapticCue.StampBack), haptics.cues)

        // Back returns the stamp before it turns the card.
        composeRule.onNodeWithTag("card_back_stamp").performClick()
        composeRule.runOnIdle { dispatcher!!.onBackPressed() }
        composeRule.waitForIdle()
        up(false)
        composeRule.onNodeWithTag("capsule_card_back").assertExists()
        assertEquals(0, left)

        // Turning the card puts it away as well.
        composeRule.onNodeWithTag("card_back_stamp").performClick()
        composeRule.onNodeWithTag("capsule_flip").performClick()
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("capsule_flip").performClick()
        composeRule.waitForIdle()
        up(false)
    }

    @Test
    fun aHorizontalSwipeTurnsTheCardOverAndBack() {
        val state = loadedState(expressionV3())
        val haptics = RecordingHaptics()
        composeRule.setContent { haptics.Provide { CollagePresentationHost(state, "collage", onClose = {}) } }
        composeRule.onNodeWithTag("capsule_card_back").assertDoesNotExist()
        composeRule.onNodeWithTag("card_sides").performTouchInput { swipeLeft() }
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("capsule_card_back").assertExists()
        // One snap per turn, however many frames the finger moved.
        assertEquals(listOf(HapticCue.CardFlip), haptics.cues)
        composeRule.onNodeWithTag("card_sides").performTouchInput { swipeRight() }
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("capsule_card_back").assertDoesNotExist()
        composeRule.onNodeWithTag("capsule_flip").performClick()
        composeRule.waitForIdle()
        assertEquals(List(3) { HapticCue.CardFlip }, haptics.cues)
    }

    @Test
    fun cardToOneselfHasNoSenderLine() {
        val state = loadedState(expressionV3(), selfAddressed = true)
        composeRule.setContent { CollagePresentationHost(state, "collage", onClose = {}) }
        composeRule.onNodeWithTag("capsule_flip").performClick()
        composeRule.onNodeWithTag("capsule_card_back").assertExists()
        composeRule.onNodeWithTag("card_back_sender", useUnmergedTree = true).assertDoesNotExist()
        composeRule.onNodeWithText("FROM", useUnmergedTree = true).assertDoesNotExist()
    }

    @Test
    fun cardWithoutLetterHasNoTurnMark() {
        val expression = expressionV3(note = "Hello, mum.", noteRegion = GeneratorExpression.NoteRegion(0, 400, 360, 200))
        val state = loadedState(expression, note = "Hello, mum.")
        composeRule.setContent { CollagePresentationHost(state, "collage", onClose = {}) }
        composeRule.onNodeWithTag("collage_canvas").assertExists()
        composeRule.onNodeWithTag("capsule_letter_mark").assertDoesNotExist()
    }

    @Test
    fun closingPresentationDropsOriginalModalAndExpiredGrantCannotOpenOne() {
        var state by androidx.compose.runtime.mutableStateOf(loadedState(expressionV3()))
        var valid by androidx.compose.runtime.mutableStateOf(true)
        var closed = 0
        composeRule.setContent { CollagePresentationHost(state, "collage", onClose = { closed++ }, validateExport = { check(valid) }) }
        composeRule.onNodeWithTag("capsule_photo_region_0").performClick()
        composeRule.onNodeWithTag("capsule_photo_dialog").assertExists()
        composeRule.runOnIdle { state.close() }
        composeRule.onNodeWithTag("capsule_photo_dialog").assertDoesNotExist()
        composeRule.runOnIdle { state = loadedState(expressionV3()); valid = false }
        composeRule.onNodeWithTag("capsule_photo_region_0").performClick()
        composeRule.onNodeWithTag("capsule_photo_dialog").assertDoesNotExist()
        assertEquals(1, closed)
    }

    @Test
    fun musicReadyStatePaintsCanvasWithoutTrackCard() {
        val music = GeneratorExpression.MusicRegion(
            x = 0, y = 220, width = 360, height = 60,
            mode = "text",
            type = GeneratorExpression.TextType("StudySerif", 14, 400, true, 16),
            artwork = null,
        )
        val state = loadedState(expressionV3(musicRegion = music), track = snapshot())
        composeRule.setContent { CollagePresentationHost(state, "collage", onClose = {}) }
        composeRule.onNodeWithTag("collage_canvas").assertExists()
        composeRule.onNodeWithTag("capsule_track_card").assertDoesNotExist()
        composeRule.onNodeWithTag("collage_music_play_cue", useUnmergedTree = true).assertIsDisplayed()
        composeRule.onNodeWithTag("capsule_music_region").assertIsDisplayed()
    }

    @Test
    fun wholeMusicBandOpensServiceChoiceAndEachServiceGetsTheSealedTrackSearch() {
        val music = GeneratorExpression.MusicRegion(
            x = 0, y = 220, width = 360, height = 60, mode = "text",
            type = GeneratorExpression.TextType("StudySerif", 14, 400, true, 16), artwork = null,
        )
        val track = snapshot()
        val state = loadedState(expressionV3(musicRegion = music), track = track)
        val launched = mutableListOf<String>()
        composeRule.setContent {
            CollagePresentationHost(state, "collage", onClose = {}, openTrackUrl = { launched += it; true })
        }
        StreamingService.entries.forEach { service ->
            // Tap the far copy edge, outside the play icon: the entire sealed band is actionable.
            composeRule.onNodeWithTag("capsule_music_region").performTouchInput {
                click(Offset(width - 2f, height / 2f))
            }
            composeRule.onNodeWithTag("capsule_track_service_picker").assertIsDisplayed()
            val before = launched.size
            composeRule.onNodeWithTag(service.testTag).performClick()
            assertEquals(before + 1, launched.size)
            assertEquals(service.searchUrl(track.title, track.artistDisplay), launched.last())
            assertTrue(StreamingService.isAllowedUrl(launched.last()))
            composeRule.onNodeWithTag("capsule_track_service_picker").assertDoesNotExist()
        }
    }

    @Test
    fun dismissingServiceChoiceDoesNotLaunchAndFailedLaunchKeepsCapsuleOpen() {
        val music = GeneratorExpression.MusicRegion(
            x = 0, y = 220, width = 360, height = 60, mode = "text",
            type = GeneratorExpression.TextType("StudySerif", 14, 400, true, 16), artwork = null,
        )
        val state = loadedState(expressionV3(musicRegion = music), track = snapshot())
        var launches = 0
        composeRule.setContent {
            CollagePresentationHost(state, "collage", onClose = {}, openTrackUrl = { launches += 1; false })
        }
        composeRule.onNodeWithTag("capsule_music_region").performClick()
        composeRule.onNodeWithTag("capsule_track_service_picker_close").performClick()
        assertEquals(0, launches)
        composeRule.onNodeWithTag("capsule_music_region").performClick()
        composeRule.onNodeWithTag(StreamingService.SPOTIFY.testTag).performClick()
        composeRule.onNodeWithTag("capsule_track_no_browser").assertIsDisplayed()
        assertTrue(state.status is CollagePresentationState.Status.Ready)
        composeRule.runOnIdle { state.close() }
        composeRule.onNodeWithTag("capsule_track_no_browser").assertDoesNotExist()
        composeRule.onNodeWithTag("collage_canvas").assertDoesNotExist()
    }

    @Test
    fun decodeFailureOffersRetryAndNeverAnUpdate() {
        val state = loadedState(
            expressionV3(),
            decoder = Ber1PhotoDecoder { null },
        )
        var retries = 0
        composeRule.setContent { CollagePresentationHost(state, "collage", onClose = {}, onRetry = { retries++ }) }
        composeRule.onNodeWithTag("capsule_media_failed").assertExists()
        composeRule.onNodeWithTag("capsule_media_close").assertExists()
        composeRule.onNodeWithTag("capsule_unsupported_notice").assertDoesNotExist()
        composeRule.onNodeWithTag("capsule_unsupported_update").assertDoesNotExist()
        composeRule.onNodeWithTag("capsule_media_retry").performClick()
        assertEquals(1, retries)
        composeRule.onNodeWithTag("collage_canvas").assertDoesNotExist()
    }

    @Test
    fun prepareRejectionRendersNoticeAndReleasesPixels() {
        val music = GeneratorExpression.MusicRegion(
            x = 0, y = 220, width = 360, height = 60,
            mode = "text",
            type = GeneratorExpression.TextType("StudySans", 14, 400, false, 16),
            artwork = null,
        )
        // A sealed music region with no track snapshot is a prepare rejection.
        val state = loadedState(expressionV3(musicRegion = music))
        composeRule.setContent { CollagePresentationHost(state, "collage", onClose = {}) }
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("capsule_unsupported_notice").assertExists()
        composeRule.onNodeWithTag("collage_canvas").assertDoesNotExist()
        assertTrue("prepare rejection must release decoded pixels", state.bitmaps.isEmpty())
    }

    @Test
    fun thumbnailWithoutVerifiedCoverPaintsDegradedTextLayout() {
        val thumbnail = GeneratorExpression.MusicRegion(
            x = 0, y = 220, width = 360, height = 60,
            mode = "thumbnail",
            type = GeneratorExpression.TextType("StudySans", 14, 400, false, 16),
            artwork = artwork(),
        )
        val state = loadedState(expressionV3(musicRegion = thumbnail), track = snapshot())
        composeRule.setContent { CollagePresentationHost(state, "collage", onClose = {}) }
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("collage_canvas").assertExists()
        composeRule.onNodeWithTag("capsule_unsupported_notice").assertDoesNotExist()
        composeRule.onNodeWithTag("capsule_track_card").assertDoesNotExist()
    }

    @Test
    fun verifiedArtworkPaintsCanvas() {
        val thumbnail = GeneratorExpression.MusicRegion(
            x = 0, y = 220, width = 360, height = 60,
            mode = "thumbnail",
            type = GeneratorExpression.TextType("StudySans", 14, 400, false, 16),
            artwork = artwork(),
        )
        val state = loadedState(
            expressionV3(musicRegion = thumbnail),
            track = snapshot(),
            artworkFetcher = ArtworkFetcher { ArtworkFetchResult.Verified(ByteArray(4)) },
        )
        composeRule.setContent { CollagePresentationHost(state, "collage", onClose = {}) }
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("collage_canvas", useUnmergedTree = true).assertExists()
        composeRule.onNodeWithTag("collage_canvas_content", useUnmergedTree = true).assertExists()
        composeRule.onNodeWithTag("capsule_unsupported_notice").assertDoesNotExist()
    }

    @Test
    fun noteMismatchRendersNoticeAndReleasesPixels() {
        val expression = expressionV3(
            note = "sealed",
            noteRegion = GeneratorExpression.NoteRegion(0, 400, 360, 200),
        )
        val state = loadedState(expression, note = "different")
        composeRule.setContent { CollagePresentationHost(state, "collage", onClose = {}) }
        composeRule.waitForIdle()
        composeRule.onNodeWithTag("capsule_unsupported_notice").assertExists()
        composeRule.onNodeWithTag("collage_canvas").assertDoesNotExist()
        assertTrue(state.bitmaps.isEmpty())
    }

    @Test
    fun closeButtonInvokesCallbackAndReleases() {
        val state = loadedState(expressionV3())
        var closed = false
        composeRule.setContent { CollagePresentationHost(state, "collage", onClose = { closed = true }) }
        composeRule.onNodeWithTag("capsule_collage_close").performClick()
        assertTrue("close callback must fire", closed)
        assertTrue("bitmaps must be released", state.bitmaps.isEmpty())
        assertTrue(state.status === CollagePresentationState.Status.Loading)
    }
}
