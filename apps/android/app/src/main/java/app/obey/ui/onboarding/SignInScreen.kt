package app.obey.ui.onboarding

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import android.util.Log
import androidx.credentials.CredentialManager
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.hilt.navigation.compose.hiltViewModel
import app.obey.ui.settings.SettingsViewModel
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential

@Composable
fun SignInScreen(vm: SettingsViewModel = hiltViewModel()) {
    WarmSignInScreen(vm)
}

/** Google sign-in through Credential Manager, then exchanged for a Firebase session. */
internal suspend fun googleSignIn(context: Context, vm: SettingsViewModel) {
    val clientId = vm.googleClientId()
    if (clientId == null) {
        vm.reportError("Google sign-in needs the web client id from google-services.json")
        return
    }
    // The button flow: always shows Google's account picker (and lets someone add an account), unlike the
    // one-tap sheet, which answers "No credentials available" when it has nothing to offer or is cooling down.
    val option = GetSignInWithGoogleOption.Builder(clientId).build()
    val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
    try {
        val result = CredentialManager.create(context).getCredential(context, request)
        val credential = result.credential
        if (credential is CustomCredential && credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
            vm.signInGoogle(GoogleIdTokenCredential.createFrom(credential.data).idToken)
        } else {
            vm.reportError("Unexpected credential type")
        }
    } catch (e: GetCredentialException) {
        // Google also reports some setup problems as a cancellation after an account is picked,
        // so say what came back instead of failing silently.
        Log.w("SignIn", "Google sign-in failed: ${e.type}", e)
        val why = e.message?.takeIf { it.isNotBlank() } ?: e.type
        // [16] and [10] mean Google didn't match this app's package and signing certificate to an Android
        // OAuth client, so show the certificate the installed app is actually signed with.
        val cert = if (why.startsWith("[16]") || why.startsWith("[10]")) " · app SHA-1 ${signingSha1(context)}" else ""
        vm.reportError(
            if (e is GetCredentialCancellationException) "Google sign-in didn't finish ($why)$cert"
            else "Google sign-in failed ($why)$cert"
        )
    } catch (e: Exception) {
        Log.w("SignIn", "Google sign-in failed", e)
        vm.reportError("Google sign-in failed (${e.message ?: e.javaClass.simpleName})")
    }
}

/** SHA-1 of the certificate this install is signed with (Play's app signing key for Play installs). */
@Suppress("DEPRECATION")
private fun signingSha1(context: Context): String = runCatching {
    val pm = context.packageManager
    val certs = if (android.os.Build.VERSION.SDK_INT >= 28) {
        val info = pm.getPackageInfo(context.packageName, android.content.pm.PackageManager.GET_SIGNING_CERTIFICATES).signingInfo
        if (info == null) emptyArray() else if (info.hasMultipleSigners()) info.apkContentsSigners else info.signingCertificateHistory
    } else {
        pm.getPackageInfo(context.packageName, android.content.pm.PackageManager.GET_SIGNATURES).signatures ?: emptyArray()
    }
    certs.joinToString(" / ") { sig ->
        java.security.MessageDigest.getInstance("SHA-1").digest(sig.toByteArray()).joinToString(":") { "%02X".format(it) }
    }.ifEmpty { "unknown" }
}.getOrElse { "unknown" }

