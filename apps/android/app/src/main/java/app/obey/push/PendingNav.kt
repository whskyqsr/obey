package app.obey.push

import kotlinx.coroutines.flow.MutableStateFlow

/** Where a tapped notification asks the app to go, picked up once the main screen is showing. */
object PendingNav {
    const val EXTRA = "app.obey.open"
    /** The "I'm home" app shortcut: Today, then the curfew's I'm home. */
    const val HOME = "home"
    /** The Quick widget's Safe call: opens the Safe call sheet, which asks before anything is sent. */
    const val SAFE_CALL = "safe-call"
    /** Followed by a push's link (see [PushLink]). */
    const val LINK = "link:"

    val target = MutableStateFlow<String?>(null)
}
