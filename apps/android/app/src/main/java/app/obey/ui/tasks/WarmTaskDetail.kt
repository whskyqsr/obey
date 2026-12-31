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
        task.summary + (task.dueTime?.let { " ${formatClock(it)}" } ?: ""),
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
    Row(Modifier.fillMaxWidth().padding(horizontal = PageGutter, vertical = 16.dp), horizontalArrangement = Arrangement.SpaceBetween) {
        (0..6).map { first.plusDays(it.toLong()) }.forEach { d ->
            val o = week.firstOrNull { parseInstant(it.dueAt).local().toLocalDate() == d && it.status != OccurrenceStatus.Cancelled }
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Box(Modifier.size(28.dp), contentAlignment = Alignment.Center) {
                    when {
                        o == null -> Spacer(Modifier.size(24.dp))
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
