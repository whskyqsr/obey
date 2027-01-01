package app.obey.ui.theme

import android.app.Activity
import android.content.Context

/**
 * Round 3 (Dec 2026) is the app's design: [warm] is always true since the switch-over, and stays only so the pages
 * that branched on it keep compiling until the old layouts are deleted. What people still choose is the look around
 * those pages, Warm or Classic ([warmLook]). Read once at launch (a plain SharedPreferences read, so the first frame is
 * already right); switching recreates the activity.
 */
object Design {
    private const val PREFS = "design"

    private const val LOOK = "classic"

    /** True while the round 3 redesign is switched on: its page layouts, whichever look they wear. */
    val warm: Boolean = true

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
        warmLook = !prefs.getBoolean(LOOK, false)
    }

    /** Warm or Classic, for round 3 pages. */
    fun setClassic(activity: Activity, on: Boolean) {
        activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(LOOK, on).apply()
        load(activity)
        app.obey.widget.Widgets.refresh(activity)
        activity.recreate()
    }

}
