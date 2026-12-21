package eg.moonz.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            val c = if (isSystemInDarkTheme()) DarkColors else LightColors
            CompositionLocalProvider(LocalMoonz provides c) {
                // placeholder screen: replaced by the real shell in step 3
                Box(
                    Modifier.fillMaxSize().background(Brush.linearGradient(listOf(c.bg1, c.bg2))),
                    contentAlignment = Alignment.Center,
                ) {
                    BasicText("Moonz", style = TextStyle(brush = c.acc, fontSize = 48.sp, fontWeight = FontWeight.Bold))
                }
            }
        }
    }
}
