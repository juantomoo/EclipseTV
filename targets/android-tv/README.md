# Target: Android TV / Google TV (Fase 2 — APK Local)

Perfil objetivo validado en **TCL `Smart TV Pro` (`G03_4K_GB` / `BeyondTV4`)**:
- Android 11 (`SDK 30`), `armeabi-v7a`, `2 GB` RAM, `3.6 GB` libres, WebView Chromium `159`.

## Requisitos para compilar en local
1. JDK 17 (`java-17-openjdk-devel` en Fedora).
2. Android SDK `commandlinetools` (`platforms;android-34`, `build-tools;34.0.0`).
3. Empaquetar `targets/web-modern/` dentro de `app/src/main/assets/www/` (o apuntar a URL HTTPS de Cloudflare Pages con fallback local).
4. Añadir puente JS `@JavascriptInterface` hacia **Media3 / ExoPlayer** para:
   - Subtítulos `.vtt` / `.srt` y selección de pistas de audio dual.
   - Control de volumen del sistema y *Picture-in-Picture*.
   - Decodificación por hardware 4K / Dolby Vision cuando el stream lo soporte.
5. Instalar y probar con:
   ```bash
   adb connect 192.168.20.15:5555
   adb install -r dist/EclipseTV-android-tv-v0.2.0-armeabi-v7a.apk
   ```
