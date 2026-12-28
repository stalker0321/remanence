package dev.hryshyn.remanence.opened

import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationChannelCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequest
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import dev.hryshyn.remanence.MainActivity
import dev.hryshyn.remanence.R
import dev.hryshyn.remanence.RemanenceApplication
import dev.hryshyn.remanence.core.data.network.OpenedEvent
import dev.hryshyn.remanence.core.model.UserId
import dev.hryshyn.remanence.sync.AccountWorkIdentity
import dev.hryshyn.remanence.sync.runWithRestoredSession
import java.util.concurrent.TimeUnit

/** The quiet "your postcard was opened" notification. The app never asks for the permission. */
internal object OpenedNotification {
    const val CHANNEL = "postcard_opened"
    const val ID = 1

    /** False when notifications are off for the app or for this one kind. */
    fun allowed(context: Context): Boolean {
        val manager = NotificationManagerCompat.from(context)
        return manager.areNotificationsEnabled() &&
            manager.getNotificationChannelCompat(CHANNEL)?.importance != NotificationManagerCompat.IMPORTANCE_NONE
    }

    @SuppressLint("MissingPermission") // Callers check allowed(); a permission withdrawn since then only throws here.
    fun show(context: Context, events: List<OpenedEvent>) {
        // Below Android 13 a background process does not carry the language chosen in the app.
        val resources = ContextCompat.getContextForLanguage(context).resources
        val manager = NotificationManagerCompat.from(context)
        manager.createNotificationChannel(
            NotificationChannelCompat.Builder(CHANNEL, NotificationManagerCompat.IMPORTANCE_LOW)
                .setName(resources.getString(R.string.opened_channel_name)).build(),
        )
        // The launcher's own intent: it brings the running app back as it was, or starts it.
        val open = Intent(context, MainActivity::class.java).setAction(Intent.ACTION_MAIN)
            .addCategory(Intent.CATEGORY_LAUNCHER).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val notification = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_notification_postcard)
            .setContentTitle(openedText(resources, events))
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE))
            .setAutoCancel(true)
            .build()
        try {
            manager.notify(ID, notification)
        } catch (_: SecurityException) {
        }
    }

    fun cancel(context: Context) = NotificationManagerCompat.from(context).cancel(ID)
}

/** One background look. Nothing is marked as told unless a notification can say it now; Home says it otherwise. */
internal suspend fun notifyNewlyOpened(
    context: Context,
    postcards: OpenedPostcards,
    ownerUserId: String,
    appOnScreen: () -> Boolean,
) {
    val fresh = postcards.takeNew(ownerUserId) { OpenedNotification.allowed(context) && !appOnScreen() }
    if (fresh.isNotEmpty()) OpenedNotification.show(context, fresh)
}

/** Looks every few hours whether sent postcards were opened. No push service is involved. */
class OpenedPostcardsWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result {
        val owner = runCatching { UserId.parseRest(inputData.getString(INPUT_OWNER).orEmpty()) }.getOrNull() ?: return Result.failure()
        val container = (applicationContext as? RemanenceApplication)?.container ?: return Result.failure()
        // With notifications off, or the app open, Home does the telling: no request at all.
        if (!OpenedNotification.allowed(applicationContext) || appOnScreen()) return Result.success()
        return runWithRestoredSession(owner, container.sessionOwnerCoordinator, onSessionOwnerRejected = {
            // A periodic work outlives its failures: signed out for good, it stops itself. The next sign-in plans it again.
            WorkManager.getInstance(applicationContext).cancelUniqueWork(AccountWorkIdentity.openedPostcards(owner).uniqueName)
        }) {
            notifyNewlyOpened(applicationContext, container.openedPostcards, owner.toRestString(), ::appOnScreen)
            Result.success()
        }
    }

    private fun appOnScreen(): Boolean = ActivityManager.RunningAppProcessInfo()
        .also(ActivityManager::getMyMemoryState).importance <= ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND

    companion object {
        private const val INPUT_OWNER = "owner_user_id"
        private const val PERIOD_HOURS = 3L

        internal fun request(owner: UserId): PeriodicWorkRequest =
            PeriodicWorkRequestBuilder<OpenedPostcardsWorker>(PERIOD_HOURS, TimeUnit.HOURS)
                // Planned while the app is open, where Home has just looked.
                .setInitialDelay(PERIOD_HOURS, TimeUnit.HOURS)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.MINUTES)
                .setInputData(workDataOf(INPUT_OWNER to owner.toRestString()))
                .apply { AccountWorkIdentity.openedPostcards(owner).tags.forEach(::addTag) }
                .build()

        /** Best effort and safe to repeat: work already planned for this account is kept. */
        fun schedule(context: Context, ownerUserId: String) {
            runCatching {
                val owner = UserId.parseRest(ownerUserId)
                WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                    AccountWorkIdentity.openedPostcards(owner).uniqueName, ExistingPeriodicWorkPolicy.KEEP, request(owner))
            }
        }
    }
}
