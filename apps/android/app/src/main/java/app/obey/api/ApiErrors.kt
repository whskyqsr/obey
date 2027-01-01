package app.obey.api

import java.io.IOException
import kotlinx.serialization.json.Json
import retrofit2.HttpException

private val errorJson = Json { ignoreUnknownKeys = true }

/** A short, human message for a failed API call. */
fun Throwable.userMessage(): String = when (this) {
    is HttpException -> {
        val body = runCatching { response()?.errorBody()?.string() }.getOrNull()
        val parsed = body?.let { runCatching { errorJson.decodeFromString(ApiError.serializer(), it) }.getOrNull() }
        when {
            code() == 401 -> "You're signed out. Sign in again."
            parsed != null -> plainError(parsed.error, code())
            code() == 403 -> "You don't have permission to do that."
            else -> plainError("", code())
        }
    }
    is IOException -> "Can't reach Fealty. Check your connection and try again."
    // A reply the app couldn't read says nothing useful to a person; our own checks (error("...")) already read as sentences.
    is kotlinx.serialization.SerializationException -> "Something went wrong. Try again."
    else -> message?.takeIf { it.firstOrNull()?.isUpperCase() == true }?.let { if (it.last() in ".!?") it else "$it." } ?: "Something went wrong. Try again."
}

private val TASK_STATE = mapOf(
    "cancelled" to "That task was already skipped.",
    "excused" to "That task was already excused.",
    "completed" to "That task is already done.",
    "submitted" to "That task is already waiting for approval.",
    "missed" to "That task was already missed.",
)

/**
 * The server's refusals are short lowercase phrases ("pick a time in the future"); this turns them into a sentence and
 * swaps the few that only make sense to a developer for plain ones (Jake, Jan 1 2027). Web's plainError does the same.
 */
fun plainError(text: String, status: Int = 400): String {
    val t = text.trim()
    if (status >= 500 || t.isEmpty()) return "Something went wrong on our side. Try again."
    Regex("^(?:occurrence|task) is (\\w+)$").find(t)?.let { return TASK_STATE[it.groupValues[1]] ?: "That task has already changed. Refresh and try again." }
    if (Regex("^request is \\w+$").matches(t)) return "That request was already answered."
    if (Regex("^(not found|.* not found|some tasks were not found)$", RegexOption.IGNORE_CASE).matches(t)) return "That's no longer there. Refresh and try again."
    if (Regex("^invalid\\b.*|^each task once$|.*must be unique$|^range must be.*").matches(t)) return "Something went wrong. Try again."
    val words = t.replace(Regex("\\brelationship\\b"), "dynamic").replace(Regex("\\boccurrences\\b"), "tasks").replace(Regex("\\boccurrence\\b"), "task")
    val first = words.replaceFirstChar { it.uppercaseChar() }
    return if (first.last() in ".!?") first else "$first."
}
