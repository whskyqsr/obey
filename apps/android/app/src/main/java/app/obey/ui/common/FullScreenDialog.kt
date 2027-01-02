package app.obey.ui.common

import android.os.Build
import android.view.ViewGroup
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.core.view.WindowCompat

/**
 * A dialog that fills the whole screen, behind the status and navigation bars, like the
 * activity does. Content pads itself with window insets (Scaffold and TopAppBar do this,
 * a bottom bar needs navigationBarsPadding()).
 *
 * A plain Dialog with decorFitsSystemWindows = false isn't enough: some phones (seen on a
 * Samsung with three-button navigation) still place the dialog window below the status bar
 * at full screen height, so it runs under the navigation bar while reporting no inset for it,
 * and a bottom Save button ends up behind the nav buttons. Here the window is told outright
 * to cover the screen and fit no insets, so the insets it reports match where it really is.
 */
@Composable
fun FullScreenDialog(onDismissRequest: () -> Unit, content: @Composable () -> Unit) {
    Dialog(
        onDismissRequest = onDismissRequest,
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
    ) {
        FullScreenWindow()
        content()
    }
}

/**
 * Makes the dialog window this is composed in cover the whole screen and report real insets (see [FullScreenDialog]).
 * For a dialog that something else opens, such as a navigation `dialog<Route>` destination (the task form panel): without
 * it the window ran a status bar's height past the bottom of the screen, so Save sat under the gesture bar or off it.
 */
@Composable
fun FullScreenWindow() {
    val view = LocalView.current
    val lightBars = MaterialTheme.colorScheme.surface.luminance() > 0.5f
    SideEffect {
        val window = (view.parent as? DialogWindowProvider)?.window ?: return@SideEffect
        window.setLayout(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.attributes = window.attributes.apply { fitInsetsTypes = 0 }
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes = window.attributes.apply {
                layoutInDisplayCutoutMode = android.view.WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
        @Suppress("DEPRECATION")
        window.statusBarColor = android.graphics.Color.TRANSPARENT
        @Suppress("DEPRECATION")
        window.navigationBarColor = android.graphics.Color.TRANSPARENT
        WindowCompat.getInsetsController(window, view).apply {
            isAppearanceLightStatusBars = lightBars
            isAppearanceLightNavigationBars = lightBars
        }
    }
}
