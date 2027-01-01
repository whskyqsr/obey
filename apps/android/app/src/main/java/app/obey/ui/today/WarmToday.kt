package app.obey.ui.today

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.obey.api.CalendarEvent
import app.obey.api.Occurrence
import app.obey.ui.common.formatTime
import app.obey.ui.common.local
import app.obey.ui.common.parseInstant
import java.time.LocalDate
import java.time.format.DateTimeFormatter

/**
 * One row's slice of a round 3 card in a lazy list: the card colour, its side hairlines, rounded top on the first row,
 * rounded bottom on the last, and a hairline between rows (inset 14dp, like the web's card padding).
 */
fun Modifier.cardSlice(first: Boolean, last: Boolean, fill: Color, line: Color): Modifier = this
    .padding(horizontal = 20.dp)
    .clip(RoundedCornerShape(topStart = if (first) 14.dp else 0.dp, topEnd = if (first) 14.dp else 0.dp, bottomStart = if (last) 14.dp else 0.dp, bottomEnd = if (last) 14.dp else 0.dp))
    .background(fill)
    .drawBehind {
        val w = 1.dp.toPx()
        val r = 14.dp.toPx()
        val half = w / 2
        val path = Path().apply {
            addRoundRect(
                RoundRect(
                    left = half, top = if (first) half else -r * 2, right = size.width - half, bottom = if (last) size.height - half else size.height + r * 2,
                    topLeftCornerRadius = CornerRadius(r), topRightCornerRadius = CornerRadius(r),
                    bottomLeftCornerRadius = CornerRadius(r), bottomRightCornerRadius = CornerRadius(r),
                ),
            )
        }
        drawPath(path, line, style = Stroke(w))
        if (!first) drawLine(line, Offset(14.dp.toPx(), 0f), Offset(size.width - 14.dp.toPx(), 0f), w)
    }
    .padding(horizontal = 4.dp)

/** Round 3's top of Today: the date, the title, and for a Dominant the partner's progress and one line on the day. */
@Composable
/** [trailing] sits at the right of the "Today" line: my mood icon (Jake, Jan 1 2027). */
internal fun WarmGreeting(progress: Pair<Int, Int>?, summary: String, trailing: (@Composable () -> Unit)? = null) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.padding(start = 20.dp, end = 20.dp, top = 4.dp, bottom = 12.dp)) {
        Text(
            LocalDate.now().format(DateTimeFormatter.ofPattern("EEE, MMM d")).uppercase(),
            style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.5.sp, letterSpacing = 0.7.sp),
            color = c.outline,
        )
        Row(Modifier.fillMaxWidth().padding(top = 2.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Today", style = MaterialTheme.typography.headlineLarge, modifier = Modifier.weight(1f))
            trailing?.invoke()
        }
        if (progress != null && progress.second > 0) {
            Box(Modifier.padding(top = 14.dp).fillMaxWidth().height(6.dp).clip(RoundedCornerShape(3.dp)).background(c.surfaceContainerHigh)) {
                Box(Modifier.fillMaxWidth(progress.first.toFloat() / progress.second).height(6.dp).clip(RoundedCornerShape(3.dp)).background(c.primary))
            }
        }
        if (progress != null && summary.isNotEmpty()) Text(summary, style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant, modifier = Modifier.padding(top = 8.dp))
    }
}

/** The day's finished tasks folded into one row ("Done · 3  Morning kneel, Stretch…"); opened, it lists them. */
@Composable
internal fun DoneFold(done: List<Occurrence>, open: Boolean, onToggle: () -> Unit, row: @Composable (Occurrence) -> Unit) {
    val c = MaterialTheme.colorScheme
    val shape = MaterialTheme.shapes.large
    Column(Modifier.padding(horizontal = 20.dp, vertical = 8.dp).fillMaxWidth().clip(shape).background(c.surfaceContainerLowest).border(1.dp, c.outlineVariant, shape)) {
        Row(
            Modifier.fillMaxWidth().clickable(onClick = onToggle).padding(horizontal = 14.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            app.obey.ui.kit.Check(on = true)
            Text("Done · ${done.size}", style = MaterialTheme.typography.labelLarge)
            Text(done.joinToString(", ") { it.title }, style = MaterialTheme.typography.bodySmall.copy(fontSize = 13.sp), color = c.outline, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
            Icon(if (open) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, if (open) "Fold" else "Show", Modifier.size(20.dp), tint = c.outline)
        }
        if (open) done.forEach { o ->
            HorizontalDivider(Modifier.padding(horizontal = 14.dp), color = c.outlineVariant)
            Box(Modifier.padding(horizontal = 14.dp)) { row(o) }
        }
    }
}

/** One line of Coming up: a plan (its colour bar) or a task (an open box). */
internal class ComingItem(val key: String, val day: LocalDate, val endDay: LocalDate?, val sortAt: String, val title: String, val time: String, val event: CalendarEvent?, val task: Occurrence?)

/** The next week's plans and the tasks that don't repeat every day, in day order (board 012). */
internal fun comingUp(later: List<Pair<LocalDate, List<Occurrence>>>, daily: Set<String>, plans: List<CalendarEvent>): List<ComingItem> {
    val today = LocalDate.now()
    val tasks = later.flatMap { (day, list) ->
        list.filter { it.seriesId !in daily && !it.curfew }.map { o ->
            ComingItem(o.id, day, null, o.dueAt, o.title, formatTime(o.dueAt), null, o)
        }
    }
    val events = plans.map { e ->
        val start = parseInstant(e.startsAt).local().toLocalDate()
        val endExclusive = parseInstant(e.endsAt).local().toLocalDate()
        val end = if (e.allDay) endExclusive.minusDays(1) else endExclusive
        val day = if (start.isAfter(today)) start else today.plusDays(1)
        ComingItem(
            e.id, day, end.takeIf { it.isAfter(day) }, if (e.allDay) day.toString() else e.startsAt, e.title,
            if (e.allDay) (if (end.isAfter(day)) "All days" else "All day") else "${formatTime(e.startsAt)}–${formatTime(e.endsAt)}",
            e, null,
        )
    }
    return (tasks + events).sortedWith(compareBy({ it.day }, { it.sortAt })).take(8)
}

@Composable
internal fun ComingUpRow(item: ComingItem, showDay: Boolean, dot: Color?, onOpen: (() -> Unit)?) {
    val c = MaterialTheme.colorScheme
    val day = item.day.format(DateTimeFormatter.ofPattern("EEE d")) + (item.endDay?.let { "–" + it.dayOfMonth } ?: "")
    Row(
        Modifier.fillMaxWidth().heightIn(min = 52.dp).then(if (onOpen != null) Modifier.clickable(onClick = onOpen) else Modifier).padding(horizontal = 10.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(if (showDay) day else "", style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp), modifier = Modifier.width(64.dp))
        if (dot != null) Box(Modifier.width(4.dp).height(20.dp).clip(RoundedCornerShape(2.dp)).background(dot)) else app.obey.ui.kit.Check(on = false, size = 20.dp)
        Text(item.title, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
        Text(item.time, style = MaterialTheme.typography.bodySmall, color = c.outline, maxLines = 1)
    }
}
