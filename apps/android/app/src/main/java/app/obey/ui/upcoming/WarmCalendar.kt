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
import androidx.compose.foundation.layout.widthIn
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
import app.obey.ui.plans.covers
import app.obey.ui.plans.firstDay
import app.obey.ui.plans.lastDay
import app.obey.ui.plans.planTone
import app.obey.ui.today.diamondState
import java.time.Instant
import java.time.LocalDate
import java.time.format.DateTimeFormatter

/**
 * The round 3 week (board 056, the "Combined" calendar): one card, a row per day. Today opens with its tasks to tick. A
 * closed day to come shows its plans, the tasks that aren't daily and how many daily ones it has; a day gone by folds
 * to its plans and how it went (Jake, Jan 1: "the past days should be more collapsed"). Tap a day to open every task in
 * place. Each plan that runs over several days is its own unbroken bar down the left of its days, in its person's
 * colour; overlapping ones sit side by side, each in its own lane for the week, named once where it starts.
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
    if (days.isEmpty()) return
    val lanes = planLanes(data)
    val laneCount = (lanes.maxOfOrNull { it.lane } ?: -1) + 1
    val longIds = lanes.map { it.e.id }.toSet()
    val weekFrom = days.first().first
    val weekTo = days.last().first
    // Room for the bars before the day's words.
    val inset = (laneCount * 7).dp
    itemsIndexed(days, key = { _, d -> "wd-${d.first}" }) { i, (day, all) ->
        val c = MaterialTheme.colorScheme
        val occs = all.filter { it.status != OccurrenceStatus.Cancelled }
        val short = data.eventsOn(day).filter { it.id !in longIds }.sortedBy { it.startsAt }
        val open = day in openDays
        val isToday = day == today
        val past = day.isBefore(today)
        val folded = past && !open
        val now = Instant.now()
        val missed = occs.count { it.diamondState(now) == DiamondState.Owed }
        val done = occs.count { it.status == OccurrenceStatus.Completed || it.status == OccurrenceStatus.Excused }
        val dailyCount = occs.count { it.seriesId in data.dailySeries }
        // Closed: a day gone by shows no tasks; one to come shows the ones that aren't daily.
        val shown = if (past) emptyList() else occs.filter { it.seriesId !in data.dailySeries }
        val summary = when {
            occs.isEmpty() -> ""
            missed > 0 -> "$missed missed"
            done == occs.size -> "all done"
            isToday || past -> "$done of ${occs.size}"
            dailyCount > 0 -> "$dailyCount daily"
            else -> ""
        }
        val here = lanes.filter { !it.first.isAfter(day) && !it.last.isBefore(day) }
        val bars = List(laneCount) { n -> here.firstOrNull { it.lane == n }?.let { planTone(it.e, rel).dot } }
        val named = here.filter { it.first == day || (i == 0 && it.first.isBefore(day)) }
        // Board 056: today's day is tinted with the accent.
        Column(Modifier.fillMaxWidth().rowSlice(i == 0, i == days.lastIndex, tint = if (isToday) c.primary.copy(alpha = 0.07f) else null, lanes = bars)) {
            named.forEach { l ->
                Text(
                    "${l.e.title} · ${planSpan(l.first, l.last, weekFrom, weekTo)}",
                    style = KitType.meta.copy(fontWeight = FontWeight.SemiBold),
                    color = planTone(l.e, rel).dot,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.padding(start = inset + 4.dp, top = 8.dp).clickable { onOpenPlan(l.e, day) },
                )
            }
            Row(
                Modifier.fillMaxWidth().heightIn(min = if (folded) 48.dp else 60.dp)
                    .clickable(onClickLabel = if (open) "Close" else "Open") { onToggle(day) }
                    .semantics { stateDescription = if (open) "Open" else "Closed"; contentDescription = "${formatDate(day)}, ${occs.size} tasks${if (summary.isEmpty()) "" else ", $summary"}" }
                    .padding(start = inset + 4.dp, top = 12.dp, bottom = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                if (folded) Row(Modifier.widthIn(min = 56.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.Bottom) {
                    Text(day.format(WEEKDAY).uppercase(), style = KitType.meta.copy(fontWeight = FontWeight.SemiBold), color = c.outline, maxLines = 1, softWrap = false)
                    Text("${day.dayOfMonth}", style = KitType.row.copy(fontWeight = FontWeight.SemiBold), color = c.onSurface, maxLines = 1, softWrap = false)
                } else Column(Modifier.width(36.dp)) {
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
                    if (!open) shown.forEach { o ->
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
                Column(Modifier.padding(start = inset + 50.dp, bottom = 8.dp)) {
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

private data class Lane(val e: CalendarEvent, val first: LocalDate, val last: LocalDate, val lane: Int)

/** The week's plans that run over several days, each in a lane of its own, packed so ones that don't overlap share one. */
private fun planLanes(data: CalendarData): List<Lane> {
    val spans = data.events.filter { it.firstDay() != it.lastDay() && data.days.any { (d, _) -> it.covers(d) } }
        .sortedWith(compareBy<CalendarEvent> { it.firstDay() }.thenByDescending { it.lastDay() }.thenBy { it.id })
    val ends = mutableListOf<LocalDate>()
    return spans.map { e ->
        var lane = ends.indexOfFirst { it.isBefore(e.firstDay()) }
        if (lane < 0) { lane = ends.size; ends.add(e.lastDay()) } else ends[lane] = e.lastDay()
        Lane(e, e.firstDay(), e.lastDay(), lane)
    }
}

/**
 * The words after a long plan's name, so they never name a day the week doesn't show: "Wed–Fri" inside the week,
 * "until Fri" for one that began earlier, "Wed–Tue, Jan 5" for one that runs past it, dates at both ends otherwise.
 */
private fun planSpan(first: LocalDate, last: LocalDate, from: LocalDate, to: LocalDate): String = when {
    first.isBefore(from) && last.isAfter(to) -> "${formatDate(first)} – ${formatDate(last)}"
    first.isBefore(from) -> "until ${last.format(WEEKDAY)}"
    last.isAfter(to) -> "${first.format(WEEKDAY)}–${formatDate(last)}"
    else -> "${first.format(WEEKDAY)}–${last.format(WEEKDAY)}"
}

private val WEEKDAY = DateTimeFormatter.ofPattern("EEE")
