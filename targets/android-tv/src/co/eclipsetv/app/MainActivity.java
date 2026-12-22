package co.eclipsetv.app;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInstaller;
import android.graphics.Color;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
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

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

public class MainActivity extends Activity {
    private static final String TAG = "EclipseTV";
    private static final String ACTION_INSTALL_RESULT = "co.eclipsetv.app.INSTALL_RESULT";
    private WebView webView;
    private long lastBackExitMs = 0L;
    private volatile boolean arcadeCaptureActive = false;
    private volatile boolean arcadeDirectMode = false;
    private volatile boolean updateInProgress = false;
    private BroadcastReceiver installReceiver;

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
        registerInstallReceiver();
        webView.requestFocus();
        webView.loadUrl("file:///android_asset/www/index.html");
        Log.i(TAG, "Booting EclipseTV APK on " + Build.MANUFACTURER + " " + Build.MODEL + " SDK=" + Build.VERSION.SDK_INT);
    }

    private void registerInstallReceiver() {
        installReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
                String msg = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
                updateInProgress = false;
                if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                    Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                    if (confirm != null) {
                        confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        try {
                            startActivity(confirm);
                            emitUpdateStatus(100, "Confirma la instalación en pantalla");
                        } catch (Exception ex) {
                            emitUpdateStatus(-1, "No se pudo abrir el instalador: " + ex.getMessage());
                        }
                    }
                } else if (status == PackageInstaller.STATUS_SUCCESS) {
                    emitUpdateStatus(100, "Actualización instalada");
                    Toast.makeText(MainActivity.this, "EclipseTV actualizado", Toast.LENGTH_LONG).show();
                } else {
                    String errMsg = msg != null && !msg.isEmpty() ? msg : ("Estado " + status);
                    emitUpdateStatus(-1, "Instalación cancelada/fallida: " + errMsg);
                }
            }
        };
        IntentFilter filter = new IntentFilter(ACTION_INSTALL_RESULT);
        if (Build.VERSION.SDK_INT >= 33) {
            registerReceiver(installReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
            registerReceiver(installReceiver, filter);
        }
    }

    private void emitUpdateStatus(final int pct, final String msg) {
        final String safeMsg = (msg == null ? "" : msg)
                .replace("\\", "\\\\")
                .replace("'", "\\'")
                .replace("\n", " ")
                .replace("\r", " ");
        final String js = "try{if(window.__eclipseUpdateStatus)window.__eclipseUpdateStatus(" + pct + ",'" + safeMsg + "');}catch(e){}";
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (webView != null) webView.evaluateJavascript(js, null);
            }
        });
    }

    private void startSelfUpdate(final String apkUrl) {
        if (apkUrl == null || !apkUrl.startsWith("https://github.com/juantomoo/EclipseTV/releases/")) {
            emitUpdateStatus(-1, "URL de actualización no permitida");
            return;
        }
        if (updateInProgress) {
            emitUpdateStatus(0, "Ya hay una descarga en curso...");
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getPackageManager().canRequestPackageInstalls()) {
            emitUpdateStatus(-1, "Permite 'Instalar apps desconocidas' para EclipseTV y reintenta");
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName()));
                        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(i);
                    } catch (Exception ex) {
                        Toast.makeText(MainActivity.this, "Habilita instalación de fuentes desconocidas en Ajustes", Toast.LENGTH_LONG).show();
                    }
                }
            });
            return;
        }

        updateInProgress = true;
        emitUpdateStatus(1, "Conectando con GitHub Releases...");
        new Thread(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection conn = null;
                PackageInstaller.Session session = null;
                try {
                    String currentUrl = apkUrl;
                    for (int hop = 0; hop < 6; hop++) {
                        conn = (HttpURLConnection) new URL(currentUrl).openConnection();
                        conn.setInstanceFollowRedirects(false);
                        conn.setConnectTimeout(15000);
                        conn.setReadTimeout(30000);
                        conn.setRequestProperty("User-Agent", "EclipseTV-Updater/0.2.11");
                        int code = conn.getResponseCode();
                        if (code >= 300 && code < 400) {
                            String loc = conn.getHeaderField("Location");
                            conn.disconnect();
                            if (loc == null || loc.isEmpty()) throw new Exception("Redirección sin destino");
                            currentUrl = loc;
                            continue;
                        }
                        if (code != 200) throw new Exception("HTTP " + code);
                        break;
                    }
                    if (conn == null || conn.getResponseCode() != 200) {
                        throw new Exception("No se pudo descargar el APK");
                    }

                    long total = conn.getContentLengthLong();
                    PackageInstaller pi = getPackageManager().getPackageInstaller();
                    PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(
                            PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                    if (total > 0) params.setSize(total);
                    int sessionId = pi.createSession(params);
                    session = pi.openSession(sessionId);

                    OutputStream out = session.openWrite("eclipsetv_update.apk", 0, total > 0 ? total : -1);
                    InputStream in = conn.getInputStream();
                    byte[] buf = new byte[16384];
                    long done = 0;
                    int lastPct = -1;
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        out.write(buf, 0, n);
                        done += n;
                        if (total > 0) {
                            int pct = (int) Math.min(99, (done * 100L) / total);
                            if (pct != lastPct && (pct % 5 == 0 || pct >= 95)) {
                                lastPct = pct;
                                emitUpdateStatus(pct, "Descargando actualización (" + pct + "%)...");
                            }
                        } else if (done % (256 * 1024) < 16384) {
                            emitUpdateStatus(50, "Descargando (" + (done / 1024) + " KB)...");
                        }
                    }
                    session.fsync(out);
                    out.close();
                    in.close();
                    conn.disconnect();
                    conn = null;

                    emitUpdateStatus(99, "Preparando instalador...");
                    Intent resultIntent = new Intent(ACTION_INSTALL_RESULT);
                    resultIntent.setPackage(getPackageName());
                    int flags = PendingIntent.FLAG_UPDATE_CURRENT;
                    PendingIntent pending = PendingIntent.getBroadcast(
                            MainActivity.this, sessionId, resultIntent, flags);
                    session.commit(pending.getIntentSender());
                    session.close();
                    session = null;
                } catch (Exception ex) {
                    updateInProgress = false;
                    if (session != null) {
                        try { session.abandon(); } catch (Exception ignore) {}
                        try { session.close(); } catch (Exception ignore) {}
                    }
                    if (conn != null) {
                        try { conn.disconnect(); } catch (Exception ignore) {}
                    }
                    Log.e(TAG, "Self-update error", ex);
                    emitUpdateStatus(-1, "Error al actualizar: " + ex.getMessage());
                }
            }
        }).start();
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
        if (installReceiver != null) {
            try { unregisterReceiver(installReceiver); } catch (Exception ignore) {}
            installReceiver = null;
        }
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
            return "0.2.12-android-tv";
        }

        @JavascriptInterface
        public boolean canSelfUpdate() {
            return true;
        }

        @JavascriptInterface
        public String fetchEmbedHtml(String urlStr, String referer) {
            if (urlStr == null || !urlStr.startsWith("https://")) return "";
            try {
                URL u = new URL(urlStr);
                String h = u.getHost() == null ? "" : u.getHost().toLowerCase();
                boolean allowed = h.equals("cdnwish.com") || h.endsWith(".cdnwish.com")
                        || h.equals("swdyu.com") || h.endsWith(".swdyu.com")
                        || h.equals("streamwish.to") || h.endsWith(".streamwish.to")
                        || h.equals("hlswish.com") || h.endsWith(".hlswish.com")
                        || h.equals("ghbrisk.com") || h.endsWith(".ghbrisk.com")
                        || h.equals("hglink.to") || h.endsWith(".hglink.to");
                if (!allowed) return "";
                HttpURLConnection conn = (HttpURLConnection) u.openConnection();
                conn.setInstanceFollowRedirects(true);
                conn.setConnectTimeout(10000);
                conn.setReadTimeout(12000);
                conn.setRequestProperty("User-Agent", "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36");
                if (referer != null && !referer.isEmpty()) conn.setRequestProperty("Referer", referer);
                conn.setRequestProperty("Accept-Language", "es-419,es;q=0.9,en;q=0.8");
                InputStream in = conn.getInputStream();
                byte[] buf = new byte[8192];
                StringBuilder sb = new StringBuilder();
                int n;
                int total = 0;
                while ((n = in.read(buf)) != -1 && total < 262144) {
                    sb.append(new String(buf, 0, n, "UTF-8"));
                    total += n;
                }
                in.close();
                conn.disconnect();
                return sb.toString();
            } catch (Exception ex) {
                Log.w(TAG, "fetchEmbedHtml error: " + ex.getMessage());
                return "";
            }
        }

        @JavascriptInterface
        public void downloadAndInstallUpdate(String apkUrl) {
            startSelfUpdate(apkUrl);
        }

        @JavascriptInterface
        public void openExternalUrl(final String url) {
            if (url == null || !(url.startsWith("https://") || url.startsWith("http://"))) return;
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    try {
                        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(i);
                    } catch (Exception ex) {
                        Toast.makeText(MainActivity.this, "No se pudo abrir el enlace", Toast.LENGTH_SHORT).show();
                    }
                }
            });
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
