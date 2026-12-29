package dev.hryshyn.remanence.opened

import android.app.Application
import android.app.NotificationManager
import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.work.NetworkType
import androidx.work.testing.WorkManagerTestInitHelper
import androidx.work.WorkInfo
import androidx.work.WorkManager
import dev.hryshyn.remanence.MainActivity
import dev.hryshyn.remanence.core.data.network.HistoryFailure
import dev.hryshyn.remanence.core.data.network.HistoryResult
import dev.hryshyn.remanence.core.data.network.OpenedEvent
import dev.hryshyn.remanence.core.data.network.OpenedEventsPort
import dev.hryshyn.remanence.core.model.UserId
import dev.hryshyn.remanence.session.SessionBoundary
import dev.hryshyn.remanence.sync.AccountWorkCancellation
import dev.hryshyn.remanence.sync.AccountWorkIdentity
import dev.hryshyn.remanence.ui.history.formatHistoryDate
import java.time.Instant
import java.time.ZoneId
import java.util.Locale
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(AndroidJUnit4::class)
@Config(sdk = [35], application = Application::class)
class OpenedPostcardsTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val manager = context.getSystemService(NotificationManager::class.java)
    private val boundary = SessionBoundary()
    private var answer: () -> HistoryResult<List<OpenedEvent>> = { HistoryResult.Loaded(emptyList()) }
    private val feed = object : OpenedEventsPort {
        override suspend fun opened(owner: UserId, since: Instant?) = answer()
    }

    /** A new instance each time: what is remembered must come from the disk store. */
    private fun postcards() = OpenedPostcards(feed, OpenedSeenStore(context), boundary)
    private fun event(n: Int, handle: String? = "friend_$n") =
        OpenedEvent("20000000-0000-4000-8000-00000000000$n", handle, "2026-12-0${n}T10:00:00Z")
    private fun serve(vararg events: OpenedEvent) { answer = { HistoryResult.Loaded(events.toList()) } }

    /** What Home learns: the dot is there while this is not empty. */
    private suspend fun home(owner: String = A) = postcards().look(owner, inHistory = false)?.fresh
    private suspend fun history(owner: String = A) = postcards().look(owner, inHistory = true)?.fresh

    @Test fun theFirstLookIsSilentThenAnOpeningStaysNewUntilHistoryIsOpened() = runTest {
        serve(event(2), event(1))
        assertEquals(emptyList<OpenedEvent>(), home())
        serve(event(3), event(2), event(1))
        repeat(2) { assertEquals(listOf(event(3)), home()) }
        assertEquals("History highlights it once", listOf(event(3)), history())
        assertEquals(emptyList<OpenedEvent>(), home())
        assertEquals(emptyList<OpenedEvent>(), history())
    }

    @Test fun anEmptyFirstLookIsABaselineToo() = runTest {
        assertEquals(emptyList<OpenedEvent>(), home())
        serve(event(1))
        assertEquals(listOf(event(1)), home())
    }

    @Test fun anotherAccountAndANewSignInStartFromTheirOwnBaseline() = runTest {
        serve(event(1)); home()
        serve(event(3), event(2))
        assertEquals(emptyList<OpenedEvent>(), home(B))
        assertEquals("A was replaced, not mixed with B", emptyList<OpenedEvent>(), home())
        postcards().forget()
        serve(event(4), event(3))
        assertEquals(emptyList<OpenedEvent>(), home())
    }

    @Test fun failuresSayNothingAndMarkNothing() = runTest {
        home()
        for (reason in HistoryFailure.entries) {
            answer = { HistoryResult.Failed(reason) }
            assertNull(history())
        }
        answer = { error("broken") }
        assertNull(history())
        serve(event(1))
        assertEquals(listOf(event(1)), home())
    }

    @Test fun anAnswerThatOutlivedItsSessionIsDropped() = runTest {
        home()
        answer = { boundary.invalidate(); HistoryResult.Loaded(listOf(event(1))) }
        assertNull(history())
        serve(event(1))
        assertEquals("it was not marked as seen", listOf(event(1)), home())
    }

    @Test fun theTextNamesOnePersonOrCounts() {
        val r = context.resources
        assertEquals("@friend_1 opened your postcard", openedText(r, listOf(event(1))))
        assertEquals("your postcard was opened", openedText(r, listOf(event(1, handle = null))))
        assertEquals("your postcards were opened: 2", openedText(r, listOf(event(1), event(2))))
    }

    @Test @Config(sdk = [35], application = Application::class, qualifiers = "ru")
    fun theRussianTextGuessesNoGender() {
        assertEquals("вашу открытку открыли: @friend_1", openedText(context.resources, listOf(event(1))))
        assertEquals("ваши открытки открыли: 2", openedText(context.resources, listOf(event(1), event(2))))
    }

    @Test fun oneOpeningIsToldOnceWithTheNameAndTheTimeAndTheDotStays() = runTest {
        shadowOf(manager).setNotificationsEnabled(true)
        notifyNewlyOpened(context, postcards(), A) { false }
        assertEquals("the first look is only a baseline", 0, shadowOf(manager).size())
        serve(event(1))
        notifyNewlyOpened(context, postcards(), A) { false }
        val shown = shadowOf(manager).allNotifications.single()
        assertEquals("@friend_1 opened your postcard", shown.extras.getString("android.title"))
        assertEquals(formatHistoryDate(event(1).openedAt, Locale.US, ZoneId.systemDefault()), shown.extras.getCharSequence("android.text").toString())
        assertEquals(Instant.parse(event(1).openedAt).toEpochMilli(), shown.`when`)
        assertTrue("no reply or any other button", shown.actions.isNullOrEmpty())
        assertEquals(NotificationManager.IMPORTANCE_LOW, manager.getNotificationChannel(shown.channelId).importance)
        assertEquals(MainActivity::class.java.name, shadowOf(shown.contentIntent).savedIntent.component?.className)
        OpenedNotification.cancel(context)
        repeat(2) { notifyNewlyOpened(context, postcards(), A) { false } }
        assertEquals("only the first open, only once", 0, shadowOf(manager).size())
        assertEquals("the dot waits for History", listOf(event(1)), home())
    }

    @Test fun severalOpeningsShareOneNotificationThatNamesEach() = runTest {
        shadowOf(manager).setNotificationsEnabled(true)
        home()
        serve(event(2), event(1))
        notifyNewlyOpened(context, postcards(), A) { false }
        val shown = shadowOf(manager).allNotifications.single()
        assertEquals("your postcards were opened: 2", shown.extras.getString("android.title"))
        val lines = shown.extras.getCharSequenceArray("android.textLines")!!.map { it.toString() }
        assertEquals(2, lines.size)
        assertTrue(lines[0].contains("@friend_2") && lines[1].contains("@friend_1"))
        serve(event(3), event(2), event(1))
        notifyNewlyOpened(context, postcards(), A) { false }
        assertEquals("only the new one is told", "@friend_3 opened your postcard", shadowOf(manager).allNotifications.single().extras.getString("android.title"))
    }

    @Test fun whatHistoryShowedIsNeverToldLater() = runTest {
        shadowOf(manager).setNotificationsEnabled(true)
        home(); serve(event(1)); history()
        notifyNewlyOpened(context, postcards(), A) { false }
        assertEquals(0, shadowOf(manager).size())
    }

    @Test fun withNotificationsOffOrTheAppOpenTheDotStillTells() = runTest {
        shadowOf(manager).setNotificationsEnabled(true)
        home()
        serve(event(1))
        notifyNewlyOpened(context, postcards(), A) { true }
        shadowOf(manager).setNotificationsEnabled(false)
        notifyNewlyOpened(context, postcards(), A) { false }
        assertEquals(0, shadowOf(manager).size())
        assertEquals(listOf(event(1)), home())
        shadowOf(manager).setNotificationsEnabled(true)
        notifyNewlyOpened(context, postcards(), A) { false }
        assertEquals("nothing was marked as told meanwhile", 1, shadowOf(manager).size())
    }

    @Test fun theBackgroundLookIsOnePeriodicWorkThatEndsWithTheAccount() {
        WorkManagerTestInitHelper.initializeTestWorkManager(context)
        val work = WorkManager.getInstance(context)
        val a = AccountWorkIdentity.openedPostcards(UserId.parseRest(A)).uniqueName
        val b = AccountWorkIdentity.openedPostcards(UserId.parseRest(B)).uniqueName
        repeat(2) { OpenedPostcardsWorker.schedule(context, A) }
        OpenedPostcardsWorker.schedule(context, B)
        OpenedPostcardsWorker.schedule(context, "not an account")
        val planned = work.getWorkInfosForUniqueWork(a).get().single()
        assertEquals(WorkInfo.State.ENQUEUED, planned.state)
        assertEquals(NetworkType.CONNECTED, planned.constraints.requiredNetworkType)
        assertEquals(3 * 60 * 60 * 1000L, planned.periodicityInfo?.repeatIntervalMillis)
        runBlocking { AccountWorkCancellation(work).cancelForAccount(UserId.parseRest(A)) }
        assertTrue(work.getWorkInfosForUniqueWork(a).get().all { it.state == WorkInfo.State.CANCELLED })
        assertEquals(WorkInfo.State.ENQUEUED, work.getWorkInfosForUniqueWork(b).get().single().state)
    }

    private companion object {
        const val A = "10000000-0000-4000-8000-000000000001"
        const val B = "10000000-0000-4000-8000-000000000002"
    }
}
