# Target: Samsung Orsay (Legado)

Mantiene compatibilidad con **Samsung `UN32J4300` (`Maple2012`, firmware `1080`)**.
Actualmente los widgets operativos (`AlfaTV v2.1.0`, `IPTV2 v1.0.6`, `AlfaMusic v2.0.0`, `AlfaGamer v2.0.1`) siguen desplegados desde el workspace legado local hasta migrar sus builders con el rebranding **Eclipse*** en este target. `AlfaTV v2.1.0` incorpora **DoramasYT** (9 fuentes en total) y el botón **Actualizar App** dentro de Perfil/Guía (consulta `/api/version`, limpia caché y refresca perfil).

## Sistemas de UI (FigCraft)
La especificación de los 5 sistemas de color y contraste WCAG AAA (`obsidian-glass`, `cinema-editorial`, `nordic-studio`, `high-contrast-a11y`, `broadcast-kinetic`) reside en [`../../design/themes.json`](../../design/themes.json) — en Orsay se aplicarán sin `backdrop-filter` ni animaciones complejas (ES3 + CSS plano).
