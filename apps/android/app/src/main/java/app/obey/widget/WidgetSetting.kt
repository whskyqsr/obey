package app.obey.widget

import android.content.Context
import androidx.compose.material.icons.outlined.Widgets
import androidx.compose.runtime.getValue
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import app.obey.data.SettingsStore
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import javax.inject.Inject
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

@HiltViewModel
class WidgetSettingViewModel @Inject constructor(
    private val settings: SettingsStore,
    @ApplicationContext private val context: Context,
) : ViewModel() {
    val names = settings.widgetNames.stateIn(viewModelScope, SharingStarted.Eagerly, false)
    val tick = settings.widgetTick.stateIn(viewModelScope, SharingStarted.Eagerly, true)
    val appLock = settings.appLock.stateIn(viewModelScope, SharingStarted.Eagerly, false)

    fun setNames(on: Boolean) = viewModelScope.launch {
        settings.setWidgetNames(on)
        Widgets.update(context)
    }

    fun setTick(on: Boolean) = viewModelScope.launch {
        settings.setWidgetTick(on)
        Widgets.update(context)
    }
}

