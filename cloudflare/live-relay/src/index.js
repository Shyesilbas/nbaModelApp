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

// Must match the second entry of [triggers] crons in wrangler.toml.
const SETTLE_CRON = "2-59/5 * * * *";
import { handleShare } from "./share.js";
import { handleDocs } from "./docs.js";

export { LiveHub } from "./hub.js";
export { ShareStore } from "./share.js";
export { DocStore } from "./docs.js";

const ESPN = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba";
const IMAGE_HOSTS = new Set(["a.espncdn.com", "cdn.nba.com", "ak-static.cms.nba.com"]);
const CACHE_SECONDS = 3;
const FINAL_CACHE_SECONDS = 604800; // 7 days for finished-game ESPN payloads (?final=1), cached apart from live ones
const ALLOWED_ORIGINS = [
  "https://nbamodel.app",
  "https://www.nbamodel.app",
];
const LOCAL_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
// The Cloudflare Pages project's own addresses (nbamodel.pages.dev and its preview subdomains).
const PAGES_ORIGIN = /^https:\/\/([a-z0-9-]+\.)?nbamodel\.pages\.dev$/;

const STATUS_SECONDS = 300;

async function cachedStatus(path, check) {
  const cache = typeof caches === "undefined" ? null : caches.default;
  const key = new Request(`https://status.nba-live.internal${path}`);
  const hit = cache && (await cache.match(key));
  if (hit) return hit.text();
  const text = await check();
  if (cache) await cache.put(key, new Response(text, { headers: { "Cache-Control": `max-age=${STATUS_SECONDS}` } }));
  return text;
}

const allowed = (origin) => !origin || ALLOWED_ORIGINS.includes(origin) || LOCAL_ORIGIN.test(origin) || PAGES_ORIGIN.test(origin);

function cors(origin) {
  return {
    "Access-Control-Allow-Origin": origin || "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    Vary: "Origin",
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    if (!allowed(origin)) return new Response("Origin not allowed", { status: 403 });
    const headers = cors(origin);
    if (request.method === "OPTIONS") return new Response(null, { headers });

    const url = new URL(request.url);
    // Share links (share.js): POST /share stores a card, /s/<id> shows it (nbamodel.app/s/<id> reaches it through the site's Pages Function).
    const shared = await handleShare(request, env, url, headers);
    if (shared) return shared;
    // Live site documents (docs.js): GitHub Actions stores them with PUT /docs, the site reads /docs/<path>.
    const doc = await handleDocs(request, env, url, headers);
    if (doc) return doc;
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers });
    // Health checks of the settle job's Supabase secret and the scheduler's GitHub token: "ok",
    // "missing" or "rejected <status>". Each check spends a Supabase or GitHub API request with that
    // secret, so the answer is cached for STATUS_SECONDS: a flood of requests cannot use up the token's
    // hourly GitHub rate limit, which the scheduler needs to start the workflows.
    if (url.pathname === "/settle/status" || url.pathname === "/dispatch/status") {
      const check = url.pathname === "/settle/status" ? keyStatus : tokenStatus;
      return new Response(await cachedStatus(url.pathname, () => check(env)), {
        headers: { ...headers, "Cache-Control": `public, max-age=${STATUS_SECONDS}` },
      });
    }
    // Live push: the page's WebSocket goes to the one hub object (hub.js), which sends each change.
    if (url.pathname === "/live/ws") {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("Expected a WebSocket", { status: 426, headers });
      }
      const hub = env.LIVE_HUB.get(env.LIVE_HUB.idFromName("hub"));
      return hub.fetch(request);
    }
    if (url.pathname === "/img") {
      const target = url.searchParams.get("url");
      let parsed;
      try {
        parsed = target ? new URL(target) : null;
      } catch {
        parsed = null;
      }
      if (!parsed || parsed.protocol !== "https:" || !IMAGE_HOSTS.has(parsed.hostname)) {
        return new Response("Invalid image host", { status: 400, headers });
      }
      const res = await fetch(parsed.toString(), {
        cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": FINAL_CACHE_SECONDS, "400-599": 0 } },
      });
      const out = new Response(res.body, res);
      for (const [k, v] of Object.entries(headers)) out.headers.set(k, v);
      out.headers.set("Cache-Control", res.ok ? `public, max-age=${FINAL_CACHE_SECONDS}` : "no-store");
      return out;
    }
    if (url.pathname !== "/espn/scoreboard" && url.pathname !== "/espn/summary") {
      return new Response("Not found", { status: 404, headers });
    }
    const isFinal = url.searchParams.get("final") === "1";
    // `final=1` stays in the upstream URL on purpose: ESPN ignores it, and the edge cache keys on that URL,
    // so a 7-day finished-game entry can never be served to the 3-second live path, the hub or the settle job.
    const upstream = ESPN + url.pathname.slice("/espn".length) + url.search;
    const ttl = isFinal ? FINAL_CACHE_SECONDS : CACHE_SECONDS;

    const res = await fetch(upstream, {
      cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": ttl, "400-599": 0 } },
    });
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(headers)) out.headers.set(k, v);
    out.headers.set("Cache-Control", res.ok ? `public, max-age=${ttl}` : "no-store");
    out.headers.set("X-Upstream-Status", String(res.status));
    return out;
  },

  // Two cron triggers (wrangler.toml), each its own run with its own CPU budget: SETTLE_CRON pays pick'em,
  // writes draft and stat pick lines and prizes (settle.js); the other starts GitHub workflows around
  // tip-offs (dispatch.js).
  async scheduled(controller, env, ctx) {
    if (controller.cron === SETTLE_CRON) ctx.waitUntil(settle(env));
    else ctx.waitUntil(dispatch(env, console.log, new Date(controller.scheduledTime)));
  },
};
