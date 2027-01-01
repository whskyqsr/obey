package app.obey.ui.tasks

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import app.obey.api.HistoryEntry
import app.obey.api.Occurrence
import app.obey.api.OccurrenceStatus
import app.obey.api.Task
import app.obey.api.TaskStats
import app.obey.data.Session
import app.obey.ui.common.formatClock
import app.obey.ui.common.local
import app.obey.ui.common.parseInstant
import app.obey.ui.kit.Check
import app.obey.ui.kit.CheckTone
import app.obey.ui.kit.Figure
import app.obey.ui.kit.Figures
import app.obey.ui.kit.KitType
import app.obey.ui.kit.PageGutter
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.draw.clip
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.obey.ui.comments.CommentsViewModel
import app.obey.ui.comments.whenLabel
import app.obey.ui.kit.Field
import app.obey.ui.kit.GhostButton
import app.obey.ui.kit.ListRow
import app.obey.ui.kit.RowDivider
import app.obey.ui.kit.Rows
import app.obey.ui.kit.RowButton
import app.obey.ui.kit.TextInput
import app.obey.ui.today.skipLabel
import java.time.Instant
import java.time.LocalDate
import java.time.format.TextStyle
import java.time.temporal.TemporalAdjusters
import java.util.Locale

/** Board 052's eyebrow and title: whose it is (when someone else's), how often and when, its points; then the name. */
@Composable
fun WarmTaskTitle(task: Task, session: Session?, points: Boolean) {
    val c = MaterialTheme.colorScheme
    val eyebrow = listOfNotNull(
        if (task.assigneeId != session?.userId) session?.nameOf(task.assigneeId) else null,
        everyPhrase(task.summary) + (task.dueTime?.let { " ${formatClock(it)}" } ?: ""),
        if (points && task.points != 0) "${task.points} point${if (kotlin.math.abs(task.points) == 1) "" else "s"}" else null,
        if (task.assignedConsequenceId != null) "consequence" else null,
        if (task.approvalRequired) "approved by you" else null,
        if (task.proofRequired) "with a photo" else null,
        if (task.pausedAt != null) "paused" else null,
        if (task.suggested) "suggested" else null,
    )
    Column(Modifier.padding(horizontal = PageGutter)) {
        Text(eyebrow.joinToString(" · ").uppercase(), style = KitType.meta.copy(fontWeight = FontWeight.SemiBold), color = c.primary)
        Text(task.title, style = KitType.pageTitle, color = c.onSurface, modifier = Modifier.padding(top = 4.dp, bottom = 8.dp).semantics { heading() })
    }
}

/** This week as a row of tick boxes, one per day the task falls on, with the day's letter under it. */
@Composable
fun WarmWeekChecks(week: List<Occurrence>, sessions: Session?) {
    if (week.isEmpty()) return
    val c = MaterialTheme.colorScheme
    val first = LocalDate.now().with(TemporalAdjusters.previousOrSame(sessions?.weekStart ?: java.time.DayOfWeek.SUNDAY))
    val now = Instant.now()
    Row(Modifier.fillMaxWidth().padding(horizontal = PageGutter, vertical = 12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
        (0..6).map { first.plusDays(it.toLong()) }.forEach { d ->
            val o = week.firstOrNull { parseInstant(it.dueAt).local().toLocalDate() == d && it.status != OccurrenceStatus.Cancelled }
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Box(Modifier.size(28.dp), contentAlignment = Alignment.Center) {
                    when {
                        // A day the task wasn't due keeps its place with a faint dash, so the boxes still line up with their letters.
                        o == null -> Text("–", style = KitType.meta, color = c.outlineVariant)
                        o.status == OccurrenceStatus.Completed -> Check(true, size = 24.dp)
                        o.status == OccurrenceStatus.Missed || (o.status == OccurrenceStatus.Pending && parseInstant(o.dueAt).isBefore(now)) -> Check(false, CheckTone.Missed, 24.dp)
                        o.status == OccurrenceStatus.Excused -> Check(false, CheckTone.Off, 24.dp)
                        else -> Check(false, size = 24.dp)
                    }
                }
                Text(d.dayOfWeek.getDisplayName(TextStyle.NARROW, Locale.getDefault()), style = KitType.meta, color = c.outline)
            }
        }
    }
}

/** How it's going: on time, in a row, missed. */
@Composable
fun WarmTaskFigures(s: TaskStats) {
    Figures {
        Figure(s.rate?.let { "${Math.round(it * 100)}%" } ?: "–", "on time")
        Figure(s.streak.toString(), "in a row")
        Figure(s.missed.toString(), "missed")
    }
}

/** The due row's words on board 052: "Due tonight, 9:00 PM", "Due Fri, Jan 2, 9:00 AM", "Missed", "Done 8:51 PM". */
fun Occurrence.dueWords(now: Instant = Instant.now()): String {
    val at = parseInstant(dueAt).local()
    val allDay = at.hour == 23 && at.minute == 59
    val time = java.time.format.DateTimeFormatter.ofPattern("h:mm a").format(at)
    val today = at.toLocalDate() == LocalDate.now()
    val day = java.time.format.DateTimeFormatter.ofPattern("EEE, MMM d").format(at)
    val overdue = status == OccurrenceStatus.Pending && parseInstant(dueAt).isBefore(now) && arrivedAt == null
    return when (status) {
        OccurrenceStatus.Pending -> when {
            overdue -> "Overdue since ${if (allDay) day else time}"
            today && allDay -> "Due today"
            today -> "Due ${if (at.hour >= 17) "tonight" else "today"}, $time"
            allDay -> "Due $day"
            else -> "Due $day, $time"
        }
        OccurrenceStatus.Completed -> completedAt?.let { "Done ${java.time.format.DateTimeFormatter.ofPattern("h:mm a").format(parseInstant(it).local())}" } ?: "Done"
        OccurrenceStatus.Submitted -> "Sent, waiting for approval"
        OccurrenceStatus.Missed -> "Missed"
        OccurrenceStatus.Excused -> "Excused"
        else -> "Called off"
    }
}

/** Board 052's due row: a tick box and when it's due, in words. */
@Composable
fun WarmDueRow(o: Occurrence) {
    val c = MaterialTheme.colorScheme
    val overdue = o.status == OccurrenceStatus.Pending && parseInstant(o.dueAt).isBefore(Instant.now()) && o.arrivedAt == null
    val red = overdue || o.status == OccurrenceStatus.Missed
    Row(Modifier.padding(horizontal = PageGutter).padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        when {
            o.status == OccurrenceStatus.Completed -> Check(true, size = 24.dp)
            red -> Check(false, CheckTone.Missed, 24.dp)
            o.status == OccurrenceStatus.Excused -> Check(false, CheckTone.Off, 24.dp)
            else -> Check(false, size = 24.dp)
        }
        Text(
            o.dueWords() + if (o.rescheduled) " · moved" else "",
            style = KitType.row.copy(fontWeight = FontWeight.SemiBold),
            color = if (red) c.error else c.onSurface,
        )
    }
}

/** What can be done with this due date, as on board 052: the main action filled, the rest hairline. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun WarmDueActions(
    o: Occurrence,
    mine: Boolean,
    canManage: Boolean,
    readOnly: Boolean,
    onDone: () -> Unit,
    onStart: () -> Unit,
    onApprove: () -> Unit,
    onSendBack: () -> Unit,
    onMoreTime: () -> Unit,
    onSkip: () -> Unit,
    onExcuse: () -> Unit,
    onChange: () -> Unit,
    onUndo: () -> Unit,
) {
    if (readOnly) return
    val pending = o.status == OccurrenceStatus.Pending
    FlowRow(Modifier.padding(horizontal = PageGutter).padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (pending && mine && !o.isRitual) RowButton("Done", onDone)
        if (pending && mine && o.isRitual) RowButton(if (o.stepsDone.isNotEmpty()) "Continue" else "Start", onStart)
        if (o.status == OccurrenceStatus.Submitted && canManage) {
            RowButton("Approve", onApprove)
            GhostButton("Send back", onSendBack)
        }
        if (pending) GhostButton(if (mine) "More time" else "Reschedule", onMoreTime)
        if (pending && (mine || canManage)) GhostButton(o.skipLabel(asks = !canManage), onSkip)
        if (o.status == OccurrenceStatus.Missed && canManage && !mine) {
            GhostButton("Excuse", onExcuse)
            GhostButton("Reschedule", onMoreTime)
            GhostButton("Change", onChange)
        } else if (canManage && o.status in listOf(OccurrenceStatus.Completed, OccurrenceStatus.Excused, OccurrenceStatus.Missed)) {
            GhostButton("Change", onChange)
        }
        if (!canManage && mine && o.canUndo && !o.isCounted && !o.isPlaced) GhostButton("Not done", onUndo)
    }
}

/** Comments on this due date, as on board 052: one card each (yours tinted), then "Add a word" always open. */
@Composable
fun WarmComments(o: Occurrence, vm: CommentsViewModel = hiltViewModel(key = "task-comments-${o.id}")) {
    LaunchedEffect(o.id) { vm.load(o.id) }
    val comments by vm.comments.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val session = vm.session
    val me = session?.userId
    val readOnly = session?.readOnly == true
    val c = MaterialTheme.colorScheme
    var text by rememberSaveable(o.id) { mutableStateOf("") }
    val list = comments.orEmpty()
    if (readOnly && list.isEmpty()) return
    val other = session?.relationship?.members?.firstOrNull { it.userId != me }
    Column(Modifier.padding(horizontal = PageGutter).padding(top = 24.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (list.isNotEmpty()) Text("Comments", style = KitType.group, color = c.outline, modifier = Modifier.padding(start = 4.dp))
        list.forEach { cm ->
            val mine = cm.authorId == me
            val name = if (mine) "You" else session?.nameOf(cm.authorId) ?: "Someone"
            val shape = MaterialTheme.shapes.large
            Column(
                Modifier.fillMaxWidth().clip(shape)
                    .background(if (mine) c.primaryContainer else c.surfaceContainerLowest)
                    .then(if (mine) Modifier else Modifier.border(1.dp, c.outlineVariant, shape))
                    .padding(horizontal = 16.dp, vertical = 12.dp),
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    val author = session?.nameOf(cm.authorId) ?: "?"
                    Box(Modifier.size(24.dp).clip(CircleShape).background(c.surfaceContainerHigh), contentAlignment = Alignment.Center) {
                        Text(author.take(1).uppercase(), style = KitType.meta, color = c.onSurfaceVariant)
                    }
                    Text("$name · ${whenLabel(cm.createdAt)}", style = KitType.meta, color = c.onSurfaceVariant, modifier = Modifier.weight(1f))
                    if (mine && !readOnly) {
                        IconButton(onClick = { vm.delete(cm) {} }, enabled = !busy, modifier = Modifier.size(32.dp)) {
                            Icon(Icons.Outlined.DeleteOutline, "Delete comment", Modifier.size(18.dp))
                        }
                    }
                }
                Text(cm.body, style = KitType.row, color = c.onSurface, modifier = Modifier.padding(top = 8.dp))
            }
        }
        if (!readOnly) {
            Spacer(Modifier.height(8.dp))
            Field("Add a word") {
                TextInput(text, { if (it.length <= 2000) text = it }, label = "Add a word", placeholder = other?.let { "Write to ${session?.nameOf(it.userId)}" } ?: "Write a note", lines = 1)
            }
            if (text.isNotBlank()) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    RowButton("Send", { vm.add(text) { text = "" } }, enabled = !busy)
                }
            }
        }
    }
}

/** Board 053: one row a day, newest first; a tick box for how it went, the day, and what happened under it. */
@Composable
fun WarmHistoryRows(history: List<HistoryEntry>, showPoints: Boolean, onOpen: ((HistoryEntry) -> Unit)?) {
    if (history.isEmpty()) return
    val now = Instant.now()
    val today = LocalDate.now()
    Rows(inset = false) {
        history.forEachIndexed { i, h ->
            if (i > 0) RowDivider()
            val day = LocalDate.parse(h.originalDate)
            val title = when {
                day == today -> "Today"
                day.year == today.year -> java.time.format.DateTimeFormatter.ofPattern("EEE, MMM d").format(day)
                else -> java.time.format.DateTimeFormatter.ofPattern("EEE, MMM d, yyyy").format(day)
            }
            val clock = java.time.format.DateTimeFormatter.ofPattern("h:mm a")
            val at = h.completedAt?.let { clock.format(parseInstant(it).local()) }
            val late = h.completedAt != null && parseInstant(h.completedAt).isAfter(parseInstant(h.dueAt))
            val what = when (h.status) {
                OccurrenceStatus.Completed -> listOfNotNull("Done" + (at?.let { " $it" } ?: ""), if (late) "late" else null).joinToString(" · ")
                OccurrenceStatus.Submitted -> "Sent" + (at?.let { " $it" } ?: "") + ", waiting for approval"
                OccurrenceStatus.Missed -> "Missed"
                OccurrenceStatus.Excused -> "Excused"
                OccurrenceStatus.Cancelled -> "Skipped"
                else -> "Due " + clock.format(parseInstant(h.dueAt).local())
            }
            val sub = listOfNotNull(
                what,
                h.noteMd?.takeIf { it.isNotBlank() },
                if (showPoints && h.pointsDelta != 0) "${if (h.pointsDelta > 0) "+" else ""}${h.pointsDelta} points" else null,
                if (h.syncedAt != null) "sent offline" else null,
                if (h.editedBy != null) "changed" else null,
            ).joinToString(" · ")
            val overdue = h.status == OccurrenceStatus.Pending && parseInstant(h.dueAt).isBefore(now)
            ListRow(
                title = title,
                sub = sub,
                lead = {
                    when {
                        h.status == OccurrenceStatus.Completed -> Check(true)
                        h.status == OccurrenceStatus.Missed || overdue -> Check(false, CheckTone.Missed)
                        h.status == OccurrenceStatus.Excused || h.status == OccurrenceStatus.Cancelled -> Check(false, CheckTone.Off)
                        else -> Check(false)
                    }
                },
                onClick = onOpen?.let { open -> { open(h) } },
            )
        }
    }
}
