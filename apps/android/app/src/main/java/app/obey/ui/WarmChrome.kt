package app.obey.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Inventory2
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** A round 3 tab: an icon over a small label. */
class WarmTab(val label: String, val icon: ImageVector)

/**
 * Round 3's tab bar (board 012): Today and Calendar, the ink + in the middle, then Rewards and More. The current tab is
 * in the accent with its icon filled; the rest are muted.
 */
@Composable
fun WarmTabBar(tabs: List<WarmTab>, selected: (Int) -> Boolean, onClick: (Int) -> Unit, onNew: (() -> Unit)?) {
    val c = MaterialTheme.colorScheme
    Column(Modifier.fillMaxWidth().background(c.surfaceContainerLowest).windowInsetsPadding(WindowInsets.navigationBars)) {
        HorizontalDivider(color = c.outlineVariant)
        Row(
            Modifier.fillMaxWidth().height(68.dp).padding(horizontal = 8.dp).selectableGroup(),
            horizontalArrangement = Arrangement.SpaceAround,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            tabs.forEachIndexed { i, t ->
                if (i == 2 && onNew != null) NewTile(onNew)
                val on = selected(i)
                Column(
                    Modifier.width(64.dp).clip(MaterialTheme.shapes.medium).selectable(selected = on, role = Role.Tab, onClick = { onClick(i) }).padding(vertical = 6.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Icon(t.icon, null, Modifier.size(24.dp), tint = if (on) c.primary else c.outline)
                    Text(t.label, style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp), color = if (on) c.primary else c.outline, maxLines = 1)
                }
            }
            if (tabs.size <= 2 && onNew != null) NewTile(onNew)
        }
    }
}

@Composable
private fun NewTile(onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Surface(onClick = onClick, shape = RoundedCornerShape(14.dp), color = c.onSurface, contentColor = c.surface, modifier = Modifier.size(width = 56.dp, height = 44.dp)) {
        Box(contentAlignment = Alignment.Center) { Icon(Icons.Outlined.Add, "New", Modifier.size(26.dp)) }
    }
}

/** What a tile in the type grid starts. */
class WarmNewType(val label: String, val icon: ImageVector, val go: () -> Unit)

/**
 * Round 3's + panel (boards 044 and 045): a two-column grid of types, then "From a kit" for a Dominant. Swapping roles
 * and inviting, which the old + menu held, stay as two text buttons under it.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
internal fun WarmNewSheet(items: List<NewItemLike>, onKit: (() -> Unit)?, onSwap: (() -> Unit)?, onInvite: (() -> Unit)?, onDismiss: () -> Unit) {
    val c = MaterialTheme.colorScheme
    ModalBottomSheet(onDismissRequest = onDismiss, containerColor = c.surfaceContainerLowest, shape = RoundedCornerShape(topStart = 22.dp, topEnd = 22.dp)) {
        Column(Modifier.padding(horizontal = 20.dp).padding(bottom = 24.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("New", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                IconButton(onClick = onDismiss) { Icon(Icons.Outlined.Close, "Close") }
            }
            Spacer(Modifier.height(6.dp))
            items.chunked(2).forEach { pair ->
                Row(Modifier.padding(bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    pair.forEach { item -> Tile(item.label, item.icon, Modifier.weight(1f)) { onDismiss(); item.go() } }
                    if (pair.size == 1) Spacer(Modifier.weight(1f))
                }
            }
            if (onKit != null) {
                Row(
                    Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).border(1.dp, c.outlineVariant, MaterialTheme.shapes.medium)
                        .clickable { onDismiss(); onKit() }.padding(horizontal = 14.dp, vertical = 18.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Outlined.Inventory2, null, Modifier.size(22.dp), tint = c.primary)
                    Text("From a kit", style = MaterialTheme.typography.bodyLarge, modifier = Modifier.weight(1f))
                    Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null, Modifier.size(20.dp), tint = c.outline)
                }
            }
            if (onSwap != null || onInvite != null) {
                FlowRow(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(20.dp)) {
                    onSwap?.let { go -> TextLink("Ask to swap roles") { onDismiss(); go() } }
                    onInvite?.let { go -> TextLink("Invite") { onDismiss(); go() } }
                }
            }
        }
    }
}

@Composable
private fun Tile(label: String, icon: ImageVector, modifier: Modifier, onClick: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(
        modifier.clip(MaterialTheme.shapes.medium).background(c.surfaceContainerLowest).border(BorderStroke(1.dp, c.outlineVariant), MaterialTheme.shapes.medium)
            .clickable(onClick = onClick).padding(horizontal = 12.dp, vertical = 14.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, null, Modifier.size(22.dp), tint = c.primary)
        Text(label, style = MaterialTheme.typography.bodyLarge.copy(fontSize = 15.sp), maxLines = 1)
    }
}

@Composable
private fun TextLink(label: String, onClick: () -> Unit) {
    Text(
        label,
        style = MaterialTheme.typography.labelLarge,
        color = MaterialTheme.colorScheme.primary,
        modifier = Modifier.clip(MaterialTheme.shapes.small).clickable(onClick = onClick).padding(vertical = 10.dp),
    )
}

/** What the + grid needs from each item; ObeyRoot's NewItem has the same shape. */
internal interface NewItemLike {
    val label: String
    val icon: ImageVector
    val go: () -> Unit
}
