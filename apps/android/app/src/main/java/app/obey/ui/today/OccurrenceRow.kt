package app.obey.ui.today

import androidx.compose.foundation.layout.Box
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import app.obey.api.Occurrence
import app.obey.api.OccurrenceStatus
import app.obey.api.TaskStreak
import app.obey.ui.common.DiamondState

/** Actions available on an occurrence row; null hides the action. */
data class OccurrenceActions(
    val onComplete: (() -> Unit)? = null,
    /** A Dominant changing this due date's result (done, missed, excused, steps, count), as from the history. */
    val onChange: (() -> Unit)? = null,
    /** Your own Done taken back, by tapping its diamond; only while [Occurrence.canUndo]. */
    val onUndo: (() -> Unit)? = null,
    val onCompleteWithNote: (() -> Unit)? = null,
    val onReschedule: (() -> Unit)? = null,
    val onEditTask: (() -> Unit)? = null,
    val onApprove: (() -> Unit)? = null,
    val onReject: (() -> Unit)? = null,
    /** A Dominant excusing a miss: no penalty, and the streak holds. */
    val onExcuse: (() -> Unit)? = null,
    /** A Dominant leaving a miss as missed: the penalty stays and it stops needing them. */
    val onConfirmMiss: (() -> Unit)? = null,
    /** Keep the miss but drop the consequence it handed out (only when one is still to be done). */
    val onDropConsequence: (() -> Unit)? = null,
    /** A Dominant excusing a miss from the ⋯ menu; with it, Reschedule shows for the miss too. */
    val onExcuseInMenu: (() -> Unit)? = null,
    /** Skip this one due date; [skipAsks] when it goes to a Dominant to approve. */
    val onSkip: (() -> Unit)? = null,
    val skipAsks: Boolean = false,
    /** Opens the comments on this due date. */
    val onComments: (() -> Unit)? = null,
    /** A count task: a tap adds one; holding opens the dialog to change the count. */
    val onCount: (() -> Unit)? = null,
    val onCountHold: (() -> Unit)? = null,
    /** A location task: "I'm here", checking the phone's location against the place. */
    val onCheckIn: (() -> Unit)? = null,
)

@Composable
fun OccurrenceRow(
    occurrence: Occurrence,
    assigneeName: String?,
    actions: OccurrenceActions,
    modifier: Modifier = Modifier,
    /** Opens the task this occurrence belongs to. */
    onOpen: (() -> Unit)? = null,
    streak: TaskStreak? = null,
    /** Runs into a plan that nobody has sorted out yet: the title turns oxblood. */
    clash: Boolean = false,
    /** Round 3's calendar day: one line, the time at the end (board 056). */
    dense: Boolean = false,
) {
    // Round 3 draws its own row from the kit (board 012), wherever a list shows due dates.
    androidx.compose.foundation.layout.Box(modifier) { WarmOccurrenceRow(occurrence, assigneeName, actions, onOpen, clash, dense) }
}

/** Skip while it's still to come; Excuse once it's past due, since it already shows as owed (the API excuses it then). */
fun Occurrence.skipLabel(asks: Boolean): String {
    val word = if (app.obey.ui.common.parseInstant(dueAt).isAfter(java.time.Instant.now())) "Skip" else "Excuse"
    return if (asks) "Ask to ${word.lowercase()}" else word
}

/** How a task reads as a diamond: done, waiting on approval, owed (missed or overdue), excused, or still open. */
fun Occurrence.diamondState(now: java.time.Instant = java.time.Instant.now()): DiamondState = when (status) {
    OccurrenceStatus.Completed -> DiamondState.Done
    OccurrenceStatus.Submitted -> DiamondState.Waiting
    OccurrenceStatus.Missed -> DiamondState.Owed
    OccurrenceStatus.Excused -> DiamondState.Off
    else -> if (app.obey.ui.common.parseInstant(dueAt).isBefore(now)) DiamondState.Owed else DiamondState.Open
}
