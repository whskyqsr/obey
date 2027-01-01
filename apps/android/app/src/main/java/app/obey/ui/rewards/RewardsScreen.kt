package app.obey.ui.rewards

import app.obey.ui.common.Sheet
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.foundation.layout.size
import app.obey.ui.common.LocalFeatures
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.ui.semantics.Role
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material.icons.outlined.History
import androidx.compose.material.icons.outlined.Redeem
import androidx.compose.material3.AlertDialog
import app.obey.ui.common.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import app.obey.ui.common.ChoiceChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import app.obey.ui.common.LettersField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.obey.api.Consequence
import app.obey.api.Reward
import app.obey.ui.common.ErrorBox
import app.obey.ui.common.Load
import app.obey.ui.common.LoadingBox
import app.obey.ui.common.MessageEffect
import app.obey.ui.common.formatDateTime
import app.obey.ui.common.signed
import app.obey.ui.tasks.NumberField

private data class Editing<T>(val item: T?)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RewardsScreen(onOpenSettings: () -> Unit, consequences: Boolean = false, onConsequences: (() -> Unit)? = null, vm: RewardsViewModel = hiltViewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    val session = vm.session
    val canManage = session?.canManage == true
    // On their own, they both set rewards and spend points on them.
    val solo = session?.solo == true
    // Rewards and Consequences are separate pages that share this screen and its data, as on the web.
    val features = LocalFeatures.current.let { if (consequences) it.copy(points = false) else it.copy(consequences = false) }

    // null = dialog closed; Editing(null) = creating; Editing(x) = editing x.
    var editReward by remember { mutableStateOf<Editing<Reward>?>(null) }
    var editConsequence by remember { mutableStateOf<Editing<Consequence>?>(null) }
    var assigning by remember { mutableStateOf<Consequence?>(null) }
    var adjusting by remember { mutableStateOf(false) }
    var history by remember { mutableStateOf(false) }
    var confirmRedeem by remember { mutableStateOf<Reward?>(null) }
    var marking by remember { mutableStateOf<app.obey.api.LedgerEntry?>(null) }
    var picking by remember { mutableStateOf(false) }
    val busy by vm.busy.collectAsStateWithLifecycle()
    // Who marks a reward redeemed: the Dominant's name, or "your Dominant" when there's more than one.
    val domName = session?.partners.orEmpty().filter { it.role != app.obey.api.Role.Submissive }.let { if (it.size == 1) it[0].displayName else "your Dominant" }

    Scaffold(
        topBar = {
            app.obey.ui.common.PageHeader(if (consequences) "Consequences" else "Rewards") {
                // Round 3 adds from the tab bar's +, and History is a link under the menu.
                // Round 3: with points on, Consequences sit under Rewards; this is the way there.
                if (!consequences && LocalFeatures.current.consequences && onConsequences != null) {
                    IconButton(onClick = onConsequences) { Icon(Icons.Outlined.Bolt, "Consequences") }
                }
            }
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        when (val s = state) {
            Load.Loading -> LoadingBox(Modifier.padding(padding))
            is Load.Failed -> ErrorBox(s.message, vm::refresh, Modifier.padding(padding))
            is Load.Ready -> LazyColumn(Modifier.padding(padding).fillMaxSize()) {
                val d = s.value
                warmRewards(
                    d, consequences, features, canManage, solo, session, domName, busy, vm,
                    onAdjust = { adjusting = true },
                    onSpend = { confirmRedeem = it },
                    onEditReward = { editReward = Editing(it) },
                    onEditConsequence = { editConsequence = Editing(it) },
                    onAddWord = { marking = it },
                    onHistory = { history = true },
                    onAssign = { picking = true },
                )
                return@LazyColumn
            }
        }
    }

    if (picking) {
        val list = (state as? Load.Ready)?.value?.consequences.orEmpty()
        AlertDialog(
            onDismissRequest = { picking = false },
            title = { Text("Assign which?") },
            text = {
                Column {
                    list.forEach { c ->
                        Row(
                            Modifier.fillMaxWidth().clickable { picking = false; assigning = c }.padding(vertical = 12.dp),
                            verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
                        ) {
                            Text(c.title, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
                            SeverityBolts(c.severity)
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { picking = false }) { Text("Cancel") } },
        )
    }
    editReward?.let { editing ->
        val existing = editing.item
        RewardEditorPanel(
            existing,
            features.chastity,
            onDismiss = { editReward = null },
            onSave = { vm.saveReward(existing, it); editReward = null },
            onDelete = existing?.let { r -> { vm.deleteReward(r); editReward = null } },
        )
    }
    assigning?.let { c ->
        // Usually the one partner; with more, the first submissive.
        val assignee = session?.partners?.let { p -> p.firstOrNull { it.role == app.obey.api.Role.Submissive } ?: p.firstOrNull() }?.userId ?: session?.userId
        if (assignee != null) {
            AssignConsequenceDialog(c, assignee, features.chastity, onDismiss = { assigning = null }, onAssign = { vm.assignConsequence(c, it, features.chastity); assigning = null })
        }
    }
    editConsequence?.let { editing ->
        val existing = editing.item
        ConsequenceEditorPanel(
            existing,
            features.chastity,
            onDismiss = { editConsequence = null },
            onSave = { vm.saveConsequence(existing, it); editConsequence = null },
            onDelete = existing?.let { c -> { vm.deleteConsequence(c); editConsequence = null } },
        )
    }
    confirmRedeem?.let { r ->
        if (r.letsOff) {
            LetOffDialog(
                r,
                (state as? Load.Ready)?.value?.myConsequences.orEmpty(),
                domName,
                busy,
                onDismiss = { confirmRedeem = null },
            ) { occurrenceId -> vm.redeem(r, domName, occurrenceId); confirmRedeem = null }
        } else {
            AlertDialog(
                onDismissRequest = { confirmRedeem = null },
                title = { Text("Redeem “${r.title}”?") },
                text = { Text(if (solo) "Spend ${r.cost} points on “${r.title}”? Mark it redeemed once you've had it." else "Spend ${r.cost} points on “${r.title}”? $domName marks it redeemed once it's given.") },
                confirmButton = { Button(onClick = { vm.redeem(r, if (solo) null else domName); confirmRedeem = null }) { Text("Spend ${r.cost} pts") } },
                dismissButton = { TextButton(onClick = { confirmRedeem = null }) { Text("Cancel") } },
            )
        }
    }
    marking?.let { e ->
        app.obey.ui.today.RedeemedDialog(e, session?.nameOf(e.userId) ?: "them", busy, onDismiss = { marking = null }) { note -> vm.markRedeemed(e, note) { marking = null } }
    }
    if (history) {
        val ledger = (state as? Load.Ready)?.value?.ledger.orEmpty()
        Sheet(
            onDismissRequest = { history = false },
            title = { Text("History") },
            text = {
                androidx.compose.foundation.lazy.LazyColumn {
                    if (ledger.isEmpty()) item { Text("No points yet.", color = MaterialTheme.colorScheme.onSurfaceVariant) }
                    items(ledger, key = { it.id }) { e ->
                        Row(Modifier.padding(vertical = 10.dp)) {
                            Column(Modifier.weight(1f)) {
                                Text(e.note.ifBlank { e.kind.name }, style = MaterialTheme.typography.bodyLarge)
                                Text(
                                    listOfNotNull(
                                        if (e.userId == session?.userId) null else session?.nameOf(e.userId),
                                        app.obey.ui.common.ago(e.createdAt),
                                        e.createdBy?.takeIf { it != e.userId }?.let { "by ${if (it == session?.userId) "you" else session?.nameOf(it)}" },
                                        if (e.kind == app.obey.api.LedgerKind.Redemption) {
                                            if (e.redeemedAt != null) "redeemed${e.consequenceTitle?.let { ", $it excused" } ?: ""}" else "waiting on ${if (canManage) "you" else domName}"
                                        } else null,
                                    ).joinToString(" · "),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                e.redeemNote?.let { Text("“$it”", style = MaterialTheme.typography.bodyMedium, fontStyle = androidx.compose.ui.text.font.FontStyle.Italic) }
                            }
                            Text(signed(e.delta), style = MaterialTheme.typography.bodyMedium, color = if (e.delta < 0) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        androidx.compose.material3.HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                    }
                }
            },
            confirmButton = { Button(onClick = { history = false }) { Text("Close") } },
        )
    }
    if (adjusting) {
        val me = session?.me?.user?.id
        WarmAdjust(
            members = session?.relationship?.members.orEmpty().map { it.userId to it.displayName },
            initial = session?.relationship?.members.orEmpty().firstOrNull { it.role == app.obey.api.Role.Submissive && it.userId != me }?.userId,
            onDismiss = { adjusting = false },
            onSave = { user, delta, note -> vm.adjust(user, delta, note); adjusting = false },
        )
    } else if (adjusting) {
        AdjustDialog(
            members = session?.relationship?.members.orEmpty().map { it.userId to it.displayName },
            onDismiss = { adjusting = false },
            onSave = { user, delta, note -> vm.adjust(user, delta, note); adjusting = false },
        )
    }
}

/** Spending a "lets off" reward: which of their consequences it's for. */
@Composable
private fun LetOffDialog(
    reward: Reward,
    mine: List<app.obey.api.Occurrence>,
    who: String,
    busy: Boolean,
    onDismiss: () -> Unit,
    onSpend: (String) -> Unit,
) {
    var picked by remember { mutableStateOf<String?>(null) }
    // Round 3: a Panel of their consequences to pick from, built from the kit.
    app.obey.ui.kit.Panel(
        title = reward.title,
        onDismiss = onDismiss,
        footer = { if (mine.isNotEmpty()) app.obey.ui.kit.PrimaryButton("Spend ${reward.cost} points", onClick = { picked?.let(onSpend) }, enabled = picked != null, busy = busy) },
    ) {
        if (mine.isEmpty()) {
            Text("You don't have a consequence to get out of right now.", style = app.obey.ui.kit.KitType.row)
        } else {
            app.obey.ui.kit.Rows(inset = false) {
                mine.forEachIndexed { i, o ->
                    if (i > 0) app.obey.ui.kit.RowDivider()
                    app.obey.ui.kit.ListRow(
                        o.title,
                        sub = if (o.status == app.obey.api.OccurrenceStatus.Missed) "Missed" else "Due ${formatDateTime(o.dueAt)}",
                        lead = { app.obey.ui.kit.Check(picked == o.id) },
                        onClick = { picked = o.id },
                    )
                }
            }
            Text("It's excused once $who marks the reward given.", style = app.obey.ui.kit.KitType.rowSub, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun AdjustDialog(
    members: List<Pair<String, String>>,
    onDismiss: () -> Unit,
    onSave: (userId: String, delta: Int, note: String) -> Unit,
) {
    var user by remember { mutableStateOf(members.firstOrNull()?.first.orEmpty()) }
    var delta by remember { mutableStateOf("10") }
    var note by remember { mutableStateOf("") }
    Sheet(
        onDismissRequest = onDismiss,
        title = { Text("Adjust points") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    members.forEach { (id, name) -> ChoiceChip(selected = user == id, onClick = { user = id }, label = { Text(name) }) }
                }
                NumberField("Points (negative to deduct)", delta, Modifier.fillMaxWidth()) { delta = it }
                LettersField(note, { note = it.take(500) }, label = { Text("Why") }, singleLine = true)
            }
        },
        confirmButton = {
            Button(
                onClick = { onSave(user, delta.toInt(), note.trim()) },
                enabled = user.isNotEmpty() && delta.toIntOrNull()?.let { it != 0 } == true && note.isNotBlank(),
            ) { Text("Apply") }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

/** Severity as five bolts, filled up to how heavy it is, as before the redesign (Jake, 2026-11-24). */
@Composable
internal fun SeverityBolts(level: Int, modifier: Modifier = Modifier) {
    val tint = app.obey.ui.theme.WarmGold
    Row(modifier.semantics(mergeDescendants = true) { contentDescription = "Severity $level of 5" }) {
        repeat(5) { i ->
            Icon(
                if (i < level) Icons.Filled.Bolt else Icons.Outlined.Bolt,
                contentDescription = null,
                tint = if (i < level) tint else tint.copy(alpha = 0.3f),
                modifier = Modifier.size(16.dp),
            )
        }
    }
}

