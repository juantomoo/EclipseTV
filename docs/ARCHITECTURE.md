# Arquitectura de EclipseTV

## Principio rector
**Un solo backend + una sola experiencia de marca (`Obsidian Glass UI`) + múltiples targets de compilación/empaquetado.**

```mermaid
flowchart LR
  CF["Cloudflare Workers (eclipse-hub + eclipse-iptv-relay)"]
  KV["Cloudflare KV (Perfil, Historial, Viendo/Visto, Logs)"]
  CF --- KV
  CF --> WM["targets/web-modern (HTML5 + hls.js)"]
  WM --> ATV["targets/android-tv (APK: WebView + ExoPlayer)"]
  WM --> TW["targets/tizen-webos (.wgt / .ipk)"]
  CF --> OR["targets/samsung-orsay (ES3 + SEF + HTTP Relay)"]
```

## Módulos dentro de la app unificada (`EclipseTV`)
1. **Inicio (`home`):** Vista *Obsidian Glass* con *Hero Showcase*, *Nuevos estrenos*, *Continuar viendo* (con etiquetas `VIENDO`/`VISTO` y progreso) y estanterías horizontales.
2. **Cine y Series (`tv` — *EclipseTV*):** Pestañas Películas, Series, Anime, Documentales, Búsqueda global multi-fuente y panel de detalles con selector de episodios.
3. **TV en Vivo (`live` — *EclipseLive*):** 16 categorías y ~2.000 canales IPTV (Pluto CO, Latinoamérica, Colombia, Cine, Deportes, Documentales, etc.) con filtro en vivo y reproducción `hls.js`.
4. **Música (`music` — *EclipseMusic*):** Charts, álbumes, explorar, radios en vivo, buscador, letras sincronizadas y reproductor `<audio>` persistente (mini-player).
5. **Arcade (`arcade` — *EclipseArcade*):** Emuladores y ports web lanzados desde `/gamer/hub?v=2` (Atari 2600, NES, Game Boy, Sega SMS, MS-DOS, ports HTML5) en visor integrado o pestaña completa.
6. **Mi Lista / Perfil (`library` & `settings`):** Favoritos, historial deduplicado, `VIENDO`/`VISTO`, modo de perfil (`AUTO` / `DEVICE` / `IP`), sincronización con `/api/profile`, y diagnóstico de red/reproductor.

## Sincronización entre televisores
El historial y los favoritos se comparten vía `/api/profile` en Cloudflare KV, usando el **ID de dispositivo** (`localStorage`) o la **IP pública** del hogar (`mode=auto|device|ip`). El mismo algoritmo de deduplicación y umbrales de `VISTO` (`>= 90%` o `<= 45s` restantes) se mantiene en `web-modern` y `samsung-orsay`.

## Contrato de navegación (Control remoto minimalista TCL RC902V / RC813 + D-Pad)
- **Flechas (`ArrowUp/Down/Left/Right`):** navegación espacial 2D entre dock lateral, barra superior, tarjetas, listas y controles del reproductor.
- **`Enter` / `OK`:** abrir / reproducir / confirmar.
- **`Backspace` / `Escape`:** cerrar drawer/banner → ocultar HUD → salir del reproductor/modal → volver a Inicio.
- **Dentro del reproductor VOD (`EclipseTV`) con HUD oculto:**
  - `OK`: Pausa / Reanuda con indicador instantáneo en pantalla.
  - `←` / `→`: salto directo `-10s` / `+10s` (`±30s` si se mantiene presionado) con indicador flotante.
  - `↑`: despierta el HUD enfocando la barra de progreso (`tvSeekbar`, paso discreto `±10s`).
  - `↓`: despierta el HUD enfocando el botón principal (`Pausa`).
- **Dentro de `EclipseLive` (IPTV) con HUD oculto:**
  - `↑` / `↓` (o `Ch+` / `Ch-`): zap rápido de canal con banner superior ligero (estilo TiviMate).
  - `→`: abre el panel lateral **Guía de canales** sin salir del stream.
  - `←`: despierta el HUD.
- **Paneles laterales dentro del reproductor (`sideDrawer`):** Guía de canales, Episodios, y `⚙ Audio / Subs` (sonido, calidad/espejos, pistas de audio HLS, subtítulos, velocidad `0.75x–1.5x` y relación de aspecto).
- **Exclusión mutua de medios:** iniciar Video/Live detiene automáticamente `EclipseMusic` (incluyendo peticiones de audio pendientes) y cierra `EclipseArcade`; iniciar Música o Arcade detiene cualquier otro medio activo.
- **Teclas multimedia (`MediaPlayPause`, `MediaStop`, `MediaTrackNext/Prev`, `MediaRewind/FastForward`) y atajos:** `Space`/`K` pausa, `V` marca `VISTO/VIENDO`, `M`/`ContextMenu` abre ajustes/guía, `/` búsqueda rápida.
