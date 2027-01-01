package app.obey.ui.settings

private data class NotifyType(val key: String, val label: String, val help: String, val needsPoints: Boolean = false)

private val TYPES = listOf(
    NotifyType("reminders", "Reminders", "Before a task is due"),
    NotifyType("completions", "Done and reviewed", "When a task is completed, sent for review, approved or sent back"),
    NotifyType("missed", "Missed tasks", "When a deadline passes"),
    NotifyType("requests", "More time", "Requests for more time, the answers, and moved deadlines"),
    NotifyType("comments", "Comments", "On a task or journal entry"),
    NotifyType("assigned", "New tasks and consequences", "Tasks given to you, history corrections, logged broken rules, and changes to rules and protocols"),
    NotifyType("plans", "Plans", "When a partner adds or changes a calendar plan"),
    NotifyType("rewards", "Rewards", "When a reward is redeemed", needsPoints = true),
)

/** The kinds that apply, as key and label. */
fun notifyTypes(points: Boolean): List<Pair<String, String>> = TYPES.filter { !it.needsPoints || points }.map { it.key to it.label }

/** How many kinds of notification are on, of those that apply: "7 of 8". */
fun notifyCount(muted: List<String>, points: Boolean): Pair<Int, Int> {
    val types = TYPES.filter { !it.needsPoints || points }
    return types.count { it.key !in muted } to types.size
}

