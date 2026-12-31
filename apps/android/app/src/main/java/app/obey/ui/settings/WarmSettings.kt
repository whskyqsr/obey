package app.obey.ui.settings

import android.Manifest
import android.content.Intent
import android.os.Build
import android.widget.Toast
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.NotificationsOff
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TimePicker
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.core.app.NotificationManagerCompat
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import app.obey.api.Relationship
import app.obey.auth.AuthState
import app.obey.data.Session
import app.obey.data.SessionState
import app.obey.lock.AppLock
import app.obey.lock.AppLockViewModel
import app.obey.ui.SwitcherActions
import app.obey.ui.WarmDynamicsPanel
import app.obey.ui.common.Avatar
import app.obey.ui.common.MessageEffect
import app.obey.ui.common.PageHeader
import app.obey.ui.kit.Check
import app.obey.ui.kit.Chips
import app.obey.ui.kit.Confirm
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
import app.obey.ui.proof.ProofViewModel
import app.obey.ui.theme.Design
import app.obey.widget.WidgetSettingViewModel
import java.time.LocalTime
import java.time.format.DateTimeFormatter

/**
 * Settings, round 3 (boards 112–118): one page of groups (You, the dynamic, Notifications, App) with each setting's
 * value. Small choices open a panel; Name and photo, Notifications, Features and Past dynamics are pages of their own.
 */
@Composable
fun WarmSettingsScreen(onBack: () -> Unit, onOpenDynamic: () -> Unit, onOpenLimits: () -> Unit, onOpenHow: () -> Unit, vm: SettingsViewModel) {
    val sessionState by vm.session.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    val snackbar = remember { SnackbarHostState() }
    MessageEffect(message, snackbar, vm::messageShown)
    val s = (sessionState as? SessionState.Ready)?.session
    var page by rememberSaveable { mutableStateOf("main") }
    BackHandler(page != "main") { page = "main" }
    val back: @Composable () -> Unit = { IconButton(onClick = { if (page == "main") onBack() else page = "main" }) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Back") } }
    val rel = s?.relationship
    Scaffold(
        topBar = {
            when (page) {
                "you" -> PageHeader("Name and photo", navigation = back)
                "notifications" -> PageHeader("Notifications", navigation = back)
                "features" -> PageHeader(
                    "Features",
                    sub = when {
                        rel?.ended == true -> "This dynamic has ended."
                        s?.canManage == true -> "Tasks and Notes are always on."
                        else -> "Only a Dominant can change these."
                    },
                    navigation = back,
                )
                "past" -> PageHeader("Past dynamics", navigation = back)
                "ai" -> PageHeader("AI access", navigation = back)
                else -> PageHeader("Settings", navigation = back)
            }
        },
        snackbarHost = { SnackbarHost(snackbar) },
    ) { padding ->
        if (s == null) return@Scaffold
        Box(Modifier.padding(padding).fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            Column(Modifier.widthIn(max = 720.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(top = 8.dp, bottom = 32.dp)) {
                when (page) {
                    "you" -> YouPage(s, vm)
                    "notifications" -> NotificationsPage(s, vm)
                    "features" -> FeaturesPage(s, vm)
                    "past" -> PastPage(s, vm) { page = "main"; onBack() }
                    "ai" -> if (rel != null) WarmAiAccess(s, rel)
                    else -> MainPage(s, vm, onOpenDynamic, onOpenLimits, onOpenHow, open = { page = it })
                }
            }
        }
    }
}

private fun quiet(start: String, end: String): String {
    val f = { t: String ->
        runCatching { LocalTime.parse(t) }.getOrNull()?.let { it.format(DateTimeFormatter.ofPattern(if (it.minute == 0) "h a" else "h:mm a")) } ?: t
    }
    return "${f(start)} – ${f(end)}"
}

@Composable
private fun MainPage(s: Session, vm: SettingsViewModel, onOpenDynamic: () -> Unit, onOpenLimits: () -> Unit, onOpenHow: () -> Unit, open: (String) -> Unit) {
    val user = s.me.user
    val rel = s.relationship
    val limits by vm.limits.collectAsStateWithLifecycle()
    LaunchedEffect(Unit) { vm.loadLimits() }
    val appIcon by vm.appIcon.collectAsStateWithLifecycle()
    val lockVm: AppLockViewModel = hiltViewModel()
    val lockOn by lockVm.on.collectAsStateWithLifecycle()
    val widgets: WidgetSettingViewModel = hiltViewModel()
    val names by widgets.names.collectAsStateWithLifecycle()
    val proof: ProofViewModel = hiltViewModel(key = "proof-settings")
    val viewer by proof.viewer.collectAsStateWithLifecycle()
    val context = LocalContext.current
    var panel by rememberSaveable { mutableStateOf<String?>(null) }
    val partner = rel?.members?.firstOrNull { it.userId != s.userId }

    Group("You") {
        Rows {
            ListRow("Name and photo", trailing = { RowValue(user.displayName) }, chevron = true, onClick = { open("you") })
            RowDivider()
            ListRow("Your limits", trailing = limits?.takeIf { it.rated > 0 }?.let { l -> { RowValue("${l.rated} of ${l.items.size}") } }, chevron = true, onClick = onOpenLimits)
            RowDivider()
            ListRow("Email", trailing = { Text(user.email ?: "None", style = KitType.rowSub, color = MaterialTheme.colorScheme.outline, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 140.dp)) }, chevron = true, onClick = { open("you") })
        }
    }
    if (rel != null) Group(if (partner != null && !s.solo) "${partner.displayName} and you" else "Your dynamic") {
        Rows {
            ListRow("Your dynamic", trailing = { Text(dynamicTitle(rel, s.userId), style = KitType.rowSub, color = MaterialTheme.colorScheme.outline, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 160.dp)) }, chevron = true, onClick = onOpenDynamic)
            if (!rel.ended) {
                RowDivider()
                ListRow("Features", trailing = { RowValue("${featureRows.count { it.get(rel.features) }} on") }, chevron = true, onClick = { open("features") })
                RowDivider()
                ListRow("How it works", onClick = onOpenHow)
            }
            if (!s.solo) {
                RowDivider()
                val mine = rel.members.firstOrNull { it.userId == s.userId }?.aiAccess == true
                val waiting = rel.members.filter { !it.aiAccess }
                ListRow("AI access", trailing = { RowValue(if (!mine) "Off" else if (waiting.isEmpty()) "On" else "Waiting") }, chevron = true, onClick = { open("ai") })
            }
            RowDivider()
            ListRow("Switch dynamic", trailing = { RowValue(s.me.relationships.count { !it.ended }.toString()) }, chevron = true, onClick = { panel = "switch" })
            if (s.past.isNotEmpty()) {
                RowDivider()
                ListRow("Past dynamics", trailing = { RowValue(s.past.size.toString()) }, chevron = true, onClick = { open("past") })
            }
        }
    }
    Group("Notifications") {
        Rows {
            val allowed = remember { NotificationManagerCompat.from(context).areNotificationsEnabled() }
            val (heard, _) = notifyCount(user.mutedNotifications, rel?.features?.points == true)
            ListRow("Notifications", trailing = { RowValue(if (allowed && heard > 0) "On" else "Off") }, chevron = true, onClick = { open("notifications") })
            RowDivider()
            ListRow("Quiet hours", trailing = { RowValue(user.quietHours?.let { quiet(it.start, it.end) } ?: "Off") }, chevron = true, onClick = { panel = "quiet" })
        }
    }
    Group("App") {
        Rows {
            ListRow("App lock", trailing = { RowValue(if (lockOn) "On" else "Off") }, chevron = true, onClick = { panel = "lock" })
            RowDivider()
            SwitchRow("Blur proof photos", checked = viewer?.revealProofs != true, onChange = { blur -> if (blur) proof.setReveal(false) else panel = "reveal" })
            RowDivider()
            ListRow("Disguise the app icon", trailing = { RowValue(stringResource(appIcon.label)) }, chevron = true, onClick = { panel = "icon" })
            RowDivider()
            SwitchRow("Names on widgets", checked = names && !lockOn, enabled = !lockOn, onChange = widgets::setNames)
            RowDivider()
            ListRow("Week starts on", trailing = { RowValue(if (s.weekStart == java.time.DayOfWeek.MONDAY) "Monday" else "Sunday") }, chevron = true, onClick = { panel = "week" })
            RowDivider()
            ListRow("Look", trailing = { RowValue("Warm") }, chevron = true, onClick = { panel = "look" })
        }
    }
    Column(Modifier.padding(horizontal = PageGutter), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        Row { GhostButton("Sign out", onClick = vm::signOut) }
        Row { TextAction("Delete account", onClick = { panel = "delete" }, danger = true) }
        if (vm.devAuthAllowed) DevUser(vm)
        Text(
            "Fealty ${app.obey.BuildConfig.VERSION_NAME} (${app.obey.BuildConfig.VERSION_CODE})",
            style = KitType.rowSub,
            color = MaterialTheme.colorScheme.outline,
        )
    }

    when (panel) {
        "switch" -> WarmDynamicsPanel(SwitcherActions(s, vm::loadAvatar, vm::selectRelationship, joinOrStart = {}, openDynamic = onOpenDynamic)) { panel = null }
        "quiet" -> QuietPanel(s, vm) { panel = null }
        "lock" -> LockPanel(lockVm) { panel = null }
        "icon" -> Panel("Disguise the app icon", onDismiss = { panel = null }, footer = { PrimaryButton("Done", onClick = { panel = null }) }) {
            AppIconPicker(appIcon, vm::setAppIcon)
        }
        "week" -> Panel("Week starts on", onDismiss = { panel = null }, footer = { PrimaryButton("Done", onClick = { panel = null }) }) {
            Chips(s.weekStart == java.time.DayOfWeek.MONDAY, listOf(false to "Sunday", true to "Monday"), vm::setWeekStart)
        }
        "look" -> LookPanel { panel = null }
        "reveal" -> Confirm(
            "Show photos unblurred?",
            "Show them",
            onConfirm = { proof.setReveal(true); panel = null },
            onDismiss = { panel = null },
            body = "Anyone who can see your screen will see them too.",
        )
        "delete" -> {
            val partners = s.me.relationships.filter { it.endedAt == null }.flatMap { r -> r.members.filter { it.userId != s.userId }.map { it.displayName } }.distinct()
            Confirm(
                "Delete your account?",
                "Delete",
                onConfirm = { vm.deleteAccount() },
                onDismiss = { panel = null },
                body = if (partners.isEmpty()) "This can't be undone." else "Your dynamic with ${partners.joinToString(" and ")} ends for both of you. This can't be undone.",
                danger = true,
            )
        }
    }
}

/** The Warm / Classic choice; Classic is the design the app had before round 3. */
@Composable
private fun LookPanel(onDismiss: () -> Unit) {
    val activity = androidx.activity.compose.LocalActivity.current
    Panel("Look", onDismiss = onDismiss, footer = { PrimaryButton("Done", onClick = onDismiss) }) {
        Chips(true, listOf(true to "Warm", false to "Classic")) { warm -> if (!warm && activity != null) Design.set(activity, false) }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun QuietPanel(s: Session, vm: SettingsViewModel, onDismiss: () -> Unit) {
    val saved = s.me.user.quietHours
    var on by remember { mutableStateOf(saved != null) }
    var start by remember { mutableStateOf(saved?.start ?: "22:00") }
    var end by remember { mutableStateOf(saved?.end ?: "07:00") }
    var picking by remember { mutableStateOf<String?>(null) }
    val fmt = { t: String -> LocalTime.parse(t).format(DateTimeFormatter.ofPattern("h:mm a")) }
    Panel(
        "Quiet hours",
        onDismiss = onDismiss,
        footer = {
            PrimaryButton("Done", onClick = {
                if (on) vm.setQuietHours(start, end) else if (saved != null) vm.setQuietHours(null, null)
                onDismiss()
            })
        },
    ) {
        SwitchRows { SwitchRow("Quiet hours", checked = on, onChange = { on = it }, sub = "No sound or vibration") }
        if (on) Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Box(Modifier.weight(1f)) { Field("From") { app.obey.ui.kit.SelectBox(fmt(start), onClick = { picking = "start" }, label = "From") } }
            Box(Modifier.weight(1f)) { Field("Until") { app.obey.ui.kit.SelectBox(fmt(end), onClick = { picking = "end" }, label = "Until") } }
        }
    }
    picking?.let { which ->
        val at = LocalTime.parse(if (which == "start") start else end)
        val state = rememberTimePickerState(initialHour = at.hour, initialMinute = at.minute)
        Panel(if (which == "start") "Quiet from" else "Quiet until", onDismiss = { picking = null }, footer = {
            PrimaryButton("Set", onClick = {
                val t = LocalTime.of(state.hour, state.minute).format(DateTimeFormatter.ofPattern("HH:mm"))
                if (which == "start") start = t else end = t
                picking = null
            })
        }) { TimePicker(state = state) }
    }
}

/** App lock: on (checked against the phone's own screen lock first), and when it locks again. */
@Composable
private fun LockPanel(vm: AppLockViewModel, onDismiss: () -> Unit) {
    val context = LocalContext.current
    val on by vm.on.collectAsStateWithLifecycle()
    val after by vm.after.collectAsStateWithLifecycle()
    Panel("App lock", onDismiss = onDismiss, footer = { PrimaryButton("Done", onClick = onDismiss) }) {
        SwitchRows {
            SwitchRow("Lock the app", checked = on, sub = "With your phone's screen lock", onChange = { want ->
                val activity = context.fragmentActivity() ?: return@SwitchRow
                when {
                    !want -> vm.setOn(false)
                    !AppLock.available(activity) -> Toast.makeText(context, "Set a screen lock on this phone first", Toast.LENGTH_LONG).show()
                    else -> AppLock.prompt(activity, "Turn on app lock") { ok -> if (ok) vm.setOn(true) }
                }
            })
        }
        if (on) Field("Lock again after") {
            Chips(after, listOf(0 to "Right away", 60 to "1 min", 300 to "5 min"), vm::setAfter)
        }
    }
}

private tailrec fun android.content.Context.fragmentActivity(): androidx.fragment.app.FragmentActivity? = when (this) {
    is androidx.fragment.app.FragmentActivity -> this
    is android.content.ContextWrapper -> baseContext.fragmentActivity()
    else -> null
}

@Composable
private fun DevUser(vm: SettingsViewModel) {
    val devUserId by vm.devUserId.collectAsStateWithLifecycle()
    var field by rememberSaveable { mutableStateOf("") }
    LaunchedEffect(devUserId) { field = devUserId.orEmpty() }
    Field("Dev user id", hint = "API: ${vm.apiBaseUrl}") {
        TextInput(field, { field = it.trim() }, label = "Dev user id")
    }
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        RowButton("Apply", onClick = { vm.setDevUser(field) }, enabled = field != devUserId.orEmpty())
        if (devUserId != null) GhostButton("Clear", onClick = { vm.setDevUser("") })
    }
}

/** Name and photo: the picture, the name, the email and how you sign in. */
@Composable
private fun YouPage(s: Session, vm: SettingsViewModel) {
    val user = s.me.user
    val busy by vm.busy.collectAsStateWithLifecycle()
    val authState by vm.authState.collectAsStateWithLifecycle()
    val pick = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri -> uri?.let(vm::setAvatar) }
    var name by rememberSaveable(user.displayName) { mutableStateOf(user.displayName) }
    Row(Modifier.padding(horizontal = PageGutter).padding(bottom = 24.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        Avatar(user.id, user.displayName, user.avatarVersion, vm::loadAvatar, size = 72.dp)
        RowButton(if (user.avatarVersion == null) "Add photo" else "Change photo", onClick = { pick.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)) }, enabled = !busy)
        if (user.avatarVersion != null) GhostButton("Remove", onClick = vm::removeAvatar, enabled = !busy)
    }
    Column(Modifier.padding(horizontal = PageGutter).padding(bottom = 24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Field("Name") { TextInput(name, { name = it.take(40) }, label = "Name") }
        if (name.isNotBlank() && name.trim() != user.displayName) Row { PrimaryButton("Save", onClick = { vm.updateDisplayName(name) }, busy = busy) }
    }
    Group {
        Rows {
            ListRow("Email", trailing = { RowValue(user.email ?: "None") })
            RowDivider()
            ListRow(
                "Signed in with",
                trailing = {
                    RowValue(
                        when ((authState as? AuthState.Firebase)?.provider) {
                            "password" -> "Email"
                            "google.com" -> "Google"
                            else -> if (authState is AuthState.Dev) "Dev sign-in" else "Google"
                        },
                    )
                },
            )
        }
    }
}

/** Board 114: whether push works on this phone (with a test), partners' words, then each kind. */
@Composable
private fun NotificationsPage(s: Session, vm: SettingsViewModel) {
    val busy by vm.busy.collectAsStateWithLifecycle()
    val user = s.me.user
    val partner = s.relationship?.members?.firstOrNull { it.userId != s.userId }?.displayName
    Box(Modifier.padding(horizontal = PageGutter).padding(bottom = 16.dp)) { PushTile() }
    Group {
        SwitchRows {
            SwitchRow(
                partner?.let { "Show $it's words" } ?: "Show your partner's words",
                checked = user.notifyDetails,
                onChange = vm::setNotifyDetails,
                sub = "Otherwise they say \"You have an update\"",
                enabled = !busy,
            )
        }
    }
    Group("Send me") {
        SwitchRows {
            notifyTypes(s.relationship?.features?.points == true).forEachIndexed { i, (key, label) ->
                if (i > 0) RowDivider()
                SwitchRow(label, checked = key !in user.mutedNotifications, onChange = { vm.setNotificationType(key, it, user.mutedNotifications) }, enabled = !busy)
            }
        }
    }
}

/** "Push is set up on this phone." with a test, or what's wrong and the way to fix it. */
@Composable
private fun PushTile(vm: PushHealthViewModel = hiltViewModel()) {
    val context = LocalContext.current
    val devices by vm.devices.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    val message by vm.message.collectAsStateWithLifecycle()
    LaunchedEffect(message) { message?.let { Toast.makeText(context, it, Toast.LENGTH_SHORT).show(); vm.messageShown() } }
    val resumes = remember { mutableIntStateOf(0) }
    LifecycleResumeEffect(Unit) {
        resumes.intValue++
        vm.load()
        onPauseOrDispose { }
    }
    val allowed = remember(resumes.intValue) { NotificationManagerCompat.from(context).areNotificationsEnabled() }
    val ask = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { resumes.intValue++ }
    val problem = when {
        !vm.available -> "This build has no push set up."
        !allowed -> "Notifications are off for this app."
        devices.loaded && devices.here == null -> "This phone isn't registered yet."
        devices.here?.lastError != null -> "The last push to this phone failed."
        else -> null
    }
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().clip(MaterialTheme.shapes.large).background(c.surfaceContainerLowest).border(1.dp, c.outlineVariant, MaterialTheme.shapes.large).padding(16.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Icon(
            when {
                !allowed -> Icons.Outlined.NotificationsOff
                problem != null -> Icons.Outlined.ErrorOutline
                else -> Icons.Outlined.CheckCircle
            },
            null,
            Modifier.size(22.dp),
            tint = if (problem != null) c.error else c.onSurface,
        )
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(problem ?: "Push is set up on this phone.", style = KitType.row, color = c.onSurface)
            Row {
                when {
                    !allowed -> RowButton("Turn on", onClick = {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) ask.launch(Manifest.permission.POST_NOTIFICATIONS)
                        else context.startActivity(Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, context.packageName))
                    })
                    problem != null && vm.available -> RowButton("Set up again", onClick = vm::reRegister, enabled = !busy)
                    vm.available -> PrimaryButton("Send a test", onClick = vm::test, busy = busy)
                }
            }
        }
    }
}

/** Board 113. Only a Dominant changes these. */
@Composable
private fun FeaturesPage(s: Session, vm: SettingsViewModel) {
    val rel = s.relationship ?: return
    val busy by vm.busy.collectAsStateWithLifecycle()
    val canChange = s.canManage && !rel.ended
    Group {
        SwitchRows {
            featureRows.forEachIndexed { i, (label, _, get, set) ->
                if (i > 0) RowDivider()
                SwitchRow(label, checked = get(rel.features), enabled = canChange && !busy, onChange = { on -> vm.setFeatures(set(rel.features, on), if (on) "$label on" else "$label off") })
            }
        }
    }
}

/** Ended dynamics, each opening read-only. */
@Composable
private fun PastPage(s: Session, vm: SettingsViewModel, onOpened: () -> Unit) {
    Group {
        Rows {
            s.past.forEachIndexed { i, r ->
                if (i > 0) RowDivider()
                val who = r.members.firstOrNull { it.userId != s.userId }
                ListRow(
                    dynamicTitle(r, s.userId),
                    sub = endedOn(r),
                    lead = who?.let { { Avatar(it.userId, it.displayName, it.avatarVersion, vm::loadAvatar, size = 36.dp) } },
                    onClick = { vm.selectRelationship(r.id); onOpened() },
                )
            }
        }
    }
}

/** Board 116: who has allowed AI access, the address to give an app, connected apps and the last 30 days. */
@Composable
fun WarmAiAccess(s: Session, rel: Relationship, vm: AiAccessViewModel = hiltViewModel()) {
    LaunchedEffect(rel.id) { vm.load() }
    val data by vm.data.collectAsStateWithLifecycle()
    val busy by vm.busy.collectAsStateWithLifecycle()
    Messages(vm)
    val clipboard = LocalClipboardManager.current
    val context = LocalContext.current
    fun allowed(id: String) = data?.members?.firstOrNull { it.userId == id }?.allowed ?: (rel.members.firstOrNull { it.userId == id }?.aiAccess == true)
    val mine = allowed(s.userId)
    val others = rel.members.filter { it.userId != s.userId }
    fun who(id: String) = if (id == s.userId) "You" else s.nameOf(id)
    val c = MaterialTheme.colorScheme

    Group {
        Rows {
            ListRow(
                "You",
                lead = { Check(mine) },
                trailing = { RowValue(if (mine) "Allowed" else "Off") },
                onClick = if (busy || (rel.ended && !mine)) null else ({ vm.setAllowed(!mine) }),
            )
            others.forEach { m ->
                RowDivider()
                ListRow(m.displayName, lead = { Check(allowed(m.userId)) }, trailing = { RowValue(if (allowed(m.userId)) "Allowed" else "Not yet") })
            }
        }
        Text(
            "Apps can connect once ${if (others.size > 1) "you all" else "you both"} allow it. Either of you can turn it off.",
            style = KitType.rowSub,
            color = c.outline,
            modifier = Modifier.padding(horizontal = PageGutter + 4.dp).padding(top = 12.dp),
        )
    }
    if (!rel.ended) Group("Address for AI apps") {
        Row(
            Modifier.padding(horizontal = PageGutter).fillMaxWidth().clip(MaterialTheme.shapes.large).background(c.surfaceContainerLowest).border(1.dp, c.outlineVariant, MaterialTheme.shapes.large).padding(start = 16.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(MCP_URL.removePrefix("https://").removePrefix("http://"), Modifier.weight(1f), style = KitType.row, color = c.onSurface, maxLines = 1, overflow = TextOverflow.Ellipsis)
            IconButton(onClick = {
                clipboard.setText(AnnotatedString(MCP_URL))
                Toast.makeText(context, "Address copied", Toast.LENGTH_SHORT).show()
            }) { Icon(Icons.Outlined.ContentCopy, "Copy address") }
        }
    }
    val d = data
    if (d != null && d.apps.isNotEmpty()) Group("Connected apps") {
        Rows {
            d.apps.forEachIndexed { i, a ->
                if (i > 0) RowDivider()
                val mineApp = a.userId == s.userId
                ListRow(
                    a.app,
                    sub = (if (mineApp) "" else "${who(a.userId)} · ") + "Connected ${whenText(a.connectedAt)}" + (a.lastUsedAt?.let { " · last used ${whenText(it)}" } ?: ""),
                    trailing = if (mineApp) ({ PrimaryButton("Disconnect", onClick = { vm.disconnect(a.id, a.app) }, busy = busy) }) else null,
                )
            }
        }
    }
    val calls = d?.calls?.filter { it.ok }.orEmpty()
    if (d?.reachable == true && calls.isNotEmpty()) Group("Last 30 days") {
        Rows {
            calls.forEachIndexed { i, call ->
                if (i > 0) RowDivider()
                ListRow("${who(call.userId)} ${didWords(call.tool)}", trailing = { RowValue(whenText(call.at)) })
            }
        }
    }
    Spacer(Modifier.height(8.dp))
}
