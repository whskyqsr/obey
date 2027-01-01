package app.obey.ui.chastity

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.obey.data.Session
import app.obey.ui.common.Load
import app.obey.ui.common.MessageEffect
import app.obey.ui.common.SectionHeader

/** Hairline rows under a small heading, as in the mockups' HISTORY. */
@Composable
private fun Rows(title: String, rows: List<Pair<String, String>>) {
    val c = MaterialTheme.colorScheme
    Column {
        SectionHeader(title, horizontalPadding = 0.dp)
        rows.forEachIndexed { i, (head, sub) ->
            Column(Modifier.fillMaxWidth().padding(vertical = 12.dp)) {
                Text(head, style = MaterialTheme.typography.bodyLarge)
                Text(sub, style = MaterialTheme.typography.bodyMedium, color = c.onSurfaceVariant)
            }
            if (i < rows.size - 1) HorizontalDivider(color = c.outlineVariant)
        }
    }
}

/** Locks, time added and taken off, and asks to be let out. Off unless the dynamic switches it on. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChastityScreen(onOpenSettings: () -> Unit, vm: ChastityViewModel = hiltViewModel()) {
    LifecycleResumeEffect(Unit) {
        vm.load()
        onPauseOrDispose { }
    }
    val state by vm.state.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    val session = vm.session ?: return
    val open = (state as? Load.Ready)?.value?.open.orEmpty()
    // Anyone else in the dynamic who isn't already locked or asked.
    val wearers = if (session.canManage) session.partners.filter { m -> open.none { it.wearerId == m.userId } } else emptyList()
    WarmChastity(vm, state, session, busy, snackbar, wearers)
}

/** On Today, for the wearer and the keyholder: the lock, asks to answer, and locking up. */
@Composable
fun ChastityTodayCard(session: Session, onOpen: () -> Unit = {}, vm: ChastityViewModel = hiltViewModel(key = "chastity-today-${session.relationship?.id}")) {
    LifecycleResumeEffect(session.relationship?.id) {
        vm.load()
        onPauseOrDispose { }
    }
    val state by vm.state.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val context = androidx.compose.ui.platform.LocalContext.current
    androidx.compose.runtime.LaunchedEffect(message) {
        message?.let { android.widget.Toast.makeText(context, it, android.widget.Toast.LENGTH_SHORT).show(); vm.messageShown() }
    }
    val v = (state as? Load.Ready)?.value ?: return
    val mine = v.open.filter { it.wearerId == session.userId || it.keyholderId == session.userId }
    if (mine.isEmpty()) return
    // Round 3: each lock is a kit row in a card, opening the Chastity page; an ask to lock up is drawn as on the Chastity page.
    Column(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        mine.filter { it.status == "pending" }.forEach { l -> WarmLock(l, v.events, session, busy, vm, showWho = false) }
        val locked = mine.filter { it.status != "pending" }
        if (locked.isNotEmpty()) app.obey.ui.kit.Rows {
            locked.forEachIndexed { i, l ->
                if (i > 0) app.obey.ui.kit.RowDivider()
                WarmLockRow(l, session, onOpen)
            }
        }
    }
}
