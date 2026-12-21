package eg.moonz.app

import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color

/** Same design tokens as :root in web/index.html. */
data class MoonzColors(
    val rose: Color, val gold: Color, val gold2: Color, val g: Color, val g2: Color,
    val bg: Color, val bg1: Color, val bg2: Color,
    val card: Color, val tx: Color, val mut: Color, val bd: Color,
) {
    val acc: Brush get() = Brush.linearGradient(listOf(g, g2))
}

val LightColors = MoonzColors(
    rose = Color(0xFFF28FAE), gold = Color(0xFFC9A063), gold2 = Color(0xFFECD29C),
    g = Color(0xFFEE86A8), g2 = Color(0xFFE9C486),
    bg = Color(0xFFFDEEF3), bg1 = Color(0xFFFFF3F6), bg2 = Color(0xFFFFF9EF),
    card = Color(0xFFFFFFFF), tx = Color(0xFF4B2C3B), mut = Color(0xFFA07C8B), bd = Color(0xFFF3D9E1),
)

val DarkColors = MoonzColors(
    rose = Color(0xFFE98BB1), gold = Color(0xFFE8CB92), gold2 = Color(0xFFC9A063),
    g = Color(0xFFE98BB1), g2 = Color(0xFFC9A063),
    bg = Color(0xFF1B1124), bg1 = Color(0xFF150D1C), bg2 = Color(0xFF26152F),
    card = Color(0xFF2A1B36), tx = Color(0xFFFDEFF4), mut = Color(0xFFB79AA9), bd = Color(0xFF3D2A4A),
)

val LocalMoonz = staticCompositionLocalOf { LightColors }
