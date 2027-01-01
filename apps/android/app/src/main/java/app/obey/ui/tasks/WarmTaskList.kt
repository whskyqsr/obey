package app.obey.ui.tasks

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.PauseCircle
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import app.obey.api.Frequency
import app.obey.api.Occurrence
import app.obey.api.OccurrenceStatus
import app.obey.api.Task
import app.obey.data.Session
import app.obey.ui.common.formatClock
import app.obey.ui.common.local
import app.obey.ui.common.parseInstant
import app.obey.ui.kit.Check
import app.obey.ui.kit.CheckTone
import app.obey.ui.kit.EmptyState
import app.obey.ui.kit.GroupTitle
import app.obey.ui.kit.ListRow
import app.obey.ui.kit.PageGutter
import app.obey.ui.kit.PrimaryButton
import app.obey.ui.kit.ToggleChip
import app.obey.ui.kit.rowSlice
import java.time.Instant
import java.time.LocalDate

enum class TaskFilter(val label: String) { All("All"), Daily("Daily"), Weekly("Weekly"), Once("Once"), Paused("Paused"), Mine("Mine") }

private fun Task.matches(f: TaskFilter, me: String?) = when (f) {
    TaskFilter.All -> true
    TaskFilter.Daily -> schedule.rule?.freq == Frequency.Daily
    TaskFilter.Weekly -> schedule.rule?.freq == Frequency.Weekly
    TaskFilter.Once -> schedule.rule == null
    TaskFilter.Paused -> pausedAt != null
    TaskFilter.Mine -> assigneeId == me
}

/**
 * Round 3 All tasks (board 051): filter chips, then one card of every task, each with today's box to tick it off.
 * Kit drafts waiting for the Dominant sit above it.
 */
fun LazyListScope.warmTaskList(
    all: List<Task>,
    current: Map<String, List<Occurrence>>,
    session: Session?,
    filter: TaskFilter,
    onFilter: (TaskFilter) -> Unit,
    onOpen: (String) -> Unit,
    onComplete: (Occurrence) -> Unit,
    onCount: (Occurrence) -> Unit,
    onSendDrafts: (String) -> Unit,
    onDropDraft: (Task) -> Unit,
) {
    val (drafts, tasks) = all.partition { it.draft }
    val me = session?.userId
    val others = session?.partners.orEmpty()
    val filters = TaskFilter.entries.filter { it != TaskFilter.Mine || (session?.canManage == true && others.isNotEmpty()) }
    item(key = "filters") {
        Row(
            Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()).padding(horizontal = PageGutter).padding(bottom = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            filters.forEach { f -> ToggleChip(f.label, on = filter == f, onClick = { onFilter(f) }) }
        }
    }
    if (drafts.isNotEmpty()) {
        val who = drafts.map { session?.nameOf(it.assigneeId) ?: "them" }.distinct().joinToString(" and ")
        item(key = "kit-title") { GroupTitle("From a kit: $who gets these once you send them") }
        itemsIndexed(drafts, key = { _, t -> "draft-${t.id}" }) { i, t ->
            Box(Modifier.rowSlice(first = i == 0, last = i == drafts.lastIndex)) {
                ListRow(
                    t.title,
                    sub = listOfNotNull(everyPhrase(t.summary), t.dueTime?.let { formatClock(it) }).joinToString(" "),
                    trailing = {
                        IconButton(onClick = { onOpen(t.id) }) { Icon(Icons.Outlined.Edit, "Edit “${t.title}”") }
                        IconButton(onClick = { onDropDraft(t) }) { Icon(Icons.Outlined.Delete, "Drop “${t.title}”") }
                    },
                )
            }
        }
        item(key = "kit-send") {
            Box(Modifier.padding(horizontal = PageGutter).padding(top = 12.dp, bottom = 24.dp)) { PrimaryButton("Send to $who", onClick = { onSendDrafts(who) }) }
        }
    }
    val shown = tasks.filter { it.matches(filter, me) }.sortedWith(
        compareBy<Task>({ it.pausedAt != null }, { !it.active }, { it.dueTime ?: "" }, { it.title.lowercase() }),
    )
    if (shown.isEmpty()) {
        item(key = "empty") {
            EmptyState(
                Icons.Outlined.Checklist,
                if (filter != TaskFilter.All) "No matches" else "No tasks yet",
                if (filter == TaskFilter.All && session?.canManage != true) "Nothing has been set for you yet." else null,
            )
        }
    }
    itemsIndexed(shown, key = { _, t -> t.id }) { i, t ->
        val mine = t.assigneeId == me
        val bits = listOfNotNull(
            everyPhrase(t.summary) + (t.dueTime?.let { " ${formatClock(it)}" } ?: ""),
            if (t.steps.isNotEmpty()) "${t.steps.size} steps" else null,
            if (t.countMin != null || t.countMax != null) "count" else null,
            if (!mine && others.size > 1) session?.nameOf(t.assigneeId) else null,
        )
        Box(Modifier.rowSlice(first = i == 0, last = i == shown.lastIndex)) {
            ListRow(
                t.title,
                sub = when {
                    t.pausedAt != null -> "Paused"
                    t.suggested -> "Suggested"
                    else -> bits.joinToString(" · ")
                },
                subColor = if (t.suggested && t.pausedAt == null) app.obey.ui.kit.toneColor(app.obey.ui.kit.Tone.Waiting) else null,
                dim = !t.active || t.pausedAt != null,
                lead = { TodayBox(t, current[t.id].orEmpty(), mine, onComplete, onCount) },
                onClick = { onOpen(t.id) },
                trailing = {},
            )
        }
    }
}

/** Today's box: tick it when it's yours and due, a ring for a count, ticked once done, red once missed, a pause sign while paused. */
@Composable
private fun TodayBox(t: Task, occurrences: List<Occurrence>, mine: Boolean, onComplete: (Occurrence) -> Unit, onCount: (Occurrence) -> Unit) {
    val c = MaterialTheme.colorScheme
    val today = LocalDate.now()
    val now = Instant.now()
    fun day(o: Occurrence) = parseInstant(o.dueAt).local().toLocalDate()
    fun overdue(o: Occurrence) = o.status == OccurrenceStatus.Pending && parseInstant(o.dueAt).isBefore(now)
    val open = occurrences.firstOrNull { it.status == OccurrenceStatus.Pending && (overdue(it) || day(it) == today) }
    val todays = occurrences.firstOrNull { day(it) == today }
    @Composable
    fun box(on: Boolean, tone: CheckTone = CheckTone.Accent) = Box(Modifier.size(40.dp), contentAlignment = Alignment.Center) { Check(on, tone) }
    when {
        t.pausedAt != null -> Box(Modifier.size(40.dp), contentAlignment = Alignment.Center) { Icon(Icons.Outlined.PauseCircle, "Paused", Modifier.size(24.dp), tint = c.outline) }
        open != null && open.isCounted -> app.obey.ui.today.CountRing(open, if (mine && open.canCount(true, false)) ({ onCount(open) }) else null, null)
        open != null && mine -> IconButton(
            onClick = { onComplete(open) },
            modifier = Modifier.semantics { contentDescription = if (open.isRitual) "Start “${open.title}”" else "Mark “${open.title}” done" },
        ) { Check(false, if (overdue(open)) CheckTone.Missed else CheckTone.Accent) }
        todays?.status == OccurrenceStatus.Missed || (open != null && overdue(open)) -> box(false, CheckTone.Missed)
        todays?.status == OccurrenceStatus.Excused -> box(false, CheckTone.Off)
        todays?.status == OccurrenceStatus.Completed -> box(true)
        else -> box(false)
    }
}

/** Round 3 says "Every day 7:00 AM" (boards 051 and 052), not the summary's "Daily". */
internal fun everyPhrase(summary: String): String = summary
    .replaceFirst(Regex("^Daily\\b"), "Every day")
    .replaceFirst(Regex("^Weekly\\b"), "Every week")
    .replaceFirst(Regex("^Monthly\\b"), "Every month")
