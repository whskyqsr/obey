package app.obey.ui.today

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Remove
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.obey.api.CountState
import app.obey.api.Occurrence
import app.obey.ui.common.formatTime
import app.obey.ui.kit.Check
import app.obey.ui.kit.Chips
import app.obey.ui.kit.Field
import app.obey.ui.kit.GhostButton
import app.obey.ui.kit.KitType
import app.obey.ui.kit.ListRow
import app.obey.ui.kit.Panel
import app.obey.ui.kit.PrimaryButton
import app.obey.ui.kit.RowDivider
import app.obey.ui.kit.Rows
import app.obey.ui.kit.TextInput
import app.obey.ui.mood.Scale
import app.obey.ui.proof.ProofPhotos
import app.obey.ui.proof.proofViewModel
import java.time.Instant
import java.time.ZonedDateTime
import kotlinx.coroutines.delay

/*
 * Round 3 action panels (boards 018, 019, 021, 033), as on web: finishing a task, the one-time photo terms, fixing a
 * count and sending a task back. Each stands in for the old sheet of the same job while the preview is on.
 */

/** Board 018: the photo, the mood, a word for the partner, then Send (or Mark done). */
@Composable
fun WarmDone(o: Occurrence, onDismiss: () -> Unit, sendTo: String?, onDone: (note: String, mood: Int?, entry: String?) -> Unit) {
    var note by remember(o.id) { mutableStateOf("") }
    var mood by remember(o.id) { mutableStateOf<Int?>(null) }
    var entry by remember(o.id) { mutableStateOf("") }
    val photos by proofViewModel(o.id).photos.collectAsStateWithLifecycle()
    val c = MaterialTheme.colorScheme
    val needsProof = o.proofRequired && photos.isEmpty() && note.isBlank() && !(o.asksJournal && entry.isNotBlank())
    val sending = o.isCounted
    val title = if (sending) (if (o.countMax != null && o.countMax == o.countMin) "${o.count} of ${o.countMax}" else "${o.count} done") + ": ${o.title}" else o.title
    val action = when {
        o.asksJournal -> "Save entry"
        o.approvalRequired && sendTo != null -> "Send to $sendTo"
        sending -> "Send"
        o.askMood -> "Check in"
        else -> "Mark done"
    }
    val dirty = app.obey.ui.kit.rememberDirty(note, mood, entry)
    Panel(
        title = title,
        onDismiss = onDismiss,
        footer = {
            PrimaryButton(action, { onDone(note, mood, entry.takeIf { o.asksJournal }) }, enabled = !needsProof && (!o.askMood || mood != null) && (!o.asksJournal || entry.isNotBlank()))
        }, dirty = dirty,
    ) {
        if (sending && o.approvalRequired) Text("${sendTo ?: "Your Dominant"} approves it. Your count is locked until then.", style = KitType.rowSub, color = c.outline)
        if (o.asksJournal) {
            o.journalPrompt?.takeIf { it.isNotBlank() }?.let { Text(it.trim(), style = KitType.row, color = c.onSurface) }
            Field("Your entry") { TextInput(entry, { entry = it.take(100_000) }, "Your entry", lines = 6) }
            Text("Saved to your journal and shared with ${sendTo ?: "your partner"}.", style = KitType.meta, color = c.outline)
        } else {
            ProofPhotos(o.id, canAdd = true)
            if (o.proofRequired) Text("This one needs proof: a photo, a note, or both.", style = KitType.meta, color = c.outline)
        }
        if (o.askMood) Field("How do you feel?") { Scale(energy = false, value = mood, onPick = { mood = it }, size = 40.dp) }
        if (!o.asksJournal) {
            val label = if (o.proofRequired || sendTo == null) "Note" else "A word for $sendTo"
            Field(label) { TextInput(note, { note = it.take(5000) }, label, lines = 2, placeholder = if (o.proofRequired) null else "Optional") }
        }
    }
}

/** Board 019: the one-time 18+ and rules check before a first proof photo. Every box, no way around them. */
@Composable
fun WarmProofTerms(onDismiss: () -> Unit, onAgree: () -> Unit, partner: String? = null) {
    val ticked = remember { mutableStateListOf(false, false, false) }
    val c = MaterialTheme.colorScheme
    val rows = listOf("Everyone in it is 18 or over", "Everyone in it agreed to it", "Photos follow the rules in our Terms")
    Panel(
        title = "Before your first photo",
        onDismiss = onDismiss,
        footer = { PrimaryButton("Continue", onAgree, enabled = ticked.all { it }) },
    ) {
        Rows(inset = false) {
            rows.forEachIndexed { i, t ->
                if (i > 0) RowDivider()
                ListRow(title = t, lead = { Check(ticked[i]) }, trailing = {}, onClick = { ticked[i] = !ticked[i] }, label = "${if (ticked[i]) "Untick" else "Tick"} $t")
            }
        }
        Text(
            "Photos are only for you${partner?.let { " and $it" } ?: ""}, and are deleted after the time your dynamic set. Either of you can report one.",
            style = KitType.meta,
            color = c.outline,
        )
    }
}

/** Board 021: minus, the count, plus; Save, or Send now once it's met and it's sent for approval. */
@Composable
fun WarmCount(o: Occurrence, onDismiss: () -> Unit, onSave: (Int) -> Unit, partner: String? = null, onSend: ((Int) -> Unit)? = null) {
    var n by rememberSaveable(o.id) { mutableIntStateOf(o.count) }
    val state = o.countState(n)
    val c = MaterialTheme.colorScheme
    val met = state == CountState.Ok && o.countMin != null && n >= o.countMin
    val canSend = onSend != null && met && o.sentWhenMet
    val goal = o.countMax ?: o.countMin
    val hint = when {
        state == CountState.Over -> "Over by ${n - o.countMax!!}; it counts as failed."
        o.approvalRequired && partner != null -> "$partner approves the count at ${formatTime(o.dueAt)}, or when you send it."
        else -> "${o.countBounds.replaceFirstChar { it.uppercase() }}, by ${formatTime(o.dueAt)}."
    }
    val dirty = app.obey.ui.kit.rememberDirty(n)
    Panel(
        title = o.title,
        onDismiss = onDismiss,
        footer = {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Box(Modifier.weight(1f)) { PrimaryButton("Save", { if (n == o.count) onDismiss() else onSave(n) }) }
                if (canSend) Box(Modifier.weight(1f)) { GhostButton("Send now", { onSend!!(n) }) }
            }
        }, dirty = dirty,
    ) {
        Row(Modifier.fillMaxWidth().padding(vertical = 16.dp), horizontalArrangement = Arrangement.spacedBy(32.dp, Alignment.CenterHorizontally), verticalAlignment = Alignment.CenterVertically) {
            IconButton({ n -= 1 }, enabled = n > 0, modifier = Modifier.size(56.dp).clip(CircleShape).background(c.surfaceContainerHigh)) { Icon(Icons.Outlined.Remove, "One fewer") }
            Text(
                buildAnnotatedString {
                    append("$n")
                    if (goal != null) withStyle(SpanStyle(fontSize = KitType.row.fontSize, color = c.outline)) { append(" / $goal") }
                },
                style = KitType.stat,
                color = if (state == CountState.Over) c.error else c.onSurface,
                textAlign = TextAlign.Center,
                modifier = Modifier.widthIn(min = 96.dp),
            )
            IconButton({ n += 1 }, modifier = Modifier.size(56.dp).clip(CircleShape).background(c.surfaceContainerHigh)) { Icon(Icons.Outlined.Add, "One more") }
        }
        Text(hint, style = KitType.meta, color = if (state == CountState.Over) c.error else c.outline, textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth())
    }
}

private enum class Again { Same, Hour, Tomorrow }

/** Board 033: their photo, why, when it's due again, Send back. [onConfirm] gets the new deadline, or null to keep it. */
@Composable
fun WarmSendBack(o: Occurrence, onDismiss: () -> Unit, who: String?, onConfirm: (comment: String?, dueAt: String?) -> Unit) {
    var text by remember(o.id) { mutableStateOf("") }
    val future = runCatching { Instant.parse(o.dueAt).isAfter(Instant.now()) }.getOrDefault(false)
    var again by remember(o.id) { mutableStateOf(if (future) Again.Same else Again.Hour) }
    fun dueAt(): String? = when (again) {
        Again.Same -> null
        Again.Hour -> Instant.now().plusSeconds(3600).toString()
        Again.Tomorrow -> {
            var d = ZonedDateTime.parse(o.dueAt).plusDays(1)
            while (d.toInstant().isBefore(Instant.now().plusSeconds(3600))) d = d.plusDays(1)
            d.toInstant().toString()
        }
    }
    val dirty = app.obey.ui.kit.rememberDirty(text, again)
    Panel(
        title = "Send back ${o.title}",
        onDismiss = onDismiss,
        footer = { PrimaryButton("Send back", { onConfirm(text.trim().ifEmpty { null }, dueAt()) }) }, dirty = dirty,
    ) {
        ProofPhotos(o.id, canAdd = false)
        Field("Say why") { TextInput(text, { if (it.length <= 2000) text = it }, "Say why", lines = 2, placeholder = who?.let { "$it sees this under the task" }) }
        Chips(
            again,
            buildList {
                if (future) add(Again.Same to "Same deadline")
                add(Again.Hour to "+1 hour")
                add(Again.Tomorrow to "Tomorrow")
            },
            { again = it },
        )
    }
}

/** Round 3 (board 020): a step that names its minutes ("Kneel by the bed for five minutes") counts them down. */
@Composable
internal fun StepTimer(title: String) {
    val numbers = mapOf("one" to 1, "two" to 2, "three" to 3, "four" to 4, "five" to 5, "six" to 6, "seven" to 7, "eight" to 8, "nine" to 9, "ten" to 10, "fifteen" to 15, "twenty" to 20, "thirty" to 30)
    val m = Regex("""\b(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty)[ -]minutes?\b""", RegexOption.IGNORE_CASE).find(title)
    val total = m?.let { (it.groupValues[1].toIntOrNull() ?: numbers[it.groupValues[1].lowercase()] ?: 0) * 60 } ?: 0
    if (total == 0) return
    var left by remember(title) { mutableIntStateOf(total) }
    LaunchedEffect(title) {
        val start = System.currentTimeMillis()
        while (left > 0) {
            delay(1000)
            left = (total - ((System.currentTimeMillis() - start) / 1000).toInt()).coerceAtLeast(0)
        }
    }
    Text("${left / 60}:${(left % 60).toString().padStart(2, '0')}", style = KitType.stat, color = MaterialTheme.colorScheme.onSurface, modifier = Modifier.padding(top = 24.dp))
}
