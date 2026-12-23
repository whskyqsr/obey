package app.obey.ui.common

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.border
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.ProvideTextStyle
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

/**
 * The slide-up panel for anything you fill in or pick from: editors, pickers, forms, a photo to look at (DESIGN.md,
 * "Sheets and dialogs"). It takes the same slots as Material's AlertDialog, so a dialog becomes a sheet by its name alone.
 * A short yes/no confirm stays an AlertDialog.
 *
 * The buttons share the bottom row in equal widths, Cancel (dismissButton) on the left and the action (confirmButton)
 * on the right, as in mockup 61; with one of them it fills the row. [extraButton] (such as Delete) sits under the row.
 * Like AlertDialog's, [text] doesn't scroll on its own: content that can run long scrolls itself (a scroll here as well
 * would nest two and crash).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Sheet(
    onDismissRequest: () -> Unit,
    confirmButton: (@Composable () -> Unit)? = null,
    modifier: Modifier = Modifier,
    dismissButton: (@Composable () -> Unit)? = null,
    extraButton: (@Composable () -> Unit)? = null,
    title: (@Composable () -> Unit)? = null,
    text: (@Composable () -> Unit)? = null,
    containerColor: Color = MaterialTheme.colorScheme.surface,
) {
    val c = MaterialTheme.colorScheme
    ModalBottomSheet(
        onDismissRequest = onDismissRequest,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        containerColor = containerColor,
        modifier = modifier,
    ) {
        Column(
            Modifier.fillMaxWidth().navigationBarsPadding().imePadding().padding(horizontal = 24.dp).padding(bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            if (title != null) {
                CompositionLocalProvider(LocalContentColor provides c.onSurface) {
                    ProvideTextStyle(MaterialTheme.typography.headlineMedium, title)
                }
            }
            if (text != null) {
                Box(Modifier.weight(1f, fill = false)) {
                    CompositionLocalProvider(LocalContentColor provides c.onSurfaceVariant) {
                        ProvideTextStyle(MaterialTheme.typography.bodyMedium, text)
                    }
                }
            }
            SheetButtons(dismissButton, confirmButton, extraButton)
        }
    }
}

/** A date picker in a [Sheet], with DatePickerDialog's slots. The picker sits on the page colour, not a grey block. */
@Composable
fun DatePickerSheet(
    onDismissRequest: () -> Unit,
    confirmButton: @Composable () -> Unit,
    modifier: Modifier = Modifier,
    dismissButton: (@Composable () -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    val c = MaterialTheme.colorScheme
    Sheet(
        onDismissRequest = onDismissRequest,
        confirmButton = confirmButton,
        dismissButton = dismissButton,
        modifier = modifier,
        text = {
            MaterialTheme(colorScheme = c.copy(surfaceContainerHigh = c.surface)) {
                Column(Modifier.fillMaxWidth(), content = content)
            }
        },
    )
}

@Composable
private fun SheetButtons(dismiss: (@Composable () -> Unit)?, confirm: (@Composable () -> Unit)?, extra: (@Composable () -> Unit)?) {
    if (dismiss == null && confirm == null && extra == null) return
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (dismiss != null || confirm != null) {
            val c = MaterialTheme.colorScheme
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                // propagateMinConstraints stretches whatever button the caller passed to its half of the row.
                if (dismiss != null) {
                    // Cancel is an outlined ink button (mockup 61): a TextButton passed in takes ink instead of the accent.
                    Box(
                        Modifier.weight(1f).heightIn(min = 48.dp).border(1.dp, c.onSurface, MaterialTheme.shapes.small),
                        propagateMinConstraints = true,
                    ) { MaterialTheme(colorScheme = c.copy(primary = c.onSurface)) { dismiss() } }
                }
                if (confirm != null) Box(Modifier.weight(1f).heightIn(min = 48.dp), propagateMinConstraints = true) { confirm() }
            }
        }
        if (extra != null) Box(Modifier.fillMaxWidth().heightIn(min = 48.dp), propagateMinConstraints = true) { extra() }
    }
}
