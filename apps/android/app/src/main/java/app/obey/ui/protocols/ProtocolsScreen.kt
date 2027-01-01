package app.obey.ui.protocols

import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import app.obey.api.ObeyApi
import app.obey.api.Protocol
import app.obey.api.ReorderInput
import app.obey.api.Rule
import app.obey.data.Session
import app.obey.data.SessionRepository
import app.obey.ui.common.BaseViewModel
import app.obey.ui.common.Load
import app.obey.ui.common.LocalFeatures
import app.obey.ui.common.MessageEffect
import app.obey.ui.common.loadCatching
import app.obey.ui.rules.inOrder
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

data class ProtocolsData(val protocols: List<Protocol>, val rules: List<Rule>)

@HiltViewModel
class ProtocolsViewModel @Inject constructor(
    private val api: ObeyApi,
    private val sessions: SessionRepository,
) : BaseViewModel() {
    private val _state = MutableStateFlow<Load<ProtocolsData>>(Load.Loading)
    val state: StateFlow<Load<ProtocolsData>> = _state.asStateFlow()
    val session: Session? get() = sessions.session

    init {
        refresh()
    }

    fun refresh() {
        viewModelScope.launch {
            if (_state.value !is Load.Ready) _state.value = Load.Loading
            _state.value = loadCatching {
                val rel = sessions.requireRelationshipId()
                coroutineScope {
                    val protocols = async { api.protocols(rel) }
                    val rules = async { api.rules(rel) }
                    ProtocolsData(protocols.await().sortedWith(compareBy({ it.position }, { it.createdAt })), rules.await().inOrder())
                }
            }
        }
    }

    fun reorder(protocols: List<Protocol>) {
        val current = (_state.value as? Load.Ready)?.value ?: return
        _state.value = Load.Ready(current.copy(protocols = protocols))
        action {
            val saved = api.reorderProtocols(sessions.requireRelationshipId(), ReorderInput(protocols.map { it.id }))
            _state.value = Load.Ready(current.copy(protocols = saved.sortedWith(compareBy({ it.position }, { it.createdAt }))))
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ProtocolsScreen(onOpen: (String) -> Unit, onNew: () -> Unit, onOpenSettings: () -> Unit, onOpenLog: () -> Unit, onRules: (() -> Unit)? = null, vm: ProtocolsViewModel = hiltViewModel()) {
    val state by vm.state.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    LifecycleResumeEffect(Unit) {
        vm.refresh()
        onPauseOrDispose { }
    }
    val canManage = vm.session?.canManage == true
    val showRules = LocalFeatures.current.rules
    app.obey.ui.rules.WarmProtocols(state, showRules, canManage, snackbar, onOpen, onNew, onOpenLog, onRules, onRetry = vm::refresh, onReorder = vm::reorder)
}

