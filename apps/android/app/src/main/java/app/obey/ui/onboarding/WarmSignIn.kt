package app.obey.ui.onboarding

import android.content.Intent
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.obey.ui.common.MessageEffect
import app.obey.ui.common.PageHeader
import app.obey.ui.kit.Field
import app.obey.ui.kit.GhostButton
import app.obey.ui.kit.KitType
import app.obey.ui.kit.PageGutter
import app.obey.ui.kit.PrimaryButton
import app.obey.ui.kit.TextAction
import app.obey.ui.kit.TextInput
import app.obey.ui.settings.SettingsViewModel
import kotlinx.coroutines.launch

/** Board 001: the name and tagline, Google first, then email and password. */
@Composable
fun WarmSignInScreen(vm: SettingsViewModel) {
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val uri = LocalUriHandler.current
    var email by rememberSaveable { mutableStateOf("") }
    var password by rememberSaveable { mutableStateOf("") }
    var devId by rememberSaveable { mutableStateOf("") }
    val c = MaterialTheme.colorScheme
    Scaffold(snackbarHost = { SnackbarHost(snackbar) }) { padding ->
        Box(Modifier.padding(padding).fillMaxSize(), contentAlignment = Alignment.Center) {
            Column(
                Modifier.widthIn(max = 440.dp).fillMaxWidth().verticalScroll(rememberScrollState()).imePadding().padding(horizontal = PageGutter, vertical = 32.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Column(Modifier.fillMaxWidth().padding(bottom = 32.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("Fealty", style = MaterialTheme.typography.displayMedium, color = c.onSurface)
                    Text("Less upkeep. More of each other.", style = MaterialTheme.typography.bodyLarge, color = c.onSurfaceVariant)
                }
                if (vm.firebaseAvailable) {
                    PrimaryButton("Continue with Google", { scope.launch { googleSignIn(context, vm) } }, enabled = !busy)
                    Field("Email") { TextInput(email, { email = it }, "Email", email = true) }
                    Field("Password") { TextInput(password, { password = it }, "Password", password = true) }
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        GhostButton("Sign in", { vm.signInEmail(email, password, create = false) }, enabled = !busy && email.isNotBlank() && password.length >= 6)
                        TextAction("Create account", { if (email.isNotBlank() && password.length >= 6) vm.signInEmail(email, password, create = true) else vm.reportError("Enter an email and a password of 6 or more characters") })
                    }
                }
                if (vm.devAuthAllowed) {
                    Field("Dev user id", hint = "Sends X-Dev-User to ${vm.apiBaseUrl}") { TextInput(devId, { devId = it.trim() }, "Dev user id") }
                    Row { GhostButton("Use dev user", { vm.setDevUser(devId) }, enabled = !busy && devId.isNotBlank()) }
                }
                Text("Have an invite link? Open it and you'll join straight away.", Modifier.fillMaxWidth().padding(top = 8.dp), style = KitType.rowSub, color = c.outline, textAlign = TextAlign.Center)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
                    Text("18+ only · ", style = KitType.rowSub, color = c.outline)
                    Text("Privacy", Modifier.clickable { uri.openUri("https://fealty.me/privacy") }, style = KitType.rowSub, color = c.outline)
                    Text(" · ", style = KitType.rowSub, color = c.outline)
                    Text("Terms", Modifier.clickable { uri.openUri("https://fealty.me/terms") }, style = KitType.rowSub, color = c.outline)
                }
            }
        }
    }
}

/** Board 002: shown to email accounts until they open the link. Coming back to the app checks again. */
@Composable
fun WarmVerifyEmailScreen(email: String?, vm: SettingsViewModel) {
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { vm.checkVerification(quiet = true) }
    val context = LocalContext.current
    Scaffold(
        topBar = {
            PageHeader(
                "Check your email.",
                sub = "We sent a link to ${email ?: "your address"}.",
                navigation = { IconButton(onClick = vm::signOut) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Back") } },
            )
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        Column(Modifier.padding(padding).padding(horizontal = PageGutter, vertical = 8.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Box(Modifier.weight(1f)) {
                    PrimaryButton("Open email app", {
                        runCatching { context.startActivity(Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_EMAIL).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
                    })
                }
                TextAction("Send it again", vm::resendVerification)
            }
            Row { TextAction("Wrong address? Change it", vm::signOut) }
            if (busy) Text("Checking…", style = KitType.rowSub, color = MaterialTheme.colorScheme.outline)
        }
    }
}
