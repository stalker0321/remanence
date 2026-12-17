package dev.hryshyn.remanence.ui.capsule

import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.os.Looper
import android.view.Surface
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.shadows.ShadowMediaPlayer

/** The video square while the card shows its back. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class VideoSquareHiddenTest {

    private var media: MediaPlayer? = null
    private lateinit var player: MediaVideoPlayer

    @Before
    fun setUp() {
        ShadowMediaPlayer.setMediaInfoProvider { ShadowMediaPlayer.MediaInfo(30_000, 0) }
        ShadowMediaPlayer.setCreateListener { created, _ -> media = created }
        player = MediaVideoPlayer(VoiceSound(ByteArray(16)), CardSound(), still = false)
        player.attach(Surface(SurfaceTexture(0)))
    }

    @After
    fun tearDown() {
        player.release()
        ShadowMediaPlayer.resetStaticState()
    }

    private fun prepare() = shadowOf(Looper.getMainLooper()).idle()
    private val playing: Boolean get() = requireNotNull(media).isPlaying

    @Test
    fun silentLoopStopsOnTheBackAndResumesOnTheFront() {
        prepare()
        assertTrue(playing)
        player.setHidden(true)
        assertFalse(playing)
        player.setHidden(false)
        assertTrue(playing)
        assertFalse(player.sounding)
    }

    @Test
    fun soundingFilmIsPausedByTheFlipAndWaitsForAPress() {
        prepare()
        player.press()
        assertTrue(player.sounding)
        player.setHidden(true)
        assertFalse(playing)
        assertFalse(player.sounding)
        assertTrue(player.paused)
        player.setHidden(false)
        assertFalse(playing)
        assertTrue(player.paused)
        player.press()
        assertTrue(playing)
        assertTrue(player.sounding)
    }

    @Test
    fun filmThatFinishesPreparingBehindTheBackDoesNotStart() {
        player.setHidden(true)
        prepare()
        assertFalse(playing)
        player.setHidden(false)
        assertTrue(playing)
    }
}
