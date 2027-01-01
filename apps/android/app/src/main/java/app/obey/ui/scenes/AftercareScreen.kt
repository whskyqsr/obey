package app.obey.ui.scenes

import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import app.obey.api.AftercarePlan
import app.obey.api.AftercarePlanInput
import app.obey.api.ObeyApi
import app.obey.data.SessionRepository
import app.obey.ui.common.BaseViewModel
import app.obey.ui.common.Load
import app.obey.ui.common.MessageEffect
import app.obey.ui.common.loadCatching
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

@HiltViewModel
class AftercareViewModel @Inject constructor(private val api: ObeyApi, private val sessions: SessionRepository) : BaseViewModel() {
    val session get() = sessions.session
    internal val avatars = AvatarLoader(api)

    private val _state = MutableStateFlow<Load<List<AftercarePlan>>>(Load.Loading)
    val state: StateFlow<Load<List<AftercarePlan>>> = _state.asStateFlow()

    fun load() {
        val rel = sessions.requireRelationshipId()
        viewModelScope.launch { _state.value = loadCatching { api.aftercarePlans(rel) } }
    }

    fun save(input: AftercarePlanInput, done: () -> Unit) = action {
        val saved = api.saveAftercarePlan(sessions.requireRelationshipId(), input)
        (_state.value as? Load.Ready)?.let { s -> _state.value = Load.Ready(s.value.map { if (it.userId == saved.userId) saved else it }) }
        done()
    }
}

/** What each person needs afterwards; everyone edits only their own. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AftercareScreen(onBack: () -> Unit, vm: AftercareViewModel = hiltViewModel()) {
    LaunchedEffect(Unit) { vm.load() }
    val state by vm.state.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    val session = vm.session ?: return
    WarmAftercare(state, session, busy, snackbar, onBack, vm::load) { input, done -> vm.save(input, done) }
}

