package app.obey.ui.today

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.ChatBubbleOutline
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Checklist
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.EventRepeat
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Pause
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.automirrored.outlined.Redo
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.obey.api.Occurrence
import app.obey.api.OccurrenceStatus
import app.obey.api.ReschedulePolicy
import app.obey.data.Session
import app.obey.ui.common.formatDate
import app.obey.ui.common.formatTime
import app.obey.ui.common.local
import app.obey.ui.common.parseInstant

/** One-tap amounts of more time (round 3 boards 014 and 022), in minutes. */
val QUICK_MOVES = listOf("30 min" to 30L, "1 hour" to 60L, "2 hours" to 120L, "Tomorrow" to 24 * 60L)

private fun subBlocked(session: Session?) = session?.canManage != true && session?.relationship?.reschedulePolicy == ReschedulePolicy.DominantOnly

/**
 * Tapping a task row in round 3 (boards 014 and 036): what it is, the main action, one-tap more time, and every other
 * action as a tile. Swipes stay the quick way; this is the full list. Built from the row's own [OccurrenceActions].
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
fun TaskPanel(
    o: Occurrence,
    actions: OccurrenceActions,
    session: Session?,
    onDismiss: () -> Unit,
    onQuickMove: (Long) -> Unit,
    onPickTime: () -> Unit,
    onDoneFor: (() -> Unit)?,
    onHistory: () -> Unit,
    onPause: (() -> Unit)?,
    onSteps: (() -> Unit)?,
) {
    val c = MaterialTheme.colorScheme
    val mine = o.assigneeId == session?.userId
    val isDom = session?.canManage == true
    val pending = o.status == OccurrenceStatus.Pending
    val due = parseInstant(o.dueAt).local()
    val whenText = (if (due.toLocalDate() == java.time.LocalDate.now()) "Today" else formatDate(due.toLocalDate())) + " " + formatTime(o.dueAt)
    val sub = listOfNotNull(
        if (mine) null else session?.nameOf(o.assigneeId),
        whenText,
        if (o.isRitual) "${o.steps.size} steps" else null,
        if (o.points != 0) "${if (o.points > 0) "+" else ""}${o.points} points" else null,
        when (o.status) {
            OccurrenceStatus.Missed -> "Missed"
            OccurrenceStatus.Submitted -> "Waiting for approval"
            OccurrenceStatus.Completed -> "Done"
            OccurrenceStatus.Excused -> "Excused"
            else -> null
        },
    ).joinToString(" · ")
    val close = { f: () -> Unit -> { onDismiss(); f() } }
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.padding(horizontal = 20.dp).padding(bottom = 28.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Column {
                Text(o.title, style = MaterialTheme.typography.titleLarge.copy(fontSize = 22.sp))
                Text(sub, style = MaterialTheme.typography.bodyMedium, color = c.outline)
            }
            val doneAction = when {
                mine && pending && o.isOpen() && actions.onComplete != null -> actions.onComplete
                isDom && !mine && pending -> onDoneFor
                else -> null
            }
            doneAction?.let { run ->
                Button(onClick = close(run), shape = MaterialTheme.shapes.medium, modifier = Modifier.fillMaxWidth().height(48.dp)) {
                    Icon(if (o.isRitual && mine) Icons.Outlined.PlayArrow else Icons.Outlined.CheckCircle, null, Modifier.size(20.dp))
                    Spacer(Modifier.width(8.dp))
                    Text(if (o.isRitual && mine) "Start" else if (mine) "Done" else "Mark done for ${session?.nameOf(o.assigneeId)}")
                }
            }
            if (mine && o.canUndo && actions.onUndo != null) {
                OutlinedButton(onClick = close(actions.onUndo), shape = MaterialTheme.shapes.medium, modifier = Modifier.fillMaxWidth().height(48.dp)) { Text("Mark not done") }
            }
            if (isDom && !mine && o.status == OccurrenceStatus.Missed) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    actions.onConfirmMiss?.let { Button(onClick = close(it), shape = MaterialTheme.shapes.medium) { Text("Keep as missed") } }
                    actions.onExcuse?.let { OutlinedButton(onClick = close(it), shape = MaterialTheme.shapes.medium) { Text("Excuse") } }
                }
            }
            if (pending && (mine || isDom) && !subBlocked(session)) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(if (mine) "More time" else "Move it", style = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp), color = c.outline)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        QUICK_MOVES.forEach { (label, minutes) -> PanelChip(label) { onDismiss(); onQuickMove(minutes) } }
                        PanelChip("Pick a time") { onDismiss(); onPickTime() }
                    }
                }
            }
            val tiles = buildList<Triple<ImageVector, String, () -> Unit>> {
                actions.onSkip?.let { add(Triple(Icons.AutoMirrored.Outlined.Redo, o.skipLabel(actions.skipAsks), it)) }
                onSteps?.let { add(Triple(Icons.Outlined.Checklist, "Steps", it)) }
                actions.onEditTask?.let { add(Triple(Icons.Outlined.Edit, "Edit", it)) }
                actions.onComments?.let { add(Triple(Icons.Outlined.ChatBubbleOutline, "Comment", it)) }
                add(Triple(Icons.Outlined.History, "History", onHistory))
                onPause?.let { add(Triple(Icons.Outlined.Pause, "Pause", it)) }
            }
            val iconsOnly = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp < 600
            app.obey.ui.kit.TileGrid(tiles.map { if (iconsOnly) "" else it.second }, MaterialTheme.typography.bodySmall) { i, m ->
                val (icon, label, run) = tiles[i]
                PanelTile(icon, label, m, close(run))
            }
        }
    }
}

@Composable
private fun PanelChip(label: String, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Text(
        label,
        style = MaterialTheme.typography.bodyMedium,
        modifier = Modifier.clip(RoundedCornerShape(50)).border(1.dp, c.outline.copy(alpha = 0.5f), RoundedCornerShape(50)).clickable(onClick = onClick).padding(horizontal = 14.dp, vertical = 8.dp),
    )
}

@Composable
private fun PanelTile(icon: ImageVector, label: String, modifier: Modifier, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val phone = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp < 600
    Surface(
        onClick = onClick,
        shape = MaterialTheme.shapes.large,
        color = c.surfaceContainerLowest,
        border = androidx.compose.foundation.BorderStroke(1.dp, c.outlineVariant),
        modifier = modifier.height(if (phone) 56.dp else 68.dp),
    ) {
        // Phones show the icon alone (Jake, Jan 1): five labels across were too tight. Its name is still read aloud.
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            Icon(icon, if (phone) label else null, tint = c.primary, modifier = Modifier.size(22.dp))
            if (!phone) Text(label, style = MaterialTheme.typography.bodySmall, maxLines = 1, softWrap = false)
        }
    }
}

/** Round 3's More time panel (board 022): four big choices that act at once, then the full sheet and the whole day. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MoreTimePanel(o: Occurrence, session: Session?, onDismiss: () -> Unit, onQuickMove: (Long) -> Unit, onPickTime: () -> Unit, onWholeDay: (() -> Unit)?) {
    val c = MaterialTheme.colorScheme
    val mine = o.assigneeId == session?.userId
    val isDom = session?.canManage == true
    val domName = session?.partners?.firstOrNull { it.role == app.obey.api.Role.Dominant }?.displayName ?: "your Dominant"
    val policy = session?.relationship?.reschedulePolicy
    val blocked = subBlocked(session)
    val note = when {
        isDom || !mine -> "Tap one and it moves."
        policy == ReschedulePolicy.Request -> "Tap one and $domName is asked."
        policy == ReschedulePolicy.Allowance -> "Tap one and it moves. ${session?.relationship?.weeklyDelayAllowance ?: 0} free moves a week, then $domName is asked."
        else -> "Only $domName can move deadlines here."
    }
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.padding(horizontal = 20.dp).padding(bottom = 28.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text(if (mine) "More time for ${o.title}" else "Move ${o.title}", style = MaterialTheme.typography.titleLarge.copy(fontSize = 22.sp))
            QUICK_MOVES.chunked(2).forEach { pair ->
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    pair.forEach { (label, minutes) ->
                        Surface(
                            onClick = { onDismiss(); onQuickMove(minutes) },
                            enabled = !blocked,
                            shape = MaterialTheme.shapes.large,
                            color = c.surfaceContainerHigh,
                            modifier = Modifier.weight(1f).height(64.dp),
                        ) {
                            Row(horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                                Text(label, style = MaterialTheme.typography.titleMedium, color = if (blocked) c.outline else c.onSurface)
                            }
                        }
                    }
                }
            }
            Text(note, style = MaterialTheme.typography.bodySmall, color = if (blocked) c.error else c.outline)
            Column(Modifier.fillMaxWidth().clip(MaterialTheme.shapes.large).border(1.dp, c.outlineVariant, MaterialTheme.shapes.large)) {
                PanelRow(Icons.Outlined.Schedule, "Pick a time", enabled = !blocked) { onDismiss(); onPickTime() }
                onWholeDay?.let {
                    androidx.compose.material3.HorizontalDivider(color = c.outlineVariant, modifier = Modifier.padding(horizontal = 16.dp))
                    PanelRow(Icons.Outlined.EventRepeat, "Everything today instead") { onDismiss(); it() }
                }
            }
        }
    }
}

@Composable
private fun PanelRow(icon: ImageVector, label: String, enabled: Boolean = true, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().clickable(enabled = enabled, onClick = onClick).padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(icon, null, tint = c.primary)
        Text(label, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f), color = if (enabled) c.onSurface else c.outline)
        Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null, tint = c.outline)
    }
}
