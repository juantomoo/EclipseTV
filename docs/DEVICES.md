# Matriz de Dispositivos y Capacidades

## 1. TCL `Smart TV Pro` (`G03_4K_GB` / `BeyondTV4`) — Dispositivo principal moderno
- **Cliente hardware:** `TCL-LA-RTD51M-S1`
- **SO:** Android TV / Google TV `11` (`SDK 30`, `RP1A.200622.001`)
- **CPU / ABI:** `armeabi-v7a` (32-bit ARM — importante al compilar APK o librerías nativas)
- **Resolución UI:** `1920x1080` (`density 320`, soporte Dolby Vision)
- **Memoria:** `2048 MB` RAM total (~`500 MB` disponibles en reposo)
- **Almacenamiento libre:** `3.6 GB` en `/data`
- **Motor WebView:** `com.google.android.webview 159.0.8154.107` (Chromium moderno, TLS 1.3, ES2025, CSS `backdrop-filter`, MSE, WebGL, WebAssembly, Gamepad API)
- **Navegador preinstalado:** `com.tcl.browser` (BrowseHere)
- **ADB:** Verificado por LAN (`5555`)
- **Release actual recomendado:** `web-modern` (`v0.1.0-web`)
- **Release siguiente:** `android-tv` (`0.2.0-apk`, WebView + ExoPlayer/Media3)

## 2. Samsung `UN32J4300` — Dispositivo legado
- **SO:** Samsung Orsay (`Maple2012`, firmware `1080`)
- **Resolución UI:** `1280x720`
- **Restricciones críticas:**
  - JavaScript **ES3 estricto** (sin `let`/`const`/`=>`, sin comas finales).
  - **ASCII puro** en `.html`, `.css`, `.js`.
  - Empaquetado **`ZIP_STORED`** (sin compresión).
  - **Sin TLS moderno / certificados raíz vencidos:** requiere relé HTTP vía Cloudflare Worker.
  - Reproducción mediante plugin propietario **Samsung SEF / AVPlay**.
- **Release asignado:** `samsung-orsay` (`v2.0.4-legacy`)

## Convención de tags y releases en GitHub
- `vX.Y.Z-web` → paquete `targets/web-modern` (cualquier TV con Chromium moderno / PC / móvil)
- `vX.Y.Z-android-tv` → APK compilado para Android TV / Google TV (`armeabi-v7a` o universal)
- `vX.Y.Z-orsay` → widgets ZIP_STORED para Samsung Orsay
- `vX.Y.Z-tizen` / `vX.Y.Z-webos` → paquetes futuros
