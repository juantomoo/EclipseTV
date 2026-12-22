// Plantilla publica de configuracion — NO subir claves reales a Git.
// Copia este archivo como config.local.js (ignorado en .gitignore).
window.ECLIPSE_CONFIG = {
  appName: "EclipseTV",
  version: "0.3.4-web",
  target: "web-modern",
  authUrl: "https://eclipsetv.pages.dev/api/auth/login",
  hubUrl: "https://your-eclipse-hub.example.workers.dev",
  iptvRelayUrl: "https://your-eclipse-iptv-relay.example.workers.dev",
  accessKey: "change-me",
  useHttpsUpgrade: false,
  profileModeDefault: "auto",
  enableRemoteLogs: true,
  hlsCdnUrl: "https://cdn.jsdelivr.net/npm/hls.js@1.5.18/dist/hls.min.js"
};
