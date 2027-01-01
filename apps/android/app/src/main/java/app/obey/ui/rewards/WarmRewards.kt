package app.obey.ui.rewards

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.Redeem
import androidx.compose.material.icons.outlined.Stars
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.obey.api.Consequence
import app.obey.api.Features
import app.obey.api.LedgerEntry
import app.obey.api.LedgerKind
import app.obey.api.Occurrence
import app.obey.api.OccurrenceStatus
import app.obey.api.Reward
import app.obey.data.Session
import app.obey.ui.common.EmptyBox
import app.obey.ui.common.SectionHeader
import app.obey.ui.common.ago
import app.obey.ui.common.parseInstant
import app.obey.ui.common.local
import app.obey.ui.today.cardSlice
import app.obey.ui.kit.EmptyState
import app.obey.ui.kit.GhostButton
import app.obey.ui.kit.GroupTitle
import app.obey.ui.kit.ListRow
import app.obey.ui.kit.PageGutter
import app.obey.ui.kit.RowButton
import app.obey.ui.kit.Summary
import app.obey.ui.kit.TextAction
import app.obey.ui.kit.rowSlice
import app.obey.ui.kit.warn
import androidx.compose.foundation.layout.Box

/**
 * Round 3 Rewards and Consequences (boards 061, 064, 067): the points in a card, what's owed or waiting, then the menu
 * or the list as cards of rows with the action on each row.
 */
internal fun LazyListScope.warmRewards(
    d: RewardsData,
    consequences: Boolean,
    features: Features,
    canManage: Boolean,
    solo: Boolean,
    session: Session?,
    domName: String,
    busy: Boolean,
    vm: RewardsViewModel,
    onAdjust: () -> Unit,
    onSpend: (Reward) -> Unit,
    onEditReward: (Reward) -> Unit,
    onEditConsequence: (Consequence) -> Unit,
    onAddWord: (LedgerEntry) -> Unit,
    onHistory: () -> Unit,
    onAssign: () -> Unit,
) {
    val me = session?.userId
    val spender = solo || !canManage
    val members = session?.relationship?.members.orEmpty()
    val earner = if (spender) me else members.firstOrNull { it.role == app.obey.api.Role.Submissive && it.userId != me }?.userId
    val owedAll = d.owed + d.excused

    if (!consequences && features.points) item(key = "w-points") {
        val balance = d.balances.firstOrNull { it.userId == earner }?.balance ?: 0
        Summary(
            "$balance",
            if (spender || earner == null) "points" else "${session?.nameOf(earner)}'s points",
            action = {
                if (canManage) GhostButton("Adjust", onAdjust)
                else Icon(Icons.Outlined.Stars, null, tint = MaterialTheme.colorScheme.warn, modifier = Modifier.size(32.dp))
            },
        )
    }

    // What's owed: on Rewards for the one who owes it, on Consequences for everyone.
    if ((consequences || spender) && owedAll.isNotEmpty()) {
        item(key = "w-h-owed") { GroupTitle("Owed", count = d.owed.size) }
        itemsIndexed(owedAll, key = { _, o -> "w-o-" + o.id }) { i, o ->
            Box(Modifier.rowSlice(i == 0, i == owedAll.lastIndex)) {
                WarmOwedRow(o, mine = o.assigneeId == me, canManage, if (canManage) "You" else domName, busy, { vm.completeOwed(o) }, { vm.excuse(o) })
            }
        }
        item(key = "w-g-owed") { Spacer(Modifier.height(24.dp)) }
    }

    // Rewards spent but not yet given.
    val waiting = if (!consequences && features.points) d.ledger.filter {
        it.kind == LedgerKind.Redemption && it.redeemedAt == null && (solo || if (canManage) it.userId != me else it.userId == me)
    } else emptyList()
    if (waiting.isNotEmpty()) {
        item(key = "w-h-waiting") { GroupTitle(if (canManage) "To give" else "Waiting on $domName", count = waiting.size) }
        itemsIndexed(waiting, key = { _, e -> "w-w-" + e.id }) { i, e ->
            Box(Modifier.rowSlice(i == 0, i == waiting.lastIndex)) {
                ListRow(
                    e.note,
                    sub = (if (canManage) "Asked ${ago(e.createdAt)}" else "${-e.delta} spent ${ago(e.createdAt)}") + (e.consequenceTitle?.let { " · out of $it" } ?: ""),
                    trailing = if (canManage) ({
                        TextAction("Add a word", { onAddWord(e) })
                        RowButton("Give it", { vm.markRedeemed(e, null) {} }, enabled = !busy)
                    }) else null,
                )
            }
        }
        item(key = "w-g-waiting") { Spacer(Modifier.height(24.dp)) }
    }

    if (!consequences && features.points) {
        item(key = "w-h-rewards") { GroupTitle(if (spender) "Spend" else "Menu") }
        if (d.rewards.isEmpty()) item(key = "w-e-rewards") { EmptyState(Icons.Outlined.Redeem, "No rewards yet") }
        val myBalance = d.balances.firstOrNull { it.userId == me }?.balance ?: 0
        itemsIndexed(d.rewards, key = { _, r -> "w-r-" + r.id }) { i, r ->
            val short = spender && myBalance < r.cost
            val notes = listOfNotNull(
                "${r.cost}",
                if (r.letsOff) "Gets ${if (spender) "you" else "them"} out of a consequence" else null,
                r.lockMinutes?.takeIf { features.chastity }?.let { "Takes ${app.obey.ui.chastity.fmtMinutes(it)} off the lock" },
                if (short) "${r.cost - myBalance} more" else null,
            ).joinToString(" · ")
            Box(Modifier.rowSlice(i == 0, i == d.rewards.lastIndex)) {
                if (canManage && !solo) ListRow(r.title, sub = notes, onClick = { onEditReward(r) }, label = "Edit ${r.title}")
                else ListRow(r.title, sub = notes, dim = short, trailing = if (short) null else ({ RowButton("Spend", { onSpend(r) }, enabled = !busy, label = "Spend ${r.cost} points on ${r.title}") }))
            }
        }
        item(key = "w-history") {
            Box(Modifier.padding(start = PageGutter - 8.dp, top = 4.dp)) { TextAction("History", onHistory) }
        }
    }

    if (consequences && features.consequences) {
        item(key = "w-h-list") { GroupTitle("List") }
        if (d.consequences.isEmpty()) item(key = "w-e-cons") { EmptyState(Icons.Outlined.Bolt, "No consequences yet") }
        itemsIndexed(d.consequences, key = { _, c -> "w-c-" + c.id }) { i, k ->
            val used = d.usedBy[k.id] ?: 0
            val notes = listOfNotNull(
                k.bodyMd.takeIf { it.isNotBlank() },
                k.lockMinutes?.takeIf { features.chastity }?.let { "adds ${app.obey.ui.chastity.fmtMinutes(it)} to the lock" },
                if (used > 0) "used by $used task${if (used == 1) "" else "s"}" else null,
            ).joinToString(" · ").ifEmpty { null }
            Box(Modifier.rowSlice(i == 0, i == d.consequences.lastIndex)) {
                ListRow(
                    k.title,
                    sub = notes,
                    trailing = { SeverityBolts(k.severity) },
                    onClick = if (canManage) ({ onEditConsequence(k) }) else null,
                    label = if (canManage) "Edit ${k.title}" else null,
                    chevron = canManage,
                )
            }
        }
        if (canManage && d.consequences.isNotEmpty()) item(key = "w-assign") {
            Box(Modifier.padding(horizontal = PageGutter, vertical = 16.dp)) { GhostButton("Assign one now", onAssign) }
        }
    }
    item(key = "w-pad") { Spacer(Modifier.height(40.dp)) }
}

/** An owed consequence as a card row: the checkbox, what it is, when; Done it or Excuse at the end. */
@Composable
private fun WarmOwedRow(
    o: Occurrence,
    mine: Boolean,
    canManage: Boolean,
    excuser: String,
    busy: Boolean,
    onDone: () -> Unit,
    onExcuse: () -> Unit,
) {
    val c = MaterialTheme.colorScheme
    val excused = o.status == OccurrenceStatus.Excused
    val due = parseInstant(o.dueAt).local().toLocalDate()
    val day = when (java.time.temporal.ChronoUnit.DAYS.between(java.time.LocalDate.now(), due)) {
        0L -> "today"
        1L -> "tomorrow"
        -1L -> "yesterday"
        else -> app.obey.ui.common.formatDate(due)
    }
    val sub = when (o.status) {
        OccurrenceStatus.Excused -> "$excuser excused it"
        OccurrenceStatus.Submitted -> "Sent for approval"
        OccurrenceStatus.Missed -> "Not done, was due $day"
        else -> "Due $day"
    }
    val canDo = mine && o.status == OccurrenceStatus.Pending && !o.proofRequired && !o.askMood && !o.asksJournal
    val canExcuse = canManage && !mine && (o.status == OccurrenceStatus.Pending || o.status == OccurrenceStatus.Missed)
    ListRow(
        o.title,
        sub = sub,
        dim = excused,
        lead = {
            app.obey.ui.kit.Check(
                on = o.status == OccurrenceStatus.Submitted,
                tone = when (o.status) {
                    OccurrenceStatus.Excused -> app.obey.ui.kit.CheckTone.Off
                    OccurrenceStatus.Submitted -> app.obey.ui.kit.CheckTone.Accent
                    else -> app.obey.ui.kit.CheckTone.Missed
                },
            )
        },
        trailing = if (canDo || canExcuse) ({
            if (canDo) RowButton("Done it", onDone, enabled = !busy)
            if (canExcuse) RowButton("Excuse", onExcuse, enabled = !busy)
        }) else null,
    )
}
