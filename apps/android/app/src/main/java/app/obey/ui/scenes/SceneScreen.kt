package app.obey.ui.scenes

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.SnackbarHostState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import androidx.navigation.toRoute
import app.obey.api.ObeyApi
import app.obey.api.Scene
import app.obey.api.SceneCheckInput
import app.obey.api.SceneInput
import app.obey.api.SceneSideInput
import app.obey.data.SessionRepository
import app.obey.ui.SceneRoute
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
class SceneViewModel @Inject constructor(private val api: ObeyApi, private val sessions: SessionRepository, savedState: SavedStateHandle) : BaseViewModel() {
    val session get() = sessions.session
    internal val avatars = AvatarLoader(api)
    val sceneId = savedState.toRoute<SceneRoute>().sceneId

    private val _state = MutableStateFlow<Load<Scene>>(Load.Loading)
    val state: StateFlow<Load<Scene>> = _state.asStateFlow()

    fun load() {
        viewModelScope.launch { _state.value = loadCatching { api.scene(sceneId) } }
    }

    fun save(input: SceneInput, done: () -> Unit) = action {
        _state.value = Load.Ready(api.updateScene(sceneId, input))
        done()
    }

    fun delete(done: () -> Unit) = action {
        api.deleteScene(sceneId)
        done()
    }

    fun share(input: SceneSideInput) = action {
        _state.value = Load.Ready(api.shareSceneSide(sceneId, input))
    }

    fun check(mood: Int, note: String) = action {
        _state.value = Load.Ready(api.checkInOnScene(sceneId, SceneCheckInput(mood, note)))
        say("Saved with the scene")
    }
}

/** One scene: what happened, each person's side once they've both shared, the next-day check-ins and comments. */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
fun SceneScreen(onBack: () -> Unit, vm: SceneViewModel = hiltViewModel()) {
    LaunchedEffect(Unit) { vm.load() }
    val state by vm.state.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    val session = vm.session ?: return
    WarmScene(vm, state, session, busy, snackbar, onBack)
}

