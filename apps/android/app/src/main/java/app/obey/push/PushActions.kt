package app.obey.push

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import app.obey.api.CompleteOccurrenceInput
import app.obey.api.DecideInput
import app.obey.api.ObeyApi
import app.obey.api.RescheduleInput
import app.obey.api.ReviewOccurrenceInput
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.components.SingletonComponent
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Buttons on a push (round 3, board 119), drawn by Android itself: the app adds only the words. Each one does its job
 * without opening the app, and the notification goes once it's done. One that needs more than a tap (proof, a reason
 * to send back) isn't offered: tapping the notification opens the app for those.
 *
 * - A reminder for a task one tap can finish: Done, More time (an hour, asked for if the dynamic wants asking).
 * - A task sent for approval: Approve, and Send back, which opens the task to say why.
 * - Heading home before curfew: I'm home.
 * - An ask for more time: Allow, Keep it.
 */
object PushActions {
    internal const val ACTION = "app.obey.PUSH_ACTION"
    internal const val EXTRA_DO = "do"
    internal const val EXTRA_ID = "id"
    internal const val EXTRA_TAG = "tag"
    internal const val EXTRA_NOTIF = "notif"

    /** What the buttons say in discreet mode: nothing a glance over a shoulder could read. */
    private val NEUTRAL = mapOf("done" to "Done", "more" to "Later", "approve" to "OK", "home" to "Done", "allow" to "Yes", "keep" to "No")

    /**
     * Adds the buttons this push offers. [open] is the notification's own tap, for a button that needs the app.
     * With app lock on there are none: a button would act without the lock. In [discreet] mode (a disguised icon) the
     * labels say nothing about what they do. Each button asks to unlock the phone first (Android 12+); older phones
     * can't, so there the button opens the app, which is behind the lock screen anyway.
     */
    fun add(context: Context, builder: NotificationCompat.Builder, data: Map<String, String>, tag: String?, id: Int, open: PendingIntent, discreet: Boolean, appLock: Boolean) {
        if (appLock) return
        val occ = data["occurrenceId"]
        fun plain(label: String, pending: PendingIntent) = builder.addAction(
            NotificationCompat.Action.Builder(0, label, pending).apply { if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) setAuthenticationRequired(true) }.build(),
        )
        fun button(words: String, what: String, target: String) {
            val label = if (discreet) NEUTRAL[what] ?: "Open" else words
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
                plain(label, open)
                return
            }
            val intent = Intent(context, PushActionReceiver::class.java).setAction(ACTION)
                .putExtra(EXTRA_DO, what)
                .putExtra(EXTRA_ID, target)
                .putExtra(EXTRA_TAG, tag)
                .putExtra(EXTRA_NOTIF, id)
            val code = "$what:$target".hashCode()
            plain(label, PendingIntent.getBroadcast(context, code, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
        }
        when (data["type"]) {
            "reminder" -> if (occ != null && data["quick"] == "1") {
                button("Done", "done", occ)
                button("More time", "more", occ)
            }
            "occurrence_submitted" -> if (occ != null) {
                button("Approve", "approve", occ)
                plain(if (discreet) "Open" else "Send back", open)
            }
            "curfew" -> if (occ != null && data["ask"] == "home") button("I'm home", "home", occ)
            "reschedule_requested" -> data["requestId"]?.let { r ->
                button("Allow", "allow", r)
                button("Keep it", "keep", r)
            }
        }
    }
}

@EntryPoint
@InstallIn(SingletonComponent::class)
interface PushActionEntryPoint {
    fun api(): ObeyApi
}

private val actionScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

/** Runs a push's button. If it doesn't go through, the notification stays, so a tap can still open the app. */
class PushActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != PushActions.ACTION) return
        val what = intent.getStringExtra(PushActions.EXTRA_DO) ?: return
        val target = intent.getStringExtra(PushActions.EXTRA_ID) ?: return
        val tag = intent.getStringExtra(PushActions.EXTRA_TAG)
        val id = intent.getIntExtra(PushActions.EXTRA_NOTIF, 0)
        val api = EntryPointAccessors.fromApplication(context.applicationContext, PushActionEntryPoint::class.java).api()
        val pending = goAsync()
        actionScope.launch {
            try {
                when (what) {
                    "done" -> api.complete(target, CompleteOccurrenceInput())
                    "more" -> api.reschedule(target, RescheduleInput(delayHours = 1))
                    "approve" -> api.review(target, ReviewOccurrenceInput(approve = true))
                    "home" -> api.homeForCurfew(target)
                    "allow" -> api.decideReschedule(target, DecideInput(approve = true))
                    "keep" -> api.decideReschedule(target, DecideInput(approve = false))
                }
                val manager = NotificationManagerCompat.from(context)
                if (tag != null) manager.cancel(tag, id) else manager.cancel(id)
                app.obey.widget.Widgets.refresh(context)
            } catch (_: Exception) {
                // Left showing: tapping it opens the app, which says what went wrong.
            } finally {
                pending.finish()
            }
        }
    }
}
