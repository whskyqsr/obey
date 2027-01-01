package app.obey.ui.settings

import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.hilt.navigation.compose.hiltViewModel

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SettingsScreen(onBack: () -> Unit, onOpenDynamic: () -> Unit, onOpenLimits: () -> Unit = {}, onOpenFeatures: () -> Unit = onOpenDynamic, vm: SettingsViewModel = hiltViewModel()) {
    return WarmSettingsScreen(onBack, onOpenDynamic, onOpenLimits, onOpenFeatures, vm)
}

