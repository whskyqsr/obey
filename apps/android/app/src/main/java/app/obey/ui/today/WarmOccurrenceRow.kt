package app.obey.ui.today

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Undo
import androidx.compose.material.icons.outlined.AddComment
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.RemoveCircleOutline
import androidx.compose.material.icons.outlined.RemoveDone
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import app.obey.api.CountState
import app.obey.api.Occurrence
import app.obey.api.OccurrenceStatus
import app.obey.ui.common.DiamondState
import app.obey.ui.common.formatDue
import app.obey.ui.common.formatTime
import app.obey.ui.common.local
import app.obey.ui.common.parseInstant
import app.obey.ui.kit.Check
import app.obey.ui.kit.CheckTone
import app.obey.ui.kit.KitType
import app.obey.ui.kit.ListRow

/**
 * A task's due date as a round 3 row (board 012): the kit's [ListRow] with a [Check], or for a counted task the
 * "5/8" box and a +1 button, or a place's ring; the time and what else it asks in the line under the title, and
 * today's time at the end. [OccurrenceRow] hands over to this whenever the preview is on, so every list that shows
 * due dates (Today, the calendar's open day, Needs you) gets it.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun WarmOccurrenceRow(
    occurrence: Occurrence,
    assigneeName: String?,
    actions: OccurrenceActions,
    onOpen: (() -> Unit)?,
    clash: Boolean,
    dense: Boolean = false,
) {
    val o = occurrence
    val c = MaterialTheme.colorScheme
    val done = o.status == OccurrenceStatus.Completed || o.status == OccurrenceStatus.Excused
    val dueToday = parseInstant(o.dueAt).local().toLocalDate() == java.time.LocalDate.now()
    val place = app.obey.ui.location.LocalPlaces.current[o.placeId]
    val missed = o.status == OccurrenceStatus.Missed || o.diamondState() == DiamondState.Owed
    val sub = buildList {
        if (o.isCounted) add(o.countLine)
        if (o.isPlaced) app.obey.ui.location.placeLine(o, place)?.let { add(it) }
        if (!o.isStaying && !o.isCounted && !dense) add(if (dueToday) formatTime(o.dueAt) else formatDue(o.dueAt))
        if (o.status == OccurrenceStatus.Pending && o.isRitual && !dense) add(if (o.stepsDone.isEmpty()) "${o.steps.size} steps" else o.stepProgress)
        if (o.status == OccurrenceStatus.Pending && o.diamondState() == DiamondState.Owed) add("Overdue")
        if (o.rescheduled) add("moved")
        if (assigneeName != null) add(assigneeName)
        if (o.status == OccurrenceStatus.Pending && actions.onComplete != null && !o.isOpen()) add(o.opensLabel())
        if (o.waitingToSync) add("waiting to sync")
        when (o.status) {
            OccurrenceStatus.Submitted -> add("waiting for approval")
            OccurrenceStatus.Missed -> if (!o.isCounted && o.leftAt == null) add("missed")
            OccurrenceStatus.Excused -> add("excused")
            else -> Unit
        }
        o.mood?.let { add("felt ${app.obey.ui.common.moodLabel(it).lowercase()}") }
        if (o.commentCount > 0) add("${o.commentCount} ${if (o.commentCount == 1) "comment" else "comments"}")
    }.joinToString(" · ").ifEmpty { null }?.takeUnless { dense && o.status == OccurrenceStatus.Pending && !o.isCounted }

    val canComplete = actions.onComplete != null && o.status == OccurrenceStatus.Pending && o.isOpen()
    val canUndo = actions.onUndo != null && o.canUndo
    // A Dominant's tap on someone's finished task opens Change.
    val canChange = !canComplete && !canUndo && actions.onChange != null
    val lead: @Composable () -> Unit = {
        when {
            o.isPlaced && (o.status == OccurrenceStatus.Pending || o.leftAt != null) -> app.obey.ui.location.PlaceRing(o, actions.onCheckIn)
            o.isCounted -> CountBox(o, actions.onCount, actions.onCountHold)
            else -> IconButton(
                onClick = { if (canUndo) actions.onUndo?.invoke() else if (canChange) actions.onChange?.invoke() else actions.onComplete?.invoke() },
                enabled = canComplete || canUndo || canChange,
                modifier = Modifier.size(40.dp).padding(0.dp).semantics {
                    contentDescription = when (o.status) {
                        OccurrenceStatus.Completed -> if (canUndo) "Completed. Mark not done" else "Completed"
                        OccurrenceStatus.Submitted -> if (canUndo) "Waiting for approval. Mark not done" else "Waiting for approval"
                        OccurrenceStatus.Missed -> "Missed"
                        OccurrenceStatus.Excused -> "Excused"
                        else -> if (o.isRitual) "Start" else "Mark done"
                    }
                },
            ) {
                Check(
                    on = o.status == OccurrenceStatus.Completed || o.status == OccurrenceStatus.Submitted,
                    tone = when (o.status) {
                        OccurrenceStatus.Missed -> CheckTone.Missed
                        OccurrenceStatus.Excused -> CheckTone.Off
                        else -> CheckTone.Accent
                    },
                )
            }
        }
    }
    ListRow(
        title = o.title,
        sub = sub,
        lead = lead,
        onClick = onOpen,
        dim = done && !o.isCounted,
        subColor = if (o.status == OccurrenceStatus.Missed || o.countState() == CountState.Over) c.error else null,
        danger = clash,
        dense = dense,
        trailing = {
            when {
                actions.onExcuse != null || actions.onConfirmMiss != null -> Row {
                    actions.onExcuse?.let { IconButton(onClick = it) { Icon(Icons.Outlined.RemoveCircleOutline, "Excuse: no penalty") } }
                    actions.onDropConsequence?.let { IconButton(onClick = it) { Icon(Icons.Outlined.RemoveDone, "Drop “${o.missConsequence}”: it stays missed") } }
                    actions.onConfirmMiss?.let { IconButton(onClick = it) { Icon(Icons.Outlined.Check, "Accept: it stays missed") } }
                }
                actions.onApprove != null || actions.onReject != null -> Row {
                    actions.onComments?.let { IconButton(onClick = it) { Icon(Icons.Outlined.AddComment, "Comment") } }
                    actions.onReject?.let { IconButton(onClick = it) { Icon(Icons.AutoMirrored.Outlined.Undo, "Send back") } }
                    actions.onApprove?.let { IconButton(onClick = it) { Icon(Icons.Outlined.TaskAlt, "Approve") } }
                }
                // Board 012: a counted task adds one from its row.
                o.isCounted && actions.onCount != null && o.status == OccurrenceStatus.Pending -> PlusOne(o.title, actions.onCount)
                dense && !o.isStaying -> Text(formatTime(o.dueAt), style = KitType.rowSub, color = c.outline)
                dueToday && !o.isStaying && !o.isCounted && formatTime(o.dueAt) != "All day" -> Text(
                    parseInstant(o.dueAt).local().toLocalTime().format(SHORT_TIME),
                    style = KitType.rowSub.copy(fontWeight = FontWeight.SemiBold),
                    color = if (missed && o.status != OccurrenceStatus.Completed) c.error else c.onSurfaceVariant,
                )
                else -> Unit
            }
        },
    )
}

private val SHORT_TIME = java.time.format.DateTimeFormatter.ofPattern("h:mm")

/** Board 012's "5/8" box in the tick box's place: a tap adds one, holding changes the count. */
@OptIn(ExperimentalFoundationApi::class)
@Composable
internal fun CountBox(o: Occurrence, onTap: (() -> Unit)?, onHold: (() -> Unit)?) {
    val c = MaterialTheme.colorScheme
    val target = o.countMin ?: o.countMax ?: 1
    val state = o.countState()
    val met = o.status == OccurrenceStatus.Completed && state == CountState.Ok
    val shape = MaterialTheme.shapes.extraSmall
    Box(Modifier.size(40.dp), contentAlignment = Alignment.Center) {
        Box(
            Modifier
                .sizeIn(minWidth = 26.dp, minHeight = 22.dp)
                .clip(shape)
                .then(if (met) Modifier.border(1.5.dp, c.primary, shape) else Modifier.border(1.5.dp, if (state == CountState.Over) c.error else c.outline, shape))
                .combinedClickable(
                    enabled = onTap != null || onHold != null,
                    onClickLabel = if (onTap != null) "Add one" else "Change the count",
                    onLongClickLabel = if (onHold != null) "Change the count" else null,
                    onClick = { (onTap ?: onHold)?.invoke() },
                    onLongClick = onHold,
                )
                .semantics { contentDescription = "${o.title}: ${o.countLine}" }
                .padding(horizontal = 3.dp, vertical = 2.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                "${o.count}/$target",
                style = KitType.meta.copy(fontWeight = FontWeight.SemiBold),
                color = when {
                    met -> c.primary
                    state == CountState.Over -> c.error
                    else -> c.onSurfaceVariant
                },
            )
        }
    }
}

/** Board 012's outlined "+1" at the end of a counted task's row. */
@Composable
private fun PlusOne(title: String, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    val shape = MaterialTheme.shapes.extraLarge
    Box(
        Modifier
            .clip(shape)
            .border(1.dp, c.primary, shape)
            .clickable(onClick = onClick)
            .semantics { contentDescription = "Add one to “$title”" }
            .padding(horizontal = 14.dp, vertical = 6.dp),
    ) { Text("+1", style = KitType.meta.copy(fontWeight = FontWeight.SemiBold), color = c.primary) }
}
