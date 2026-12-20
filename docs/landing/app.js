/* EclipseTV Landing — Galería FigCraft + Sync dinámico con GitHub Releases */
(() => {
  "use strict";

  const REPO = "juantomoo/EclipseTV";
  const FALLBACK_RELEASES = [
    {
      tag_name: "v0.2.6-android-tv",
      name: "EclipseTV v0.2.6-android-tv (5 UIs FigCraft + APK Público)",
      published_at: "2026-12-20",
      body: "5 sistemas de UI accesibles diseñados en FigCraft (WCAG 2.2 AAA), selector visual en Ajustes, formulario de servidor opcional y APK público sanitizado.",
      html_url: `https://github.com/${REPO}/releases/tag/v0.2.6-android-tv`,
      assets: [
        { name: "EclipseTV-android-tv-v0.2.6-public.apk", browser_download_url: `https://github.com/${REPO}/releases/download/v0.2.6-android-tv/EclipseTV-android-tv-v0.2.6-public.apk` },
        { name: "EclipseTV-web-modern-v0.2.0.zip", browser_download_url: `https://github.com/${REPO}/releases/download/v0.2.6-android-tv/EclipseTV-web-modern-v0.2.0.zip` }
      ]
    },
    {
      tag_name: "v0.2.5-android-tv",
      name: "EclipseTV v0.2.5-android-tv",
      published_at: "2026-12-20",
      body: "Pestaña Doramas (K-Drama y J-Drama) con DoramasYT, subtítulos automáticos OpenSubtitles v3 + Cinemeta y cajón multi-audio con resume.",
      html_url: `https://github.com/${REPO}/releases/tag/v0.2.5-android-tv`,
      assets: [{ name: "EclipseTV-web-modern-v0.1.0.zip", browser_download_url: `https://github.com/${REPO}/releases/download/v0.2.5-android-tv/EclipseTV-web-modern-v0.1.0.zip` }]
    },
    {
      tag_name: "v0.2.4-android-tv",
      name: "EclipseTV v0.2.4-android-tv",
      published_at: "2026-12-19",
      body: "18 filas de géneros musicales en EclipseMusic, impulso de un botón y Auto-Run B en EclipseArcade.",
      html_url: `https://github.com/${REPO}/releases/tag/v0.2.4-android-tv`,
      assets: []
    },
    {
      tag_name: "v0.2.3-android-tv",
      name: "EclipseTV v0.2.3-android-tv",
      published_at: "2026-12-19",
      body: "Desplegable único de géneros musicales, carga rápida pista 0 y captura nativa de teclas de control remoto en Arcade.",
      html_url: `https://github.com/${REPO}/releases/tag/v0.2.3-android-tv`,
      assets: []
    },
    {
      tag_name: "v0.2.2-android-tv",
      name: "EclipseTV v0.2.2-android-tv",
      published_at: "2026-12-19",
      body: "Filtros TV unificados, prioridad MusicMP3, letras idempotentes, Atari Javatari y MS-DOS embed.",
      html_url: `https://github.com/${REPO}/releases/tag/v0.2.2-android-tv`,
      assets: []
    },
    {
      tag_name: "v0.2.1-android-tv",
      name: "EclipseTV v0.2.1-android-tv",
      published_at: "2026-12-19",
      body: "Navegación D-Pad matricial, modal de búsqueda tras nav, stage musical completo y letras en capa superior.",
      html_url: `https://github.com/${REPO}/releases/tag/v0.2.1-android-tv`,
      assets: []
    },
    {
      tag_name: "v0.2.0-android-tv",
      name: "EclipseTV v0.2.0-android-tv",
      published_at: "2026-12-19",
      body: "Primera compilación nativa APK sin Gradle (co.eclipsetv.app) con banner Leanback y logs remotos.",
      html_url: `https://github.com/${REPO}/releases/tag/v0.2.0-android-tv`,
      assets: []
    },
    {
      tag_name: "v0.1.0-web",
      name: "EclipseTV v0.1.0-web (Prototipo Obsidian Glass)",
      published_at: "2026-12-19",
      body: "Arquitectura multi-target inicial, interfaz Obsidian Glass y plantilla IPTV sanitizada.",
      html_url: `https://github.com/${REPO}/releases/tag/v0.1.0-web`,
      assets: []
    }
  ];

  const UI_SYSTEMS = [
    {
      id: "obsidian-glass",
      num: "01",
      name: "Obsidian Glass",
      short: "Obsidian",
      tagline: "Bento translúcido con dock lateral flotante",
      layout: "Dock lateral flotante · Bento 2 col",
      fonts: "Montserrat",
      img: "assets/themes/obsidian-glass.png",
      contrast: { text: "18.14:1 AAA", muted: "10.25:1 AAA", accent: "9.27:1 AAA", btn: "17.17:1 AAA" },
      colors: ["#0a0907", "#181511", "#f7f4ef", "#f59e0b"],
      notes: [
        "Doble anillo de foco (blanco + halo ámbar) visible a 3 m",
        "Scrims degradados garantizan lectura sobre arte fotográfico",
        "Etiquetas de estado con color + texto (VIENDO / VISTO)"
      ]
    },
    {
      id: "cinema-editorial",
      num: "02",
      name: "Cinema Editorial",
      short: "Editorial",
      tagline: "Galería de autor con cabecera superior y hero dividido",
      layout: "Barra superior horizontal · Hero 44/56 · 2:3",
      fonts: "Liberation Serif + Noto Sans",
      img: "assets/themes/cinema-editorial.png",
      contrast: { text: "17.14:1 AAA", muted: "9.25:1 AAA", accent: "11.37:1 AAA", btn: "11.20:1 AAA" },
      colors: ["#0c0e12", "#151922", "#f5f1e8", "#e6c27a"],
      notes: [
        "Títulos y años fuera de la imagen (cero ruido sobre pósters)",
        "Sin desenfoques costosos: 60 fps fluidos en TVs modestos",
        "Ritmo serif/sans optimizado para lectura pausada de sinopsis"
      ]
    },
    {
      id: "nordic-studio",
      num: "03",
      name: "Nordic Studio",
      short: "Nordic",
      tagline: "Sidebar etiquetada y escala amplia para 10-foot UI",
      layout: "Sidebar expandida (204 px) · 3-up grandes",
      fonts: "Noto Sans (10-ft)",
      img: "assets/themes/nordic-studio.png",
      contrast: { text: "17.09:1 AAA", muted: "10.59:1 AAA", accent: "8.74:1 AAA", btn: "8.60:1 AAA" },
      colors: ["#0b1220", "#142033", "#f1f5f9", "#38bdf8"],
      notes: [
        "Icono + nombre completo siempre visibles en la barra lateral",
        "Objetivos de foco grandes (≥ 48–52 px) para distancia de sofá",
        "Rejilla 3-up amplia que reduce carga cognitiva y errores D-Pad"
      ]
    },
    {
      id: "high-contrast-a11y",
      num: "04",
      name: "Acceso Total AAA",
      short: "Acceso AAA",
      tagline: "OLED negro puro, foco amarillo seguridad y cero movimiento",
      layout: "Dock inferior fijo · Bordes sólidos · Sin blur",
      fonts: "DejaVu Sans Bold",
      img: "assets/themes/high-contrast-a11y.png",
      contrast: { text: "21.00:1 AAA", muted: "16.67:1 AAA", accent: "16.57:1 AAA", btn: "16.57:1 AAA" },
      colors: ["#000000", "#121212", "#ffffff", "#ffe600"],
      notes: [
        "Contraste máximo WCAG 2.2 AAA (21:1 texto / 16.57:1 amarillo)",
        "Cero transparencias y cero animaciones (apto fotosensibilidad)",
        "Apto daltonismo: bordes + iconos + texto explícito (▶ / ✓ / ●)"
      ]
    },
    {
      id: "broadcast-kinetic",
      num: "05",
      name: "Broadcast Kinetic",
      short: "Broadcast",
      tagline: "Canal cultural con rail derecho y tipografía monoespaciada",
      layout: "Rail vertical derecho · 16:9 · Sombra sólida",
      fonts: "Montserrat + JetBrains Mono",
      img: "assets/themes/broadcast-kinetic.png",
      contrast: { text: "18.87:1 AAA", muted: "11.00:1 AAA", accent: "15.92:1 AAA", btn: "7.01:1 AAA" },
      colors: ["#080a14", "#101426", "#f8fafc", "#ff6b4a", "#d4f542"],
      notes: [
        "Bordes geométricos 4 px y sombra sólida de foco instantánea",
        "Metadatos en fuente monoespaciada (HD · ES · EN VIVO)",
        "Rail derecho prioriza lectura izquierda-derecha del contenido"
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
    // Update hero/card links if latest release has APK/ZIP assets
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
