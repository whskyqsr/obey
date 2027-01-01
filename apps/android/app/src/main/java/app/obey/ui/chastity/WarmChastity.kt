package app.obey.ui.chastity

import android.graphics.BitmapFactory
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.background
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.LockOpen
import androidx.compose.material.icons.outlined.Password
import androidx.compose.material.icons.outlined.PhotoCamera
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.DatePicker
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import app.obey.api.ChastityEvent
import app.obey.api.ChastityLock
import app.obey.api.ChastityLockInput
import app.obey.api.ChastityView
import app.obey.api.Member
import app.obey.data.Session
import app.obey.ui.common.DatePickerSheet
import app.obey.ui.common.ErrorBox
import app.obey.ui.common.Load
import app.obey.ui.common.LoadingBox
import app.obey.ui.common.formatDateTime
import app.obey.ui.common.parseInstant
import app.obey.ui.kit.Chips
import app.obey.ui.kit.Confirm
import app.obey.ui.kit.EmptyState
import app.obey.ui.kit.Field
import app.obey.ui.kit.GhostButton
import app.obey.ui.kit.Group
import app.obey.ui.kit.GroupTitle
import app.obey.ui.kit.KitType
import app.obey.ui.kit.ListRow
import app.obey.ui.kit.PageGutter
import app.obey.ui.kit.Panel
import app.obey.ui.kit.PrimaryButton
import app.obey.ui.kit.RowButton
import app.obey.ui.kit.RowDivider
import app.obey.ui.kit.Rows
import app.obey.ui.kit.SelectBox
import app.obey.ui.kit.SwitchRow
import app.obey.ui.kit.SwitchRows
import app.obey.ui.kit.TextAction
import app.obey.ui.kit.TextInput
import app.obey.ui.kit.ToggleChip
import app.obey.ui.kit.rowSlice
import app.obey.ui.kit.warn
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.time.Instant
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

private val ASK_BREAK = listOf(10, 20, 30)
private val TIME_CHOICES = listOf(60, 360, 1440, 3 * 1440)
private val PHOTO_DUE = listOf(30, 60, 180)
private val LENGTHS = listOf(1440, 3 * 1440, 7 * 1440, 14 * 1440)
private const val MINUTE = 60_000L

private val dayFmt = DateTimeFormatter.ofPattern("MMM d")
private val shortTime = DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT)
private fun day(iso: String) = zoned(iso).format(dayFmt)
private fun dayTime(iso: String) = zoned(iso).let { "${it.format(dayFmt)}, ${it.format(shortTime)}" }

/** "4 d 07 h", "5 h 20 m", "12 m" (board 093). */
private fun bigClock(ms: Long): String {
    val m = maxOf(0L, Math.round(ms / 60_000.0))
    val d = m / 1440
    val h = (m % 1440) / 60
    return when {
        d > 0 -> "$d d ${"%02d".format(h)} h"
        h > 0 -> "$h h ${"%02d".format(m % 60)} m"
        else -> "${m % 60} m"
    }
}

/** The big clock and the line under it, from the side of whoever is looking. Same words as the web. */
private fun clockLines(l: ChastityLock, now: Long, me: String, wearerName: String): Pair<String, String> {
    val wearer = l.wearerId == me
    val started = l.startedAt?.let { parseInstant(it).toEpochMilli() } ?: now
    if (l.status == "break" && l.breakEndsAt != null) {
        val left = parseInstant(l.breakEndsAt).toEpochMilli() - now
        return if (left > 0) bigClock(left) to "On a break · relock by ${clock(l.breakEndsAt)}" else "Relock" to "The break ended at ${clock(l.breakEndsAt)}"
    }
    if (l.endsAt != null) {
        val release = "release ${day(l.endsAt)}"
        return bigClock(parseInstant(l.endsAt).toEpochMilli() - now) to (if (wearer) "left · $release" else "$wearerName · $release" + if (l.hideTime) " · hidden from them" else "")
    }
    val since = l.startedAt?.let { "locked since ${dayTime(it)}" } ?: "locked so far"
    return bigClock(now - started) to (if (wearer) (if (l.timeHidden) "$since · the time left is hidden" else since) else "$wearerName · until you release")
}

private enum class WarmSheet { Time, Photo, Keybox, AskRelease, AskBreak, Release }

/**
 * Round 3 Chastity (boards 093-095): the clock in a card; the wearer's two asks under it; the keyholder's asks to
 * answer, a Keyholder group of rows and Release now; then the history. Starting a lock and every ask open in a Panel.
 */
@Composable
internal fun WarmChastity(vm: ChastityViewModel, state: Load<ChastityView>, session: Session, busy: Boolean, snackbar: SnackbarHostState, wearers: List<Member>) {
    var starting by remember { mutableStateOf(false) }
    val lockLabel = if (wearers.size == 1) "Lock ${wearers.first().displayName}" else "Lock someone"
    Scaffold(
        topBar = { app.obey.ui.common.PageHeader("Chastity") },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        when (state) {
            Load.Loading -> LoadingBox(Modifier.padding(padding))
            is Load.Failed -> ErrorBox(state.message, vm::load, Modifier.padding(padding))
            is Load.Ready -> {
                val v = state.value
                LazyColumn(Modifier.padding(padding).fillMaxSize(), contentPadding = PaddingValues(bottom = 24.dp)) {
                    if (v.open.isEmpty()) item(key = "empty") {
                        Group { EmptyState(Icons.Outlined.LockOpen, "Nobody is locked", action = if (wearers.isNotEmpty()) ({ RowButton(lockLabel, { starting = true }) }) else null) }
                    }
                    items(v.open, key = { it.id }) { l -> WarmLock(l, v.events, session, busy, vm, showWho = v.open.size > 1) }
                    if (v.open.isNotEmpty() && wearers.isNotEmpty()) item(key = "lock") {
                        Box(Modifier.padding(horizontal = PageGutter).padding(bottom = 24.dp)) { TextAction(lockLabel, { starting = true }) }
                    }
                    if (v.past.isNotEmpty()) {
                        item(key = "past-h") { GroupTitle("Past locks") }
                        itemsIndexedSlices(v.past) { l, first, last ->
                            Box(Modifier.rowSlice(first, last)) { PastLock(l, session) }
                        }
                    }
                }
            }
        }
    }
    if (starting && wearers.isNotEmpty()) {
        WarmStartPanel(wearers, busy, onDismiss = { starting = false }) { input, name -> vm.start(input, name) { starting = false } }
    }
}

private fun <T> androidx.compose.foundation.lazy.LazyListScope.itemsIndexedSlices(list: List<T>, content: @Composable (T, Boolean, Boolean) -> Unit) {
    list.forEachIndexed { i, x -> item { content(x, i == 0, i == list.lastIndex) } }
}

@Composable
private fun PastLock(l: ChastityLock, session: Session) {
    val length = if (l.startedAt != null && l.endedAt != null) fmtSpan((parseInstant(l.endedAt).toEpochMilli() - parseInstant(l.startedAt).toEpochMilli()) / 60_000) else null
    ListRow(
        session.nameOf(l.wearerId) + (length?.let { ", $it" } ?: if (l.status == "declined") ", declined" else ", not started"),
        sub = (if (l.startedAt != null) "${fmtLockTime(l.startedAt)} to ${l.endedAt?.let(::fmtLockTime) ?: "?"}" else formatDateTime(l.createdAt)) +
            when (l.endReason) { "released" -> " · released early"; "time" -> " · time's up"; else -> "" },
    )
}

/** One lock, from the side of whoever is looking. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun WarmLock(l: ChastityLock, events: List<ChastityEvent>, session: Session, busy: Boolean, vm: ChastityViewModel, showWho: Boolean) {
    val c = MaterialTheme.colorScheme
    val me = session.userId
    val readOnly = session.readOnly
    val wearer = l.wearerId == me
    val keyholder = l.keyholderId == me
    val wearerName = session.nameOf(l.wearerId)
    val kh = session.nameOf(l.keyholderId)
    val asks = events.filter { it.lockId == l.id && it.status == "pending" && (it.kind == "break" || it.kind == "release_ask") }
    fun asked(kind: String) = asks.any { it.kind == kind }
    val history = events.filter { it.lockId == l.id }
    var sheet by remember { mutableStateOf<WarmSheet?>(null) }

    if (l.status == "pending") {
        val length = l.minutes?.let { "For ${fmtMinutes(it)}" } ?: if (l.timeHidden) "For a time" else "Until released"
        if (wearer && !readOnly) {
            Column {
                Rows {
                    Column(Modifier.padding(vertical = 20.dp)) {
                        Text("$kh asked you to lock", style = KitType.panelTitle, color = c.onSurface)
                        Text(
                            length + (if (l.keyMode == "keybox") ", keybox." else ", $kh keeps the key.") + if (l.timeHidden) " The time left will be hidden from you." else "",
                            style = KitType.rowSub,
                            color = c.outline,
                            modifier = Modifier.padding(top = 4.dp),
                        )
                    }
                }
                Spacer(Modifier.size(24.dp))
                WarmLockUp(l, kh, relock = false, busy = busy, vm = vm)
            }
        } else {
            Group {
                ListRow(
                    if (keyholder) "Waiting for $wearerName to lock up" else "$wearerName has been asked to lock up",
                    sub = length + if (l.keyMode == "keybox") " · keybox" else "",
                    lead = { Icon(Icons.Outlined.Schedule, null, Modifier.size(22.dp), tint = c.warn) },
                    trailing = if (keyholder && !readOnly) ({ GhostButton("Take back", { vm.end(l) }, enabled = !busy) }) else null,
                )
            }
        }
        return
    }

    val (big, small) = clockLines(l, rememberNow(), me, wearerName)
    Column {
        if (showWho) GroupTitle(wearerName)
        Rows(Modifier.padding(bottom = 24.dp)) {
            Column(Modifier.fillMaxWidth().padding(vertical = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                Text(big, style = KitType.stat, color = c.onSurface, textAlign = TextAlign.Center)
                Text(small, style = KitType.rowSub, color = c.outline, textAlign = TextAlign.Center, modifier = Modifier.padding(top = 8.dp))
            }
        }

        if (wearer && l.status == "active" && !readOnly) {
            Column(Modifier.padding(horizontal = PageGutter).padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    GhostButton(if (asked("break")) "Break asked" else "Ask for a break", { sheet = WarmSheet.AskBreak }, enabled = !asked("break"))
                    GhostButton(if (asked("release_ask")) "Release asked" else "Ask to be released", { sheet = WarmSheet.AskRelease }, enabled = !asked("release_ask"))
                }
                if (asks.isNotEmpty()) Text("Waiting for $kh to answer.", style = KitType.rowSub, color = c.outline, modifier = Modifier.padding(horizontal = 4.dp))
            }
        }
        if (wearer && l.status == "break" && !readOnly) {
            GroupTitle("Relock")
            WarmLockUp(l, kh, relock = true, busy = busy, vm = vm)
            Spacer(Modifier.size(24.dp))
        }
        if (wearer && l.hasKeybox && !l.canSeeKeybox) {
            Group { ListRow("The keybox code is sealed", sub = "Only $kh can see it until the lock ends.", lead = { Icon(Icons.Outlined.Lock, null, Modifier.size(22.dp), tint = c.outline) }) }
        }
        if (wearer && l.canSeeKeybox) {
            Group { ListRow("Show the keybox code", onClick = { sheet = WarmSheet.Keybox }, chevron = true) }
        }

        if (keyholder && !readOnly) {
            asks.forEach { WarmAskToAnswer(it, l, wearerName, busy, vm) }
            Group("Keyholder") {
                val rows = listOfNotNull(
                    if (l.endsAt != null) "Add or take off time" to WarmSheet.Time else null,
                    if (l.status == "active") "Ask for a photo check" to WarmSheet.Photo else null,
                    if (l.canSeeKeybox) "Show the keybox code" to WarmSheet.Keybox else null,
                )
                rows.forEachIndexed { i, (t, s) ->
                    if (i > 0) RowDivider()
                    ListRow(t, onClick = { sheet = s }, chevron = true)
                }
            }
            Box(Modifier.padding(horizontal = PageGutter).padding(bottom = 24.dp)) { TextAction("Release now", { sheet = WarmSheet.Release }, danger = true) }
        }

        if (history.isNotEmpty()) {
            Group("History") {
                history.forEachIndexed { i, e ->
                    if (i > 0) RowDivider()
                    val (t, note) = eventText(e, wearerName)
                    ListRow(t, sub = listOfNotNull(note, dayTime(e.createdAt)).joinToString(" · "))
                }
            }
        }
    }

    val close = { sheet = null }
    when (sheet) {
        WarmSheet.Time -> WarmTimePanel(busy, close) { m, note -> vm.time(l, m, note); close() }
        WarmSheet.Photo -> WarmPhotoPanel(wearerName, busy, close) { m -> vm.photoAsk(l, m, wearerName); close() }
        WarmSheet.Keybox -> WarmKeyboxPanel(l, vm, close)
        WarmSheet.AskRelease -> WarmAskPanel("release", l, kh, busy, close) { m, note -> vm.ask(l, "release", m, note, kh); close() }
        WarmSheet.AskBreak -> WarmAskPanel("break", l, kh, busy, close) { m, note -> vm.ask(l, "break", m, note, kh); close() }
        WarmSheet.Release -> Confirm(
            "Release $wearerName?",
            "Release",
            onConfirm = { vm.end(l, "Released"); close() },
            onDismiss = close,
            body = "The lock ends now${if (l.keyMode == "keybox") " and $wearerName can see the keybox code" else ""}.",
            danger = true,
        )
        null -> {}
    }
}

/** A person's initial, the submissive in the accent. */
@Composable
private fun Initial(name: String, accent: Boolean) {
    val c = MaterialTheme.colorScheme
    Box(Modifier.size(28.dp).clip(CircleShape).background(c.surfaceContainerHigh), contentAlignment = Alignment.Center) {
        Text(name.take(1), style = KitType.meta.copy(fontWeight = FontWeight.SemiBold), color = if (accent) c.primary else c.onSurfaceVariant)
    }
}

/** A pending ask, for the keyholder to answer (board 094). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun WarmAskToAnswer(e: ChastityEvent, l: ChastityLock, wearerName: String, busy: Boolean, vm: ChastityViewModel) {
    val c = MaterialTheme.colorScheme
    var changing by remember { mutableStateOf(false) }
    var minutes by remember { mutableStateOf(e.minutes ?: 20) }
    val isBreak = e.kind == "break"
    Rows(Modifier.padding(bottom = 24.dp)) {
        Column(Modifier.padding(vertical = 16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Initial(wearerName, accent = true)
                Text(wearerName, style = KitType.rowSub, color = c.outline)
            }
            Text(if (isBreak) "Asks for a ${e.minutes}-minute break." else "Asks to be released.", style = KitType.row, color = c.onSurface)
            e.note?.let { Text("“$it”", style = KitType.row, fontStyle = FontStyle.Italic, color = c.onSurfaceVariant) }
            if (changing) Chips(minutes, listOf(10, 15, 20, 30, 45).map { it to "$it min" }) { minutes = it }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                RowButton(if (isBreak) (if (changing) "Allow $minutes min" else "Allow") else "Release", { vm.decide(e, true, if (isBreak) (if (changing) minutes else e.minutes ?: 20) else null) }, enabled = !busy)
                if (isBreak && !changing) GhostButton("Change", { changing = true })
                GhostButton("Not now", { vm.decide(e, false) }, enabled = !busy)
            }
        }
    }
}

/** The wearer locking up, or relocking after a break: the keybox steps, then "I'm locked". */
@Composable
private fun WarmLockUp(l: ChastityLock, kh: String, relock: Boolean, busy: Boolean, vm: ChastityViewModel) {
    val c = MaterialTheme.colorScheme
    var photo by remember { mutableStateOf<Uri?>(null) }
    val keybox = l.keyMode == "keybox"
    Column {
        if (keybox) {
            Rows {
                ListRow("1. Scramble the code without looking", lead = { Icon(Icons.Outlined.Password, null, Modifier.size(22.dp), tint = c.outline) })
                RowDivider()
                WarmKeyboxPhoto(photo) { photo = it }
            }
            Text(
                "Only $kh can see the photo, until the lock ends or you call red.",
                style = KitType.rowSub,
                color = c.outline,
                modifier = Modifier.padding(horizontal = PageGutter + 4.dp).padding(top = 8.dp, bottom = 16.dp),
            )
        }
        Column(Modifier.padding(horizontal = PageGutter), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
            PrimaryButton(if (relock) "I've relocked" else "I'm locked", { vm.lockUp(l, photo, relock) }, enabled = !keybox || photo != null, busy = busy)
            if (!relock) TextAction("Not now", { vm.end(l) })
        }
    }
}

/** Takes a photo of the keybox code with the camera; the preview stays blurred so the wearer doesn't read it. */
@Composable
private fun WarmKeyboxPhoto(photo: Uri?, onPhoto: (Uri) -> Unit) {
    val context = LocalContext.current
    val c = MaterialTheme.colorScheme
    var pending by remember { mutableStateOf<Uri?>(null) }
    val camera = rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()) { ok -> pending?.takeIf { ok }?.let(onPhoto) }
    fun take() {
        val dir = File(context.cacheDir, "proof").apply { mkdirs() }
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.files", File.createTempFile("keybox", ".jpg", dir))
        pending = uri
        camera.launch(uri)
    }
    val bitmap by produceState<ImageBitmap?>(null, photo) {
        value = photo?.let { p ->
            withContext(Dispatchers.IO) { runCatching { context.contentResolver.openInputStream(p).use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = 8 }) }?.asImageBitmap() }.getOrNull() }
        }
    }
    ListRow(
        if (photo != null) "Sealed" else "2. Photograph the code",
        sub = if (photo != null) "It stays hidden from you." else "It's sealed straight away.",
        lead = {
            val b = bitmap
            if (b != null) Image(b, null, Modifier.size(40.dp).clip(MaterialTheme.shapes.extraSmall).blur(16.dp), contentScale = ContentScale.Crop)
            else Icon(Icons.Outlined.PhotoCamera, null, Modifier.size(22.dp), tint = c.outline)
        },
        trailing = { GhostButton(if (photo != null) "Retake" else "Take it", { take() }) },
    )
}

@Composable
private fun WarmKeyboxPanel(l: ChastityLock, vm: ChastityViewModel, onDismiss: () -> Unit) {
    val image by produceState<Load<ImageBitmap>>(Load.Loading, l.id) { value = vm.keybox(l)?.let { Load.Ready(it) } ?: Load.Failed("The photo couldn't load.") }
    Panel("Keybox code", onDismiss) {
        Box(Modifier.fillMaxWidth().heightIn(min = 160.dp), contentAlignment = Alignment.Center) {
            when (val i = image) {
                Load.Loading -> CircularProgressIndicator()
                is Load.Failed -> Text(i.message, style = KitType.row)
                is Load.Ready -> Image(i.value, "Keybox code", Modifier.fillMaxWidth().clip(MaterialTheme.shapes.large), contentScale = ContentScale.Fit)
            }
        }
    }
}

@Composable
private fun WarmAskPanel(kind: String, l: ChastityLock, kh: String, busy: Boolean, onDismiss: () -> Unit, onAsk: (Int?, String) -> Unit) {
    var minutes by remember { mutableStateOf(20) }
    var note by remember { mutableStateOf("") }
    val isBreak = kind == "break"
    val dirty = app.obey.ui.kit.rememberDirty(minutes, note)
    Panel(
        if (isBreak) "Ask for a break" else "Ask to be released",
        onDismiss,
        footer = { PrimaryButton("Ask $kh", { onAsk(if (isBreak) minutes else null, note) }, busy = busy) }, dirty = dirty,
    ) {
        if (isBreak) {
            Field("How long", hint = "The lock's clock keeps running. When the break is over, you relock${if (l.keyMode == "keybox") " and seal a new code" else ""}.") {
                Chips(minutes, ASK_BREAK.map { it to "$it minutes" }) { minutes = it }
            }
        }
        Field("Why") { TextInput(note, { note = it.take(500) }, "Why", placeholder = "Optional") }
    }
}

@Composable
private fun WarmTimePanel(busy: Boolean, onDismiss: () -> Unit, onSave: (Int, String) -> Unit) {
    var add by remember { mutableStateOf(true) }
    var minutes by remember { mutableStateOf(1440) }
    var note by remember { mutableStateOf("") }
    val dirty = app.obey.ui.kit.rememberDirty(add, minutes, note)
    Panel(
        "Add or take off time",
        onDismiss,
        footer = { PrimaryButton("${if (add) "Add" else "Take off"} ${fmtMinutes(minutes)}", { onSave((if (add) 1 else -1) * minutes, note) }, busy = busy) }, dirty = dirty,
    ) {
        Chips(add, listOf(true to "Add", false to "Take off")) { add = it }
        Field("How much") { Chips(minutes, TIME_CHOICES.map { it to fmtMinutes(it) }) { minutes = it } }
        Field("Why") { TextInput(note, { note = it.take(500) }, "Why", placeholder = "Optional") }
    }
}

@Composable
private fun WarmPhotoPanel(wearer: String, busy: Boolean, onDismiss: () -> Unit, onAsk: (Int) -> Unit) {
    var minutes by remember { mutableStateOf(60) }
    Panel("Ask for a photo check", onDismiss, footer = { PrimaryButton("Ask $wearer", { onAsk(minutes) }, busy = busy) }) {
        Field("Within", hint = "$wearer gets a task with photo proof, and you approve it. Missing it counts like any missed task.") {
            Chips(minutes, PHOTO_DUE.map { it to fmtMinutes(it) }) { minutes = it }
        }
    }
}

/** Starting a lock (board 095). */
@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3Api::class)
@Composable
private fun WarmStartPanel(wearers: List<Member>, busy: Boolean, onDismiss: () -> Unit, onStart: (ChastityLockInput, String) -> Unit) {
    val c = MaterialTheme.colorScheme
    var wearerId by remember { mutableStateOf(wearers.first().userId) }
    // Minutes, or -1 for "Set a time", or null for "Until I say".
    var length by remember { mutableStateOf<Int?>(7 * 1440) }
    var custom by remember { mutableStateOf(LocalDateTime.now().plusDays(3).withSecond(0).withNano(0)) }
    var picking by remember { mutableStateOf<String?>(null) }
    var hide by remember { mutableStateOf(false) }
    var keybox by remember { mutableStateOf(false) }
    val name = wearers.first { it.userId == wearerId }.displayName
    val minutes = when (length) {
        null -> null
        -1 -> ((custom.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli() - System.currentTimeMillis()) / MINUTE).toInt()
        else -> length
    }
    val valid = minutes == null || minutes in 15..90 * 1440
    val dirty = app.obey.ui.kit.rememberDirty(wearerId, length, custom, hide, keybox)
    Panel(
        "Start a lock",
        onDismiss,
        footer = {
            PrimaryButton("Ask $name to lock", {
                onStart(ChastityLockInput(wearerId, minutes, minutes != null && hide, if (keybox) "keybox" else "keyholder"), name)
            }, enabled = valid, busy = busy)
        }, dirty = dirty,
    ) {
        if (wearers.size > 1) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                wearers.forEach { w -> ToggleChip(w.displayName, w.userId == wearerId, { wearerId = w.userId }) }
            }
        }
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            val options = LENGTHS.map { m -> m to (if (m == 7 * 1440) "1 week" else if (m == 14 * 1440) "2 weeks" else fmtMinutes(m)) } + listOf(-1 to "Set a time", null to "Until I say")
            options.forEach { (v, t) -> ToggleChip(t, length == v, { length = v }) }
        }
        if (length == -1) {
            Field("Unlocks", hint = if (valid) null else "Pick a time from 15 minutes to 90 days away") {
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Box(Modifier.weight(1f)) { SelectBox(custom.format(DateTimeFormatter.ofPattern("EEE, MMM d")), { picking = "date" }, "Unlocks on") }
                    Box(Modifier.weight(1f)) { SelectBox(custom.format(shortTime), { picking = "time" }, "Unlocks at") }
                }
            }
        }
        SwitchRows {
            if (length != null) SwitchRow("Hide the time", hide, { hide = it })
            SwitchRow("Keybox photo, sealed", keybox, { keybox = it })
        }
        Text(
            (if (keybox) "$name scrambles the keybox and photographs the code. You only see it when you choose to." else "You keep the key.") + " $name taps “I'm locked” to start the clock.",
            style = KitType.rowSub,
            color = c.outline,
            modifier = Modifier.padding(horizontal = 4.dp),
        )
    }
    when (picking) {
        "date" -> {
            val state = rememberDatePickerState(initialSelectedDateMillis = custom.toLocalDate().atStartOfDay(ZoneOffset.UTC).toInstant().toEpochMilli())
            DatePickerSheet(
                onDismissRequest = { picking = null },
                confirmButton = {
                    TextButton(onClick = {
                        state.selectedDateMillis?.let { custom = Instant.ofEpochMilli(it).atZone(ZoneOffset.UTC).toLocalDate().atTime(custom.toLocalTime()) }
                        picking = null
                    }) { Text("OK") }
                },
                dismissButton = { TextButton(onClick = { picking = null }) { Text("Cancel") } },
            ) { DatePicker(state = state) }
        }
        "time" -> {
            val state = rememberTimePickerState(initialHour = custom.hour, initialMinute = custom.minute)
            Panel("Unlocks at", { picking = null }, footer = { PrimaryButton("Set", { custom = custom.toLocalDate().atTime(LocalTime.of(state.hour, state.minute)); picking = null }) }) {
                TimePicker(state = state)
            }
        }
    }
}
