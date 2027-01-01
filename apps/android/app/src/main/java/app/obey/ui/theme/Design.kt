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

    private const val LOOK = "classic"

    /** True while the round 3 redesign is switched on: its page layouts, whichever look they wear. */
    var warm: Boolean = false
        private set

    /**
     * Round 3 pages in round 3's own look (colours, fonts, checkboxes, tab bar). False in Classic, the per-person choice
     * in Settings that keeps the current design's colours, fonts, diamonds and Today / Week / Us navigation around the
     * new pages (Jake, Dec 31), and false with the preview off. Pages never ask: layouts follow [warm], style this.
     */
    var warmLook: Boolean = false
        private set

    /** True in Classic. */
    val classic: Boolean get() = warm && !warmLook

    fun load(context: Context) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        warm = prefs.getBoolean(KEY, false)
        warmLook = warm && !prefs.getBoolean(LOOK, false)
    }

    /** Warm or Classic, for round 3 pages. */
    fun setClassic(activity: Activity, on: Boolean) {
        activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(LOOK, on).apply()
        load(activity)
        app.obey.widget.Widgets.refresh(activity)
        activity.recreate()
    }

    fun set(activity: Activity, on: Boolean) {
        activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY, on).apply()
        load(activity)
        // The widgets wear the same look (board 120).
        app.obey.widget.Widgets.refresh(activity)
        activity.recreate()
    }
}
