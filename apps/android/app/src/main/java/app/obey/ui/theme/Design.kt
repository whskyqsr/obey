package app.obey.ui.theme

import android.app.Activity
import android.content.Context

/**
 * Which look the app wears: Letters (live) or the round 3 redesign ("Warm"), which is built screen by screen behind this
 * switch so nobody sees a half-finished mix. Read once at launch (a plain SharedPreferences read, so the first frame is
 * already right); switching recreates the activity. Settings > App shows the switch after seven taps on the version line.
 */
object Design {
    private const val PREFS = "design"
    private const val KEY = "warm"

    /** True while the round 3 redesign is switched on. */
    var warm: Boolean = false
        private set

    fun load(context: Context) {
        warm = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY, false)
    }

    fun set(activity: Activity, on: Boolean) {
        activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY, on).apply()
        warm = on
        // The widgets wear the same look (board 120).
        app.obey.widget.Widgets.refresh(activity)
        activity.recreate()
    }
}
