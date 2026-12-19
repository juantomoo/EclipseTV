/* EclipseTV v0.1.0-web — Unified Obsidian Glass App (TV, Live IPTV, Music, Arcade)
 * Compatible with Android TV / Google TV WebView (Chromium 90+), desktop & mobile browsers.
 * Reads runtime config from window.ECLIPSE_CONFIG (config.example.js + optional config.local.js).
 */
(() => {
  "use strict";

  const CFG = Object.assign(
    {
      appName: "EclipseTV",
      version: "0.1.0-web",
      target: "web-modern",
      hubUrl: "",
      iptvRelayUrl: "",
      accessKey: "",
      profileModeDefault: "auto",
      enableRemoteLogs: false
    },
    window.ECLIPSE_CONFIG || {}
  );

  const STORE_KEY = "eclipsetv_store_v1";
  const DEV_ID_KEY = "eclipsetv_device_id";
  const PROF_MODE_KEY = "eclipsetv_profile_mode";

  const MODULE_TABS = {
    home: [
      { id: "home", label: "Inicio" },
      { id: "movies", label: "Películas" },
      { id: "series", label: "Series" },
      { id: "anime", label: "Anime" },
      { id: "docs", label: "Documentales" }
    ],
    tv: [
      { id: "movies", label: "Películas" },
      { id: "series", label: "Series" },
      { id: "anime", label: "Anime" },
      { id: "docs", label: "Documentales" },
      { id: "sources", label: "Fuentes" }
    ],
    live: [],
    music: [
      { id: "home", label: "Inicio" },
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
    iptvCatalog: Array.isArray(window.ECLIPSE_IPTV_CATALOG) ? window.ECLIPSE_IPTV_CATALOG : [],
    iptvCatIdx: 0,
    iptvFilter: "",
    store: { history: [], favorites: [], updatedAt: 0 },
    deviceId: "",
    profileMode: CFG.profileModeDefault || "auto",
    profileIp: "",
    syncStatus: "LISTO",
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
    playerAudioIdx: -1,
    playerAspect: "contain",
    playerSpeed: 1,
    playerPendingSeek: 0,
    playerLastSave: 0,
    playerHudVisible: false,
    playerDrawerOpen: false,
    playerDrawerMode: "",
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
    musicOpen: false,
    musicShuffle: false,
    musicRepeat: "list",
    musicDrawerOpen: false,
    musicReqSeq: 0,
    // Arcade
    arcadeOpen: false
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
    $("#profileName").textContent = CFG.appName;
    const modeLabel = state.profileMode.toUpperCase();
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
        poster: it.poster || "",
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
      poster: it.poster || "",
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
        const cloud = res.profile || res.data || res;
        const cHist = Array.isArray(cloud.history) ? cloud.history : [];
        const cFav = Array.isArray(cloud.favorites) ? cloud.favorites : [];
        state.store.history = dedupeHistory([...state.store.history, ...cHist]);
        state.store.favorites = dedupeFavs([...state.store.favorites, ...cFav]);
        saveLocalStore();
        setSyncBadge("SYNC OK", "ok");
        if (state.module === "home" && !state.playerOpen) renderCurrentView();
      } else {
        setSyncBadge("LOCAL", "busy");
      }
    } catch {
      setSyncBadge("OFFLINE", "err");
    }
  }

  let pushTimer = null;
  function pushProfileCloud() {
    if (!isConfigured()) return;
    clearTimeout(pushTimer);
    pushTimer = setTimeout(async () => {
      try {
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
    }, 900);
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
    if (!$("#lyricsModal").classList.contains("hidden")) return $("#lyricsModal");
    return document;
  }

  function isVisible(el) {
    if (!el || el.disabled || el.offsetParent === null) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }

  function moveFocus(dir) {
    const scope = getActiveScope();
    const candidates = $$(".focusable", scope).filter(isVisible);
    if (!candidates.length) return;
    const cur = document.activeElement;
    if (!cur || !candidates.includes(cur)) {
      candidates[0].focus();
      return;
    }
    const cr = cur.getBoundingClientRect();
    const cx = cr.left + cr.width / 2;
    const cy = cr.top + cr.height / 2;
    let best = null;
    let bestScore = Infinity;

    for (const el of candidates) {
      if (el === cur) continue;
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
      best.focus({ preventScroll: true });
      best.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" });
    }
  }

  function handleBack() {
    if (!$("#lyricsModal").classList.contains("hidden")) {
      closeModal("#lyricsModal");
      return true;
    }
    if (!$("#detailModal").classList.contains("hidden")) {
      closeModal("#detailModal");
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
      $("#searchInput").value = "";
      $("#searchClearBtn").classList.add("hidden");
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

  document.addEventListener("keydown", (e) => {
    const tag = (document.activeElement && document.activeElement.tagName || "").toLowerCase();
    const inInput = tag === "input" && document.activeElement.type !== "range";
    const key = e.key;
    const isBack = key === "Escape" || key === "BrowserBack" || (key === "Backspace" && !inInput);

    // Lyrics modal takes priority over music/video overlays
    if (!$("#lyricsModal").classList.contains("hidden")) {
      if (isBack) {
        e.preventDefault();
        closeModal("#lyricsModal");
        return;
      }
      if (key === "ArrowLeft") { e.preventDefault(); moveFocus("left"); }
      else if (key === "ArrowRight") { e.preventDefault(); moveFocus("right"); }
      else if (key === "ArrowUp") { e.preventDefault(); moveFocus("up"); }
      else if (key === "ArrowDown") { e.preventDefault(); moveFocus("down"); }
      return;
    }

    // Minimalist remote UX inside fullscreen Video / Live Player
    if (state.playerOpen) {
      if (isBack) {
        e.preventDefault();
        handleBack();
        return;
      }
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
        else if (state.playerEpIdx > 0) resolveAndPlay(state.playerEps[state.playerEpIdx - 1], state.playerEps, state.playerEpIdx - 1);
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
        openPlayerDrawer(state.playerIsLive ? "guide" : "settings");
        return;
      }

      // If side drawer is open, keep D-Pad strictly inside it
      if (state.playerDrawerOpen) {
        if (key === "ArrowLeft") { e.preventDefault(); closePlayerDrawer(); }
        else if (key === "ArrowUp") { e.preventDefault(); moveFocus("up"); }
        else if (key === "ArrowDown") { e.preventDefault(); moveFocus("down"); }
        else if (key === "ArrowRight") { e.preventDefault(); moveFocus("right"); }
        return;
      }

      // If HUD is HIDDEN -> Minimalist TCL RC902V / RC813 direct remote actions
      if (!state.playerHudVisible) {
        if (key === "Enter") {
          e.preventDefault();
          toggleVideoPlay(true);
          return;
        }
        if (state.playerIsLive) {
          if (key === "ArrowUp") { e.preventDefault(); zapLive(-1); return; }
          if (key === "ArrowDown") { e.preventDefault(); zapLive(1); return; }
          if (key === "ArrowRight") { e.preventDefault(); openPlayerDrawer("guide"); return; }
          if (key === "ArrowLeft") { e.preventDefault(); showPlayerHud("plGuideBtn"); return; }
        } else {
          if (key === "ArrowLeft") { e.preventDefault(); seekVideoBy(e.repeat ? -30 : -10, true); return; }
          if (key === "ArrowRight") { e.preventDefault(); seekVideoBy(e.repeat ? 30 : 10, true); return; }
          if (key === "ArrowUp") { e.preventDefault(); showPlayerHud("playerSeek"); return; }
          if (key === "ArrowDown") { e.preventDefault(); showPlayerHud("plPlayBtn"); return; }
        }
        return;
      }

      // If HUD is VISIBLE
      bumpHud();
      const active = document.activeElement;
      if (active && active.id === "playerSeek") {
        if (key === "ArrowLeft") { e.preventDefault(); seekVideoBy(e.repeat ? -30 : -10, false); return; }
        if (key === "ArrowRight") { e.preventDefault(); seekVideoBy(e.repeat ? 30 : 10, false); return; }
        if (key === "Enter") { e.preventDefault(); toggleVideoPlay(true); return; }
        if (key === "ArrowUp") { e.preventDefault(); $("#playerCloseBtn").focus(); return; }
        if (key === "ArrowDown") { e.preventDefault(); $("#plPlayBtn").focus(); return; }
      }
      if (key === "ArrowLeft") { e.preventDefault(); moveFocus("left"); }
      else if (key === "ArrowRight") { e.preventDefault(); moveFocus("right"); }
      else if (key === "ArrowUp") { e.preventDefault(); moveFocus("up"); }
      else if (key === "ArrowDown") { e.preventDefault(); moveFocus("down"); }
      return;
    }

    // Fullscreen EclipseMusic Stage
    if (state.musicOpen) {
      if (isBack) { e.preventDefault(); handleBack(); return; }
      if (key === " " || key === "k" || key === "MediaPlayPause") { e.preventDefault(); toggleMusicPlay(); return; }
      if (key === "MediaStop") { e.preventDefault(); stopMusicPlayback(true); closeMusicOverlay(); return; }
      if (key === "MediaTrackNext") { e.preventDefault(); playMusicDelta(1); return; }
      if (key === "MediaTrackPrevious") { e.preventDefault(); playMusicDelta(-1); return; }
      const active = document.activeElement;
      if (active && active.id === "msSeek") {
        if (key === "ArrowLeft") { e.preventDefault(); seekMusicBy(-10); return; }
        if (key === "ArrowRight") { e.preventDefault(); seekMusicBy(10); return; }
        if (key === "Enter") { e.preventDefault(); toggleMusicPlay(); return; }
      }
      if (state.musicDrawerOpen && key === "ArrowLeft") {
        e.preventDefault();
        closeMusicDrawer();
        return;
      }
      if (key === "ArrowLeft") { e.preventDefault(); moveFocus("left"); }
      else if (key === "ArrowRight") { e.preventDefault(); moveFocus("right"); }
      else if (key === "ArrowUp") { e.preventDefault(); moveFocus("up"); }
      else if (key === "ArrowDown") { e.preventDefault(); moveFocus("down"); }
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
      $("#searchInput").focus();
      return;
    }

    if (inInput) return;

    if (key === "ArrowLeft") { e.preventDefault(); moveFocus("left"); }
    else if (key === "ArrowRight") { e.preventDefault(); moveFocus("right"); }
    else if (key === "ArrowUp") { e.preventDefault(); moveFocus("up"); }
    else if (key === "ArrowDown") { e.preventDefault(); moveFocus("down"); }
  });

  // ---------- Navigation & Sub-tabs ----------
  function renderSubTabs() {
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
        state.subTab = btn.dataset.tab;
        state.heroIdx = 0;
        renderSubTabs();
        renderCurrentView();
      });
    });
  }

  function switchModule(mod, tab = null) {
    state.module = mod;
    const tabs = MODULE_TABS[mod] || [];
    state.subTab = tab || (tabs[0] ? tabs[0].id : "");
    state.searchQuery = "";
    $("#searchInput").value = "";
    $("#searchClearBtn").classList.add("hidden");
    state.heroIdx = 0;
    $$(".dockBtn").forEach((b) => b.classList.toggle("active", b.dataset.module === mod));
    renderSubTabs();
    renderCurrentView();
  }

  // ---------- Card Builders ----------
  function buildMediaCard(item, opts = {}) {
    const badge = getBadgeInfo(item);
    const poster = safeUrl(item.poster);
    const cls = opts.compact ? "mediaCard compact focusable" : opts.square ? "mediaCard square focusable" : "mediaCard focusable";
    const srcTag = item.srcLabel || item.src || (item.badge || "");
    const btn = document.createElement("button");
    btn.className = cls;
    btn.type = "button";
    btn.innerHTML = `
      <div class="cardFallback">${esc((item.title || "E").slice(0, 18))}</div>
      ${poster ? `<img class="poster" src="${esc(poster)}" alt="" loading="lazy" onerror="this.remove()">` : ""}
      <div class="cardTopBadges">
        ${srcTag ? `<span class="badgeTag source">${esc(srcTag)}</span>` : `<span></span>`}
        ${badge ? `<span class="badgeTag ${badge.cls}">${esc(badge.label)}</span>` : ""}
      </div>
      <div class="cardFooter">
        <div class="cardText">
          <div class="cardTitle">${esc(item.title || "Sin título")}</div>
          <div class="cardSub">${esc(item.artist || item.meta || item.year || item.sub || item.type || "")}</div>
          ${badge && badge.pct > 0 ? `<div class="miniProg ${badge.cls}"><div style="width:${badge.pct}%"></div></div>` : ""}
        </div>
        <div class="playDot">▶</div>
      </div>
    `;
    btn.addEventListener("click", () => opts.onClick ? opts.onClick(item) : openMediaItem(item));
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

  async function renderHomeOrTv() {
    if (state.searchQuery) {
      await renderGlobalSearch(state.searchQuery);
      return;
    }
    if (state.module === "tv" && state.subTab === "sources") {
      await renderSourcesView();
      return;
    }
    const tab = state.subTab || "home";
    renderLoading(`Cargando ${tab}...`);
    try {
      const data = await loadHubTab(tab);
      const area = $("#contentArea");
      area.innerHTML = "";
      const heroList = Array.isArray(data.hero) ? data.hero : [];
      const shelves = Array.isArray(data.shelves) ? data.shelves : [];
      state.heroItems = heroList.length ? heroList : ((shelves[0] && shelves[0].items) || []);
      if (state.heroIdx >= state.heroItems.length) state.heroIdx = 0;

      if (state.module === "home" && tab === "home") {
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
            ${it.poster ? `<img class="bgArt" src="${esc(it.poster)}" alt="" onerror="this.remove()">` : ""}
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
              <img class="cwThumb" src="${esc(h.poster || "assets/bg_obsidian.jpg")}" alt="" onerror="this.src='assets/bg_obsidian.jpg'">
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
        // Dedicated Hero + Full Shelves View
        if (state.heroItems.length) area.appendChild(buildHeroBanner());
        shelves.forEach((sh) => {
          if (!sh.items || !sh.items.length) return;
          const sec = document.createElement("section");
          sec.className = "shelfSection";
          sec.innerHTML = `<div class="shelfHeader"><h2>${esc(sh.title || "")}</h2><span>${sh.items.length} títulos</span></div>`;
          const mg = document.createElement("div");
          mg.className = "mediaGrid";
          sh.items.forEach((it) => mg.appendChild(buildMediaCard(it)));
          sec.appendChild(mg);
          area.appendChild(sec);
        });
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
      ${it.poster ? `<img class="heroBg" src="${esc(it.poster)}" alt="" onerror="this.remove()">` : ""}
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
      if (old) old.replaceWith(buildHeroBanner());
    });
    hero.querySelector("#heroNext").addEventListener("click", () => {
      if (!state.heroItems.length) return;
      state.heroIdx = (state.heroIdx + 1) % state.heroItems.length;
      const old = $(".heroBanner");
      if (old) old.replaceWith(buildHeroBanner());
    });
    return hero;
  }

  async function renderSourcesView() {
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
    renderLoading(`Explorando ${srcObj.name}...`);
    try {
      const data = await apiJson(`/api/browse?src=${encodeURIComponent(srcObj.id)}&cat=&page=1`);
      const area = $("#contentArea");
      area.innerHTML = `<div class="shelfHeader"><h2>${esc(srcObj.name)}</h2><button class="pillBtn sm focusable" id="backSrc">← Fuentes</button></div>`;
      area.querySelector("#backSrc").addEventListener("click", () => renderSourcesView());
      const grid = document.createElement("div");
      grid.className = "mediaGrid";
      (data.items || []).forEach((it) => grid.appendChild(buildMediaCard(it)));
      area.appendChild(grid);
    } catch (err) {
      renderError(err.message);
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
      const items = data.items || [];
      const area = $("#contentArea");
      area.innerHTML = `<div class="shelfHeader"><h2>Resultados para "${esc(query)}"</h2><span>${items.length} encontrados</span></div>`;
      if (!items.length) {
        area.innerHTML += `<div class="emptyState">Sin resultados. Prueba con otro término.</div>`;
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
    openDetailModal(item, []);
  }

  async function resolveAndPlay(item, epList = [], epIdx = -1) {
    stopAllMediaExcept("video");
    showToast("Resolviendo stream...", 4000);
    try {
      const res = await fetchJsonDirect(item.resolveUrl, { timeout: 18000 });
      if (!res || res.ok === false) {
        throw new Error((res && res.error) || "No se pudo resolver el enlace");
      }
      const qList = [];
      if (Array.isArray(res.alts)) {
        res.alts.forEach((a) => {
          if (a && a.url) qList.push({ url: a.url, q: a.q || "HD" });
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
    openDetailModal(item, null);
    try {
      const data = await apiJson(`/api/series?src=${encodeURIComponent(item.src)}&id=${encodeURIComponent(item.id)}`);
      const eps = data.episodes || [];
      const merged = Object.assign({}, item, {
        desc: data.desc || item.desc || "",
        poster: data.poster || item.poster || ""
      });
      openDetailModal(merged, eps);
    } catch (err) {
      $("#detailPanel").innerHTML += `<p style="color:var(--accent-red);margin-top:12px;">Error cargando episodios: ${esc(err.message)}</p>`;
    }
  }

  function openDetailModal(item, episodes) {
    const modal = $("#detailModal");
    const panel = $("#detailPanel");
    const bi = getBadgeInfo(item);
    const fav = isFavorite(item);
    panel.innerHTML = `
      <div class="detailHero">
        <img class="detailPoster" src="${esc(item.poster || "assets/bg_obsidian.jpg")}" alt="" onerror="this.src='assets/bg_obsidian.jpg'">
        <div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            ${item.srcLabel || item.src ? `<span class="badgeTag source">${esc(item.srcLabel || item.src)}</span>` : ""}
            ${item.year ? `<span class="badgeTag">${esc(item.year)}</span>` : ""}
            ${bi ? `<span class="badgeTag ${bi.cls}">${esc(bi.label)}</span>` : ""}
          </div>
          <h2 style="margin:4px 0 10px;font-size:28px;">${esc(item.title || "")}</h2>
          <p style="color:var(--text-muted);font-size:14px;line-height:1.5;margin:0 0 18px;">${esc(item.desc || "Sin sinopsis disponible.")}</p>
          <div style="display:flex;flex-wrap:wrap;gap:10px;">
            ${episodes && episodes.length ? `<button class="pillBtn primary focusable" id="dmPlayFirst">▶ Reproducir Ep. 1</button>` : item.resolveUrl || item.playUrl ? `<button class="pillBtn primary focusable" id="dmPlayFirst">▶ ${bi && bi.cls === "watching" ? "Reanudar" : "Reproducir"}</button>` : ""}
            <button class="pillBtn focusable" id="dmFavBtn">${fav ? "✓ En Mi Lista" : "+ Mi Lista"}</button>
            <button class="pillBtn focusable" id="dmWatchBtn">${bi && bi.cls === "watched" ? "Marcar Viendo" : "Marcar Visto"}</button>
            <button class="pillBtn focusable" id="dmCloseBtn">Cerrar</button>
          </div>
        </div>
      </div>
      <div id="dmEpWrap"></div>
    `;
    modal.classList.remove("hidden");

    panel.querySelector("#dmCloseBtn").addEventListener("click", () => closeModal("#detailModal"));
    panel.querySelector("#dmFavBtn").addEventListener("click", (e) => {
      toggleFavorite(item);
      e.currentTarget.textContent = isFavorite(item) ? "✓ En Mi Lista" : "+ Mi Lista";
    });
    panel.querySelector("#dmWatchBtn").addEventListener("click", (e) => {
      toggleWatched(item);
      const nb = getBadgeInfo(item);
      e.currentTarget.textContent = nb && nb.cls === "watched" ? "Marcar Viendo" : "Marcar Visto";
    });

    const epWrap = panel.querySelector("#dmEpWrap");
    if (episodes === null) {
      epWrap.innerHTML = `<div class="loadingState" style="min-height:120px;"><div class="spinner"></div><span>Cargando episodios...</span></div>`;
    } else if (Array.isArray(episodes) && episodes.length) {
      const list = document.createElement("div");
      list.className = "epList";
      episodes.forEach((ep, idx) => {
        const epItem = Object.assign({}, item, ep, {
          title: item.title,
          epTitle: ep.title || `Episodio ${idx + 1}`,
          type: "episode"
        });
        const ebi = getBadgeInfo(epItem);
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "epBtn focusable";
        btn.innerHTML = `<strong>${esc(ep.title || `Episodio ${idx + 1}`)}</strong><small>${ebi ? ebi.label : (ep.season ? `T${ep.season}` : "Reproducir")}</small>`;
        btn.addEventListener("click", () => {
          closeModal("#detailModal");
          resolveAndPlay(epItem, episodes.map((e, i) => Object.assign({}, item, e, { title: item.title, epTitle: e.title || `Ep ${i + 1}`, type: "episode" })), idx);
        });
        list.appendChild(btn);
      });
      epWrap.innerHTML = `<h3 style="margin:22px 0 10px;">Episodios (${episodes.length})</h3>`;
      epWrap.appendChild(list);
      const playFirst = panel.querySelector("#dmPlayFirst");
      if (playFirst) {
        playFirst.addEventListener("click", () => {
          closeModal("#detailModal");
          const first = list.querySelector(".epBtn");
          if (first) first.click();
        });
      }
    } else {
      const pf = panel.querySelector("#dmPlayFirst");
      if (pf) {
        pf.addEventListener("click", () => {
          closeModal("#detailModal");
          if (item.playUrl) openVideoPlayer(item, [{ url: item.playUrl, q: "AUTO" }], item.subs || []);
          else if (item.resolveUrl) resolveAndPlay(item);
        });
      }
    }
    const focusTarget = panel.querySelector(".focusable");
    if (focusTarget) focusTarget.focus();
  }

  function closeModal(sel) {
    $(sel).classList.add("hidden");
  }

  // ---------- EclipseLive (IPTV) ----------
  function renderLiveView() {
    const area = $("#contentArea");
    if (!state.iptvCatalog.length) {
      area.innerHTML = `<div class="emptyState"><strong>Sin catálogo IPTV local</strong><span>Coloca <code>targets/web-modern/data/iptv-catalog.local.js</code> para ver los canales en vivo.</span></div>`;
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
        renderLiveView();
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

    chCol.innerHTML = `<div class="shelfHeader"><h2>${esc(heading)}</h2><span>${channels.length} canales</span></div>`;
    const grid = document.createElement("div");
    grid.className = "channelGrid";
    channels.slice(0, 240).forEach((ch, idx) => {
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
      btn.addEventListener("click", () => openLiveChannel(channels, idx));
      grid.appendChild(btn);
    });
    chCol.appendChild(grid);
    layout.appendChild(chCol);

    area.innerHTML = "";
    area.appendChild(layout);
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
  async function renderMusicView() {
    if (state.searchQuery) {
      await renderMusicSearch(state.searchQuery);
      return;
    }
    const tab = state.subTab || "home";
    renderLoading(`Cargando EclipseMusic (${tab})...`);
    try {
      const data = await apiJson(`/music/hub?tab=${encodeURIComponent(tab)}`);
      const area = $("#contentArea");
      area.innerHTML = "";
      const shelves = data.shelves || [];
      if (Array.isArray(data.hero) && data.hero.length) {
        const h = data.hero[0];
        const banner = document.createElement("div");
        banner.className = "heroBanner";
        banner.style.height = "230px";
        banner.style.marginBottom = "18px";
        banner.innerHTML = `
          ${h.poster ? `<img class="heroBg" src="${esc(h.poster)}" alt="" onerror="this.remove()">` : ""}
          <div class="heroContent">
            <div class="heroTop"><span class="badgeTag source">${esc(h.srcLabel || "ECLIPSEMUSIC")}</span></div>
            <div>
              <h1 class="heroTitle" style="font-size:30px;">${esc(h.title || "EclipseMusic")}</h1>
              <p class="heroDesc">${esc(h.artist || h.meta || "")}</p>
            </div>
            <div class="heroActions">
              <button class="pillBtn primary focusable" id="musHeroPlay">▶ Reproducir</button>
            </div>
          </div>
        `;
        banner.querySelector("#musHeroPlay").addEventListener("click", () => playMusicItem(h, data.hero, 0));
        area.appendChild(banner);
      }
      shelves.forEach((sh) => {
        const items = sh.items || [];
        if (!items.length) return;
        const sec = document.createElement("section");
        sec.className = "shelfSection";
        sec.innerHTML = `<div class="shelfHeader"><h2>${esc(sh.title || "")}</h2><span>${items.length}</span></div>`;
        const grid = document.createElement("div");
        grid.className = "mediaGrid";
        items.forEach((it, idx) => {
          grid.appendChild(buildMediaCard(it, {
            square: true,
            onClick: () => it.type === "playlist" ? openPlaylist(it) : playMusicItem(it, items, idx)
          }));
        });
        sec.appendChild(grid);
        area.appendChild(sec);
      });
    } catch (err) {
      renderError(err.message);
    }
  }

  async function renderMusicSearch(q) {
    renderLoading(`Buscando música "${q}"...`);
    try {
      const data = await apiJson(`/music/search?q=${encodeURIComponent(q)}`);
      const items = data.items || [];
      const area = $("#contentArea");
      area.innerHTML = `<div class="shelfHeader"><h2>Música: "${esc(q)}"</h2><span>${items.length}</span></div>`;
      const grid = document.createElement("div");
      grid.className = "mediaGrid";
      items.forEach((it, idx) => grid.appendChild(buildMediaCard(it, {
        square: true,
        onClick: () => playMusicItem(it, items, idx)
      })));
      area.appendChild(grid);
    } catch (err) {
      renderError(err.message);
    }
  }

  async function openPlaylist(pl) {
    showToast("Cargando playlist...");
    try {
      const data = await apiJson(`/music/playlist?src=${encodeURIComponent(pl.src || "")}&id=${encodeURIComponent(pl.id || "")}`);
      const tracks = data.items || data.tracks || [];
      if (!tracks.length) throw new Error("Playlist vacía");
      playMusicItem(tracks[0], tracks, 0);
    } catch (err) {
      showToast("Error: " + err.message);
    }
  }

  function stopMusicPlayback(hideBar = true) {
    state.musicReqSeq++;
    const audio = $("#audioEl");
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      try { audio.load(); } catch { /* ignore */ }
    }
    state.musicTrack = null;
    if (hideBar) {
      $("#miniMusic").classList.add("hidden");
      $("#contentArea").classList.remove("withMiniMusic");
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
    state.musicOpen = true;
    updateClocks();
    $("#musicOverlay").classList.remove("hidden");
    syncMusicUi();
    $("#msPlayBtn").focus();
  }

  function closeMusicOverlay() {
    closeMusicDrawer();
    state.musicOpen = false;
    $("#musicOverlay").classList.add("hidden");
  }

  function openMusicDrawer() {
    const d = $("#musicQueueDrawer");
    const list = state.musicQueue || [];
    d.innerHTML = `<div class="drawerHead"><h3>Cola (${list.length})</h3><button class="pillBtn sm focusable" id="mqClose" type="button">Cerrar</button></div>`;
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
    if (active) active.focus();
  }

  function closeMusicDrawer() {
    state.musicDrawerOpen = false;
    const d = $("#musicQueueDrawer");
    if (d) d.classList.add("hidden");
  }

  async function playMusicItem(item, list = [], idx = 0, openStage = false) {
    if (!item) return;
    // Mutual exclusion: starting music closes active video/live/arcade
    stopAllMediaExcept("music");
    const reqSeq = ++state.musicReqSeq;
    state.musicQueue = list.length ? list.filter((x) => x.type !== "playlist") : [item];
    state.musicIdx = idx >= 0 && idx < state.musicQueue.length
      ? idx
      : Math.max(0, state.musicQueue.findIndex((x) => x.id === item.id && x.title === item.title));
    let url = item.playUrl || "";
    if (!url && item.resolveUrl) {
      showToast("Cargando audio...");
      try {
        const res = await fetchJsonDirect(item.resolveUrl);
        if (reqSeq !== state.musicReqSeq) return;
        url = res.playUrl || res.url || "";
      } catch (err) {
        if (reqSeq !== state.musicReqSeq) return;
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
    const audio = $("#audioEl");
    audio.src = url;
    audio.play().catch(() => showToast("Toca Play para iniciar audio"));
    const poster = item.poster || "assets/bg_obsidian.jpg";
    $("#mmPoster").src = poster;
    $("#mmTitle").textContent = item.title || "Sin título";
    $("#mmArtist").textContent = item.artist || item.srcLabel || "EclipseMusic";
    $("#msPoster").src = poster;
    $("#msTitle").textContent = item.title || "Sin título";
    $("#msArtist").textContent = item.artist || item.srcLabel || "EclipseMusic";
    $("#msSourceBadge").textContent = item.srcLabel || "ECLIPSEMUSIC";
    $("#musicBackdrop").style.backgroundImage = `url("${poster}")`;
    $("#miniMusic").classList.remove("hidden");
    $("#contentArea").classList.add("withMiniMusic");
    syncMusicUi();
    if (openStage) openMusicOverlay();
  }

  async function openLyricsModal() {
    if (!state.musicTrack) return;
    const modal = $("#lyricsModal");
    const panel = $("#lyricsPanel");
    panel.innerHTML = `<div class="shelfHeader"><h2>${esc(state.musicTrack.title)}</h2><button class="pillBtn sm focusable" id="lyrClose">Cerrar</button></div><div class="loadingState" style="min-height:140px;"><div class="spinner"></div><span>Buscando letra...</span></div>`;
    modal.classList.remove("hidden");
    panel.querySelector("#lyrClose").addEventListener("click", () => closeModal("#lyricsModal"));
    try {
      const q = `/music/lyrics?t=${encodeURIComponent(state.musicTrack.rawTitle || state.musicTrack.title || "")}&a=${encodeURIComponent(state.musicTrack.artist || "")}`;
      const data = await apiJson(q);
      panel.innerHTML = `<div class="shelfHeader"><h2>${esc(state.musicTrack.title)}</h2><button class="pillBtn sm focusable" id="lyrClose">Cerrar</button></div><div>${esc(data.lyrics || data.text || "Sin letra disponible.")}</div>`;
      panel.querySelector("#lyrClose").addEventListener("click", () => closeModal("#lyricsModal"));
    } catch (err) {
      panel.innerHTML = `<div class="shelfHeader"><h2>${esc(state.musicTrack.title)}</h2><button class="pillBtn sm focusable" id="lyrClose">Cerrar</button></div><div>${esc(err.message)}</div>`;
      panel.querySelector("#lyrClose").addEventListener("click", () => closeModal("#lyricsModal"));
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
      const data = await apiJson(`/gamer/hub?v=2&tab=${encodeURIComponent(tab)}`);
      const area = $("#contentArea");
      area.innerHTML = "";
      (data.shelves || []).forEach((sh) => {
        const items = sh.items || [];
        if (!items.length) return;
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
    } catch (err) {
      renderError(err.message);
    }
  }

  async function renderArcadeSearch(q) {
    renderLoading(`Buscando juegos "${q}"...`);
    try {
      const data = await apiJson(`/gamer/search?q=${encodeURIComponent(q)}`);
      const items = data.items || data.results || [];
      const area = $("#contentArea");
      area.innerHTML = `<div class="shelfHeader"><h2>Arcade: "${esc(q)}"</h2><span>${items.length}</span></div>`;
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

  function openArcadeGame(g) {
    const url = g.playUrl || g.url || "";
    if (!url) {
      showToast("Este juego no tiene URL ejecutable aún.");
      return;
    }
    stopAllMediaExcept("arcade");
    state.arcadeOpen = true;
    $("#arcadeTitle").textContent = g.title || "EclipseArcade";
    $("#arcadeExternalLink").href = url;
    $("#arcadeFrame").src = url;
    $("#arcadeOverlay").classList.remove("hidden");
    $("#arcadeCloseBtn").focus();
  }

  function closeArcade() {
    state.arcadeOpen = false;
    $("#arcadeFrame").src = "about:blank";
    $("#arcadeOverlay").classList.add("hidden");
  }

  // ---------- Library & Settings ----------
  function renderLibraryView() {
    const area = $("#contentArea");
    const isFav = state.subTab === "favorites";
    const items = isFav ? state.store.favorites : state.store.history;
    area.innerHTML = `<div class="shelfHeader"><h2>${isFav ? "Favoritos" : "Historial (sin duplicados)"}</h2><span>${items.length}</span></div>`;
    if (!items.length) {
      area.innerHTML += `<div class="emptyState">${isFav ? "Tu lista de favoritos está vacía." : "Aún no hay títulos vistos."}</div>`;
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

  function renderSettingsView() {
    const area = $("#contentArea");
    const hlsOk = Boolean(window.Hls && window.Hls.isSupported());
    area.innerHTML = `
      <div class="settingsGrid">
        <div class="glassBox">
          <div class="boxHead"><h3>Perfil y Sincronización</h3><span>${esc(state.syncStatus)}</span></div>
          <div class="kvRow"><span>Modo de perfil</span><strong>${esc(state.profileMode.toUpperCase())}</strong></div>
          <div class="kvRow"><span>ID de dispositivo</span><strong>${esc(state.deviceId)}</strong></div>
          <div class="kvRow"><span>IP detectada (KV)</span><strong>${esc(state.profileIp || "—")}</strong></div>
          <div class="kvRow"><span>Historial / Favoritos</span><strong>${state.store.history.length} / ${state.store.favorites.length}</strong></div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:16px;">
            <button class="pillBtn sm focusable" id="stCycleMode">Cambiar Modo</button>
            <button class="pillBtn primary sm focusable" id="stSyncNow">Sincronizar Nube</button>
            <button class="pillBtn sm danger focusable" id="stClearHist">Limpiar Historial</button>
          </div>
        </div>
        <div class="glassBox">
          <div class="boxHead"><h3>Diagnóstico del Dispositivo</h3><span>${esc(CFG.target)}</span></div>
          <div class="kvRow"><span>Versión</span><strong>${esc(CFG.version)}</strong></div>
          <div class="kvRow"><span>Resolución viewport</span><strong>${window.innerWidth}×${window.innerHeight}</strong></div>
          <div class="kvRow"><span>HLS.js (MSE)</span><strong>${hlsOk ? "Disponible" : "Fallback nativo"}</strong></div>
          <div class="kvRow"><span>Backend configurado</span><strong>${isConfigured() ? "Activo" : "Falta config.local.js"}</strong></div>
          <div class="kvRow"><span>Catálogo IPTV</span><strong>${state.iptvCatalog.reduce((a, c) => a + (c.channels?.length || 0), 0)} canales</strong></div>
          <div class="kvRow"><span>User-Agent</span><strong style="max-width:58%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(navigator.userAgent)}</strong></div>
        </div>
      </div>
    `;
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
      pushProfileCloud();
      renderSettingsView();
    });
    area.querySelector("#stClearHist").addEventListener("click", () => {
      state.store.history = [];
      saveLocalStore();
      pushProfileCloud();
      renderSettingsView();
      showToast("Historial borrado");
    });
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
    resolveAndPlay(state.playerEps[nextIdx], state.playerEps, nextIdx);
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

  function openPlayerDrawer(mode) {
    const d = $("#playerDrawer");
    const video = $("#videoEl");
    state.playerDrawerMode = mode;
    state.playerDrawerOpen = true;
    clearTimeout(state.hudTimer);

    if (mode === "guide") {
      const list = state.playerLiveList || [];
      d.innerHTML = `<div class="drawerHead"><h3>Guía de canales (${list.length})</h3><button class="pillBtn sm focusable" id="drClose" type="button">Cerrar</button></div>`;
      list.slice(0, 120).forEach((ch, idx) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `drawerItem focusable ${idx === state.playerLiveIdx ? "active" : ""}`;
        b.innerHTML = `<span>${idx + 1}. ${esc(ch.name)}</span><small style="opacity:.65">LIVE</small>`;
        b.addEventListener("click", () => {
          closePlayerDrawer();
          openLiveChannel(list, idx);
        });
        d.appendChild(b);
      });
    } else if (mode === "episodes") {
      const eps = state.playerEps || [];
      d.innerHTML = `<div class="drawerHead"><h3>Episodios (${eps.length})</h3><button class="pillBtn sm focusable" id="drClose" type="button">Cerrar</button></div>`;
      eps.forEach((ep, idx) => {
        const bi = getBadgeInfo(ep);
        const b = document.createElement("button");
        b.type = "button";
        b.className = `drawerItem focusable ${idx === state.playerEpIdx ? "active" : ""}`;
        b.innerHTML = `<span>${esc(ep.epTitle || ep.title || `Ep ${idx + 1}`)}</span><small style="opacity:.7">${bi ? esc(bi.label) : ""}</small>`;
        b.addEventListener("click", () => {
          closePlayerDrawer();
          resolveAndPlay(ep, eps, idx);
        });
        d.appendChild(b);
      });
    } else {
      d.innerHTML = `<div class="drawerHead"><h3>Audio, Subtítulos y Video</h3><button class="pillBtn sm focusable" id="drClose" type="button">Cerrar</button></div>`;
      // Mute / Audio
      const muteBtn = document.createElement("button");
      muteBtn.type = "button";
      muteBtn.className = `drawerItem focusable ${video.muted ? "active" : ""}`;
      muteBtn.innerHTML = `<span>Sonido</span><strong>${video.muted ? "Silenciado" : "Activo"}</strong>`;
      muteBtn.addEventListener("click", () => {
        video.muted = !video.muted;
        openPlayerDrawer("settings");
      });
      d.appendChild(muteBtn);

      // Quality / Mirror sources
      if (state.playerQueue.length > 1) {
        d.insertAdjacentHTML("beforeend", `<div class="drawerSectionTitle">Fuente / Calidad</div>`);
        state.playerQueue.forEach((q, i) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = `drawerItem focusable ${i === state.playerQIdx ? "active" : ""}`;
          b.innerHTML = `<span>${esc(q.q || `Opción ${i + 1}`)}</span><span>${i === state.playerQIdx ? "✓" : ""}</span>`;
          b.addEventListener("click", () => {
            state.playerQIdx = i;
            loadVideoSource(q.url, state.playerItem.videoType);
            openPlayerDrawer("settings");
          });
          d.appendChild(b);
        });
      }

      // HLS Audio tracks (dual audio)
      if (state.hls && Array.isArray(state.hls.audioTracks) && state.hls.audioTracks.length > 1) {
        d.insertAdjacentHTML("beforeend", `<div class="drawerSectionTitle">Pista de Audio</div>`);
        state.hls.audioTracks.forEach((tr, i) => {
          const active = state.hls.audioTrack === i;
          const b = document.createElement("button");
          b.type = "button";
          b.className = `drawerItem focusable ${active ? "active" : ""}`;
          b.innerHTML = `<span>${esc(tr.name || tr.lang || `Audio ${i + 1}`)}</span><span>${active ? "✓" : ""}</span>`;
          b.addEventListener("click", () => {
            state.hls.audioTrack = i;
            openPlayerDrawer("settings");
          });
          d.appendChild(b);
        });
      }

      // Subtitles
      const tracks = Array.from(video.textTracks || []);
      if (tracks.length) {
        d.insertAdjacentHTML("beforeend", `<div class="drawerSectionTitle">Subtítulos</div>`);
        const off = document.createElement("button");
        off.type = "button";
        off.className = `drawerItem focusable ${state.playerSubIdx === -1 ? "active" : ""}`;
        off.innerHTML = `<span>Desactivados</span><span>${state.playerSubIdx === -1 ? "✓" : ""}</span>`;
        off.addEventListener("click", () => {
          state.playerSubIdx = -1;
          tracks.forEach((t) => { t.mode = "disabled"; });
          openPlayerDrawer("settings");
        });
        d.appendChild(off);
        tracks.forEach((t, i) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = `drawerItem focusable ${state.playerSubIdx === i ? "active" : ""}`;
          b.innerHTML = `<span>${esc(t.label || t.language || `Sub ${i + 1}`)}</span><span>${state.playerSubIdx === i ? "✓" : ""}</span>`;
          b.addEventListener("click", () => {
            state.playerSubIdx = i;
            tracks.forEach((tt, j) => { tt.mode = j === i ? "showing" : "disabled"; });
            openPlayerDrawer("settings");
          });
          d.appendChild(b);
        });
      }

      // Playback Speed (VOD)
      if (!state.playerIsLive) {
        d.insertAdjacentHTML("beforeend", `<div class="drawerSectionTitle">Velocidad</div>`);
        [0.75, 1, 1.25, 1.5].forEach((spd) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = `drawerItem focusable ${state.playerSpeed === spd ? "active" : ""}`;
          b.innerHTML = `<span>${spd}x</span><span>${state.playerSpeed === spd ? "✓" : ""}</span>`;
          b.addEventListener("click", () => {
            state.playerSpeed = spd;
            video.playbackRate = spd;
            openPlayerDrawer("settings");
          });
          d.appendChild(b);
        });
      }
    }

    const closeBtn = d.querySelector("#drClose");
    if (closeBtn) closeBtn.addEventListener("click", closePlayerDrawer);
    d.classList.remove("hidden");
    const first = d.querySelector(".drawerItem.active") || d.querySelector(".focusable");
    if (first) first.focus();
  }

  function closePlayerDrawer() {
    state.playerDrawerOpen = false;
    $("#playerDrawer").classList.add("hidden");
    if (state.playerOpen) bumpHud();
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
    state.playerOpen = true;
    state.playerItem = item;
    state.playerQueue = queue;
    state.playerQIdx = 0;
    state.playerSubs = subs || [];
    state.playerSubIdx = -1;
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
      : "OK: Pausa · Izq/Der: ±10s · Arr/Aba: controles · Atrás: ocultar / salir";
    updatePlayerWatchedBtn();
    updateClocks();

    $$("track", video).forEach((t) => t.remove());
    state.playerSubs.forEach((s, i) => {
      if (!s.url) return;
      const tr = document.createElement("track");
      tr.kind = "subtitles";
      tr.label = s.label || `Sub ${i + 1}`;
      tr.src = s.url;
      video.appendChild(tr);
    });

    loadVideoSource(queue[0].url, item.videoType);
    showPlayerHud(state.playerIsLive ? "plGuideBtn" : "plPlayBtn");
  }

  function loadVideoSource(url, videoType) {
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
    clearTimeout(state.hudTimer);
    $("#playerOverlay").classList.add("hidden");
    $("#liveZapBanner").classList.add("hidden");
    showPlayerStatus("");
    if (!silent && (state.module === "home" || state.module === "library")) renderCurrentView();
  }

  // ---------- Wire Global Events ----------
  function wireEvents() {
    $$(".dockBtn").forEach((btn) => {
      btn.addEventListener("click", () => switchModule(btn.dataset.module));
    });
    $("#profilePill").addEventListener("click", () => switchModule("settings"));

    $("#searchForm").addEventListener("submit", (e) => {
      e.preventDefault();
      state.searchQuery = $("#searchInput").value.trim();
      $("#searchClearBtn").classList.toggle("hidden", !state.searchQuery);
      renderCurrentView();
    });
    $("#searchClearBtn").addEventListener("click", () => {
      state.searchQuery = "";
      state.iptvFilter = "";
      $("#searchInput").value = "";
      $("#searchClearBtn").classList.add("hidden");
      renderCurrentView();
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
        pushProfileCloud();
        if (hasNextEp()) {
          showNextEpBanner();
        } else {
          showToast("Episodio marcado como VISTO");
        }
      }
    });

    $("#playerCloseBtn").addEventListener("click", () => closePlayer());
    $("#playerDrawerBtnTop").addEventListener("click", () => openPlayerDrawer("guide"));
    $("#plPlayBtn").addEventListener("click", () => toggleVideoPlay(true));
    $("#plBackBtn").addEventListener("click", () => { seekVideoBy(-10, true); bumpHud(); });
    $("#plFwdBtn").addEventListener("click", () => { seekVideoBy(10, true); bumpHud(); });
    $("#plPrevBtn").addEventListener("click", () => {
      if (state.playerIsLive) zapLive(-1);
      else if (state.playerEpIdx > 0) resolveAndPlay(state.playerEps[state.playerEpIdx - 1], state.playerEps, state.playerEpIdx - 1);
    });
    $("#plNextBtn").addEventListener("click", () => {
      if (state.playerIsLive) zapLive(1);
      else if (hasNextEp()) playNextEpisode();
    });
    $("#plGuideBtn").addEventListener("click", () => openPlayerDrawer("guide"));
    $("#plEpsBtn").addEventListener("click", () => openPlayerDrawer("episodes"));
    $("#plSettingsBtn").addEventListener("click", () => openPlayerDrawer("settings"));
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
    $("#arcadeCloseBtn").addEventListener("click", closeArcade);
    $("#arcadeReloadBtn").addEventListener("click", () => {
      const f = $("#arcadeFrame");
      if (f && f.src && f.src !== "about:blank") {
        const u = f.src;
        f.src = "about:blank";
        setTimeout(() => { f.src = u; }, 80);
      }
    });

    // Mini & Fullscreen EclipseMusic events
    const audio = $("#audioEl");
    audio.addEventListener("play", syncMusicUi);
    audio.addEventListener("pause", syncMusicUi);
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
    $("#mmLyrics").addEventListener("click", openLyricsModal);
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
    $("#msLyricsBtn").addEventListener("click", openLyricsModal);
    $("#msQueueBtn").addEventListener("click", openMusicDrawer);
    $("#msMuteBtn").addEventListener("click", () => { audio.muted = !audio.muted; syncMusicUi(); });
    $("#msSeek").addEventListener("input", (e) => {
      if (audio.duration > 0) audio.currentTime = (Number(e.target.value) / 100) * audio.duration;
    });

    // Periodic clock update
    updateClocks();
    setInterval(updateClocks, 20000);

    // Close modals clicking backdrop
    ["#detailModal", "#lyricsModal"].forEach((sel) => {
      $(sel).addEventListener("click", (e) => {
        if (e.target === $(sel)) closeModal(sel);
      });
    });
  }

  // ---------- Boot ----------
  function init() {
    ensureDeviceId();
    loadLocalStore();
    updateProfileHeader();
    syncMusicUi();
    wireEvents();
    renderSubTabs();
    renderCurrentView();
    pullProfileCloud();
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
