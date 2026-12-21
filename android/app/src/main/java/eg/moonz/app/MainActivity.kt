package eg.moonz.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.MediaStore
import android.webkit.*
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject
import java.io.File

const val HOST = "appdamdeveloper.github.io"
const val PATH = "/moonz.eg/"
const val HOME = "https://$HOST$PATH"

class MainActivity : ComponentActivity() {
    companion object {
        /** the visible activity, so a push can go to the page instead of the notification bar */
        @Volatile var visible: MainActivity? = null
    }

    private lateinit var web: WebView
    private lateinit var root: FrameLayout

    private var fileCb: ValueCallback<Array<Uri>>? = null
    private var photo: Uri? = null
    private var micReq: PermissionRequest? = null
    private var geo: Pair<String, GeolocationPermissions.Callback>? = null

    private val pickFile = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { r ->
        var uris = WebChromeClient.FileChooserParams.parseResult(r.resultCode, r.data)
        val shot = photo
        if (uris == null && r.resultCode == RESULT_OK && shot != null) uris = arrayOf(shot)
        fileCb?.onReceiveValue(uris)
        fileCb = null
    }
    private val askMic = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        micReq?.let { if (ok) it.grant(arrayOf(PermissionRequest.RESOURCE_AUDIO_CAPTURE)) else it.deny() }
        micReq = null
    }
    private val askGeo = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { res ->
        geo?.let { (origin, cb) -> cb.invoke(origin, res.values.any { it }, false) }
        geo = null
    }
    private val askNotify = registerForActivityResult(ActivityResultContracts.RequestPermission()) { ok ->
        js("window.moonzPerm && window.moonzPerm('${if (ok) "granted" else "denied"}')")
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        PushService.channel(this)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        web = WebView(this)
        root = FrameLayout(this).apply { addView(web) }
        root.setBackgroundColor(ContextCompat.getColor(this, R.color.bg))
        // keep the page clear of status bar, navigation bar, cutout and keyboard
        ViewCompat.setOnApplyWindowInsetsListener(root) { v, insets ->
            val i = insets.getInsets(
                WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime()
            )
            v.setPadding(i.left, i.top, i.right, i.bottom)
            WindowInsetsCompat.CONSUMED
        }
        setContentView(root)
        applyTheme(getSharedPreferences("moonz", MODE_PRIVATE).getBoolean("dark", false))

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            mediaPlaybackRequiresUserGesture = false
            javaScriptCanOpenWindowsAutomatically = true
            setGeolocationEnabled(true)
            textZoom = 100
        }
        web.addJavascriptInterface(Bridge(), "MoonzApp")
        web.webViewClient = client
        web.webChromeClient = chrome

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (web.canGoBack()) web.goBack() else moveTaskToBack(true)
            }
        })

        if (savedInstanceState == null || web.restoreState(savedInstanceState) == null) {
            web.loadUrl(HOME + (intent.getStringExtra("hash") ?: ""))
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        val hash = intent.getStringExtra("hash") ?: return
        js("location.hash = ${JSONObject.quote(hash)}")
    }

    override fun onResume() { super.onResume(); visible = this; web.onResume() }
    override fun onPause() { visible = null; CookieManager.getInstance().flush(); super.onPause() }
    override fun onSaveInstanceState(outState: Bundle) { super.onSaveInstanceState(outState); web.saveState(outState) }

    fun js(code: String) = runOnUiThread { web.evaluateJavascript(code, null) }

    private val client = object : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val u = request.url
            if (u.host == HOST && u.path?.startsWith(PATH) == true) return false
            // WhatsApp, maps, links in the slider... open outside the app
            if (request.isForMainFrame) runCatching { startActivity(Intent(Intent.ACTION_VIEW, u)) }
            return true
        }

        override fun onPageFinished(view: WebView, url: String) {
            // status/navigation bar colours follow the site's light/dark theme
            view.evaluateJavascript(
                "(function(){var h=document.documentElement,f=function(){MoonzApp.theme(h.getAttribute('data-theme')==='dark')};" +
                    "if(!window.__moonzTheme){window.__moonzTheme=1;new MutationObserver(f).observe(h,{attributes:true,attributeFilter:['data-theme']});}f();})()", null
            )
        }

        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
            // only the very first launch without internet; afterwards the site's service worker serves it offline
            if (request.isForMainFrame) view.loadDataWithBaseURL(
                HOME, "<meta name=viewport content='width=device-width'><body style='font-family:sans-serif;text-align:center;padding-top:40vh'>" +
                    "<p>لا يوجد اتصال بالإنترنت</p><a href='$HOME'>إعادة المحاولة</a>", "text/html", "utf-8", null
            )
        }
    }

    private val chrome = object : WebChromeClient() {
        override fun onShowFileChooser(view: WebView, cb: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            fileCb?.onReceiveValue(null)
            fileCb = cb
            photo = null
            val chooser = Intent.createChooser(params.createIntent(), null)
            if (params.acceptTypes.any { it.startsWith("image") }) {
                val dir = File(cacheDir, "camera").apply { mkdirs() }
                val uri = FileProvider.getUriForFile(this@MainActivity, "$packageName.files", File(dir, "photo.jpg"))
                photo = uri
                val camera = Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                    .putExtra(MediaStore.EXTRA_OUTPUT, uri)
                    .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                camera.clipData = android.content.ClipData.newRawUri("", uri)
                File(dir, "photo.jpg").delete()
                chooser.putExtra(Intent.EXTRA_INITIAL_INTENTS, arrayOf(camera))
            }
            return runCatching { pickFile.launch(chooser) }.onFailure { fileCb = null }.isSuccess
        }

        override fun onPermissionRequest(request: PermissionRequest) {
            if (request.origin.host != HOST || PermissionRequest.RESOURCE_AUDIO_CAPTURE !in request.resources) return request.deny()
            micReq = request
            askMic.launch(Manifest.permission.RECORD_AUDIO)
        }

        override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
            geo = origin to callback
            askGeo.launch(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION))
        }
    }

    /** window.MoonzApp in the page (see the Push module in web/index.html) */
    inner class Bridge {
        private val prefs get() = getSharedPreferences("moonz", MODE_PRIVATE)
        private fun hasPush() = FirebaseApp.getApps(this@MainActivity).isNotEmpty()

        @JavascriptInterface
        fun permission(): String {
            if (!hasPush()) return "unsupported"
            if (NotificationManagerCompat.from(this@MainActivity).areNotificationsEnabled()) return "granted"
            if (Build.VERSION.SDK_INT < 33) return "denied"
            val asked = prefs.getBoolean("asked", false)
            return if (asked && !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS)) "denied" else "default"
        }

        @JavascriptInterface
        fun requestPermission() = runOnUiThread {
            val granted = Build.VERSION.SDK_INT < 33 ||
                checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
            if (granted) js("window.moonzPerm && window.moonzPerm('${permission()}')")
            else {
                prefs.edit().putBoolean("asked", true).apply()
                askNotify.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }

        @JavascriptInterface
        fun requestToken() {
            if (!hasPush()) { js("window.moonzToken && window.moonzToken('')"); return }
            FirebaseMessaging.getInstance().token.addOnCompleteListener { t ->
                val token = if (t.isSuccessful) t.result else ""
                js("window.moonzToken && window.moonzToken(${JSONObject.quote(token)})")
            }
        }

        @JavascriptInterface
        fun theme(dark: Boolean) = runOnUiThread {
            prefs.edit().putBoolean("dark", dark).apply()
            applyTheme(dark)
        }
    }

    /** status + navigation bars take the app's own background colour */
    @Suppress("DEPRECATION")
    private fun applyTheme(dark: Boolean) {
        val color = if (dark) 0xFF150D1C.toInt() else 0xFFFFF3F6.toInt()
        root.setBackgroundColor(color)
        window.statusBarColor = color          // ignored on Android 15+, where root shows through
        window.navigationBarColor = if (dark || Build.VERSION.SDK_INT >= 26) color else 0xFF000000.toInt()
        WindowCompat.getInsetsController(window, root).apply {
            isAppearanceLightStatusBars = !dark
            isAppearanceLightNavigationBars = !dark
        }
    }
}
