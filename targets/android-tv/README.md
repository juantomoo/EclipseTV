# Target: Android TV / Google TV (`co.eclipsetv.app` — v0.2.3)

APK nativo minimalista compilado en local **sin Gradle y sin sudo** (`aapt2 + javac + d8 + zipalign + apksigner`), validado en **TCL `Smart TV Pro` (`G03_4K_GB` / `BeyondTV4`, Android 11, WebView 159)**.

## Ventajas frente al navegador (`com.tcl.browser`)
- **Sin publicidad ni sobrecarga:** elimina BrowseHere (`ctv-ads.api.leiniao.com`, ~172 MB RAM).
- **Control remoto nativo:** `dispatchKeyEvent` intercepta `BACK`, `MEDIA_*`, `CHANNEL_UP/DOWN` y `MENU` directamente hacia la app (`window.__eclipseHandleBack`).
- **Navegación por matriz de filas (`moveRowFocus`):** la línea de tiempo (`playerSeek` / `msSeek`) ya no entra en conflicto con los botones del reproductor.
- **Búsqueda sin interrupciones:** el botón `Buscar` está después de las pestañas de navegación y solo abre el teclado dentro de un modal al pulsar `OK`.
- **Reproductor de música completo e inmediato:** al elegir pista, playlist o emisora se abre el escenario completo; al minimizar aparece la píldora `Ahora sonando` en la barra superior (y el mini-player inferior es accesible con `↓`).
- **Letras sincronizadas por encima del reproductor** (`z-index: 160`, parser de `cues` / `plain` de `/music/lyrics`).
- **Series con temporadas (`data.seasons`)** y subtítulos JSON personalizados (`/api/subs`).
- **Pantalla completa inmersiva** (`FLAG_KEEP_SCREEN_ON`) y **banner Leanback `320×180`** en el Home de Google TV.
- **Depuración integrada:** consola JS y errores remitidos a `adb logcat -s EclipseTV` y a Cloudflare KV (`/api/logs`).
- **Filtros TV en todos los módulos:** barra de filtros *Obsidian Glass* con selector modal D-Pad (género, fuente, año/década, calidad/idioma, artista, región, jugadores, compatibilidad y orden).
- **EclipseMusic con prioridad MusicMP3 y selector único de `Géneros`:** desplegable unificado (sin cinta duplicada) que privilegia *Bolero, Rock, Chillout, Folk, Salsa, Darkwave* y luego *Metal, Tropical, World*; carga limpia de pista `[0]` con reintento único en cliente y 3 reintentos + caché en Worker; letras idempotentes sin caché de vacíos.
- **EclipseArcade para controles minimalistas:** captura real en TCL de teclas nativas (`CH-/Rew/Prev/Rojo`: B, `CH+/Play/Verde`: Start, `Info/Guía/Azul`: Select, `FF/Next`: B2, `Amarillo`: Reset) dejando libres **Apagado, Home y Regresar**, más botones rápidos **Start / Select / B** en el menú (`Atrás`). Nota: Android TV en TCL intercepta `Vol+/Vol-/Mute` a nivel de sistema antes de que lleguen a apps.
- **100% autónomo:** empaqueta `targets/web-modern/` en `assets/www/` (requiere tu `config.local.js` local antes de compilar; el APK compilado con claves privadas **no** se sube al repo público).

## Compilar e instalar en local
```bash
# Requiere JDK 17 y Android SDK (build-tools;34.0.0 + platforms;android-34)
# en ~/.local/share/eclipsetv-toolchain/
python3 scripts/build-android-apk.py
adb connect 192.168.20.15:5555
adb install -r dist/EclipseTV-android-tv-v0.2.3.apk
adb shell am start -n co.eclipsetv.app/.MainActivity
```

## Ver logs en vivo
```bash
adb logcat -s EclipseTV
```
