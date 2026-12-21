package app.obey.push

import kotlinx.coroutines.flow.MutableStateFlow

/** Where a tapped notification asks the app to go, picked up once the main screen is showing. */
object PendingNav {
    const val EXTRA = "app.obey.open"
    /** The "I'm home" app shortcut: Today, then the curfew's I'm home. */
    const val HOME = "home"
    /** Followed by a push's link (see [PushLink]). */
    const val LINK = "link:"

    val target = MutableStateFlow<String?>(null)
}
