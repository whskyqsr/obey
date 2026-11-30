package app.obey.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import app.obey.api.Relationship
import app.obey.api.title
import app.obey.ui.common.Avatar
import app.obey.ui.common.rowClickable
import app.obey.ui.today.endedOn

/**
 * Ended dynamics between hairlines, each opening read-only. From Settings, and from the start screen when no dynamic is
 * live. [edge] is the page's side margin, where the text sits.
 */
@Composable
fun PastDynamicList(
    past: List<Relationship>,
    myId: String,
    loadAvatar: suspend (String, String) -> ImageBitmap?,
    onOpen: (String) -> Unit,
    edge: Dp = 16.dp,
) {
    val c = MaterialTheme.colorScheme
    Column {
        HorizontalDivider(Modifier.padding(horizontal = edge), color = c.outlineVariant)
        past.forEach { r ->
            val who = r.members.firstOrNull { it.userId != myId }
            Row(
                Modifier
                    .padding(horizontal = edge)
                    .fillMaxWidth()
                    .rowClickable { onOpen(r.id) }
                    .heightIn(min = 64.dp)
                    .padding(vertical = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(16.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                if (who != null) Avatar(who.userId, who.displayName, who.avatarVersion, loadAvatar, size = 36.dp)
                Column(Modifier.weight(1f)) {
                    Text(r.title(myId), style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(endedOn(r), style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant, maxLines = 1)
                }
                Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null, Modifier.size(18.dp), tint = c.onSurfaceVariant)
            }
            HorizontalDivider(Modifier.padding(horizontal = edge), color = c.outlineVariant)
        }
    }
}
