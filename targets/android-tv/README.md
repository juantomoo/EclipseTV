# Target: Android TV / Google TV (`co.eclipsetv.app` — v0.2.0)

APK nativo minimalista compilado en local **sin Gradle y sin sudo** (`aapt2 + javac + d8 + zipalign + apksigner`), validado en **TCL `Smart TV Pro` (`G03_4K_GB` / `BeyondTV4`, Android 11, WebView 159)**.

## Ventajas frente al navegador (`com.tcl.browser`)
- **Sin publicidad ni sobrecarga:** elimina BrowseHere (`ctv-ads.api.leiniao.com`, ~172 MB RAM).
- **Control remoto nativo:** `dispatchKeyEvent` intercepta `BACK`, `MEDIA_*`, `CHANNEL_UP/DOWN` y `MENU` directamente hacia la app (`window.__eclipseHandleBack`).
- **Pantalla completa inmersiva** (`FLAG_KEEP_SCREEN_ON`) y **banner Leanback `320×180`** en el Home de Google TV.
- **Depuración integrada:** consola JS y errores remitidos a `adb logcat -s EclipseTV` y a Cloudflare KV (`/api/logs`).
- **100% autónomo:** empaqueta `targets/web-modern/` en `assets/www/` (requiere tu `config.local.js` local antes de compilar; el APK compilado con claves privadas **no** se sube al repo público).

## Compilar e instalar en local
```bash
# Requiere JDK 17 y Android SDK (build-tools;34.0.0 + platforms;android-34)
# en ~/.local/share/eclipsetv-toolchain/
python3 scripts/build-android-apk.py
adb connect 192.168.20.15:5555
adb install -r dist/EclipseTV-android-tv-v0.2.0.apk
adb shell am start -n co.eclipsetv.app/.MainActivity
```

## Ver logs en vivo
```bash
adb logcat -s EclipseTV
```
