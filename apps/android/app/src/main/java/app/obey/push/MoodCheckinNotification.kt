package app.obey.push

import android.Manifest
import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import app.obey.MainActivity
import app.obey.R
import app.obey.api.MoodCheckinInput
import app.obey.api.ObeyApi
import app.obey.data.AppIcons
import dagger.hilt.EntryPoint
import dagger.hilt.InstallIn
import dagger.hilt.android.EntryPointAccessors
import dagger.hilt.components.SingletonComponent
import java.time.ZoneId
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * The mood check-in reminder (mockups redesign-2026-12c/mood-energy, board B), drawn in Android's own style: the app
 * sets only the icon, the words and the buttons. Low / Okay / Good answers the mood; when energy is asked too, the same
 * notification then asks "And your energy?" with Drained / Okay / Energized, and the answer goes without opening the app.
 * Tapping the notification itself opens Today in its own dynamic, where all five of each and a word for the partner are.
 */
object MoodCheckinNotification {
    /** The three quick answers, on the 1 to 5 scale the app uses. */
    private val MOODS = listOf("Low" to 1, "Okay" to 3, "Good" to 4)
    private val ENERGIES = listOf("Drained" to 1, "Okay" to 3, "Energized" to 5)
    private val MOOD_WORDS = listOf("Low", "Meh", "Okay", "Good", "Great")

    internal const val ACTION = "app.obey.MOOD_ANSWER"
    internal const val EXTRA_REL = "rel"
    internal const val EXTRA_SLOT = "slot"
    internal const val EXTRA_ASK_ENERGY = "askEnergy"
    internal const val EXTRA_MOOD = "mood"
    internal const val EXTRA_ENERGY = "energy"
    internal const val EXTRA_BODY = "body"
    internal const val EXTRA_CLOSES = "closesAt"

    private fun tag(rel: String) = "mood-checkin:$rel"
    private const val ID = 7

    /** Step one, from the push: how are you feeling? */
    fun show(context: Context, data: Map<String, String>, icons: AppIcons) {
        val rel = data["relationshipId"] ?: return
        val closesAt = data["closesAt"]?.let { runCatching { java.time.Instant.parse(it).toEpochMilli() }.getOrNull() } ?: 0L
        post(context, icons, rel, data["slot"], data["energy"] == "1", mood = null, body = data["body"] ?: "Check-in", closesAt = closesAt)
    }

    @SuppressLint("MissingPermission") // checked just below for API 33+
    /** [closesAt] (epoch ms, 0 when unknown): the check-in closes then, and the reminder goes with it. */
    internal fun post(context: Context, icons: AppIcons, rel: String, slot: String?, askEnergy: Boolean, mood: Int?, body: String, closesAt: Long = 0L) {
        val left = closesAt - System.currentTimeMillis()
        if (closesAt > 0 && left <= 0) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return
        val open = Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(PendingNav.EXTRA, PendingNav.LINK + "/?rel=" + java.net.URLEncoder.encode(rel, "UTF-8"))
        val tap = PendingIntent.getActivity(context, tag(rel).hashCode(), open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val energyStep = mood != null
        val builder = NotificationCompat.Builder(context, context.getString(R.string.notification_channel_default))
            .setSmallIcon(icons.current().notification)
            .setContentTitle(if (energyStep) "And your energy?" else "How are you feeling?")
            .setContentText(if (energyStep) "Mood: ${MOOD_WORDS[mood!! - 1]}" else body)
            .setContentIntent(tap)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .apply { if (left > 0 && closesAt > 0) setTimeoutAfter(left) }
        val choices = if (energyStep) ENERGIES else MOODS
        choices.forEachIndexed { i, (label, value) ->
            val answer = Intent(context, MoodAnswerReceiver::class.java).setAction(ACTION)
                .putExtra(EXTRA_REL, rel)
                .putExtra(EXTRA_SLOT, slot)
                .putExtra(EXTRA_ASK_ENERGY, askEnergy)
                .putExtra(EXTRA_BODY, body)
                .putExtra(EXTRA_CLOSES, closesAt)
                .putExtra(EXTRA_MOOD, if (energyStep) mood!! else value)
                .apply { if (energyStep) putExtra(EXTRA_ENERGY, value) }
            val code = (tag(rel) + (if (energyStep) "e" else "m") + i).hashCode()
            val pending = PendingIntent.getBroadcast(context, code, answer, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            builder.addAction(0, label, pending)
        }
        NotificationManagerCompat.from(context).notify(tag(rel), ID, builder.build())
    }

    internal fun cancel(context: Context, rel: String) = NotificationManagerCompat.from(context).cancel(tag(rel), ID)
}

@EntryPoint
@InstallIn(SingletonComponent::class)
interface MoodEntryPoint {
    fun api(): ObeyApi
    fun icons(): AppIcons
}

private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

/** A button on the reminder: asks for energy next, or sends the answer. */
class MoodAnswerReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != MoodCheckinNotification.ACTION) return
        val rel = intent.getStringExtra(MoodCheckinNotification.EXTRA_REL) ?: return
        val slot = intent.getStringExtra(MoodCheckinNotification.EXTRA_SLOT)
        val askEnergy = intent.getBooleanExtra(MoodCheckinNotification.EXTRA_ASK_ENERGY, false)
        val mood = intent.getIntExtra(MoodCheckinNotification.EXTRA_MOOD, 0).takeIf { it in 1..5 } ?: return
        val energy = intent.getIntExtra(MoodCheckinNotification.EXTRA_ENERGY, 0).takeIf { it in 1..5 }
        val body = intent.getStringExtra(MoodCheckinNotification.EXTRA_BODY) ?: "Check-in"
        val closesAt = intent.getLongExtra(MoodCheckinNotification.EXTRA_CLOSES, 0L)
        val deps = EntryPointAccessors.fromApplication(context.applicationContext, MoodEntryPoint::class.java)
        if (askEnergy && energy == null) {
            MoodCheckinNotification.post(context, deps.icons(), rel, slot, askEnergy = true, mood = mood, body = body, closesAt = closesAt)
            return
        }
        MoodCheckinNotification.cancel(context, rel)
        val pending = goAsync()
        scope.launch {
            try {
                deps.api().answerMood(rel, MoodCheckinInput(mood = mood, energy = energy, slot = slot, timezone = ZoneId.systemDefault().id))
            } catch (_: Exception) {
                // Didn't go: the reminder comes back, so a tap on it can answer in the app.
                MoodCheckinNotification.post(context, deps.icons(), rel, slot, askEnergy, mood = null, body = body, closesAt = closesAt)
            } finally {
                pending.finish()
            }
        }
    }
}
