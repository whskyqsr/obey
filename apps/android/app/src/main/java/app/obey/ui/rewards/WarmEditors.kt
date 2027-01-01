package app.obey.ui.rewards

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Remove
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bolt
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import app.obey.api.Consequence
import app.obey.api.ConsequenceInput
import app.obey.api.Reward
import app.obey.api.RewardInput
import app.obey.ui.chastity.LOCK_TIME_CHOICES
import app.obey.ui.chastity.fmtMinutes
import app.obey.ui.kit.Chips
import app.obey.ui.kit.Confirm
import app.obey.ui.kit.Field
import app.obey.ui.kit.KitType
import app.obey.ui.kit.Panel
import app.obey.ui.kit.PrimaryButton
import app.obey.ui.kit.SwitchRow
import app.obey.ui.kit.SwitchRows
import app.obey.ui.kit.TextAction
import app.obey.ui.kit.TextInput
import app.obey.ui.kit.warn

private enum class Does { Treat, LetsOff, Lock }

/**
 * The reward form (board 065) in a Panel: name, points, what it does, then the description. The Android reference
 * for a form: fields in Fields, one PrimaryButton, Delete as a TextAction behind a Confirm.
 */
@Composable
internal fun RewardEditorPanel(existing: Reward?, chastity: Boolean, onDismiss: () -> Unit, onSave: (RewardInput) -> Unit, onDelete: (() -> Unit)?) {
    var title by remember { mutableStateOf(existing?.title.orEmpty()) }
    var cost by remember { mutableStateOf(existing?.cost?.toString() ?: "10") }
    var body by remember { mutableStateOf(existing?.bodyMd.orEmpty()) }
    var does by remember { mutableStateOf(if (existing?.letsOff == true) Does.LetsOff else if (existing?.lockMinutes != null) Does.Lock else Does.Treat) }
    var lock by remember { mutableStateOf(existing?.lockMinutes ?: LOCK_TIME_CHOICES.first()) }
    var deleting by remember { mutableStateOf(false) }
    val options = listOfNotNull(
        Does.Treat to "A treat",
        Does.LetsOff to "Gets out of a consequence",
        if (chastity || existing?.lockMinutes != null) Does.Lock to "Time off the lock" else null,
    )
    val ok = title.isNotBlank() && cost.toIntOrNull() != null
    val dirty = app.obey.ui.kit.rememberDirty(title, cost, body, does, lock)
    Panel(
        title = if (existing == null) "New reward" else "Edit reward",
        onDismiss = onDismiss,
        footer = {
            PrimaryButton("Save", enabled = ok, onClick = {
                onSave(
                    RewardInput(
                        title.trim(),
                        body,
                        (cost.toIntOrNull() ?: 0).coerceAtLeast(0),
                        letsOff = does == Does.LetsOff,
                        lockMinutes = when (does) {
                            Does.Lock -> lock
                            Does.LetsOff -> existing?.lockMinutes
                            Does.Treat -> null
                        },
                    ),
                )
            })
            if (onDelete != null) TextAction("Delete reward", { deleting = true }, danger = true)
        }, dirty = dirty,
    ) {
        Field("Name") { TextInput(title, { title = it.take(200) }, "Name", placeholder = "Breakfast in bed") }
        Field("Points") { TextInput(cost, { v -> cost = v.filter { it.isDigit() }.take(6) }, "Points", number = true) }
        Field("What it does") { Chips(does, options) { does = it } }
        if (does == Does.Lock) Field("Time off the lock") { Chips(lock, LOCK_TIME_CHOICES.map { it to fmtMinutes(it) }) { lock = it } }
        Field("Description") { TextInput(body, { body = it.take(5000) }, "Description", lines = 3) }
    }
    if (deleting && onDelete != null) Confirm("Delete “${existing?.title}”?", "Delete", onConfirm = { deleting = false; onDelete() }, onDismiss = { deleting = false }, danger = true)
}

private val SEVERITY = listOf("Light", "Mild", "Moderate", "Strict", "Severe")

/** Severity as five tappable gold bolts and its word. */
@Composable
internal fun BoltPicker(level: Int, onChange: (Int) -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.selectableGroup()) {
            (1..5).forEach { n ->
                Icon(
                    Icons.Filled.Bolt,
                    null,
                    tint = c.warn,
                    modifier = Modifier.size(36.dp).selectable(selected = level == n, role = Role.RadioButton) { onChange(n) }
                        .semantics { contentDescription = SEVERITY[n - 1] }.alpha(if (n <= level) 1f else 0.3f),
                )
            }
        }
        Text(SEVERITY[level - 1], style = KitType.row)
    }
}

/** The consequence form (board 068): name, how hard, details, and time on the lock when chastity is on. */
@Composable
internal fun ConsequenceEditorPanel(existing: Consequence?, chastity: Boolean, onDismiss: () -> Unit, onSave: (ConsequenceInput) -> Unit, onDelete: (() -> Unit)?) {
    var title by remember { mutableStateOf(existing?.title.orEmpty()) }
    var body by remember { mutableStateOf(existing?.bodyMd.orEmpty()) }
    var severity by remember { mutableStateOf(existing?.severity ?: 1) }
    var lock by remember { mutableStateOf(existing?.lockMinutes) }
    var deleting by remember { mutableStateOf(false) }
    val showLock = chastity || existing?.lockMinutes != null
    val dirty = app.obey.ui.kit.rememberDirty(title, body, severity, lock)
    Panel(
        title = if (existing == null) "New consequence" else "Edit consequence",
        onDismiss = onDismiss,
        footer = {
            PrimaryButton("Save", enabled = title.isNotBlank(), onClick = { onSave(ConsequenceInput(title.trim(), body, severity, if (showLock) lock else null)) })
            if (onDelete != null) TextAction("Delete consequence", { deleting = true }, danger = true)
        }, dirty = dirty,
    ) {
        Field("Name") { TextInput(title, { title = it.take(200) }, "Name", placeholder = "Write lines, 50") }
        Field("How hard") { BoltPicker(severity) { severity = it } }
        Field("Details") { TextInput(body, { body = it.take(5000) }, "Details", lines = 3) }
        if (showLock) {
            SwitchRows { SwitchRow("Adds time to the lock", lock != null, { on -> lock = if (on) LOCK_TIME_CHOICES.first() else null }) }
            lock?.let { m -> Field("How much") { Chips(m, LOCK_TIME_CHOICES.map { it to fmtMinutes(it) }) { lock = it } } }
        }
    }
    if (deleting && onDelete != null) Confirm("Delete “${existing?.title}”?", "Delete", onConfirm = { deleting = false; onDelete() }, onDismiss = { deleting = false }, danger = true)
}

/** Round 3 Adjust (board 066): − and + in fives, the change in big figures, why, and one button. */
@Composable
internal fun WarmAdjust(members: List<Pair<String, String>>, initial: String?, onDismiss: () -> Unit, onSave: (userId: String, delta: Int, note: String) -> Unit) {
    var user by remember { mutableStateOf(initial ?: members.firstOrNull()?.first.orEmpty()) }
    var delta by remember { mutableStateOf(25) }
    var note by remember { mutableStateOf("") }
    val name = members.firstOrNull { it.first == user }?.second ?: "their"
    val dirty = app.obey.ui.kit.rememberDirty(user, delta, note)
    app.obey.ui.kit.Panel(
        title = "Adjust $name's points",
        onDismiss = onDismiss,
        footer = {
            app.obey.ui.kit.PrimaryButton(
                if (delta >= 0) "Add $delta" else "Take ${-delta}",
                onClick = { onSave(user, delta, note.trim()) },
                enabled = user.isNotEmpty() && delta != 0 && note.isNotBlank(),
            )
        }, dirty = dirty,
    ) {
        if (members.size > 2) app.obey.ui.kit.Chips(user, members) { user = it }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(24.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically) {
            androidx.compose.material3.IconButton(onClick = { delta -= 5 }, modifier = Modifier.size(56.dp).clip(androidx.compose.foundation.shape.CircleShape).background(MaterialTheme.colorScheme.surfaceContainerHigh)) {
                Icon(Icons.Outlined.Remove, "Five fewer")
            }
            Text(if (delta > 0) "+$delta" else "$delta", style = app.obey.ui.kit.KitType.stat, color = MaterialTheme.colorScheme.onSurface)
            androidx.compose.material3.IconButton(onClick = { delta += 5 }, modifier = Modifier.size(56.dp).clip(androidx.compose.foundation.shape.CircleShape).background(MaterialTheme.colorScheme.surfaceContainerHigh)) {
                Icon(Icons.Outlined.Add, "Five more")
            }
        }
        app.obey.ui.kit.Field("Why") { app.obey.ui.kit.TextInput(note, { note = it.take(500) }, label = "Why") }
    }
}
