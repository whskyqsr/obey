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
import app.obey.ui.theme.WarmGold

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
        val c = MaterialTheme.colorScheme
        val balance = d.balances.firstOrNull { it.userId == earner }?.balance ?: 0
        Row(
            Modifier.padding(horizontal = 20.dp).padding(top = 4.dp, bottom = 8.dp).fillMaxWidth()
                .clip(MaterialTheme.shapes.large).background(c.surfaceContainerLowest).border(1.dp, c.outlineVariant, MaterialTheme.shapes.large)
                .padding(horizontal = 20.dp, vertical = 18.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text("$balance", style = MaterialTheme.typography.headlineLarge.copy(fontSize = 52.sp, lineHeight = 52.sp), color = c.onSurface)
            Text(
                if (spender || earner == null) "points" else "${session?.nameOf(earner)}'s points",
                style = MaterialTheme.typography.bodyMedium,
                color = c.outline,
                modifier = Modifier.weight(1f).padding(top = 18.dp),
            )
            if (canManage) OutlinedButton(onClick = onAdjust, shape = MaterialTheme.shapes.medium) { Text("Adjust") }
            else Icon(Icons.Outlined.Stars, null, tint = WarmGold, modifier = Modifier.size(32.dp))
        }
    }

    // What's owed: on Rewards for the one who owes it, on Consequences for everyone.
    if ((consequences || spender) && owedAll.isNotEmpty()) {
        item(key = "w-h-owed") { SectionHeader("Owed", trailing = "${d.owed.size}") }
        itemsIndexed(owedAll, key = { _, o -> "w-o-" + o.id }) { i, o ->
            WarmOwedRow(o, i == 0, i == owedAll.lastIndex, mine = o.assigneeId == me, canManage, if (canManage) "You" else domName, busy, { vm.completeOwed(o) }, { vm.excuse(o) })
        }
    }

    // Rewards spent but not yet given.
    val waiting = if (!consequences && features.points) d.ledger.filter {
        it.kind == LedgerKind.Redemption && it.redeemedAt == null && (solo || if (canManage) it.userId != me else it.userId == me)
    } else emptyList()
    if (waiting.isNotEmpty()) {
        item(key = "w-h-waiting") { SectionHeader(if (canManage) "To give" else "Waiting on $domName", trailing = "${waiting.size}") }
        itemsIndexed(waiting, key = { _, e -> "w-w-" + e.id }) { i, e ->
            val c = MaterialTheme.colorScheme
            Row(
                Modifier.fillMaxWidth().cardSlice(i == 0, i == waiting.lastIndex, c.surfaceContainerLowest, c.outlineVariant).padding(horizontal = 12.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Column(Modifier.weight(1f)) {
                    Text(e.note, style = MaterialTheme.typography.bodyLarge)
                    Text(
                        (if (canManage) "Asked ${ago(e.createdAt)}" else "${-e.delta} spent ${ago(e.createdAt)}") + (e.consequenceTitle?.let { " · out of $it" } ?: ""),
                        style = MaterialTheme.typography.bodySmall,
                        color = c.outline,
                    )
                }
                if (canManage) {
                    TextButton(onClick = { onAddWord(e) }) { Text("Add a word") }
                    RowButton("Give it", !busy) { vm.markRedeemed(e, null) {} }
                }
            }
        }
    }

    if (!consequences && features.points) {
        item(key = "w-h-rewards") { SectionHeader(if (spender) "Spend" else "Menu") }
        if (d.rewards.isEmpty()) item(key = "w-e-rewards") { EmptyBox("No rewards yet", icon = Icons.Outlined.Redeem) }
        val myBalance = d.balances.firstOrNull { it.userId == me }?.balance ?: 0
        itemsIndexed(d.rewards, key = { _, r -> "w-r-" + r.id }) { i, r ->
            val c = MaterialTheme.colorScheme
            val dim = spender && myBalance < r.cost
            val notes = listOfNotNull(
                "${r.cost}",
                if (r.letsOff) "Gets ${if (spender) "you" else "them"} out of a consequence" else null,
                r.lockMinutes?.takeIf { features.chastity }?.let { "Takes ${app.obey.ui.chastity.fmtMinutes(it)} off the lock" },
            )
            Row(
                Modifier.fillMaxWidth().cardSlice(i == 0, i == d.rewards.lastIndex, c.surfaceContainerLowest, c.outlineVariant)
                    .then(if (canManage && !solo) Modifier.clickable(onClickLabel = "Edit") { onEditReward(r) } else Modifier)
                    .heightIn(min = 64.dp).padding(horizontal = 12.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Column(Modifier.weight(1f)) {
                    Text(r.title, style = MaterialTheme.typography.bodyLarge, color = if (dim) c.outline else c.onSurface)
                    Text(notes.joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = c.outline)
                }
                when {
                    canManage && !solo -> Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null, tint = c.outline)
                    !dim -> RowButton("Spend", !busy) { onSpend(r) }
                }
            }
        }
        item(key = "w-history") {
            TextButton(onClick = onHistory, modifier = Modifier.padding(start = 12.dp, top = 4.dp)) { Text("History") }
        }
    }

    if (consequences && features.consequences) {
        item(key = "w-h-list") { SectionHeader("List") }
        if (d.consequences.isEmpty()) item(key = "w-e-cons") { EmptyBox("No consequences yet", icon = Icons.Outlined.Bolt) }
        itemsIndexed(d.consequences, key = { _, c -> "w-c-" + c.id }) { i, k ->
            val c = MaterialTheme.colorScheme
            val used = d.usedBy[k.id] ?: 0
            val notes = listOfNotNull(
                k.bodyMd.takeIf { it.isNotBlank() },
                k.lockMinutes?.takeIf { features.chastity }?.let { "adds ${app.obey.ui.chastity.fmtMinutes(it)} to the lock" },
                if (used > 0) "used by $used task${if (used == 1) "" else "s"}" else null,
            )
            Row(
                Modifier.fillMaxWidth().cardSlice(i == 0, i == d.consequences.lastIndex, c.surfaceContainerLowest, c.outlineVariant)
                    .then(if (canManage) Modifier.clickable(onClickLabel = "Edit") { onEditConsequence(k) } else Modifier)
                    .heightIn(min = 56.dp).padding(horizontal = 12.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Column(Modifier.weight(1f)) {
                    Text(k.title, style = MaterialTheme.typography.bodyLarge)
                    if (notes.isNotEmpty()) Text(notes.joinToString(" · "), style = MaterialTheme.typography.bodySmall, color = c.outline, maxLines = 1)
                }
                SeverityBolts(k.severity)
                if (canManage) Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null, tint = c.outline)
            }
        }
        if (canManage && d.consequences.isNotEmpty()) item(key = "w-assign") {
            OutlinedButton(onClick = onAssign, shape = MaterialTheme.shapes.medium, modifier = Modifier.padding(horizontal = 20.dp, vertical = 16.dp).height(44.dp)) { Text("Assign one now") }
        }
    }
    item(key = "w-pad") { Spacer(Modifier.height(40.dp)) }
}

/** The small filled accent button at the end of a row. */
@Composable
private fun RowButton(label: String, enabled: Boolean, onClick: () -> Unit) {
    androidx.compose.material3.Button(
        onClick = onClick,
        enabled = enabled,
        shape = MaterialTheme.shapes.medium,
        contentPadding = ButtonDefaults.ContentPadding.let { androidx.compose.foundation.layout.PaddingValues(horizontal = 16.dp, vertical = 8.dp) },
        modifier = Modifier.height(36.dp),
    ) { Text(label) }
}

/** An owed consequence as a card row: the checkbox, what it is, when; Done it or Excuse at the end. */
@Composable
private fun WarmOwedRow(
    o: Occurrence,
    first: Boolean,
    last: Boolean,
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
    Row(
        Modifier.fillMaxWidth().cardSlice(first, last, c.surfaceContainerLowest, c.outlineVariant).padding(horizontal = 12.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        app.obey.ui.common.Diamond(
            when (o.status) {
                OccurrenceStatus.Excused -> app.obey.ui.common.DiamondState.Off
                OccurrenceStatus.Submitted -> app.obey.ui.common.DiamondState.Waiting
                else -> app.obey.ui.common.DiamondState.Owed
            },
            size = 16.dp,
        )
        Column(Modifier.weight(1f)) {
            Text(o.title, style = MaterialTheme.typography.bodyLarge, color = if (excused) c.outline else c.onSurface)
            Text(sub, style = MaterialTheme.typography.bodySmall, color = c.outline)
        }
        if (canDo) RowButton("Done it", !busy, onDone)
        if (canExcuse) RowButton("Excuse", !busy, onExcuse)
    }
}
