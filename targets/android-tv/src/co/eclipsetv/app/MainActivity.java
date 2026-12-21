package co.eclipsetv.app;

import android.app.Activity;
import android.content.Context;
import android.graphics.Color;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

public class MainActivity extends Activity {
    private static final String TAG = "EclipseTV";
    private WebView webView;
    private long lastBackExitMs = 0L;
    private volatile boolean arcadeCaptureActive = false;
    private volatile boolean arcadeDirectMode = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemUi();

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0A0907"));
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setSupportZoom(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setAllowFileAccessFromFileURLs(true);
        s.setAllowUniversalAccessFromFileURLs(true);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.addJavascriptInterface(new EclipseNativeBridge(), "EclipseNative");
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage cm) {
                Log.i(TAG, "[JS:" + cm.messageLevel() + "] " + cm.message() + " (" + cm.sourceId() + ":" + cm.lineNumber() + ")");
                return true;
            }
        });
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onReceivedError(WebView view, WebResourceRequest req, WebResourceError err) {
                if (req != null && req.isForMainFrame()) {
                    Log.e(TAG, "MainFrame error: " + err.getErrorCode() + " " + err.getDescription());
                }
            }
        });

        setContentView(webView);
        webView.requestFocus();
        webView.loadUrl("file:///android_asset/www/index.html");
        Log.i(TAG, "Booting EclipseTV APK on " + Build.MANUFACTURER + " " + Build.MODEL + " SDK=" + Build.VERSION.SDK_INT);
    }

    private void hideSystemUi() {
        View decor = getWindow().getDecorView();
        decor.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
        );
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemUi();
    }

    private void emitJsKey(final String keyName, final boolean repeat) {
        final String script = "(function(){var a=document.activeElement||document.body;"
                + "var ev=new KeyboardEvent('keydown',{key:'" + keyName + "',bubbles:true,cancelable:true,repeat:" + (repeat ? "true" : "false") + "});"
                + "a.dispatchEvent(ev);})();";
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView != null) webView.evaluateJavascript(script, null);
            }
        });
    }

    private void emitArcadeKeyState(final String code, final boolean down) {
        final String script = "window.__eclipseArcadeKeyState ? window.__eclipseArcadeKeyState('" + code + "'," + (down ? "true" : "false") + ") : (window.__eclipseArcadeKey && " + (down ? "true" : "false") + " && window.__eclipseArcadeKey('" + code + "'));";
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView != null) webView.evaluateJavascript(script, null);
            }
        });
    }

    private String mapArcadeSystemKey(int keyCode) {
        // Leave POWER, SLEEP, WAKEUP, HOME, APP_SWITCH and BACK completely free!
        // Note: TCL Android TV PhoneWindowManager intercepts VOL+/VOL-/MUTE globally before apps,
        // so CH+/CH-, Media keys, Info/Guide/Captions and Color keys are the reliable hardware buttons.
        switch (keyCode) {
            case KeyEvent.KEYCODE_CHANNEL_UP:
            case KeyEvent.KEYCODE_PAGE_UP:
            case KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE:
            case KeyEvent.KEYCODE_MEDIA_PLAY:
            case KeyEvent.KEYCODE_MEDIA_PAUSE:
            case KeyEvent.KEYCODE_BUTTON_START:
            case KeyEvent.KEYCODE_PROG_GREEN:
                return "NUM3"; // Start / Pausa / Atari F2
            case KeyEvent.KEYCODE_CHANNEL_DOWN:
            case KeyEvent.KEYCODE_PAGE_DOWN:
            case KeyEvent.KEYCODE_MEDIA_REWIND:
            case KeyEvent.KEYCODE_MEDIA_PREVIOUS:
            case KeyEvent.KEYCODE_PROG_RED:
            case KeyEvent.KEYCODE_BUTTON_B:
                return "NUM1"; // B / Acción secundaria / Color Atari
            case KeyEvent.KEYCODE_INFO:
            case KeyEvent.KEYCODE_GUIDE:
            case KeyEvent.KEYCODE_CAPTIONS:
            case KeyEvent.KEYCODE_PROG_BLUE:
            case KeyEvent.KEYCODE_BUTTON_SELECT:
                return "NUM2"; // Select / Modo / Atari F1
            case KeyEvent.KEYCODE_PROG_YELLOW:
                return "NUM7"; // Reset / Abrir puerta Wolf3D
            case KeyEvent.KEYCODE_MEDIA_FAST_FORWARD:
            case KeyEvent.KEYCODE_MEDIA_NEXT:
            case KeyEvent.KEYCODE_BUTTON_X:
            case KeyEvent.KEYCODE_BUTTON_Y:
                return "NUM4"; // B2 / Fuego / Correr
            case KeyEvent.KEYCODE_BUTTON_A:
                return "OK";
            default:
                return null;
        }
    }

    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        int code = event.getKeyCode();
        int action = event.getAction();
        // NEVER intercept Power, Sleep, Wakeup, Home or Recent Apps
        if (code == KeyEvent.KEYCODE_POWER
                || code == KeyEvent.KEYCODE_SLEEP
                || code == KeyEvent.KEYCODE_WAKEUP
                || code == KeyEvent.KEYCODE_HOME
                || code == KeyEvent.KEYCODE_APP_SWITCH) {
            return super.dispatchKeyEvent(event);
        }

        // Capture minimalist TCL remote keys while actively playing inside EclipseArcade
        if (arcadeCaptureActive && code != KeyEvent.KEYCODE_BACK) {
            if (code == KeyEvent.KEYCODE_MENU || code == KeyEvent.KEYCODE_SETTINGS) {
                if (action == KeyEvent.ACTION_DOWN) emitJsKey("ContextMenu", false);
                return true;
            }
            String mapped = mapArcadeSystemKey(code);
            if (mapped != null) {
                if (action == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) {
                    emitArcadeKeyState(mapped, true);
                    Log.i(TAG, "[ARCADE_KEY] keyCode=" + code + " DOWN -> " + mapped);
                } else if (action == KeyEvent.ACTION_UP) {
                    emitArcadeKeyState(mapped, false);
                }
                return true; // Consume DOWN and UP so Android HUD does NOT pop up
            }
            if (!arcadeDirectMode) {
                String dpad = null;
                if (code == KeyEvent.KEYCODE_DPAD_UP) dpad = "UP";
                else if (code == KeyEvent.KEYCODE_DPAD_DOWN) dpad = "DOWN";
                else if (code == KeyEvent.KEYCODE_DPAD_LEFT) dpad = "LEFT";
                else if (code == KeyEvent.KEYCODE_DPAD_RIGHT) dpad = "RIGHT";
                else if (code == KeyEvent.KEYCODE_DPAD_CENTER || code == KeyEvent.KEYCODE_ENTER) dpad = "OK";
                if (dpad != null) {
                    if (action == KeyEvent.ACTION_DOWN && event.getRepeatCount() == 0) {
                        emitArcadeKeyState(dpad, true);
                    } else if (action == KeyEvent.ACTION_UP) {
                        emitArcadeKeyState(dpad, false);
                    }
                    return true;
                }
            }
        }

        if (action == KeyEvent.ACTION_DOWN) {
            boolean repeat = event.getRepeatCount() > 0;
            if (code == KeyEvent.KEYCODE_BACK) {
                webView.evaluateJavascript(
                        "(function(){return window.__eclipseHandleBack ? !!window.__eclipseHandleBack() : false;})()",
                        new android.webkit.ValueCallback<String>() {
                            @Override
                            public void onReceiveValue(String value) {
                                if (!"true".equals(value)) {
                                    long now = System.currentTimeMillis();
                                    if (now - lastBackExitMs < 1800L) {
                                        finish();
                                    } else {
                                        lastBackExitMs = now;
                                        Toast.makeText(MainActivity.this, "Pulsa Atras de nuevo para salir", Toast.LENGTH_SHORT).show();
                                    }
                                }
                            }
                        }
                );
                return true;
            }
            if (code == KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE) { emitJsKey("MediaPlayPause", repeat); return true; }
            if (code == KeyEvent.KEYCODE_MEDIA_PLAY) { emitJsKey("MediaPlay", repeat); return true; }
            if (code == KeyEvent.KEYCODE_MEDIA_PAUSE) { emitJsKey("MediaPause", repeat); return true; }
            if (code == KeyEvent.KEYCODE_MEDIA_STOP) { emitJsKey("MediaStop", repeat); return true; }
            if (code == KeyEvent.KEYCODE_MEDIA_NEXT) { emitJsKey("MediaTrackNext", repeat); return true; }
            if (code == KeyEvent.KEYCODE_MEDIA_PREVIOUS) { emitJsKey("MediaTrackPrevious", repeat); return true; }
            if (code == KeyEvent.KEYCODE_MEDIA_REWIND) { emitJsKey("MediaRewind", repeat); return true; }
            if (code == KeyEvent.KEYCODE_MEDIA_FAST_FORWARD) { emitJsKey("MediaFastForward", repeat); return true; }
            if (code == KeyEvent.KEYCODE_CHANNEL_UP) { emitJsKey("ChannelUp", repeat); return true; }
            if (code == KeyEvent.KEYCODE_CHANNEL_DOWN) { emitJsKey("ChannelDown", repeat); return true; }
            if (code == KeyEvent.KEYCODE_MENU) { emitJsKey("ContextMenu", repeat); return true; }
        }
        return super.dispatchKeyEvent(event);
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (webView != null) {
            webView.evaluateJavascript("(function(){try{if(window.__eclipseOnPause)window.__eclipseOnPause();}catch(e){}})();", null);
            webView.onPause();
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        hideSystemUi();
        if (webView != null) webView.onResume();
    }

    @Override
    protected void onDestroy() {
        if (webView != null) {
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private class EclipseNativeBridge {
        @JavascriptInterface
        public void log(String msg) {
            Log.i(TAG, "[APP] " + msg);
        }

        @JavascriptInterface
        public String getDeviceInfo() {
            return Build.MANUFACTURER + " " + Build.MODEL + " (Android " + Build.VERSION.RELEASE + ", SDK " + Build.VERSION.SDK_INT + ")";
        }

        @JavascriptInterface
        public String getAppVersion() {
            return "0.2.10-android-tv";
        }

        @JavascriptInterface
        public void setArcadeCapture(boolean active, boolean directMode) {
            arcadeCaptureActive = active;
            arcadeDirectMode = directMode;
            Log.i(TAG, "[ARCADE_CAPTURE] active=" + active + " direct=" + directMode);
        }

        @JavascriptInterface
        public void toggleMute() {
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            if (am != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    am.adjustStreamVolume(AudioManager.STREAM_MUSIC, AudioManager.ADJUST_TOGGLE_MUTE, 0);
                }
            }
        }

        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() { finish(); }
            });
        }
    }
}
