package app.obey.ui.upcoming

import androidx.compose.runtime.remember
import app.obey.ui.plans.lastDay
import app.obey.ui.plans.firstDay
import app.obey.ui.plans.covers
import app.obey.ui.plans.isLong
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.obey.ui.common.Diamond
import app.obey.ui.common.DiamondState
import app.obey.ui.today.diamondState
import app.obey.api.Occurrence
import app.obey.api.Relationship
import app.obey.api.OccurrenceStatus
import app.obey.ui.common.formatDate
import java.time.Instant
import java.time.LocalDate
import java.time.format.TextStyle
import java.util.Locale

/**
 * A month as in mockup 13: serif dates, one diamond for the day's tasks and an accent bar when it has plans. The chosen
 * day is filled in ink; days outside the month are left blank. Tapping a day lists it below.
 */
@Composable
fun MonthGrid(data: CalendarData, selected: LocalDate?, today: LocalDate, rel: Relationship?, onSelect: (LocalDate) -> Unit, modifier: Modifier = Modifier) {
    val colors = MaterialTheme.colorScheme
    val month = data.anchor.month
    val now = Instant.now()
    // Round 3 (board 058): each long plan keeps one lane for the month, so its line runs unbroken across its days.
    val lanes = remember(data.events) {
        val rows = mutableListOf<MutableList<app.obey.api.CalendarEvent>>()
        data.events.filter { it.isLong }.sortedWith(compareBy({ it.startsAt }, { it.id })).forEach { e ->
            val lane = rows.firstOrNull { r -> r.all { x -> x.endsAt <= e.startsAt || x.startsAt >= e.endsAt } }
            if (lane != null) lane.add(e) else if (rows.size < 3) rows.add(mutableListOf(e))
        }
        rows.map { it.toList() }
    }
    Column(modifier) {
        Row(Modifier.fillMaxWidth()) {
            data.days.take(7).forEach { (d, _) ->
                Text(
                    d.dayOfWeek.getDisplayName(TextStyle.NARROW, Locale.getDefault()),
                    style = MaterialTheme.typography.labelMedium,
                    color = colors.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.weight(1f).padding(vertical = 8.dp),
                )
            }
        }
        data.days.chunked(7).forEach { week ->
            Row(Modifier.fillMaxWidth().padding(vertical = 2.dp)) {
                week.forEach { (d, all) ->
                    if (d.month != month) Spacer(Modifier.weight(1f)) else {
                    val items = all.filter { it.status != OccurrenceStatus.Cancelled }
                    val plans = data.eventsOn(d)
                    val on = d == selected
                    val label = buildString {
                        append(formatDate(d))
                        if (items.isEmpty() && plans.isEmpty()) append(", nothing scheduled")
                        if (plans.isNotEmpty()) append(", ${plans.size} plan${if (plans.size == 1) "" else "s"}")
                        if (items.isNotEmpty()) append(", ${items.size} task${if (items.size == 1) "" else "s"}")
                    }
                    Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                        Column(
                            Modifier
                                .size(48.dp, if (app.obey.ui.theme.Design.warm) 42.dp else 52.dp)
                                .clip(RoundedCornerShape(8.dp))
                                .background(if (on) (if (app.obey.ui.theme.Design.warm) colors.primary else colors.onSurface) else Color.Transparent)
                                .clickable { onSelect(d) }
                                .semantics(mergeDescendants = true) {
                                    contentDescription = label
                                    this.selected = on
                                }
                                .padding(top = 4.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Text(
                                "${d.dayOfMonth}",
                                style = MaterialTheme.typography.headlineMedium.copy(fontSize = 22.sp, lineHeight = 28.sp),
                                color = when {
                                    on && app.obey.ui.theme.Design.warm -> colors.onPrimary
                                    on -> colors.surface
                                    d == today -> colors.primary
                                    else -> colors.onSurface
                                },
                            )
                            if (app.obey.ui.theme.Design.warm) {
                                // Round 3 (board 058): a red dot only for a missed day; plan lines sit under the cell.
                                Row(Modifier.height(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                    if (monthState(items, now) == app.obey.ui.common.DiamondState.Owed) Box(Modifier.size(5.dp).clip(androidx.compose.foundation.shape.CircleShape).background(if (on) colors.onPrimary else colors.error))
                                }
                            } else Row(Modifier.height(8.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                monthState(items, now)?.let { st ->
                                    if (on) Box(Modifier.size(5.dp).rotate(45f).background(colors.surface)) else Diamond(st, size = 6.dp)
                                }
                                if (plans.isNotEmpty()) Box(Modifier.width(12.dp).height(3.dp).clip(RoundedCornerShape(2.dp)).background(if (on) colors.surface else colors.primary))
                            }
                        }
                        if (app.obey.ui.theme.Design.warm) {
                            // A short plan (dinner, a call) is a dash centred under the day, in the first lane the long
                                // plans leave free, so it lines up with them and doesn't make its week taller.
                                val short = plans.firstOrNull { !it.isLong }
                                var shortShown = false
                                val dash: @Composable (app.obey.api.CalendarEvent) -> Unit = { e ->
                                    Box(Modifier.fillMaxWidth().height(3.dp), contentAlignment = Alignment.Center) {
                                        Box(Modifier.width(16.dp).height(3.dp).clip(androidx.compose.foundation.shape.CircleShape).background(app.obey.ui.plans.planTone(e, rel).dot))
                                    }
                                }
                                Column(Modifier.fillMaxWidth().padding(top = 3.dp, bottom = 2.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    lanes.forEach { lane ->
                                    val e = lane.firstOrNull { it.covers(d) }
                                    if (e == null && short != null && !shortShown) { shortShown = true; dash(short) }
                                    else if (e == null) Spacer(Modifier.height(3.dp)) else {
                                        val first = e.firstDay() >= d
                                        val last = e.lastDay() <= d
                                        val shape = androidx.compose.foundation.shape.RoundedCornerShape(
                                            topStartPercent = if (first) 50 else 0, bottomStartPercent = if (first) 50 else 0,
                                            topEndPercent = if (last) 50 else 0, bottomEndPercent = if (last) 50 else 0,
                                        )
                                        Box(Modifier.fillMaxWidth().padding(start = if (first) 6.dp else 0.dp, end = if (last) 6.dp else 0.dp).height(3.dp).clip(shape).background(app.obey.ui.plans.planTone(e, rel).dot))
                                    }
                                }
                                    if (lanes.isEmpty() || (short != null && !shortShown)) { if (short != null) dash(short) else Spacer(Modifier.height(3.dp)) }
                            }
                        }
                    }
                    }
                }
            }
        }
    }
}

/** One diamond for a day: owed if anything was missed, filled once all is done, open while some are to do. */
internal fun monthState(items: List<Occurrence>, now: Instant): DiamondState? {
    if (items.isEmpty()) return null
    val states = items.map { it.diamondState(now) }
    return when {
        DiamondState.Owed in states -> DiamondState.Owed
        states.all { it == DiamondState.Done || it == DiamondState.Off } -> DiamondState.Done
        DiamondState.Waiting in states -> DiamondState.Waiting
        else -> DiamondState.Open
    }
}
