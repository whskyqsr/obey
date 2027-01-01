package app.obey.ui.onboarding

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.hilt.navigation.compose.hiltViewModel
import app.obey.ui.settings.SettingsViewModel

/**
 * The first screen after signing in, for someone with no dynamic yet (mockup 33): start one, picking a role, or join
 * with an invite, then Continue. The new dynamic then opens on its setup steps (WelcomeScreen).
 */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
fun RelationshipSetupScreen(vm: SettingsViewModel = hiltViewModel()) {
    WarmFirstSetupScreen(vm)
}

