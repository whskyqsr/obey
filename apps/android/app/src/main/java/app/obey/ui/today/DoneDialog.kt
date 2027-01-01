package app.obey.ui.today

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import app.obey.api.Occurrence

/** True when marking it done needs the Done dialog rather than one tap: it needs proof, or it's a check-in. */
val Occurrence.needsDoneDialog get() = proofRequired || askMood || asksJournal

/**
 * Marks an occurrence done, with an optional note. A task that needs proof asks for a photo or a note, and a
 * check-in asks how they feel first.
 */
@Composable
fun DoneDialog(o: Occurrence, onDismiss: () -> Unit, sendTo: String? = null, onDone: (note: String, mood: Int?, entry: String?) -> Unit) {
    WarmDone(o, onDismiss, sendTo, onDone)
}
