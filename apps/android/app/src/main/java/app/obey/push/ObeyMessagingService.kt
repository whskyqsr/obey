package app.obey.push

import kotlinx.coroutines.flow.first
import android.Manifest
import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import app.obey.MainActivity
import app.obey.R
import app.obey.data.AppIcons
import app.obey.data.SettingsStore
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import dagger.hilt.android.AndroidEntryPoint
import javax.inject.Inject
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/**
 * FCM entry point. Only receives anything once google-services.json is in place.
 * Notification text should be discreet by default (PLAN.md section 2, item 12); the server decides the copy.
 */
@AndroidEntryPoint
class ObeyMessagingService : FirebaseMessagingService() {
    @Inject lateinit var registrar: DeviceRegistrar
    @Inject lateinit var appIcons: AppIcons
    @Inject lateinit var settings: SettingsStore
    @Inject lateinit var location: app.obey.location.LocationWatcher
    @Inject lateinit var auth: app.obey.auth.AuthManager

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    override fun onNewToken(token: String) {
        scope.launch { registrar.register(token) }
    }

    @SuppressLint("MissingPermission") // checked just below for API 33+
    override fun onMessageReceived(message: RemoteMessage) {
        // Signed out: whatever was still queued for the old account isn't shown.
        if (!auth.hasFirebaseUser) return
        scope.launch { settings.markPushReceived() }
        // A new or changed task may name a place, or a pause may have ended; geofences follow the server.
        scope.launch { location.sync() }
        // Something changed for this dynamic (a task, a review, a request): the widgets catch up.
        app.obey.widget.Widgets.refresh(this)
        // Always the launcher name, so a discreet icon isn't given away by an "Obey" title.
        val title = appIcons.currentLabel()
        // Same for the status-bar icon: the Fealty mark, or the disguise's own glyph.
        val smallIcon = appIcons.current().notification
        val body = message.notification?.body ?: message.data["body"] ?: "You have an update"
        // A dynamic that ended asks nothing of anyone any more, so what it sent earlier goes.
        if (message.data["type"] == "relationship_ended") NotificationManagerCompat.from(this).cancelAll()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return

        // The API links every push to what it's about (the task that was done, the plan that was added), as a web path.
        // A mood check-in asks with its own buttons and answers without opening the app.
        if (message.data["type"] == "mood_checkin") return MoodCheckinNotification.show(this, message.data, appIcons)

        val url = message.data["url"]
        // Single top: an app already open takes the link in onNewIntent. Clear top alone rebuilt the activity, and the
        // old one, still closing, took the link and left the new one on Today.
        val intent = Intent(this, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
        url?.let { intent.putExtra(PendingNav.EXTRA, PendingNav.LINK + it) }
        // One per link, so an older notification still opens its own task or plan.
        val code = url?.hashCode() ?: 0
        val pending = PendingIntent.getActivity(this, code, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        // A safe call gets its own urgent channel and stays out of the group, so it can't sit unnoticed in a bundle.
        val urgent = message.data["urgent"] == "1"
        val quiet = !urgent && message.data["quiet"] == "1"
        val channel = getString(
            when {
                urgent -> R.string.notification_channel_urgent
                quiet -> R.string.notification_channel_quiet
                else -> R.string.notification_channel_default
            },
        )
        // Pushes about the same thing (one plan, rule changes, location) share a tag: the newest replaces the last one,
        // and doesn't buzz again while that one is still showing.
        val tag = message.data["tag"]
        val notifId = if (tag != null) TAGGED_ID else message.messageId?.hashCode() ?: 0
        val notification = NotificationCompat.Builder(this, channel)
            .setSilent(quiet)
            .setSmallIcon(smallIcon)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setContentIntent(pending)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setOnlyAlertOnce(tag != null)
            .apply {
                if (urgent) {
                    setPriority(NotificationCompat.PRIORITY_HIGH)
                    setCategory(NotificationCompat.CATEGORY_ALARM)
                } else {
                    setGroup(GROUP)
                    setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
                }
                // Round 3 (board 119): buttons that do the job without opening the app, while the preview is on.
                app.obey.ui.theme.Design.load(this@ObeyMessagingService)
                if (app.obey.ui.theme.Design.warm) {
                    val locked = runCatching { kotlinx.coroutines.runBlocking { settings.appLock.first() } }.getOrDefault(true)
                    val discreet = appIcons.current() != app.obey.data.AppIcon.Default
                    PushActions.add(this@ObeyMessagingService, this, message.data, tag, notifId, pending, discreet, locked)
                }
            }
            .build()
        val manager = NotificationManagerCompat.from(this)
        if (tag != null) manager.notify(tag, notifId, notification) else manager.notify(notifId, notification)
        if (!urgent) {
            // Everything else is bundled under one summary once there are two or more. Tapping the bundle without
            // opening it up fires the summary, so it opens what the newest one is about rather than plain Today.
            val summary = NotificationCompat.Builder(this, getString(R.string.notification_channel_default))
                .setSmallIcon(smallIcon)
                .setContentTitle(title)
                .setAutoCancel(true)
                .setContentIntent(pending)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setGroup(GROUP)
                .setGroupSummary(true)
                .setGroupAlertBehavior(NotificationCompat.GROUP_ALERT_CHILDREN)
                .setSilent(true)
                .build()
            manager.notify(SUMMARY_ID, summary)
        }
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    private companion object {
        const val GROUP = "fealty"
        const val SUMMARY_ID = Int.MIN_VALUE
        // Tagged notifications are told apart by their tag; the id only has to be the same each time.
        const val TAGGED_ID = 1
    }
}
