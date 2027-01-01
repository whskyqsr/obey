package app.obey.ui.upcoming

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.obey.api.CalendarEvent
import app.obey.api.Occurrence
import app.obey.api.OccurrenceStatus
import app.obey.api.Relationship
import app.obey.ui.common.DiamondState
import app.obey.ui.common.formatDate
import app.obey.ui.common.formatTime
import app.obey.ui.kit.KitType
import app.obey.ui.kit.rowSlice
import app.obey.ui.plans.firstDay
import app.obey.ui.plans.lastDay
import app.obey.ui.plans.planTone
import app.obey.ui.today.diamondState
import java.time.Instant
import java.time.LocalDate
import java.time.format.DateTimeFormatter

/**
 * The round 3 week (board 056, the "Combined" calendar): one card, a row per day with its plans and a word on how it
 * went; tap a day to open it in place with its tasks to tick. A multi-day plan is one bar down the left of its days,
 * named once where it starts.
 */
internal fun LazyListScope.warmWeek(
    data: CalendarData,
    today: LocalDate,
    openDays: Set<LocalDate>,
    rel: Relationship?,
    onToggle: (LocalDate) -> Unit,
    onOpenPlan: (CalendarEvent, LocalDate) -> Unit,
    occurrenceRow: @Composable (Occurrence) -> Unit,
) {
    val days = data.days
    itemsIndexed(days, key = { _, d -> "wd-${d.first}" }) { i, (day, all) ->
        val c = MaterialTheme.colorScheme
        val occs = all.filter { it.status != OccurrenceStatus.Cancelled }
        val events = data.eventsOn(day)
        val long = events.firstOrNull { it.firstDay() != it.lastDay() }
        val short = events.filter { it !== long }.sortedBy { it.startsAt }
        val open = day in openDays
        val isToday = day == today
        val now = Instant.now()
        val missed = occs.count { it.diamondState(now) == DiamondState.Owed }
        val done = occs.count { it.status == OccurrenceStatus.Completed || it.status == OccurrenceStatus.Excused }
        val summary = when {
            occs.isEmpty() -> ""
            missed > 0 -> "$missed missed"
            done == occs.size -> "all done"
            isToday || day.isBefore(today) -> "$done of ${occs.size}"
            else -> ""
        }
        val tone = long?.let { planTone(it, rel) }
        // Board 056: today's day is tinted with the accent.
        Column(Modifier.fillMaxWidth().rowSlice(i == 0, i == days.lastIndex, edge = tone?.dot, tint = if (isToday) c.primary.copy(alpha = 0.07f) else null)) {
            if (long != null && (long.firstDay() == day || i == 0)) {
                Text(
                    "${long.title} · ${long.firstDay().format(DAY)}–${long.lastDay().format(DAY)}",
                    style = KitType.meta.copy(fontWeight = FontWeight.SemiBold),
                    color = tone!!.dot,
                    modifier = Modifier.padding(start = 4.dp, top = 8.dp).clickable { onOpenPlan(long, day) },
                )
            }
            Row(
                Modifier.fillMaxWidth().heightIn(min = 60.dp)
                    .clickable(onClickLabel = if (open) "Close" else "Open") { onToggle(day) }
                    .semantics { stateDescription = if (open) "Open" else "Closed"; contentDescription = "${formatDate(day)}, ${occs.size} tasks${if (summary.isEmpty()) "" else ", $summary"}" }
                    .padding(start = 4.dp, top = 12.dp, bottom = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Column(Modifier.width(36.dp)) {
                    Text(day.format(WEEKDAY).uppercase(), style = KitType.meta.copy(fontWeight = FontWeight.SemiBold), color = if (isToday) c.primary else c.outline)
                    Text("${day.dayOfMonth}", style = KitType.panelTitle, color = if (isToday) c.primary else c.onSurface)
                }
                Column(Modifier.weight(1f).padding(top = 2.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    short.forEach { e ->
                        val dot = planTone(e, rel).dot
                        Row(
                            Modifier.clickable { onOpenPlan(e, day) }.drawBehind { drawRect(dot, size = Size(3.dp.toPx(), size.height)) }.padding(start = 9.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.Bottom,
                        ) {
                            Text(e.title, style = KitType.row.copy(fontWeight = FontWeight.Medium), color = c.onSurface, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                            Text(if (e.allDay) "All day" else formatTime(e.startsAt), style = KitType.meta, color = c.outline)
                        }
                    }
                    if (!open) occs.forEach { o ->
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.Bottom) {
                            Text(o.title, style = KitType.row, color = c.onSurface, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                            Text(formatTime(o.dueAt), style = KitType.meta, color = c.outline)
                        }
                    }
                }
                if (summary.isNotEmpty()) Text(summary, style = KitType.rowSub, color = if (missed > 0) c.error else c.outline, modifier = Modifier.padding(top = 2.dp))
                if (occs.isNotEmpty()) Icon(if (open) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, null, Modifier.size(20.dp), tint = c.outline)
            }
            if (open && occs.isNotEmpty()) {
                Column(Modifier.padding(start = 50.dp, bottom = 8.dp)) {
                    occs.forEach { o ->
                        app.obey.ui.kit.RowDivider()
                        occurrenceRow(o)
                    }
                }
            }
        }
    }
    item(key = "wd-end") { Spacer(Modifier.height(16.dp)) }
}

private val WEEKDAY = DateTimeFormatter.ofPattern("EEE")
private val DAY = DateTimeFormatter.ofPattern("EEE")
