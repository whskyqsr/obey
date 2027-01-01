package app.obey.ui.today

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.offset
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.unit.IntOffset
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlinx.coroutines.launch
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.ExpandLess
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.MoreTime
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.CustomAccessibilityAction
import androidx.compose.ui.semantics.customActions
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import app.obey.api.Occurrence
import app.obey.api.OccurrenceStatus
import app.obey.ui.common.LocalFeatures
import app.obey.ui.common.parseInstant
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.format.DateTimeFormatter

/** What a swipe does: its word, its icon, and whether it's the ink one (Done) or a quiet one. */
data class SwipeAction(val label: String, val icon: androidx.compose.ui.graphics.vector.ImageVector, val ink: Boolean = false, val run: () -> Unit)

/**
 * A row that swipes, like Gmail: right for [start] (Done for your own, Skip or Excuse for a Dominant), left for [end]
 * (More time or Reschedule). Only distance counts, never speed: the finger has to carry the row [SWIPE_TRIGGER] of
 * its width, and a tick and the label going solid say when letting go will act. A flick or a brush of the thumb
 * springs back and does nothing. Whatever the swipe started takes it from there.
 */
@Composable
fun SwipeableRow(start: SwipeAction?, end: SwipeAction?, content: @Composable () -> Unit) {
    if (start == null && end == null) {
        content()
        return
    }
    val startNow by rememberUpdatedState(start)
    val endNow by rememberUpdatedState(end)
    val scope = rememberCoroutineScope()
    val haptics = LocalHapticFeedback.current
    val offset = remember { Animatable(0f) }
    var width by remember { mutableIntStateOf(0) }
    val trigger = width * SWIPE_TRIGGER
    val armed = trigger > 0f && abs(offset.value) >= trigger
    val colors = MaterialTheme.colorScheme
    Box(
        Modifier
            .fillMaxWidth()
            .onSizeChanged { width = it.width }
            .semantics {
                customActions = listOfNotNull(start, end).map { a -> CustomAccessibilityAction(a.label) { a.run(); true } }
            }
            .pointerInput(start != null, end != null) {
                fun clamp(v: Float): Float {
                    val reach = size.width * SWIPE_REACH
                    return v.coerceIn(if (endNow != null) -reach else 0f, if (startNow != null) reach else 0f)
                }
                // The finger's position lives here, not in the animation, so the lift reads where the finger really was.
                var x = 0f
                detectHorizontalDragGestures(
                    onDragStart = { x = offset.value },
                    onDragEnd = {
                        val t = size.width * SWIPE_TRIGGER
                        if (x >= t) startNow?.run?.invoke() else if (x <= -t) endNow?.run?.invoke()
                        x = 0f
                        scope.launch { offset.animateTo(0f) }
                    },
                    onDragCancel = {
                        x = 0f
                        scope.launch { offset.animateTo(0f) }
                    },
                ) { change, dx ->
                    change.consume()
                    val before = x
                    x = clamp(x + dx)
                    val t = size.width * SWIPE_TRIGGER
                    if ((abs(before) < t) != (abs(x) < t)) haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    val to = x
                    scope.launch { offset.snapTo(to) }
                }
            },
    ) {
        val fromStart = offset.value > 0f
        val a = if (offset.value == 0f) null else if (fromStart) start else end
        if (a != null) {
            // Faint until letting go would act, then solid (ink for Done), so a short swipe looks as harmless as it is.
            val tint = when {
                !armed -> colors.onSurfaceVariant
                a.ink -> colors.surface
                else -> colors.onSurface
            }
            Row(
                Modifier
                    .matchParentSize()
                    .background(if (a.ink && armed) colors.onSurface else colors.surfaceContainerHigh)
                    .padding(horizontal = 24.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = if (fromStart) Arrangement.Start else Arrangement.End,
            ) {
                if (fromStart) {
                    Icon(a.icon, null, tint = tint)
                    Text("  ${a.label}", color = tint, style = MaterialTheme.typography.labelLarge)
                } else {
                    Text("${a.label}  ", color = tint, style = MaterialTheme.typography.labelLarge)
                    Icon(a.icon, null, tint = tint)
                }
            }
        }
        // Round 3 rows sit in a white card, so the row's own fill is the card's.
        Box(Modifier.offset { IntOffset(offset.value.roundToInt(), 0) }.background(if (app.obey.ui.theme.Design.warm) colors.surfaceContainerLowest else colors.surface)) { content() }
    }
}

/** How far a row must travel, as a share of its width, before letting go acts. Web's TaskRow uses the same. */
const val SWIPE_TRIGGER = 0.4f

/** How far a row can be pulled, as a share of its width. */
private const val SWIPE_REACH = 0.6f

/** "1 of 5 done", what's next and the points still on the table today. */
@Composable
fun ProgressCard(today: List<Occurrence>, showNext: Boolean = true) {
    val done = today.count { it.status == OccurrenceStatus.Completed || it.status == OccurrenceStatus.Submitted }
    val open = today.filter { it.status == OccurrenceStatus.Pending }
    val now = Instant.now()
    val next = open.firstOrNull { !parseInstant(it.dueAt).isBefore(now) }
    val left = open.sumOf { maxOf(0, it.points) }
    val showPoints = LocalFeatures.current.points
    val colors = MaterialTheme.colorScheme
    // Letters: the count in the serif and a thin ink line, not a ring. Progress is a glance, not the point.
    Column(Modifier.padding(horizontal = 16.dp, vertical = 8.dp).fillMaxWidth()) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
            Text(
                if (done == today.size) "All done for today" else "$done of ${today.size} done",
                style = MaterialTheme.typography.headlineSmall,
                color = colors.onSurface,
                modifier = Modifier.weight(1f),
            )
            if (showPoints && left > 0) Text("$left pts left", style = MaterialTheme.typography.bodySmall, color = colors.outline)
        }
        Box(Modifier.padding(top = 8.dp).fillMaxWidth().height(2.dp).background(colors.outlineVariant)) {
            Box(Modifier.fillMaxWidth(if (today.isEmpty()) 0f else done.toFloat() / today.size).height(2.dp).background(colors.onSurface))
        }
        val line = if (!showNext) null else next?.let { "Next: ${it.title} in ${untilText(Duration.between(now, parseInstant(it.dueAt)))}" }
            ?: if (open.isNotEmpty()) "${open.size} still open" else null
        if (line != null) Text(line, style = MaterialTheme.typography.bodyMedium, color = colors.onSurfaceVariant, modifier = Modifier.padding(top = 8.dp))
    }
}

private fun untilText(d: Duration): String {
    val h = d.toHours()
    val m = d.toMinutes() % 60
    return when {
        h >= 1 && m > 0 -> "${h}h ${m}m"
        h >= 1 -> "${h}h"
        else -> "${maxOf(1, d.toMinutes())}m"
    }
}

/** A later day, collapsed to its task names until opened. */
@Composable
fun LaterDay(day: LocalDate, items: List<Occurrence>, row: @Composable (Occurrence) -> Unit) {
    var open by rememberSaveable(day.toString()) { mutableStateOf(false) }
    val label = if (day == LocalDate.now().plusDays(1)) "Tomorrow" else day.format(DateTimeFormatter.ofPattern("EEEE, MMM d"))
    Column(
        Modifier
            .padding(horizontal = 16.dp, vertical = 4.dp)
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.surfaceContainerLow, RoundedCornerShape(16.dp)),
    ) {
        Row(
            Modifier.fillMaxWidth().clickable { open = !open }.padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text("$label · ${items.size} ${if (items.size == 1) "task" else "tasks"}", style = MaterialTheme.typography.titleMedium)
                if (!open) {
                    Text(
                        items.joinToString(", ") { it.title },
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                    )
                }
            }
            Icon(if (open) Icons.Outlined.ExpandLess else Icons.Outlined.ExpandMore, if (open) "Collapse" else "Expand")
        }
        AnimatedVisibility(open) {
            Column { items.forEach { row(it) } }
        }
    }
}

/**
 * At the top of Today in an ended dynamic, which only opens when someone picks it from Past dynamics: when it ended,
 * opening Your dynamic, and Close back to the live one (or to starting one).
 */
@Composable
fun EndedBanner(rel: app.obey.api.Relationship, onOpen: () -> Unit, onClose: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.padding(horizontal = 16.dp)) {
        Row(Modifier.fillMaxWidth().height(48.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(androidx.compose.material.icons.Icons.Outlined.Inventory2, null, Modifier.size(20.dp), tint = c.onSurfaceVariant)
            androidx.compose.foundation.layout.Spacer(Modifier.width(12.dp))
            Text(
                "${endedOn(rel)} · read-only",
                style = MaterialTheme.typography.bodyMedium,
                color = c.onSurfaceVariant,
                modifier = Modifier.weight(1f).clickable(onClick = onOpen).padding(vertical = 12.dp),
            )
            androidx.compose.material3.TextButton(onClick = onClose) { Text("Close") }
        }
        androidx.compose.material3.HorizontalDivider(color = c.outlineVariant)
    }
}

/** "Ended Oct 20, 2026". */
fun endedOn(rel: app.obey.api.Relationship): String {
    val on = rel.endedAt?.let {
        runCatching {
            java.time.OffsetDateTime.parse(it).atZoneSameInstant(java.time.ZoneId.systemDefault()).toLocalDate()
                .format(java.time.format.DateTimeFormatter.ofLocalizedDate(java.time.format.FormatStyle.MEDIUM))
        }.getOrNull()
    }
    return if (on != null) "Ended $on" else "Ended"
}

/** No signal: Today is the copy saved at [savedAt], and anything marked done waits on the phone. */
@Composable
fun OfflineBanner(savedAt: java.time.Instant) {
    androidx.compose.material3.Surface(
        color = MaterialTheme.colorScheme.surface,
        contentColor = MaterialTheme.colorScheme.onSurfaceVariant,
        border = androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
        shape = androidx.compose.foundation.shape.RoundedCornerShape(8.dp),
        modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
    ) {
        Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(androidx.compose.material.icons.Icons.Outlined.CloudOff, null)
            androidx.compose.foundation.layout.Spacer(Modifier.width(12.dp))
            Text(
                "You're offline. This is Today as of ${app.obey.ui.common.formatDateTime(savedAt.toString())}. Tasks you finish sync when you're back.",
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.weight(1f),
            )
        }
    }
}
