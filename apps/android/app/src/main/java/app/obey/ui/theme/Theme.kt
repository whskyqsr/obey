package app.obey.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import app.obey.R

// "Letters": paper and ink with one accent, oxblood. The same values the web app uses for its default accent
// (apps/web/src/theme/tokens.ts). The wallpaper's dynamic colour is no longer used: paper and ink are the look.
internal val LightColors: ColorScheme = lightColorScheme(
    primary = Color(0xFF8F3A2D),
    onPrimary = Color(0xFFFBF8F3),
    primaryContainer = Color(0xFFE8D8D0),
    onPrimaryContainer = Color(0xFF682F26),
    secondary = Color(0xFF58504A),
    onSecondary = Color(0xFFF5F0E8),
    secondaryContainer = Color(0xFFECE5D9),
    onSecondaryContainer = Color(0xFF1F1B18),
    tertiary = Color(0xFF4F6B4A),
    onTertiary = Color(0xFFFBF8F3),
    tertiaryContainer = Color(0xFFDEDDD2),
    onTertiaryContainer = Color(0xFF3C4B36),
    error = Color(0xFFA3322A),
    onError = Color(0xFFFBF8F3),
    errorContainer = Color(0xFFEAD7CF),
    onErrorContainer = Color(0xFF752A24),
    background = Color(0xFFF5F0E8),
    onBackground = Color(0xFF1F1B18),
    surface = Color(0xFFF5F0E8),
    onSurface = Color(0xFF1F1B18),
    surfaceVariant = Color(0xFFECE5D9),
    onSurfaceVariant = Color(0xFF58504A),
    outline = Color(0xFF8A8076),
    outlineVariant = Color(0xFFE0D7CA),
    inverseSurface = Color(0xFF1F1B18),
    inverseOnSurface = Color(0xFFF5F0E8),
    inversePrimary = Color(0xFFD27A66),
    scrim = Color(0xFF000000),
    surfaceTint = Color(0xFFF5F0E8),
    surfaceBright = Color(0xFFFBF8F3),
    surfaceDim = Color(0xFFEFE9E0),
    surfaceContainerLowest = Color(0xFFFBF8F3),
    surfaceContainerLow = Color(0xFFF8F4EE),
    surfaceContainer = Color(0xFFF2ECE3),
    surfaceContainerHigh = Color(0xFFECE5D9),
    surfaceContainerHighest = Color(0xFFE4DDD1),
)

internal val DarkColors: ColorScheme = darkColorScheme(
    primary = Color(0xFFD27A66),
    onPrimary = Color(0xFF17130F),
    primaryContainer = Color(0xFF3C2820),
    onPrimaryContainer = Color(0xFFE0AD9D),
    secondary = Color(0xFFC4B9AC),
    onSecondary = Color(0xFF17130F),
    secondaryContainer = Color(0xFF221D18),
    onSecondaryContainer = Color(0xFFF2EBE1),
    tertiary = Color(0xFF9DB894),
    onTertiary = Color(0xFF17130F),
    tertiaryContainer = Color(0xFF32342A),
    onTertiaryContainer = Color(0xFFC3CFB7),
    error = Color(0xFFEF8E7A),
    onError = Color(0xFF17130F),
    errorContainer = Color(0xFF422C24),
    onErrorContainer = Color(0xFFF0B8A8),
    background = Color(0xFF17130F),
    onBackground = Color(0xFFF2EBE1),
    surface = Color(0xFF17130F),
    onSurface = Color(0xFFF2EBE1),
    surfaceVariant = Color(0xFF221D18),
    onSurfaceVariant = Color(0xFFC4B9AC),
    outline = Color(0xFF8A7F74),
    outlineVariant = Color(0xFF2F2822),
    inverseSurface = Color(0xFFF2EBE1),
    inverseOnSurface = Color(0xFF17130F),
    inversePrimary = Color(0xFF8F3A2D),
    scrim = Color(0xFF000000),
    surfaceTint = Color(0xFF17130F),
    surfaceBright = Color(0xFF2A241E),
    surfaceDim = Color(0xFF110E0B),
    surfaceContainerLowest = Color(0xFF110E0B),
    surfaceContainerLow = Color(0xFF1B1712),
    surfaceContainer = Color(0xFF1E1914),
    surfaceContainerHigh = Color(0xFF221D18),
    surfaceContainerHighest = Color(0xFF2E2924),
)

/** Controls and small text. */
val Geist = FontFamily(
    Font(R.font.geist_regular, FontWeight.Normal),
    Font(R.font.geist_medium, FontWeight.Medium),
    Font(R.font.geist_semibold, FontWeight.SemiBold),
    Font(R.font.geist_semibold, FontWeight.Bold),
)

/** Human words: headings, the partner's words, journal text. */
val InstrumentSerif = FontFamily(
    Font(R.font.instrument_serif, FontWeight.Normal),
    Font(R.font.instrument_serif_italic, FontWeight.Normal, FontStyle.Italic),
)

private val base = Typography()

private fun TextStyle.serif(size: Int, line: Int) =
    copy(fontFamily = InstrumentSerif, fontWeight = FontWeight.Normal, fontSize = size.sp, lineHeight = line.sp, letterSpacing = (-0.01).em)

private fun TextStyle.sans() = copy(fontFamily = Geist)

/** Large type is set in the serif, everything from titleMedium down in Geist. */
val LettersTypography = Typography(
    displayLarge = base.displayLarge.serif(57, 60),
    displayMedium = base.displayMedium.serif(45, 48),
    displaySmall = base.displaySmall.serif(38, 42),
    headlineLarge = base.headlineLarge.serif(34, 38),
    headlineMedium = base.headlineMedium.serif(30, 34),
    headlineSmall = base.headlineSmall.serif(26, 30),
    titleLarge = base.titleLarge.serif(24, 28),
    titleMedium = base.titleMedium.sans(),
    titleSmall = base.titleSmall.sans(),
    bodyLarge = base.bodyLarge.sans(),
    bodyMedium = base.bodyMedium.sans(),
    bodySmall = base.bodySmall.sans(),
    labelLarge = base.labelLarge.sans(),
    labelMedium = base.labelMedium.sans(),
    labelSmall = base.labelSmall.sans(),
)

/** Small, quiet corners. */
val LettersShapes = Shapes(
    extraSmall = RoundedCornerShape(3.dp),
    small = RoundedCornerShape(6.dp),
    medium = RoundedCornerShape(10.dp),
    large = RoundedCornerShape(12.dp),
    extraLarge = RoundedCornerShape(16.dp),
)

// Round 3 ("Warm"): cream paper, white-ish cards, plum. Matches warmTokens in apps/web/src/theme/tokens.ts.
// surfaceContainerLowest is the card colour.
internal val WarmLightColors: ColorScheme = lightColorScheme(
    primary = Color(0xFF7A3B5E),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFEFE5E6),
    onPrimaryContainer = Color(0xFF5E2F48),
    secondary = Color(0xFF4D433D),
    onSecondary = Color(0xFFF6F1EA),
    secondaryContainer = Color(0xFFEFE7DD),
    onSecondaryContainer = Color(0xFF2A2320),
    tertiary = Color(0xFF4F7A5A),
    onTertiary = Color(0xFFFFFFFF),
    tertiaryContainer = Color(0xFFE4ECE4),
    onTertiaryContainer = Color(0xFF3F5C45),
    error = Color(0xFFB5443B),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFFF5E2DF),
    onErrorContainer = Color(0xFF85372F),
    background = Color(0xFFF6F1EA),
    onBackground = Color(0xFF2A2320),
    surface = Color(0xFFF6F1EA),
    onSurface = Color(0xFF2A2320),
    surfaceVariant = Color(0xFFEFE7DD),
    onSurfaceVariant = Color(0xFF4D433D),
    outline = Color(0xFF8A7E75),
    outlineVariant = Color(0xFFE8DFD4),
    inverseSurface = Color(0xFF2A2320),
    inverseOnSurface = Color(0xFFFFFCF8),
    inversePrimary = Color(0xFFD79AB8),
    scrim = Color(0xFF000000),
    surfaceTint = Color(0xFFF6F1EA),
    surfaceBright = Color(0xFFFFFCF8),
    surfaceDim = Color(0xFFF1EADF),
    surfaceContainerLowest = Color(0xFFFFFCF8),
    surfaceContainerLow = Color(0xFFFBF7F1),
    surfaceContainer = Color(0xFFF3ECE4),
    surfaceContainerHigh = Color(0xFFEFE7DD),
    surfaceContainerHighest = Color(0xFFE5DDD3),
)

internal val WarmDarkColors: ColorScheme = darkColorScheme(
    primary = Color(0xFFD79AB8),
    onPrimary = Color(0xFF2A1420),
    primaryContainer = Color(0xFF45353A),
    onPrimaryContainer = Color(0xFFE3B9CB),
    secondary = Color(0xFFD5CABF),
    onSecondary = Color(0xFF1E1A18),
    secondaryContainer = Color(0xFF342C27),
    onSecondaryContainer = Color(0xFFF3ECE4),
    tertiary = Color(0xFF9DC0A5),
    onTertiary = Color(0xFF1E1A18),
    tertiaryContainer = Color(0xFF22302A),
    onTertiaryContainer = Color(0xFFC1D6C5),
    error = Color(0xFFE58E83),
    onError = Color(0xFF1E1A18),
    errorContainer = Color(0xFF3A2220),
    onErrorContainer = Color(0xFFEFB4AB),
    background = Color(0xFF1E1A18),
    onBackground = Color(0xFFF3ECE4),
    surface = Color(0xFF1E1A18),
    onSurface = Color(0xFFF3ECE4),
    surfaceVariant = Color(0xFF342C27),
    onSurfaceVariant = Color(0xFFD5CABF),
    outline = Color(0xFF9C9087),
    outlineVariant = Color(0xFF3A322C),
    inverseSurface = Color(0xFFF3ECE4),
    inverseOnSurface = Color(0xFF29231F),
    inversePrimary = Color(0xFF7A3B5E),
    scrim = Color(0xFF000000),
    surfaceTint = Color(0xFF1E1A18),
    surfaceBright = Color(0xFF29231F),
    surfaceDim = Color(0xFF171412),
    surfaceContainerLowest = Color(0xFF29231F),
    surfaceContainerLow = Color(0xFF241F1C),
    surfaceContainer = Color(0xFF2E2723),
    surfaceContainerHigh = Color(0xFF342C27),
    surfaceContainerHighest = Color(0xFF3D3530),
)

/** Round 3's plan colours: the Dominant's blue, then the submissive's (the accent), and gold for plans for both. */
val WarmPlanDom = Color(0xFF3F5F8F)
val WarmPlanDomDark = Color(0xFF8FA9D6)
val WarmPlanBoth = Color(0xFF9A7B4F)
val WarmPlanBothDark = Color(0xFFC9AD84)
/** Round 3 gold: the points star and consequence bolts. */
val WarmGold = Color(0xFFA8762A)

/** Round 3 headings and numbers. */
val Bricolage = FontFamily(
    Font(R.font.bricolage_grotesque_semibold, FontWeight.SemiBold),
    Font(R.font.bricolage_grotesque_bold, FontWeight.Bold),
)

/** Round 3 text and controls. */
val Onest = FontFamily(
    Font(R.font.onest_regular, FontWeight.Normal),
    Font(R.font.onest_medium, FontWeight.Medium),
    Font(R.font.onest_semibold, FontWeight.SemiBold),
    Font(R.font.onest_semibold, FontWeight.Bold),
)

private fun TextStyle.display(size: Int, line: Int) =
    copy(fontFamily = Bricolage, fontWeight = FontWeight.SemiBold, fontSize = size.sp, lineHeight = line.sp, letterSpacing = (-0.02).em)

private fun TextStyle.onest() = copy(fontFamily = Onest, letterSpacing = (-0.005).em)

/** Bricolage Grotesque for titles (32sp page titles), Onest for everything from titleMedium down. */
val WarmTypography = Typography(
    displayLarge = base.displayLarge.display(57, 60),
    displayMedium = base.displayMedium.display(45, 48),
    displaySmall = base.displaySmall.display(36, 40),
    headlineLarge = base.headlineLarge.display(32, 36),
    headlineMedium = base.headlineMedium.display(28, 32),
    headlineSmall = base.headlineSmall.display(24, 28),
    titleLarge = base.titleLarge.display(20, 25),
    titleMedium = base.titleMedium.onest(),
    titleSmall = base.titleSmall.onest(),
    bodyLarge = base.bodyLarge.onest().copy(fontSize = 15.sp, lineHeight = 21.sp),
    bodyMedium = base.bodyMedium.onest(),
    bodySmall = base.bodySmall.onest(),
    labelLarge = base.labelLarge.onest().copy(fontWeight = FontWeight.SemiBold),
    labelMedium = base.labelMedium.onest(),
    labelSmall = base.labelSmall.onest(),
)

/** 12dp controls, 14dp cards, 22dp sheets. */
val WarmShapes = Shapes(
    extraSmall = RoundedCornerShape(6.dp),
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(12.dp),
    large = RoundedCornerShape(14.dp),
    extraLarge = RoundedCornerShape(22.dp),
)

@Composable
fun ObeyTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    if (Design.warmLook) {
        MaterialTheme(colorScheme = if (darkTheme) WarmDarkColors else WarmLightColors, typography = WarmTypography, shapes = WarmShapes, content = content)
    } else {
        MaterialTheme(colorScheme = if (darkTheme) DarkColors else LightColors, typography = LettersTypography, shapes = LettersShapes, content = content)
    }
}
