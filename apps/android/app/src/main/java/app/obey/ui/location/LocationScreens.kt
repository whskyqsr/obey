package app.obey.ui.location

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.material3.AlertDialog
import androidx.compose.ui.draw.clip
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.LocationOn
import app.obey.ui.common.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import app.obey.api.Place

/** On Today, for someone with location tasks whose phone can't notice them arriving. */
@Composable
fun LocationSetupPrompt(onOpen: () -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.padding(horizontal = 16.dp, vertical = 8.dp).fillMaxWidth().clip(MaterialTheme.shapes.medium).background(c.surfaceContainerLowest)
            .border(1.dp, c.outlineVariant, MaterialTheme.shapes.medium).clickable(onClick = onOpen).padding(20.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Outlined.LocationOn, null, tint = c.onSurface)
        Spacer(Modifier.width(16.dp))
        Column(Modifier.weight(1f)) {
            Text("Set up location", style = MaterialTheme.typography.bodyLarge)
            Text("So your location tasks check in on their own when you get there.", style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant)
        }
        Spacer(Modifier.width(8.dp))
        Text("Set up", style = MaterialTheme.typography.labelLarge, color = c.primary)
    }
}

/**
 * Mockup 22: whether sharing is on, the places on a map, curfew, and the places on hairlines. Pausing sits behind the
 * pause icon. Below, setting up this phone and what's watched today.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LocationScreen(onCurfew: () -> Unit, vm: LocationViewModel = hiltViewModel()) {
    WarmLocationScreen(onCurfew, vm)
}

/** The place dialog, wired to saving and deleting. */
@Composable
fun PlaceEditor(vm: LocationViewModel, place: Place?, busy: Boolean, onClose: () -> Unit) {
    PlaceDialog(
        place = place,
        busy = busy,
        search = vm::search,
        imagery = vm::imagery,
        locate = { vm.watcher.currentFix() },
        canLocate = { vm.watcher.hasAny },
        onDismiss = onClose,
        onSave = { input -> vm.save(place, input, onClose) },
        onDelete = place?.let { p -> { vm.delete(p, onClose) } },
    )
}

/**
 * Says what Fealty collects and who sees it, right before Android's location prompt (Play's prominent disclosure).
 * [once] is for "I'm here", which reads the location a single time; otherwise it covers watching while closed.
 * Keep it in step with the Location section of the privacy policy (apps/site/public/privacy.html).
 */
@Composable
fun LocationDisclosure(partners: String?, once: Boolean = false, onDismiss: () -> Unit, onContinue: () -> Unit) {
    val seen = partners?.let { " $it sees when you arrived or left, never where you are." }.orEmpty()
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Location") },
        text = {
            Text(
                if (once) "Fealty uses your location once, to check you're at the place.$seen"
                else "Fealty collects your location to check your location tasks and curfew, even when the app is closed or not in use. " +
                    "It watches only the places your tasks name, while one is due.$seen You can pause it at any time.",
            )
        },
        confirmButton = { Button(onClick = onContinue) { Text("Continue") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Not now") } },
    )
}
