package app.obey.ui.today

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import app.obey.api.Occurrence

/** Sets the count outright, for a mis-tap or one marked late. */
@Composable
fun CountDialog(o: Occurrence, onDismiss: () -> Unit, onSave: (Int) -> Unit, partner: String? = null, onSend: ((Int) -> Unit)? = null) {
    WarmCount(o, onDismiss, onSave, partner, onSend)
}
