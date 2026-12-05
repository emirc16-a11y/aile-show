package com.aileshow.tv

import android.annotation.SuppressLint
import android.app.Activity
import android.graphics.Color
import android.os.Bundle
import android.view.KeyEvent
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient

/**
 * Aile Show für Fire TV: öffnet nur die Webseite auf GitHub Pages im Vollbild.
 * Spätere Änderungen am Spiel kommen über die Webseite, ohne neue Installation.
 */
class MainActivity : Activity() {

    private lateinit var web: WebView

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        web = WebView(this)
        web.setBackgroundColor(Color.parseColor("#0A1433"))
        web.isFocusable = true
        web.isFocusableInTouchMode = true
        setContentView(web)
        hideSystemBars()

        val s = web.settings
        s.javaScriptEnabled = true
        s.domStorageEnabled = true
        s.mediaPlaybackRequiresUserGesture = false
        s.cacheMode = WebSettings.LOAD_DEFAULT
        // Keine Zoom-Automatik: die Webseite passt die Bühne selbst an den Bildschirm an
        s.loadWithOverviewMode = false
        s.useWideViewPort = false
        s.setSupportZoom(false)
        s.builtInZoomControls = false
        s.textZoom = 100
        WebView.setWebContentsDebuggingEnabled(true)
        s.userAgentString = s.userAgentString + " AileShowTV/1.0"

        web.addJavascriptInterface(Bridge(), "AileApp")
        web.webChromeClient = WebChromeClient()
        web.webViewClient = object : WebViewClient() {
            @Deprecated("Für ältere Fire-OS-Versionen")
            override fun shouldOverrideUrlLoading(view: WebView, url: String): Boolean = !url.startsWith(START_URL_BASE)
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean =
                !request.url.toString().startsWith(START_URL_BASE)
        }

        if (savedInstanceState != null) web.restoreState(savedInstanceState) else web.loadUrl(START_URL)
        web.requestFocus()
    }

    inner class Bridge {
        @JavascriptInterface
        fun exit() { runOnUiThread { finish() } }
    }

    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_BACK) {
            if (event.action == KeyEvent.ACTION_UP) {
                // Die Webseite entscheidet: Dialog schließen, Liga verlassen, im Spiel nachfragen.
                web.evaluateJavascript("(window.aileBack && window.aileBack()) ? 'ja' : 'nein'") { r ->
                    if (r == null || !r.contains("ja")) finish()
                }
            }
            return true
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    override fun onResume() { super.onResume(); web.onResume() }
    override fun onPause() { web.onPause(); super.onPause() }
    override fun onSaveInstanceState(outState: Bundle) { super.onSaveInstanceState(outState); web.saveState(outState) }
    override fun onDestroy() { web.destroy(); super.onDestroy() }

    @Suppress("DEPRECATION")
    private fun hideSystemBars() {
        window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_FULLSCREEN
            or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
            or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
            or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            or View.SYSTEM_UI_FLAG_LAYOUT_STABLE)
    }

    companion object {
        const val START_URL_BASE = "https://emirc16-a11y.github.io/aile-show/"
        const val START_URL = START_URL_BASE + "index.html?tv=1"
    }
}
