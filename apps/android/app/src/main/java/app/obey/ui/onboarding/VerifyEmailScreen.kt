package app.obey.ui.onboarding

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.hilt.navigation.compose.hiltViewModel
import app.obey.ui.settings.SettingsViewModel

/** Shown to email-and-password accounts until they click the link Firebase emailed them. */
@Composable
fun VerifyEmailScreen(email: String?, vm: SettingsViewModel = hiltViewModel()) {
    WarmVerifyEmailScreen(email, vm)
}
