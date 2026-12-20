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
| [`targets/web-modern/`](targets/web-modern/) | Activo (live + ZIP) | `v0.3.0-web` | Navegadores (1 clic en `/app/`), TCL Android TV 11 | ES6+, 6 UIs FigCraft, miniaturas multi-resolución, `<video>` + `hls.js` |
| [`targets/android-tv/`](targets/android-tv/) | Activo (APK público + local) | `v0.2.7-android-tv` | Android TV / Google TV (`armeabi-v7a`, SDK 26–30+) | APK nativo sin Gradle: WebView + HLS.js + Native KeyBridge + banner Leanback |
| [`targets/samsung-orsay/`](targets/samsung-orsay/) | Legado (migración) | `2.0.4-legacy` | Samsung Orsay (`UN32J4300`, `Maple2012`) | ES3, ASCII puro, `ZIP_STORED`, `SEF` Player, HTTP vía Cloudflare Worker |
| [`targets/tizen-webos/`](targets/tizen-webos/) | Futuro | `planned` | Samsung Tizen / LG webOS | Core `web-modern` empaquetado como `.wgt` / `.ipk` |

## 6 Sistemas de UI en FigCraft (WCAG 2.1/2.2 AA/AAA)
Editables en [`design/eclipsetv-ui-systems.figcraft`](design/eclipsetv-ui-systems.figcraft) y especificados en [`design/themes.json`](design/themes.json):
- **Obsidian Glass** (`18.14:1 AAA`) — Dock lateral flotante, Bento 2 columnas, halo ámbar.
- **Minimal Pure** (`16.84:1 AAA`) — Solo media y texto, cero cajas con bordes, tipografías suaves y mucho aire.
- **Brutalista Funcional** (`16.17:1 AAA`) — Polaridad clara papel/hormigón, grilla 3px, esquinas 0px y rojo señal.
- **Solarpunk** (`13.56:1 AAA`) — Invernadero luminoso salvia, arcos/hoja orgánicos, esmeralda y ámbar solar.
- **Cyberpunk 2099** (`19.96:1 AAA`) — Vacío neón, cortes diagonales 45°, scanlines CRT, cian/magenta/amarillo tóxico.
- **Hi-Fi 80s Fósforo** (`13.28:1 AAA`) — Aluminio cepillado, nogal, displays VFD fósforo verde/ámbar y VU meter LED.

## Landing Page + App Web (1 clic)
- **Landing & Releases:** https://eclipsetv.pages.dev/
- **Abrir App Web directa (1 clic):** https://eclipsetv.pages.dev/app/ (código sanitizado en `docs/landing/app/`, generado automáticamente desde `targets/web-modern/` sin archivos `*.local.*`).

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
python3 scripts/build-android-apk.py --public   # APK sanitizado para GitHub Releases
python3 scripts/build-android-apk.py            # APK local con config.local.js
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
