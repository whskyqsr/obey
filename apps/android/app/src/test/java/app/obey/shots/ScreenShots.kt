package app.obey.shots

import android.app.Application
import android.content.Context
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.swipeDown
import androidx.compose.ui.test.swipeUp
import androidx.test.core.app.ActivityScenario
import androidx.test.core.app.ApplicationProvider
import app.obey.MainActivity
import app.obey.data.SettingsStore
import app.obey.push.PendingNav
import app.obey.ui.theme.Design
import com.github.takahirom.roborazzi.ExperimentalRoborazziApi
import com.github.takahirom.roborazzi.captureScreenRoboImage
import java.io.File
import kotlinx.coroutines.runBlocking
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.ParameterizedRobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

/**
 * Draws the real app, screen by screen, on the JVM (Robolectric), talking to a local dev API. Each `user` block of the
 * plan is one test, so each starts with a fresh app. Plan language and how to run it: shots/README.md. Only runs when
 * Gradle is given -Pfealty.shots=<plan>; a plain `./gradlew test` skips it.
 */
@RunWith(ParameterizedRobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
// A Pixel 6: 1080 x 2400 at 420 dpi.
@Config(sdk = [34], qualifiers = "w411dp-h914dp-normal-long-notround-any-420dpi-keyshidden-nonav")
class ScreenShots(private val name: String, private val steps: List<String>) {
    @get:Rule val compose = createEmptyComposeRule()

    private lateinit var scenario: ActivityScenario<MainActivity>
    private val out = File(System.getProperty("fealty.shots.out") ?: "build/shots")

    @OptIn(ExperimentalRoborazziApi::class)
    @Test
    fun run() {
        assumeTrue("No plan: run with -Pfealty.shots=shots/plan.txt", steps.isNotEmpty())
        val (who, look) = steps.first().removePrefix("user ").split(" ").let { it[0] to it.getOrNull(1) }
        val app = ApplicationProvider.getApplicationContext<Application>()
        val classic = look == "classic"
        app.getSharedPreferences("design", Context.MODE_PRIVATE).edit().putBoolean("classic", classic).commit()
        Design.load(app)
        PendingNav.target.value = null
        runBlocking { SettingsStore(app).setDevUserId(USERS[who] ?: error("Unknown user $who (dom or sub)")) }
        scenario = ActivityScenario.launch(MainActivity::class.java)
        settle(4000)
        for (line in steps.drop(1)) {
            val (cmd, arg) = line.substringBefore(' ') to line.substringAfter(' ', "")
            println("> $line")
            // A step that can't find its text ends this block only: the screens already saved stay, the rest of the
            // plan still runs, and the miss is named in the log and in missed.txt, so one typo doesn't fail the run.
            try { step(cmd, arg, line) } catch (e: StepMissed) {
                val note = "MISSED in block \"${steps.first()}\" at \"$line\": ${e.message}"
                println(note)
                out.mkdirs()
                File(out, "missed.txt").appendText(note + "\n")
                break
            }
        }
        scenario.close()
    }

    private class StepMissed(message: String) : Exception(message)

    @OptIn(ExperimentalRoborazziApi::class)
    private fun step(cmd: String, arg: String, line: String) {
            when (cmd) {
                "tap" -> tap(hasText(arg) or hasContentDescription(arg), arg)
                "tapc" -> tap(hasText(arg, substring = true) or hasContentDescription(arg, substring = true), arg)
                "tapl" -> tap(hasText(arg) or hasContentDescription(arg), arg, last = true)
                "type" -> {
                    // Types into the first text field on screen, for steps that need a changed form.
                    val field = androidx.compose.ui.test.hasSetTextAction()
                    if (compose.onAllNodes(field).fetchSemanticsNodes().isEmpty()) throw StepMissed("no text field for \"$arg\"")
                    compose.onAllNodes(field)[0].performTextInput(arg)
                    settle()
                }
                "back" -> { scenario.onActivity { it.onBackPressedDispatcher.onBackPressed() }; settle() }
                "scroll" -> scroll(up = false)
                "scrollup" -> scroll(up = true)
                "wait" -> settle((arg.toDouble() * 1000).toLong())
                "shot" -> {
                    settle()
                    out.mkdirs()
                    captureScreenRoboImage(File(out, "$arg.png"))
                    println("saved $arg.png")
                }
                else -> error("Unknown step: $line")
            }
    }

    /** Lets network replies land and the screen redraw. The API is real, so this waits in real time. */
    private fun settle(ms: Long = 1500) {
        val end = System.currentTimeMillis() + ms
        while (System.currentTimeMillis() < end) {
            Thread.sleep(50)
            compose.waitForIdle()
        }
    }

    private fun tap(matcher: SemanticsMatcher, text: String, last: Boolean = false) {
        val end = System.currentTimeMillis() + 10_000
        while (true) {
            val nodes = compose.onAllNodes(matcher).fetchSemanticsNodes()
            if (nodes.isNotEmpty()) {
                compose.onAllNodes(matcher)[if (last) nodes.lastIndex else 0].performClick()
                settle()
                return
            }
            if (System.currentTimeMillis() > end) break
            settle(250)
        }
        val seen = compose.onAllNodes(SemanticsMatcher("any") { true }).fetchSemanticsNodes()
            .flatMap { n -> n.config.getOrElseNullable(androidx.compose.ui.semantics.SemanticsProperties.Text) { null }.orEmpty().map { it.text } }
            .distinct().take(60)
        throw StepMissed("not found: \"$text\". On screen: $seen")
    }

    /** One screen's worth, on the biggest scrolling area. */
    private fun scroll(up: Boolean) {
        val nodes = compose.onAllNodes(hasScrollAction()).fetchSemanticsNodes()
        if (nodes.isEmpty()) return
        val biggest = nodes.indices.maxBy { nodes[it].boundsInRoot.area() }
        compose.onAllNodes(hasScrollAction())[biggest].performTouchInput { if (up) swipeDown() else swipeUp() }
        settle()
    }

    private fun Rect.area() = width * height

    companion object {
        private val USERS = mapOf("dom" to "11111111-1111-4111-8111-111111111111", "sub" to "22222222-2222-4222-8222-222222222222")

        @JvmStatic
        @ParameterizedRobolectricTestRunner.Parameters(name = "{0}")
        fun plan(): List<Array<Any>> {
            val path = System.getProperty("fealty.shots.plan") ?: return listOf(arrayOf("no plan", emptyList<String>()))
            val blocks = mutableListOf<MutableList<String>>()
            File(path).readLines().map { it.trim() }.filter { it.isNotEmpty() && !it.startsWith("#") }.forEach { line ->
                if (line.startsWith("user ")) blocks += mutableListOf(line)
                else blocks.lastOrNull()?.add(line) ?: error("The plan must start with a user line: $line")
            }
            return blocks.mapIndexed { i, b -> arrayOf<Any>("%02d %s".format(i + 1, b.first().removePrefix("user ")), b) }
        }
    }
}
