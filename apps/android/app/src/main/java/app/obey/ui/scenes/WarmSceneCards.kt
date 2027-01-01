package app.obey.ui.scenes

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import app.obey.api.AftercarePlan
import app.obey.api.Scene
import app.obey.data.Session
import app.obey.ui.common.Avatar
import app.obey.ui.common.MOOD_LABELS
import app.obey.ui.kit.KitType
import app.obey.ui.kit.NeedsCard
import app.obey.ui.kit.PageGutter
import app.obey.ui.kit.GhostButton
import app.obey.ui.kit.RowButton
import app.obey.ui.kit.TextAction

/**
 * Round 3's scene cards on Today (board 026): the morning-after check-in and the others' aftercare plans, as Needs you
 * cards. Tapping a mood sends it; "Add a note" opens the check-in panel for a note too.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun WarmSceneCards(
    fresh: Scene?,
    theirs: List<AftercarePlan>,
    check: Scene?,
    session: Session,
    busy: Boolean,
    onAftercareDone: (Scene) -> Unit,
    onOpen: (String) -> Unit,
    onCheck: (Scene, Int, String) -> Unit,
) {
    val c = MaterialTheme.colorScheme
    var noting by remember { mutableStateOf(false) }
    val other = session.partners.firstOrNull()
    val info: @Composable () -> Unit = { Icon(Icons.Outlined.Info, null, tint = c.primary, modifier = Modifier.size(22.dp)) }
    Column(Modifier.fillMaxWidth().padding(horizontal = PageGutter, vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (check != null) {
            NeedsCard(
                avatar = if (other != null) ({ Avatar(other.userId, other.displayName, null, { _, _ -> null }, size = 28.dp) }) else info,
                name = other?.displayName ?: "Fealty",
                meta = "Morning after",
            ) {
                Text("How are you feeling after ${whenWas(check)}?", style = KitType.row, color = c.onSurface)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    (5 downTo 1).forEach { mood ->
                        val label = MOOD_LABELS[mood - 1]
                        if (mood == 4) RowButton(label, { onCheck(check, mood, "") }, enabled = !busy)
                        else GhostButton(label, { onCheck(check, mood, "") }, enabled = !busy)
                    }
                }
                TextAction("Add a note", { noting = true })
            }
        }
        if (fresh != null && theirs.isNotEmpty()) {
            NeedsCard(avatar = info, name = "Fealty") {
                theirs.forEach { p ->
                    val likes = listOf(p.needs.joinToString(", "), p.note).filter { it.isNotBlank() }.joinToString(". ")
                    Text("${session.nameOf(p.userId)}’s aftercare plan: $likes", style = KitType.row, color = c.onSurface)
                }
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    RowButton("Open", { onOpen(fresh.id) })
                    GhostButton("Done", { onAftercareDone(fresh) }, enabled = !busy)
                }
            }
        }
    }
    if (noting && check != null) WarmCheckPanel(busy, onDismiss = { noting = false }) { mood, note -> onCheck(check, mood, note); noting = false }
}
