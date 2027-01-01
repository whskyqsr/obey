package app.obey.ui.roles

import android.widget.Toast
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Pause
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.obey.api.DynamicPause
import app.obey.api.ObeyApi
import app.obey.api.Role
import app.obey.data.Session
import app.obey.data.SessionRepository
import app.obey.ui.common.BaseViewModel
import dagger.hilt.android.lifecycle.HiltViewModel
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import javax.inject.Inject

/** Pausing the whole dynamic, answering an ask to, and resuming. Tasks come and go, so the session reloads after each. */
@HiltViewModel
class PauseViewModel @Inject constructor(private val api: ObeyApi, private val sessions: SessionRepository) : BaseViewModel() {
    fun start(reason: String? = null, onDone: () -> Unit) = action {
        api.startPause(sessions.requireRelationshipId(), reason?.trim()?.takeIf { it.isNotEmpty() }?.let { mapOf("reason" to it) } ?: emptyMap())
        sessions.refresh()
        onDone()
    }

    fun accept(onDone: () -> Unit) = action {
        api.acceptPause(sessions.requireRelationshipId())
        sessions.refresh()
        onDone()
    }

    fun end(onDone: () -> Unit) = action {
        api.endPause(sessions.requireRelationshipId())
        sessions.refresh()
        onDone()
    }
}

@Composable
private fun PauseMessages(vm: PauseViewModel) {
    val message by vm.message.collectAsStateWithLifecycle()
    val context = LocalContext.current
    LaunchedEffect(message) {
        message?.let {
            Toast.makeText(context, it, Toast.LENGTH_SHORT).show()
            vm.messageShown()
        }
    }
}

/** "Mon, Nov 30" */
fun formatPauseStart(iso: String): String =
    runCatching { Instant.parse(iso).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("EEE, MMM d")) }.getOrDefault(iso)

/** Who answers a submissive's ask: the one Dominant by name, or "a Dominant". */
internal fun answerer(session: Session): String {
    val doms = session.partners.filter { it.role == Role.Dominant || it.role == Role.Switch }
    return doms.singleOrNull()?.displayName ?: "a Dominant"
}

internal fun stops(session: Session) =
    "Tasks, rituals, check-ins and curfews stop until ${if (session.solo) "you resume" else "one of you resumes"}. Nothing due meanwhile counts as missed."

/** The Dynamic page's line for pausing: headline and supporting text. */
fun pauseRow(session: Session, pause: DynamicPause?): Pair<String, String?> = when {
    pause == null -> "Pause the dynamic" to null
    pause.active -> "Paused" to "Since ${formatPauseStart(pause.startedAt ?: pause.createdAt)}"
    pause.requestedBy == session.userId -> "Pause asked for" to "Waiting for an answer"
    else -> "Pause asked for" to "${pause.requestedBy?.let(session::nameOf) ?: "Someone"} asked; answer on Today"
}

/** Pausing (a Dominant, or someone on their own) or asking to (a submissive). */
@Composable
fun PauseDialog(session: Session, onDismiss: () -> Unit, onChanged: () -> Unit = {}, vm: PauseViewModel = hiltViewModel()) {
    val busy by vm.busy.collectAsStateWithLifecycle()
    PauseMessages(vm)
    val direct = session.canManage
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (direct) "Pause the dynamic?" else "Ask to pause the dynamic?") },
        text = { Text(if (direct) stops(session) else "${answerer(session).replaceFirstChar { it.uppercase() }} has to agree first. ${stops(session)}") },
        confirmButton = { TextButton(enabled = !busy, onClick = { vm.start { onDismiss(); onChanged() } }) { Text(if (direct) "Pause" else "Ask") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

/** Resuming a pause that's on, or taking back your ask. */
@Composable
fun EndPauseDialog(session: Session, pause: DynamicPause, onDismiss: () -> Unit, onChanged: () -> Unit = {}, vm: PauseViewModel = hiltViewModel(), messages: Boolean = true) {
    val busy by vm.busy.collectAsStateWithLifecycle()
    if (messages) PauseMessages(vm)
    val others = session.partners
    val told = when {
        session.solo || others.isEmpty() -> ""
        others.size == 1 -> " ${others[0].displayName} gets a notification."
        else -> " Everyone gets a notification."
    }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (pause.active) "Resume the dynamic?" else "Take back your request?") },
        text = { Text(if (pause.active) "Tasks pick up from now.$told" else "${answerer(session).replaceFirstChar { it.uppercase() }} won't be asked any more.") },
        confirmButton = { TextButton(enabled = !busy, onClick = { vm.end { onDismiss(); onChanged() } }) { Text(if (pause.active) "Resume" else "Take back") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text(if (pause.active) "Keep paused" else "Keep asking") } },
    )
}

/** On Today: the dynamic is paused, with the way to resume; an ask to answer; or your ask, waiting. */
@Composable
fun PauseCard(session: Session, onChanged: () -> Unit, vm: PauseViewModel = hiltViewModel()) {
    WarmPauseCard(session, onChanged, vm)
}

/** Round 3 (board 108): a dark card on Today while paused, with the reason and Resume; a Dominant's ask to answer. */
@Composable
private fun WarmPauseCard(session: Session, onChanged: () -> Unit, vm: PauseViewModel) {
    val pause = session.relationship?.pause ?: return
    if (session.readOnly) return
    val busy by vm.busy.collectAsStateWithLifecycle()
    PauseMessages(vm)
    var ending by remember { mutableStateOf(false) }
    val mine = pause.requestedBy == session.userId
    val c = MaterialTheme.colorScheme
    val shape = MaterialTheme.shapes.large
    if (!pause.active && !mine) {
        if (!session.canManage) return
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 4.dp).clip(shape).background(c.surfaceContainerLowest)
                .border(1.dp, c.outlineVariant, shape).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Column {
                Text("${pause.requestedBy?.let(session::nameOf) ?: "Someone"} asked to pause the dynamic", style = app.obey.ui.kit.KitType.row)
                pause.reason?.let { Text("“$it”", style = app.obey.ui.kit.KitType.rowSub, color = c.outline) }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                app.obey.ui.kit.RowButton("Pause", { vm.accept(onChanged) }, enabled = !busy)
                app.obey.ui.kit.GhostButton("Decline", { vm.end(onChanged) }, enabled = !busy)
            }
        }
        return
    }
    val by = if (mine) "you" else pause.requestedBy?.let(session::nameOf) ?: "someone"
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 4.dp).clip(shape).background(c.inverseSurface).padding(16.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(Icons.Outlined.Pause, null, tint = c.inverseOnSurface)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                if (pause.active) "Paused by $by since ${formatPauseDay(pause.startedAt ?: pause.createdAt)}." else "Waiting for ${answerer(session)} to agree to a pause.",
                style = app.obey.ui.kit.KitType.row.copy(fontWeight = androidx.compose.ui.text.font.FontWeight.SemiBold),
                color = c.inverseOnSurface,
            )
            pause.reason?.let { Text("“$it”", style = app.obey.ui.kit.KitType.rowSub, color = c.inverseOnSurface.copy(alpha = 0.8f)) }
            Spacer(Modifier.height(6.dp))
            app.obey.ui.kit.RowButton(if (pause.active) "Resume" else "Take back", { if (pause.active) ending = true else vm.end(onChanged) }, enabled = !busy)
        }
    }
    if (ending) {
        app.obey.ui.kit.Confirm("Resume the dynamic?", "Resume", onConfirm = { ending = false; vm.end(onChanged) }, onDismiss = { ending = false })
    }
}

/** "Dec 30" */
private fun formatPauseDay(iso: String): String =
    runCatching { Instant.parse(iso).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("MMM d")) }.getOrDefault(iso)
