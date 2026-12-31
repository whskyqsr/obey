package app.obey.ui.location

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Bedtime
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Pause
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.PriorityHigh
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.obey.api.CurfewInput
import app.obey.api.CurfewNightResult
import app.obey.api.LocationStatus
import app.obey.api.Member
import app.obey.api.OccurrenceStatus
import app.obey.api.Place
import app.obey.api.PlaceInput
import app.obey.api.PlaceSearchResult
import app.obey.api.Role
import app.obey.ui.common.FullScreenDialog
import app.obey.ui.common.MessageEffect
import app.obey.ui.common.PageHeader
import app.obey.ui.common.formatDateTime
import app.obey.ui.common.formatTime
import app.obey.ui.kit.Chips
import app.obey.ui.kit.EmptyState
import app.obey.ui.kit.Field
import app.obey.ui.kit.GhostButton
import app.obey.ui.kit.Group
import app.obey.ui.kit.KitType
import app.obey.ui.kit.ListRow
import app.obey.ui.kit.PageGutter
import app.obey.ui.kit.Panel
import app.obey.ui.kit.PrimaryButton
import app.obey.ui.kit.RowButton
import app.obey.ui.kit.RowDivider
import app.obey.ui.kit.RowValue
import app.obey.ui.kit.Rows
import app.obey.ui.kit.SwitchRow
import app.obey.ui.kit.SwitchRows
import app.obey.ui.kit.TextAction
import app.obey.ui.kit.TextInput
import app.obey.ui.kit.Tone
import app.obey.ui.kit.toneColor
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** "Weeknights 11:00 PM · Weekends 12:00 AM", or "Every night 10:00 PM". */
internal fun curfewLine(c: CurfewInput): String =
    c.weekendTime?.let { "Weeknights ${clockLabel(c.time)} · Weekends ${clockLabel(it)}" } ?: "Every night ${clockLabel(c.time)}"

/** A short word on whether someone's phone can check location, or null when it can. */
private fun readiness(m: Member): String? = when {
    m.locationPaused -> m.locationPausedUntil?.let { "Paused until ${formatDateTime(it)}" } ?: "Paused"
    m.locationStatus == LocationStatus.Ready -> null
    m.locationStatus == LocationStatus.ForegroundOnly -> "Only while Fealty is open"
    m.locationStatus == LocationStatus.Denied || m.locationStatus == LocationStatus.ServicesOff -> "Location is off on their phone"
    else -> "Not set up yet"
}

/**
 * Round 3 Location (boards 096, 097, 099): the places on a map, the curfew row, the places, then today's location tasks.
 * The header's pause icon opens a panel. Someone whose phone checks in and isn't set up sees board 099 first.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WarmLocationScreen(onCurfew: () -> Unit, vm: LocationViewModel) {
    val context = LocalContext.current
    val setup by vm.setup.collectAsStateWithLifecycle()
    val watching by vm.watching.collectAsStateWithLifecycle()
    val underCurfew by vm.onCurfew.collectAsStateWithLifecycle()
    val curfew by vm.curfew.collectAsStateWithLifecycle()
    val othersWatching by vm.othersWatching.collectAsStateWithLifecycle()
    val places by vm.places.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    LifecycleResumeEffect(Unit) {
        vm.recheck()
        onPauseOrDispose { }
    }
    val openAppSettings = {
        context.startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.packageName, null)))
    }
    val foreground = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { vm.recheck() }
    val background = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { ok -> if (!ok) openAppSettings() else vm.recheck() }
    val session = vm.session
    val me = session?.myMember
    val partners = session?.partners.orEmpty()
    val who = partners.joinToString(" and ") { it.displayName }.ifEmpty { null }
    val solo = session?.solo == true
    val canEdit = session?.canManage == true
    val on = curfew?.takeIf { it.enabled }
    val watched = session?.readOnly != true && (solo || me?.role != Role.Dominant || watching.isNotEmpty() || underCurfew)
    val watchedOthers = partners.filter { it.role != Role.Dominant }
    val paused = me?.locationPaused == true
    var pausing by remember { mutableStateOf(false) }
    var disclosing by remember { mutableStateOf<(() -> Unit)?>(null) }
    var editing by remember { mutableStateOf<Pair<Boolean, Place?>?>(null) }
    var notNow by remember { mutableStateOf(false) }
    val list = places.orEmpty()

    // The next thing setting up needs: precise, then all the time, then location on for the phone.
    val nextStep: (() -> Unit)? = when {
        !setup.precise -> {
            {
                vm.markAsked()
                if (setup.any) openAppSettings()
                else disclosing = { foreground.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)) }
            }
        }
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q && !setup.background -> {
            {
                vm.markAsked()
                disclosing = { background.launch(Manifest.permission.ACCESS_BACKGROUND_LOCATION) }
            }
        }
        !setup.servicesOn -> { { context.startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)) } }
        else -> null
    }

    disclosing?.let { ask ->
        LocationDisclosure(partners = if (solo) null else who, onDismiss = { disclosing = null }) {
            disclosing = null
            ask()
        }
    }

    // Board 099: asked once on the way in, until it's set up or put off.
    if (watched && !setup.ready && !paused && !notNow && nextStep != null) {
        Scaffold(snackbarHost = { SnackbarHost(snackbar) }) { padding ->
            Column(Modifier.padding(padding).fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = PageGutter, vertical = 16.dp)) {
                if (list.isNotEmpty()) {
                    PlacesMap(list, Modifier.fillMaxWidth().height(200.dp).clip(MaterialTheme.shapes.large).border(1.dp, MaterialTheme.colorScheme.outlineVariant, MaterialTheme.shapes.large))
                }
                Spacer(Modifier.height(16.dp))
                app.obey.ui.common.MenuButton()
                Text(
                    if (solo || who == null) "Share your arrivals?" else "Share arrivals with $who?",
                    style = KitType.pageTitle,
                    color = MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.padding(top = 8.dp),
                )
                Text(
                    "Only when you reach or leave your places. Never where you are.",
                    style = KitType.rowSub,
                    color = MaterialTheme.colorScheme.outline,
                    modifier = Modifier.padding(top = 8.dp, bottom = 24.dp),
                )
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Box(Modifier.weight(1f)) {
                        PrimaryButton(
                            when {
                                setup.any && !setup.precise -> "Allow precise location"
                                setup.precise && !setup.background -> "Allow all the time"
                                setup.precise && setup.background -> "Turn on location"
                                else -> "Allow location"
                            },
                            nextStep,
                        )
                    }
                    TextAction("Not now", { notNow = true })
                }
            }
        }
        return
    }

    Scaffold(
        topBar = {
            PageHeader(
                "Location",
                sub = when {
                    !watched -> null
                    paused -> "Paused " + (me?.locationPausedUntil?.let { "until ${formatDateTime(it)}" } ?: "until you turn it back on")
                    setup.ready -> if (solo || who == null) "Sharing arrivals" else "Sharing arrivals with $who"
                    else -> "Not set up on this phone"
                },
            ) {
                if (watched) {
                    if (paused) IconButton(onClick = vm::resume, enabled = !busy) { Icon(Icons.Outlined.PlayArrow, "Turn location back on") }
                    else IconButton(onClick = { pausing = true }) { Icon(Icons.Outlined.Pause, "Pause location") }
                }
            }
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        Box(Modifier.padding(padding).fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            Column(Modifier.widthIn(max = 640.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 32.dp)) {
                val notReady = if (watched) emptyList() else watchedOthers.filter { readiness(it) != null }
                if (notReady.isNotEmpty()) Group {
                    notReady.forEachIndexed { i, m ->
                        if (i > 0) RowDivider()
                        ListRow(
                            m.displayName,
                            sub = readiness(m),
                            subColor = toneColor(Tone.Waiting),
                            trailing = if (!m.locationPaused) ({ GhostButton("Ask", { vm.ask(m.displayName) }, enabled = !busy) }) else null,
                        )
                    }
                }
                if (watched && !setup.ready && nextStep != null) Group {
                    ListRow("Set up location", sub = "So arriving counts while Fealty is closed", trailing = { RowButton("Set up", nextStep) })
                }
                if (list.isNotEmpty()) {
                    PlacesMap(
                        list,
                        Modifier.padding(horizontal = PageGutter).padding(bottom = 16.dp).fillMaxWidth().height(220.dp).clip(MaterialTheme.shapes.large)
                            .border(1.dp, MaterialTheme.colorScheme.outlineVariant, MaterialTheme.shapes.large),
                    )
                }
                if (on != null || canEdit) Group {
                    ListRow(
                        "Curfew",
                        sub = on?.let { curfewLine(it) + if (partners.size > 1) " · ${session?.nameOf(it.assigneeId)}" else "" } ?: "Off",
                        onClick = onCurfew,
                    )
                }
                if (list.isEmpty()) {
                    app.obey.ui.kit.GroupTitle("Places")
                    EmptyState(Icons.Outlined.LocationOn, "No places yet")
                    Spacer(Modifier.height(8.dp))
                } else Group("Places") {
                    list.forEachIndexed { i, p ->
                        if (i > 0) RowDivider()
                        ListRow(p.name, sub = formatRadius(p.radiusM), onClick = if (canEdit) ({ editing = true to p }) else null)
                    }
                }
                if (canEdit) Box(Modifier.fillMaxWidth().padding(bottom = 16.dp), contentAlignment = Alignment.Center) {
                    TextAction("+ Add a place", { editing = true to null })
                }
                val todays = if (watched) watching else othersWatching
                if ((watched || watchedOthers.isNotEmpty()) && todays.isNotEmpty()) Group("Today") {
                    todays.forEachIndexed { i, o ->
                        if (i > 0) RowDivider()
                        ListRow(
                            list.firstOrNull { it.id == o.placeId }?.name ?: "A place",
                            sub = "${o.title} · by ${formatTime(o.dueAt)}" + (o.stayMinutes?.let { ", stay ${stayLabel(it)}" } ?: ""),
                            trailing = if (!watched && watchedOthers.size > 1) ({ RowValue(session?.nameOf(o.assigneeId) ?: "") }) else null,
                        )
                    }
                }
            }
        }
    }

    if (pausing) Panel("Pause location", onDismiss = { pausing = false }) {
        Rows(Modifier.inPanel()) {
            ListRow("For an hour", onClick = { pausing = false; vm.pause(Instant.now().plusSeconds(3600), "Paused for an hour") })
            RowDivider()
            ListRow("For the rest of today", onClick = {
                pausing = false
                vm.pause(LocalDate.now().atTime(LocalTime.of(23, 59)).atZone(ZoneId.systemDefault()).toInstant(), "Paused for the rest of today")
            })
            RowDivider()
            ListRow("Until I turn it back on", onClick = { pausing = false; vm.pause(null, "Paused until you turn it back on") })
        }
        if (underCurfew) Text("Curfew still counts: tap I'm home on Today instead.", style = KitType.rowSub, color = MaterialTheme.colorScheme.outline)
    }

    editing?.let { (_, place) ->
        WarmPlaceEditor(
            place = place,
            busy = busy,
            search = vm::search,
            imagery = vm::imagery,
            locate = { vm.watcher.currentFix() },
            canLocate = { vm.watcher.hasAny },
            onDismiss = { editing = null },
            onSave = { input -> vm.save(place, input) { editing = null } },
            onDelete = place?.let { p -> { vm.delete(p) { editing = null } } },
        )
    }
}

/**
 * A place, full screen (board 097): close and Save in the header, the name as the title, search, the map with Map and
 * Satellite, the radius, and Use my location. Kept full screen so dragging the map never drags a panel.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WarmPlaceEditor(
    place: Place?,
    busy: Boolean,
    search: suspend (String, Double, Double) -> List<PlaceSearchResult>,
    imagery: suspend () -> app.obey.api.ImageryLink?,
    locate: suspend () -> android.location.Location?,
    canLocate: () -> Boolean,
    onDismiss: () -> Unit,
    onSave: (PlaceInput) -> Unit,
    onDelete: (() -> Unit)?,
) {
    val c = MaterialTheme.colorScheme
    var draft by remember { mutableStateOf(place?.let { PlaceInput(name = it.name, address = it.address, lat = it.lat, lng = it.lng, radiusM = it.radiusM) } ?: PlaceInput(name = "", lat = 40.7128, lng = -74.006, radiusM = 150)) }
    var q by remember { mutableStateOf(place?.address.orEmpty()) }
    var chosen by remember { mutableStateOf(place?.address) }
    var found by remember { mutableStateOf<List<PlaceSearchResult>>(emptyList()) }
    var outcome by remember { mutableStateOf<String?>(null) }
    var searching by remember { mutableStateOf(false) }
    var photo by remember { mutableStateOf<app.obey.api.ImageryLink?>(null) }
    var view by remember { mutableStateOf("map") }
    var confirmDelete by remember { mutableStateOf(false) }
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) { photo = imagery() }
    fun goToMe() = scope.launch { locate()?.let { draft = draft.copy(lat = it.latitude, lng = it.longitude) } }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { if (canLocate()) goToMe() }
    LaunchedEffect(Unit) { if (place == null && canLocate()) goToMe() }
    LaunchedEffect(q) {
        found = emptyList()
        outcome = null
        searching = q.trim().length >= 3 && q != chosen
        if (!searching) return@LaunchedEffect
        delay(350)
        val r = runCatching { search(q.trim(), draft.lat, draft.lng) }
        found = r.getOrDefault(emptyList())
        outcome = if (r.isFailure) "failed" else if (found.isEmpty()) "none" else null
        searching = false
    }
    fun pick(f: PlaceSearchResult) {
        val address = listOf(f.name, f.address).filter { it.isNotBlank() }.joinToString(", ").take(200)
        draft = draft.copy(lat = f.lat, lng = f.lng, address = address, name = draft.name.ifBlank { f.name.take(40) })
        chosen = address
        q = address
    }

    FullScreenDialog(onDismissRequest = onDismiss) {
        Column(Modifier.fillMaxSize().background(c.surface).statusBarsPadding().imePadding()) {
            Row(Modifier.fillMaxWidth().padding(start = 8.dp, end = PageGutter, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onDismiss) { Icon(Icons.Outlined.Close, "Close") }
                Spacer(Modifier.weight(1f))
                RowButton("Save", { onSave(draft.copy(name = draft.name.trim())) }, enabled = !busy && draft.name.isNotBlank())
            }
            Column(
                Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = PageGutter).padding(bottom = 24.dp),
                verticalArrangement = Arrangement.spacedBy(20.dp),
            ) {
                Text(draft.name.ifBlank { if (place == null) "New place" else place.name }, style = KitType.pageTitle, color = c.onSurface, modifier = Modifier.padding(top = 4.dp))
                Field(
                    "Search",
                    hint = when (outcome) {
                        "failed" -> "Search isn't working right now. Drag the map instead."
                        "none" -> "No matches. Try just the street and city."
                        else -> null
                    },
                ) {
                    Box(contentAlignment = Alignment.CenterEnd) {
                        TextInput(q, { q = it.take(200) }, "Search an address or business", placeholder = "An address or business")
                        if (searching) CircularProgressIndicator(Modifier.padding(end = 14.dp).size(18.dp), strokeWidth = 2.dp)
                    }
                }
                if (found.isNotEmpty()) {
                    Rows(Modifier.inPanel()) {
                        found.forEachIndexed { i, f ->
                            if (i > 0) RowDivider()
                            ListRow(f.name, sub = f.address.ifBlank { null }, onClick = { pick(f) })
                        }
                    }
                } else {
                    Box(Modifier.fillMaxWidth().height(300.dp).clip(MaterialTheme.shapes.large).border(1.dp, c.outlineVariant, MaterialTheme.shapes.large)) {
                        PlaceMap(
                            draft.lat,
                            draft.lng,
                            draft.radiusM,
                            onMove = { la, ln -> draft = draft.copy(lat = la, lng = ln) },
                            modifier = Modifier.fillMaxSize(),
                            imagery = photo,
                            satellite = view == "satellite",
                        )
                        if (photo != null) Box(Modifier.align(Alignment.TopEnd).padding(12.dp)) {
                            Chips(view, listOf("map" to "Map", "satellite" to "Satellite")) { view = it }
                        }
                        // Esri's terms want its credit always visible while the photos are showing.
                        if (view == "satellite") photo?.attribution?.let {
                            Text(
                                it,
                                style = KitType.meta,
                                color = c.inverseOnSurface,
                                modifier = Modifier.align(Alignment.BottomEnd).padding(12.dp).padding(start = 56.dp)
                                    .background(c.inverseSurface.copy(alpha = 0.7f), MaterialTheme.shapes.extraSmall).padding(horizontal = 6.dp, vertical = 2.dp),
                            )
                        }
                    }
                }
                Field("Name") { TextInput(draft.name, { draft = draft.copy(name = it.take(40)) }, "Name", placeholder = "Gym, Home, Work") }
                Column {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Radius", style = KitType.fieldLabel, color = c.onSurfaceVariant, modifier = Modifier.weight(1f))
                        Text(formatRadius(draft.radiusM), style = KitType.row, color = c.onSurface)
                    }
                    Slider(
                        value = draft.radiusM.toFloat(),
                        onValueChange = { draft = draft.copy(radiusM = (Math.round(it / 50f) * 50).coerceIn(MIN_RADIUS, MAX_RADIUS)) },
                        valueRange = MIN_RADIUS.toFloat()..MAX_RADIUS.toFloat(),
                        colors = SliderDefaults.colors(thumbColor = c.surfaceContainerLowest, activeTrackColor = c.primary, inactiveTrackColor = c.outlineVariant),
                    )
                }
                Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                    TextAction("Use my location", {
                        if (canLocate()) goToMe() else permission.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
                    })
                }
                if (onDelete != null) Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                    TextAction("Delete place", { confirmDelete = true }, danger = true)
                }
            }
        }
        if (confirmDelete && onDelete != null) app.obey.ui.kit.Confirm(
            "Delete ${place?.name ?: "this place"}?",
            "Delete",
            onConfirm = { confirmDelete = false; onDelete() },
            onDismiss = { confirmDelete = false },
            body = place?.taskTitles?.takeIf { it.isNotEmpty() }?.let { "Used by ${it.joinToString(", ")}." },
            danger = true,
        )
    }
}

/**
 * Round 3 Curfew (board 098): the nights' times, where, points and what happens if it's broken, then the last seven
 * nights. A Dominant edits it; everyone else sees what it is.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun WarmCurfewScreen(onBack: () -> Unit, onPlaces: () -> Unit, vm: CurfewViewModel, places: LocationViewModel) {
    val curfew by vm.curfew.collectAsStateWithLifecycle()
    val placeList by places.places.collectAsStateWithLifecycle()
    val consequences by vm.consequences.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    val session = vm.session
    val canEdit = session?.canManage == true
    val subs = session?.partners.orEmpty().filter { it.role != Role.Dominant }
    val features = session?.relationship?.features
    var form by remember { mutableStateOf<CurfewInput?>(null) }
    var picking by remember { mutableStateOf<String?>(null) } // "time" | "weekend" | "until" | "place" | "who" | "consequence"

    LaunchedEffect(curfew, placeList) {
        val c = curfew ?: return@LaunchedEffect
        val list = placeList ?: return@LaunchedEffect
        if (form != null) return@LaunchedEffect
        val home = list.firstOrNull { it.name.contains("home", ignoreCase = true) } ?: list.firstOrNull()
        form = c.settings ?: CurfewInput(
            enabled = false,
            assigneeId = subs.firstOrNull()?.userId ?: "",
            placeId = home?.id ?: "",
            time = "22:00",
            until = "06:00",
            timezone = ZoneId.systemDefault().id,
        )
    }

    Scaffold(
        topBar = { PageHeader("Curfew", navigation = { IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Back") } }) },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        Box(Modifier.padding(padding).fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            Column(Modifier.widthIn(max = 640.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(bottom = 32.dp)) {
                val f = form ?: return@Column
                val saved = curfew?.settings
                val list = placeList.orEmpty()
                val placeName = { id: String? -> list.firstOrNull { it.id == id }?.name ?: "Home" }
                if (!canEdit) {
                    if (saved?.enabled == true) {
                        Group {
                            ListRow("Weeknights", trailing = { RowValue(clockLabel(saved.time)) })
                            RowDivider()
                            ListRow("Weekends", trailing = { RowValue(clockLabel(saved.weekendTime ?: saved.time)) })
                            RowDivider()
                            ListRow("Stay in until", trailing = { RowValue(clockLabel(saved.until)) })
                            RowDivider()
                            ListRow("At", trailing = { RowValue(placeName(saved.placeId)) })
                            if (features?.points == true && saved.points > 0) {
                                RowDivider()
                                ListRow("Points for a kept night", trailing = { RowValue("${saved.points}") })
                            }
                        }
                        LastNights(curfew?.recent.orEmpty())
                    } else EmptyState(Icons.Outlined.Bedtime, "No curfew")
                    return@Column
                }
                if (list.isEmpty()) {
                    EmptyState(Icons.Outlined.Home, "Add Home first", action = { TextAction("Add a place", onPlaces) })
                    return@Column
                }
                val who = session?.nameOf(f.assigneeId) ?: "They"
                Group {
                    if (subs.size > 1) {
                        ListRow("Who", trailing = { RowValue(who) }, onClick = { picking = "who" }, chevron = true)
                        RowDivider()
                    }
                    ListRow("Weeknights", trailing = { RowValue(clockLabel(f.time)) }, onClick = { picking = "time" }, chevron = true)
                    RowDivider()
                    ListRow("Weekends", trailing = { RowValue(clockLabel(f.weekendTime ?: f.time)) }, onClick = { picking = "weekend" }, chevron = true)
                    RowDivider()
                    ListRow("Stay in until", trailing = { RowValue(clockLabel(f.until)) }, onClick = { picking = "until" }, chevron = true)
                    RowDivider()
                    ListRow("At", trailing = { RowValue(placeName(f.placeId)) }, onClick = { picking = "place" }, chevron = true)
                    if (features?.consequences == true) {
                        RowDivider()
                        ListRow(
                            "If it's broken",
                            trailing = { RowValue(consequences.firstOrNull { it.id == f.consequenceId }?.title ?: "No consequence") },
                            onClick = { picking = "consequence" },
                            chevron = true,
                        )
                    }
                }
                Column(Modifier.padding(horizontal = PageGutter).padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
                    if (features?.points == true) {
                        Field("Points for a kept night") {
                            TextInput(f.points.toString(), { v -> form = f.copy(points = v.filter(Char::isDigit).take(5).toIntOrNull() ?: 0) }, "Points for a kept night", number = true)
                        }
                        Field("Points lost if it's broken") {
                            TextInput(f.missPenalty.toString(), { v -> form = f.copy(missPenalty = v.filter(Char::isDigit).take(5).toIntOrNull() ?: 0) }, "Points lost if it's broken", number = true)
                        }
                    }
                    if (subs.isNotEmpty() && f.assigneeId != session?.userId) SwitchRows {
                        SwitchRow("$who tells you they're home", f.reportHome, { form = f.copy(reportHome = it) })
                    }
                    if (subs.isEmpty()) Text("Curfew is for a submissive. Invite them first.", style = KitType.rowSub, color = MaterialTheme.colorScheme.outline)
                    PrimaryButton(
                        if (saved?.enabled == true) "Save" else "Turn on curfew",
                        { vm.save(f.copy(enabled = true)) },
                        enabled = f.placeId.isNotEmpty() && f.assigneeId.isNotEmpty() && (saved?.enabled != true || saved != f.copy(enabled = true)),
                        busy = busy,
                    )
                    if (saved?.enabled == true) Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) {
                        TextAction("Turn curfew off", { vm.save(f.copy(enabled = false)) }, danger = true)
                    }
                }
                if (saved?.enabled == true) LastNights(curfew?.recent.orEmpty())
            }
        }
    }

    val f = form
    when (val which = picking) {
        null -> {}
        "time", "weekend", "until" -> if (f != null) {
            val current = LocalTime.parse(when (which) { "weekend" -> f.weekendTime ?: f.time; "until" -> f.until; else -> f.time })
            val state = rememberTimePickerState(initialHour = current.hour, initialMinute = current.minute)
            Panel(
                when (which) { "weekend" -> "Weekends"; "until" -> "Stay in until"; else -> "Weeknights" },
                onDismiss = { picking = null },
                footer = {
                    PrimaryButton("Set", {
                        val t = LocalTime.of(state.hour, state.minute).toString()
                        form = when (which) {
                            // Weekends the same as weeknights means no separate weekend time.
                            "weekend" -> f.copy(weekendTime = t.takeIf { it != f.time })
                            "until" -> f.copy(until = t)
                            else -> f.copy(time = t, weekendTime = f.weekendTime?.takeIf { it != t })
                        }
                        picking = null
                    })
                },
            ) { Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { TimePicker(state = state) } }
        }
        else -> if (f != null) {
            val options: List<Pair<String?, String>> = when (which) {
                "who" -> subs.map { it.userId to it.displayName }
                "place" -> placeList.orEmpty().map { it.id to it.name }
                else -> listOf<Pair<String?, String>>(null to "No consequence") + consequences.map { it.id to it.title }
            }
            val current = when (which) { "who" -> f.assigneeId; "place" -> f.placeId; else -> f.consequenceId }
            Panel(when (which) { "who" -> "Who"; "place" -> "At"; else -> "If it's broken" }, onDismiss = { picking = null }) {
                Rows(Modifier.inPanel()) {
                    options.forEachIndexed { i, (id, label) ->
                        if (i > 0) RowDivider()
                        ListRow(
                            label,
                            trailing = if (id == current) ({ Icon(Icons.Outlined.Check, "Chosen", tint = MaterialTheme.colorScheme.primary) }) else null,
                            onClick = {
                                form = when (which) {
                                    "who" -> f.copy(assigneeId = id!!)
                                    "place" -> f.copy(placeId = id!!)
                                    else -> f.copy(consequenceId = id)
                                }
                                picking = null
                            },
                        )
                    }
                }
            }
        }
    }
}

/** Rows pad themselves in from the page edge; a Panel already has, so this cancels it there. */
internal fun Modifier.inPanel(): Modifier = layout { m, c ->
    val g = PageGutter.roundToPx()
    val p = m.measure(c.copy(minWidth = c.minWidth + 2 * g, maxWidth = if (c.hasBoundedWidth) c.maxWidth + 2 * g else c.maxWidth))
    layout(p.width - 2 * g, p.height) { p.place(-g, 0) }
}

private val DAY_LETTER = listOf("M", "T", "W", "T", "F", "S", "S")

/** The last seven nights as boxes: ticked when kept, ! when broken, empty while under way or excused. */
@Composable
private fun LastNights(recent: List<CurfewNightResult>) {
    if (recent.isEmpty()) return
    val c = MaterialTheme.colorScheme
    app.obey.ui.kit.GroupTitle("Last 7 nights")
    Row(Modifier.fillMaxWidth().padding(horizontal = PageGutter + 4.dp).padding(bottom = 24.dp)) {
        recent.forEach { n ->
            // A night just after midnight belongs to the evening before.
            val at = Instant.parse(n.dueAt).atZone(ZoneId.systemDefault())
            val day = if (at.hour < 12) at.minusDays(1) else at
            val kept = n.status == OccurrenceStatus.Completed
            val broken = n.status == OccurrenceStatus.Missed
            Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Box(
                    Modifier.size(24.dp).clip(MaterialTheme.shapes.small)
                        .then(
                            when {
                                kept -> Modifier.background(c.primary)
                                broken -> Modifier.background(c.error)
                                else -> Modifier.border(1.dp, c.outline, MaterialTheme.shapes.small)
                            },
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    if (kept) Icon(Icons.Outlined.Check, "Kept", Modifier.size(16.dp), tint = c.onPrimary)
                    if (broken) Icon(Icons.Outlined.PriorityHigh, "Broken", Modifier.size(16.dp), tint = c.onError)
                }
                Text(DAY_LETTER[day.dayOfWeek.value - 1], style = KitType.meta, color = c.outline)
            }
        }
    }
}
