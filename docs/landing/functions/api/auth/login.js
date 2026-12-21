// Cloudflare Pages Function: /api/auth/login
// Reenvía el login por correo cifrado al Worker configurado en el secreto AUTH_GATEWAY_URL.
// No expone URLs de Workers, claves ni correos en el repositorio ni en el APK público.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export async function onRequestOptions() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const gateway = String(env.AUTH_GATEWAY_URL || "").trim();
  if (!gateway) {
    return new Response(
      JSON.stringify({ ok: false, error: "Gateway de autenticación no configurado." }),
      { status: 503, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } }
    );
  }
  try {
    const body = await request.text();
    const clientIp = request.headers.get("CF-Connecting-IP") || "";
    const resp = await fetch(gateway, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(clientIp ? { "X-Forwarded-For": clientIp } : {}),
      },
      body,
    });
    const text = await resp.text();
    return new Response(text, {
      status: resp.status,
      headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, error: (err && err.message) || "Error de conexión" }),
      { status: 502, headers: { ...CORS, "Content-Type": "application/json; charset=utf-8" } }
    );
  }
}
