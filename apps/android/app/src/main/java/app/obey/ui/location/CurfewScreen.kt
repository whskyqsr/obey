package app.obey.ui.location

import androidx.compose.material.icons.outlined.Home
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.viewModelScope
import app.obey.api.Consequence
import app.obey.api.Curfew
import app.obey.api.CurfewInput
import app.obey.api.ObeyApi
import app.obey.data.Session
import app.obey.data.SessionRepository
import app.obey.ui.common.BaseViewModel
import dagger.hilt.android.lifecycle.HiltViewModel
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** "22:00" as "10:00 PM". */
fun clockLabel(hhmm: String): String = runCatching { LocalTime.parse(hhmm).format(DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT)) }.getOrDefault(hhmm)

/** "Home by 10:00 PM, in until 6:00 AM", or with weekends "Sun–Thu by 10:00 PM, Fri–Sat by 12:00 AM, in until 6:00 AM". */
fun describeCurfew(c: CurfewInput): String {
    val by = c.weekendTime?.let { "Sun–Thu by ${clockLabel(c.time)}, Fri–Sat by ${clockLabel(it)}" } ?: "Home by ${clockLabel(c.time)}"
    return "$by, in until ${clockLabel(c.until)}"
}

/** A sub's curfew settings: a Dominant sets it; the sub sees what it is. */
@HiltViewModel
class CurfewViewModel @Inject constructor(private val api: ObeyApi, private val sessions: SessionRepository) : BaseViewModel() {
    val session: Session? get() = sessions.session
    private val relId: String? get() = sessions.session?.relationship?.id

    private val _curfew = MutableStateFlow<Curfew?>(null)
    val curfew: StateFlow<Curfew?> = _curfew.asStateFlow()

    private val _consequences = MutableStateFlow<List<Consequence>>(emptyList())
    val consequences: StateFlow<List<Consequence>> = _consequences.asStateFlow()

    init {
        load()
    }

    fun load() {
        val id = relId ?: return
        viewModelScope.launch {
            runCatching { api.curfew(id) }.onSuccess { _curfew.value = it }.onFailure { say(it.message ?: "Couldn't load curfew") }
            if (sessions.session?.canManage == true && sessions.session?.relationship?.features?.consequences == true) {
                _consequences.value = runCatching { api.consequences(id) }.getOrDefault(emptyList())
            }
        }
    }

    fun save(input: CurfewInput) = action {
        val was = _curfew.value?.settings?.enabled == true
        _curfew.value = api.saveCurfew(relId!!, input)
        say(if (!input.enabled) "Curfew is off" else if (was) "Curfew saved" else "Curfew is on")
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CurfewScreen(onBack: () -> Unit, onPlaces: () -> Unit, vm: CurfewViewModel = hiltViewModel(), places: LocationViewModel = hiltViewModel()) {
    WarmCurfewScreen(onBack, onPlaces, vm, places)
}

