package app.obey.ui.scenes

import android.graphics.BitmapFactory
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import app.obey.api.ObeyApi
import app.obey.api.Scene
import app.obey.data.Session
import app.obey.ui.common.Avatar
import app.obey.ui.common.formatDateTime
import app.obey.ui.common.moodLabel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** "Wed 22 Oct, 21:00", in the viewer's time. */
internal fun whenOf(s: Scene): String = formatDateTime(s.occurredAt)

/** "Sam", "Sam and Alex". */
internal fun andList(names: List<String>): String = names.joinToString(" and ")

/** Members' pictures for the scene screens, fetched once each. */
internal class AvatarLoader(private val api: ObeyApi) {
    private val cache = mutableMapOf<String, ImageBitmap>()

    suspend fun load(userId: String, version: String): ImageBitmap? {
        val key = "$userId@$version"
        cache[key]?.let { return it }
        return runCatching {
            withContext(Dispatchers.IO) {
                val bytes = api.avatar(userId, version).bytes()
                BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap()
            }
        }.getOrNull()?.also { cache[key] = it }
    }
}

/** Someone in the dynamic as a small avatar. */
@Composable
internal fun Person(userId: String, session: Session, avatars: AvatarLoader, size: Dp = 24.dp) {
    val m = session.relationship?.members?.firstOrNull { it.userId == userId }
    Avatar(userId, m?.displayName ?: session.nameOf(userId), m?.avatarVersion, avatars::load, size = size)
}

/** "feeling good". */
internal fun feeling(mood: Int): String = "feeling ${moodLabel(mood).lowercase()}"

/** Capitalised, as aftercare reads in a pill. */
internal fun cap(t: String) = t.replaceFirstChar { it.uppercase() }

