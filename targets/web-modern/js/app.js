/* EclipseTV v0.1.0-web — Unified Obsidian Glass App (TV, Live IPTV, Music, Arcade)
 * Compatible with Android TV / Google TV WebView (Chromium 90+), desktop & mobile browsers.
 * Reads runtime config from window.ECLIPSE_CONFIG (config.example.js + optional config.local.js).
 */
(() => {
  "use strict";

  const CFG = Object.assign(
    {
      appName: "EclipseTV",
      version: "0.3.6-web",
      target: "web-modern",
      authUrl: "https://eclipsetv.pages.dev/api/auth/login",
      hubUrl: "",
      iptvRelayUrl: "",
      accessKey: "",
      profileModeDefault: "auto",
      enableRemoteLogs: false
    },
    window.ECLIPSE_CONFIG || {}
  );
  if (window.EclipseNative && typeof window.EclipseNative.getAppVersion === "function") {
    try {
      CFG.version = window.EclipseNative.getAppVersion() || CFG.version;
      CFG.target = "android-tv";
    } catch { /* ignore */ }
  }

  const STORE_KEY = "eclipsetv_store_v1";
  const DEV_ID_KEY = "eclipsetv_device_id";
  const PROF_MODE_KEY = "eclipsetv_profile_mode";
  const UI_THEME_KEY = "eclipsetv_ui_theme";
  const CUSTOM_CFG_KEY = "eclipsetv_custom_backend";
  const ART_CACHE_KEY = "eclipsetv_art_cache_v2";
  const IPTV_CACHE_KEY = "eclipsetv_iptv_cache_v1";
  const IPTV_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

  function loadCachedIptvCatalog() {
    if (Array.isArray(window.ECLIPSE_IPTV_CATALOG) && window.ECLIPSE_IPTV_CATALOG.length) {
      return window.ECLIPSE_IPTV_CATALOG;
    }
    try {
      const raw = localStorage.getItem(IPTV_CACHE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.categories) && parsed.categories.length) {
        if (!parsed.ts || (Date.now() - parsed.ts < IPTV_CACHE_TTL_MS)) {
          return parsed.categories;
        }
      }
    } catch { /* ignore */ }
    return [];
  }

  function normalizeStreamUrl(u) {
    if (!u) return "";
    let s = String(u).trim();
    if (CFG.target !== "samsung-orsay" && /^http:\/\/[^/]+\.workers\.dev\//i.test(s)) {
      s = s.replace(/^http:\/\//i, "https://");
    }
    return s;
  }

  // Persistent HD Music Artwork Cache (replaces 70x70px MusicMP3/GoldenMP3 covers with 400px/1000px Apple/Deezer art)
  let artCache = {};
  try {
    const rawArt = localStorage.getItem(ART_CACHE_KEY);
    if (rawArt) artCache = JSON.parse(rawArt) || {};
  } catch { artCache = {}; }
  let artCacheTimer = null;
  function saveArtCacheSoon() {
    clearTimeout(artCacheTimer);
    artCacheTimer = setTimeout(() => {
      try {
        const keys = Object.keys(artCache);
        if (keys.length > 360) {
          keys.slice(0, keys.length - 300).forEach((k) => delete artCache[k]);
        }
        localStorage.setItem(ART_CACHE_KEY, JSON.stringify(artCache));
      } catch { /* ignore */ }
    }, 800);
  }

  function isMusicArtLowRes(item) {
    if (!item) return false;
    const src = String(item.src || "").toLowerCase();
    const p = String(item.poster || item.cover || "").toLowerCase();
    if (p.includes("mzstatic.com") || p.includes("dzcdn.net") || p.includes("image.tmdb.org")) return false;
    return src === "musicmp3" || src === "goldenmp3" || p.includes("musicmp3") || p.includes("goldenmp3");
  }

  function musicArtCacheKey(item) {
    const a = String(item.artist || "").replace(/\([^)]*\)/g, "").trim().toLowerCase();
    const t = String(item.album || item.title || "").replace(/\([^)]*\)|\[[^\]]*\]/g, "").trim().toLowerCase();
    const k = `${a}|${t}`.slice(0, 96);
    return k === "|" ? "" : k;
  }

  function pickTierFromArtObj(art, tier) {
    if (!art || typeof art !== "object") return "";
    if (tier === "thumb") return art.thumb || art.card || art.hd || "";
    if (tier === "hero" || tier === "hd") return art.hd || art.card || art.thumb || "";
    return art.card || art.hd || art.thumb || "";
  }

  const artInflight = new Map();
  let artQueue = [];
  let artActive = 0;
  function runArtQueue() {
    while (artActive < 3 && artQueue.length) {
      const job = artQueue.shift();
      artActive++;
      job().finally(() => {
        artActive--;
        runArtQueue();
      });
    }
  }

  async function resolveHdMusicArt(item) {
    const key = musicArtCacheKey(item);
    if (!key) return null;
    if (artCache[key] && (artCache[key].hd || artCache[key].miss)) {
      return artCache[key].miss ? null : artCache[key];
    }
    if (artInflight.has(key)) return artInflight.get(key);

    const p = new Promise((resolve) => {
      artQueue.push(async () => {
        const cleanA = String(item.artist || "").replace(/\([^)]*\)/g, "").trim();
        const cleanT = String(item.album || item.title || "").replace(/\([^)]*\)|\[[^\]]*\]/g, "").trim();
        const term = [cleanA && cleanA.toLowerCase() !== "musicmp3" ? cleanA : "", cleanT].filter(Boolean).join(" ").trim();
        if (!term) { resolve(null); return; }
        let out = null;
        // 1) Direct iTunes Search API (official CORS *, zero Worker quota spent!)
        try {
          const r = await fetch(`https://itunes.apple.com/search?entity=album&limit=4&term=${encodeURIComponent(term)}`);
          if (r.ok) {
            const d = await r.json();
            const list = Array.isArray(d.results) ? d.results : [];
            const normArt = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
            const tNorm = normArt(cleanT);
            const aNorm = normArt(cleanA && cleanA.toLowerCase() !== "musicmp3" ? cleanA : "");
            const artistOk = (an) => !aNorm || an === aNorm || an.includes(aNorm) || aNorm.includes(an);
            const titleOk = (cn) => !tNorm || cn === tNorm || cn.includes(tNorm) || tNorm.includes(cn);
            const best = list.find((x) => {
              const cn = normArt(x.collectionName);
              const an = normArt(x.artistName);
              return artistOk(an) && titleOk(cn);
            }) || list.find((x) => {
              const an = normArt(x.artistName);
              return aNorm.length >= 2 && artistOk(an);
            }) || null;
            if (best && best.artworkUrl100) {
              const base = String(best.artworkUrl100);
              out = {
                thumb: base.replace(/100x100bb/i, "180x180bb"),
                card: base.replace(/100x100bb/i, "400x400bb"),
                hd: base.replace(/100x100bb/i, "1000x1000bb"),
                source: "itunes"
              };
            }
          }
        } catch { /* fallback to Worker /music/art */ }

        // 2) Fallback to Worker /music/art (iTunes + Deezer 1000x1000, Edge-cached 7 days)
        if (!out && isConfigured()) {
          try {
            const r2 = await apiJson(`/music/art?artist=${encodeURIComponent(cleanA)}&album=${encodeURIComponent(cleanT)}`, { timeout: 8000 });
            if (r2 && r2.ok && r2.hd) {
              out = { thumb: r2.thumb || r2.card, card: r2.card || r2.hd, hd: r2.hd, source: r2.source || "worker" };
            }
          } catch { /* ignore */ }
        }

        if (out && out.hd) {
          artCache[key] = out;
          saveArtCacheSoon();
          resolve(out);
        } else {
          artCache[key] = { miss: 1, ts: Date.now() };
          saveArtCacheSoon();
          resolve(null);
        }
      });
      runArtQueue();
    });
    artInflight.set(key, p);
    p.finally(() => artInflight.delete(key));
    return p;
  }

  function hydrateHdMusicArt(imgEl, item, tier = "card", alsoBgEl = null) {
    if (!imgEl || !item || !isMusicArtLowRes(item)) return;
    const key = musicArtCacheKey(item);
    const cached = key && artCache[key];
    if (cached && cached.hd) {
      const url = pickTierFromArtObj(cached, tier);
      if (url) {
        imgEl.src = url;
        if (alsoBgEl) alsoBgEl.style.backgroundImage = `url("${url}")`;
      }
      return;
    }
    resolveHdMusicArt(item).then((art) => {
      if (!art) return;
      const url = pickTierFromArtObj(art, tier);
      if (!url) return;
      if (document.contains(imgEl)) imgEl.src = url;
      if (alsoBgEl && document.contains(alsoBgEl)) alsoBgEl.style.backgroundImage = `url("${url}")`;
    });
  }

  function maskEmail(email) {
    const parts = String(email || "").split("@");
    if (parts.length !== 2) return "";
    const local = parts[0];
    return `${local.slice(0, Math.min(2, local.length))}***@${parts[1]}`;
  }

  const UI_THEMES = [
    {
      id: "obsidian-glass",
      name: "Obsidian Glass",
      ratio: "18.1:1 AAA",
      layout: "Dock flotante izq · Bento 2 col",
      font: "Montserrat",
      desc: "Cristal cálido obsidiana con halo ámbar, scrims y foco doble.",
      preview: "assets/themes/obsidian-glass.png"
    },
    {
      id: "minimal-media",
      name: "Minimal Pure",
      ratio: "16.8:1 AAA",
      layout: "Sin bordes · Solo media y texto · Aire",
      font: "Liberation Serif + Noto Sans",
      desc: "Cero cajas con bordes, tipografías suaves y amplio espacio negativo.",
      preview: "assets/themes/minimal-media.png"
    },
    {
      id: "brutalist-func",
      name: "Brutalista Funcional",
      ratio: "16.2:1 AAA",
      layout: "Claro papel · Grilla 3px · Índices [01]",
      font: "Liberation Sans + JetBrains Mono",
      desc: "Hormigón/papel diurno, esquinas 0px, sombra dura y rojo señal.",
      preview: "assets/themes/brutalist-func.png"
    },
    {
      id: "solarpunk-bio",
      name: "Solarpunk",
      ratio: "13.6:1 AAA",
      layout: "Claro botánico · Arcos/hoja · Cápsula",
      font: "Liberation Serif + Noto Sans",
      desc: "Invernadero luminoso salvia, esmeralda orgánico y ámbar solar.",
      preview: "assets/themes/solarpunk-bio.png"
    },
    {
      id: "cyberpunk-net",
      name: "Cyberpunk 2099",
      ratio: "20.0:1 AAA",
      layout: "HUD biselado · Scanlines · Rail SYS",
      font: "Montserrat + JetBrains Mono",
      desc: "Vacío neón, cortes diagonales 45°, cian/magenta/amarillo tóxico.",
      preview: "assets/themes/cyberpunk-net.png"
    },
    {
      id: "retro-hifi-80s",
      name: "Hi-Fi 80s Fósforo",
      ratio: "13.3:1 AAA",
      layout: "Chasis aluminio · VFD · VU Meter",
      font: "JetBrains Mono",
      desc: "Estéreo 80s con nogal, teclas biseladas y fósforo verde/ámbar.",
      preview: "assets/themes/retro-hifi-80s.png"
    }
  ];

  // Multi-tier thumbnail resolution helper:
  // "thumb" -> low-res fast load (w185 / 180px)
  // "card"  -> medium card-res (w342 / 340px)
  // "hd"    -> high-res detail/wide/music stage (w780 / 600px)
  // "hero"  -> full-res hero banner (w1280 / 1280x720 / portada)
  function rewriteImgTier(rawUrl, tier) {
    if (!rawUrl) return "";
    let u = String(rawUrl).trim();
    if (u.startsWith("assets/") || u.startsWith("data:")) return u;
    if (u.includes("image.tmdb.org/t/p/")) {
      const sz = tier === "thumb" ? "w185" : tier === "card" ? "w342" : tier === "hd" ? "w780" : "w1280";
      return u.replace(/\/t\/p\/(?:w\d+|original)\//, `/t/p/${sz}/`);
    }
    if (u.includes("images.pluto.tv/")) {
      const base = u.split("?")[0];
      if (tier === "thumb") return `${base}?w=180&h=260&fit=fill&fm=jpg&q=70`;
      if (tier === "card") return `${base}?w=340&h=490&fit=fill&fm=jpg&q=78`;
      if (tier === "hd") return `${base}?w=720&h=720&fit=fill&fm=jpg&q=85`;
      return `${base}?w=1280&h=720&fit=fill&fm=jpg&q=86`;
    }
    if (u.includes("mzstatic.com/image/thumb/")) {
      const sz = tier === "thumb" ? "150x150bb" : tier === "card" ? "400x400bb" : tier === "hd" ? "600x600bb" : "1000x1000bb";
      return u.replace(/\/\d+x\d+bb(\.\w+)$/, `/${sz}$1`);
    }
    if (u.includes("doramasyt.com/thumbs/")) {
      if (tier === "hero" || tier === "hd") return u.replace("/thumbs/imagen/", "/thumbs/portada/");
      return u.replace("/thumbs/portada/", "/thumbs/imagen/");
    }
    return u;
  }

  function pickImgUrl(item, tier = "card") {
    if (!item) return "";
    if (tier === "thumb") return rewriteImgTier(item.thumb || item.poster || item.cover || "", "thumb");
    if (tier === "hero") return rewriteImgTier(item.backdrop || item.posterHd || item.poster || item.cover || "", "hero");
    if (tier === "hd") return rewriteImgTier(item.posterHd || item.backdrop || item.poster || item.cover || "", "hd");
    return rewriteImgTier(item.poster || item.cover || item.backdrop || "", "card");
  }

  function imgFallbackUrl(item) {
    return safeUrl((item && (item.poster || item.cover || item.thumb)) || "");
  }

  function imgFallbackAttr(item) {
    const fb = imgFallbackUrl(item);
    if (!fb) return `onerror="this.remove()"`;
    return `data-fb="${esc(fb)}" onerror="if(this.dataset.fb && this.src!==this.dataset.fb){var f=this.dataset.fb;this.dataset.fb='';this.src=f;}else{this.remove();}"`;
  }

  function buildDemoHub(tab) {
    const demoItems = [
      { id: "demo-1", src: "demo", srcLabel: "Showcase", type: "movie", title: "Horizonte Cero", year: "2026", meta: "Ciencia Ficción · Dual HD · Sub ES", desc: "Modo vista previa web: cambia entre los 6 sistemas de interfaz diseñados en FigCraft. Conecta tu Worker en Perfil → Servidor para streaming en vivo.", poster: "assets/themes/obsidian-glass.png", backdrop: "assets/themes/obsidian-glass.png" },
      { id: "demo-2", src: "demo", srcLabel: "Showcase", type: "series", title: "La casa de la marea lenta", year: "2026", meta: "Minimal Pure · Drama · 2.39:1", desc: "Sin cajas ni ruido visual: imagen limpia, tipografía serena y espacio para el contenido.", poster: "assets/themes/minimal-media.png", backdrop: "assets/themes/minimal-media.png" },
      { id: "demo-3", src: "demo", srcLabel: "Showcase", type: "movie", title: "Estación Concreto", year: "2026", meta: "Brutalista · Documental · HD", desc: "Grilla estricta de alto contraste en papel/hormigón y acentos rojo señal.", poster: "assets/themes/brutalist-func.png", backdrop: "assets/themes/brutalist-func.png" },
      { id: "demo-4", src: "demo", srcLabel: "Showcase", type: "series", title: "Ciudad de los Invernaderos", year: "2026", meta: "Solarpunk · Serie · T1", desc: "Arquitectura botánica, luz solar, arcos orgánicos y lectura descansada.", poster: "assets/themes/solarpunk-bio.png", backdrop: "assets/themes/solarpunk-bio.png" },
      { id: "demo-5", src: "demo", srcLabel: "Showcase", type: "series", title: "Protocolo Neón 2099", year: "2026", meta: "Cyberpunk · Sci-Fi · Sub CC", desc: "Cortes diagonales, scanlines sutiles y neón cian/magenta de alto contraste.", poster: "assets/themes/cyberpunk-net.png", backdrop: "assets/themes/cyberpunk-net.png" },
      { id: "demo-6", src: "demo", srcLabel: "Showcase", type: "music", title: "Noche de Fósforo Verde", year: "1984", meta: "Hi-Fi 80s · Stereo Deck", desc: "Displays VFD de vidrio negro, vúmetros LED y controles físicos de aluminio.", poster: "assets/themes/retro-hifi-80s.png", backdrop: "assets/themes/retro-hifi-80s.png" }
    ];
    return {
      ok: true,
      demo: true,
      hero: demoItems,
      shelves: [
        { title: "Estrenos Showcase (conecta tu servidor en Perfil)", items: demoItems.slice(0, 4) },
        { title: "Vista previa de los 6 sistemas UI (" + tab + ")", items: demoItems.slice(1, 5) },
        { title: "Colección destacada", items: demoItems.slice(2, 6) }
      ]
    };
  }

  // Apply optional profile/backend override saved from Settings (encrypted-email login or custom Worker)
  try {
    const savedBackend = JSON.parse(localStorage.getItem(CUSTOM_CFG_KEY) || "null");
    if (savedBackend && typeof savedBackend === "object") {
      if (savedBackend.hubUrl) CFG.hubUrl = String(savedBackend.hubUrl).trim();
      if (savedBackend.accessKey) CFG.accessKey = String(savedBackend.accessKey).trim();
      if (savedBackend.profileId) CFG.profileId = String(savedBackend.profileId).trim();
      if (savedBackend.profileLabel) CFG.profileLabel = String(savedBackend.profileLabel).trim();
      if (savedBackend.emailMasked) CFG.emailMasked = String(savedBackend.emailMasked).trim();
      if (savedBackend.dailyLimit) CFG.dailyLimit = Number(savedBackend.dailyLimit) || 0;
    }
  } catch { /* ignore */ }

  function getSavedThemeId() {
    try {
      const qUi = new URLSearchParams(window.location.search).get("ui") || "";
      if (qUi && UI_THEMES.some((t) => t.id === qUi)) {
        try { localStorage.setItem(UI_THEME_KEY, qUi); } catch { /* ignore */ }
        return qUi;
      }
      const id = localStorage.getItem(UI_THEME_KEY) || "";
      if (UI_THEMES.some((t) => t.id === id)) return id;
    } catch { /* ignore */ }
    return "obsidian-glass";
  }

  function applyUiTheme(themeId, persist = true) {
    const meta = UI_THEMES.find((t) => t.id === themeId) || UI_THEMES[0];
    state.uiTheme = meta.id;
    document.documentElement.setAttribute("data-ui-theme", meta.id);
    const tc = document.querySelector('meta[name="theme-color"]');
    if (tc) {
      tc.setAttribute(
        "content",
        meta.id === "brutalist-func" ? "#edeae2"
          : meta.id === "solarpunk-bio" ? "#edf5ea"
          : meta.id === "minimal-media" ? "#101012"
          : meta.id === "cyberpunk-net" ? "#04020a"
          : meta.id === "retro-hifi-80s" ? "#1b1d1f"
          : "#0d0c0a"
      );
    }
    if (persist) {
      try { localStorage.setItem(UI_THEME_KEY, meta.id); } catch { /* ignore */ }
    }
    return meta;
  }

  const MODULE_TABS = {
    home: [
      { id: "home", label: "Inicio" },
      { id: "movies", label: "Películas" },
      { id: "series", label: "Series" },
      { id: "doramas", label: "Doramas" },
      { id: "anime", label: "Anime" },
      { id: "docs", label: "Docs" }
    ],
    tv: [
      { id: "movies", label: "Películas" },
      { id: "series", label: "Series" },
      { id: "doramas", label: "Doramas" },
      { id: "anime", label: "Anime" },
      { id: "docs", label: "Docs" },
      { id: "sources", label: "Fuentes" }
    ],
    live: [],
    music: [
      { id: "home", label: "Inicio" },
      { id: "genres", label: "Géneros" },
      { id: "charts", label: "Charts" },
      { id: "albums", label: "Álbumes" },
      { id: "explore", label: "Explorar" },
      { id: "radios", label: "Radios" }
    ],
    arcade: [
      { id: "home", label: "Inicio" },
      { id: "atari", label: "Atari" },
      { id: "nes", label: "NES" },
      { id: "gb", label: "GB / SMS" },
      { id: "ligeros", label: "Ligeros" },
      { id: "dos", label: "MS-DOS" }
    ],
    library: [
      { id: "history", label: "Historial" },
      { id: "favorites", label: "Favoritos" }
    ],
    settings: []
  };

  const state = {
    module: "home",
    subTab: "home",
    searchQuery: "",
    heroIdx: 0,
    heroItems: [],
    hubCache: {},
    iptvCatalog: loadCachedIptvCatalog(),
    iptvCatIdx: 0,
    iptvFilter: "",
    iptvLoading: false,
    iptvLoadPromise: null,
    iptvLastErr: "",
    browseState: null,
    infiniteObserver: null,
    browseRenderSeq: 0,
    store: { history: [], favorites: [], updatedAt: 0 },
    deviceId: "",
    profileMode: CFG.profileModeDefault || "auto",
    profileIp: "",
    profileScope: "",
    quotaInfo: null,
    uiTheme: "obsidian-glass",
    syncStatus: "LISTO",
    updateInfo: null,
    updateStatus: "",
    updateBusy: false,
    searchModalOpen: false,
    lastFocusEl: null,
    // Video player
    hls: null,
    playerOpen: false,
    playerItem: null,
    playerQueue: [],
    playerQIdx: 0,
    playerEps: [],
    playerEpIdx: -1,
    playerIsLive: false,
    playerLiveList: [],
    playerLiveIdx: -1,
    playerSubs: [],
    playerSubIdx: -1,
    playerSubCues: [],
    playerSubOffsetSec: 0,
    playerSubSize: "normal",
    playerSubsLoading: false,
    playerSubMeta: "",
    playerAudioIdx: -1,
    playerAspect: "contain",
    playerSpeed: 1,
    playerPendingSeek: 0,
    playerLastSave: 0,
    playerHudVisible: false,
    playerDrawerOpen: false,
    playerDrawerMode: "",
    playerDrawerOpenerId: "",
    hudTimer: null,
    flashTimer: null,
    zapTimer: null,
    seekPreviewTimer: null,
    nextEpTimer: null,
    nextEpSec: 0,
    nextEpDismissed: false,
    // Music player
    musicQueue: [],
    musicIdx: -1,
    musicTrack: null,
    musicIsLive: false,
    musicOpen: false,
    musicShuffle: false,
    musicRepeat: "list",
    musicDrawerOpen: false,
    musicLyricCues: [],
    musicLyricSynced: false,
    musicReqSeq: 0,
    lyricsReqSeq: 0,
    lyricsReturnFocusId: "",
    audioRetryKey: "",
    audioRetryTimer: null,
    audioRetryCount: 0,
    audioWatchdog: null,
    audioTryTs: 0,
    activeMusicGenre: "",
    musicGenreCache: {},
    // Filters per module
    filters: {
      home: { genre: "", source: "", year: "", quality: "", sort: "default" },
      tv: { genre: "", source: "", year: "", quality: "", sort: "default" },
      live: { region: "", access: "", sort: "default" },
      music: { genre: "", source: "", type: "", artist: "", year: "", sort: "priority" },
      arcade: { system: "", compat: "", decade: "", players: "", sort: "default" },
      library: { status: "", type: "", source: "", sort: "recent" }
    },
    filterModalOpen: false,
    filterReturnFocusEl: null,
    // Series detail cache
    seriesItem: null,
    seriesSeasons: [],
    seriesSeasonIdx: 0,
    // Arcade
    arcadeOpen: false,
    arcadeMenuOpen: false,
    arcadeDirectInput: false,
    arcadeCaptureSysKeys: true,
    arcadeAutoRunB: false,
    arcadePreset: "platform",
    arcadeCurrentGame: null
  };

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  // ---------- Utils ----------
  function esc(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function normText(s) {
    return String(s || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    const mm = String(m).padStart(2, "0");
    const ss = String(s).padStart(2, "0");
    return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function safeUrl(u) {
    if (!u) return "";
    return String(u).trim();
  }

  function isConfigured() {
    return Boolean(CFG.hubUrl && CFG.accessKey && !CFG.hubUrl.includes("example.workers.dev") && CFG.accessKey !== "change-me");
  }

  function apiUrl(pathWithQuery) {
    const base = CFG.hubUrl.replace(/\/+$/, "");
    const sep = pathWithQuery.includes("?") ? "&" : "?";
    return `${base}${pathWithQuery}${sep}k=${encodeURIComponent(CFG.accessKey)}`;
  }

  async function apiJson(pathWithQuery, options = {}) {
    if (!isConfigured()) throw new Error("Configura config.local.js con tu URL de Worker y clave.");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), options.timeout || 15000);
    try {
      const resp = await fetch(apiUrl(pathWithQuery), {
        method: options.method || "GET",
        headers: options.headers || (options.body ? { "Content-Type": "application/json" } : undefined),
        body: options.body ? JSON.stringify(options.body) : undefined,
        signal: ctrl.signal
      });
      const text = await resp.text();
      let data = null;
      try { data = JSON.parse(text); } catch { data = { raw: text }; }
      if (!resp.ok) throw new Error((data && data.error) || `HTTP ${resp.status}`);
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  async function fetchJsonDirect(url, options = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), options.timeout || 15000);
    try {
      const resp = await fetch(url, { signal: ctrl.signal });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  const ICON_PLAY_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l10-6.5z"/></svg>';
  const ICON_PAUSE_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1"/><rect x="13.5" y="5" width="4" height="14" rx="1"/></svg>';

  let logCount = 0;
  function sendDebugLog(evt, msg, url = "") {
    try {
      if (window.EclipseNative && typeof window.EclipseNative.log === "function") {
        window.EclipseNative.log(`[${evt}] ${msg} ${url ? "| " + url : ""}`);
      }
      if (!CFG.enableRemoteLogs || !isConfigured() || logCount > 80) return;
      logCount++;
      const q = `/api/log?evt=${encodeURIComponent(evt)}&msg=${encodeURIComponent(String(msg || "").slice(0, 180))}&u=${encodeURIComponent(String(url || "").slice(0, 160))}&dev=${encodeURIComponent(state.deviceId || "web")}`;
      fetch(apiUrl(q), { method: "GET", keepalive: true }).catch(() => {});
    } catch { /* ignore */ }
  }

  let toastTimer = null;
  function showToast(msg, ms = 2600) {
    const el = $("#toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add("hidden"), ms);
  }

  function setSyncBadge(text, mode = "ok") {
    state.syncStatus = text;
    const b = $("#syncBadge");
    if (!b) return;
    b.textContent = text;
    b.className = "statusPill" + (mode === "busy" ? " busy" : mode === "err" ? " err" : "");
  }

  function updateProfileHeader() {
    $("#profileName").textContent = CFG.profileLabel || CFG.appName;
    const modeLabel = CFG.profileId ? `PERFIL` : state.profileMode.toUpperCase();
    $("#profileSub").textContent = `${CFG.version} · ${modeLabel}`;
  }

  // ---------- History Deduplication, Watching/Watched & Cloud Profile ----------
  function ensureDeviceId() {
    let id = localStorage.getItem(DEV_ID_KEY);
    if (!id) {
      id = "ecl_" + Math.random().toString(36).slice(2, 10) + "_" + Date.now().toString(36);
      localStorage.setItem(DEV_ID_KEY, id);
    }
    state.deviceId = id;
    const savedMode = localStorage.getItem(PROF_MODE_KEY);
    if (savedMode && ["auto", "device", "ip"].includes(savedMode)) {
      state.profileMode = savedMode;
    }
  }

  function loadLocalStore() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        state.store = {
          history: dedupeHistory(Array.isArray(parsed.history) ? parsed.history : []),
          favorites: dedupeFavs(Array.isArray(parsed.favorites) ? parsed.favorites : []),
          updatedAt: Number(parsed.updatedAt) || 0
        };
      }
    } catch {
      state.store = { history: [], favorites: [], updatedAt: 0 };
    }
  }

  function saveLocalStore() {
    state.store.updatedAt = Date.now();
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state.store));
    } catch { /* ignore quota errors */ }
  }

  function isEntryWatched(it) {
    if (!it) return false;
    if (it.watched === true || it.status === "watched") return true;
    const pos = Number(it.posSec) || 0;
    const dur = Number(it.durSec) || 0;
    if (dur > 0 && (pos / dur >= 0.9 || dur - pos <= 45)) return true;
    return false;
  }

  function getMatchKeys(it) {
    const keys = [];
    if (!it) return keys;
    const src = normText(it.src || "");
    const title = normText(it.title || it.epTitle || "");
    const ep = normText(it.epTitle || "");
    const id = String(it.id || "").trim();
    if (id) keys.push(`id:${src}:${id}`);
    if (it.resolveUrl) keys.push(`res:${it.resolveUrl}`);
    if (it.playUrl && !it.playUrl.includes("/vod/")) keys.push(`play:${it.playUrl}`);
    if (title) keys.push(`t:${src}:${title}:${ep}`);
    if (title) keys.push(`nt:${title}:${ep}`);
    return keys;
  }

  function entriesOverlap(a, b) {
    const ka = new Set(getMatchKeys(a));
    return getMatchKeys(b).some((k) => ka.has(k));
  }

  function dedupeHistory(list) {
    const out = [];
    const sorted = [...list].sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
    for (const item of sorted) {
      if (!item || (!item.title && !item.id)) continue;
      const idx = out.findIndex((x) => entriesOverlap(x, item));
      if (idx === -1) {
        const watched = isEntryWatched(item);
        out.push(Object.assign({}, item, { watched, status: watched ? "watched" : "watching" }));
      } else {
        const ex = out[idx];
        const mergedPos = Math.max(Number(ex.posSec) || 0, Number(item.posSec) || 0);
        const mergedDur = Math.max(Number(ex.durSec) || 0, Number(item.durSec) || 0);
        const watched = isEntryWatched(ex) || isEntryWatched(item) || (mergedDur > 0 && (mergedPos / mergedDur >= 0.9 || mergedDur - mergedPos <= 45));
        out[idx] = Object.assign({}, item, ex, {
          posSec: watched && mergedDur > 0 ? mergedDur : mergedPos,
          durSec: mergedDur,
          watched,
          status: watched ? "watched" : "watching",
          ts: Math.max(Number(ex.ts) || 0, Number(item.ts) || 0)
        });
      }
    }
    return out.slice(0, 40);
  }

  function dedupeFavs(list) {
    const out = [];
    for (const it of list) {
      if (!it || (!it.title && !it.id)) continue;
      if (!out.some((x) => entriesOverlap(x, it))) out.push(it);
    }
    return out.slice(0, 60);
  }

  function findHistoryEntry(it) {
    return state.store.history.find((x) => entriesOverlap(x, it)) || null;
  }

  function getBadgeInfo(it) {
    const h = findHistoryEntry(it);
    if (!h) return null;
    if (isEntryWatched(h)) {
      return { label: "VISTO", cls: "watched", pct: 100, entry: h };
    }
    const pos = Number(h.posSec) || 0;
    const dur = Number(h.durSec) || 0;
    const pct = dur > 0 ? Math.min(99, Math.max(2, Math.round((pos / dur) * 100))) : 5;
    return {
      label: dur > 0 ? `VIENDO ${pct}%` : "VIENDO",
      cls: "watching",
      pct,
      entry: h
    };
  }

  function isFavorite(it) {
    return state.store.favorites.some((x) => entriesOverlap(x, it));
  }

  function toggleFavorite(it) {
    const idx = state.store.favorites.findIndex((x) => entriesOverlap(x, it));
    if (idx >= 0) {
      state.store.favorites.splice(idx, 1);
      showToast("Quitado de Mi Lista");
    } else {
      state.store.favorites.unshift({
        id: it.id || "",
        src: it.src || "",
        srcLabel: it.srcLabel || it.src || "",
        title: it.title || "",
        type: it.type || "movie",
        thumb: it.thumb || "",
        poster: it.poster || "",
        posterHd: it.posterHd || "",
        backdrop: it.backdrop || "",
        desc: it.desc || "",
        year: it.year || "",
        resolveUrl: it.resolveUrl || "",
        playUrl: it.playUrl || "",
        videoType: it.videoType || ""
      });
      state.store.favorites = dedupeFavs(state.store.favorites);
      showToast("Añadido a Mi Lista");
    }
    saveLocalStore();
    pushProfileCloud();
  }

  function upsertHistory(it, posSec, durSec, forceWatched = null) {
    if (!it || state.playerIsLive) return;
    const pos = Math.max(0, Math.floor(Number(posSec) || 0));
    const dur = Math.max(0, Math.floor(Number(durSec) || 0));
    let watched = forceWatched !== null ? forceWatched : (dur > 0 && (pos / dur >= 0.9 || dur - pos <= 45));
    const entry = {
      id: it.id || "",
      src: it.src || "",
      srcLabel: it.srcLabel || it.src || "",
      type: it.type || "movie",
      title: it.title || "Sin título",
      epTitle: it.epTitle || "",
      thumb: it.thumb || "",
      poster: it.poster || "",
      posterHd: it.posterHd || "",
      backdrop: it.backdrop || "",
      desc: it.desc || "",
      year: it.year || "",
      resolveUrl: it.resolveUrl || "",
      playUrl: it.playUrl || "",
      videoType: it.videoType || "",
      posSec: watched && dur > 0 ? dur : pos,
      durSec: dur,
      watched,
      status: watched ? "watched" : "watching",
      ts: Date.now()
    };
    const idx = state.store.history.findIndex((x) => entriesOverlap(x, entry));
    if (idx >= 0) {
      state.store.history.splice(idx, 1);
    }
    state.store.history.unshift(entry);
    state.store.history = dedupeHistory(state.store.history);
    saveLocalStore();
  }

  function toggleWatched(it) {
    const h = findHistoryEntry(it);
    const nextWatched = !(h && isEntryWatched(h));
    upsertHistory(h || it, nextWatched ? (h?.durSec || 100) : 0, h?.durSec || 100, nextWatched);
    showToast(nextWatched ? "Marcado como VISTO" : "Marcado como VIENDO");
    pushProfileCloud();
  }

  function removeHistoryItem(it) {
    state.store.history = state.store.history.filter((x) => !entriesOverlap(x, it));
    saveLocalStore();
    pushProfileCloud();
    showToast("Eliminado del historial");
  }

  async function pullProfileCloud() {
    if (!isConfigured()) {
      setSyncBadge("LOCAL", "busy");
      return;
    }
    setSyncBadge("SYNC...", "busy");
    try {
      const q = `/api/profile?dev=${encodeURIComponent(state.deviceId)}&hasLocal=1&mode=${encodeURIComponent(state.profileMode)}`;
      const res = await apiJson(q, { timeout: 10000 });
      if (res && res.ok) {
        state.profileIp = res.ip || res.clientIp || "";
        state.profileScope = res.scopeUsed || "";
        const cloud = res.store || res.profile || res.data || {};
        const cHist = Array.isArray(cloud.history) ? cloud.history : [];
        const cFav = Array.isArray(cloud.favorites) ? cloud.favorites : [];
        state.store.history = dedupeHistory([...state.store.history, ...cHist]);
        state.store.favorites = dedupeFavs([...state.store.favorites, ...cFav]);
        saveLocalStore();
        setSyncBadge("SYNC OK", "ok");
        if (state.module === "home" && !state.playerOpen && !state.musicOpen) renderCurrentView();
      } else {
        setSyncBadge("LOCAL", "busy");
      }
    } catch {
      setSyncBadge("OFFLINE", "err");
    }
  }

  let pushTimer = null;
  let lastCloudPushTs = 0;
  function pushProfileCloud(force = false) {
    if (!isConfigured()) return;
    const now = Date.now();
    // Throttle automatic background KV writes to max once every 60s (protects 1,000 KV writes/day free tier)
    if (!force && now - lastCloudPushTs < 60000) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(async () => {
      try {
        lastCloudPushTs = Date.now();
        const q = `/api/profile?dev=${encodeURIComponent(state.deviceId)}&hasLocal=1&mode=${encodeURIComponent(state.profileMode)}`;
        await apiJson(q, {
          method: "POST",
          body: {
            history: state.store.history,
            favorites: state.store.favorites,
            updatedAt: state.store.updatedAt
          },
          timeout: 10000
        });
        setSyncBadge("SYNC OK", "ok");
      } catch {
        setSyncBadge("PENDIENTE", "busy");
      }
    }, force ? 200 : 1200);
  }

  async function refreshQuotaInfo() {
    if (!isConfigured()) return null;
    try {
      const r = await apiJson("/api/quota", { timeout: 6000 });
      if (r && r.ok) {
        state.quotaInfo = r;
        return r;
      }
    } catch { /* ignore */ }
    return null;
  }

  // ---------- Spatial D-Pad Navigation & Media Mutual Exclusion ----------
  function stopAllMediaExcept(target) {
    if (target !== "music") {
      stopMusicPlayback(true);
    }
    if (target !== "video" && state.playerOpen) {
      closePlayer(true);
    }
    if (target !== "arcade" && state.arcadeOpen) {
      closeArcade();
    }
  }

  function updateClocks() {
    const now = new Date();
    const txt = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const pc = $("#playerClock");
    const mc = $("#msClock");
    if (pc) pc.textContent = txt;
    if (mc) mc.textContent = txt;
  }

  function getActiveScope() {
    if (!$("#lyricsModal").classList.contains("hidden")) return $("#lyricsModal");
    if (state.filterModalOpen) return $("#filterModal");
    if (state.searchModalOpen) return $("#searchModal");
    if (state.playerOpen) {
      if (state.playerDrawerOpen) return $("#playerDrawer");
      if (!$("#nextEpBanner").classList.contains("hidden") && !state.playerHudVisible) return $("#nextEpBanner");
      return $("#playerOverlay");
    }
    if (state.musicOpen) {
      if (state.musicDrawerOpen) return $("#musicQueueDrawer");
      return $("#musicOverlay");
    }
    if (state.arcadeOpen) return $("#arcadeOverlay");
    if (!$("#detailModal").classList.contains("hidden")) return $("#detailModal");
    return document;
  }

  function isVisible(el) {
    if (!el || el.disabled || el.offsetParent === null) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function focusEl(el) {
    if (!el || !isVisible(el)) return false;
    el.focus({ preventScroll: true });
    try { el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" }); } catch { /* ignore */ }
    return true;
  }

  // Deterministic row-matrix D-Pad helper (no geometric traps between seekbars and button groups)
  function moveRowFocus(rows, dir) {
    const cleanRows = rows.map((r) => r.filter(isVisible)).filter((r) => r.length > 0);
    if (!cleanRows.length) return false;
    const cur = document.activeElement;
    let ri = -1;
    let ci = -1;
    for (let r = 0; r < cleanRows.length; r++) {
      const idx = cleanRows[r].indexOf(cur);
      if (idx !== -1) { ri = r; ci = idx; break; }
    }
    if (ri === -1) {
      focusEl(cleanRows[0][0]);
      return true;
    }
    if (dir === "left") {
      focusEl(cleanRows[ri][Math.max(0, ci - 1)]);
      return true;
    }
    if (dir === "right") {
      focusEl(cleanRows[ri][Math.min(cleanRows[ri].length - 1, ci + 1)]);
      return true;
    }
    if (dir === "up") {
      if (ri > 0) {
        const targetRow = cleanRows[ri - 1];
        const nextIdx = Math.min(targetRow.length - 1, Math.round((ci / Math.max(1, cleanRows[ri].length - 1)) * (targetRow.length - 1)));
        focusEl(targetRow[nextIdx]);
        return true;
      }
      return false;
    }
    if (dir === "down") {
      if (ri < cleanRows.length - 1) {
        const targetRow = cleanRows[ri + 1];
        const nextIdx = Math.min(targetRow.length - 1, Math.round((ci / Math.max(1, cleanRows[ri].length - 1)) * (targetRow.length - 1)));
        focusEl(targetRow[nextIdx]);
        return true;
      }
      return false;
    }
    return false;
  }

  function moveDrawerFocus(container, dir) {
    const items = $$(".focusable", container).filter(isVisible);
    if (!items.length) return;
    const idx = items.indexOf(document.activeElement);
    if (idx === -1) { focusEl(items[0]); return; }
    if (dir === "up") focusEl(items[Math.max(0, idx - 1)]);
    else if (dir === "down") focusEl(items[Math.min(items.length - 1, idx + 1)]);
  }

  function moveFocus(dir) {
    const scope = getActiveScope();
    const candidates = $$(".focusable", scope).filter(isVisible);
    if (!candidates.length) return;
    const cur = document.activeElement;
    if (!cur || !candidates.includes(cur)) {
      focusEl(candidates[0]);
      return;
    }
    // When on a content card and pressing Down with no lower content card, jump to miniMusic if visible
    const cr = cur.getBoundingClientRect();
    const cx = cr.left + cr.width / 2;
    const cy = cr.top + cr.height / 2;
    const inContent = scope === document && $("#contentArea").contains(cur);
    let best = null;
    let bestScore = Infinity;

    for (const el of candidates) {
      if (el === cur) continue;
      if (inContent && $("#miniMusic").contains(el)) continue;
      const r = el.getBoundingClientRect();
      const ex = r.left + r.width / 2;
      const ey = r.top + r.height / 2;
      const dx = ex - cx;
      const dy = ey - cy;

      if (dir === "left" && dx >= -6) continue;
      if (dir === "right" && dx <= 6) continue;
      if (dir === "up" && dy >= -6) continue;
      if (dir === "down" && dy <= 6) continue;

      const primary = (dir === "left" || dir === "right") ? Math.abs(dx) : Math.abs(dy);
      const secondary = (dir === "left" || dir === "right") ? Math.abs(dy) : Math.abs(dx);
      const score = primary + secondary * 2.2;
      if (score < bestScore) {
        bestScore = score;
        best = el;
      }
    }
    if (best) {
      focusEl(best);
    } else if (dir === "down" && inContent && !$("#miniMusic").classList.contains("hidden")) {
      focusEl($("#mmExpandBtn"));
    } else if (dir === "up" && scope === document && $("#miniMusic").contains(cur)) {
      const firstContent = $$("#contentArea .focusable").filter(isVisible).pop();
      if (firstContent) focusEl(firstContent);
    }
  }

  function handleBack() {
    if (!$("#lyricsModal").classList.contains("hidden")) {
      closeLyricsModal();
      return true;
    }
    if (state.filterModalOpen) {
      closeFilterModal();
      return true;
    }
    if (state.searchModalOpen) {
      closeSearchModal();
      return true;
    }
    if (!$("#detailModal").classList.contains("hidden")) {
      closeDetailModal();
      return true;
    }
    if (state.musicOpen) {
      if (state.musicDrawerOpen) {
        closeMusicDrawer();
        return true;
      }
      closeMusicOverlay();
      return true;
    }
    if (state.arcadeOpen) {
      if (!state.arcadeMenuOpen) {
        setArcadeMenuOpen(true);
        return true;
      }
      closeArcade();
      return true;
    }
    if (state.playerOpen) {
      if (state.playerDrawerOpen) {
        closePlayerDrawer();
        return true;
      }
      if (!$("#nextEpBanner").classList.contains("hidden")) {
        dismissNextEpBanner();
        return true;
      }
      if (state.playerHudVisible) {
        hidePlayerHud();
        return true;
      }
      closePlayer();
      return true;
    }
    if (state.searchQuery) {
      state.searchQuery = "";
      state.iptvFilter = "";
      updateSearchTriggerUi();
      renderCurrentView();
      return true;
    }
    if (state.module !== "home") {
      switchModule("home");
      return true;
    }
    return false;
  }

  window.__eclipseHandleBack = handleBack;
  window.__eclipseOnPause = () => {
    if (state.playerOpen) {
      const v = $("#videoEl");
      if (v && !v.paused) v.pause();
    }
  };

  function getPlayerRows() {
    const topRow = $$("#playerTopHud .focusable").filter(isVisible);
    const seekRow = state.playerIsLive ? [] : [$("#playerSeek")].filter(isVisible);
    const btnRow = $$(".playerBtnsBar .focusable").filter(isVisible);
    return { topRow, seekRow, btnRow, rows: [topRow, seekRow, btnRow] };
  }

  function getMusicRows() {
    const topRow = $$("#musicOverlay .musicTopBtns .focusable").filter(isVisible);
    const seekRow = state.musicIsLive ? [] : [$("#msSeek")].filter(isVisible);
    const ctrlRow = $$("#musicOverlay .musicCtrlRow .focusable").filter(isVisible);
    const extraRow = $$("#musicOverlay .musicExtraRow .focusable").filter(isVisible);
    return [topRow, seekRow, ctrlRow, extraRow];
  }

  document.addEventListener("keydown", (e) => {
    const tag = (document.activeElement && document.activeElement.tagName || "").toLowerCase();
    const inInput = tag === "input" && document.activeElement.type !== "range";
    const key = e.key;
    const isBack = key === "Escape" || key === "BrowserBack" || (key === "Backspace" && !inInput);

    // Lyrics modal takes top priority (above musicOverlay & playerOverlay)
    if (!$("#lyricsModal").classList.contains("hidden")) {
      if (isBack) { e.preventDefault(); closeLyricsModal(); return; }
      const box = $("#lyrScrollBox");
      if (box && key === "ArrowDown") { e.preventDefault(); box.scrollTop += 70; return; }
      if (box && key === "ArrowUp") { e.preventDefault(); box.scrollTop -= 70; return; }
      return;
    }

    // Filter modal takes priority when open
    if (state.filterModalOpen) {
      if (isBack) { e.preventDefault(); closeFilterModal(); return; }
      if (key === "ArrowLeft") { e.preventDefault(); moveFocus("left"); }
      else if (key === "ArrowRight") { e.preventDefault(); moveFocus("right"); }
      else if (key === "ArrowUp") { e.preventDefault(); moveFocus("up"); }
      else if (key === "ArrowDown") { e.preventDefault(); moveFocus("down"); }
      return;
    }

    // Embedded Arcade overlay: trap focus away from top bar & forward D-Pad/OK/nums to emulator iframe!
    if (state.arcadeOpen) {
      if (isBack) { e.preventDefault(); handleBack(); return; }
      if (key === "ContextMenu" || key === "m" || key === "M") {
        e.preventDefault();
        setArcadeMenuOpen(!state.arcadeMenuOpen);
        return;
      }
      if (state.arcadeMenuOpen) {
        const barBtns = $$("#arcadeTopBar .focusable").filter(isVisible);
        if (key === "ArrowLeft") { e.preventDefault(); moveRowFocus([barBtns], "left"); }
        else if (key === "ArrowRight") { e.preventDefault(); moveRowFocus([barBtns], "right"); }
        else if (key === "ArrowDown") { e.preventDefault(); setArcadeMenuOpen(false); }
        return;
      }
      if (!state.arcadeDirectInput) {
        const codeMap = {
          ArrowUp: "UP",
          ArrowDown: "DOWN",
          ArrowLeft: "LEFT",
          ArrowRight: "RIGHT",
          Enter: "OK",
          " ": "OK",
          "0": "NUM0",
          "1": "NUM1",
          "2": "NUM2",
          "3": "NUM3",
          "4": "NUM4",
          "5": "NUM5",
          "6": "NUM6",
          "7": "NUM7",
          "8": "NUM8",
          "9": "NUM9",
          z: "NUM1",
          Z: "NUM1",
          a: "NUM1",
          A: "NUM1",
          x: "OK",
          X: "OK",
          s: "OK",
          S: "OK",
          p: "NUM3",
          P: "NUM3",
          Tab: "NUM2",
          r: "NUM7",
          R: "NUM7",
          MediaPlayPause: "NUM3"
        };
        const emuCode = codeMap[key];
        if (emuCode) {
          e.preventDefault();
          sendArcadeKey(emuCode);
          return;
        }
      }
      return;
    }

    // Search modal takes priority when open
    if (state.searchModalOpen) {
      if (isBack) { e.preventDefault(); closeSearchModal(); return; }
      if (inInput) {
        if (key === "ArrowDown") { e.preventDefault(); const chip = $("#searchChipsWrap .focusable"); if (chip) focusEl(chip); else focusEl($("#searchSubmitBtn")); }
        return;
      }
      if (key === "ArrowLeft") { e.preventDefault(); moveFocus("left"); }
      else if (key === "ArrowRight") { e.preventDefault(); moveFocus("right"); }
      else if (key === "ArrowUp") { e.preventDefault(); moveFocus("up"); }
      else if (key === "ArrowDown") { e.preventDefault(); moveFocus("down"); }
      return;
    }

    // Deterministic row-matrix D-Pad inside fullscreen Video / Live Player
    if (state.playerOpen) {
      if (isBack) { e.preventDefault(); handleBack(); return; }
      if (key === " " || key === "k" || key === "MediaPlayPause") {
        e.preventDefault();
        toggleVideoPlay(true);
        return;
      }
      if (key === "MediaPlay") { e.preventDefault(); setVideoPlaying(true); return; }
      if (key === "MediaPause") { e.preventDefault(); setVideoPlaying(false); return; }
      if (key === "MediaStop") { e.preventDefault(); closePlayer(); return; }
      if (key === "MediaRewind" && !state.playerIsLive) { e.preventDefault(); seekVideoBy(-10, true); return; }
      if (key === "MediaFastForward" && !state.playerIsLive) { e.preventDefault(); seekVideoBy(10, true); return; }
      if (key === "ChannelUp" && state.playerIsLive) { e.preventDefault(); zapLive(-1); return; }
      if (key === "ChannelDown" && state.playerIsLive) { e.preventDefault(); zapLive(1); return; }
      if (key === "MediaTrackNext") {
        e.preventDefault();
        if (state.playerIsLive) zapLive(1);
        else if (hasNextEp()) playNextEpisode();
        return;
      }
      if (key === "MediaTrackPrevious") {
        e.preventDefault();
        if (state.playerIsLive) zapLive(-1);
        else if (state.playerEpIdx > 0) playEpisodeItem(state.playerEps[state.playerEpIdx - 1], state.playerEps, state.playerEpIdx - 1);
        return;
      }
      if (key === "v" || key === "V") {
        if (!state.playerIsLive && state.playerItem) {
          toggleWatched(state.playerItem);
          updatePlayerWatchedBtn();
        }
        return;
      }
      if (key === "ContextMenu" || key === "m" || key === "M") {
        e.preventDefault();
        openPlayerDrawer(state.playerIsLive ? "guide" : "settings", "plSettingsBtn");
        return;
      }

      // Side drawer traps focus strictly vertically
      if (state.playerDrawerOpen) {
        if (key === "ArrowLeft") { e.preventDefault(); closePlayerDrawer(); }
        else if (key === "ArrowUp") { e.preventDefault(); moveDrawerFocus($("#playerDrawer"), "up"); }
        else if (key === "ArrowDown") { e.preventDefault(); moveDrawerFocus($("#playerDrawer"), "down"); }
        return;
      }

      // HUD hidden -> Minimalist TCL RC902V / RC813 direct actions
      if (!state.playerHudVisible) {
        if (key === "Enter") { e.preventDefault(); toggleVideoPlay(true); return; }
        if (state.playerIsLive) {
          if (key === "ArrowUp") { e.preventDefault(); zapLive(-1); return; }
          if (key === "ArrowDown") { e.preventDefault(); zapLive(1); return; }
          if (key === "ArrowRight") { e.preventDefault(); openPlayerDrawer("guide", "plGuideBtn"); return; }
          if (key === "ArrowLeft") { e.preventDefault(); showPlayerHud("plGuideBtn"); return; }
        } else {
          if (key === "ArrowLeft") { e.preventDefault(); seekVideoBy(e.repeat ? -30 : -10, true); return; }
          if (key === "ArrowRight") { e.preventDefault(); seekVideoBy(e.repeat ? 30 : 10, true); return; }
          if (key === "ArrowUp") { e.preventDefault(); showPlayerHud("playerSeek"); return; }
          if (key === "ArrowDown") { e.preventDefault(); showPlayerHud("plPlayBtn"); return; }
        }
        return;
      }

      // HUD visible -> STRICT ROW MATRIX (timeline NEVER fights buttons!)
      bumpHud();
      const active = document.activeElement;
      if (active && active.id === "playerSeek") {
        if (key === "ArrowLeft") { e.preventDefault(); seekVideoBy(e.repeat ? -30 : -10, false); return; }
        if (key === "ArrowRight") { e.preventDefault(); seekVideoBy(e.repeat ? 30 : 10, false); return; }
        if (key === "Enter") { e.preventDefault(); toggleVideoPlay(true); return; }
        if (key === "ArrowUp") { e.preventDefault(); focusEl($("#playerCloseBtn")); return; }
        if (key === "ArrowDown") { e.preventDefault(); focusEl($("#plPlayBtn")); return; }
        return;
      }
      const { rows } = getPlayerRows();
      if (key === "ArrowLeft") { e.preventDefault(); moveRowFocus(rows, "left"); }
      else if (key === "ArrowRight") { e.preventDefault(); moveRowFocus(rows, "right"); }
      else if (key === "ArrowUp") { e.preventDefault(); moveRowFocus(rows, "up"); }
      else if (key === "ArrowDown") {
        e.preventDefault();
        const moved = moveRowFocus(rows, "down");
        if (!moved) hidePlayerHud();
      }
      return;
    }

    // Fullscreen EclipseMusic Stage (deterministic row matrix)
    if (state.musicOpen) {
      if (isBack) { e.preventDefault(); handleBack(); return; }
      if (key === " " || key === "k" || key === "MediaPlayPause") { e.preventDefault(); toggleMusicPlay(); return; }
      if (key === "MediaStop") { e.preventDefault(); stopMusicPlayback(true); closeMusicOverlay(); return; }
      if (key === "MediaTrackNext") { e.preventDefault(); playMusicDelta(1); return; }
      if (key === "MediaTrackPrevious") { e.preventDefault(); playMusicDelta(-1); return; }
      if (state.musicDrawerOpen) {
        if (key === "ArrowLeft") { e.preventDefault(); closeMusicDrawer(); }
        else if (key === "ArrowUp") { e.preventDefault(); moveDrawerFocus($("#musicQueueDrawer"), "up"); }
        else if (key === "ArrowDown") { e.preventDefault(); moveDrawerFocus($("#musicQueueDrawer"), "down"); }
        return;
      }
      const active = document.activeElement;
      if (active && active.id === "msSeek") {
        if (key === "ArrowLeft") { e.preventDefault(); seekMusicBy(-10); return; }
        if (key === "ArrowRight") { e.preventDefault(); seekMusicBy(10); return; }
        if (key === "Enter") { e.preventDefault(); toggleMusicPlay(); return; }
        if (key === "ArrowUp") { e.preventDefault(); focusEl($("#msMinimizeBtn")); return; }
        if (key === "ArrowDown") { e.preventDefault(); focusEl($("#msPlayBtn")); return; }
        return;
      }
      const rows = getMusicRows();
      if (key === "ArrowLeft") { e.preventDefault(); moveRowFocus(rows, "left"); }
      else if (key === "ArrowRight") { e.preventDefault(); moveRowFocus(rows, "right"); }
      else if (key === "ArrowUp") { e.preventDefault(); moveRowFocus(rows, "up"); }
      else if (key === "ArrowDown") { e.preventDefault(); moveRowFocus(rows, "down"); }
      return;
    }

    if (isBack) {
      e.preventDefault();
      handleBack();
      return;
    }

    if (key === "MediaPlayPause" && state.musicTrack) {
      e.preventDefault();
      toggleMusicPlay();
      return;
    }

    if (key === "/" && !inInput) {
      e.preventDefault();
      openSearchModal();
      return;
    }

    if (inInput) return;

    if (key === "ArrowLeft") { e.preventDefault(); moveFocus("left"); }
    else if (key === "ArrowRight") { e.preventDefault(); moveFocus("right"); }
    else if (key === "ArrowUp") { e.preventDefault(); moveFocus("up"); }
    else if (key === "ArrowDown") { e.preventDefault(); moveFocus("down"); }
  });

  // ---------- Navigation & Sub-tabs ----------
  function cleanMetaText(item) {
    const raw = String(item.artist || item.meta || item.year || item.sub || item.type || "");
    if (!raw) return "";
    // Remove numeric taxonomy/genre IDs from LaMovie meta strings like "74006 | 58651,58652 | 496 | IMDB 7.2"
    const parts = raw
      .split("|")
      .map((s) => s.trim())
      .filter((p) => p && !/^[0-9,\s]+$/.test(p));
    if (parts.length) return parts.join(" · ");
    return item.year || item.srcLabel || "";
  }

  function renderSubTabs(focusTabId = "") {
    const wrap = $("#subTabs");
    const tabs = MODULE_TABS[state.module] || [];
    if (!tabs.length) {
      wrap.innerHTML = "";
      return;
    }
    wrap.innerHTML = tabs.map((t) =>
      `<button class="tabPill focusable ${t.id === state.subTab ? "active" : ""}" data-tab="${esc(t.id)}" role="tab">${esc(t.label)}</button>`
    ).join("");
    $$(".tabPill", wrap).forEach((btn) => {
      btn.addEventListener("click", () => {
        const tid = btn.dataset.tab;
        state.subTab = tid;
        if (tid === "genres") {
          state.filters.music.genre = "";
          state.activeMusicGenre = "";
        } else {
          state.activeMusicGenre = "";
        }
        state.heroIdx = 0;
        state.browseState = null;
        destroyInfiniteScroll();
        renderSubTabs(tid);
        renderCurrentView();
      });
    });
    if (focusTabId) {
      const target = wrap.querySelector(`[data-tab="${focusTabId}"]`);
      if (target) focusEl(target);
    }
  }

  const SEARCH_CHIPS = {
    home: ["Strong Woman Do Bong Soon", "Primetime", "Fundación", "El juego del calamar", "Alice in Borderland", "Goblin"],
    tv: ["Strong Woman Do Bong Soon", "Primetime", "Goblin", "Moving", "Fundación", "Breaking Bad"],
    live: ["Daria", "CSI", "Caracol", "Noticias", "HBO", "Deportes", "South Park"],
    music: ["Soda Stereo", "Queen", "Daft Punk", "Pink Floyd", "Salsa", "Lo-Fi", "Jazz"],
    arcade: ["Mario", "Pac-Man", "Space Invaders", "Pitfall", "Tetris", "Doom"]
  };

  function updateSearchTriggerUi() {
    const btn = $("#searchOpenBtn");
    const lbl = $("#searchBtnLabel");
    if (!btn || !lbl) return;
    const q = state.searchQuery || (state.module === "live" ? state.iptvFilter : "");
    lbl.textContent = q ? q : "Buscar";
    btn.classList.toggle("hasQuery", Boolean(q));
  }

  function openSearchModal() {
    state.lastFocusEl = document.activeElement;
    state.searchModalOpen = true;
    const modal = $("#searchModal");
    const inp = $("#searchInput");
    const modNames = { home: "Cine y Series", tv: "Cine y Series", live: "Canales IPTV", music: "Música y Radios", arcade: "Arcade" };
    $("#searchModalTitle").textContent = `Buscar en ${modNames[state.module] || "EclipseTV"}`;
    inp.placeholder = state.module === "live" ? "Ej: Daria, CSI, Caracol, Deportes..." : state.module === "music" ? "Ej: Soda Stereo, Queen, Lo-Fi..." : state.module === "arcade" ? "Ej: Mario, Atari, Pac-Man..." : "Ej: Fundación, Dune, Silo, Matrix...";
    inp.value = state.searchQuery || (state.module === "live" ? state.iptvFilter : "");
    const chips = SEARCH_CHIPS[state.module] || SEARCH_CHIPS.home;
    const wrap = $("#searchChipsWrap");
    wrap.innerHTML = chips.map((c) => `<button type="button" class="pillBtn sm ghost focusable" data-chip="${esc(c)}">${esc(c)}</button>`).join("");
    $$("[data-chip]", wrap).forEach((b) => {
      b.addEventListener("click", () => {
        inp.value = b.dataset.chip;
        submitSearchQuery(b.dataset.chip);
      });
    });
    modal.classList.remove("hidden");
    setTimeout(() => focusEl(inp), 60);
  }

  function closeSearchModal() {
    state.searchModalOpen = false;
    $("#searchModal").classList.add("hidden");
    const prev = state.lastFocusEl;
    state.lastFocusEl = null;
    if (prev && document.contains(prev)) focusEl(prev);
    else focusEl($("#searchOpenBtn"));
  }

  function submitSearchQuery(raw) {
    const q = String(raw || "").trim();
    state.searchQuery = q;
    if (state.module === "live") state.iptvFilter = q;
    updateSearchTriggerUi();
    closeSearchModal();
    renderCurrentView();
  }

  function switchModule(mod, tab = null) {
    state.module = mod;
    const tabs = MODULE_TABS[mod] || [];
    state.subTab = tab || (tabs[0] ? tabs[0].id : "");
    state.searchQuery = "";
    state.iptvFilter = "";
    state.activeMusicGenre = "";
    if (mod === "music" && state.filters && state.filters.music) {
      state.filters.music.genre = "";
    }
    const inp = $("#searchInput");
    if (inp) inp.value = "";
    updateSearchTriggerUi();
    state.heroIdx = 0;
    state.browseState = null;
    destroyInfiniteScroll();
    $$(".dockBtn").forEach((b) => b.classList.toggle("active", b.dataset.module === mod));
    renderSubTabs();
    renderFilterBar([]);
    renderCurrentView();
  }

  // ---------- Unified Filter Engine (TV-Friendly Obsidian Glass Picker) ----------
  const MUSIC_GENRE_CHIPS = [
    { id: "", label: "Todos", priority: false },
    { id: "bolero", label: "Bolero", priority: true },
    { id: "rock", label: "Rock", priority: true },
    { id: "chillout", label: "Chillout", priority: true },
    { id: "folk", label: "Folk", priority: true },
    { id: "salsa", label: "Salsa", priority: true },
    { id: "darkwave", label: "Darkwave", priority: true },
    { id: "metal", label: "Metal", priority: false },
    { id: "tropical", label: "Tropical", priority: false },
    { id: "world", label: "World", priority: false },
    { id: "cumbia", label: "Cumbia", priority: false },
    { id: "bossa-nova", label: "Bossa Nova", priority: false },
    { id: "jazz", label: "Jazz", priority: false },
    { id: "classical", label: "Clásica", priority: false },
    { id: "electronic", label: "Electrónica", priority: false },
    { id: "alternative", label: "Alternativo", priority: false },
    { id: "blues", label: "Blues", priority: false },
    { id: "pop", label: "Pop", priority: false },
    { id: "soundtracks", label: "Bandas Sonoras", priority: false }
  ];

  const MUSIC_PRIORITY_T1 = /\b(bolero|rock|chillout|chill|ambient|downtempo|folk|salsa|darkwave|post[\s-]?punk|coldwave|goth)\b/i;
  const MUSIC_PRIORITY_T2 = /\b(metal|tropical|cumbia|merengue|bachata|caribbean|latin|world)\b/i;

  function itemYearNum(it) {
    const m = /\b(19[5-9]\d|20[0-3]\d)\b/.exec(`${it?.year || ""} ${it?.meta || ""} ${it?.sub || ""} ${it?.title || ""}`);
    return m ? parseInt(m[1], 10) : 0;
  }

  function itemRatingNum(it) {
    const m = /(?:imdb|rating|★)\s*[:=]?\s*(\d(?:\.\d)?)/i.exec(`${it?.rating || ""} ${it?.meta || ""} ${it?.desc || ""}`);
    return m ? parseFloat(m[1]) : 0;
  }

  function itemSrcLabel(it) {
    return String(it?.srcLabel || it?.src || "").trim();
  }

  function itemHaystack(it) {
    return normText(`${it?.title || ""} ${it?.artist || ""} ${it?.album || ""} ${it?.genre || ""} ${it?.meta || ""} ${it?.sub || ""} ${it?.desc || ""} ${it?.srcLabel || ""} ${it?.src || ""} ${it?.category || ""} ${it?.badge || ""}`);
  }

  function musicItemPriorityScore(it) {
    let s = 0;
    const src = String(it?.src || it?.srcLabel || "").toLowerCase();
    if (src.includes("musicmp3")) s += 100;
    else if (src.includes("goldenmp3")) s += 60;
    else if (src.includes("chart")) s += 45;
    else if (src.includes("soundcloud") || src === "sc") s += 35;
    else if (src.includes("audius")) s += 30;
    const h = `${it?.genre || ""} ${it?.meta || ""} ${it?.title || ""} ${it?.artist || ""}`;
    if (MUSIC_PRIORITY_T1.test(h)) s += 40;
    else if (MUSIC_PRIORITY_T2.test(h)) s += 20;
    return s;
  }

  function matchYearBucket(yr, bucket) {
    if (!bucket) return true;
    if (!yr) return false;
    if (bucket === "2025+") return yr >= 2025;
    if (bucket === "2020-2024") return yr >= 2020 && yr <= 2024;
    if (bucket === "2010s") return yr >= 2010 && yr <= 2019;
    if (bucket === "2000s") return yr >= 2000 && yr <= 2009;
    if (bucket === "classic") return yr < 2000;
    if (bucket === "1970s") return yr >= 1970 && yr <= 1979;
    if (bucket === "1980s") return yr >= 1980 && yr <= 1989;
    if (bucket === "1990s") return yr >= 1990 && yr <= 1999;
    if (bucket === "2000s+") return yr >= 2000;
    return String(yr) === String(bucket);
  }

  function uniqueSortedValues(items, fn, limit = 18) {
    const map = new Map();
    (items || []).forEach((it) => {
      const v = String(fn(it) || "").trim();
      if (!v) return;
      const k = v.toLowerCase();
      if (!map.has(k)) map.set(k, v);
    });
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, "es")).slice(0, limit);
  }

  function getModFilters(mod = state.module) {
    if (!state.filters[mod]) state.filters[mod] = {};
    return state.filters[mod];
  }

  function isDefaultFilterVal(k, v) {
    if (!v) return true;
    if (k === "sort" && (v === "default" || v === "priority" || v === "recent")) return true;
    return false;
  }

  function hasActiveFilters(mod = state.module) {
    const f = getModFilters(mod);
    return Object.keys(f).some((k) => !isDefaultFilterVal(k, f[k]));
  }

  function clearModuleFilters(mod = state.module) {
    if (mod === "music") {
      state.filters.music = { genre: "", source: "", type: "", artist: "", year: "", sort: "priority" };
      state.activeMusicGenre = "";
    }
    else if (mod === "live") state.filters.live = { region: "", access: "", sort: "default" };
    else if (mod === "arcade") state.filters.arcade = { system: "", compat: "", decade: "", players: "", sort: "default" };
    else if (mod === "library") state.filters.library = { status: "", type: "", source: "", sort: "recent" };
    else state.filters[mod] = { genre: "", source: "", year: "", quality: "", sort: "default" };
    state.browseState = null;
    destroyInfiniteScroll();
    renderCurrentView();
  }

  const TV_FIXED_SOURCES = [
    ["poseidonhd", "PoseidonHD 2 (2026)"],
    ["pelispedia", "Pelispedia"],
    ["lamovie", "LaMovie"],
    ["genteclic", "Genteclic"],
    ["doramasyt", "DoramasYT"],
    ["tioanime", "TioAnime"],
    ["pluto", "Pluto TV"],
    ["areadoc", "Area Documental"],
    ["lacartoons", "LaCartoons"],
    ["archive", "Archive.org (K-Dramas)"]
  ];

  const TV_GENRE_TO_BROWSE = {
    accion: { poseidonhd: "genero/accion", pelispedia: "category/accion", lamovie: "genre:32", genteclic: "216", doramasyt: "accion", tioanime: "genero=accion" },
    drama: { poseidonhd: "genero/drama", pelispedia: "category/drama", lamovie: "genre:17", genteclic: "215" },
    "k-drama": { archive: "kdrama", doramasyt: "k-drama" },
    "j-drama": { doramasyt: "j-drama" },
    dorama: { archive: "kdrama", doramasyt: "emision" },
    "sci-fi": { poseidonhd: "genero/ciencia-ficcion", pelispedia: "category/ciencia-ficcion", lamovie: "genre:131", genteclic: "218", tioanime: "genero=ciencia-ficcion", archive: "scifi" },
    comedia: { poseidonhd: "genero/comedia", pelispedia: "category/comedia", lamovie: "genre:18", genteclic: "217", tioanime: "genero=comedia" },
    thriller: { poseidonhd: "genero/suspense", pelispedia: "category/suspense", lamovie: "genre:33", doramasyt: "thriller" },
    terror: { poseidonhd: "genero/terror", pelispedia: "category/terror", lamovie: "genre:96", genteclic: "295" },
    fantasia: { poseidonhd: "genero/fantasia", pelispedia: "category/fantasia", doramasyt: "fantasia", tioanime: "genero=fantasia" },
    aventura: { pelispedia: "category/aventura", tioanime: "genero=aventura" },
    animacion: { poseidonhd: "genero/animacion", pelispedia: "category/animacion", lamovie: "genre:520", genteclic: "219", lacartoons: "all", archive: "animation" },
    crimen: { pelispedia: "category/crimen" },
    misterio: { poseidonhd: "genero/suspense", pelispedia: "category/suspense", doramasyt: "misterio", tioanime: "genero=misterio" },
    documental: { areadoc: "recientes", lamovie: "genre:164", genteclic: "50", archive: "docs" },
    romance: { doramasyt: "romance" }
  };

  function resolveTvBackendQuery(tab, f) {
    const srcPick = String(f.source || "").toLowerCase();
    const genrePick = String(f.genre || "").toLowerCase();
    if (genrePick && TV_GENRE_TO_BROWSE[genrePick]) {
      const map = TV_GENRE_TO_BROWSE[genrePick];
      if (srcPick && map[srcPick]) return { src: srcPick, cat: map[srcPick], title: `${genrePick.toUpperCase()} · ${srcPick}` };
      const firstSrc = Object.keys(map)[0];
      return { src: firstSrc, cat: map[firstSrc], title: `Género: ${genrePick.toUpperCase()}` };
    }
    if (srcPick) {
      const defaults = {
        poseidonhd: tab === "series" ? "series/estrenos" : "peliculas/estrenos",
        pelispedia: tab === "movies" ? "cartelera-peliculas" : "cartelera-series",
        lamovie: tab === "series" ? "tvshows" : tab === "anime" ? "animes" : "movies",
        genteclic: "all",
        doramasyt: "k-drama",
        tioanime: "directorio",
        pluto: "",
        areadoc: "recientes",
        lacartoons: "all",
        archive: tab === "docs" ? "docs" : (tab === "doramas" ? "kdrama" : "spanish")
      };
      if (defaults[srcPick] !== undefined) {
        return { src: srcPick, cat: defaults[srcPick], title: `Fuente: ${srcPick}` };
      }
    }
    return null;
  }

  function resolveTabMoreBrowse(tab) {
    if (tab === "movies") return { src: "poseidonhd", cat: "peliculas/estrenos", title: "Más estrenos 2026 (PoseidonHD 2)" };
    if (tab === "series") return { src: "pelispedia", cat: "cartelera-series", title: "Más series" };
    if (tab === "doramas") return { src: "archive", cat: "kdrama", title: "Más K-Dramas completos (Archive.org MP4)" };
    if (tab === "anime") return { src: "tioanime", cat: "directorio", title: "Más anime" };
    if (tab === "docs") return { src: "areadoc", cat: "recientes", title: "Más documentales" };
    return null;
  }

  function destroyInfiniteScroll() {
    if (state.infiniteObserver) {
      try { state.infiniteObserver.disconnect(); } catch { /* ignore */ }
      state.infiniteObserver = null;
    }
  }

  function dedupeAppendItems(bState, newItems) {
    const added = [];
    (newItems || []).forEach((it) => {
      if (!it) return;
      const k = `${it.src || ""}|${it.id || ""}|${it.title || ""}`;
      if (bState.seen.has(k)) return;
      bState.seen.add(k);
      bState.items.push(it);
      added.push(it);
    });
    return added;
  }

  function mountInfiniteFooter(area, bState, onLoadMore) {
    destroyInfiniteScroll();
    const old = area.querySelector(".infiniteFooter");
    if (old) old.remove();
    if (!bState) return;
    const footer = document.createElement("div");
    footer.className = "infiniteFooter";
    if (!bState.hasNext) {
      footer.innerHTML = `<span class="infiniteEnd">Fin del catálogo · ${bState.items.length} títulos cargados</span>`;
      area.appendChild(footer);
      return;
    }
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "pillBtn sm glass focusable";
    btn.textContent = bState.loading ? "Cargando más..." : "Cargar más resultados";
    btn.disabled = Boolean(bState.loading);
    btn.addEventListener("click", () => {
      if (!bState.loading && bState.hasNext) onLoadMore();
    });
    if (bState.loading) {
      const ld = document.createElement("span");
      ld.className = "infiniteLoading";
      ld.innerHTML = `<span class="spinner"></span><span>Cargando página ${bState.page + 1}...</span>`;
      footer.appendChild(ld);
    } else {
      footer.appendChild(btn);
    }
    area.appendChild(footer);
    if (!bState.loading && typeof IntersectionObserver !== "undefined") {
      const rootEl = $("#contentArea");
      state.infiniteObserver = new IntersectionObserver((entries) => {
        if (entries.some((e) => e.isIntersecting) && !bState.loading && bState.hasNext) {
          onLoadMore();
        }
      }, { root: rootEl && rootEl.scrollHeight > rootEl.clientHeight ? rootEl : null, rootMargin: "320px 0px" });
      state.infiniteObserver.observe(footer);
    }
  }

  function getFilterDefs(mod, sampleItems = []) {
    const dynSources = uniqueSortedValues(sampleItems, (it) => itemSrcLabel(it), 18);
    const dynArtists = uniqueSortedValues(sampleItems, (it) => (it.artist && it.artist !== "Artista" ? String(it.artist).split("|")[0].trim() : ""), 20);
    if (mod === "home" || mod === "tv") {
      return [
        { key: "genre", label: "Género", options: [
          ["", "Todos"], ["accion", "Acción"], ["drama", "Drama"], ["k-drama", "K-Drama (Corea)"],
          ["j-drama", "J-Drama (Japón)"], ["dorama", "Doramas Asia"], ["sci-fi", "Sci-Fi"],
          ["comedia", "Comedia"], ["thriller", "Thriller"], ["terror", "Terror"],
          ["fantasia", "Fantasía"], ["aventura", "Aventura"], ["animacion", "Animación"],
          ["crimen", "Crimen"], ["misterio", "Misterio"], ["documental", "Documental"], ["romance", "Romance"]
        ]},
        { key: "source", label: "Fuente", options: [["", "Todas"], ...TV_FIXED_SOURCES] },
        { key: "year", label: "Año", options: [
          ["", "Todos"], ["2025+", "2025–2026"], ["2020-2024", "2020–2024"],
          ["2010s", "2010s"], ["2000s", "2000s"], ["classic", "Clásicos (<2000)"]
        ]},
        { key: "quality", label: "Calidad / Audio", options: [
          ["", "Todas"], ["hd", "HD / 1080p"], ["latino", "Latino"], ["dual", "Dual"], ["sub", "Sub / VOSE"], ["castellano", "Castellano"]
        ]},
        { key: "sort", label: "Orden", options: [
          ["default", "Destacado"], ["year_desc", "Año ↓"], ["year_asc", "Año ↑"],
          ["rating", "Rating ↓"], ["az", "A–Z"], ["za", "Z–A"]
        ]}
      ];
    }
    if (mod === "live") {
      return [
        { key: "region", label: "Región", options: [
          ["", "Todas"], ["colombia", "Colombia"], ["latam", "Latinoamérica"],
          ["mexico", "México"], ["argentina", "Argentina"], ["espana", "España"], ["usa", "USA / Inglés"]
        ]},
        { key: "access", label: "Acceso", options: [
          ["", "Todos"], ["relay", "Nube CF"], ["http", "HTTP Directo"], ["hd", "HD / FHD"]
        ]},
        { key: "sort", label: "Orden", options: [["default", "Original"], ["az", "A–Z"], ["za", "Z–A"]] }
      ];
    }
    if (mod === "music") {
      const mSources = [["", "Todas"], ["musicmp3", "MusicMP3 ★"], ["goldenmp3", "GoldenMP3"], ["charts", "Charts"], ["soundcloud", "SoundCloud"], ["audius", "Audius"], ["hearthis", "HearThis"], ["radio", "Radios"], ["somafm", "SomaFM"], ["archaud", "Archive"]];
      return [
        { key: "genre", label: "Género", options: MUSIC_GENRE_CHIPS.map((c) => [c.id, c.priority ? `★ ${c.label}` : c.label]) },
        { key: "source", label: "Fuente", options: mSources },
        { key: "type", label: "Tipo", options: [["", "Todos"], ["album", "Álbumes"], ["track", "Canciones"], ["artist", "Artistas"], ["radio", "Radios"]] },
        { key: "artist", label: "Autor / Artista", options: [["", "Todos"], ...dynArtists.map((a) => [a.toLowerCase(), a])] },
        { key: "year", label: "Año", options: [["", "Todos"], ["2025+", "2025–2026"], ["2020-2024", "2020–2024"], ["2010s", "2010s"], ["2000s", "2000s"], ["classic", "Clásicos (<2000)"]] },
        { key: "sort", label: "Orden", options: [["priority", "Prioridad + MusicMP3"], ["musicmp3", "MusicMP3 Primero"], ["az", "A–Z"], ["year_desc", "Año ↓"]] }
      ];
    }
    if (mod === "arcade") {
      return [
        { key: "system", label: "Sistema", options: [
          ["", "Todos"], ["atari", "Atari 2600"], ["nes", "NES"], ["gb", "Game Boy"],
          ["sms", "Sega SMS"], ["originales", "Ports HTML5"], ["ligeros", "Ligeros TV"], ["dos", "MS-DOS / Arcade"]
        ]},
        { key: "compat", label: "Compatibilidad", options: [
          ["", "Todos"], ["tv", "Jugables TV (Emu/Port)"], ["emu", "Emuladores Reales"], ["embed", "MS-DOS Embed"]
        ]},
        { key: "decade", label: "Década", options: [
          ["", "Todas"], ["1970s", "1970s"], ["1980s", "1980s"], ["1990s", "1990s"], ["2000s+", "2000s+"]
        ]},
        { key: "players", label: "Jugadores", options: [["", "Todos"], ["1p", "1 Jugador"], ["2p", "1–2P / MP"]] },
        { key: "sort", label: "Orden", options: [["default", "Destacado"], ["year_asc", "Año ↑"], ["year_desc", "Año ↓"], ["az", "A–Z"]] }
      ];
    }
    if (mod === "library") {
      return [
        { key: "status", label: "Estado", options: [["", "Todos"], ["watching", "Viendo"], ["watched", "Visto"]] },
        { key: "type", label: "Tipo", options: [["", "Todos"], ["movie", "Películas"], ["series", "Series"], ["music", "Música"]] },
        { key: "source", label: "Fuente", options: [["", "Todas"], ...dynSources.map((s) => [s.toLowerCase(), s])] },
        { key: "sort", label: "Orden", options: [["recent", "Reciente"], ["progress", "Progreso ↓"], ["az", "A–Z"]] }
      ];
    }
    return [];
  }

  function filterAndSortItems(items, mod = state.module, skipGenreCheck = false) {
    const f = getModFilters(mod);
    let out = (items || []).filter((it) => {
      if (!it) return false;
      const hay = itemHaystack(it);
      if (mod === "home" || mod === "tv") {
        if (f.genre && !skipGenreCheck && !hay.includes(normText(f.genre))) return false;
        if (f.source && !itemSrcLabel(it).toLowerCase().includes(f.source) && String(it.src || "").toLowerCase() !== f.source) return false;
        if (f.year && !matchYearBucket(itemYearNum(it), f.year)) return false;
        if (f.quality) {
          if (f.quality === "hd" && !/\b(hd|720|1080|4k|fhd|bluray)\b/i.test(hay)) return false;
          else if (f.quality !== "hd" && !hay.includes(f.quality)) return false;
        }
      } else if (mod === "music") {
        if (f.genre && !skipGenreCheck) {
          const g = normText(f.genre).replace(/-/g, " ");
          if (g === "chillout") {
            if (!/\b(chillout|chill|ambient|downtempo|lo fi|lofi)\b/.test(hay)) return false;
          } else if (g === "darkwave") {
            if (!/\b(darkwave|post punk|coldwave|goth|synthwave|cure|joy division|bauhaus|depeche)\b/.test(hay)) return false;
          } else if (g === "tropical") {
            if (!/\b(tropical|cumbia|merengue|bachata|caribbean|vallenato|son)\b/.test(hay)) return false;
          } else if (!hay.includes(g)) return false;
        }
        if (f.source) {
          const s = `${it.src || ""} ${it.srcLabel || ""}`.toLowerCase();
          if (f.source === "soundcloud") { if (!s.includes("sc") && !s.includes("soundcloud")) return false; }
          else if (!s.includes(f.source)) return false;
        }
        if (f.type) {
          if (f.type === "album" && it.kind !== "album" && it.type !== "playlist" && it.kind !== "compilation") return false;
          if (f.type === "track" && it.type !== "track") return false;
          if (f.type === "artist" && it.kind !== "artist") return false;
          if (f.type === "radio" && !it.isLive && it.src !== "radio" && it.src !== "somafm") return false;
        }
        if (f.artist && !normText(it.artist || "").includes(f.artist)) return false;
        if (f.year && !matchYearBucket(itemYearNum(it), f.year)) return false;
      } else if (mod === "arcade") {
        if (f.system) {
          const sys = `${it.emu || ""} ${it.cat || ""} ${it.src || ""}`.toLowerCase();
          if (!sys.includes(f.system)) return false;
        }
        if (f.compat) {
          if (f.compat === "tv" && it.kind !== "emu" && it.kind !== "webapp") return false;
          if (f.compat === "emu" && it.kind !== "emu") return false;
          if (f.compat === "embed" && !it.embedUrl && it.kind !== "portal") return false;
        }
        if (f.decade && !matchYearBucket(itemYearNum(it), f.decade)) return false;
        if (f.players) {
          const pl = String(it.players || "").toLowerCase();
          if (f.players === "1p" && pl && pl !== "1p") return false;
          if (f.players === "2p" && !/2|mp/.test(pl)) return false;
        }
      } else if (mod === "library") {
        if (f.status === "watched" && !isEntryWatched(it)) return false;
        if (f.status === "watching" && isEntryWatched(it)) return false;
        if (f.type && !normText(it.type || "").includes(f.type)) return false;
        if (f.source && !itemSrcLabel(it).toLowerCase().includes(f.source)) return false;
      }
      return true;
    });
    const sort = f.sort || "default";
    if (sort === "az") out.sort((a, b) => String(a.title || "").localeCompare(String(b.title || ""), "es"));
    else if (sort === "za") out.sort((a, b) => String(b.title || "").localeCompare(String(a.title || ""), "es"));
    else if (sort === "year_desc") out.sort((a, b) => itemYearNum(b) - itemYearNum(a));
    else if (sort === "year_asc") out.sort((a, b) => (itemYearNum(a) || 9999) - (itemYearNum(b) || 9999));
    else if (sort === "rating") out.sort((a, b) => itemRatingNum(b) - itemRatingNum(a));
    else if (sort === "priority" && mod === "music") out.sort((a, b) => musicItemPriorityScore(b) - musicItemPriorityScore(a));
    else if (sort === "musicmp3" && mod === "music") out.sort((a, b) => ((b.src === "musicmp3" ? 1 : 0) - (a.src === "musicmp3" ? 1 : 0)) || (musicItemPriorityScore(b) - musicItemPriorityScore(a)));
    else if (sort === "progress" && mod === "library") out.sort((a, b) => ((b.durSec ? b.posSec / b.durSec : 0) - (a.durSec ? a.posSec / a.durSec : 0)));
    else if (sort === "recent" && mod === "library") out.sort((a, b) => (Number(b.ts) || 0) - (Number(a.ts) || 0));
    return out;
  }

  function filterAndSortLiveChannels(channels) {
    const f = getModFilters("live");
    let out = (channels || []).filter((ch) => {
      const hay = normText(`${ch.name || ""} ${ch.category || ""}`);
      if (f.region) {
        if (f.region === "colombia" && !/\b(colombia|caracol|rcn|señal|canal 1|citytv|teleantioquia|telecaribe|telepacifico|win sports|co\b)/.test(hay)) return false;
        else if (f.region === "latam" && !/\b(latino|latam|directv|espn|hbo|fox|axn|history|nat geo|tnt|space|cartoon|discovery|pluto|univision|telemundo)/.test(hay)) return false;
        else if (f.region === "mexico" && !/\b(mexico|televisa|azteca|las estrellas|multimedios|imagen)/.test(hay)) return false;
        else if (f.region === "argentina" && !/\b(argentina|telefe|tyc|tn\b|el trece|america tv)/.test(hay)) return false;
        else if (f.region === "espana" && !/\b(espana|spain|rtve|antena 3|la sexta|telecinco|movistar)/.test(hay)) return false;
        else if (f.region === "usa" && !/\b(usa|us\b|cnn|cbs|nbc|abc|fox news|english|bloomberg)/.test(hay)) return false;
      }
      if (f.access) {
        const u = String(ch.u || "").toLowerCase();
        if (f.access === "relay" && !u.includes("workers.dev")) return false;
        if (f.access === "http" && !u.startsWith("http://")) return false;
        if (f.access === "hd" && !/\b(hd|fhd|1080|720|4k)\b/.test(hay)) return false;
      }
      return true;
    });
    if (f.sort === "az") out.sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "es"));
    else if (f.sort === "za") out.sort((a, b) => String(b.name || "").localeCompare(String(a.name || ""), "es"));
    return out;
  }

  function renderFilterBar(sampleItems = [], resultCount = null) {
    const bar = $("#filterBar");
    if (!bar) return;
    if (state.module === "settings" || (state.module === "home" && state.subTab === "home" && !state.searchQuery)) {
      bar.classList.add("hidden");
      bar.innerHTML = "";
      return;
    }
    const defs = getFilterDefs(state.module, sampleItems);
    if (!defs.length) {
      bar.classList.add("hidden");
      bar.innerHTML = "";
      return;
    }
    const f = getModFilters(state.module);
    bar.innerHTML = "";
    defs.forEach((def) => {
      const cur = f[def.key] || "";
      const active = !isDefaultFilterVal(def.key, cur);
      const matchOpt = def.options.find(([val]) => val === cur);
      const valLabel = matchOpt ? matchOpt[1] : cur;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `filterPill focusable ${active ? "active" : ""}`;
      btn.dataset.fkey = def.key;
      btn.innerHTML = `${esc(def.label)}${active ? `: <strong>${esc(valLabel)}</strong>` : " ▾"}`;
      btn.addEventListener("click", () => openFilterPicker(def, cur));
      bar.appendChild(btn);
    });
    if (hasActiveFilters(state.module)) {
      const clr = document.createElement("button");
      clr.type = "button";
      clr.className = "filterPill clear focusable";
      clr.textContent = "Limpiar filtros";
      clr.addEventListener("click", () => clearModuleFilters(state.module));
      bar.appendChild(clr);
    }
    if (typeof resultCount === "number") {
      const cnt = document.createElement("span");
      cnt.className = "filterCount";
      cnt.textContent = `${resultCount} resultados`;
      bar.appendChild(cnt);
    }
    bar.classList.remove("hidden");
  }

  function openFilterPicker(def, curVal) {
    state.filterReturnFocusEl = document.activeElement;
    state.filterModalOpen = true;
    $("#filterModalTitle").textContent = `Filtrar por ${def.label}`;
    const grid = $("#filterOptionsGrid");
    grid.innerHTML = "";
    def.options.forEach(([val, lbl]) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `filterOptBtn focusable ${val === curVal ? "active" : ""}`;
      b.textContent = lbl;
      b.addEventListener("click", () => {
        getModFilters(state.module)[def.key] = val;
        if (state.module === "music" && def.key === "genre") {
          state.activeMusicGenre = val;
        }
        state.browseState = null;
        destroyInfiniteScroll();
        closeFilterModal();
        renderCurrentView();
      });
      grid.appendChild(b);
    });
    $("#filterModal").classList.remove("hidden");
    const target = grid.querySelector(".filterOptBtn.active") || grid.querySelector(".focusable");
    if (target) focusEl(target);
  }

  function closeFilterModal() {
    state.filterModalOpen = false;
    $("#filterModal").classList.add("hidden");
    const prev = state.filterReturnFocusEl;
    state.filterReturnFocusEl = null;
    if (prev && document.contains(prev) && isVisible(prev)) focusEl(prev);
  }

  // ---------- Card Builders ----------
  function buildMediaCard(item, opts = {}) {
    const badge = getBadgeInfo(item);
    const tier = opts.large ? "hd" : (opts.tiny ? "thumb" : "card");
    const poster = pickImgUrl(item, tier);
    const cls = opts.compact ? "mediaCard compact focusable" : opts.square ? "mediaCard square focusable" : "mediaCard focusable";
    const srcTag = item.srcLabel || item.src || (item.badge || "");
    const btn = document.createElement("button");
    btn.className = cls;
    btn.type = "button";
    btn.innerHTML = `
      <div class="cardFallback">${esc((item.title || "E").slice(0, 18))}</div>
      ${poster ? `<img class="poster" src="${esc(poster)}" alt="" loading="lazy" decoding="async" ${imgFallbackAttr(item)}>` : ""}
      <div class="cardTopBadges">
        ${srcTag ? `<span class="badgeTag source">${esc(srcTag)}</span>` : `<span></span>`}
        ${badge ? `<span class="badgeTag ${badge.cls}">${esc(badge.label)}</span>` : ""}
      </div>
      <div class="cardFooter">
        <div class="cardText">
          <div class="cardTitle">${esc(item.title || "Sin título")}</div>
          <div class="cardSub">${esc(cleanMetaText(item))}</div>
          ${badge && badge.pct > 0 ? `<div class="miniProg ${badge.cls}"><div style="width:${badge.pct}%"></div></div>` : ""}
        </div>
        <div class="playDot">▶</div>
      </div>
    `;
    btn.addEventListener("click", () => opts.onClick ? opts.onClick(item) : openMediaItem(item));
    const posterImg = btn.querySelector("img.poster");
    if (posterImg && isMusicArtLowRes(item)) {
      hydrateHdMusicArt(posterImg, item, tier);
    }
    return btn;
  }

  function renderLoading(msg = "Cargando contenido...") {
    $("#contentArea").innerHTML = `<div class="loadingState"><div class="spinner"></div><span>${esc(msg)}</span></div>`;
  }

  function renderError(msg) {
    $("#contentArea").innerHTML = `<div class="emptyState"><strong>No se pudo cargar</strong><span>${esc(msg)}</span></div>`;
  }

  // ---------- Views: HOME / TV ----------
  async function loadHubTab(tab) {
    if (!isConfigured()) {
      return buildDemoHub(tab);
    }
    if (state.hubCache[tab] && Date.now() - state.hubCache[tab].ts < 120000) {
      return state.hubCache[tab].data;
    }
    const data = await apiJson(`/api/hub?tab=${encodeURIComponent(tab)}`, { timeout: 18000 });
    if (data && data.ok) {
      state.hubCache[tab] = { ts: Date.now(), data };
      return data;
    }
    // Fallback if "home" transiently fails
    if (tab === "home") {
      const fb = await apiJson("/api/hub?tab=inicio", { timeout: 18000 });
      if (fb && fb.ok) {
        state.hubCache[tab] = { ts: Date.now(), data: fb };
        return fb;
      }
    }
    throw new Error((data && data.error) || "Respuesta vacía del hub");
  }

  async function ensureIptvCatalog(force = false) {
    if (!force && Array.isArray(state.iptvCatalog) && state.iptvCatalog.length) {
      return true;
    }
    if (!isConfigured()) return false;
    if (state.iptvLoadPromise) return state.iptvLoadPromise;
    state.iptvLoading = true;
    state.iptvLastErr = "";
    state.iptvLoadPromise = apiJson("/api/iptv-catalog", { timeout: 22000 })
      .then((data) => {
        const cats = data && Array.isArray(data.categories) ? data.categories : [];
        if (cats.length) {
          state.iptvCatalog = cats;
          try {
            localStorage.setItem(IPTV_CACHE_KEY, JSON.stringify({ ts: Date.now(), categories: cats }));
          } catch { /* quota full on mobile WebView is safe to ignore; stays in RAM */ }
          return true;
        }
        state.iptvLastErr = (data && data.error) || "Catálogo vacío en el servidor";
        return false;
      })
      .catch((err) => {
        state.iptvLastErr = (err && err.message) || "No se pudo descargar el catálogo IPTV";
        return false;
      })
      .finally(() => {
        state.iptvLoading = false;
        state.iptvLoadPromise = null;
      });
    return state.iptvLoadPromise;
  }

  async function renderTvFilteredBrowse(querySpec) {
    const seq = ++state.browseRenderSeq;
    const area = $("#contentArea");
    destroyInfiniteScroll();
    renderLoading(`Cargando ${querySpec.title}...`);
    try {
      const data = await apiJson(`/api/browse?src=${encodeURIComponent(querySpec.src)}&cat=${encodeURIComponent(querySpec.cat || "")}&page=1`, { timeout: 20000 });
      if (seq !== state.browseRenderSeq) return;
      const bState = {
        kind: "tv",
        src: querySpec.src,
        cat: querySpec.cat || "",
        title: querySpec.title,
        page: 1,
        hasNext: Boolean(data.hasNext),
        loading: false,
        items: [],
        seen: new Set()
      };
      dedupeAppendItems(bState, data.items || []);
      state.browseState = bState;

      area.innerHTML = "";
      const hdr = document.createElement("div");
      hdr.className = "shelfHeader";
      const hTitle = document.createElement("h2");
      hTitle.textContent = `${querySpec.title}`;
      const hCount = document.createElement("span");
      hdr.append(hTitle, hCount);
      area.appendChild(hdr);

      const grid = document.createElement("div");
      grid.className = "mediaGrid";
      area.appendChild(grid);

      const skipGenre = Boolean(getModFilters(state.module).genre);
      const filteredInit = filterAndSortItems(bState.items, state.module, skipGenre);
      filteredInit.forEach((it) => grid.appendChild(buildMediaCard(it)));
      hCount.textContent = `${filteredInit.length} títulos · pág ${bState.page}${bState.hasNext ? "+" : ""}`;
      if (!filteredInit.length) {
        const em = document.createElement("div");
        em.className = "emptyState";
        em.innerHTML = `<strong>Sin coincidencias en ${esc(querySpec.title)}</strong><span>Prueba otro género/fuente o pulsa "Limpiar filtros".</span>`;
        area.appendChild(em);
      }
      renderFilterBar(bState.items, filteredInit.length);

      const loadMoreTv = async () => {
        if (bState.loading || !bState.hasNext || seq !== state.browseRenderSeq) return;
        bState.loading = true;
        mountInfiniteFooter(area, bState, loadMoreTv);
        try {
          const nextPg = bState.page + 1;
          const nd = await apiJson(`/api/browse?src=${encodeURIComponent(bState.src)}&cat=${encodeURIComponent(bState.cat)}&page=${nextPg}`, { timeout: 20000 });
          if (seq !== state.browseRenderSeq) return;
          bState.page = nextPg;
          const addedRaw = dedupeAppendItems(bState, nd.items || []);
          bState.hasNext = Boolean(nd.hasNext) && addedRaw.length > 0;
          const addedFiltered = filterAndSortItems(addedRaw, state.module, skipGenre);
          addedFiltered.forEach((it) => grid.appendChild(buildMediaCard(it)));
          const totalFiltered = filterAndSortItems(bState.items, state.module, skipGenre).length;
          hCount.textContent = `${totalFiltered} títulos · pág ${bState.page}${bState.hasNext ? "+" : ""}`;
          const cntEl = $("#filterBar .filterCount");
          if (cntEl) cntEl.textContent = `${totalFiltered} resultados`;
        } catch (err) {
          showToast("No se pudo cargar más: " + err.message);
          bState.hasNext = false;
        } finally {
          bState.loading = false;
          if (seq === state.browseRenderSeq) mountInfiniteFooter(area, bState, loadMoreTv);
        }
      };
      mountInfiniteFooter(area, bState, loadMoreTv);
    } catch (err) {
      if (seq === state.browseRenderSeq) renderError(err.message);
    }
  }

  async function renderHomeOrTv() {
    destroyInfiniteScroll();
    if (state.searchQuery) {
      await renderGlobalSearch(state.searchQuery);
      return;
    }
    if (state.module === "tv" && state.subTab === "sources") {
      await renderSourcesView();
      return;
    }
    const tab = state.subTab || "home";
    const f = getModFilters(state.module);
    if (isConfigured() && (state.module === "tv" || tab !== "home") && (f.genre || f.source)) {
      const qSpec = resolveTvBackendQuery(tab, f);
      if (qSpec) {
        await renderTvFilteredBrowse(qSpec);
        return;
      }
    }
    const seq = ++state.browseRenderSeq;
    renderLoading(`Cargando ${tab}...`);
    try {
      const data = await loadHubTab(tab);
      if (seq !== state.browseRenderSeq) return;
      const area = $("#contentArea");
      area.innerHTML = "";
      const heroList = Array.isArray(data.hero) ? data.hero : [];
      const shelves = Array.isArray(data.shelves) ? data.shelves : [];
      state.heroItems = heroList.length ? heroList : ((shelves[0] && shelves[0].items) || []);
      if (state.heroIdx >= state.heroItems.length) state.heroIdx = 0;

      if (state.module === "home" && tab === "home") {
        renderFilterBar([]);
        // Obsidian Glass Bento Layout
        const grid = document.createElement("div");
        grid.className = "homeGrid";

        // Left column: New Episodes + Continue Watching
        const leftCol = document.createElement("div");
        leftCol.className = "leftCol";

        const newBox = document.createElement("div");
        newBox.className = "glassBox";
        const newItems = ((shelves[0] && shelves[0].items) || []).slice(0, 2);
        newBox.innerHTML = `<div class="boxHead"><h3>Nuevos estrenos</h3><span>${esc((shelves[0] && shelves[0].title) || "Hoy")}</span></div>`;
        newItems.forEach((it) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = "wideCard focusable";
          b.innerHTML = `
            ${pickImgUrl(it, "hd") ? `<img class="bgArt" src="${esc(pickImgUrl(it, "hd"))}" alt="" loading="lazy" decoding="async" ${imgFallbackAttr(it)}>` : ""}
            <div class="wideCardContent">
              <div>
                <div class="wideCardTitle">${esc(it.title || "")}</div>
                <div class="wideCardMeta">${esc(it.srcLabel || it.year || it.type || "")}</div>
              </div>
              <div class="playDot">▶</div>
            </div>
          `;
          b.addEventListener("click", () => openMediaItem(it));
          newBox.appendChild(b);
        });
        leftCol.appendChild(newBox);

        const cwBox = document.createElement("div");
        cwBox.className = "glassBox";
        const cwItems = [...state.store.history]
          .sort((a, b) => (isEntryWatched(a) ? 1 : 0) - (isEntryWatched(b) ? 1 : 0) || (Number(b.ts) || 0) - (Number(a.ts) || 0))
          .slice(0, 4);
        cwBox.innerHTML = `<div class="boxHead"><h3>Continuar viendo</h3><span>${cwItems.length} títulos</span></div>`;
        if (!cwItems.length) {
          cwBox.innerHTML += `<div style="font-size:12.5px;color:var(--text-muted);padding:12px 4px;">Aún no tienes reproducciones. Tu historial y progreso se sincronizan entre TVs.</div>`;
        } else {
          cwItems.forEach((h) => {
            const bi = getBadgeInfo(h) || { label: "VIENDO", cls: "watching", pct: 5 };
            const row = document.createElement("button");
            row.type = "button";
            row.className = "cwItem focusable";
            row.innerHTML = `
              <img class="cwThumb" src="${esc(pickImgUrl(h, "thumb") || "assets/bg_obsidian.jpg")}" alt="" loading="lazy" decoding="async" onerror="this.src='assets/bg_obsidian.jpg'">
              <div class="cwMeta">
                <div class="cwTitle">${esc(h.title || "")}</div>
                <div class="cwSub">${esc(h.epTitle || fmtTime(h.posSec))} · ${esc(bi.label)}</div>
                <div class="miniProg ${bi.cls}"><div style="width:${bi.pct}%"></div></div>
              </div>
              <div class="playDot" style="width:32px;height:32px;font-size:11px;">▶</div>
            `;
            row.addEventListener("click", () => openMediaItem(h));
            cwBox.appendChild(row);
          });
        }
        leftCol.appendChild(cwBox);
        grid.appendChild(leftCol);

        // Right column: Hero + You Might Like shelf
        const rightCol = document.createElement("div");
        rightCol.className = "rightCol";
        rightCol.appendChild(buildHeroBanner());

        const pickShelf = shelves[1] || shelves[0];
        if (pickShelf && Array.isArray(pickShelf.items)) {
          const sec = document.createElement("section");
          sec.className = "shelfSection";
          sec.innerHTML = `<div class="shelfHeader"><h2>Te puede gustar</h2><button class="pillBtn sm focusable" type="button" data-go-tv="1">Ver todo</button></div>`;
          const row = document.createElement("div");
          row.className = "shelfRow";
          pickShelf.items.slice(0, 4).forEach((it) => row.appendChild(buildMediaCard(it, { compact: true })));
          sec.appendChild(row);
          sec.querySelector("[data-go-tv]").addEventListener("click", () => switchModule("tv", "movies"));
          rightCol.appendChild(sec);
        }

        grid.appendChild(rightCol);
        area.appendChild(grid);

        // Unified 4-Module Strip
        const strip = document.createElement("div");
        strip.className = "moduleStrip";
        const mods = [
          { mod: "tv", name: "EclipseTV", sub: "Cine, Series y Anime", icon: "▶", bg: "linear-gradient(135deg,#f59e0b,#ea580c)" },
          { mod: "live", name: "EclipseLive", sub: `${state.iptvCatalog.reduce((a, c) => a + (c.channels?.length || 0), 0)} canales IPTV`, icon: "◉", bg: "linear-gradient(135deg,#38bdf8,#2563eb)" },
          { mod: "music", name: "EclipseMusic", sub: "Charts, Radios y Letras", icon: "♪", bg: "linear-gradient(135deg,#a855f7,#ec4899)" },
          { mod: "arcade", name: "EclipseArcade", sub: "Atari, NES, GB, MS-DOS", icon: "⊞", bg: "linear-gradient(135deg,#34d399,#059669)" }
        ];
        mods.forEach((m) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "moduleTile focusable";
          btn.innerHTML = `<div class="moduleTileIcon" style="background:${m.bg}">${m.icon}</div><div><strong>${esc(m.name)}</strong><small>${esc(m.sub)}</small></div>`;
          btn.addEventListener("click", () => switchModule(m.mod));
          strip.appendChild(btn);
        });
        area.appendChild(strip);

        // Remaining shelves below the fold
        shelves.slice(2, 6).forEach((sh) => {
          if (!sh.items || !sh.items.length) return;
          const sec = document.createElement("section");
          sec.className = "shelfSection";
          sec.innerHTML = `<div class="shelfHeader"><h2>${esc(sh.title || "Catálogo")}</h2></div>`;
          const row = document.createElement("div");
          row.className = "shelfRow";
          sh.items.slice(0, 4).forEach((it) => row.appendChild(buildMediaCard(it)));
          sec.appendChild(row);
          area.appendChild(sec);
        });
      } else {
        // Dedicated Hero + Full Shelves View with Filters
        const allItems = shelves.flatMap((sh) => sh.items || []);
        const filtering = hasActiveFilters(state.module);
        if (!filtering && state.heroItems.length) area.appendChild(buildHeroBanner());
        let totalShown = 0;
        shelves.forEach((sh) => {
          const filtered = filterAndSortItems(sh.items || [], state.module);
          if (!filtered.length) return;
          totalShown += filtered.length;
          const sec = document.createElement("section");
          sec.className = "shelfSection";
          sec.innerHTML = `<div class="shelfHeader"><h2>${esc(sh.title || "")}</h2><span>${filtered.length} títulos</span></div>`;
          const mg = document.createElement("div");
          mg.className = "mediaGrid";
          filtered.forEach((it) => mg.appendChild(buildMediaCard(it)));
          sec.appendChild(mg);
          area.appendChild(sec);
        });
        if (!totalShown) {
          area.innerHTML += `<div class="emptyState"><strong>Sin coincidencias con los filtros</strong><span>Pulsa "Limpiar filtros" para volver a ver todo.</span></div>`;
        }
        renderFilterBar(allItems, totalShown);

        // Append infinite catalog loader below curated hub shelves on Movies/Series/Doramas/Anime/Docs
        const moreSpec = isConfigured() ? resolveTabMoreBrowse(tab) : null;
        if (moreSpec) {
          const bState = {
            kind: "tv-more",
            src: moreSpec.src,
            cat: moreSpec.cat,
            title: moreSpec.title,
            page: 0,
            hasNext: true,
            loading: false,
            items: [],
            seen: new Set()
          };
          allItems.forEach((it) => { if (it) bState.seen.add(`${it.src || ""}|${it.id || ""}|${it.title || ""}`); });
          state.browseState = bState;

          const moreSec = document.createElement("section");
          moreSec.className = "shelfSection";
          const moreHdr = document.createElement("div");
          moreHdr.className = "shelfHeader";
          moreHdr.innerHTML = `<h2>${esc(moreSpec.title)}</h2><span id="moreTvCount">Catálogo completo</span>`;
          const moreGrid = document.createElement("div");
          moreGrid.className = "mediaGrid";
          moreSec.append(moreHdr, moreGrid);
          area.appendChild(moreSec);

          const loadMoreTab = async () => {
            if (bState.loading || !bState.hasNext || seq !== state.browseRenderSeq) return;
            bState.loading = true;
            mountInfiniteFooter(area, bState, loadMoreTab);
            try {
              const nextPg = bState.page + 1;
              const nd = await apiJson(`/api/browse?src=${encodeURIComponent(bState.src)}&cat=${encodeURIComponent(bState.cat)}&page=${nextPg}`, { timeout: 20000 });
              if (seq !== state.browseRenderSeq) return;
              bState.page = nextPg;
              const addedRaw = dedupeAppendItems(bState, nd.items || []);
              bState.hasNext = Boolean(nd.hasNext);
              const addedFiltered = filterAndSortItems(addedRaw, state.module);
              addedFiltered.forEach((it) => moreGrid.appendChild(buildMediaCard(it)));
              const mc = moreHdr.querySelector("#moreTvCount");
              if (mc) mc.textContent = `+${bState.items.length} títulos · pág ${bState.page}`;
            } catch {
              bState.hasNext = false;
            } finally {
              bState.loading = false;
              if (seq === state.browseRenderSeq) mountInfiniteFooter(area, bState, loadMoreTab);
            }
          };
          mountInfiniteFooter(area, bState, loadMoreTab);
        }
      }
    } catch (err) {
      renderError(err.message);
    }
  }

  function buildHeroBanner() {
    const it = state.heroItems[state.heroIdx] || {};
    const badge = getBadgeInfo(it);
    const fav = isFavorite(it);
    const hero = document.createElement("div");
    hero.className = "heroBanner";
    hero.innerHTML = `
      ${pickImgUrl(it, "hero") ? `<img class="heroBg" src="${esc(pickImgUrl(it, "hero"))}" alt="" decoding="async" ${imgFallbackAttr(it)}>` : ""}
      <div class="heroContent">
        <div class="heroTop">
          <span class="badgeTag">Destacado</span>
          ${it.srcLabel ? `<span class="badgeTag source">${esc(it.srcLabel)}</span>` : ""}
          ${it.year ? `<span class="badgeTag">${esc(it.year)}</span>` : ""}
          ${badge ? `<span class="badgeTag ${badge.cls}">${esc(badge.label)}</span>` : ""}
        </div>
        <div>
          <h1 class="heroTitle">${esc(it.title || CFG.appName)}</h1>
          <p class="heroDesc">${esc(it.desc || it.sub || "Películas, series, TV en vivo, música y arcade en un solo lugar.")}</p>
        </div>
        <div class="heroActions">
          <div class="heroActionGroup">
            <button class="pillBtn primary focusable" type="button" id="heroPlayBtn">▶ ${badge && badge.cls === "watching" ? "Reanudar" : "Ver ahora"}</button>
            <button class="pillBtn focusable" type="button" id="heroFavBtn">${fav ? "✓ En Mi Lista" : "+ Mi Lista"}</button>
          </div>
          <div class="heroActionGroup">
            <button class="ctrlCircle focusable" type="button" id="heroPrev" title="Anterior">‹</button>
            <button class="ctrlCircle focusable" type="button" id="heroNext" title="Siguiente">›</button>
          </div>
        </div>
      </div>
    `;
    hero.querySelector("#heroPlayBtn").addEventListener("click", () => openMediaItem(it));
    hero.querySelector("#heroFavBtn").addEventListener("click", (e) => {
      toggleFavorite(it);
      e.currentTarget.textContent = isFavorite(it) ? "✓ En Mi Lista" : "+ Mi Lista";
    });
    hero.querySelector("#heroPrev").addEventListener("click", () => {
      if (!state.heroItems.length) return;
      state.heroIdx = (state.heroIdx - 1 + state.heroItems.length) % state.heroItems.length;
      const old = $(".heroBanner");
      if (old) {
        const nextHero = buildHeroBanner();
        old.replaceWith(nextHero);
        focusEl(nextHero.querySelector("#heroPrev"));
      }
    });
    hero.querySelector("#heroNext").addEventListener("click", () => {
      if (!state.heroItems.length) return;
      state.heroIdx = (state.heroIdx + 1) % state.heroItems.length;
      const old = $(".heroBanner");
      if (old) {
        const nextHero = buildHeroBanner();
        old.replaceWith(nextHero);
        focusEl(nextHero.querySelector("#heroNext"));
      }
    });
    return hero;
  }

  async function renderSourcesView() {
    renderFilterBar([]);
    renderLoading("Cargando fuentes...");
    try {
      const data = await apiJson("/api/sources");
      const area = $("#contentArea");
      area.innerHTML = `<div class="shelfHeader"><h2>Fuentes activas de EclipseTV</h2></div>`;
      const grid = document.createElement("div");
      grid.className = "mediaGrid";
      (data.sources || []).forEach((s) => {
        const card = document.createElement("button");
        card.type = "button";
        card.className = "glassBox focusable";
        card.style.cssText = "text-align:left;cursor:pointer;min-height:150px;";
        card.innerHTML = `
          <span class="badgeTag" style="border-color:${esc(s.color || "#fff")}">${esc(s.tag || s.id)}</span>
          <h3 style="margin:12px 0 6px;font-size:17px;">${esc(s.name)}</h3>
          <p style="margin:0;font-size:12.5px;color:var(--text-muted);line-height:1.45;">${esc(s.desc || "")}</p>
        `;
        card.addEventListener("click", () => renderSourceBrowse(s));
        grid.appendChild(card);
      });
      area.appendChild(grid);
    } catch (err) {
      renderError(err.message);
    }
  }

  async function renderSourceBrowse(srcObj) {
    const seq = ++state.browseRenderSeq;
    destroyInfiniteScroll();
    renderLoading(`Explorando ${srcObj.name}...`);
    try {
      const data = await apiJson(`/api/browse?src=${encodeURIComponent(srcObj.id)}&cat=&page=1`, { timeout: 20000 });
      if (seq !== state.browseRenderSeq) return;
      const bState = {
        kind: "source",
        src: srcObj.id,
        cat: "",
        page: 1,
        hasNext: Boolean(data.hasNext),
        loading: false,
        items: [],
        seen: new Set()
      };
      dedupeAppendItems(bState, data.items || []);
      state.browseState = bState;

      const area = $("#contentArea");
      area.innerHTML = `<div class="shelfHeader"><h2>${esc(srcObj.name)}</h2><button class="pillBtn sm focusable" id="backSrc">← Fuentes</button></div>`;
      area.querySelector("#backSrc").addEventListener("click", () => { destroyInfiniteScroll(); renderSourcesView(); });
      const grid = document.createElement("div");
      grid.className = "mediaGrid";
      bState.items.forEach((it) => grid.appendChild(buildMediaCard(it)));
      area.appendChild(grid);

      const loadMoreSrc = async () => {
        if (bState.loading || !bState.hasNext || seq !== state.browseRenderSeq) return;
        bState.loading = true;
        mountInfiniteFooter(area, bState, loadMoreSrc);
        try {
          const nextPg = bState.page + 1;
          const nd = await apiJson(`/api/browse?src=${encodeURIComponent(bState.src)}&cat=&page=${nextPg}`, { timeout: 20000 });
          if (seq !== state.browseRenderSeq) return;
          bState.page = nextPg;
          const added = dedupeAppendItems(bState, nd.items || []);
          bState.hasNext = Boolean(nd.hasNext) && added.length > 0;
          added.forEach((it) => grid.appendChild(buildMediaCard(it)));
        } catch {
          bState.hasNext = false;
        } finally {
          bState.loading = false;
          if (seq === state.browseRenderSeq) mountInfiniteFooter(area, bState, loadMoreSrc);
        }
      };
      mountInfiniteFooter(area, bState, loadMoreSrc);
    } catch (err) {
      if (seq === state.browseRenderSeq) renderError(err.message);
    }
  }

  async function renderGlobalSearch(query) {
    if (state.module === "live") {
      state.iptvFilter = query;
      renderLiveView();
      return;
    }
    if (state.module === "music") {
      await renderMusicSearch(query);
      return;
    }
    if (state.module === "arcade") {
      await renderArcadeSearch(query);
      return;
    }
    renderLoading(`Buscando "${query}" en todas las fuentes...`);
    try {
      const data = await apiJson(`/api/search?src=all&q=${encodeURIComponent(query)}`, { timeout: 22000 });
      const rawItems = data.items || [];
      const items = filterAndSortItems(rawItems, state.module);
      renderFilterBar(rawItems, items.length);
      const area = $("#contentArea");
      area.innerHTML = `<div class="shelfHeader"><h2>Resultados para "${esc(query)}"</h2><span>${items.length} de ${rawItems.length}</span></div>`;
      if (!items.length) {
        area.innerHTML += `<div class="emptyState">Sin resultados${hasActiveFilters(state.module) ? " con los filtros actuales" : ". Prueba con otro término"}.</div>`;
        return;
      }
      const grid = document.createElement("div");
      grid.className = "mediaGrid";
      items.forEach((it) => grid.appendChild(buildMediaCard(it)));
      area.appendChild(grid);
    } catch (err) {
      renderError(err.message);
    }
  }

  // ---------- Open Media Detail / Play ----------
  async function openMediaItem(item) {
    if (!item) return;
    if (item.src === "demo") {
      switchModule("settings");
      showToast("Conecta tu Worker en Perfil → Servidor para reproducir contenido real");
      return;
    }
    if (item.type === "playlist") {
      await openPlaylist(item);
      return;
    }
    if (item.type === "track") {
      await playMusicItem(item, [item], 0, true);
      return;
    }
    if (item.playUrl && item.type !== "series") {
      openVideoPlayer(item, [{ url: item.playUrl, q: (item.videoType || "AUTO").toUpperCase() }], item.subs || []);
      return;
    }
    if (item.resolveUrl && item.type !== "series") {
      await resolveAndPlay(item);
      return;
    }
    if (item.type === "series" && item.src && item.id) {
      await openSeriesModal(item);
      return;
    }
    if (item.resolveUrl) {
      await resolveAndPlay(item);
      return;
    }
    openDetailModal(item, null, []);
  }

  function playEpisodeItem(ep, epList = [], epIdx = -1) {
    if (!ep) return;
    if (ep.playUrl) {
      openVideoPlayer(ep, [{ url: ep.playUrl, q: (ep.videoType || "HLS").toUpperCase() }], ep.subs || [], epList, epIdx);
    } else if (ep.resolveUrl) {
      resolveAndPlay(ep, epList, epIdx);
    } else {
      showToast("Episodio sin enlace reproducible");
    }
  }

  function showExternalEmbedModal(title, embedUrl, reason) {
    const modal = $("#detailModal");
    const panel = $("#detailPanel");
    state.lastFocusEl = document.activeElement;
    panel.innerHTML = `
      <div class="drawerHead">
        <h3>${esc(title)}</h3>
        <button class="pillBtn sm glass focusable" id="extCloseBtn" type="button">Cerrar</button>
      </div>
      <div style="padding:18px 4px;line-height:1.55;color:var(--text-muted);font-size:14px;">
        <p style="margin:0 0 12px;color:var(--text-main);"><strong>Este estreno requiere IP residencial en navegador web.</strong></p>
        <p style="margin:0 0 16px;">${esc(reason || "El CDN de video bloquea el proxy en la nube (CORS / decoy por ASN).")} Puedes abrir el reproductor directamente en una pestaña nueva o usar el APK de Android TV / móvil (reproducción interna directa en HD).</p>
        <div style="display:flex;flex-wrap:wrap;gap:10px;">
          <a class="pillBtn primary focusable" href="${esc(embedUrl)}" target="_blank" rel="noopener noreferrer">▶ Abrir reproductor en pestaña</a>
          <a class="pillBtn glass focusable" href="https://github.com/juantomoo/EclipseTV/releases/latest" target="_blank" rel="noopener noreferrer">↓ Descargar APK Android TV/Móvil</a>
        </div>
      </div>
    `;
    panel.querySelector("#extCloseBtn").addEventListener("click", closeDetailModal);
    modal.classList.remove("hidden");
    const f = panel.querySelector("a.pillBtn.primary");
    if (f) focusEl(f);
  }

  function unpackDeanClient(html) {
    const m = /eval\(function\(p,a,c,k,e,[dr]\)\{[\s\S]*?\}\('([\s\S]*?)',(\d+),(\d+),'([^']*)'\.split\('\|'\)/.exec(String(html || ""));
    if (!m) return String(html || "");
    const p = m[1];
    const a = parseInt(m[2], 10);
    const c = parseInt(m[3], 10);
    const k = m[4].split("|");
    const digits = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const baseN = (num) => (num < a ? digits[num] : baseN(Math.floor(num / a)) + digits[num % a]);
    const dict = {};
    for (let i = 0; i < c; i++) {
      const key = baseN(i);
      dict[key] = k[i] ? k[i] : key;
    }
    return p.replace(/\b\w+\b/g, (tok) => (dict[tok] !== undefined ? dict[tok] : tok));
  }

  function extractStreamWishNative(embedUrl) {
    if (!window.EclipseNative || typeof window.EclipseNative.fetchEmbedHtml !== "function") return "";
    try {
      const html = window.EclipseNative.fetchEmbedHtml(embedUrl, "https://poseidonhd2.co/");
      if (!html) return "";
      const unp = unpackDeanClient(html);
      const m2 = /"hls2"\s*:\s*"(https?:[^"]+)"/i.exec(unp);
      if (m2 && m2[1]) return m2[1].replace(/\\\//g, "/");
      const mAny = /"(?:hls\d+|file)"\s*:\s*"(https?:[^"]+\.(?:m3u8|txt)[^"]*)"/i.exec(unp);
      if (mAny && mAny[1]) return mAny[1].replace(/\\\//g, "/");
    } catch { /* ignore */ }
    return "";
  }

  async function resolveAndPlay(item, epList = [], epIdx = -1) {
    stopAllMediaExcept("video");
    showToast("Resolviendo stream...", 4000);
    try {
      const res = await fetchJsonDirect(item.resolveUrl, { timeout: 18000 });
      // Prefer residential-IP extraction on Android TV/mobile APK because StreamWish binds HLS tokens to requester ASN
      if (res && res.clientExtract && res.clientExtract.embedUrl) {
        if (window.EclipseNative && typeof window.EclipseNative.fetchEmbedHtml === "function") {
          const direct = extractStreamWishNative(res.clientExtract.embedUrl);
          if (direct) {
            const clone = Object.assign({}, item, { videoType: "hls" });
            openVideoPlayer(clone, [{ url: direct, q: `${res.clientExtract.lang || "HD"} Directo`, lang: res.clientExtract.lang || "" }], [], epList, epIdx);
            return;
          }
        } else if (!res.ok) {
          showExternalEmbedModal(item.title || "Reproducir estreno", res.clientExtract.embedUrl, res.error || "");
          return;
        }
      }
      if (!res || res.ok === false) {
        throw new Error((res && res.error) || "No se pudo resolver el enlace");
      }
      // Archive.org / multi-part videos
      if (res.multi && Array.isArray(res.parts) && res.parts.length) {
        const partEps = res.parts.map((pt, i) => ({
          id: `${item.id || "part"}_${pt.num || i + 1}`,
          src: item.src || "archive",
          srcLabel: item.srcLabel || "Archive",
          title: item.title || "Archivo",
          epTitle: pt.title || `Parte ${i + 1}`,
          poster: item.poster || "",
          type: "episode",
          videoType: pt.videoType || "mp4",
          playUrl: pt.playUrl,
          subs: pt.subs || res.subs || []
        }));
        openDetailModal(item, [{ name: "Partes disponibles", episodes: partEps }], partEps);
        return;
      }
      const qList = [];
      if (Array.isArray(res.alts)) {
        res.alts.forEach((a) => {
          if (a && a.url) qList.push({ url: a.url, q: a.q || "HD", lang: a.lang || "", kind: a.kind || "" });
        });
      }
      if (res.playUrl && !qList.some((x) => x.url === res.playUrl)) {
        qList.unshift({ url: res.playUrl, q: (res.videoType || "MP4").toUpperCase() });
      }
      if (!qList.length) throw new Error("El servidor no devolvió URL de video");
      const clone = Object.assign({}, item, { videoType: res.videoType || item.videoType || "mp4" });
      openVideoPlayer(clone, qList, res.subs || [], epList, epIdx);
    } catch (err) {
      sendDebugLog("RESOLVE_ERR", `${item.src || ""} ${item.title || ""}: ${err.message}`, item.resolveUrl || "");
      showToast("Error: " + err.message, 4500);
    }
  }

  async function openSeriesModal(item) {
    state.lastFocusEl = document.activeElement;
    state.seriesItem = item;
    state.seriesSeasons = [];
    state.seriesSeasonIdx = 0;
    openDetailModal(item, null, null);
    try {
      const data = await apiJson(`/api/series?src=${encodeURIComponent(item.src)}&id=${encodeURIComponent(item.id)}`, { timeout: 22000 });
      const merged = Object.assign({}, item, {
        desc: data.desc || item.desc || "",
        poster: data.poster || item.poster || ""
      });
      let seasons = [];
      if (Array.isArray(data.seasons) && data.seasons.length) {
        seasons = data.seasons
          .filter((se) => se && Array.isArray(se.episodes) && se.episodes.length)
          .map((se, sIdx) => {
            const sNumM = /(\d+)/.exec(String(se.name || ""));
            const sNum = sNumM && /temp|season/i.test(String(se.name || "")) ? parseInt(sNumM[1], 10) : (sIdx + 1);
            return {
              name: se.name || `Temporada ${sIdx + 1}`,
              episodes: se.episodes.map((ep, eIdx) => {
                const epT = ep.title || `Episodio ${eIdx + 1}`;
                const m1 = /(\d{1,2})\s*[xX]\s*(\d{1,3})/.exec(epT);
                const m2 = /(?:episodio|cap[ií]tulo|ep\.?)\s*(\d{1,4})/i.exec(epT);
                return Object.assign({}, merged, ep, {
                  title: merged.title,
                  seriesTitle: merged.title,
                  epTitle: epT,
                  seasonName: se.name || `Temporada ${sIdx + 1}`,
                  seasonNum: ep.seasonNum || (m1 ? parseInt(m1[1], 10) : sNum),
                  epNum: typeof ep.epNum === "number" ? ep.epNum : (m1 ? parseInt(m1[2], 10) : (m2 ? parseInt(m2[1], 10) : (eIdx + 1))),
                  type: "episode",
                  poster: ep.poster || merged.poster || ""
                });
              })
            };
          });
      } else if (Array.isArray(data.episodes) && data.episodes.length) {
        const flat = data.episodes.map((ep, eIdx) => Object.assign({}, merged, ep, {
          title: merged.title,
          seriesTitle: merged.title,
          epTitle: ep.title || `Episodio ${eIdx + 1}`,
          seasonNum: ep.seasonNum || 1,
          epNum: typeof ep.epNum === "number" ? ep.epNum : (eIdx + 1),
          type: "episode",
          poster: ep.poster || merged.poster || ""
        }));
        seasons = [{ name: "Episodios", episodes: flat }];
      }
      state.seriesItem = merged;
      state.seriesSeasons = seasons;
      state.seriesSeasonIdx = 0;
      const flatEps = seasons.length ? seasons[0].episodes : [];
      openDetailModal(merged, seasons, flatEps);
    } catch (err) {
      sendDebugLog("SERIES_ERR", `${item.src || ""} ${item.title || ""}: ${err.message}`);
      const epWrap = $("#dmEpWrap");
      if (epWrap) {
        epWrap.innerHTML = `<div class="emptyState" style="min-height:110px;"><strong>No se pudieron cargar episodios</strong><span>${esc(err.message)}</span></div>`;
      }
    }
  }

  function closeDetailModal() {
    $("#detailModal").classList.add("hidden");
    const prev = state.lastFocusEl;
    state.lastFocusEl = null;
    if (prev && document.contains(prev)) focusEl(prev);
  }

  function openDetailModal(item, seasons, currentEpisodes, focusSeasonIdx = -1) {
    if (!state.lastFocusEl && $("#detailModal").classList.contains("hidden")) {
      state.lastFocusEl = document.activeElement;
    }
    const modal = $("#detailModal");
    const panel = $("#detailPanel");
    const bi = getBadgeInfo(item);
    const fav = isFavorite(item);
    const allEps = Array.isArray(seasons) ? seasons.reduce((acc, s) => acc.concat(s.episodes || []), []) : (Array.isArray(currentEpisodes) ? currentEpisodes : []);
    // Pick smart resume episode (most recent watching/unwatched or Ep 1)
    let resumeEpIdx = -1;
    if (allEps.length) {
      const watching = allEps.findIndex((ep) => { const b = getBadgeInfo(ep); return b && b.cls === "watching"; });
      resumeEpIdx = watching >= 0 ? watching : 0;
    }
    const primaryEpLabel = resumeEpIdx > 0
      ? `Reanudar ${allEps[resumeEpIdx].epTitle || `Ep. ${resumeEpIdx + 1}`}`
      : (allEps.length ? "Reproducir Ep. 1" : (bi && bi.cls === "watching" ? "Reanudar" : "Reproducir"));

    panel.innerHTML = `
      <div class="detailHero">
        <img class="detailPoster" src="${esc(pickImgUrl(item, "hd") || "assets/bg_obsidian.jpg")}" alt="" decoding="async" onerror="this.src='assets/bg_obsidian.jpg'">
        <div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            ${item.srcLabel || item.src ? `<span class="badgeTag source">${esc(item.srcLabel || item.src)}</span>` : ""}
            ${item.year ? `<span class="badgeTag">${esc(item.year)}</span>` : ""}
            ${allEps.length ? `<span class="badgeTag">${allEps.length} episodios</span>` : ""}
            ${bi ? `<span class="badgeTag ${bi.cls}">${esc(bi.label)}</span>` : ""}
          </div>
          <h2 style="margin:4px 0 10px;font-size:28px;">${esc(item.title || "")}</h2>
          <p style="color:var(--text-muted);font-size:14px;line-height:1.5;margin:0 0 18px;">${esc(item.desc || "Sin sinopsis disponible.")}</p>
          <div style="display:flex;flex-wrap:wrap;gap:10px;">
            ${(allEps.length || item.resolveUrl || item.playUrl) ? `<button class="pillBtn primary focusable" id="dmPlayFirst" type="button">▶ ${esc(primaryEpLabel)}</button>` : ""}
            <button class="pillBtn glass focusable" id="dmFavBtn" type="button">${fav ? "✓ En Mi Lista" : "+ Mi Lista"}</button>
            <button class="pillBtn glass focusable" id="dmWatchBtn" type="button">${bi && bi.cls === "watched" ? "Marcar Viendo" : "Marcar Visto"}</button>
            <button class="pillBtn glass focusable" id="dmCloseBtn" type="button">Cerrar</button>
          </div>
        </div>
      </div>
      <div id="dmEpWrap"></div>
    `;
    modal.classList.remove("hidden");

    panel.querySelector("#dmCloseBtn").addEventListener("click", closeDetailModal);
    panel.querySelector("#dmFavBtn").addEventListener("click", (e) => {
      toggleFavorite(item);
      e.currentTarget.textContent = isFavorite(item) ? "✓ En Mi Lista" : "+ Mi Lista";
    });
    panel.querySelector("#dmWatchBtn").addEventListener("click", (e) => {
      toggleWatched(item);
      const nb = getBadgeInfo(item);
      e.currentTarget.textContent = nb && nb.cls === "watched" ? "Marcar Viendo" : "Marcar Visto";
    });

    const playFirst = panel.querySelector("#dmPlayFirst");
    if (playFirst) {
      playFirst.addEventListener("click", () => {
        closeDetailModal();
        if (allEps.length) {
          const targetIdx = resumeEpIdx >= 0 ? resumeEpIdx : 0;
          playEpisodeItem(allEps[targetIdx], allEps, targetIdx);
        } else if (item.playUrl) {
          openVideoPlayer(item, [{ url: item.playUrl, q: "AUTO" }], item.subs || []);
        } else if (item.resolveUrl) {
          resolveAndPlay(item);
        }
      });
    }

    const epWrap = panel.querySelector("#dmEpWrap");
    if (seasons === null) {
      epWrap.innerHTML = `<div class="loadingState" style="min-height:120px;"><div class="spinner"></div><span>Cargando episodios...</span></div>`;
    } else if (Array.isArray(seasons) && seasons.length) {
      if (seasons.length > 1) {
        const sBar = document.createElement("div");
        sBar.className = "seasonTabs";
        seasons.forEach((se, sIdx) => {
          const sb = document.createElement("button");
          sb.type = "button";
          sb.className = `tabPill focusable ${sIdx === state.seriesSeasonIdx ? "active" : ""}`;
          sb.textContent = se.name || `Temporada ${sIdx + 1}`;
          sb.addEventListener("click", () => {
            state.seriesSeasonIdx = sIdx;
            openDetailModal(item, seasons, se.episodes || [], sIdx);
          });
          sBar.appendChild(sb);
        });
        epWrap.appendChild(sBar);
      }
      const eps = Array.isArray(currentEpisodes) && currentEpisodes.length ? currentEpisodes : (seasons[state.seriesSeasonIdx]?.episodes || []);
      const hdr = document.createElement("h3");
      hdr.style.margin = "16px 0 10px";
      const sName = seasons[state.seriesSeasonIdx]?.name || "Episodios";
      hdr.textContent = /\(\d+\)/.test(sName) ? sName : `${sName} (${eps.length})`;
      epWrap.appendChild(hdr);
      const list = document.createElement("div");
      list.className = "epList";
      eps.forEach((ep, idx) => {
        const ebi = getBadgeInfo(ep);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "epBtn focusable";
        const subTxt = ebi ? ebi.label : (ep.desc ? ep.desc.slice(0, 62) : (ep.playUrl ? "HLS directo" : "Reproducir"));
        btn.innerHTML = `<strong>${esc(ep.epTitle || ep.title || `Episodio ${idx + 1}`)}</strong><small>${esc(subTxt)}</small>`;
        btn.addEventListener("click", () => {
          const globalIdx = allEps.indexOf(ep);
          closeDetailModal();
          playEpisodeItem(ep, allEps.length ? allEps : eps, globalIdx >= 0 ? globalIdx : idx);
        });
        list.appendChild(btn);
      });
      epWrap.appendChild(list);
    } else if (item.type === "series") {
      epWrap.innerHTML = `<div class="emptyState" style="min-height:110px;"><strong>Sin episodios disponibles en esta fuente</strong><span>Prueba buscando el título en otra fuente (Pelispedia, LaMovie o Pluto VOD).</span></div>`;
    }

    if (focusSeasonIdx >= 0) {
      const sBtns = $$(".seasonTabs .tabPill", epWrap);
      if (sBtns[focusSeasonIdx]) focusEl(sBtns[focusSeasonIdx]);
    } else {
      const focusTarget = panel.querySelector("#dmPlayFirst") || panel.querySelector(".focusable");
      if (focusTarget) focusEl(focusTarget);
    }
  }

  function closeModal(sel) {
    $(sel).classList.add("hidden");
  }

  // ---------- EclipseLive (IPTV) ----------
  function renderLiveView(keepCatFocus = false) {
    destroyInfiniteScroll();
    const area = $("#contentArea");
    if (!state.iptvCatalog.length) {
      if (!isConfigured()) {
        area.innerHTML = `<div class="emptyState"><strong>Inicia sesión para cargar EclipseLive</strong><span>Ve a Perfil e ingresa tu correo autorizado para descargar el catálogo de canales en vivo.</span><button class="pillBtn primary sm focusable" id="liveGoLogin" type="button">Ir a Perfil</button></div>`;
        const b = area.querySelector("#liveGoLogin");
        if (b) b.addEventListener("click", () => switchModule("settings"));
        return;
      }
      if (state.iptvLoading || !state.iptvLastErr) {
        renderLoading("Cargando catálogo IPTV desde la nube...");
        ensureIptvCatalog().then((ok) => {
          if (state.module === "live") {
            if (ok) renderLiveView(false);
            else {
              area.innerHTML = `<div class="emptyState"><strong>No se pudo cargar EclipseLive</strong><span>${esc(state.iptvLastErr || "Error de red")}</span><button class="pillBtn primary sm focusable" id="liveRetryBtn" type="button">Reintentar</button></div>`;
              const r = area.querySelector("#liveRetryBtn");
              if (r) r.addEventListener("click", () => { state.iptvLastErr = ""; renderLiveView(false); });
            }
          }
        });
        return;
      }
      area.innerHTML = `<div class="emptyState"><strong>Sin catálogo IPTV disponible</strong><span>${esc(state.iptvLastErr)}</span><button class="pillBtn primary sm focusable" id="liveRetryBtn" type="button">Reintentar</button></div>`;
      const r = area.querySelector("#liveRetryBtn");
      if (r) r.addEventListener("click", () => { state.iptvLastErr = ""; renderLiveView(false); });
      return;
    }
    const layout = document.createElement("div");
    layout.className = "iptvLayout";

    const catCol = document.createElement("div");
    catCol.className = "glassBox";
    catCol.innerHTML = `<div class="boxHead"><h3>Categorías</h3><span>${state.iptvCatalog.length}</span></div>`;
    const catList = document.createElement("div");
    catList.className = "catList";

    state.iptvCatalog.forEach((cat, idx) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `catItem focusable ${idx === state.iptvCatIdx && !state.iptvFilter ? "active" : ""}`;
      b.innerHTML = `<span>${esc(cat.category)}</span><span class="catCount">${(cat.channels || []).length}</span>`;
      b.addEventListener("click", () => {
        state.iptvCatIdx = idx;
        state.iptvFilter = "";
        state.searchQuery = "";
        updateSearchTriggerUi();
        renderLiveView(true);
      });
      catList.appendChild(b);
    });
    catCol.appendChild(catList);
    layout.appendChild(catCol);

    const chCol = document.createElement("div");
    let channels = [];
    let heading = "";
    if (state.iptvFilter) {
      const q = normText(state.iptvFilter);
      heading = `Filtro: "${state.iptvFilter}"`;
      state.iptvCatalog.forEach((cat) => {
        (cat.channels || []).forEach((ch) => {
          if (normText(ch.name).includes(q) || normText(cat.category).includes(q)) {
            channels.push(Object.assign({}, ch, { category: cat.category }));
          }
        });
      });
    } else {
      const cur = state.iptvCatalog[state.iptvCatIdx] || state.iptvCatalog[0];
      heading = cur.category;
      channels = (cur.channels || []).map((ch) => Object.assign({}, ch, { category: cur.category }));
    }

    const filteredChannels = filterAndSortLiveChannels(channels);
    renderFilterBar(filteredChannels, filteredChannels.length);

    chCol.innerHTML = `<div class="shelfHeader"><h2>${esc(heading)}</h2><span>${filteredChannels.length} canales</span></div>`;
    if (!filteredChannels.length) {
      chCol.innerHTML += `<div class="emptyState" style="min-height:180px;"><strong>Sin canales coincidentes</strong><span>Usa Buscar o limpia los filtros para ver todos los canales.</span></div>`;
    } else {
      const grid = document.createElement("div");
      grid.className = "channelGrid";
      filteredChannels.slice(0, 240).forEach((ch, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "channelCard focusable";
        const initials = (ch.name || "TV").replace(/[^A-Za-z0-9]/g, "").slice(0, 2).toUpperCase() || "TV";
        btn.innerHTML = `
          <div class="chIcon">${esc(initials)}</div>
          <div style="min-width:0;">
            <div class="chName">${esc(ch.name)}</div>
            <div class="chCat">${esc(ch.category || "EN VIVO")}</div>
          </div>
        `;
        btn.addEventListener("click", () => openLiveChannel(filteredChannels, idx));
        grid.appendChild(btn);
      });
      chCol.appendChild(grid);
    }
    layout.appendChild(chCol);

    area.innerHTML = "";
    area.appendChild(layout);
    if (keepCatFocus) {
      const activeCat = catList.querySelector(".catItem.active");
      if (activeCat) focusEl(activeCat);
    }
  }

  function openLiveChannel(list, idx) {
    const ch = list[idx];
    if (!ch || !ch.u) return;
    stopAllMediaExcept("video");
    state.playerIsLive = true;
    state.playerLiveList = list;
    state.playerLiveIdx = idx;
    openVideoPlayer(
      { title: ch.name, srcLabel: "LIVE", epTitle: ch.category || "EclipseLive", videoType: "hls" },
      [{ url: ch.u, q: "LIVE" }],
      []
    );
    showLiveZapBanner(ch.name, `${idx + 1} / ${list.length} · ${ch.category || "EN VIVO"}`);
  }

  function zapLive(delta) {
    if (!state.playerLiveList.length) return;
    const next = (state.playerLiveIdx + delta + state.playerLiveList.length) % state.playerLiveList.length;
    openLiveChannel(state.playerLiveList, next);
  }

  function showLiveZapBanner(title, meta) {
    const el = $("#liveZapBanner");
    if (!el) return;
    $("#zapTitle").textContent = title || "Canal";
    $("#zapMeta").textContent = meta || "EN VIVO";
    el.classList.remove("hidden");
    clearTimeout(state.zapTimer);
    state.zapTimer = setTimeout(() => el.classList.add("hidden"), 3200);
  }

  // ---------- EclipseMusic ----------
  function resolveMusicBackendQuery(tab, f) {
    const gSlug = String(f.genre || state.activeMusicGenre || "").trim().toLowerCase();
    const rawSrc = String(f.source || "").trim().toLowerCase();
    const srcMap = { soundcloud: "sc", sc: "sc", musicmp3: "musicmp3", goldenmp3: "goldenmp3", charts: "charts", audius: "audius", hearthis: "hearthis", radio: "radio", somafm: "somafm", archaud: "archaud" };
    const src = srcMap[rawSrc] || "";
    if (src) {
      const cat = gSlug || (src === "goldenmp3" ? "new" : src === "charts" ? "singles-chart" : src === "radio" ? "co" : src === "hearthis" ? "popular" : src === "archaud" ? "concerts" : src === "musicmp3" ? "new" : "all");
      const label = src === "sc" ? "SoundCloud" : src === "musicmp3" ? "MusicMP3" : src === "goldenmp3" ? "GoldenMP3" : src.toUpperCase();
      return { src, cat, title: gSlug ? `${gSlug.toUpperCase()} · ${label}` : label, skipGenre: Boolean(gSlug && (src === "musicmp3" || src === "audius" || src === "sc")) };
    }
    if (gSlug) {
      const gChip = MUSIC_GENRE_CHIPS.find((c) => c.id === gSlug) || { label: gSlug };
      return { src: "musicmp3", cat: gSlug, title: `${gChip.label} · MusicMP3`, skipGenre: true };
    }
    if (tab === "albums") return { src: "musicmp3", cat: "new", title: "Álbumes recientes · MusicMP3", skipGenre: false };
    return null;
  }

  async function renderMusicFilteredBrowse(qSpec) {
    const seq = ++state.browseRenderSeq;
    const area = $("#contentArea");
    destroyInfiniteScroll();
    renderLoading(`Cargando ${qSpec.title}...`);
    try {
      const data = await apiJson(`/music/source?src=${encodeURIComponent(qSpec.src)}&cat=${encodeURIComponent(qSpec.cat)}&page=1`, { timeout: 20000 });
      if (seq !== state.browseRenderSeq) return;
      const gChip = MUSIC_GENRE_CHIPS.find((c) => c.id === qSpec.cat);
      const bState = {
        kind: "music",
        src: qSpec.src,
        cat: qSpec.cat,
        page: 1,
        hasNext: Boolean(data.hasNext),
        loading: false,
        items: [],
        seen: new Set()
      };
      const tagIt = (arr) => (arr || []).map((it) => Object.assign({}, it, gChip ? { genre: it.genre || gChip.label } : {}));
      dedupeAppendItems(bState, tagIt(data.items || []));
      state.browseState = bState;

      area.innerHTML = "";
      const hdr = document.createElement("div");
      hdr.className = "shelfHeader";
      const hTitle = document.createElement("h2");
      hTitle.textContent = qSpec.title;
      const hCount = document.createElement("span");
      hdr.append(hTitle, hCount);
      area.appendChild(hdr);

      const grid = document.createElement("div");
      grid.className = "mediaGrid";
      area.appendChild(grid);

      const filtered = filterAndSortItems(bState.items, "music", qSpec.skipGenre);
      filtered.forEach((it, idx) => {
        grid.appendChild(buildMediaCard(it, {
          square: true,
          onClick: () => it.type === "playlist" ? openPlaylist(it) : playMusicItem(it, filtered, idx, true)
        }));
      });
      hCount.textContent = `${filtered.length} resultados · pág ${bState.page}${bState.hasNext ? "+" : ""}`;
      if (!filtered.length) {
        const em = document.createElement("div");
        em.className = "emptyState";
        em.innerHTML = `<strong>Sin resultados en ${esc(qSpec.title)}</strong><span>Prueba otro género o fuente en los filtros.</span>`;
        area.appendChild(em);
      }
      renderFilterBar(bState.items, filtered.length);

      const loadMoreMusic = async () => {
        if (bState.loading || !bState.hasNext || seq !== state.browseRenderSeq) return;
        bState.loading = true;
        mountInfiniteFooter(area, bState, loadMoreMusic);
        try {
          const nextPg = bState.page + 1;
          const nd = await apiJson(`/music/source?src=${encodeURIComponent(bState.src)}&cat=${encodeURIComponent(bState.cat)}&page=${nextPg}`, { timeout: 20000 });
          if (seq !== state.browseRenderSeq) return;
          bState.page = nextPg;
          const addedRaw = dedupeAppendItems(bState, tagIt(nd.items || []));
          bState.hasNext = Boolean(nd.hasNext) && addedRaw.length > 0;
          const allFiltered = filterAndSortItems(bState.items, "music", qSpec.skipGenre);
          const addedFiltered = filterAndSortItems(addedRaw, "music", qSpec.skipGenre);
          addedFiltered.forEach((it) => {
            const gi = allFiltered.indexOf(it);
            grid.appendChild(buildMediaCard(it, {
              square: true,
              onClick: () => it.type === "playlist" ? openPlaylist(it) : playMusicItem(it, allFiltered, gi >= 0 ? gi : 0, true)
            }));
          });
          hCount.textContent = `${allFiltered.length} resultados · pág ${bState.page}${bState.hasNext ? "+" : ""}`;
          const cntEl = $("#filterBar .filterCount");
          if (cntEl) cntEl.textContent = `${allFiltered.length} resultados`;
        } catch (err) {
          showToast("No se pudo cargar más música: " + err.message);
          bState.hasNext = false;
        } finally {
          bState.loading = false;
          if (seq === state.browseRenderSeq) mountInfiniteFooter(area, bState, loadMoreMusic);
        }
      };
      mountInfiniteFooter(area, bState, loadMoreMusic);
    } catch (err) {
      if (seq === state.browseRenderSeq) renderError(err.message);
    }
  }

  async function renderMusicView() {
    destroyInfiniteScroll();
    if (state.searchQuery) {
      await renderMusicSearch(state.searchQuery);
      return;
    }
    const tab = state.subTab || "home";
    const area = $("#contentArea");
    const mf = getModFilters("music");

    // Reactive backend fetch whenever genre or source filter is chosen (any Music tab!)
    if (isConfigured() && (mf.genre || mf.source || state.activeMusicGenre || tab === "albums")) {
      const mSpec = resolveMusicBackendQuery(tab, mf);
      if (mSpec && (mf.genre || mf.source || state.activeMusicGenre)) {
        await renderMusicFilteredBrowse(mSpec);
        return;
      }
    }

    renderLoading(`Cargando EclipseMusic (${tab})...`);
    if (!isConfigured()) {
      const demo = buildDemoHub("music");
      area.innerHTML = `<div class="emptyState"><strong>EclipseMusic · Vista previa web</strong><span>Conecta tu Worker en Perfil → Servidor para escuchar MusicMP3, radios y letras sincronizadas.</span></div>`;
      const row = document.createElement("div");
      row.className = "mediaGrid";
      row.style.marginTop = "18px";
      demo.hero.forEach((it) => row.appendChild(buildMediaCard(it, { square: true, onClick: () => switchModule("settings") })));
      area.appendChild(row);
      renderFilterBar([]);
      return;
    }
    try {
      const data = await apiJson(`/music/hub?tab=${encodeURIComponent(tab)}`, { timeout: 20000 });
      area.innerHTML = "";
      const shelves = data.shelves || [];
      const allItems = shelves.flatMap((sh) => sh.items || []);
      const filtering = hasActiveFilters("music");
      if (!filtering && Array.isArray(data.hero) && data.hero.length) {
        const h = data.hero[0];
        const banner = document.createElement("div");
        banner.className = "heroBanner";
        banner.style.height = "215px";
        banner.style.marginBottom = "18px";
        banner.innerHTML = `
          ${pickImgUrl(h, "hero") ? `<img class="heroBg" src="${esc(pickImgUrl(h, "hero"))}" alt="" decoding="async" ${imgFallbackAttr(h)}>` : ""}
          <div class="heroContent">
            <div class="heroTop"><span class="badgeTag source">${esc(h.srcLabel || "MUSICMP3")}</span></div>
            <div>
              <h1 class="heroTitle" style="font-size:28px;">${esc(h.title || "EclipseMusic")}</h1>
              <p class="heroDesc">${esc(h.artist || h.meta || "")}</p>
            </div>
            <div class="heroActions">
              <button class="pillBtn primary focusable" id="musHeroPlay">${h.type === "playlist" ? "▶ Abrir álbum" : "▶ Reproducir"}</button>
            </div>
          </div>
        `;
        banner.querySelector("#musHeroPlay").addEventListener("click", () => h.type === "playlist" ? openPlaylist(h) : playMusicItem(h, data.hero, 0, true));
        const mhImg = banner.querySelector("img.heroBg");
        if (mhImg && isMusicArtLowRes(h)) hydrateHdMusicArt(mhImg, h, "hero");
        area.appendChild(banner);
      }
      let totalShown = 0;
      shelves.forEach((sh) => {
        const items = filterAndSortItems(sh.items || [], "music");
        if (!items.length) return;
        totalShown += items.length;
        const sec = document.createElement("section");
        sec.className = "shelfSection";
        sec.innerHTML = `<div class="shelfHeader"><h2>${esc(sh.title || "")}</h2><span>${items.length}</span></div>`;
        const grid = document.createElement("div");
        grid.className = "mediaGrid";
        items.forEach((it, idx) => {
          grid.appendChild(buildMediaCard(it, {
            square: true,
            onClick: () => it.type === "playlist" ? openPlaylist(it) : playMusicItem(it, items, idx, true)
          }));
        });
        sec.appendChild(grid);
        area.appendChild(sec);
      });
      if (!totalShown) {
        area.innerHTML += `<div class="emptyState"><strong>Sin resultados con los filtros</strong><span>Pulsa "Limpiar filtros" para mostrar todo el catálogo.</span></div>`;
      }
      renderFilterBar(allItems, totalShown);
    } catch (err) {
      renderError(err.message);
    }
  }

  async function renderMusicSearch(q) {
    renderLoading(`Buscando música "${q}"...`);
    try {
      const data = await apiJson(`/music/search?q=${encodeURIComponent(q)}`, { timeout: 20000 });
      const rawItems = data.items || [];
      const items = filterAndSortItems(rawItems, "music");
      renderFilterBar(rawItems, items.length);
      const area = $("#contentArea");
      area.innerHTML = `<div class="shelfHeader"><h2>Música: "${esc(q)}"</h2><span>${items.length} de ${rawItems.length}</span></div>`;
      if (!items.length) {
        area.innerHTML += `<div class="emptyState"><strong>Sin resultados</strong><span>Prueba otro artista o limpia los filtros.</span></div>`;
        return;
      }
      const grid = document.createElement("div");
      grid.className = "mediaGrid";
      items.forEach((it, idx) => grid.appendChild(buildMediaCard(it, {
        square: true,
        onClick: () => it.type === "playlist" ? openPlaylist(it) : playMusicItem(it, items, idx, true)
      })));
      area.appendChild(grid);
    } catch (err) {
      renderError(err.message);
    }
  }

  function openArtistDiscographyModal(title, albums) {
    const modal = $("#detailModal");
    const body = $("#detailPanel");
    state.lastFocusEl = document.activeElement;
    body.innerHTML = `
      <div class="drawerHead">
        <h3>${esc(title || "Discografía")} (${albums.length} álbumes)</h3>
        <button class="pillBtn sm glass focusable" id="discogClose" type="button">Cerrar</button>
      </div>
      <div class="discogList" id="discogList"></div>
    `;
    const list = body.querySelector("#discogList");
    albums.forEach((alb) => {
      list.appendChild(buildMediaCard(alb, {
        square: true,
        onClick: () => {
          closeDetailModal();
          openPlaylist(alb);
        }
      }));
    });
    body.querySelector("#discogClose").addEventListener("click", closeDetailModal);
    modal.classList.remove("hidden");
    const first = list.querySelector(".focusable") || body.querySelector("#discogClose");
    if (first) focusEl(first);
  }

  async function openPlaylist(pl) {
    showToast(`Cargando ${pl.kind === "artist" ? "discografía" : "álbum"}...`);
    sendDebugLog("ALBUM_OPEN", `${pl.src || ""} | ${pl.title || ""} | ${pl.id || ""}`);
    try {
      const data = await apiJson(`/music/playlist?src=${encodeURIComponent(pl.src || "")}&id=${encodeURIComponent(pl.id || "")}`, { timeout: 20000 });
      const rawTracks = data.items || data.tracks || [];
      if (!rawTracks.length) throw new Error("Álbum o playlist vacía");
      // Artist discography returns album entries (type:"playlist"), NOT audio tracks!
      if (data.isArtist || rawTracks.every((x) => x && x.type === "playlist")) {
        openArtistDiscographyModal(data.title || pl.title, rawTracks);
        return;
      }
      const fallbackArtist = (data.artist && data.artist !== "Artista") ? data.artist : (pl.artist && pl.artist !== "Artista" ? pl.artist : "");
      const fallbackPoster = pl.poster || "";
      const tracks = rawTracks.filter((x) => x && x.type !== "playlist").map((tr) => {
        const cleanArt = (tr.artist && tr.artist !== "Artista") ? tr.artist : (fallbackArtist || tr.artist || "Artista");
        return Object.assign({}, tr, {
          artist: cleanArt,
          album: tr.album || data.title || pl.title || "",
          poster: tr.poster || fallbackPoster
        });
      });
      if (!tracks.length) throw new Error("No se encontraron pistas reproducibles");
      state.audioRetryKey = "";
      sendDebugLog("ALBUM_READY", `tracks=${tracks.length} first=${tracks[0].title} artist=${tracks[0].artist}`, tracks[0].playUrl || "");
      await playMusicItem(tracks[0], tracks, 0, true);
    } catch (err) {
      sendDebugLog("ALBUM_ERR", `${pl.title || ""}: ${err.message}`);
      showToast("Error: " + err.message);
    }
  }

  function stopMusicPlayback(hideBar = true) {
    state.musicReqSeq++;
    clearTimeout(state.audioRetryTimer);
    state.audioRetryTimer = null;
    clearTimeout(state.audioWatchdog);
    state.audioWatchdog = null;
    state.audioRetryCount = 0;
    const audio = $("#audioEl");
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
    }
    state.musicTrack = null;
    state.musicIsLive = false;
    state.musicLyricCues = [];
    state.musicLyricSynced = false;
    if (hideBar) {
      $("#miniMusic").classList.add("hidden");
      $("#contentArea").classList.remove("withMiniMusic");
      const np = $("#nowPlayingPill");
      if (np) np.classList.add("hidden");
    }
    closeMusicDrawer();
    if (state.musicOpen && hideBar) {
      closeMusicOverlay();
    }
  }

  function syncMusicUi() {
    const audio = $("#audioEl");
    const playing = audio && !audio.paused && Boolean(audio.src);
    const svg = playing ? ICON_PAUSE_SVG : ICON_PLAY_SVG;
    $("#mmToggle").innerHTML = svg;
    const msPlay = $("#msPlayBtn");
    if (msPlay) msPlay.innerHTML = svg;
    const sh = $("#msShuffleBtn");
    if (sh) sh.textContent = state.musicShuffle ? "Aleatorio" : "Orden";
    const rp = $("#msRepeatBtn");
    if (rp) rp.textContent = state.musicRepeat === "one" ? "Repetir: 1" : state.musicRepeat === "off" ? "Repetir: No" : "Repetir: Lista";
    const mu = $("#msMuteBtn");
    if (mu && audio) mu.textContent = audio.muted ? "Silencio" : "Audio ON";
  }

  function toggleMusicPlay() {
    const audio = $("#audioEl");
    if (!audio || !state.musicTrack) return;
    if (audio.paused) {
      stopAllMediaExcept("music");
      audio.play().catch(() => {});
    } else {
      audio.pause();
    }
    syncMusicUi();
  }

  function seekMusicBy(deltaSec) {
    const audio = $("#audioEl");
    if (!audio || !isFinite(audio.duration) || audio.duration <= 0) return;
    audio.currentTime = Math.max(0, Math.min(audio.duration, (audio.currentTime || 0) + deltaSec));
  }

  function playMusicDelta(delta) {
    if (!state.musicQueue.length) return;
    let next = 0;
    if (state.musicShuffle && state.musicQueue.length > 1) {
      do { next = Math.floor(Math.random() * state.musicQueue.length); } while (next === state.musicIdx);
    } else {
      next = (state.musicIdx + delta + state.musicQueue.length) % state.musicQueue.length;
    }
    playMusicItem(state.musicQueue[next], state.musicQueue, next, false);
  }

  function openMusicOverlay() {
    if (!state.musicTrack) return;
    if (!state.musicOpen) state.lastFocusEl = document.activeElement;
    state.musicOpen = true;
    updateClocks();
    $("#msProgressWrap").classList.toggle("hidden", state.musicIsLive);
    $("#msLiveTag").classList.toggle("hidden", !state.musicIsLive);
    $("#musicOverlay").classList.remove("hidden");
    syncMusicUi();
    focusEl($("#msPlayBtn"));
  }

  function closeMusicOverlay() {
    closeMusicDrawer();
    state.musicOpen = false;
    $("#musicOverlay").classList.add("hidden");
    const prev = state.lastFocusEl;
    state.lastFocusEl = null;
    if (prev && document.contains(prev)) focusEl(prev);
    else if (!$("#nowPlayingPill").classList.contains("hidden")) focusEl($("#nowPlayingPill"));
  }

  function openMusicDrawer() {
    const d = $("#musicQueueDrawer");
    const list = state.musicQueue || [];
    d.innerHTML = `<div class="drawerHead"><h3>Cola (${list.length})</h3><button class="pillBtn sm glass focusable" id="mqClose" type="button">Cerrar</button></div>`;
    list.forEach((tr, i) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = `drawerItem focusable ${i === state.musicIdx ? "active" : ""}`;
      b.innerHTML = `<span>${esc(tr.title || "Pista")}</span><small style="opacity:.7">${esc(tr.artist || "")}</small>`;
      b.addEventListener("click", () => {
        playMusicItem(tr, list, i, false);
        closeMusicDrawer();
      });
      d.appendChild(b);
    });
    d.querySelector("#mqClose").addEventListener("click", closeMusicDrawer);
    d.classList.remove("hidden");
    state.musicDrawerOpen = true;
    const active = d.querySelector(".drawerItem.active") || d.querySelector(".focusable");
    if (active) focusEl(active);
  }

  function closeMusicDrawer() {
    const wasOpen = state.musicDrawerOpen;
    state.musicDrawerOpen = false;
    const d = $("#musicQueueDrawer");
    if (d) d.classList.add("hidden");
    if (wasOpen && state.musicOpen) focusEl($("#msQueueBtn"));
  }

  function setMusicStatusBadge(label) {
    const sb = $("#msSourceBadge");
    if (sb) sb.textContent = label;
  }

  function armAudioWatchdog(reqSeq, url) {
    clearTimeout(state.audioWatchdog);
    const ms = state.musicIsLive ? 12000 : 9000;
    state.audioWatchdog = setTimeout(() => {
      if (reqSeq !== state.musicReqSeq || !state.musicTrack) return;
      const audio = $("#audioEl");
      if (!audio) return;
      // Still stuck at 00:00 / not buffered enough to play
      if (audio.readyState < 2 || (audio.currentTime === 0 && !audio.paused && audio.readyState < 3)) {
        sendDebugLog("AUDIO_STALL", `rs=${audio.readyState} ns=${audio.networkState} idx=${state.musicIdx} title=${state.musicTrack.title || ""}`);
        if (!scheduleAudioRetry(reqSeq, url, "stall_timeout")) {
          setMusicStatusBadge("SIN RESPUESTA");
          showToast("La pista tardó demasiado en responder. Prueba Siguiente.", 4000);
        }
      }
    }, ms);
  }

  function scheduleAudioRetry(reqSeq, baseUrl, reason) {
    if (reqSeq !== state.musicReqSeq || !state.musicTrack || !baseUrl) return false;
    if (state.audioRetryCount >= 2) return false;
    state.audioRetryCount++;
    const delay = state.audioRetryCount === 1 ? 350 : 850;
    const cleanBase = normalizeStreamUrl(baseUrl).replace(/([?&])_rt=\d+/, "").replace(/[?&]$/, "");
    const sep = cleanBase.includes("?") ? "&" : "?";
    const retryUrl = `${cleanBase}${sep}_rt=${state.audioRetryCount}`;
    clearTimeout(state.audioRetryTimer);
    clearTimeout(state.audioWatchdog);
    setMusicStatusBadge(`REINTENTANDO (${state.audioRetryCount}/2)...`);
    sendDebugLog("AUDIO_RETRY", `try=${state.audioRetryCount} reason=${reason} idx=${state.musicIdx} title=${state.musicTrack.title || ""}`);
    state.audioRetryTimer = setTimeout(() => {
      if (reqSeq !== state.musicReqSeq || !state.musicTrack) return;
      const audio = $("#audioEl");
      if (!audio) return;
      audio.src = retryUrl;
      armAudioWatchdog(reqSeq, retryUrl);
      const p = audio.play();
      if (p && typeof p.catch === "function") {
        p.catch((err) => {
          if (reqSeq !== state.musicReqSeq) return;
          if (err && err.name === "NotAllowedError") {
            clearTimeout(state.audioWatchdog);
            setMusicStatusBadge("TOCA ▶ PARA INICIAR");
            showToast("Pulsa OK / ▶ para iniciar el audio");
          }
        });
      }
    }, delay);
    return true;
  }

  async function playMusicItem(item, list = [], idx = 0, openStage = true) {
    if (!item) return;
    // Mutual exclusion: starting music closes active video/live/arcade
    stopAllMediaExcept("music");
    clearTimeout(state.audioRetryTimer);
    state.audioRetryTimer = null;
    clearTimeout(state.audioWatchdog);
    state.audioWatchdog = null;
    state.audioRetryCount = 0;
    const reqSeq = ++state.musicReqSeq;
    state.musicQueue = list.length ? list.filter((x) => x.type !== "playlist") : [item];
    state.musicIdx = idx >= 0 && idx < state.musicQueue.length
      ? idx
      : Math.max(0, state.musicQueue.findIndex((x) => x.id === item.id && x.title === item.title));
    let url = normalizeStreamUrl(item.playUrl || "");
    if (!url && item.resolveUrl) {
      showToast("Cargando audio...");
      try {
        const res = await fetchJsonDirect(normalizeStreamUrl(item.resolveUrl));
        if (reqSeq !== state.musicReqSeq) return;
        url = normalizeStreamUrl(res.playUrl || res.url || "");
      } catch (err) {
        if (reqSeq !== state.musicReqSeq) return;
        sendDebugLog("MUSIC_RESOLVE_ERR", `${item.src || ""} ${item.title || ""}: ${err.message}`);
        showToast("No se pudo cargar audio: " + err.message);
        return;
      }
    }
    if (reqSeq !== state.musicReqSeq) return;
    if (!url) {
      showToast("Pista sin audio directo");
      return;
    }
    state.musicTrack = item;
    state.musicIsLive = Boolean(item.isLive || item.src === "radio" || item.src === "somafm");
    state.musicLyricCues = [];
    state.musicLyricSynced = false;
    const audio = $("#audioEl");
    audio.preload = "auto";
    state.audioTryTs = Date.now();
    $("#msTimeCur").textContent = "00:00";
    $("#msTimeDur").textContent = item.durSec ? fmtTime(item.durSec) : "--:--";
    $("#mmBarFill").style.width = "0%";
    $("#msSeek").value = "0";
    // Start audio directly with normalized HTTPS URL + stall watchdog so track 0 never hangs silently
    audio.src = url;
    try { audio.currentTime = 0; } catch { /* ignore */ }
    armAudioWatchdog(reqSeq, url);
    sendDebugLog("AUDIO_PLAY_TRY", `idx=${state.musicIdx}/${state.musicQueue.length} src=${item.src || ""} artist=${item.artist || ""} title=${item.title || ""}`, url);
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === "function") {
      playPromise.catch((err) => {
        if (reqSeq !== state.musicReqSeq) return;
        const ename = (err && err.name) || "ERR";
        sendDebugLog("AUDIO_PLAY_CATCH", `${ename} idx=${state.musicIdx} title=${item.title || ""}: ${(err && err.message) || err}`);
        if (ename === "AbortError") return;
        if (ename === "NotAllowedError") {
          clearTimeout(state.audioWatchdog);
          setMusicStatusBadge("TOCA ▶ PARA INICIAR");
          showToast("Toca ▶ en Reproducir para iniciar el audio");
          return;
        }
        if (!scheduleAudioRetry(reqSeq, url, ename)) {
          setMusicStatusBadge("ERROR DE AUDIO");
          showToast("Pulsa OK en Reproducir o prueba Siguiente");
        }
      });
    }
    const thumbPoster = pickImgUrl(item, "thumb") || "assets/bg_obsidian.jpg";
    const hdPoster = pickImgUrl(item, "hd") || "assets/bg_obsidian.jpg";
    $("#mmPoster").src = thumbPoster;
    $("#mmTitle").textContent = item.title || "Sin título";
    $("#mmArtist").textContent = item.artist || item.srcLabel || "EclipseMusic";
    $("#msPoster").src = hdPoster;
    $("#msTitle").textContent = item.title || "Sin título";
    $("#msArtist").textContent = item.artist || item.srcLabel || "EclipseMusic";
    setMusicStatusBadge(state.musicIsLive ? "CONECTANDO RADIO..." : "CARGANDO AUDIO...");
    $("#musicBackdrop").style.backgroundImage = `url("${hdPoster}")`;
    if (isMusicArtLowRes(item)) {
      hydrateHdMusicArt($("#mmPoster"), item, "thumb");
      hydrateHdMusicArt($("#msPoster"), item, "hd", $("#musicBackdrop"));
    }
    $("#msProgressWrap").classList.toggle("hidden", state.musicIsLive);
    $("#msLiveTag").classList.toggle("hidden", !state.musicIsLive);
    $("#miniMusic").classList.remove("hidden");
    $("#contentArea").classList.add("withMiniMusic");
    const np = $("#nowPlayingPill");
    if (np) {
      $("#npTitle").textContent = item.title || "Música";
      np.classList.remove("hidden");
    }
    syncMusicUi();
    if (openStage) openMusicOverlay();
  }

  function closeLyricsModal() {
    $("#lyricsModal").classList.add("hidden");
    const ret = state.lyricsReturnFocusId ? document.getElementById(state.lyricsReturnFocusId) : null;
    state.lyricsReturnFocusId = "";
    if (ret && isVisible(ret)) focusEl(ret);
  }

  function updateActiveLyricLine(curMs) {
    if (!state.musicLyricSynced || $("#lyricsModal").classList.contains("hidden")) return;
    const cues = state.musicLyricCues || [];
    if (!cues.length) return;
    let activeIdx = -1;
    for (let i = 0; i < cues.length; i++) {
      if (curMs >= cues[i].s && curMs <= cues[i].e) { activeIdx = i; break; }
    }
    if (activeIdx === -1) return;
    $$("#lyrScrollBox .lyricLine").forEach((el, i) => {
      const on = i === activeIdx;
      el.classList.toggle("active", on);
      if (on) {
        try { el.scrollIntoView({ block: "center", behavior: "smooth" }); } catch { /* ignore */ }
      }
    });
  }

  async function openLyricsModal(forceRefresh = false) {
    if (!state.musicTrack) return;
    if (!forceRefresh) {
      state.lyricsReturnFocusId = (document.activeElement && document.activeElement.id) || (state.musicOpen ? "msLyricsBtn" : "mmLyrics");
    }
    const reqId = ++state.lyricsReqSeq;
    const modal = $("#lyricsModal");
    const panel = $("#lyricsPanel");
    const track = state.musicTrack;
    panel.innerHTML = `<div class="drawerHead"><h3>${esc(track.title)}</h3><div style="display:flex;gap:8px;"><button class="pillBtn sm glass focusable" id="lyrClose" type="button">Cerrar</button></div></div><div class="loadingState" style="min-height:140px;"><div class="spinner"></div><span>Buscando letra para ${esc(track.artist || "")}...</span></div>`;
    modal.classList.remove("hidden");
    panel.querySelector("#lyrClose").addEventListener("click", closeLyricsModal);
    focusEl(panel.querySelector("#lyrClose"));

    const rawTitle = track.rawTitle || track.title || "";
    const artist = String(track.artist || "").split("|")[0].trim();
    const t0 = Date.now();
    const fetchLyricsOnce = async (rf) => {
      const q = `/music/lyrics?t=${encodeURIComponent(rawTitle)}&a=${encodeURIComponent(artist)}${rf ? "&refresh=1" : ""}`;
      return apiJson(q, { timeout: 22000 });
    };

    try {
      let data = await fetchLyricsOnce(forceRefresh);
      let cues = Array.isArray(data.cues) ? data.cues : [];
      let plain = Array.isArray(data.plain) ? data.plain : [];
      // Idempotent auto-retry once if upstream returned transient error or empty
      if (reqId !== state.lyricsReqSeq) return;
      if (!cues.length && !plain.length && !data.ok) {
        data = await fetchLyricsOnce(true);
        cues = Array.isArray(data.cues) ? data.cues : [];
        plain = Array.isArray(data.plain) ? data.plain : [];
      }
      if (reqId !== state.lyricsReqSeq) return;
      const ms = Date.now() - t0;
      sendDebugLog("LYRICS_RES", `${ms}ms ok=${data.ok} found=${Boolean(cues.length || plain.length)} synced=${Boolean(data.synced)} cues=${cues.length} plain=${plain.length} a=${artist} t=${rawTitle} tried=${(data.tried || []).join(",")}`);
      state.musicLyricCues = cues;
      state.musicLyricSynced = Boolean(data.synced && cues.length);
      let bodyHtml = "";
      if (cues.length) {
        bodyHtml = `<div id="lyrScrollBox" class="lyricLines">${cues.map((c) => `<div class="lyricLine">${esc(c.t || "")}</div>`).join("")}</div>`;
      } else if (plain.length) {
        bodyHtml = `<div id="lyrScrollBox" class="lyricLines">${plain.map((ln) => `<div class="lyricLine">${esc(ln)}</div>`).join("")}</div>`;
      } else if (data.lyrics || data.text) {
        bodyHtml = `<div id="lyrScrollBox" class="lyricLines">${esc(data.lyrics || data.text).split("\n").map((ln) => `<div class="lyricLine">${ln}</div>`).join("")}</div>`;
      } else {
        bodyHtml = `<div class="emptyState" style="min-height:140px;"><strong>Letra no disponible</strong><span>No encontramos letra para "${esc(rawTitle)}"${artist && artist !== "Artista" ? ` — ${esc(artist)}` : ""}.</span></div>`;
      }
      const matchSub = data.matchedArtist || data.matchedTitle
        ? `<div style="font-size:11px;color:var(--text-muted);margin:-4px 0 10px;">Coincidencia: ${esc(data.matchedArtist || "")} — ${esc(data.matchedTitle || "")}</div>`
        : "";
      panel.innerHTML = `<div class="drawerHead"><h3>${esc(track.title)}${state.musicLyricSynced ? ' <span class="badgeTag source">SYNC</span>' : ""}</h3><div style="display:flex;gap:8px;"><button class="pillBtn sm ghost focusable" id="lyrRetry" type="button">Reintentar</button><button class="pillBtn sm glass focusable" id="lyrClose" type="button">Cerrar</button></div></div>${matchSub}${bodyHtml}`;
      panel.querySelector("#lyrRetry").addEventListener("click", () => openLyricsModal(true));
      panel.querySelector("#lyrClose").addEventListener("click", closeLyricsModal);
      focusEl(panel.querySelector(cues.length || plain.length ? "#lyrClose" : "#lyrRetry"));
    } catch (err) {
      if (reqId !== state.lyricsReqSeq) return;
      sendDebugLog("LYRICS_ERR", `${Date.now() - t0}ms a=${artist} t=${rawTitle}: ${err.message}`);
      panel.innerHTML = `<div class="drawerHead"><h3>${esc(track.title)}</h3><div style="display:flex;gap:8px;"><button class="pillBtn sm primary focusable" id="lyrRetry" type="button">Reintentar</button><button class="pillBtn sm glass focusable" id="lyrClose" type="button">Cerrar</button></div></div><div class="emptyState" style="min-height:120px;"><strong>Tiempo de espera o error de red</strong><span>${esc(err.message)}</span></div>`;
      panel.querySelector("#lyrRetry").addEventListener("click", () => openLyricsModal(true));
      panel.querySelector("#lyrClose").addEventListener("click", closeLyricsModal);
      focusEl(panel.querySelector("#lyrRetry"));
    }
  }

  // ---------- EclipseArcade ----------
  async function renderArcadeView() {
    if (state.searchQuery) {
      await renderArcadeSearch(state.searchQuery);
      return;
    }
    const tab = state.subTab || "home";
    renderLoading(`Cargando EclipseArcade (${tab})...`);
    try {
      const data = await apiJson(`/gamer/hub?v=2&tab=${encodeURIComponent(tab)}`, { timeout: 20000 });
      const area = $("#contentArea");
      area.innerHTML = "";
      const shelves = data.shelves || [];
      const allGames = shelves.flatMap((sh) => sh.items || []);
      let totalShown = 0;
      shelves.forEach((sh) => {
        const items = filterAndSortItems(sh.items || [], "arcade");
        if (!items.length) return;
        totalShown += items.length;
        const sec = document.createElement("section");
        sec.className = "shelfSection";
        sec.innerHTML = `<div class="shelfHeader"><h2>${esc(sh.title || "")}</h2><span>${items.length}</span></div>`;
        const grid = document.createElement("div");
        grid.className = "mediaGrid";
        items.forEach((g) => grid.appendChild(buildMediaCard(g, {
          compact: true,
          onClick: () => openArcadeGame(g)
        })));
        sec.appendChild(grid);
        area.appendChild(sec);
      });
      if (!totalShown) {
        area.innerHTML += `<div class="emptyState"><strong>Sin juegos con esos filtros</strong><span>Pulsa "Limpiar filtros" para ver todo.</span></div>`;
      }
      renderFilterBar(allGames, totalShown);
    } catch (err) {
      renderError(err.message);
    }
  }

  async function renderArcadeSearch(q) {
    renderLoading(`Buscando juegos "${q}"...`);
    try {
      const data = await apiJson(`/gamer/search?q=${encodeURIComponent(q)}`, { timeout: 20000 });
      const rawItems = data.items || data.results || [];
      const items = filterAndSortItems(rawItems, "arcade");
      renderFilterBar(rawItems, items.length);
      const area = $("#contentArea");
      area.innerHTML = `<div class="shelfHeader"><h2>Arcade: "${esc(q)}"</h2><span>${items.length} de ${rawItems.length}</span></div>`;
      if (!items.length) {
        area.innerHTML += `<div class="emptyState"><strong>Sin resultados</strong><span>Prueba otra búsqueda o limpia los filtros.</span></div>`;
        return;
      }
      const grid = document.createElement("div");
      grid.className = "mediaGrid";
      items.forEach((g) => grid.appendChild(buildMediaCard(g, {
        compact: true,
        onClick: () => openArcadeGame(g)
      })));
      area.appendChild(grid);
    } catch (err) {
      renderError(err.message);
    }
  }

  function syncArcadeConfig() {
    const f = $("#arcadeFrame");
    if (f && f.contentWindow) {
      try {
        f.contentWindow.postMessage({
          t: "alfaConfig",
          autoRunB: Boolean(state.arcadeAutoRunB),
          preset: state.arcadePreset || "platform"
        }, "*");
      } catch { /* ignore */ }
    }
  }

  function sendArcadeKey(code) {
    const f = $("#arcadeFrame");
    if (f && f.contentWindow) {
      try { f.contentWindow.postMessage({ t: "alfaKey", code }, "*"); } catch { /* ignore */ }
    }
  }

  function sendArcadeKeyState(code, down) {
    const f = $("#arcadeFrame");
    if (f && f.contentWindow) {
      try { f.contentWindow.postMessage({ t: "alfaKeyState", code, down: Boolean(down) }, "*"); } catch { /* ignore */ }
    }
  }

  window.__eclipseArcadeKey = (code) => {
    if (state.arcadeOpen && !state.arcadeMenuOpen && code) {
      sendArcadeKey(String(code));
    }
  };

  window.__eclipseArcadeKeyState = (code, down) => {
    if (state.arcadeOpen && !state.arcadeMenuOpen && code) {
      sendArcadeKeyState(String(code), Boolean(down));
    }
  };

  function syncArcadeNativeCapture() {
    try {
      if (window.EclipseNative && typeof window.EclipseNative.setArcadeCapture === "function") {
        const active = Boolean(state.arcadeOpen && !state.arcadeMenuOpen && state.arcadeCaptureSysKeys);
        window.EclipseNative.setArcadeCapture(active, Boolean(state.arcadeDirectInput));
      }
    } catch { /* ignore */ }
  }

  function updateArcadeModeBtn() {
    const btn = $("#arcadeModeBtn");
    const sysBtn = $("#arcadeSysKeysBtn");
    const runBtn = $("#arcadeAutoRunBtn");
    const preBtn = $("#arcadePresetBtn");
    const badge = $("#arcadeHintBadge");
    if (btn) btn.textContent = state.arcadeDirectInput ? "Control: Directo" : "Control: Remoto";
    if (sysBtn) sysBtn.textContent = state.arcadeCaptureSysKeys ? "CH/Media: Juego" : "CH/Media: TV";
    if (runBtn) runBtn.textContent = state.arcadeAutoRunB ? "Run-B: ON" : "Run-B: OFF";
    const pLbl = state.arcadePreset === "precise" ? "Preciso" : state.arcadePreset === "arcade" ? "Arcade" : "Plat.";
    if (preBtn) preBtn.textContent = `Pulso: ${pLbl}`;
    if (badge) {
      if (state.arcadeDirectInput) {
        badge.textContent = "Control directo · Atrás: Menú";
      } else if (state.arcadeCaptureSysKeys) {
        const runTag = state.arcadeAutoRunB ? " · Run-B ON" : "";
        badge.textContent = `OK: A/Salto · CH-/Rew: B · CH+/Play: Start · Atrás: Menú${runTag}`;
      } else {
        badge.textContent = "Flechas/OK: Jugar · Atrás: Menú (Start/Select)";
      }
    }
  }

  function setArcadeMenuOpen(open) {
    state.arcadeMenuOpen = Boolean(open);
    const bar = $("#arcadeTopBar");
    const badge = $("#arcadeHintBadge");
    if (bar) bar.classList.toggle("hidden", !state.arcadeMenuOpen);
    if (badge) badge.classList.toggle("hidden", state.arcadeMenuOpen);
    syncArcadeNativeCapture();
    if (state.arcadeMenuOpen) {
      focusEl($("#arcadeResumeBtn") || $("#arcadeCloseBtn"));
    } else if (state.arcadeDirectInput) {
      const f = $("#arcadeFrame");
      if (f) try { f.focus(); } catch { /* ignore */ }
    } else {
      try { if (document.activeElement) document.activeElement.blur(); } catch { /* ignore */ }
    }
  }

  function resolveArcadeLaunchUrl(g) {
    if (!g) return "";
    if (g.playUrl) return g.playUrl;
    if (g.embedUrl) return g.embedUrl;
    const raw = g.portalUrl || g.url || "";
    const archMatch = /https?:\/\/archive\.org\/details\/([^/?#]+)/i.exec(raw);
    if (archMatch) return `https://archive.org/embed/${archMatch[1]}`;
    return raw;
  }

  function openArcadeGame(g) {
    const url = resolveArcadeLaunchUrl(g);
    if (!url) {
      if (g.kind === "cloud" && g.js) {
        showToast("Juego Canvas exclusivo del perfil Samsung Orsay (usa NES/Atari/GB o Port ES5).");
      } else {
        showToast("Este juego no tiene URL ejecutable disponible.");
      }
      return;
    }
    state.lastFocusEl = document.activeElement;
    stopAllMediaExcept("arcade");
    state.arcadeOpen = true;
    state.arcadeCurrentGame = g;
    // Emulators & ES5 ports receive remote alfaKey bridge; Archive.org embeds take direct focus
    state.arcadeDirectInput = Boolean(g.kind === "portal" || /archive\.org\/embed\//i.test(url));
    $("#arcadeTitle").textContent = g.title || "EclipseArcade";
    $("#arcadeExternalLink").href = g.portalUrl || url;
    $("#arcadeFrame").src = url;
    $("#arcadeOverlay").classList.remove("hidden");
    updateArcadeModeBtn();
    setArcadeMenuOpen(false);
    sendDebugLog("ARCADE_OPEN", `${g.kind || ""} ${g.emu || ""} ${g.title || ""} direct=${state.arcadeDirectInput}`, url);
  }

  function closeArcade() {
    state.arcadeOpen = false;
    state.arcadeMenuOpen = false;
    state.arcadeDirectInput = false;
    state.arcadeCurrentGame = null;
    syncArcadeNativeCapture();
    $("#arcadeFrame").src = "about:blank";
    $("#arcadeTopBar").classList.add("hidden");
    $("#arcadeHintBadge").classList.add("hidden");
    $("#arcadeOverlay").classList.add("hidden");
    const prev = state.lastFocusEl;
    state.lastFocusEl = null;
    if (prev && document.contains(prev)) focusEl(prev);
  }

  // ---------- Library & Settings ----------
  function renderLibraryView() {
    const area = $("#contentArea");
    const isFav = state.subTab === "favorites";
    const rawItems = isFav ? state.store.favorites : state.store.history;
    const items = filterAndSortItems(rawItems, "library");
    renderFilterBar(rawItems, items.length);
    area.innerHTML = `<div class="shelfHeader"><h2>${isFav ? "Favoritos" : "Historial (sin duplicados)"}</h2><span>${items.length} de ${rawItems.length}</span></div>`;
    if (!items.length) {
      area.innerHTML += `<div class="emptyState">${isFav ? "Tu lista de favoritos está vacía." : hasActiveFilters("library") ? "Sin títulos con los filtros actuales." : "Aún no hay títulos vistos."}</div>`;
      return;
    }
    const grid = document.createElement("div");
    grid.className = "mediaGrid";
    items.forEach((it) => {
      const wrap = document.createElement("div");
      wrap.appendChild(buildMediaCard(it, { onClick: () => openMediaItem(it) }));
      const actions = document.createElement("div");
      actions.style.cssText = "display:flex;gap:6px;margin-top:8px;";
      if (!isFav) {
        const bW = document.createElement("button");
        bW.className = "pillBtn sm focusable";
        bW.style.flex = "1";
        bW.textContent = isEntryWatched(it) ? "Viendo" : "Visto";
        bW.addEventListener("click", () => { toggleWatched(it); renderLibraryView(); });
        const bD = document.createElement("button");
        bD.className = "pillBtn sm danger focusable";
        bD.textContent = "Quitar";
        bD.addEventListener("click", () => { removeHistoryItem(it); renderLibraryView(); });
        actions.append(bW, bD);
      } else {
        const bR = document.createElement("button");
        bR.className = "pillBtn sm danger focusable";
        bR.style.flex = "1";
        bR.textContent = "Quitar de Mi Lista";
        bR.addEventListener("click", () => { toggleFavorite(it); renderLibraryView(); });
        actions.append(bR);
      }
      wrap.appendChild(actions);
      grid.appendChild(wrap);
    });
    area.appendChild(grid);
  }

  function compareVersions(a, b) {
    const pa = String(a || "0").replace(/[^0-9.]/g, "").split(".").map((n) => parseInt(n, 10) || 0);
    const pb = String(b || "0").replace(/[^0-9.]/g, "").split(".").map((n) => parseInt(n, 10) || 0);
    for (let i = 0; i < 3; i++) {
      const na = pa[i] || 0;
      const nb = pb[i] || 0;
      if (na > nb) return 1;
      if (na < nb) return -1;
    }
    return 0;
  }

  function hasNativeUpdater() {
    return Boolean(window.EclipseNative && typeof window.EclipseNative.downloadAndInstallUpdate === "function");
  }

  window.__eclipseUpdateStatus = (pct, msg) => {
    state.updateBusy = pct >= 0 && pct < 100;
    state.updateStatus = String(msg || "");
    const el = $("#stUpdateStatus");
    if (el) el.textContent = state.updateStatus;
    const btn = $("#stUpdateAppBtn");
    if (btn) {
      btn.disabled = state.updateBusy;
      if (pct >= 0 && pct < 100) btn.textContent = `Actualizando (${pct}%)...`;
      else if (pct === 100) btn.textContent = "Listo";
      else btn.textContent = "Reintentar actualización";
    }
    if (pct === -1 && msg) showToast(msg, 4500);
    else if (pct === 100 && msg) showToast(msg, 3500);
  };

  async function checkForAppUpdate(autoInstall = false) {
    const btn = $("#stUpdateAppBtn");
    const statusEl = $("#stUpdateStatus");
    const setSt = (t) => {
      state.updateStatus = t;
      if (statusEl) statusEl.textContent = t;
    };
    if (btn) { btn.disabled = true; btn.textContent = "Buscando..."; }
    setSt("Consultando última versión...");
    try {
      let latestApkVer = "";
      let latestApkUrl = "";
      let latestWebVer = "";
      let releaseTag = "";
      // 1) Try GitHub Releases latest (public, works even before login)
      try {
        const gh = await fetch("https://api.github.com/repos/juantomoo/EclipseTV/releases/latest", { cache: "no-store" });
        if (gh.ok) {
          const rel = await gh.json();
          releaseTag = String(rel.tag_name || "");
          latestApkVer = releaseTag.replace(/^v/i, "");
          const assets = Array.isArray(rel.assets) ? rel.assets : [];
          const apkAsset = assets.find((a) => a && /android-tv.*public\.apk$/i.test(a.name || "")) || assets.find((a) => a && /\.apk$/i.test(a.name || ""));
          if (apkAsset && apkAsset.browser_download_url) latestApkUrl = String(apkAsset.browser_download_url);
          const webAsset = assets.find((a) => a && /web-modern.*\.zip$/i.test(a.name || ""));
          if (webAsset && webAsset.name) {
            const wm = /v([\d.]+)/i.exec(webAsset.name);
            if (wm) latestWebVer = `${wm[1]}-web`;
          }
        }
      } catch { /* fallback to Worker /api/version */ }

      // 2) Fallback / supplement with dedicated Worker /api/version
      if ((!latestApkUrl || !latestWebVer) && isConfigured()) {
        try {
          const vRes = await apiJson("/api/version", { timeout: 8000 });
          if (vRes && vRes.ok) {
            if (!latestApkVer && vRes.androidTV && vRes.androidTV.version) latestApkVer = vRes.androidTV.version;
            if (!latestApkUrl && vRes.androidTV && vRes.androidTV.apkUrl) latestApkUrl = vRes.androidTV.apkUrl;
            if (!latestWebVer && vRes.webModern && vRes.webModern.version) latestWebVer = vRes.webModern.version;
          }
        } catch { /* ignore */ }
      }

      if (hasNativeUpdater()) {
        const cmp = latestApkVer ? compareVersions(latestApkVer, CFG.version) : 0;
        if (latestApkUrl && (cmp > 0 || autoInstall)) {
          state.updateInfo = { version: latestApkVer, apkUrl: latestApkUrl, hasUpdate: cmp > 0 };
          setSt(cmp > 0 ? `Nueva versión v${latestApkVer} disponible` : `Reinstalando v${latestApkVer}...`);
          if (autoInstall) {
            window.EclipseNative.downloadAndInstallUpdate(latestApkUrl);
            return;
          }
          if (btn) { btn.disabled = false; btn.textContent = `Instalar v${latestApkVer}`; }
          showToast(`Actualización disponible: v${latestApkVer}`);
        } else {
          state.updateInfo = { version: latestApkVer || CFG.version, apkUrl: latestApkUrl, hasUpdate: false };
          setSt(`Al día (${CFG.version})`);
          if (btn) { btn.disabled = false; btn.textContent = "Buscar / Actualizar App"; }
          showToast(`Ya tienes la última versión (${CFG.version})`);
        }
      } else {
        // Web version: clear in-memory/cache data and reload fresh bundle
        const cmp = latestWebVer ? compareVersions(latestWebVer, CFG.version) : 0;
        if (autoInstall) {
          state.hubCache = {};
          setSt("Limpiando caché y recargando última versión...");
          if (window.caches && typeof window.caches.keys === "function") {
            const ks = await window.caches.keys().catch(() => []);
            await Promise.all(ks.map((k) => window.caches.delete(k).catch(() => {})));
          }
          const base = location.href.split("?")[0].split("#")[0];
          location.replace(`${base}?_upd=${Date.now()}`);
          return;
        }
        state.updateInfo = { version: latestWebVer || CFG.version, hasUpdate: cmp > 0 };
        setSt(cmp > 0 ? `Nueva versión web ${latestWebVer} disponible` : `Al día (${CFG.version})`);
        if (btn) { btn.disabled = false; btn.textContent = cmp > 0 ? `Actualizar a ${latestWebVer}` : "Recargar última versión"; }
      }
    } catch (err) {
      setSt(`Error al verificar: ${err.message || "red"}`);
      if (btn) { btn.disabled = false; btn.textContent = "Actualizar App"; }
    }
  }

  function renderSettingsView() {
    renderFilterBar([]);
    const area = $("#contentArea");
    const hlsOk = Boolean(window.Hls && window.Hls.isSupported());
    const activeTheme = state.uiTheme || getSavedThemeId();
    const qInfo = state.quotaInfo;
    const quotaText = qInfo && qInfo.dailyLimit
      ? `${qInfo.usedToday.toLocaleString()} / ${qInfo.dailyLimit.toLocaleString()} reqs hoy`
      : (CFG.dailyLimit ? `Límite ${Number(CFG.dailyLimit).toLocaleString()} reqs/día` : "Sin límite por perfil");
    const hasAuthGateway = Boolean(CFG.authUrl && !CFG.authUrl.includes("example.workers.dev"));
    const themeCardsHtml = UI_THEMES.map((t) => {
      const act = t.id === activeTheme;
      return `
        <button class="themeOptionCard focusable ${act ? "active" : ""}" type="button" data-theme-id="${esc(t.id)}">
          <div class="themePreviewWrap">
            <img src="${esc(t.preview)}" alt="Vista previa ${esc(t.name)}" loading="lazy">
            ${act ? `<span class="themeActivePill">ACTIVA</span>` : ""}
          </div>
          <div class="themeCardHead">
            <strong>${esc(t.name)}</strong>
            <span class="themeRatioTag">${esc(t.ratio)}</span>
          </div>
          <div class="themeCardDesc">${esc(t.desc)}</div>
          <div class="themeCardMeta">${esc(t.layout)} · ${esc(t.font)}</div>
        </button>
      `;
    }).join("");
    area.innerHTML = `
      <div class="settingsGrid">
        <div class="glassBox">
          <div class="boxHead"><h3>Acceso por Correo y Perfil</h3><span>${esc(state.syncStatus)}</span></div>
          <div class="kvRow"><span>Perfil activo</span><strong>${esc(CFG.profileLabel ? `${CFG.profileLabel}${CFG.emailMasked ? ` (${CFG.emailMasked})` : ""}` : "Invitado / Local")}</strong></div>
          <div class="kvRow"><span>Cuota Worker hoy</span><strong id="stQuotaVal">${esc(quotaText)}</strong></div>
          <div class="kvRow"><span>Modo de perfil</span><strong>${esc(state.profileMode.toUpperCase())}${state.profileScope ? ` (${esc(state.profileScope)})` : ""}</strong></div>
          <div class="kvRow"><span>Historial / Favoritos</span><strong>${state.store.history.length} / ${state.store.favorites.length}</strong></div>
          <div class="cfgFormRow">
            <label for="stLoginEmail">Ingresa tu correo autorizado (correos cifrados en AES-256-GCM)</label>
            <input id="stLoginEmail" class="focusable" type="email" autocomplete="email" placeholder="nombre@gmail.com">
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;">
            <button class="pillBtn primary sm focusable" id="stEmailLogin">${CFG.profileId ? "Cambiar Perfil" : "Iniciar Sesión"}</button>
            ${CFG.profileId ? `<button class="pillBtn sm danger focusable" id="stEmailLogout">Cerrar Sesión</button>` : ""}
            <button class="pillBtn sm focusable" id="stSyncNow">Sincronizar</button>
            <button class="pillBtn sm focusable" id="stCycleMode">Modo: ${esc(state.profileMode.toUpperCase())}</button>
            <button class="pillBtn sm danger focusable" id="stClearHist">Limpiar Historial</button>
          </div>
          ${!hasAuthGateway ? `<div style="font-size:11.5px;color:var(--text-muted);margin-top:10px;">Nota: define <code>authUrl</code> en <code>config.local.js</code> o usa tu servidor propio a la derecha.</div>` : ""}
        </div>
        <div class="glassBox">
          <div class="boxHead"><h3>Diagnóstico y Servidor</h3><span>${esc(CFG.target)}</span></div>
          <div class="kvRow"><span>Versión</span><strong>${esc(CFG.version)}</strong></div>
          <div class="kvRow"><span>Estado de actualización</span><strong id="stUpdateStatus">${esc(state.updateStatus || "Sin comprobar")}</strong></div>
          <div class="kvRow"><span>Interfaz activa</span><strong>${esc((UI_THEMES.find((t) => t.id === activeTheme) || UI_THEMES[0]).name)}</strong></div>
          <div class="kvRow"><span>Resolución viewport</span><strong>${window.innerWidth}×${window.innerHeight}</strong></div>
          <div class="kvRow"><span>HLS.js (MSE)</span><strong>${hlsOk ? "Disponible" : "Fallback nativo"}</strong></div>
          <div class="kvRow"><span>Worker dedicado</span><strong>${isConfigured() ? "Conectado" : "Pendiente"}</strong></div>
          <div class="kvRow"><span>Catálogo IPTV</span><strong>${state.iptvCatalog.reduce((a, c) => a + (c.channels?.length || 0), 0)} canales</strong></div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;margin-bottom:6px;">
            <button class="pillBtn primary sm focusable" id="stUpdateAppBtn" type="button">${state.updateInfo && state.updateInfo.hasUpdate ? `Instalar v${esc(state.updateInfo.version)}` : "Actualizar App"}</button>
            <button class="pillBtn sm focusable" id="stCheckUpdateBtn" type="button">Comprobar versión</button>
          </div>
          <div class="cfgFormRow">
            <label for="stHubUrl">Servidor manual (avanzado / opcional)</label>
            <input id="stHubUrl" class="focusable" type="url" placeholder="https://tu-worker.workers.dev" value="${esc(CFG.hubUrl && !CFG.hubUrl.includes("example.workers.dev") ? CFG.hubUrl : "")}">
          </div>
          <div class="cfgFormRow">
            <label for="stHubKey">Clave manual</label>
            <input id="stHubKey" class="focusable" type="password" placeholder="clave-de-acceso" value="${esc(CFG.accessKey && CFG.accessKey !== "change-me" ? CFG.accessKey : "")}">
          </div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:12px;">
            <button class="pillBtn sm focusable" id="stSaveBackend">Guardar Manual</button>
            <button class="pillBtn sm ghost focusable" id="stResetBackend">Restablecer</button>
          </div>
        </div>
      </div>
      <div class="glassBox themePickerSection">
        <div class="boxHead">
          <h3>Estilos de Interfaz (6 Sistemas FigCraft · WCAG AA/AAA)</h3>
          <span>Cambio instantáneo · todos los dispositivos</span>
        </div>
        <div class="themePickerGrid">${themeCardsHtml}</div>
      </div>
    `;
    area.querySelectorAll(".themeOptionCard").forEach((btn) => {
      btn.addEventListener("click", () => {
        const chosen = applyUiTheme(btn.dataset.themeId, true);
        renderSettingsView();
        const refocus = area.querySelector(`.themeOptionCard[data-theme-id="${chosen.id}"]`);
        if (refocus) focusEl(refocus);
        showToast(`UI aplicada: ${chosen.name} (${chosen.ratio})`);
      });
    });
    area.querySelector("#stEmailLogin").addEventListener("click", async () => {
      const email = (area.querySelector("#stLoginEmail").value || "").trim().toLowerCase();
      if (!email || !email.includes("@")) { showToast("Ingresa un correo electrónico válido"); return; }
      const authEndpoint = (CFG.authUrl || (isConfigured() ? `${CFG.hubUrl.replace(/\/+$/, "")}/api/auth/login` : "https://eclipsetv.pages.dev/api/auth/login")).trim();
      if (!authEndpoint) { showToast("Falta configurar authUrl del servidor"); return; }
      const btn = area.querySelector("#stEmailLogin");
      btn.textContent = "Verificando...";
      btn.disabled = true;
      try {
        const resp = await fetch(authEndpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email })
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data.ok || !data.profile) {
          throw new Error(data.error || `HTTP ${resp.status}`);
        }
        const prof = data.profile;
        const masked = maskEmail(email);
        const saved = {
          hubUrl: String(prof.workerUrl || "").replace(/\/+$/, ""),
          accessKey: String(prof.accessKey || ""),
          profileId: String(prof.id || ""),
          profileLabel: String(prof.label || prof.id || ""),
          dailyLimit: Number(prof.dailyLimit) || 0,
          emailMasked: masked
        };
        try { localStorage.setItem(CUSTOM_CFG_KEY, JSON.stringify(saved)); } catch { /* ignore */ }
        Object.assign(CFG, saved);
        state.hubCache = {};
        state.quotaInfo = null;
        state.iptvLastErr = "";
        updateProfileHeader();
        showToast(`Bienvenido/a, ${saved.profileLabel} — Worker dedicado activo`);
        await pullProfileCloud();
        await refreshQuotaInfo();
        ensureIptvCatalog(true).catch(() => {});
        renderSettingsView();
      } catch (err) {
        showToast(err.message || "No se pudo validar el correo");
        btn.textContent = "Iniciar Sesión";
        btn.disabled = false;
      }
    });
    const logoutBtn = area.querySelector("#stEmailLogout");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", () => {
        try { localStorage.removeItem(CUSTOM_CFG_KEY); } catch { /* ignore */ }
        const base = window.ECLIPSE_CONFIG || {};
        CFG.hubUrl = base.hubUrl || "";
        CFG.accessKey = base.accessKey || "";
        CFG.profileId = "";
        CFG.profileLabel = "";
        CFG.emailMasked = "";
        CFG.dailyLimit = 0;
        state.hubCache = {};
        state.quotaInfo = null;
        updateProfileHeader();
        showToast("Sesión cerrada en este dispositivo");
        renderSettingsView();
      });
    }
    area.querySelector("#stSaveBackend").addEventListener("click", () => {
      const u = (area.querySelector("#stHubUrl").value || "").trim().replace(/\/+$/, "");
      const k = (area.querySelector("#stHubKey").value || "").trim();
      if (!u || !k) { showToast("Ingresa URL y clave válidas"); return; }
      try { localStorage.setItem(CUSTOM_CFG_KEY, JSON.stringify({ hubUrl: u, accessKey: k })); } catch { /* ignore */ }
      CFG.hubUrl = u;
      CFG.accessKey = k;
      state.hubCache = {};
      state.iptvLastErr = "";
      showToast("Servidor guardado en este dispositivo");
      renderSettingsView();
      pullProfileCloud();
      ensureIptvCatalog(true).catch(() => {});
    });
    area.querySelector("#stResetBackend").addEventListener("click", () => {
      try { localStorage.removeItem(CUSTOM_CFG_KEY); } catch { /* ignore */ }
      const base = window.ECLIPSE_CONFIG || {};
      CFG.hubUrl = base.hubUrl || "";
      CFG.accessKey = base.accessKey || "";
      CFG.profileId = "";
      CFG.profileLabel = "";
      CFG.emailMasked = "";
      CFG.dailyLimit = 0;
      state.hubCache = {};
      state.quotaInfo = null;
      updateProfileHeader();
      showToast("Servidor restablecido a configuración base");
      renderSettingsView();
    });
    area.querySelector("#stCycleMode").addEventListener("click", () => {
      const modes = ["auto", "device", "ip"];
      state.profileMode = modes[(modes.indexOf(state.profileMode) + 1) % modes.length];
      localStorage.setItem(PROF_MODE_KEY, state.profileMode);
      updateProfileHeader();
      renderSettingsView();
      pullProfileCloud();
    });
    area.querySelector("#stSyncNow").addEventListener("click", async () => {
      await pullProfileCloud();
      pushProfileCloud(true);
      await refreshQuotaInfo();
      renderSettingsView();
    });
    area.querySelector("#stClearHist").addEventListener("click", () => {
      state.store.history = [];
      saveLocalStore();
      pushProfileCloud(true);
      renderSettingsView();
      showToast("Historial borrado");
    });
    const updBtn = area.querySelector("#stUpdateAppBtn");
    if (updBtn) {
      updBtn.addEventListener("click", () => {
        if (hasNativeUpdater() && state.updateInfo && state.updateInfo.apkUrl) {
          window.EclipseNative.downloadAndInstallUpdate(state.updateInfo.apkUrl);
        } else {
          checkForAppUpdate(true);
        }
      });
    }
    const chkBtn = area.querySelector("#stCheckUpdateBtn");
    if (chkBtn) {
      chkBtn.addEventListener("click", () => checkForAppUpdate(false));
    }
    if (isConfigured()) {
      refreshQuotaInfo().then((q) => {
        const el = area.querySelector("#stQuotaVal");
        if (el && q && q.dailyLimit) {
          el.textContent = `${q.usedToday.toLocaleString()} / ${q.dailyLimit.toLocaleString()} reqs hoy`;
        }
      });
    }
  }

  function renderCurrentView() {
    if (state.module === "home" || state.module === "tv") renderHomeOrTv();
    else if (state.module === "live") renderLiveView();
    else if (state.module === "music") renderMusicView();
    else if (state.module === "arcade") renderArcadeView();
    else if (state.module === "library") renderLibraryView();
    else if (state.module === "settings") renderSettingsView();
  }

  // ---------- Fullscreen Video Player (Minimalist Remote UX + Drawers) ----------
  function showPlayerStatus(msg) {
    const el = $("#playerStatusBanner");
    if (!msg) { el.classList.add("hidden"); return; }
    el.textContent = msg;
    el.classList.remove("hidden");
  }

  function flashAction(text, ms = 700) {
    const el = $("#playerActionFlash");
    if (!el) return;
    el.textContent = text;
    el.classList.remove("hidden");
    clearTimeout(state.flashTimer);
    state.flashTimer = setTimeout(() => el.classList.add("hidden"), ms);
  }

  function showSeekPreview(sec) {
    const pill = $("#seekPreviewPill");
    const v = $("#videoEl");
    if (!pill || !v || !isFinite(v.duration) || v.duration <= 0) return;
    const pct = Math.max(2, Math.min(98, (sec / v.duration) * 100));
    pill.style.left = `${pct}%`;
    pill.textContent = fmtTime(sec);
    pill.classList.remove("hidden");
    clearTimeout(state.seekPreviewTimer);
    state.seekPreviewTimer = setTimeout(() => pill.classList.add("hidden"), 1100);
  }

  function showPlayerHud(focusId = null) {
    state.playerHudVisible = true;
    updateClocks();
    $("#playerTopHud").classList.remove("idle");
    $("#playerBottomHud").classList.remove("idle");
    if (focusId) {
      const target = document.getElementById(focusId);
      if (target && isVisible(target)) target.focus();
    }
    bumpHud();
  }

  function hidePlayerHud() {
    state.playerHudVisible = false;
    clearTimeout(state.hudTimer);
    $("#playerTopHud").classList.add("idle");
    $("#playerBottomHud").classList.add("idle");
  }

  function bumpHud() {
    if (!state.playerOpen) return;
    state.playerHudVisible = true;
    $("#playerTopHud").classList.remove("idle");
    $("#playerBottomHud").classList.remove("idle");
    clearTimeout(state.hudTimer);
    state.hudTimer = setTimeout(() => {
      if (state.playerOpen && !state.playerDrawerOpen && !$("#videoEl").paused) {
        hidePlayerHud();
      }
    }, 3800);
  }

  function hasNextEp() {
    return !state.playerIsLive && state.playerEpIdx >= 0 && state.playerEpIdx < state.playerEps.length - 1;
  }

  function playNextEpisode() {
    dismissNextEpBanner();
    if (!hasNextEp()) return;
    const nextIdx = state.playerEpIdx + 1;
    playEpisodeItem(state.playerEps[nextIdx], state.playerEps, nextIdx);
  }

  function showNextEpBanner() {
    if (!hasNextEp() || state.nextEpDismissed) return;
    if (!$("#nextEpBanner").classList.contains("hidden")) return;
    const next = state.playerEps[state.playerEpIdx + 1];
    state.nextEpSec = 10;
    $("#nextEpTitle").textContent = next.epTitle || next.title || `Episodio ${state.playerEpIdx + 2}`;
    $("#nextEpCount").textContent = String(state.nextEpSec);
    $("#nextEpBanner").classList.remove("hidden");
    clearInterval(state.nextEpTimer);
    state.nextEpTimer = setInterval(() => {
      state.nextEpSec--;
      if (state.nextEpSec <= 0) {
        playNextEpisode();
      } else {
        $("#nextEpCount").textContent = String(state.nextEpSec);
      }
    }, 1000);
  }

  function dismissNextEpBanner() {
    clearInterval(state.nextEpTimer);
    state.nextEpTimer = null;
    state.nextEpDismissed = true;
    $("#nextEpBanner").classList.add("hidden");
  }

  function updatePlayerWatchedBtn() {
    const b = $("#plWatchedBtn");
    if (state.playerIsLive) { b.classList.add("hidden"); return; }
    b.classList.remove("hidden");
    const bi = getBadgeInfo(state.playerItem);
    b.textContent = bi && bi.cls === "watched" ? "Viendo" : "Visto";
  }

  function cycleAspect() {
    const modes = [
      { id: "contain", label: "Ajustar" },
      { id: "cover", label: "Llenar" },
      { id: "fill", label: "Estirar" }
    ];
    const idx = modes.findIndex((m) => m.id === state.playerAspect);
    const next = modes[(idx + 1) % modes.length];
    state.playerAspect = next.id;
    $("#videoEl").style.objectFit = next.id;
    $("#plAspectBtn").textContent = next.label;
    flashAction(next.label, 800);
  }

  function openPlayerDrawer(mode, openerId = "", focusKey = "") {
    const d = $("#playerDrawer");
    const video = $("#videoEl");
    state.playerDrawerMode = mode;
    state.playerDrawerOpenerId = openerId || (document.activeElement && document.activeElement.id) || "";
    state.playerDrawerOpen = true;
    clearTimeout(state.hudTimer);

    const makeItem = (key, html, active, onClick) => {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.dkey = key;
      b.className = `drawerItem focusable ${active ? "active" : ""}`;
      b.innerHTML = html;
      b.addEventListener("click", onClick);
      return b;
    };

    if (mode === "guide") {
      const list = state.playerLiveList || [];
      d.innerHTML = `<div class="drawerHead"><h3>Guía de canales (${list.length})</h3><button class="pillBtn sm glass focusable" id="drClose" type="button">Cerrar</button></div>`;
      list.slice(0, 120).forEach((ch, idx) => {
        d.appendChild(makeItem(`ch_${idx}`, `<span>${idx + 1}. ${esc(ch.name)}</span><small style="opacity:.65">LIVE</small>`, idx === state.playerLiveIdx, () => {
          closePlayerDrawer();
          openLiveChannel(list, idx);
        }));
      });
    } else if (mode === "episodes") {
      const eps = state.playerEps || [];
      d.innerHTML = `<div class="drawerHead"><h3>Episodios (${eps.length})</h3><button class="pillBtn sm glass focusable" id="drClose" type="button">Cerrar</button></div>`;
      eps.forEach((ep, idx) => {
        const bi = getBadgeInfo(ep);
        d.appendChild(makeItem(`ep_${idx}`, `<span>${esc(ep.epTitle || ep.title || `Ep ${idx + 1}`)}</span><small style="opacity:.7">${bi ? esc(bi.label) : ""}</small>`, idx === state.playerEpIdx, () => {
          closePlayerDrawer();
          playEpisodeItem(ep, eps, idx);
        }));
      });
    } else {
      d.innerHTML = `<div class="drawerHead"><h3>Audio, Subtítulos y Video</h3><button class="pillBtn sm glass focusable" id="drClose" type="button">Cerrar</button></div>`;
      d.appendChild(makeItem("mute", `<span>Sonido</span><strong>${video.muted ? "Silenciado" : "Activo"}</strong>`, video.muted, () => {
        video.muted = !video.muted;
        openPlayerDrawer("settings", state.playerDrawerOpenerId, "mute");
      }));

      const isAudioOpt = (q) => q && (q.kind === "audio" || /\b(latino|dual|castellano|espa[nñ]ol|sub|vose|ingl|orig|corea|japon|audio)\b/i.test(`${q.lang || ""} ${q.q || ""}`));
      const audioQueue = state.playerQueue.map((q, i) => ({ q, i })).filter((x) => isAudioOpt(x.q));
      const mirrorQueue = state.playerQueue.map((q, i) => ({ q, i })).filter((x) => !isAudioOpt(x.q));
      const switchQueueOpt = (i, fKey) => {
        const resumeAt = (isFinite(video.currentTime) && video.currentTime > 3) ? video.currentTime : 0;
        state.playerQIdx = i;
        state.playerPendingSeek = resumeAt;
        const chosen = state.playerQueue[i];
        $("#playerSubtitle").textContent = [state.playerItem.epTitle || "", chosen ? chosen.q : ""].filter(Boolean).join(" · ");
        loadVideoSource(chosen.url, state.playerItem.videoType);
        openPlayerDrawer("settings", state.playerDrawerOpenerId, fKey);
      };

      const hasNativeAud = Boolean(video.audioTracks && video.audioTracks.length > 1);
      const hasHlsAud = Boolean(state.hls && Array.isArray(state.hls.audioTracks) && state.hls.audioTracks.length > 1);
      if (hasHlsAud || hasNativeAud || audioQueue.length > 0) {
        d.insertAdjacentHTML("beforeend", `<div class="drawerSectionTitle">Pista de Audio / Idioma</div>`);
        if (hasHlsAud) {
          state.hls.audioTracks.forEach((tr, i) => {
            const active = state.hls.audioTrack === i;
            d.appendChild(makeItem(`aud_${i}`, `<span>${esc(tr.name || tr.lang || `Audio ${i + 1}`)}</span><span>${active ? "✓" : ""}</span>`, active, () => {
              state.hls.audioTrack = i;
              openPlayerDrawer("settings", state.playerDrawerOpenerId, `aud_${i}`);
            }));
          });
        } else if (hasNativeAud) {
          for (let i = 0; i < video.audioTracks.length; i++) {
            const tr = video.audioTracks[i];
            const active = Boolean(tr.enabled);
            d.appendChild(makeItem(`naud_${i}`, `<span>${esc(tr.label || tr.language || `Audio ${i + 1}`)}</span><span>${active ? "✓" : ""}</span>`, active, () => {
              for (let j = 0; j < video.audioTracks.length; j++) video.audioTracks[j].enabled = (j === i);
              openPlayerDrawer("settings", state.playerDrawerOpenerId, `naud_${i}`);
            }));
          }
        }
        if (audioQueue.length > 0) {
          audioQueue.forEach(({ q, i }) => {
            d.appendChild(makeItem(`q_${i}`, `<span>${esc(q.q || q.lang || `Idioma ${i + 1}`)}</span><span>${i === state.playerQIdx ? "✓" : ""}</span>`, i === state.playerQIdx, () => switchQueueOpt(i, `q_${i}`)));
          });
        }
      }

      if (mirrorQueue.length > 1 || (mirrorQueue.length === 1 && state.playerQueue.length > 1)) {
        d.insertAdjacentHTML("beforeend", `<div class="drawerSectionTitle">Calidad / Servidor</div>`);
        mirrorQueue.forEach(({ q, i }) => {
          d.appendChild(makeItem(`q_${i}`, `<span>${esc(q.q || `Opción ${i + 1}`)}</span><span>${i === state.playerQIdx ? "✓" : ""}</span>`, i === state.playerQIdx, () => switchQueueOpt(i, `q_${i}`)));
        });
      }

      if (!state.playerIsLive) {
        const extSubs = state.playerSubs || [];
        const subHead = state.playerSubsLoading
          ? "Subtítulos (CC) · Buscando..."
          : extSubs.length
            ? `Subtítulos (CC) · ${extSubs.length} opciones`
            : "Subtítulos (CC)";
        d.insertAdjacentHTML("beforeend", `<div class="drawerSectionTitle">${esc(subHead)}</div>`);
        if (state.playerSubMeta) {
          d.insertAdjacentHTML("beforeend", `<div style="font-size:11px;color:var(--text-muted);padding:0 4px 6px;">${esc(state.playerSubMeta)}</div>`);
        }
        d.appendChild(makeItem("sub_off", `<span>Desactivados</span><span>${state.playerSubIdx === -1 ? "✓" : ""}</span>`, state.playerSubIdx === -1, () => {
          state.playerSubIdx = -1;
          state.playerSubCues = [];
          $("#playerSubOverlay").classList.add("hidden");
          openPlayerDrawer("settings", state.playerDrawerOpenerId, "sub_off");
        }));
        extSubs.forEach((s, i) => {
          const srcHint = s.source ? ` <small style="opacity:.6">· ${esc(s.source)}</small>` : "";
          d.appendChild(makeItem(`sub_${i}`, `<span>${esc(s.label || `Sub ${i + 1}`)}${srcHint}</span><span>${state.playerSubIdx === i ? "✓" : ""}</span>`, state.playerSubIdx === i, () => {
            selectSubtitleTrack(i);
            openPlayerDrawer("settings", state.playerDrawerOpenerId, `sub_${i}`);
          }));
        });
        d.appendChild(makeItem("sub_search", `<span>${state.playerSubsLoading ? "Buscando en OpenSubtitles..." : "↻ Buscar subtítulos online"}</span><span>CC</span>`, false, () => {
          autoFetchExternalSubs(state.playerItem, true);
        }));
        if (extSubs.length || state.playerSubIdx >= 0) {
          const offRow = document.createElement("div");
          offRow.className = "drawerInlineRow";
          const mkMini = (k, lbl, act, fn) => {
            const mb = makeItem(k, `<span>${lbl}</span>`, act, fn);
            offRow.appendChild(mb);
          };
          mkMini("sub_m", "Sync -0.5s", false, () => {
            state.playerSubOffsetSec = Math.round((state.playerSubOffsetSec - 0.5) * 10) / 10;
            showToast(`Sincronía CC: ${state.playerSubOffsetSec > 0 ? "+" : ""}${state.playerSubOffsetSec}s`);
            openPlayerDrawer("settings", state.playerDrawerOpenerId, "sub_m");
          });
          mkMini("sub_0", `${state.playerSubOffsetSec > 0 ? "+" : ""}${state.playerSubOffsetSec}s`, state.playerSubOffsetSec === 0, () => {
            state.playerSubOffsetSec = 0;
            showToast("Sincronía CC: 0s");
            openPlayerDrawer("settings", state.playerDrawerOpenerId, "sub_0");
          });
          mkMini("sub_p", "Sync +0.5s", false, () => {
            state.playerSubOffsetSec = Math.round((state.playerSubOffsetSec + 0.5) * 10) / 10;
            showToast(`Sincronía CC: ${state.playerSubOffsetSec > 0 ? "+" : ""}${state.playerSubOffsetSec}s`);
            openPlayerDrawer("settings", state.playerDrawerOpenerId, "sub_p");
          });
          d.appendChild(offRow);
          d.appendChild(makeItem("sub_sz", `<span>Tamaño de subtítulos</span><strong>${state.playerSubSize === "large" ? "Grande" : "Normal"}</strong>`, state.playerSubSize === "large", () => {
            state.playerSubSize = state.playerSubSize === "large" ? "normal" : "large";
            $("#playerSubOverlay").classList.toggle("large", state.playerSubSize === "large");
            openPlayerDrawer("settings", state.playerDrawerOpenerId, "sub_sz");
          }));
        }
      }

      if (!state.playerIsLive) {
        d.insertAdjacentHTML("beforeend", `<div class="drawerSectionTitle">Velocidad</div>`);
        [0.75, 1, 1.25, 1.5].forEach((spd) => {
          d.appendChild(makeItem(`spd_${spd}`, `<span>${spd}x</span><span>${state.playerSpeed === spd ? "✓" : ""}</span>`, state.playerSpeed === spd, () => {
            state.playerSpeed = spd;
            video.playbackRate = spd;
            openPlayerDrawer("settings", state.playerDrawerOpenerId, `spd_${spd}`);
          }));
        });
      }
    }

    const closeBtn = d.querySelector("#drClose");
    if (closeBtn) closeBtn.addEventListener("click", closePlayerDrawer);
    d.classList.remove("hidden");
    const target = (focusKey && d.querySelector(`[data-dkey="${focusKey}"]`)) || d.querySelector(".drawerItem.active") || d.querySelector(".focusable");
    if (target) focusEl(target);
  }

  function closePlayerDrawer() {
    const wasOpen = state.playerDrawerOpen;
    state.playerDrawerOpen = false;
    $("#playerDrawer").classList.add("hidden");
    if (wasOpen && state.playerOpen) {
      bumpHud();
      const op = state.playerDrawerOpenerId ? document.getElementById(state.playerDrawerOpenerId) : null;
      if (op && isVisible(op)) focusEl(op);
      else focusEl(state.playerIsLive ? $("#plGuideBtn") : $("#plPlayBtn"));
    }
  }

  function updateSettingsBtnBadge() {
    const lbl = $("#plSettingsLbl");
    if (!lbl) return;
    const n = (state.playerSubs || []).length;
    lbl.textContent = (!state.playerIsLive && n > 0) ? `Audio / CC (${n})` : "Audio / CC";
  }

  async function autoFetchExternalSubs(item, manual = false) {
    if (!item || state.playerIsLive || state.playerSubsLoading) return;
    const rawTitle = item.seriesTitle || item.title || "";
    if (!rawTitle) return;
    const isEp = item.type === "episode" || Boolean(item.epTitle) || (state.playerEps && state.playerEps.length > 0);
    const tp = isEp ? "series" : "movie";
    const sNum = Number(item.seasonNum || 0) || 0;
    const eNum = Number(item.epNum || 0) || 0;
    const epT = item.epTitle || "";
    const qs = `/api/subs-search?q=${encodeURIComponent(rawTitle)}&type=${encodeURIComponent(tp)}&epTitle=${encodeURIComponent(epT)}${sNum ? `&season=${sNum}` : ""}${eNum ? `&ep=${eNum}` : ""}${item.imdbId ? `&imdb=${encodeURIComponent(item.imdbId)}` : ""}`;
    state.playerSubsLoading = true;
    if (manual && state.playerDrawerOpen && state.playerDrawerMode === "settings") {
      openPlayerDrawer("settings", state.playerDrawerOpenerId, "sub_search");
    }
    try {
      const data = await apiJson(qs, { timeout: 12000 });
      // Ignore stale response if player switched or closed
      if (!state.playerOpen || state.playerItem !== item) return;
      const incoming = Array.isArray(data && data.subs) ? data.subs : [];
      let added = 0;
      incoming.forEach((s) => {
        if (s && s.url && !state.playerSubs.some((x) => x.url === s.url)) {
          state.playerSubs.push(s);
          added++;
        }
      });
      if (data && data.matchedName) {
        const epTag = data.type === "series" && data.season && data.ep ? ` · T${data.season}E${data.ep}` : "";
        state.playerSubMeta = `${data.matchedName}${epTag} (${data.imdb || "OS"})`;
      } else if (manual) {
        state.playerSubMeta = "Sin coincidencias en OpenSubtitles";
      }
      updateSettingsBtnBadge();
      if (manual) {
        showToast(added > 0 ? `${added} subtítulos agregados` : incoming.length ? "Subtítulos ya listados" : "No se hallaron subtítulos para este título");
      }
    } catch (err) {
      sendDebugLog("SUB_SEARCH_ERR", `${rawTitle}: ${err.message}`);
      if (manual) showToast("Error buscando subtítulos");
    } finally {
      if (state.playerItem === item || !state.playerOpen) {
        state.playerSubsLoading = false;
      }
      if (state.playerOpen && state.playerDrawerOpen && state.playerDrawerMode === "settings") {
        openPlayerDrawer("settings", state.playerDrawerOpenerId, "sub_search");
      }
    }
  }

  async function selectSubtitleTrack(idx) {
    const s = (state.playerSubs || [])[idx];
    if (!s || !s.url) return;
    state.playerSubIdx = idx;
    state.playerSubCues = [];
    try {
      const data = await fetchJsonDirect(s.url, { timeout: 12000 });
      if (Array.isArray(data.cues) && data.cues.length) {
        state.playerSubCues = data.cues;
        if (s.lang === "es" && data.detectedLang === "pt") {
          showToast(`Aviso: "${s.label}" parece estar en portugués. Prueba otra opción Español.`, 4500);
        } else {
          showToast(`Subtítulos: ${s.label || "Activo"} (${data.cues.length} líneas)`);
        }
      } else {
        showToast("Subtítulo sin líneas compatibles");
      }
    } catch (err) {
      sendDebugLog("SUB_ERR", err.message, s.url);
      showToast("Error cargando subtítulos");
    }
  }

  function updateSubtitleOverlay(curSec) {
    const el = $("#playerSubOverlay");
    if (!el) return;
    const cues = state.playerSubCues || [];
    if (state.playerSubIdx === -1 || !cues.length) {
      el.classList.add("hidden");
      return;
    }
    const ms = (curSec + (state.playerSubOffsetSec || 0)) * 1000;
    const active = cues.find((c) => ms >= c.s && ms <= c.e);
    if (active && active.t) {
      el.textContent = active.t.replace(/\s*\|\s*/g, "\n");
      el.classList.toggle("large", state.playerSubSize === "large");
      el.classList.remove("hidden");
    } else {
      el.classList.add("hidden");
    }
  }

  function destroyHls() {
    if (state.hls) {
      try { state.hls.destroy(); } catch { /* ignore */ }
      state.hls = null;
    }
  }

  function openVideoPlayer(item, queue, subs = [], epList = [], epIdx = -1) {
    // Mutual exclusion: starting video/live always stops music & arcade
    stopAllMediaExcept("video");
    const video = $("#videoEl");
    destroyHls();
    dismissNextEpBanner();
    state.nextEpDismissed = false;
    closePlayerDrawer();
    if (!state.playerOpen) state.lastFocusEl = document.activeElement;
    state.playerOpen = true;
    state.playerItem = item;
    state.playerQueue = queue;
    state.playerQIdx = 0;
    state.playerSubs = Array.isArray(subs) ? subs.slice() : [];
    state.playerSubIdx = -1;
    state.playerSubCues = [];
    state.playerSubOffsetSec = 0;
    state.playerSubsLoading = false;
    state.playerSubMeta = "";
    $("#playerSubOverlay").classList.add("hidden");
    updateSettingsBtnBadge();
    state.playerEps = epList || [];
    state.playerEpIdx = epIdx;
    state.playerSpeed = 1;
    video.playbackRate = 1;
    video.style.objectFit = state.playerAspect;

    if (!state.playerIsLive) {
      const prev = findHistoryEntry(item);
      state.playerPendingSeek = prev && !isEntryWatched(prev) && Number(prev.posSec) > 15 ? Number(prev.posSec) : 0;
    } else {
      state.playerPendingSeek = 0;
    }

    $("#playerBadge").textContent = state.playerIsLive ? "EN VIVO" : (item.srcLabel || "ECLIPSETV");
    $("#playerTitle").textContent = item.title || "Reproduciendo";
    $("#playerSubtitle").textContent = item.epTitle || (queue[0] ? queue[0].q : "");
    $("#playerOverlay").classList.remove("hidden");
    $("#playerProgressWrap").classList.toggle("hidden", state.playerIsLive);
    $("#plBackBtn").classList.toggle("hidden", state.playerIsLive);
    $("#plFwdBtn").classList.toggle("hidden", state.playerIsLive);
    $("#plPrevBtn").classList.toggle("hidden", !state.playerIsLive && epIdx <= 0);
    $("#plNextBtn").classList.toggle("hidden", !state.playerIsLive && !hasNextEp());
    $("#plGuideBtn").classList.toggle("hidden", !state.playerIsLive);
    $("#playerDrawerBtnTop").classList.toggle("hidden", !state.playerIsLive);
    $("#plEpsBtn").classList.toggle("hidden", state.playerIsLive || epList.length <= 1);
    $("#playerHint").textContent = state.playerIsLive
      ? "Arr/Aba: cambiar canal · Der: Guía · OK: Pausa · Atrás: ocultar / salir"
      : "OK: Pausa · Izq/Der: mover botones · Arr: línea de tiempo · Aba: ocultar HUD";
    updatePlayerWatchedBtn();
    updateClocks();

    $$("track", video).forEach((t) => t.remove());

    loadVideoSource(queue[0].url, item.videoType);
    showPlayerHud(state.playerIsLive ? "plGuideBtn" : "plPlayBtn");
    if (!state.playerIsLive) {
      autoFetchExternalSubs(item, false);
    }
  }

  function loadVideoSource(rawUrl, videoType) {
    const url = normalizeStreamUrl(rawUrl);
    const video = $("#videoEl");
    destroyHls();
    showPlayerStatus("Cargando stream...");
    const isHls = videoType === "hls" || /\.m3u8(\?|$)/i.test(url);

    if (isHls && window.Hls && window.Hls.isSupported()) {
      const hls = new window.Hls({ enableWorker: location.protocol !== "file:", maxBufferLength: 30 });
      state.hls = hls;
      hls.loadSource(url);
      hls.attachMedia(video);
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
        showPlayerStatus("");
        video.play().catch(() => {});
      });
      hls.on(window.Hls.Events.ERROR, (_, data) => {
        if (data.fatal) {
          sendDebugLog("HLS_FATAL", `${data.type}:${data.details}`, url);
          showPlayerStatus(`Error stream (${data.details || "fatal"})`);
          if (state.playerQIdx + 1 < state.playerQueue.length) {
            state.playerQIdx++;
            loadVideoSource(state.playerQueue[state.playerQIdx].url, videoType);
          }
        }
      });
    } else {
      video.src = url;
      video.play().catch(() => {});
    }
  }

  function setVideoPlaying(shouldPlay) {
    const v = $("#videoEl");
    if (shouldPlay) v.play().catch(() => {});
    else v.pause();
    $("#plPlayBtn").textContent = v.paused ? "Reproducir" : "Pausa";
    flashAction(v.paused ? "Pausa" : "Play", 600);
    if (v.paused) showPlayerHud("plPlayBtn");
    else bumpHud();
  }

  function toggleVideoPlay(showFlash = false) {
    const v = $("#videoEl");
    const wantPlay = v.paused;
    setVideoPlaying(wantPlay);
    if (!showFlash) $("#playerActionFlash").classList.add("hidden");
  }

  function seekVideoBy(deltaSec, flash = true) {
    const v = $("#videoEl");
    if (state.playerIsLive || !isFinite(v.duration) || v.duration <= 0) return;
    const next = Math.max(0, Math.min(v.duration, (v.currentTime || 0) + deltaSec));
    v.currentTime = next;
    $("#playerTimeCur").textContent = fmtTime(next);
    $("#playerSeek").value = String((next / v.duration) * 100);
    showSeekPreview(next);
    if (flash) flashAction(deltaSec > 0 ? `+${deltaSec}s` : `${deltaSec}s`, 650);
  }

  function closePlayer(silent = false) {
    const v = $("#videoEl");
    if (!state.playerIsLive && state.playerItem && v.currentTime > 5) {
      upsertHistory(state.playerItem, v.currentTime, v.duration || 0, null);
      pushProfileCloud();
    }
    dismissNextEpBanner();
    closePlayerDrawer();
    destroyHls();
    v.pause();
    v.removeAttribute("src");
    try { v.load(); } catch { /* ignore */ }
    state.playerOpen = false;
    state.playerIsLive = false;
    state.playerHudVisible = false;
    state.playerSubCues = [];
    clearTimeout(state.hudTimer);
    $("#playerOverlay").classList.add("hidden");
    $("#playerSubOverlay").classList.add("hidden");
    $("#liveZapBanner").classList.add("hidden");
    showPlayerStatus("");
    if (!silent) {
      if (state.module === "home" || state.module === "library") renderCurrentView();
      const prev = state.lastFocusEl;
      state.lastFocusEl = null;
      if (prev && document.contains(prev) && isVisible(prev)) focusEl(prev);
    }
  }

  // ---------- Wire Global Events ----------
  function wireEvents() {
    $$(".dockBtn").forEach((btn) => {
      btn.addEventListener("click", () => switchModule(btn.dataset.module));
    });
    $("#profilePill").addEventListener("click", () => switchModule("settings"));
    $("#nowPlayingPill").addEventListener("click", openMusicOverlay);

    // Search trigger button opens modal ONLY on explicit OK / click (never pops keyboard during D-Pad nav!)
    $("#searchOpenBtn").addEventListener("click", openSearchModal);
    $("#searchCloseBtn").addEventListener("click", closeSearchModal);
    $("#searchForm").addEventListener("submit", (e) => {
      e.preventDefault();
      submitSearchQuery($("#searchInput").value);
    });
    $("#searchClearBtn").addEventListener("click", () => {
      $("#searchInput").value = "";
      submitSearchQuery("");
    });

    // Video events
    const video = $("#videoEl");
    video.addEventListener("playing", () => {
      showPlayerStatus("");
      $("#plPlayBtn").textContent = "Pausa";
      if (state.playerPendingSeek > 0 && isFinite(video.duration) && video.duration > 30) {
        const s = Math.min(state.playerPendingSeek, video.duration - 10);
        video.currentTime = s;
        showToast(`Reanudado en ${fmtTime(s)}`);
        state.playerPendingSeek = 0;
      }
      bumpHud();
    });
    video.addEventListener("pause", () => {
      $("#plPlayBtn").textContent = "Reproducir";
      if (!state.playerIsLive && state.playerItem && video.currentTime > 5) {
        upsertHistory(state.playerItem, video.currentTime, video.duration || 0, null);
        pushProfileCloud(true);
      }
      if (state.playerOpen) showPlayerHud();
    });
    video.addEventListener("waiting", () => showPlayerStatus("Buffering..."));
    video.addEventListener("error", () => {
      const code = video.error ? video.error.code : 0;
      sendDebugLog("VIDEO_ERR", `code=${code} title=${state.playerItem ? state.playerItem.title : ""}`, video.currentSrc || "");
      showPlayerStatus("Error al reproducir este enlace.");
    });
    video.addEventListener("timeupdate", () => {
      if (state.playerIsLive) return;
      const cur = video.currentTime || 0;
      const dur = video.duration || 0;
      updateSubtitleOverlay(cur);
      $("#playerTimeCur").textContent = fmtTime(cur);
      $("#playerTimeDur").textContent = fmtTime(dur);
      if (dur > 0) {
        $("#playerSeek").value = String((cur / dur) * 100);
        if (video.buffered && video.buffered.length) {
          const end = video.buffered.end(video.buffered.length - 1);
          $("#seekBufferedBar").style.width = `${Math.min(100, (end / dur) * 100)}%`;
        }
        if (dur > 60 && dur - cur <= 25 && hasNextEp()) {
          showNextEpBanner();
        }
      }
      if (Date.now() - state.playerLastSave > 15000 && cur > 5) {
        state.playerLastSave = Date.now();
        upsertHistory(state.playerItem, cur, dur, null);
        pushProfileCloud();
      }
    });
    video.addEventListener("ended", () => {
      if (!state.playerIsLive && state.playerItem) {
        upsertHistory(state.playerItem, video.duration || 100, video.duration || 100, true);
        pushProfileCloud(true);
        if (hasNextEp()) {
          showNextEpBanner();
        } else {
          showToast("Episodio marcado como VISTO");
        }
      }
    });

    $("#playerCloseBtn").addEventListener("click", () => closePlayer());
    $("#playerDrawerBtnTop").addEventListener("click", () => openPlayerDrawer("guide", "playerDrawerBtnTop"));
    $("#plPlayBtn").addEventListener("click", () => toggleVideoPlay(true));
    $("#plBackBtn").addEventListener("click", () => { seekVideoBy(-10, true); bumpHud(); });
    $("#plFwdBtn").addEventListener("click", () => { seekVideoBy(10, true); bumpHud(); });
    $("#plPrevBtn").addEventListener("click", () => {
      if (state.playerIsLive) zapLive(-1);
      else if (state.playerEpIdx > 0) playEpisodeItem(state.playerEps[state.playerEpIdx - 1], state.playerEps, state.playerEpIdx - 1);
    });
    $("#plNextBtn").addEventListener("click", () => {
      if (state.playerIsLive) zapLive(1);
      else if (hasNextEp()) playNextEpisode();
    });
    $("#plGuideBtn").addEventListener("click", () => openPlayerDrawer("guide", "plGuideBtn"));
    $("#plEpsBtn").addEventListener("click", () => openPlayerDrawer("episodes", "plEpsBtn"));
    $("#plSettingsBtn").addEventListener("click", () => openPlayerDrawer("settings", "plSettingsBtn"));
    $("#plAspectBtn").addEventListener("click", () => { cycleAspect(); bumpHud(); });
    $("#plWatchedBtn").addEventListener("click", () => {
      if (state.playerItem) { toggleWatched(state.playerItem); updatePlayerWatchedBtn(); }
    });
    $("#nextEpPlayBtn").addEventListener("click", playNextEpisode);
    $("#nextEpCancelBtn").addEventListener("click", dismissNextEpBanner);
    $("#playerSeek").addEventListener("input", (e) => {
      const dur = video.duration || 0;
      if (dur > 0) {
        const t = (Number(e.target.value) / 100) * dur;
        video.currentTime = t;
        showSeekPreview(t);
      }
      bumpHud();
    });
    $("#playerOverlay").addEventListener("mousemove", bumpHud);

    // Arcade controls
    $("#arcadeResumeBtn").addEventListener("click", () => setArcadeMenuOpen(false));
    $("#arcadeSendStartBtn").addEventListener("click", () => { setArcadeMenuOpen(false); setTimeout(() => sendArcadeKey("NUM3"), 80); });
    $("#arcadeSendSelectBtn").addEventListener("click", () => { setArcadeMenuOpen(false); setTimeout(() => sendArcadeKey("NUM2"), 80); });
    $("#arcadeSendBBtn").addEventListener("click", () => { setArcadeMenuOpen(false); setTimeout(() => sendArcadeKey("NUM1"), 80); });
    $("#arcadeAutoRunBtn").addEventListener("click", () => {
      state.arcadeAutoRunB = !state.arcadeAutoRunB;
      updateArcadeModeBtn();
      syncArcadeConfig();
      showToast(state.arcadeAutoRunB ? "Auto-Run (Mantener B) activado" : "Auto-Run (B) desactivado");
    });
    $("#arcadePresetBtn").addEventListener("click", () => {
      const order = ["platform", "arcade", "precise"];
      state.arcadePreset = order[(order.indexOf(state.arcadePreset) + 1) % order.length];
      updateArcadeModeBtn();
      syncArcadeConfig();
      const desc = state.arcadePreset === "platform" ? "Plataforma (salto en arco + 420ms)" : state.arcadePreset === "arcade" ? "Arcade (240ms + arco)" : "Preciso (Tetris/Puzzle 110ms)";
      showToast(`Pulso: ${desc}`);
    });
    $("#arcadeFrame").addEventListener("load", () => {
      if (state.arcadeOpen) {
        setTimeout(syncArcadeConfig, 900);
        setTimeout(syncArcadeConfig, 2500);
      }
    });
    $("#arcadeSysKeysBtn").addEventListener("click", () => {
      state.arcadeCaptureSysKeys = !state.arcadeCaptureSysKeys;
      updateArcadeModeBtn();
      syncArcadeNativeCapture();
      showToast(state.arcadeCaptureSysKeys ? "CH/Media controlan el juego" : "CH/Media controlan el TV");
    });
    $("#arcadeModeBtn").addEventListener("click", () => {
      state.arcadeDirectInput = !state.arcadeDirectInput;
      updateArcadeModeBtn();
      setArcadeMenuOpen(false);
    });
    $("#arcadeCloseBtn").addEventListener("click", closeArcade);
    $("#arcadeReloadBtn").addEventListener("click", () => {
      const f = $("#arcadeFrame");
      if (f && f.src && f.src !== "about:blank") {
        const u = f.src;
        f.src = "about:blank";
        setTimeout(() => { f.src = u; setArcadeMenuOpen(false); }, 80);
      }
    });

    // Filter modal close
    $("#filterCloseBtn").addEventListener("click", closeFilterModal);
    $("#filterModal").addEventListener("click", (e) => { if (e.target === $("#filterModal")) closeFilterModal(); });

    // Mini & Fullscreen EclipseMusic events
    const audio = $("#audioEl");
    audio.addEventListener("play", syncMusicUi);
    audio.addEventListener("waiting", () => {
      if (state.musicTrack && !audio.paused) setMusicStatusBadge("BUFFERING...");
    });
    audio.addEventListener("playing", () => {
      clearTimeout(state.audioRetryTimer);
      state.audioRetryTimer = null;
      clearTimeout(state.audioWatchdog);
      state.audioWatchdog = null;
      state.audioRetryCount = 0;
      if (state.musicTrack) {
        setMusicStatusBadge(state.musicIsLive ? "RADIO EN VIVO" : (state.musicTrack.srcLabel || "ECLIPSEMUSIC"));
        const dt = state.audioTryTs ? `${Date.now() - state.audioTryTs}ms ` : "";
        sendDebugLog("AUDIO_PLAYING", `${dt}idx=${state.musicIdx} title=${state.musicTrack.title || ""}`);
      }
      syncMusicUi();
    });
    audio.addEventListener("pause", syncMusicUi);
    audio.addEventListener("error", () => {
      const code = audio.error ? audio.error.code : 0;
      const curSrc = audio.currentSrc || audio.src || "";
      // Ignore spurious error fired when stopMusicPlayback clears src attribute
      if (!state.musicTrack || !curSrc || curSrc === "about:blank" || curSrc.startsWith("file:")) return;
      sendDebugLog("AUDIO_ERR", `code=${code} idx=${state.musicIdx} title=${state.musicTrack.title || ""}`, curSrc);
      if (scheduleAudioRetry(state.musicReqSeq, curSrc, `code_${code}`)) {
        showToast("Reintentando audio...");
        return;
      }
      showToast("Error al reproducir esta pista o emisora");
      syncMusicUi();
    });
    audio.addEventListener("timeupdate", () => {
      const cur = audio.currentTime || 0;
      const dur = audio.duration || 0;
      if (dur > 0) {
        const pct = Math.min(100, (cur / dur) * 100);
        $("#mmBarFill").style.width = `${pct}%`;
        $("#msSeek").value = String(pct);
      }
      $("#msTimeCur").textContent = fmtTime(cur);
      $("#msTimeDur").textContent = fmtTime(dur);
      updateActiveLyricLine(cur * 1000);
    });
    audio.addEventListener("ended", () => {
      if (state.musicRepeat === "one" && state.musicTrack) {
        audio.currentTime = 0;
        audio.play().catch(() => {});
      } else if (state.musicRepeat === "off") {
        syncMusicUi();
      } else if (state.musicQueue.length > 1) {
        playMusicDelta(1);
      }
    });
    $("#mmExpandBtn").addEventListener("click", openMusicOverlay);
    $("#mmExpandIcon").addEventListener("click", openMusicOverlay);
    $("#mmToggle").addEventListener("click", toggleMusicPlay);
    $("#mmPrev").addEventListener("click", () => playMusicDelta(-1));
    $("#mmNext").addEventListener("click", () => playMusicDelta(1));
    $("#mmLyrics").addEventListener("click", () => openLyricsModal(false));
    $("#mmClose").addEventListener("click", () => stopMusicPlayback(true));

    $("#msMinimizeBtn").addEventListener("click", closeMusicOverlay);
    $("#msStopBtn").addEventListener("click", () => { stopMusicPlayback(true); closeMusicOverlay(); });
    $("#msPlayBtn").addEventListener("click", toggleMusicPlay);
    $("#msPrevBtn").addEventListener("click", () => playMusicDelta(-1));
    $("#msNextBtn").addEventListener("click", () => playMusicDelta(1));
    $("#msShuffleBtn").addEventListener("click", () => { state.musicShuffle = !state.musicShuffle; syncMusicUi(); });
    $("#msRepeatBtn").addEventListener("click", () => {
      const order = ["list", "one", "off"];
      state.musicRepeat = order[(order.indexOf(state.musicRepeat) + 1) % order.length];
      syncMusicUi();
    });
    $("#msLyricsBtn").addEventListener("click", () => openLyricsModal(false));
    $("#msQueueBtn").addEventListener("click", openMusicDrawer);
    $("#msMuteBtn").addEventListener("click", () => { audio.muted = !audio.muted; syncMusicUi(); });
    $("#msSeek").addEventListener("input", (e) => {
      if (audio.duration > 0) audio.currentTime = (Number(e.target.value) / 100) * audio.duration;
    });

    // Periodic clock update
    updateClocks();
    setInterval(updateClocks, 20000);

    // Close modals clicking backdrop
    $("#detailModal").addEventListener("click", (e) => { if (e.target === $("#detailModal")) closeDetailModal(); });
    $("#lyricsModal").addEventListener("click", (e) => { if (e.target === $("#lyricsModal")) closeLyricsModal(); });
    $("#searchModal").addEventListener("click", (e) => { if (e.target === $("#searchModal")) closeSearchModal(); });
  }

  // ---------- Boot ----------
  function init() {
    applyUiTheme(getSavedThemeId(), false);
    ensureDeviceId();
    loadLocalStore();
    updateProfileHeader();
    syncMusicUi();
    wireEvents();
    renderSubTabs();
    renderCurrentView();
    const firstDock = $(".dockBtn.active");
    if (firstDock) focusEl(firstDock);
    pullProfileCloud();
    ensureIptvCatalog().catch(() => {});
    sendDebugLog("ECLIPSE_BOOT", `${CFG.target} ${CFG.version} ${navigator.userAgent}`);
    window.addEventListener("error", (ev) => {
      sendDebugLog("JS_ERR", `${ev.message} @ ${ev.lineno}:${ev.colno}`, ev.filename || "");
    });
    window.addEventListener("unhandledrejection", (ev) => {
      sendDebugLog("PROMISE_ERR", String(ev.reason || "rejection"));
    });
  }

  document.addEventListener("DOMContentLoaded", init);
})();
