package app.obey.ui.settings

import androidx.compose.runtime.getValue
import androidx.lifecycle.viewModelScope
import app.obey.api.DeviceStatus
import app.obey.api.ObeyApi
import app.obey.auth.AuthManager
import app.obey.data.SettingsStore
import app.obey.push.DeviceRegistrar
import app.obey.ui.common.BaseViewModel
import dagger.hilt.android.lifecycle.HiltViewModel
import javax.inject.Inject
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

data class PushDevices(val here: DeviceStatus?, val others: List<DeviceStatus>, val loaded: Boolean)

/** Whether push gets through to this phone: its registration, the last push sent and received, and a test. */
@HiltViewModel
class PushHealthViewModel @Inject constructor(
    private val api: ObeyApi,
    private val registrar: DeviceRegistrar,
    private val settings: SettingsStore,
    auth: AuthManager,
) : BaseViewModel() {
    val available = auth.firebaseAvailable

    private val _devices = MutableStateFlow(PushDevices(null, emptyList(), false))
    val devices: StateFlow<PushDevices> = _devices.asStateFlow()

    val receivedAt: StateFlow<String?> = settings.pushReceivedAt.stateIn(viewModelScope, SharingStarted.Eagerly, null)

    private suspend fun show(list: List<DeviceStatus>) {
        val tail = settings.pushToken()?.takeLast(12)
        val here = list.firstOrNull { it.tokenTail == tail }
        _devices.value = PushDevices(here, list.filter { it !== here }, true)
    }

    fun load() {
        if (!available) return
        viewModelScope.launch { runCatching { api.devices() }.onSuccess { show(it) } }
    }

    fun test() = action {
        val list = api.testPush()
        show(list)
        say(if (list.isEmpty()) "No devices to send to yet" else "Test sent. It should arrive in a few seconds.")
    }

    fun reRegister() = action {
        val ok = registrar.register()
        say(if (ok) "This phone is registered for notifications" else "Couldn't register this phone; try again later")
        delay(300)
        load()
    }
}

