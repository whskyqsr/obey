package app.obey.ui.chastity

import androidx.compose.ui.unit.sp
import android.content.Context
import android.graphics.BitmapFactory
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.outlined.LockClock
import app.obey.ui.common.ChoiceChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.unit.dp
import app.obey.api.ChastityAskInput
import app.obey.api.ChastityDecideInput
import app.obey.api.ChastityEvent
import app.obey.api.ChastityLock
import app.obey.api.ChastityLockInput
import app.obey.api.ChastityPhotoAskInput
import app.obey.api.ChastityTimeInput
import app.obey.api.ChastityView
import app.obey.api.ObeyApi
import app.obey.data.Session
import app.obey.data.SessionRepository
import app.obey.ui.common.BaseViewModel
import app.obey.ui.common.Load
import app.obey.ui.common.loadCatching
import app.obey.ui.common.parseInstant
import app.obey.ui.proof.shrinkPhoto
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import javax.inject.Inject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody

/** Locks for the dynamic: starting, locking up, time, asks and the sealed keybox photo. Every change reloads the view. */
@HiltViewModel
class ChastityViewModel @Inject constructor(
    private val api: ObeyApi,
    private val sessions: SessionRepository,
    @ApplicationContext private val context: Context,
) : BaseViewModel() {
    val session get() = sessions.session

    private val _state = MutableStateFlow<Load<ChastityView>>(Load.Loading)
    val state: StateFlow<Load<ChastityView>> = _state.asStateFlow()

    fun load() {
        val rel = session?.relationship ?: return
        if (!rel.features.chastity) return
        action { _state.value = loadCatching { api.chastity(rel.id) } }
    }

    private fun change(done: String? = null, block: suspend () -> Unit) = action {
        block()
        _state.value = loadCatching { api.chastity(sessions.requireRelationshipId()) }
        done?.let(::say)
    }

    fun start(input: ChastityLockInput, wearer: String, onDone: () -> Unit) = change("Asked $wearer to lock up") {
        api.startLock(sessions.requireRelationshipId(), input)
        onDone()
    }

    fun lockUp(l: ChastityLock, photo: Uri?, relock: Boolean) = change(if (relock) "Relocked" else "You're locked") {
        if (photo != null) {
            val jpeg = withContext(Dispatchers.Default) { shrinkPhoto(context, photo) }
            api.lockUpWithKeybox(l.id, jpeg.toRequestBody("image/jpeg".toMediaType()))
            context.cacheDir.resolve("proof").listFiles()?.forEach { it.delete() }
        } else api.lockUp(l.id)
    }

    fun end(l: ChastityLock, done: String? = null) = change(done) { api.endLock(l.id) }

    fun time(l: ChastityLock, minutes: Int, note: String) = change(if (minutes > 0) "Added ${fmtMinutes(minutes)}" else "Took off ${fmtMinutes(minutes)}") {
        api.lockTime(l.id, ChastityTimeInput(minutes, note.trim().ifEmpty { null }))
    }

    fun ask(l: ChastityLock, kind: String, minutes: Int?, note: String, keyholder: String) = change("Asked $keyholder") {
        api.chastityAsk(l.id, ChastityAskInput(kind, minutes, note.trim().ifEmpty { null }))
    }

    fun decide(e: ChastityEvent, approve: Boolean, minutes: Int? = null) = change { api.decideChastityAsk(e.id, ChastityDecideInput(approve, minutes)) }

    fun photoAsk(l: ChastityLock, withinMinutes: Int, wearer: String) = change("Asked $wearer") {
        api.chastityPhotoAsk(l.id, ChastityPhotoAskInput(Instant.now().plusSeconds(withinMinutes * 60L).toString(), ZoneId.systemDefault().id))
    }

    suspend fun keybox(l: ChastityLock): ImageBitmap? = runCatching {
        withContext(Dispatchers.IO) {
            val bytes = api.keybox(l.id).bytes()
            BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
        }
    }.getOrNull()
}

/** "2 days 4 hours", "3 hours 10 minutes", "12 minutes": the two largest units. */
fun fmtSpan(totalMinutes: Long): String {
    val m = totalMinutes.coerceAtLeast(0)
    val parts = listOf(m / 1440 to "day", (m % 1440) / 60 to "hour", m % 60 to "minute")
    val first = parts.indexOfFirst { it.first > 0 }
    if (first < 0) return "less than a minute"
    return parts.drop(first).take(2).filter { it.first > 0 }.joinToString(" ") { (n, u) -> "$n $u${if (n == 1L) "" else "s"}" }
}

fun fmtMinutes(minutes: Int) = fmtSpan(kotlin.math.abs(minutes).toLong())

/** Lock-time choices for a consequence or reward; null means it doesn't touch the lock. */
val LOCK_TIME_CHOICES = listOf(60, 180, 360, 720, 1440, 2880, 4320, 10080)

private val timeFmt = DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT)
internal fun zoned(iso: String) = parseInstant(iso).atZone(ZoneId.systemDefault())

/** "Sat, Oct 25 at 8:00 PM" */
fun fmtLockTime(iso: String) = zoned(iso).let { "${it.format(DateTimeFormatter.ofPattern("EEE, MMM d"))} at ${it.format(timeFmt)}" }
internal fun clock(iso: String) = zoned(iso).format(timeFmt)

/** The current time, ticking every half minute, for the countdowns. */
@Composable
internal fun rememberNow(): Long {
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(Unit) {
        while (true) {
            delay(30_000)
            now = System.currentTimeMillis()
        }
    }
    return now
}

private data class Lines(val big: String, val small: String)

private const val MIN = 60_000L

/** "3d 4h", "5h 20m", "12m": the big serif clock. */
fun fmtClock(ms: Long): String {
    val m = maxOf(0L, Math.round(ms / 60_000.0))
    val d = m / 1440
    val h = (m % 1440) / 60
    return when {
        d > 0 -> "${d}d ${h}h"
        h > 0 -> "${h}h ${m % 60}m"
        else -> "${m % 60}m"
    }
}

/** "Thu 1:00 AM" */
fun fmtWhen(iso: String) = zoned(iso).let { "${it.format(DateTimeFormatter.ofPattern("EEE"))} ${it.format(timeFmt)}" }

/** The big clock and the line under it: time left, or time locked so far when there's no end the viewer can see. */
private fun lockLines(l: ChastityLock, now: Long, wearer: String): Lines {
    val started = l.startedAt?.let { parseInstant(it).toEpochMilli() } ?: now
    if (l.status == "break" && l.breakEndsAt != null) {
        val left = parseInstant(l.breakEndsAt).toEpochMilli() - now
        return if (left > 0) Lines(fmtClock(left), "hygiene break · relock by ${clock(l.breakEndsAt)}")
        else Lines("Relock", "the break ended at ${clock(l.breakEndsAt)}")
    }
    if (l.endsAt != null) {
        return Lines(fmtClock(parseInstant(l.endsAt).toEpochMilli() - now), "until ${fmtWhen(l.endsAt)}" + if (l.hideTime) " · hidden from $wearer" else "")
    }
    return Lines(fmtClock(now - started), if (l.timeHidden) "locked so far · the time left is hidden" else "locked so far · until released")
}

@Composable
private fun LockClock(l: ChastityLock, wearer: String, page: Boolean) {
    val t = lockLines(l, rememberNow(), wearer)
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxWidth(), horizontalAlignment = if (page) Alignment.CenterHorizontally else Alignment.Start) {
        Text(t.big, style = MaterialTheme.typography.displayLarge.copy(fontSize = if (page) 88.sp else 44.sp, lineHeight = if (page) 92.sp else 48.sp), color = c.onSurface)
        Text(t.small, style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant, modifier = Modifier.padding(top = 8.dp))
    }
}

private enum class LockDialog { Add, Remove, Photo, Release, Keybox, AskRelease, AskBreak }

/** Round 3's lock line on Today: who's locked, until when, and the time as the row's value. */
@Composable
fun WarmLockRow(l: ChastityLock, session: Session, onOpen: () -> Unit) {
    val wearerName = session.nameOf(l.wearerId)
    val t = lockLines(l, rememberNow(), wearerName)
    val onBreak = l.status == "break"
    app.obey.ui.kit.ListRow(
        title = if (l.wearerId == session.userId) (if (onBreak) "You're on a hygiene break" else "You're locked") else "$wearerName is ${if (onBreak) "on a hygiene break" else "locked"}",
        sub = t.small,
        trailing = { Text(t.big, style = app.obey.ui.kit.KitType.panelTitle, color = MaterialTheme.colorScheme.onSurface) },
        onClick = onOpen,
    )
}

/** One line of a lock's history: what happened, and any reason given. */
fun eventText(e: ChastityEvent, wearer: String): Pair<String, String?> = when (e.kind) {
    "started" -> (e.minutes?.let { "Locked for ${fmtMinutes(it)}" } ?: "Locked") to null
    "time" -> (e.minutes?.let { "${if (it > 0) "+" else "−"}${fmtMinutes(it)}" } ?: "Time changed") to e.note
    "release_ask" -> "$wearer asked to be released${when (e.status) { "declined" -> ": not yet"; "approved" -> ": released"; else -> "" }}" to e.note
    "break" -> "Hygiene break, ${e.minutes} min${when (e.status) { "pending" -> " (asked)"; "declined" -> ": declined"; "overdue" -> ": not relocked in time"; else -> "" }}" to null
    "photo_ask" -> "Photo asked for" to null
    "relocked" -> (e.note?.let { "Relocked, ${it.lowercase()}" } ?: "Relocked") to null
    else -> (e.note ?: "Released") to null
}

/** For a consequence or reward: how much time it adds to or takes off their lock, or none. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun LockTimeField(label: String, value: Int?, onChange: (Int?) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(label, style = MaterialTheme.typography.titleSmall)
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ChoiceChip(selected = value == null, onClick = { onChange(null) }, label = { Text("None") })
            LOCK_TIME_CHOICES.forEach { m -> ChoiceChip(selected = value == m, onClick = { onChange(m) }, label = { Text(fmtMinutes(m)) }) }
        }
    }
}
