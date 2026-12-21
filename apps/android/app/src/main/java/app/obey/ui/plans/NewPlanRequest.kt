package app.obey.ui.plans

import java.time.LocalDate
import kotlinx.coroutines.flow.MutableStateFlow

/** Set by the + menu's "Plan": the Week page opens a new plan when it sees it, then clears it. */
object NewPlanRequest {
    val pending = MutableStateFlow(false)

    /** A tapped notification about a plan: the Week page goes to [day] and opens the plan once it's loaded. */
    data class Open(val planId: String, val day: LocalDate?)

    val open = MutableStateFlow<Open?>(null)
}
