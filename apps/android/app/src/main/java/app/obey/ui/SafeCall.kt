package app.obey.ui

import androidx.compose.foundation.border
import androidx.compose.material.icons.outlined.PauseCircle
import androidx.compose.material.icons.outlined.StopCircle
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import androidx.lifecycle.viewModelScope
import app.obey.api.ObeyApi
import app.obey.api.SafeCall
import app.obey.api.SafeCallInput
import app.obey.api.SafeLevel
import app.obey.data.SessionRepository
import app.obey.ui.common.BaseViewModel
import app.obey.ui.common.formatTime
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

// Safe call keeps its own yellow and red (allowlisted in the design check): they have to read as yellow and red.
private val Yellow = Color(0xFFD9A13B)
private val OnYellow = Color(0xFF2B2108)
/** Round 3's yellow (boards 041, 042). */
private val WarmYellow = Color(0xFFF2C14E)

/** The dynamic's open safe call, checked often so a partner sees one soon even without a push. */
@HiltViewModel
class SafeCallViewModel @Inject constructor(private val api: ObeyApi, private val sessions: SessionRepository) : BaseViewModel() {
    val session get() = sessions.session
    private val _active = MutableStateFlow<SafeCall?>(null)
    val active: StateFlow<SafeCall?> = _active.asStateFlow()

    init {
        viewModelScope.launch {
            while (isActive) {
                refresh()
                delay(20_000)
            }
        }
    }

    private suspend fun refresh() {
        runCatching { api.safeCalls(sessions.requireRelationshipId()) }.onSuccess { _active.value = it.active }
    }

    fun call(level: SafeLevel, note: String, onDone: () -> Unit = {}) = action {
        _active.value = api.callSafeWord(sessions.requireRelationshipId(), SafeCallInput(level, note.trim()))
        onDone()
    }

    fun clear(id: String) = action {
        api.clearSafeCall(id)
        _active.value = null
    }
}

private fun partnersOf(vm: SafeCallViewModel): String {
    val s = vm.session ?: return "Your partner"
    return s.relationship?.members?.filter { it.userId != s.userId }?.joinToString(" and ") { it.displayName }?.ifEmpty { null } ?: "Your partner"
}

/** Calling yellow or red, with an optional note (mockup 20). Calling again while one is open changes its level. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SafeWordSheet(vm: SafeCallViewModel, onDismiss: () -> Unit) {
    WarmSafeWordPanel(vm, onDismiss)
}

/** Shown to everyone in the dynamic while a safe call is open, as a band across the top (mockups 42, 43); only whoever called it can clear it. */
@Composable
fun SafeCallBanner(vm: SafeCallViewModel, call: SafeCall, modifier: Modifier = Modifier) {
    WarmSafeCallBanner(vm, call, modifier)
}

/** Whether the person may call the safe word here: subs and switches, and both people while roles are swapped, in a dynamic that hasn't ended and has someone else to tell. */
fun SafeCallViewModel.canCall(): Boolean {
    val s = session ?: return false
    val rel = s.relationship ?: return false
    val swapped = rel.roleSwap?.status == "active"
    return s.myRole != null && (s.myRole != app.obey.api.Role.Dominant || swapped) && !rel.ended && !s.solo
}

/** Round 3 (board 041): two big colours; a tap sends it. A note can go with it. */
@Composable
private fun WarmSafeWordPanel(vm: SafeCallViewModel, onDismiss: () -> Unit) {
    var note by rememberSaveable { mutableStateOf("") }
    val who = partnersOf(vm)
    val c = MaterialTheme.colorScheme
    @Composable
    fun big(level: SafeLevel, icon: androidx.compose.ui.graphics.vector.ImageVector, label: String, line: String) {
        val (bg, fg) = if (level == SafeLevel.Red) c.error to c.onError else WarmYellow to OnYellow
        Row(
            Modifier.fillMaxWidth().clip(MaterialTheme.shapes.large).background(bg).clickable { vm.call(level, note, onDismiss) }.padding(horizontal = 20.dp, vertical = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(icon, null, tint = fg)
            Column {
                Text(label, style = app.obey.ui.kit.KitType.panelTitle, color = fg)
                Text(line, style = app.obey.ui.kit.KitType.rowSub, color = fg)
            }
        }
    }
    app.obey.ui.kit.Panel("Safe call", onDismiss = onDismiss) {
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            big(SafeLevel.Red, Icons.Outlined.StopCircle, "Red", "Stop everything now")
            big(SafeLevel.Yellow, Icons.Outlined.PauseCircle, "Yellow", "Slow down, check in with me")
            Text("Tap a colour and $who is told at once. Tasks and reminders stop until you say you're okay.", style = app.obey.ui.kit.KitType.rowSub, color = c.outline)
            app.obey.ui.kit.Field("A note for $who (optional)") { app.obey.ui.kit.TextInput(note, { note = it.take(500) }, "A note for $who (optional)", lines = 2) }
        }
    }
}

/** Round 3 (boards 042, 043): a red or yellow card at the top while a safe call is open. */
@Composable
private fun WarmSafeCallBanner(vm: SafeCallViewModel, call: SafeCall, modifier: Modifier) {
    val session = vm.session ?: return
    val mine = call.callerId == session.userId
    val red = call.level == SafeLevel.Red
    val caller = session.relationship?.members?.firstOrNull { it.userId == call.callerId }?.displayName ?: "Your partner"
    val scheme = MaterialTheme.colorScheme
    val (container, content) = if (red) scheme.error to scheme.onError else WarmYellow to OnYellow
    val told = partnersOf(vm)
    Column(
        modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 8.dp).clip(MaterialTheme.shapes.extraLarge).background(container).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Text(if (mine) "${if (red) "Red" else "Yellow"}. $told has been told." else "$caller called ${if (red) "red" else "yellow"}.", style = app.obey.ui.kit.KitType.panelTitle, color = content)
        if (!mine) Text(formatTime(call.createdAt), style = app.obey.ui.kit.KitType.rowSub, color = content.copy(alpha = 0.9f))
        if (call.note.isNotBlank()) Text("“${call.note}”", style = app.obey.ui.kit.KitType.rowSub, color = content.copy(alpha = 0.9f))
        if (mine) {
            Row(Modifier.padding(top = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(
                    Modifier.height(36.dp).clip(MaterialTheme.shapes.medium).background(scheme.surfaceContainerLowest).clickable { vm.clear(call.id) }.padding(horizontal = 16.dp),
                    contentAlignment = Alignment.Center,
                ) { Text("I'm okay now", style = MaterialTheme.typography.labelLarge, color = if (red) scheme.error else scheme.onSurface) }
                Box(
                    Modifier.height(36.dp).clip(MaterialTheme.shapes.medium).background(scheme.surfaceContainerLowest.copy(alpha = 0.25f))
                        .border(1.dp, content.copy(alpha = 0.4f), MaterialTheme.shapes.medium).clickable { vm.call(if (red) SafeLevel.Yellow else SafeLevel.Red, "") }.padding(horizontal = 16.dp),
                    contentAlignment = Alignment.Center,
                ) { Text("Change to ${if (red) "yellow" else "red"}", style = MaterialTheme.typography.labelLarge, color = content) }
            }
        }
    }
}
