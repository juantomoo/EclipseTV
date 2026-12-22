/* EclipseTV Landing — Galería 6 UIs FigCraft + Sync dinámico GitHub Releases */
(() => {
  "use strict";

  const REPO = "juantomoo/EclipseTV";
  const FALLBACK_RELEASES = [
    {
      tag_name: "v0.2.12-android-tv",
      name: "EclipseTV v0.2.12-android-tv (PoseidonHD 2 Estrenos 2026 + Archive K-Dramas + StreamWish HLS)",
      published_at: "2026-12-21",
      body: "Nueva fuente PoseidonHD 2 (estrenos 2025/2026 como Primetime vía StreamWish HLS sin CAPTCHA), categoría K-Dramas Completos en Archive.org (3,181+ dramas H.264 incluyendo Strong Woman Do Bong Soon completo), búsqueda mejorada en DoramasYT y extractor StreamWish integrado en DoramasYT.",
      html_url: `https://github.com/${REPO}/releases/tag/v0.2.12-android-tv`,
      assets: [
        { name: "EclipseTV-android-tv-v0.2.12-public.apk", browser_download_url: `https://github.com/${REPO}/releases/download/v0.2.12-android-tv/EclipseTV-android-tv-v0.2.12-public.apk` },
        { name: "EclipseTV-web-modern-v0.3.5.zip", browser_download_url: `https://github.com/${REPO}/releases/download/v0.2.12-android-tv/EclipseTV-web-modern-v0.3.5.zip` }
      ]
    },
    {
      tag_name: "v0.2.11-android-tv",
      name: "EclipseTV v0.2.11-android-tv (Botón Actualizar App in-app + Orsay v2.1.0)",
      published_at: "2026-12-21",
      body: "Botón directo 'Actualizar App' en Perfil / Diagnóstico (instalación in-app con PackageInstaller en Android TV/móvil y recarga limpia en Web), endpoint /api/version en los Workers y actualización de Samsung Orsay a AlfaTV v2.1.0 (DoramasYT + 9 fuentes + botón Actualizar App).",
      html_url: `https://github.com/${REPO}/releases/tag/v0.2.11-android-tv`,
      assets: [
        { name: "EclipseTV-android-tv-v0.2.11-public.apk", browser_download_url: `https://github.com/${REPO}/releases/download/v0.2.11-android-tv/EclipseTV-android-tv-v0.2.11-public.apk` },
        { name: "EclipseTV-web-modern-v0.3.4.zip", browser_download_url: `https://github.com/${REPO}/releases/download/v0.2.11-android-tv/EclipseTV-web-modern-v0.3.4.zip` }
      ]
    },
    {
      tag_name: "v0.2.10-android-tv",
      name: "EclipseTV v0.2.10-android-tv (IPTV en la nube + Filtros reactivos + Infinite Scroll + Audio HTTPS)",
      published_at: "2026-12-20",
      body: "Catálogo IPTV servido desde KV autenticado (/api/iptv-catalog) para APK público y web sin archivo local, filtros reactivos con backend y carga infinita (IntersectionObserver + botón D-Pad) en Cine y Música, URLs HTTPS para clientes modernos (preservando HTTP para Orsay), watchdog anti-bloqueo en Música y mejor feedback de carga.",
      html_url: `https://github.com/${REPO}/releases/tag/v0.2.10-android-tv`,
      assets: [
        { name: "EclipseTV-android-tv-v0.2.10-public.apk", browser_download_url: `https://github.com/${REPO}/releases/download/v0.2.10-android-tv/EclipseTV-android-tv-v0.2.10-public.apk` },
        { name: "EclipseTV-web-modern-v0.3.3.zip", browser_download_url: `https://github.com/${REPO}/releases/download/v0.2.10-android-tv/EclipseTV-web-modern-v0.3.3.zip` }
      ]
    },
    {
      tag_name: "v0.2.9-android-tv",
      name: "EclipseTV v0.2.9-android-tv (Login cifrado listo desde APK público)",
      published_at: "2026-12-20",
      body: "Proxy Cloudflare Pages Function en /api/auth/login (secreto AUTH_GATEWAY_URL) y authUrl por defecto en config.example.js para que el APK público y la versión web inicien sesión solo con el correo autorizado, sin exponer URLs de Workers.",
      html_url: `https://github.com/${REPO}/releases/tag/v0.2.9-android-tv`,
      assets: [
        { name: "EclipseTV-android-tv-v0.2.9-public.apk", browser_download_url: `https://github.com/${REPO}/releases/download/v0.2.9-android-tv/EclipseTV-android-tv-v0.2.9-public.apk` },
        { name: "EclipseTV-web-modern-v0.3.2.zip", browser_download_url: `https://github.com/${REPO}/releases/download/v0.2.9-android-tv/EclipseTV-web-modern-v0.3.2.zip` }
      ]
    },
    {
      tag_name: "v0.2.8-android-tv",
      name: "EclipseTV v0.2.8-android-tv (Perfiles Cifrados + 1 Worker/Perfil + Música HD)",
      published_at: "2026-12-20",
      body: "Inicio de sesión por correo cifrado (AES-256-GCM + HMAC-SHA256), 1 Worker dedicado por perfil con cuota diaria justa, ahorro de escrituras KV (throttle 60s) y carátulas de música en HD (iTunes/Deezer 400–1000px).",
      html_url: `https://github.com/${REPO}/releases/tag/v0.2.8-android-tv`,
      assets: [
        { name: "EclipseTV-android-tv-v0.2.8-public.apk", browser_download_url: `https://github.com/${REPO}/releases/download/v0.2.8-android-tv/EclipseTV-android-tv-v0.2.8-public.apk` },
        { name: "EclipseTV-web-modern-v0.3.1.zip", browser_download_url: `https://github.com/${REPO}/releases/download/v0.2.8-android-tv/EclipseTV-web-modern-v0.3.1.zip` }
      ]
    },
    {
      tag_name: "v0.2.7-android-tv",
      name: "EclipseTV v0.2.7-android-tv (6 UIs FigCraft + Multi-res + Web 1-Clic)",
      published_at: "2026-12-20",
      body: "5 nuevos estilos radicalmente distintos junto a Obsidian Glass (Minimal Pure, Brutalista Funcional, Solarpunk, Cyberpunk 2099, Hi-Fi 80s Fósforo), miniaturas multi-resolución y acceso directo a la app web en /app/.",
      html_url: `https://github.com/${REPO}/releases/tag/v0.2.7-android-tv`,
      assets: [
        { name: "EclipseTV-android-tv-v0.2.7-public.apk", browser_download_url: `https://github.com/${REPO}/releases/download/v0.2.7-android-tv/EclipseTV-android-tv-v0.2.7-public.apk` },
        { name: "EclipseTV-web-modern-v0.3.0.zip", browser_download_url: `https://github.com/${REPO}/releases/download/v0.2.7-android-tv/EclipseTV-web-modern-v0.3.0.zip` }
      ]
    },
    {
      tag_name: "v0.2.6-android-tv",
      name: "EclipseTV v0.2.6-android-tv",
      published_at: "2026-12-20",
      body: "Primera landing pública en Cloudflare Pages y compilación de APK sanitizado (--public).",
      html_url: `https://github.com/${REPO}/releases/tag/v0.2.6-android-tv`,
      assets: []
    },
    {
      tag_name: "v0.2.5-android-tv",
      name: "EclipseTV v0.2.5-android-tv",
      published_at: "2026-12-20",
      body: "Pestaña Doramas (K-Drama y J-Drama), DoramasYT, OpenSubtitles v3 automático y cajón multi-audio.",
      html_url: `https://github.com/${REPO}/releases/tag/v0.2.5-android-tv`,
      assets: []
    }
  ];

  const UI_SYSTEMS = [
    {
      id: "obsidian-glass",
      num: "01",
      name: "Obsidian Glass",
      short: "Obsidian",
      tagline: "Bento translúcido obsidiana con dock lateral flotante",
      layout: "Dock flotante izq · Bento 2 col",
      fonts: "Montserrat",
      img: "assets/themes/obsidian-glass.png",
      contrast: { text: "18.14:1 AAA", muted: "10.25:1 AAA", accent: "9.27:1 AAA", btn: "17.17:1 AAA" },
      colors: ["#0a0907", "#181511", "#f7f4ef", "#f59e0b"],
      notes: [
        "Doble anillo de foco (blanco + halo ámbar) visible a 3 m",
        "Miniaturas adaptativas: w185 en listas, w342 en tarjetas, w1280 en Hero",
        "Scrims degradados garantizan lectura sobre arte fotográfico"
      ]
    },
    {
      id: "minimal-media",
      num: "02",
      name: "Minimal Pure",
      short: "Minimal",
      tagline: "Solo imagen y texto suave, cero cajas con bordes y mucho aire",
      layout: "Tipográfico sin bordes · Lienzo abierto",
      fonts: "Liberation Serif + Noto Sans",
      img: "assets/themes/minimal-media.png",
      contrast: { text: "16.84:1 AAA", muted: "7.69:1 AAA", accent: "14.44:1 AAA", btn: "16.84:1 AAA" },
      colors: ["#101012", "#f3f1ec", "#aaa49b", "#e5e0d5"],
      notes: [
        "Cero bordes, cero ruido de cajas y amplio espacio negativo",
        "Tipografía serena de alto contraste fuera de las imágenes",
        "Foco sutil e inequívoco mediante subrayado luminoso + escala suave"
      ]
    },
    {
      id: "brutalist-func",
      num: "03",
      name: "Brutalista Funcional",
      short: "Brutalista",
      tagline: "Tema diurno en hormigón/papel, grilla 3px y rojo señal",
      layout: "Claro papel · Grilla 3px · [01]..[06]",
      fonts: "Liberation Sans + JetBrains Mono",
      img: "assets/themes/brutalist-func.png",
      contrast: { text: "16.17:1 AAA", muted: "8.88:1 AAA", accent: "5.47:1 AA", btn: "16.17:1 AAA" },
      colors: ["#edeae2", "#f7f5ef", "#0d0d0d", "#d92000"],
      notes: [
        "Polaridad clara (papel/hormigón) ideal para salas muy iluminadas",
        "Contraste tinta sobre papel 16.17:1 AAA y cero desenfoque",
        "Jerarquía tabular estricta con esquinas 0px y sombra dura 4px"
      ]
    },
    {
      id: "solarpunk-bio",
      num: "04",
      name: "Solarpunk",
      short: "Solarpunk",
      tagline: "Invernadero luminoso, arcos botánicos, esmeralda y ámbar solar",
      layout: "Claro botánico · Arcos/hoja orgánicos",
      fonts: "Liberation Serif + Noto Sans",
      img: "assets/themes/solarpunk-bio.png",
      contrast: { text: "13.56:1 AAA", muted: "6.50:1 AA", accent: "5.97:1 AA", btn: "6.43:1 AA" },
      colors: ["#edf5ea", "#f9fcf7", "#122b1e", "#156a3b", "#c46d0a"],
      notes: [
        "Paleta botánica diurna relajante para lectura prolongada",
        "Verde bosque #122B1E sobre crema salvia #EDF5EA (13.56:1 AAA)",
        "Formas orgánicas de hoja con bordes suaves y luz cálida"
      ]
    },
    {
      id: "cyberpunk-net",
      num: "05",
      name: "Cyberpunk 2099",
      short: "Cyberpunk",
      tagline: "Red neuronal nocturna, cortes 45°, scanlines y neón cian/magenta",
      layout: "HUD biselado · Scanlines CRT · Rail SYS",
      fonts: "Montserrat + JetBrains Mono",
      img: "assets/themes/cyberpunk-net.png",
      contrast: { text: "19.96:1 AAA", muted: "14.84:1 AAA", accent: "14.64:1 AAA", btn: "17.06:1 AAA" },
      colors: ["#04020a", "#0b0618", "#00f0ff", "#ff1f8f", "#fcee0a"],
      notes: [
        "Brillo neón sobre vacío absoluto #04020A (> 14:1 AAA en cian/amarillo)",
        "Esquinas biseladas con clip-path y sombra cromática magenta/cian",
        "Textura scanline sutil que conserva legibilidad total"
      ]
    },
    {
      id: "retro-hifi-80s",
      num: "06",
      name: "Hi-Fi 80s Fósforo",
      short: "Hi-Fi 80s",
      tagline: "Deck estéreo de los 80 en aluminio cepillado con displays VFD de fósforo",
      layout: "Chasis nogal/aluminio · VFD · VU Meter",
      fonts: "JetBrains Mono",
      img: "assets/themes/retro-hifi-80s.png",
      contrast: { text: "13.28:1 AAA", muted: "11.98:1 AAA", accent: "9.17:1 AAA", btn: "15.06:1 AAA" },
      colors: ["#181a1c", "#030b06", "#4dff88", "#ffaa2b", "#5a331c"],
      notes: [
        "Displays de vidrio negro con fósforo verde #4DFF88 (13.28:1 AAA)",
        "Vúmetros estéreo LED y botones físicos biselados con LED ámbar",
        "Cero blur, máxima nitidez técnica estilo Sony/Pioneer/Technics"
      ]
    }
  ];

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s || "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[m]));

  function selectUi(id) {
    const u = UI_SYSTEMS.find((x) => x.id === id) || UI_SYSTEMS[0];
    document.querySelectorAll(".themeTabBtn").forEach((b) => {
      const act = b.dataset.id === u.id;
      b.classList.toggle("active", act);
      b.setAttribute("aria-selected", String(act));
    });
    $("#uiStageImg").src = u.img;
    $("#uiStageImg").alt = `Diseño FigCraft: ${u.name}`;
    $("#uiLayoutBadge").textContent = u.layout;
    $("#uiTitle").textContent = `${u.num} · ${u.name}`;
    $("#uiTagline").textContent = u.tagline;
    $("#uiFontsMeta").textContent = `Tipografía: ${u.fonts}`;
    $("#heroPreviewImg").src = u.img;
    $("#heroPreviewLabel").textContent = `${u.num} · ${u.name} — ${u.contrast.text}`;
    $("#uiTryBtn").href = `app/?ui=${encodeURIComponent(u.id)}`;

    $("#uiMetrics").innerHTML = [
      ["Texto / Fondo", u.contrast.text],
      ["Secundario", u.contrast.muted],
      ["Acento / Fondo", u.contrast.accent],
      ["Botón Primario", u.contrast.btn]
    ].map(([k, v]) => `<div class="metricBox"><small>${k}</small><strong>${v}</strong></div>`).join("");

    $("#uiPalette").innerHTML = u.colors
      .map((c) => `<span class="swatch"><i style="background:${c}"></i>${c}</span>`)
      .join("");

    $("#uiA11yList").innerHTML = u.notes.map((n) => `<li>${esc(n)}</li>`).join("");
  }

  function renderUiTabs() {
    const wrap = $("#uiTabs");
    wrap.innerHTML = UI_SYSTEMS.map((u, idx) => `
      <button class="themeTabBtn ${idx === 0 ? "active" : ""}" type="button" role="tab" aria-selected="${idx === 0}" data-id="${u.id}">
        <strong>${u.num} · ${esc(u.short)}</strong>
        <span>${esc(u.contrast.text)}</span>
      </button>
    `).join("");
    wrap.querySelectorAll(".themeTabBtn").forEach((btn) => {
      btn.addEventListener("click", () => selectUi(btn.dataset.id));
    });
    selectUi(UI_SYSTEMS[0].id);
  }

  function renderReleases(list, sourceLabel) {
    $("#releaseStatus").textContent = sourceLabel;
    const el = $("#releaseList");
    if (!list.length) {
      el.innerHTML = `<div class="card">No se encontraron releases todavía.</div>`;
      return;
    }
    const latestApkRel = list.find((r) => (r.assets || []).some((a) => a.name.endsWith(".apk")));
    if (latestApkRel) {
      const apkAsset = latestApkRel.assets.find((a) => a.name.endsWith(".apk"));
      if (apkAsset) {
        $("#heroLatestTag").textContent = latestApkRel.tag_name;
        $("#apkVerBadge").textContent = latestApkRel.tag_name;
        $("#ctaApk").href = apkAsset.browser_download_url;
        $("#cardApkLink").href = apkAsset.browser_download_url;
      }
    }
    const latestWebRel = list.find((r) => (r.assets || []).some((a) => a.name.includes("web-modern") && a.name.endsWith(".zip")));
    if (latestWebRel) {
      const webAsset = latestWebRel.assets.find((a) => a.name.includes("web-modern") && a.name.endsWith(".zip"));
      if (webAsset) {
        const vm = webAsset.name.match(/v(\d+\.\d+\.\d+)/);
        if (vm) $("#webVerBadge").textContent = `v${vm[1]}-web`;
        $("#ctaWeb").href = webAsset.browser_download_url;
        $("#cardWebLink").href = webAsset.browser_download_url;
      }
    }

    el.innerHTML = list.slice(0, 12).map((r, i) => {
      const date = (r.published_at || "").slice(0, 10);
      const summary = String(r.body || "").replace(/[#*`>]/g, "").split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 2).join(" ");
      const assetBtns = (r.assets || []).map((a) =>
        `<a class="btn btnOutline btnSm" href="${esc(a.browser_download_url)}">↓ ${esc(a.name)}</a>`
      ).join("");
      return `
        <article class="card releaseRow">
          <div class="releaseMeta">
            <h3>
              <span class="mono">${esc(r.tag_name)}</span>
              ${i === 0 ? `<span class="badge live">LATEST</span>` : ""}
              <span class="mono muted" style="font-size:12px;">${esc(date)}</span>
            </h3>
            <p>${esc(summary || r.name || r.tag_name)}</p>
          </div>
          <div class="releaseAssets">
            ${assetBtns}
            <a class="btn btnGhost btnSm" href="${esc(r.html_url)}" target="_blank" rel="noopener">Notas ↗</a>
          </div>
        </article>
      `;
    }).join("");
  }

  async function loadReleases() {
    renderReleases(FALLBACK_RELEASES, "respaldo local");
    try {
      const res = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=15`, {
        headers: { Accept: "application/vnd.github+json" }
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data) && data.length) {
        renderReleases(data, "en vivo · GitHub API");
      }
    } catch {
      /* mantener fallback estático */
    }
  }

  function initHcToggle() {
    const btn = $("#hcToggle");
    try {
      if (localStorage.getItem("eclipsetv_landing_hc") === "1") {
        document.documentElement.classList.add("hc");
        btn.setAttribute("aria-pressed", "true");
      }
    } catch { /* ignore */ }
    btn.addEventListener("click", () => {
      const on = document.documentElement.classList.toggle("hc");
      btn.setAttribute("aria-pressed", String(on));
      try { localStorage.setItem("eclipsetv_landing_hc", on ? "1" : "0"); } catch { /* ignore */ }
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    renderUiTabs();
    initHcToggle();
    loadReleases();
  });
})();
