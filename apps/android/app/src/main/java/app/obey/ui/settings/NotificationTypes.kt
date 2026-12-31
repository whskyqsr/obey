package app.obey.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import app.obey.ui.common.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import app.obey.ui.common.LocalFeatures

private data class NotifyType(val key: String, val label: String, val help: String, val needsPoints: Boolean = false)

private val TYPES = listOf(
    NotifyType("reminders", "Reminders", "Before a task is due"),
    NotifyType("completions", "Done and reviewed", "When a task is completed, sent for review, approved or sent back"),
    NotifyType("missed", "Missed tasks", "When a deadline passes"),
    NotifyType("requests", "More time", "Requests for more time, the answers, and moved deadlines"),
    NotifyType("comments", "Comments", "On a task or journal entry"),
    NotifyType("assigned", "New tasks and consequences", "Tasks given to you, history corrections, logged broken rules, and changes to rules and protocols"),
    NotifyType("plans", "Plans", "When a partner adds or changes a calendar plan"),
    NotifyType("rewards", "Rewards", "When a reward is redeemed", needsPoints = true),
)

/** The kinds that apply, as key and label. */
fun notifyTypes(points: Boolean): List<Pair<String, String>> = TYPES.filter { !it.needsPoints || points }.map { it.key to it.label }

/** How many kinds of notification are on, of those that apply: "7 of 8". */
fun notifyCount(muted: List<String>, points: Boolean): Pair<Int, Int> {
    val types = TYPES.filter { !it.needsPoints || points }
    return types.count { it.key !in muted } to types.size
}

/** Which kinds of notification this account gets, on every device; the dynamic's own news always comes through. */
@Composable
fun NotificationTypes(
    muted: List<String>,
    enabled: Boolean,
    onChange: (key: String, on: Boolean) -> Unit,
    details: Boolean = false,
    onDetails: (Boolean) -> Unit = {},
) {
    val colors = MaterialTheme.colorScheme
    val points = LocalFeatures.current.points
    Surface(color = androidx.compose.ui.graphics.Color.Transparent, modifier = Modifier.padding(horizontal = 16.dp).fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            TYPES.filter { !it.needsPoints || points }.forEach { t ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(t.label, style = MaterialTheme.typography.bodyLarge)
                    }
                    Switch(checked = t.key !in muted, enabled = enabled, onCheckedChange = { onChange(t.key, it) })
                }
            }
            HorizontalDivider(Modifier.padding(vertical = 8.dp), color = colors.outlineVariant)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("Show your partner's words", style = MaterialTheme.typography.bodyLarge)
                }
                Switch(checked = details, enabled = enabled, onCheckedChange = onDetails)
            }
        }
    }
}
