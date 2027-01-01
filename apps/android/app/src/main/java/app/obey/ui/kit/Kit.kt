package app.obey.ui.kit

import kotlinx.coroutines.launch
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.layout.layout
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Remove
import androidx.compose.material.icons.outlined.PriorityHigh
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.KeyboardArrowDown
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.obey.ui.common.Switch
import app.obey.ui.theme.Design
import app.obey.ui.theme.WarmGold

/*
 * The round 3 kit: every pattern the new screens repeat, built only from the theme (colorScheme, typography, shapes)
 * so the same screen works in Warm and in Classic (design/WARM.md, "Components"). It mirrors the web's
 * components/kit.tsx name for name. New screens use these instead of their own versions; the design check fails on raw
 * colours, sp sizes and corner sizes in screen files. Changes here go through the build thread.
 */

// ---------- Tokens

/** Gold for points and severity; the accent where a look has no gold. */
val ColorScheme.warn: Color
    @Composable @ReadOnlyComposable get() = if (Design.warmLook) WarmGold else primary

/** Type roles. Screens use these (or MaterialTheme.typography), never a raw sp size. */
object KitType {
    val pageTitle: TextStyle @Composable @ReadOnlyComposable get() = MaterialTheme.typography.headlineLarge
    val stat: TextStyle @Composable @ReadOnlyComposable get() = MaterialTheme.typography.displayMedium.copy(fontSize = 52.sp, lineHeight = 52.sp)
    val panelTitle: TextStyle @Composable @ReadOnlyComposable get() = MaterialTheme.typography.titleLarge
    val group: TextStyle @Composable @ReadOnlyComposable get() = MaterialTheme.typography.labelLarge.copy(fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
    val row: TextStyle @Composable @ReadOnlyComposable get() = MaterialTheme.typography.bodyLarge
    /** Reading text: a note, a protocol or a task's description (web's text-reading). */
    val reading: TextStyle @Composable @ReadOnlyComposable get() = MaterialTheme.typography.bodyLarge.copy(fontSize = 17.sp, lineHeight = 26.sp)
    val rowSub: TextStyle @Composable @ReadOnlyComposable get() = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp, lineHeight = 17.sp)
    val fieldLabel: TextStyle @Composable @ReadOnlyComposable get() = MaterialTheme.typography.bodyMedium.copy(fontSize = 13.sp)
    val meta: TextStyle @Composable @ReadOnlyComposable get() = MaterialTheme.typography.labelMedium
}

/** Page side padding: rows and groups sit this far in from the screen edge. */
val PageGutter = 20.dp

// ---------- Page

/** The header's switch between a page's two views: one icon button showing the view you'd switch to. */
@Composable
fun <T> ViewToggle(value: T, views: Pair<ToggleView<T>, ToggleView<T>>, onChange: (T) -> Unit) {
    val other = if (views.first.id == value) views.second else views.first
    IconButton(onClick = { onChange(other.id) }) { Icon(other.icon, "Show ${other.label.lowercase()}") }
}
data class ToggleView<T>(val id: T, val icon: ImageVector, val label: String)

/** The page's main figure in a card: a big number, what it counts, and one action or icon on the right. */
/** Up to three small figures side by side, each in its own card (board 100). Put [Figure]s in it. Same as the web `Figures`. */
@Composable
fun Figures(content: @Composable RowScope.() -> Unit) {
    Row(Modifier.padding(horizontal = PageGutter).padding(bottom = 24.dp).fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp), content = content)
}

/** "91%" over "on time". Use only inside [Figures]. */
@Composable
fun RowScope.Figure(value: String, label: String) {
    val c = MaterialTheme.colorScheme
    val shape = MaterialTheme.shapes.large
    Column(Modifier.weight(1f).fillMaxHeight().clip(shape).background(c.surfaceContainerLowest).border(1.dp, c.outlineVariant, shape).padding(horizontal = 16.dp, vertical = 14.dp)) {
        Text(value, style = KitType.panelTitle, color = c.onSurface)
        Text(label, style = KitType.rowSub, color = c.outline)
    }
}

@Composable
fun Summary(value: String, label: String, action: (@Composable () -> Unit)? = null, content: (@Composable ColumnScope.() -> Unit)? = null) {
    val c = MaterialTheme.colorScheme
    val shape = MaterialTheme.shapes.large
    Column(
        Modifier.padding(horizontal = PageGutter).padding(bottom = 24.dp).fillMaxWidth().clip(shape).background(c.surfaceContainerLowest).border(1.dp, c.outlineVariant, shape)
            .padding(20.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(value, style = KitType.stat, color = c.onSurface)
            Text(label, style = KitType.rowSub, color = c.outline, modifier = Modifier.weight(1f).align(Alignment.Bottom).padding(bottom = 4.dp))
            action?.invoke()
        }
        content?.invoke(this)
    }
}

// ---------- Lists

/** A group's small grey title, with an optional count or action on the right. Use inside a LazyColumn item. */
@Composable
fun GroupTitle(title: String, count: Int? = null, action: (@Composable () -> Unit)? = null) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().padding(start = PageGutter + 4.dp, end = PageGutter + 4.dp, top = 8.dp, bottom = 8.dp).heightIn(min = 20.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(title, style = KitType.group, color = c.outline, modifier = Modifier.weight(1f).semantics { heading() })
        action?.invoke()
        if (count != null) Text("$count", style = KitType.group, color = c.outline)
    }
}

/** A titled group with its rows in one card: for short lists outside a LazyColumn. In a LazyColumn use [rowSlice]. */
@Composable
fun Group(title: String? = null, count: Int? = null, action: (@Composable () -> Unit)? = null, content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.padding(bottom = 24.dp)) {
        if (title != null || count != null || action != null) GroupTitle(title.orEmpty(), count, action)
        Rows(content = content)
    }
}

/**
 * One thing waiting on someone in Today's Needs you (boards 029–033): who it's from and when on a quiet line, then the
 * sentence, anything they sent, and the buttons. [missed] tints it for a miss.
 */
@Composable
fun NeedsCard(avatar: @Composable () -> Unit, name: String, meta: String? = null, missed: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    val c = MaterialTheme.colorScheme
    val shape = MaterialTheme.shapes.large
    Column(
        Modifier.fillMaxWidth().clip(shape)
            .background(if (missed) c.errorContainer.copy(alpha = 0.6f) else c.surfaceContainerLowest)
            .then(if (missed) Modifier else Modifier.border(1.dp, c.outlineVariant, shape))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            avatar()
            Text(listOfNotNull(name, meta).joinToString(" · "), style = KitType.rowSub, color = c.onSurfaceVariant, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis)
        }
        content()
    }
}

/** How far a tappable [ListRow]'s press highlight reaches past its text: to the edges of the [Rows] card it's in. */
private val LocalRowBleed = staticCompositionLocalOf { 0.dp }

/** Lays this out [x] wider on each side than it's given, so a highlight fills a card whose padding holds the text in. */
private fun Modifier.bleed(x: Dp): Modifier = if (x == 0.dp) this else layout { m, c ->
    val b = x.roundToPx()
    if (!c.hasBoundedWidth) return@layout m.measure(c).let { p -> layout(p.width, p.height) { p.place(0, 0) } }
    val p = m.measure(c.copy(minWidth = c.maxWidth + 2 * b, maxWidth = c.maxWidth + 2 * b))
    layout(c.maxWidth, p.height) { p.place(-b, 0) }
}

/** A card of rows. Put [ListRow]s in it; [RowDivider] between them. */
@Composable
fun Rows(modifier: Modifier = Modifier, inset: Boolean = true, content: @Composable ColumnScope.() -> Unit) {
    val c = MaterialTheme.colorScheme
    val shape = MaterialTheme.shapes.large
    Column(
        modifier.padding(horizontal = if (inset) PageGutter else 0.dp).fillMaxWidth().clip(shape).background(c.surfaceContainerLowest).border(1.dp, c.outlineVariant, shape).padding(horizontal = 16.dp),
    ) {
        // A row's press highlight fills the card edge to edge (Jake, Jan 1 2027: no inset or rounded highlight in a card).
        CompositionLocalProvider(LocalRowBleed provides 16.dp) { content() }
    }
}

@Composable
fun RowDivider() = HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)

/**
 * One row's slice of a card in a LazyColumn: the card's fill and sides, rounded top on the first row, rounded bottom
 * on the last, a hairline between rows. Use with [ListRow] inside `items`. [edge] draws a 4dp bar down the card's left
 * edge (a multi-day plan running through these days); [tint] washes the slice (the calendar's today).
 */
@Composable
fun Modifier.rowSlice(first: Boolean, last: Boolean, edge: Color? = null, tint: Color? = null, lanes: List<Color?> = emptyList()): Modifier {
    val c = MaterialTheme.colorScheme
    val fill = c.surfaceContainerLowest
    val line = c.outlineVariant
    val r = 14.dp
    return this
        .padding(horizontal = PageGutter)
        .clip(RoundedCornerShape(topStart = if (first) r else 0.dp, topEnd = if (first) r else 0.dp, bottomStart = if (last) r else 0.dp, bottomEnd = if (last) r else 0.dp))
        .background(fill)
        .then(if (tint != null) Modifier.background(tint) else Modifier)
        // Over the row, so a row that paints its own fill (a swipeable one) still shows the card's sides and hairline.
        .drawWithContent {
            drawContent()
            val w = 1.dp.toPx()
            val rr = r.toPx()
            val half = w / 2
            val path = Path().apply {
                addRoundRect(
                    RoundRect(
                        left = half, top = if (first) half else -rr * 2, right = size.width - half, bottom = if (last) size.height - half else size.height + rr * 2,
                        topLeftCornerRadius = CornerRadius(rr), topRightCornerRadius = CornerRadius(rr),
                        bottomLeftCornerRadius = CornerRadius(rr), bottomRightCornerRadius = CornerRadius(rr),
                    ),
                )
            }
            drawPath(path, line, style = Stroke(w))
            if (!first) drawLine(line, Offset(16.dp.toPx(), 0f), Offset(size.width - 16.dp.toPx(), 0f), w)
            if (edge != null) drawRect(edge, size = Size(4.dp.toPx(), size.height))
            // Side-by-side bars down the left, one lane each (the calendar's multi-day plans): 4dp wide, 7dp apart.
            lanes.forEachIndexed { i, lane -> if (lane != null) drawRect(lane, topLeft = Offset(i * 7.dp.toPx(), 0f), size = Size(4.dp.toPx(), size.height)) }
        }
        .padding(horizontal = 16.dp)
}

enum class CheckTone { Accent, Missed, Off }

/**
 * The round 3 tick box (6dp corners): hairline when off; filled accent with a white check when on; filled red with "!"
 * when missed; grey with a dash when let off. Same as the web `Check`. Use as a [ListRow] lead.
 */
@Composable
fun Check(on: Boolean, tone: CheckTone = CheckTone.Accent, size: androidx.compose.ui.unit.Dp = 22.dp) {
    val c = MaterialTheme.colorScheme
    // Classic: the current design's diamond in the same place.
    if (!Design.warmLook) {
        val state = when {
            tone == CheckTone.Missed -> app.obey.ui.common.DiamondState.Owed
            tone != CheckTone.Accent -> app.obey.ui.common.DiamondState.Off
            on -> app.obey.ui.common.DiamondState.Done
            else -> app.obey.ui.common.DiamondState.Open
        }
        Box(Modifier.size(size), contentAlignment = Alignment.Center) { app.obey.ui.common.Diamond(state, size = size * 0.6f) }
        return
    }
    val shape = RoundedCornerShape(6.dp)
    val filled = on || tone != CheckTone.Accent
    Box(
        Modifier.size(size).clip(shape)
            .background(
                when {
                    tone == CheckTone.Missed -> c.error
                    tone == CheckTone.Off -> c.surfaceContainerHigh
                    filled -> c.primary
                    else -> Color.Transparent
                },
            )
            .then(if (!filled || tone == CheckTone.Off) Modifier.border(1.5.dp, if (tone == CheckTone.Off) c.outline else c.outline, shape) else Modifier),
        contentAlignment = Alignment.Center,
    ) {
        if (filled) {
            Icon(
                when (tone) {
                    CheckTone.Missed -> Icons.Outlined.PriorityHigh
                    CheckTone.Off -> Icons.Outlined.Remove
                    CheckTone.Accent -> Icons.Outlined.Check
                },
                null,
                Modifier.size(size * 0.75f),
                tint = when (tone) {
                    CheckTone.Missed -> c.onError
                    CheckTone.Off -> c.onSurfaceVariant
                    CheckTone.Accent -> c.onPrimary
                },
            )
        }
    }
}

/**
 * A row: optional lead (icon, avatar, checkbox), a title with a grey line under it, and a trailing part ([RowButton],
 * [RowValue] or nothing). With [onClick] the whole row is tappable and gets a chevron unless [trailing] is given.
 */
@Composable
fun ListRow(
    title: String,
    sub: String? = null,
    lead: (@Composable () -> Unit)? = null,
    trailing: (@Composable RowScope.() -> Unit)? = null,
    onClick: (() -> Unit)? = null,
    label: String? = null,
    dim: Boolean = false,
    chevron: Boolean = false,
    subColor: Color? = null,
    /** A row that ends or removes something ("End the dynamic", "Delete for me"): title in the error colour. */
    danger: Boolean = false,
    /** A one-line row in a list that's already inside another (the calendar's open day, board 056). */
    dense: Boolean = false,
) {
    val c = MaterialTheme.colorScheme
    val bleed = if (onClick != null) LocalRowBleed.current else 0.dp
    Row(
        Modifier.bleed(bleed).fillMaxWidth().heightIn(min = if (dense) 40.dp else 56.dp)
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .then(if (label != null) Modifier.semantics { contentDescription = label } else Modifier)
            .padding(horizontal = bleed)
            .padding(vertical = if (dense) 4.dp else 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        lead?.invoke()
        Column(Modifier.weight(1f)) {
            Text(title, style = KitType.row, color = if (danger) c.error else if (dim) c.outline else c.onSurface, maxLines = 2, overflow = TextOverflow.Ellipsis)
            if (sub != null) Text(sub, style = KitType.rowSub, color = subColor ?: c.outline)
        }
        trailing?.invoke(this)
        if (onClick != null && (chevron || trailing == null)) Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null, Modifier.size(20.dp), tint = c.outline)
    }
}

/** A plain value at the end of a row. */
@Composable
fun RowValue(text: String) = Text(text, style = KitType.rowSub, color = MaterialTheme.colorScheme.outline)

enum class Tone { Done, Missed, Waiting, Muted, Accent }

/** The colour for status words in a row or sub line. */
@Composable
fun toneColor(tone: Tone): Color {
    val c = MaterialTheme.colorScheme
    return when (tone) {
        Tone.Done, Tone.Accent -> c.primary
        Tone.Missed -> c.error
        Tone.Waiting -> c.warn
        Tone.Muted -> c.outline
    }
}

@Composable
fun Status(text: String, tone: Tone = Tone.Muted) = Text(text, style = KitType.rowSub, color = toneColor(tone))

/** Nothing here yet: a quiet icon, a line, and at most one action. */
@Composable
fun EmptyState(icon: ImageVector, title: String, body: String? = null, action: (@Composable () -> Unit)? = null) {
    val c = MaterialTheme.colorScheme
    val shape = MaterialTheme.shapes.large
    Column(
        Modifier.padding(horizontal = PageGutter).fillMaxWidth().clip(shape).border(1.dp, c.outlineVariant, shape).padding(horizontal = 24.dp, vertical = 32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(icon, null, Modifier.size(28.dp), tint = c.outline)
        Text(title, style = KitType.row, color = c.onSurface)
        if (body != null) Text(body, style = KitType.rowSub, color = c.outline)
        action?.invoke()
    }
}

// ---------- Buttons

/** The main action on a row ("Spend", "Give it"): small, filled accent. */
@Composable
fun RowButton(text: String, onClick: () -> Unit, enabled: Boolean = true, label: String? = null) {
    val c = MaterialTheme.colorScheme
    androidx.compose.material3.Button(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.height(36.dp).then(if (label != null) Modifier.semantics { contentDescription = label } else Modifier),
        shape = MaterialTheme.shapes.medium,
        colors = ButtonDefaults.buttonColors(containerColor = c.primary, contentColor = c.onPrimary),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 16.dp),
    ) { Text(text, style = MaterialTheme.typography.labelLarge) }
}

/** A quiet second action ("Adjust", "Excuse"): small, hairline. */
@Composable
fun GhostButton(text: String, onClick: () -> Unit, enabled: Boolean = true, label: String? = null) {
    val c = MaterialTheme.colorScheme
    OutlinedButton(
        onClick = onClick,
        enabled = enabled,
        modifier = Modifier.height(36.dp).then(if (label != null) Modifier.semantics { contentDescription = label } else Modifier),
        shape = MaterialTheme.shapes.medium,
        border = BorderStroke(1.dp, c.outline),
        colors = ButtonDefaults.outlinedButtonColors(contentColor = c.onSurface),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 16.dp),
    ) { Text(text, style = MaterialTheme.typography.labelLarge) }
}

/** A panel's or page's one main action ("Save", "Send"): full width, filled accent (or error for a destructive one). */
@Composable
fun PrimaryButton(text: String, onClick: () -> Unit, enabled: Boolean = true, busy: Boolean = false, danger: Boolean = false) {
    val c = MaterialTheme.colorScheme
    androidx.compose.material3.Button(
        onClick = onClick,
        enabled = enabled && !busy,
        modifier = Modifier.fillMaxWidth().height(48.dp),
        shape = MaterialTheme.shapes.medium,
        colors = ButtonDefaults.buttonColors(containerColor = if (danger) c.error else c.primary, contentColor = if (danger) c.onError else c.onPrimary),
    ) {
        if (busy) CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = c.onPrimary)
        else Text(text, style = MaterialTheme.typography.labelLarge)
    }
}

/** A text-only action under a list or at the bottom of a panel ("History", "Delete reward"). */
@Composable
fun TextAction(text: String, onClick: () -> Unit, danger: Boolean = false) {
    val c = MaterialTheme.colorScheme
    TextButton(onClick = onClick) { Text(text, style = MaterialTheme.typography.labelLarge, color = if (danger) c.error else c.primary) }
}

// ---------- Chips

/** Pick one: chips on a soft track that scrolls sideways. */
@Composable
fun <T> Chips(value: T, options: List<Pair<T, String>>, onChange: (T) -> Unit) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.horizontalScroll(rememberScrollState()).clip(MaterialTheme.shapes.medium).background(c.surfaceContainerHigh).padding(4.dp).selectableGroup(),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        options.forEach { (v, text) ->
            val on = v == value
            Box(
                Modifier.height(36.dp).clip(MaterialTheme.shapes.small)
                    .background(if (on) c.surfaceContainerLowest else Color.Transparent)
                    .selectable(selected = on, role = Role.RadioButton) { onChange(v) }
                    .padding(horizontal = 12.dp),
                contentAlignment = Alignment.Center,
            ) { Text(text, style = MaterialTheme.typography.labelLarge, color = if (on) c.onSurface else c.onSurfaceVariant, maxLines = 1) }
        }
    }
}

/** A setting chip on a form (who, when, points): outlined, filled accent when on; tap opens its panel. */
@Composable
fun ToggleChip(text: String, on: Boolean, onClick: () -> Unit, icon: ImageVector? = null) {
    val c = MaterialTheme.colorScheme
    val shape = MaterialTheme.shapes.medium
    Row(
        Modifier.height(36.dp).clip(shape)
            .then(if (on) Modifier.background(c.primary) else Modifier.border(1.dp, c.outline, shape))
            .toggleable(value = on, role = Role.Checkbox, onValueChange = { onClick() })
            .padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (icon != null) Icon(icon, null, Modifier.size(18.dp), tint = if (on) c.onPrimary else c.onSurface)
        Text(text, style = MaterialTheme.typography.labelLarge, color = if (on) c.onPrimary else c.onSurface)
    }
}

// ---------- Form fields

/** A labelled field: the label above, then the control. */
@Composable
fun Field(label: String, hint: String? = null, content: @Composable () -> Unit) {
    val c = MaterialTheme.colorScheme
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, style = KitType.fieldLabel, color = c.onSurfaceVariant)
        content()
        if (hint != null) Text(hint, style = KitType.meta, color = c.outline)
    }
}

/** A text or number box. Put it in a [Field]. */
@Composable
fun TextInput(
    value: String,
    onValueChange: (String) -> Unit,
    label: String,
    number: Boolean = false,
    lines: Int = 1,
    placeholder: String? = null,
    /** Hides what's typed (sign-in). */
    password: Boolean = false,
    /** An email keyboard. */
    email: Boolean = false,
) {
    val c = MaterialTheme.colorScheme
    val shape = MaterialTheme.shapes.medium
    BasicTextField(
        value = value,
        onValueChange = onValueChange,
        singleLine = lines == 1,
        minLines = lines,
        textStyle = KitType.row.copy(color = c.onSurface),
        cursorBrush = SolidColor(c.primary),
        keyboardOptions = when {
            number -> KeyboardOptions(keyboardType = KeyboardType.Number)
            password -> KeyboardOptions(keyboardType = KeyboardType.Password)
            email -> KeyboardOptions(keyboardType = KeyboardType.Email)
            else -> KeyboardOptions.Default
        },
        visualTransformation = if (password) androidx.compose.ui.text.input.PasswordVisualTransformation() else androidx.compose.ui.text.input.VisualTransformation.None,
        modifier = Modifier.fillMaxWidth().semantics { contentDescription = label },
        decorationBox = { inner ->
            Box(
                Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(shape).background(c.surfaceContainerLowest).border(1.dp, c.outlineVariant, shape).padding(horizontal = 16.dp, vertical = 12.dp),
                contentAlignment = Alignment.CenterStart,
            ) {
                if (value.isEmpty() && placeholder != null) Text(placeholder, style = KitType.row, color = c.outline)
                inner()
            }
        },
    )
}

/**
 * A field that picks from a list or a time: looks like [TextInput], shows [value] with a down arrow, and [onClick] opens
 * a [Panel] of choices or a time picker. Put it in a [Field] for its label. Same as the web `SelectBox`.
 */
@Composable
fun SelectBox(value: String, onClick: () -> Unit, label: String, placeholder: String? = null) {
    val c = MaterialTheme.colorScheme
    val shape = MaterialTheme.shapes.medium
    Row(
        Modifier.fillMaxWidth().heightIn(min = 48.dp).clip(shape).background(c.surfaceContainerLowest).border(1.dp, c.outlineVariant, shape)
            .clickable(role = Role.Button, onClickLabel = label, onClick = onClick).padding(start = 16.dp, end = 12.dp, top = 12.dp, bottom = 12.dp)
            .semantics { contentDescription = "$label: ${value.ifEmpty { placeholder ?: "" }}" },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(value.ifEmpty { placeholder ?: "" }, style = KitType.row, color = if (value.isEmpty()) c.outline else c.onSurface, modifier = Modifier.weight(1f))
        Icon(Icons.Outlined.KeyboardArrowDown, contentDescription = null, tint = c.outline)
    }
}

/** Yes/no settings in one card. Put [SwitchRow]s in it with [RowDivider] between. */
@Composable
fun SwitchRows(content: @Composable ColumnScope.() -> Unit) {
    val c = MaterialTheme.colorScheme
    val shape = MaterialTheme.shapes.large
    Column(Modifier.fillMaxWidth().clip(shape).background(c.surfaceContainerLowest).border(1.dp, c.outlineVariant, shape).padding(horizontal = 16.dp), content = content)
}

@Composable
fun SwitchRow(label: String, checked: Boolean, onChange: (Boolean) -> Unit, sub: String? = null, enabled: Boolean = true) {
    val c = MaterialTheme.colorScheme
    Row(
        Modifier.fillMaxWidth().heightIn(min = 56.dp).toggleable(value = checked, enabled = enabled, role = Role.Switch, onValueChange = onChange).padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Column(Modifier.weight(1f)) {
            Text(label, style = KitType.row, color = if (enabled) c.onSurface else c.outline)
            if (sub != null) Text(sub, style = KitType.rowSub, color = c.outline)
        }
        Switch(checked = checked, onCheckedChange = null, enabled = enabled)
    }
}

// ---------- Panels

/**
 * Whether anything passed here differs from what it was when the form opened: pass everything the form edits (data
 * classes compare by value) and hand the answer to [Panel]'s `dirty`.
 */
@Composable
fun rememberDirty(vararg values: Any?): Boolean {
    val first = remember { values.toList() }
    return values.toList() != first
}

/**
 * The slide-up panel for anything you fill in or pick from (forms, pickers, a task's actions): a title with a close
 * button, the content (scrolls), then [footer] (usually a [PrimaryButton]).
 *
 * A form passes [dirty] (see [rememberDirty]) once anything in it has changed: then a tap outside, a swipe down, Back
 * or the close button asks "Discard changes?" first, so nothing typed is lost by accident (Jake, Jan 1 2027). The
 * form's own Save still calls [onDismiss] straight away.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun Panel(title: String, onDismiss: () -> Unit, footer: (@Composable ColumnScope.() -> Unit)? = null, onBack: (() -> Unit)? = null, dirty: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    val c = MaterialTheme.colorScheme
    val dirtyNow by androidx.compose.runtime.rememberUpdatedState(dirty)
    var asking by remember { mutableStateOf(false) }
    // A swipe down or a tap outside asks the sheet to hide: while something has changed, it stays and asks instead.
    val sheet = rememberModalBottomSheetState(
        skipPartiallyExpanded = true,
        confirmValueChange = { v -> if (v == androidx.compose.material3.SheetValue.Hidden && dirtyNow) { asking = true; false } else true },
    )
    val close = { if (dirtyNow) asking = true else onDismiss() }
    val scope = androidx.compose.runtime.rememberCoroutineScope()
    if (asking) Confirm(
        "Discard changes?",
        "Discard",
        onConfirm = { asking = false; onDismiss() },
        // Back slides the sheet away before it asks (seen on the emulator, Jan 1 2027), so Keep editing brings it back.
        onDismiss = { asking = false; scope.launch { sheet.show() } },
        body = "What you've typed here won't be kept.",
        danger = true,
        cancel = "Keep editing",
    )
    ModalBottomSheet(
        onDismissRequest = close,
        sheetState = sheet,
        containerColor = c.surfaceContainerLowest,
        shape = MaterialTheme.shapes.extraLarge.copy(bottomStart = androidx.compose.foundation.shape.CornerSize(0.dp), bottomEnd = androidx.compose.foundation.shape.CornerSize(0.dp)),
    ) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().imePadding()) {
            Row(Modifier.fillMaxWidth().padding(start = if (onBack != null) 8.dp else PageGutter, end = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                // A step inside the panel (Join or start another, then Join) goes back to the one before.
                if (onBack != null) IconButton(onClick = onBack) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Back") }
                Text(title, style = KitType.panelTitle, color = c.onSurface, modifier = Modifier.weight(1f).semantics { heading() })
                IconButton(onClick = close) { Icon(Icons.Outlined.Close, "Close") }
            }
            Column(
                Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(horizontal = PageGutter).padding(top = 8.dp, bottom = 16.dp),
                verticalArrangement = Arrangement.spacedBy(20.dp),
                content = content,
            )
            if (footer != null) Column(
                Modifier.fillMaxWidth().padding(horizontal = PageGutter).padding(top = 4.dp, bottom = 20.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                content = footer,
            )
        }
    }
}

/** A short yes/no question: a title, one line on what happens, then Cancel and the action. Anything with a field is a [Panel]. */
@Composable
fun Confirm(title: String, action: String, onConfirm: () -> Unit, onDismiss: () -> Unit, body: String? = null, danger: Boolean = false, cancel: String = "Cancel") {
    val c = MaterialTheme.colorScheme
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = c.surfaceContainerLowest,
        shape = MaterialTheme.shapes.extraLarge,
        title = { Text(title, style = KitType.panelTitle) },
        text = body?.let { { Text(it, style = KitType.rowSub, color = c.onSurfaceVariant) } },
        dismissButton = { TextButton(onClick = onDismiss) { Text(cancel, color = c.primary) } },
        confirmButton = {
            androidx.compose.material3.Button(
                onClick = onConfirm,
                shape = MaterialTheme.shapes.medium,
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (danger) c.errorContainer else c.primary,
                    contentColor = if (danger) c.onErrorContainer else c.onPrimary,
                ),
            ) { Text(action) }
        },
    )
}

/**
 * How many columns a row of action tiles gets: up to five share one row, six or more split into even rows (6 as 3 + 3,
 * 7 as 4 + 3, 8 as 4 + 4), so no tile is ever left alone on a row. The web's `tileColumns` is the same rule.
 */
fun tileColumns(n: Int): Int = if (n <= 5) n.coerceAtLeast(1) else (n + 1) / 2

/**
 * A panel's action tiles (board 014): equal tiles in one row, or even rows when there are more than five. When a label
 * wouldn't fit five across (large text, a narrow phone), it splits evenly instead (5 as 3 + 2), never cutting a word.
 */
@Composable
fun TileGrid(labels: List<String>, labelStyle: androidx.compose.ui.text.TextStyle, tile: @Composable (index: Int, modifier: Modifier) -> Unit) {
    val n = labels.size
    if (n == 0) return
    val gap = 6.dp
    androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth()) {
        val measurer = androidx.compose.ui.text.rememberTextMeasurer()
        val density = androidx.compose.ui.platform.LocalDensity.current
        var cols = tileColumns(n)
        if (n in 4..5) {
            val room = with(density) { ((maxWidth - gap * (n - 1)) / n).toPx() } - with(density) { 6.dp.toPx() }
            val widest = labels.maxOf { measurer.measure(it, labelStyle, maxLines = 1, softWrap = false).size.width }
            if (widest > room) cols = (n + 1) / 2
        }
        Column(verticalArrangement = Arrangement.spacedBy(gap)) {
            (0 until n).chunked(cols).forEach { row ->
                Row(horizontalArrangement = Arrangement.spacedBy(gap)) {
                    row.forEach { i -> tile(i, Modifier.weight(1f)) }
                    repeat(cols - row.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
    }
}
