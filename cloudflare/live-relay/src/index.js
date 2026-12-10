// Live game relay for the frontend, plus the Supabase settle job on a cron trigger (settle.js). ESPN refuses browsers (Akamai "Access Denied") but answers
// Cloudflare's servers, so this Worker fetches the two ESPN endpoints the app needs, adds a CORS
// header and keeps each answer at the edge for a few seconds: however many people watch, ESPN sees
// at most one request per URL every CACHE_SECONDS. Any other path is a 404, so the Worker cannot be
// used as a general proxy.
//
// Browsers on other websites are turned away (403 before any upstream fetch), so a page elsewhere
// cannot spend this Worker's daily request allowance. Requests without an Origin header (curl, a
// browser tab opened on the URL itself) are still answered, which keeps the Worker easy to test.
import { dispatch, tokenStatus } from "./dispatch.js";
import { keyStatus, settle } from "./settle.js";

const ESPN = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
const CACHE_SECONDS = 3;
const ALLOWED_ORIGINS = [
  "https://nbamodel.app",
  "https://www.nbamodel.app",
  "https://shyesilbas.github.io",
];
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const allowed = (origin) => !origin || ALLOWED_ORIGINS.includes(origin) || LOCAL_ORIGIN.test(origin);

function cors(origin) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    Vary: "Origin",
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    if (!allowed(origin)) return new Response("Origin not allowed", { status: 403 });
    const headers = cors(origin);
    if (request.method === "OPTIONS") return new Response(null, { headers });
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers });

    const url = new URL(request.url);
    // Health check for the settle job's secret: "ok", "missing" or "rejected <status>".
    if (url.pathname === "/settle/status") {
      return new Response(await keyStatus(env), { headers: { ...headers, "Cache-Control": "no-store" } });
    }
    // Same for the GitHub token of the workflow scheduler.
    if (url.pathname === "/dispatch/status") {
      return new Response(await tokenStatus(env), { headers: { ...headers, "Cache-Control": "no-store" } });
    }
    if (url.pathname !== "/espn/scoreboard" && url.pathname !== "/espn/summary") {
      return new Response("Not found", { status: 404, headers });
    }
    const upstream = ESPN + url.pathname.slice("/espn".length) + url.search;

    const res = await fetch(upstream, {
      cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": CACHE_SECONDS, "400-599": 0 } },
    });
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(headers)) out.headers.set(k, v);
    out.headers.set("Cache-Control", res.ok ? `public, max-age=${CACHE_SECONDS}` : "no-store");
    out.headers.set("X-Upstream-Status", String(res.status));
    return out;
  },

  // Cron trigger (wrangler.toml): pick'em payouts, draft and stat pick lines, prizes (settle.js).
  // Also starts GitHub workflows around tip-offs (dispatch.js).
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(settle(env));
    ctx.waitUntil(dispatch(env, console.log, new Date(controller.scheduledTime)));
  },
};
