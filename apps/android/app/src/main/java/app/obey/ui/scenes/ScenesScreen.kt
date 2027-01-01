package app.obey.ui.scenes

import app.obey.api.AftercarePlan
import app.obey.api.AftercarePlanInput
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import app.obey.api.ObeyApi
import app.obey.api.Scene
import app.obey.api.SceneInput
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
class ScenesViewModel @Inject constructor(private val api: ObeyApi, private val sessions: SessionRepository) : BaseViewModel() {
    val session get() = sessions.session
    internal val avatars = AvatarLoader(api)

    private val _state = MutableStateFlow<Load<List<Scene>>>(Load.Loading)
    val state: StateFlow<Load<List<Scene>>> = _state.asStateFlow()

    private val _plans = MutableStateFlow<List<AftercarePlan>>(emptyList())
    val plans: StateFlow<List<AftercarePlan>> = _plans.asStateFlow()

    fun load() {
        val rel = sessions.requireRelationshipId()
        viewModelScope.launch { runCatching { api.aftercarePlans(rel) }.onSuccess { _plans.value = it } }
        viewModelScope.launch {
            val result = loadCatching { api.scenes(rel) }
            // A reload that fails keeps the list on screen.
            if (result is Load.Ready || _state.value !is Load.Ready) _state.value = result
        }
    }

    fun savePlan(input: AftercarePlanInput, done: () -> Unit) = action {
        val saved = api.saveAftercarePlan(sessions.requireRelationshipId(), input)
        _plans.value = _plans.value.map { if (it.userId == saved.userId) saved else it }
        done()
    }

    fun log(input: SceneInput, done: (Scene) -> Unit) = action {
        val s = api.logScene(sessions.requireRelationshipId(), input)
        done(s)
        load()
    }
}

/** Mockup 77: your aftercare plan at the top, then each scene on a hairline, newest first. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ScenesScreen(onOpenSettings: () -> Unit, onOpen: (String) -> Unit, onAftercare: () -> Unit, vm: ScenesViewModel = hiltViewModel()) {
    // Reload on coming back from a scene, which may have changed.
    LifecycleResumeEffect(Unit) {
        vm.load()
        onPauseOrDispose { }
    }
    val state by vm.state.collectAsStateWithLifecycle()
    val plans by vm.plans.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    val session = vm.session ?: return
    var logging by remember { mutableStateOf(false) }
    WarmScenes(
        state, plans, session, busy, snackbar, onOpen, onAftercare,
        onRetry = vm::load,
        onLog = { input -> vm.log(input) { logging = false; onOpen(it.id) } },
        onSavePlan = { input, done -> vm.savePlan(input, done) },
        logging = logging,
        setLogging = { logging = it },
    )
}

