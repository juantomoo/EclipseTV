# EclipseTV

Suite multimedia unificada **1 sola app** (*Obsidian Glass UI*) diseñada para sincronizar y desplegar releases específicos según el sistema operativo y capacidades de cada televisor.

> Rebranding unificado desde el ecosistema `Alfa*`:
> - **EclipseTV** — Hub unificado, Cine y Series *(antes AlfaTV)*
> - **EclipseLive** — TV en vivo / IPTV *(antes IPTV2)*
> - **EclipseMusic** — Música, radios y letras *(antes AlfaMusic)*
> - **EclipseArcade** — Emuladores retro y Archive.org *(antes AlfaGamer)*

## Estrategia Multi-Release

No todos los televisores soportan los mismos codecs, TLS, APIs de video ni JavaScript. Por eso **EclipseTV** mantiene una sola marca y arquitectura con **releases diferenciados por perfil de dispositivo**:

| Target | Estado | Versión | Dispositivos objetivo | Motor / Reproducción |
|---|---|---|---|---|
| [`targets/web-modern/`](targets/web-modern/) | Prototipo activo | `v0.1.0-web` | TCL Android TV 11 (`G03_4K_GB`, WebView 159), navegadores modernos | ES6+, CSS `backdrop-filter`, HTML5 `<video>` + `hls.js` + `<audio>` |
| [`targets/android-tv/`](targets/android-tv/) | Planificado (Fase 2) | `0.2.0-apk` | Android TV / Google TV (`armeabi-v7a`, SDK 30+) | APK nativo: WebView + ExoPlayer/Media3 + banner Leanback |
| [`targets/samsung-orsay/`](targets/samsung-orsay/) | Legado (migración) | `2.0.4-orsay` | Samsung Orsay (`UN32J4300`, `Maple2012`) | ES3, ASCII puro, `ZIP_STORED`, `SEF` Player, HTTP vía Cloudflare Worker |
| [`targets/tizen-webos/`](targets/tizen-webos/) | Futuro | `planned` | Samsung Tizen / LG webOS | Core `web-modern` empaquetado como `.wgt` / `.ipk` |

La matriz formal de compatibilidad está en [`releases/manifest.json`](releases/manifest.json) y [`docs/DEVICES.md`](docs/DEVICES.md).

## Seguridad y configuración local

Este repositorio es **público**. **Nunca** subas claves, tokens ni IDs de KV reales.

1. Copia `.env.example` a `.env.local` (ignorado por Git).
2. Copia `targets/web-modern/config.example.js` a `targets/web-modern/config.local.js` con tus URLs de Cloudflare Worker y clave de acceso.
3. Si tienes un catálogo IPTV local, genera `targets/web-modern/data/iptv-catalog.local.js` a partir de `targets/web-modern/data/iptv-catalog.template.json` (el servidor local `scripts/serve-lan.py` también resuelve placeholders en memoria al vuelo).

## Ejecutar el prototipo web en LAN (TCL / PC)

```bash
python3 scripts/serve-lan.py --port 8090
```

Abrir en el TV TCL (`192.168.20.15`):
- Desde navegador integrado (`com.tcl.browser` / BrowseHere): `http://<IP_PC>:8090/`
- O lanzar por ADB:
  ```bash
  adb connect 192.168.20.15:5555
  adb shell am start -a android.intent.action.VIEW -d "http://<IP_PC>:8090/"
  ```

## Empaquetar releases

```bash
python3 scripts/build-release.py --target web-modern
```

Los artefactos se generan en `dist/` (ignorado por Git) listos para adjuntar a **GitHub Releases** con tags por target (`v0.1.0-web`, `v0.2.0-android-tv`, `v2.0.4-orsay`).

## Estructura

```text
EclipseTV/
├── backend/
│   ├── eclipse-hub/            # Plantilla Cloudflare Worker principal (Cine/Series/Música/Arcade/Perfil)
│   └── eclipse-iptv-relay/     # Plantilla Cloudflare Worker relay IPTV/HLS
├── docs/
│   ├── ARCHITECTURE.md
│   └── DEVICES.md
├── releases/
│   └── manifest.json           # Matriz dispositivo -> target -> versión
├── scripts/
│   ├── build-release.py        # Generador de ZIP/paquete por target
│   └── serve-lan.py            # Servidor HTTP local sin caché para pruebas en TV
└── targets/
    ├── web-modern/             # App unificada EclipseTV (HTML5/CSS3/ES6+ + hls.js)
    ├── android-tv/             # Spec y hoja de ruta APK local (WebView + ExoPlayer)
    ├── samsung-orsay/          # Perfil legado UN32J4300 (ES3/ASCII/ZIP_STORED)
    └── tizen-webos/            # Perfil futuro Tizen / webOS
```
