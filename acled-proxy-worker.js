/**
 * Cloudflare Worker — ACLED Proxy for whorunsthis.world
 *
 * Deploy instructions:
 * 1. Go to https://dash.cloudflare.com → Workers & Pages → Create Worker
 * 2. Paste this entire file into the editor
 * 3. Click "Save and Deploy"
 * 4. Copy the worker URL (e.g. acled-proxy.whorunsthis.workers.dev)
 * 5. Paste it into newsmap_2.jsx as ACLED_PROXY
 *
 * Routes handled:
 *   POST /auth  { email, password } → { token, expires_in }
 *   GET  /data?<acled params>       → ACLED JSON response
 */

const ALLOWED_ORIGIN = "https://whorunsthis.world";
const ACLED_API_BASE = "https://acleddata.com";

const CORS = {
  "Access-Control-Allow-Origin":  ALLOWED_ORIGIN,
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

export default {
  async fetch(request) {
    const url = new URL(request.url);

    // Handle CORS preflight
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }

    // ── POST /auth — exchange email+password for ACLED Bearer token ────────────
    if (request.method === "POST" && url.pathname === "/auth") {
      let body;
      try { body = await request.json(); } 
      catch { return err(400, "Invalid JSON body"); }

      const { email, password } = body;
      if (!email || !password) return err(400, "email and password required");

      const tokenRes = await fetch(`${ACLED_API_BASE}/oauth/token`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          username:   email,
          password:   password,
          grant_type: "password",
          client_id:  "acled",
        }),
      });

      if (!tokenRes.ok) {
        const text = await tokenRes.text();
        return err(401, `ACLED auth failed (${tokenRes.status}): ${text.slice(0, 200)}`);
      }

      const tokenData = await tokenRes.json();
      return json({ token: tokenData.access_token, expires_in: tokenData.expires_in }, 200);
    }

    // ── GET /data?<params> — proxy ACLED data request ──────────────────────────
    if (request.method === "GET" && url.pathname === "/data") {
      const auth = request.headers.get("Authorization");
      if (!auth?.startsWith("Bearer ")) return err(401, "Authorization header required");

      // Forward query params to ACLED, always request JSON
      const acledUrl = `${ACLED_API_BASE}/api/acled/read?_format=json&${url.searchParams.toString()}`;

      const dataRes = await fetch(acledUrl, {
        headers: { Authorization: auth },
      });

      if (!dataRes.ok) {
        return err(dataRes.status, `ACLED API error: ${dataRes.status}`);
      }

      const data = await dataRes.json();
      return json(data, 200);
    }

    return err(404, "Not found. Use POST /auth or GET /data");
  },
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

function err(status, message) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}
