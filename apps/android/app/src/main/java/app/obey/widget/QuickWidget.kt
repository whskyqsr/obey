package app.obey.widget

import android.content.Context
import android.content.Intent
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.action.Action
import androidx.glance.action.actionParametersOf
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.unit.ColorProvider
import app.obey.MainActivity
import app.obey.R
import app.obey.api.OccurrenceStatus
import app.obey.api.Role
import app.obey.push.PendingNav

/**
 * Quick (4x1, round 3 board 120): "Done next" ticks off the next task that one tap can finish, and "Safe call" opens
 * the app's Safe call sheet. It never sends one from the home screen: a stray tap there mustn't call it. Words follow
 * the widget rules: no task names here at all, and "Safe call" only with names on (never with app lock), else the hand.
 */
class QuickWidget : GlanceAppWidget() {
    override val sizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val first = Widgets.load(context)
        provideContent {
            val model = rememberModel(context, first, countdown = false)
            WidgetTheme { QuickContent(context, model) }
        }
    }
}

class QuickWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = QuickWidget()
}

@Composable
private fun QuickContent(context: Context, m: WidgetModel) {
    val c = GlanceTheme.colors
    WidgetCard {
        Label("Quick", 13.sp, c.onSurfaceVariant, FontWeight.Medium)
        Spacer(GlanceModifier.height(8.dp))
        val s = m.session
        when {
            !m.signedIn -> Label("Open the app to sign in", 13.sp, c.onSurfaceVariant, lines = 2)
            s?.relationship == null -> Label("Open the app to get started", 13.sp, c.onSurfaceVariant, lines = 2)
            else -> Row(verticalAlignment = Alignment.CenterVertically) {
                val next = m.mine.firstOrNull { it.status == OccurrenceStatus.Pending && it.tickable() }
                if (next != null && m.tick) {
                    Pill("Done next", R.drawable.ic_widget_done, c.primary, c.onPrimary, actionRunCallback<TickAction>(actionParametersOf(OccurrenceKey to next.id)))
                    Spacer(GlanceModifier.width(8.dp))
                }
                val rel = s.relationship
                val swapped = rel.roleSwap?.status == "active"
                val canCall = s.myRole != null && (s.myRole != Role.Dominant || swapped) && !rel.ended && !s.solo
                if (canCall) {
                    val open = Intent(context, MainActivity::class.java)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)
                        .putExtra(PendingNav.EXTRA, PendingNav.SAFE_CALL)
                    Pill(if (m.names) "Safe call" else null, R.drawable.ic_widget_safe_call, c.error, c.onError, actionStartActivity(open))
                }
                if (next == null && !canCall) Label("Nothing to tap right now", 13.sp, c.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun Pill(text: String?, icon: Int, fill: ColorProvider, ink: ColorProvider, onClick: Action) {
    Row(
        GlanceModifier.cornerRadius(12.dp).background(fill).clickable(onClick).padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Glyph(icon, ink, 18.dp)
        if (text != null) {
            Spacer(GlanceModifier.width(6.dp))
            Label(text, 14.sp, ink, FontWeight.Medium)
        }
    }
}
