package app.obey.ui

import androidx.compose.foundation.border
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.PersonAdd
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.obey.ui.common.PageHeader

/**
 * Round 3's More tab (board 070): every section the other tabs don't hold, as one card of rows with a short status on
 * the right, then Settings on its own. Counts come from the same place as Us.
 */
@Composable
fun MoreScreen(items: List<UsItem>, onSettings: () -> Unit, onInvite: (() -> Unit)?, sessionKey: String?, vm: UsViewModel = hiltViewModel()) {
    val counts by vm.counts.collectAsStateWithLifecycle()
    val labels = items.map { it.label }.toSet()
    LaunchedEffect(labels, sessionKey) { vm.refresh(labels) }
    Scaffold(topBar = { PageHeader("More") }) { padding ->
        Column(Modifier.padding(padding).fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 20.dp, end = 20.dp, bottom = 96.dp)) {
            WarmCard {
                items.forEachIndexed { i, item ->
                    if (i > 0) HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                    MoreRow(item.icon, item.label, counts[item.label], null, item.onClick)
                }
            }
            Spacer(Modifier.height(24.dp))
            WarmCard { MoreRow(Icons.Outlined.Settings, "Settings", null, "You, your dynamic, notifications, app", onSettings) }
            if (onInvite != null) {
                Row(
                    Modifier.fillMaxWidth().clickable(onClick = onInvite).padding(vertical = 14.dp),
                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Outlined.PersonAdd, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.primary)
                    Text("Invite a partner", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                }
            }
        }
    }
}

/** A Warm card: white-ish, one hairline, 14dp corners, 14dp in from each side. */
@Composable
internal fun WarmCard(content: @Composable () -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(
        Modifier.fillMaxWidth().clip(MaterialTheme.shapes.large).background(c.surfaceContainerLowest).border(1.dp, c.outlineVariant, MaterialTheme.shapes.large).padding(horizontal = 14.dp),
    ) { content() }
}

@Composable
private fun MoreRow(icon: ImageVector, label: String, value: String?, sub: String?, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).clickable(onClick = onClick).padding(vertical = 12.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, null, Modifier.size(22.dp), tint = c.primary)
        Column(Modifier.weight(1f)) {
            Text(label, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (sub != null) Text(sub, style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp), color = c.outline)
        }
        if (value != null) Text(value, style = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp), color = c.outline, maxLines = 1)
        Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null, Modifier.size(20.dp), tint = c.outline)
    }
}
