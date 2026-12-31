package app.obey.ui.onboarding

import android.Manifest
import android.content.Context
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.TaskAlt
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.core.app.NotificationManagerCompat
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewModelScope
import app.obey.api.ApplyKitInput
import app.obey.api.Relationship
import app.obey.api.Role
import app.obey.api.StarterKit
import app.obey.data.Session
import app.obey.data.SessionRepository
import app.obey.data.SessionState
import app.obey.ui.common.BaseViewModel
import app.obey.ui.common.MessageEffect
import app.obey.ui.common.PageHeader
import app.obey.ui.kit.Check
import app.obey.ui.kit.Field
import app.obey.ui.kit.GhostButton
import app.obey.ui.kit.Group
import app.obey.ui.kit.KitType
import app.obey.ui.kit.ListRow
import app.obey.ui.kit.PageGutter
import app.obey.ui.kit.Panel
import app.obey.ui.kit.PrimaryButton
import app.obey.ui.kit.RowDivider
import app.obey.ui.kit.Rows
import app.obey.ui.kit.SwitchRow
import app.obey.ui.kit.SwitchRows
import app.obey.ui.kit.TextAction
import app.obey.ui.kit.TextInput
import app.obey.ui.kits.usableItems
import app.obey.ui.settings.SettingsViewModel
import app.obey.ui.settings.WarmInvitePanel
import app.obey.ui.settings.featureRows
import app.obey.api.ObeyApi
import dagger.hilt.android.lifecycle.HiltViewModel
import dagger.hilt.android.qualifiers.ApplicationContext
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import javax.inject.Inject
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * The setup list, round 3 (boards 003–008, 011), as on the web: someone with no dynamic sees Today with step 1, picking
 * a role, which starts one. Then the list sits on top of Today until it's done or hidden, and after that a dynamic
 * nobody has joined yet shows a card to share the invite. What's been done is kept on this phone per dynamic.
 */
@HiltViewModel
class SetupViewModel @Inject constructor(
    @ApplicationContext context: Context,
    private val api: ObeyApi,
    private val sessions: SessionRepository,
) : BaseViewModel() {
    private val prefs = context.getSharedPreferences("setup", Context.MODE_PRIVATE)
    private val _flags = MutableStateFlow(prefs.all.mapValues { it.value.toString() })
    val flags: StateFlow<Map<String, String>> = _flags.asStateFlow()
    private val _tasks = MutableStateFlow<Int?>(null)
    val tasks: StateFlow<Int?> = _tasks.asStateFlow()
    private val _kits = MutableStateFlow<List<StarterKit>>(emptyList())
    val kits: StateFlow<List<StarterKit>> = _kits.asStateFlow()

    fun flag(rel: String, what: String, value: String = "1") {
        prefs.edit().putString("$what.$rel", value).apply()
        _flags.value = prefs.all.mapValues { it.value.toString() }
    }

    fun load(rel: String) = viewModelScope.launch {
        runCatching { api.tasks(rel) }.onSuccess { _tasks.value = it.size }
        if (_kits.value.isEmpty()) runCatching { api.kits() }.onSuccess { _kits.value = it }
    }

    /** Adds every item of each kit; a kit's tasks go to the submissive once there is one. */
    fun addKits(rel: Relationship, kits: List<StarterKit>, assignee: String?, onDone: () -> Unit) = action {
        for (k in kits) {
            val items = usableItems(k.items, rel.features).map { it.key }
            api.applyKit(rel.id, k.id, ApplyKitInput(items = items, assigneeId = assignee, timezone = ZoneId.systemDefault().id, start = LocalDate.now().toString()))
        }
        kits.firstOrNull()?.let { flag(rel.id, "kit", if (kits.size == 1) it.title else "Starter") }
        load(rel.id)
        onDone()
    }

    fun create(role: Role, onCreated: (String) -> Unit) = action {
        val rel = api.createRelationship(app.obey.api.CreateRelationshipInput(null, role))
        flag(rel.id, "started")
        sessions.onRelationshipChanged(rel)
        onCreated(rel.id)
    }
}

private const val DAY_MS = 86_400_000L

/** "Get set up", the count, a bar, then the steps between hairlines. */
@Composable
private fun SetupFrame(done: Int, total: Int, content: @Composable ColumnScope.() -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(
        Modifier.padding(horizontal = PageGutter).fillMaxWidth().clip(MaterialTheme.shapes.large).background(c.surfaceContainerLowest)
            .border(1.dp, c.outlineVariant, MaterialTheme.shapes.large).padding(start = 16.dp, end = 16.dp, top = 16.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Get set up", Modifier.weight(1f), style = KitType.panelTitle, color = c.onSurface)
            Text("$done of $total", style = KitType.rowSub, color = c.outline)
        }
        Box(Modifier.padding(top = 12.dp, bottom = 4.dp).fillMaxWidth().height(4.dp).clip(MaterialTheme.shapes.small).background(c.surfaceContainerHigh)) {
            Box(Modifier.fillMaxWidth(done.toFloat() / total).fillMaxHeight().clip(MaterialTheme.shapes.small).background(c.primary))
        }
        content()
    }
}

@Composable
private fun Step(done: Boolean, title: String, sub: String? = null, first: Boolean = false, onClick: (() -> Unit)? = null, extra: (@Composable () -> Unit)? = null) {
    val c = MaterialTheme.colorScheme
    if (!first) RowDivider()
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier).padding(vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Check(done)
        Spacer(Modifier.size(12.dp))
        Column(Modifier.weight(1f)) {
            Text(title, style = KitType.row, color = if (done) c.outline else c.onSurface)
            if (sub != null) Text(sub, style = KitType.rowSub, color = c.outline)
        }
        if (onClick != null) Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null, Modifier.size(20.dp), tint = c.outline)
    }
    extra?.invoke()
}

private val ROLES = listOf(Role.Dominant, Role.Submissive, Role.Switch)

/** Board 003, step 1, for someone with no dynamic: picking a role starts one. Joining someone takes their code. */
@Composable
fun WarmFirstSetupScreen(vm: SettingsViewModel = hiltViewModel(), setup: SetupViewModel = hiltViewModel()) {
    val sessionState by vm.session.collectAsStateWithLifecycle()
    val busy by setup.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    val s = (sessionState as? SessionState.Ready)?.session
    var joining by rememberSaveable { mutableStateOf(false) }
    val c = MaterialTheme.colorScheme
    Scaffold(
        topBar = { PageHeader("Today", eyebrow = LocalDate.now().format(DateTimeFormatter.ofPattern("EEE, MMM d"))) },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        Column(Modifier.padding(padding).fillMaxSize().verticalScroll(rememberScrollState()).padding(top = 8.dp, bottom = 32.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Column(Modifier.widthIn(max = 720.dp)) {
                SetupFrame(0, 5) {
                    Step(false, "Who are you in this?", first = true) {
                        Row(Modifier.padding(bottom = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            ROLES.forEach { r -> Box(Modifier.weight(1f)) { GhostButton(r.label, onClick = { setup.create(r) {} }, enabled = !busy) } }
                        }
                    }
                    Step(false, "Invite your partner", "A link or a code")
                    Step(false, "Pick what you'll use", "Tasks and Notes are always on")
                    Step(false, "Add a first task, or start from a kit")
                    Step(false, "Turn on reminders")
                }
                Box(Modifier.fillMaxWidth().padding(top = 16.dp), contentAlignment = Alignment.Center) {
                    TextAction("Joining your partner? Enter their code", { joining = true })
                }
                if (s != null && s.past.isNotEmpty()) {
                    Spacer(Modifier.height(24.dp))
                    Group("Past dynamics") {
                        Rows {
                            s.past.forEachIndexed { i, r ->
                                if (i > 0) RowDivider()
                                ListRow(app.obey.ui.settings.dynamicTitle(r, s.userId), onClick = { vm.selectRelationship(r.id) })
                            }
                        }
                    }
                }
                Column(Modifier.fillMaxWidth().padding(top = 24.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Icon(Icons.Outlined.TaskAlt, null, Modifier.size(28.dp), tint = c.primary)
                    Text("Nothing due yet.", style = KitType.panelTitle, color = c.onSurface)
                    Text("Tasks show up here once you add them.", style = KitType.rowSub, color = c.outline, textAlign = TextAlign.Center)
                }
            }
        }
    }
    if (joining) WarmJoinPanel(vm) { joining = false }
}

/** Joining with an invite link or code. */
@Composable
fun WarmJoinPanel(vm: SettingsViewModel, onDismiss: () -> Unit) {
    val busy by vm.busy.collectAsStateWithLifecycle()
    var code by rememberSaveable { mutableStateOf("") }
    var role by remember { mutableStateOf<Role?>(null) }
    var named by remember { mutableStateOf<Role?>(null) }
    LaunchedEffect(code) { named = if (code.trim().length >= 4) vm.previewInvite(code)?.role else null }
    Panel(
        "Join your partner",
        onDismiss = onDismiss,
        footer = { PrimaryButton("Join", { vm.join(code, named ?: role ?: Role.Submissive); onDismiss() }, enabled = code.trim().length >= 4, busy = busy) },
    ) {
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Field("Invite link or code") { TextInput(code, { code = it }, "Invite link or code") }
            if (code.trim().length >= 4 && named == null) Field("Your role") {
                app.obey.ui.kit.Chips(role ?: Role.Submissive, ROLES.map { it to it.label }) { role = it }
            }
        }
    }
}

/**
 * The setup list on top of Today (boards 003–008), or once it's done or hidden, the card for a dynamic nobody has
 * joined yet (board 011). Draws nothing when there's nothing to show.
 */
@Composable
fun WarmSetupCard(vm: SettingsViewModel = hiltViewModel(), setup: SetupViewModel = hiltViewModel()) {
    val sessionState by vm.session.collectAsStateWithLifecycle()
    val s = (sessionState as? SessionState.Ready)?.session ?: return
    val rel = s.relationship ?: return
    val flags by setup.flags.collectAsStateWithLifecycle()
    val tasks by setup.tasks.collectAsStateWithLifecycle()
    LaunchedEffect(rel.id) { setup.load(rel.id) }
    val context = LocalContext.current
    var panel by rememberSaveable { mutableStateOf<String?>(null) }
    fun flag(what: String) = flags["$what.${rel.id}"]
    val partner = rel.members.firstOrNull { it.userId != s.userId }
    val created = runCatching { Instant.parse(rel.createdAt).toEpochMilli() }.getOrNull() ?: 0L
    val fresh = flag("started") != null || System.currentTimeMillis() - created < 14 * DAY_MS
    val isDom = s.canManage
    val firstDone = flag("kit") != null || (tasks ?: 0) > 0
    val notified = remember(panel) { NotificationManagerCompat.from(context).areNotificationsEnabled() }
    val remindersDone = flag("reminders") != null || notified
    val steps = listOfNotNull(true, rel.members.size > 1, (flag("features") != null).takeIf { isDom }, firstDone.takeIf { isDom }, remindersDone)
    val done = steps.count { it }
    val showList = !rel.ended && flag("hidden") == null && fresh && done < steps.size
    val c = MaterialTheme.colorScheme

    if (showList) Column(Modifier.padding(bottom = 24.dp)) {
        SetupFrame(done, steps.size) {
            Step(true, s.myRole?.label ?: "Your role", "Your role", first = true)
            when {
                rel.members.size > 1 -> Step(true, "${partner?.displayName ?: "Your partner"} joined")
                flag("invited") != null -> Step(false, "Waiting for your partner to join", "Invite sent · Share it again", onClick = { panel = "invite" })
                else -> Step(false, "Invite your partner", "A link or a code", onClick = { panel = "invite" })
            }
            if (isDom) {
                if (flag("features") != null) Step(true, "${featureRows.count { it.get(rel.features) }} features on", onClick = { panel = "features" })
                else Step(false, "Pick what you'll use", "Tasks and Notes are always on", onClick = { panel = "features" })
                val kit = flag("kit")
                if (firstDone) Step(true, if (kit != null && kit != "1") "$kit kit added" else "First task added")
                else Step(false, "Add a first task, or start from a kit", onClick = { panel = "first" })
            }
            if (remindersDone) Step(true, "Reminders on") else Step(false, "Turn on reminders", onClick = { panel = "reminders" })
        }
        Box(Modifier.fillMaxWidth().padding(top = 12.dp), contentAlignment = Alignment.Center) { TextAction("Hide this list", { setup.flag(rel.id, "hidden") }) }
    } else if (s.solo && !rel.ended) {
        Column(
            Modifier.padding(horizontal = PageGutter).padding(bottom = 24.dp).fillMaxWidth().clip(MaterialTheme.shapes.large).background(c.inverseSurface).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(if (flag("invited") != null) "Your partner hasn't joined yet." else "Nobody has joined yet.", style = KitType.row, color = c.inverseOnSurface)
            Row { PrimaryButton("Share invite", { panel = "invite" }) }
        }
    } else return

    when (panel) {
        "invite" -> WarmInvitePanel(vm, s.myRole, { panel = null }, title = "Invite your partner", onMade = { setup.flag(rel.id, "invited") })
        "features" -> FeaturesPanel(s, vm) { setup.flag(rel.id, "features"); panel = null }
        "first" -> FirstPanel(rel, s, setup) { panel = null }
        "reminders" -> RemindersPanel(s, vm, partner?.displayName) { setup.flag(rel.id, "reminders"); panel = null }
    }
}

/** Board 005. */
@Composable
private fun FeaturesPanel(s: Session, vm: SettingsViewModel, onDismiss: () -> Unit) {
    val rel = s.relationship ?: return
    Panel("What you'll use", onDismiss = onDismiss, footer = { PrimaryButton("Done", onDismiss) }) {
        SwitchRows {
            featureRows.forEachIndexed { i, (label, _, get, set) ->
                if (i > 0) RowDivider()
                SwitchRow(label, checked = get(rel.features), onChange = { on -> vm.setFeatures(set(rel.features, on), if (on) "$label on" else "$label off") })
            }
        }
    }
}

/** Board 006: starter kits to tick, or writing a first task. */
@Composable
private fun FirstPanel(rel: Relationship, s: Session, setup: SetupViewModel, onDismiss: () -> Unit) {
    val kits by setup.kits.collectAsStateWithLifecycle()
    val busy by setup.busy.collectAsStateWithLifecycle()
    val usable = kits.map { k -> k.copy(items = usableItems(k.items, rel.features)) }.filter { it.items.isNotEmpty() }
    var picked by remember(usable.size) { mutableStateOf(setOfNotNull(usable.firstOrNull()?.id)) }
    val assignee = s.partners.firstOrNull { it.role == Role.Submissive }?.userId
    fun counts(k: StarterKit) = listOf("task", "rule", "protocol", "reward", "consequence")
        .map { kind -> kind to k.items.count { it.kind == kind } }.filter { it.second > 0 }
        .joinToString(" · ") { (kind, n) -> "$n $kind${if (n == 1) "" else "s"}" }
    Panel(
        "Start with",
        onDismiss = onDismiss,
        footer = { PrimaryButton("Add these", { setup.addKits(rel, usable.filter { it.id in picked }, assignee, onDismiss) }, enabled = picked.isNotEmpty(), busy = busy) },
    ) {
        Rows(inset = false) {
            usable.forEachIndexed { i, k ->
                if (i > 0) RowDivider()
                ListRow(k.title, counts(k), lead = { Check(k.id in picked) }, trailing = {}, onClick = { picked = if (k.id in picked) picked - k.id else picked + k.id })
            }
        }
        Text("You can change or delete anything a kit adds. To write your own, use + on Today.", style = KitType.rowSub, color = MaterialTheme.colorScheme.outline)
    }
}

/** Board 007: words in notifications, quiet hours, then Android's own question. */
@Composable
private fun RemindersPanel(s: Session, vm: SettingsViewModel, partner: String?, onDone: () -> Unit) {
    val user = s.me.user
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { onDone() }
    Panel(
        "Turn on reminders",
        onDismiss = onDone,
        footer = {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                Box(Modifier.weight(1f)) {
                    PrimaryButton("Allow notifications", {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) ask.launch(Manifest.permission.POST_NOTIFICATIONS) else onDone()
                    })
                }
                TextAction("Not now", onDone)
            }
        },
    ) {
        Text(
            "Fealty reminds you before things are due" + (partner?.let { " and tells you when $it decides" } ?: "") + ".",
            style = KitType.rowSub,
            color = MaterialTheme.colorScheme.outline,
        )
        SwitchRows {
            SwitchRow("Hide words in notifications", checked = !user.notifyDetails, onChange = { hide -> vm.setNotifyDetails(!hide) })
            RowDivider()
            val q = user.quietHours
            SwitchRow(
                "Quiet hours, " + (q?.let { "${clock(it.start)} – ${clock(it.end)}" } ?: "10 PM – 7 AM"),
                checked = q != null,
                onChange = { on -> if (on) vm.setQuietHours("22:00", "07:00") else vm.setQuietHours(null, null) },
            )
        }
    }
}

private fun clock(hhmm: String) = runCatching { java.time.LocalTime.parse(hhmm).format(DateTimeFormatter.ofPattern("h a")) }.getOrDefault(hhmm)
