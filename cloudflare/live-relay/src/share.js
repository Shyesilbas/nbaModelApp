// Share links: a card from the app's share window becomes https://s.nbamodel.app/<id>.
//
// POST /share            multipart form: image (JPEG of the landscape card), title, text, kind,
//                        sharer (display name or empty), page (the app page the card came from).
//                        Answers {id, url}.
// GET  /s/<id>           (or /<id> on s.nbamodel.app) a small HTML page with Open Graph tags, so
//                        WhatsApp, X, Telegram and Reddit show the card; browsers are sent on to the
//                        app page with ?share=<id>, where the app opens the shared card.
// GET  /share/<id>.json  the card's title, text, sharer and image URL for that window.
// GET  /share/<id>.jpg   the card image.
//
// Anyone may share (the aim is to bring in new people), so the store guards itself: an image of at
// most MAX_IMAGE_BYTES, SHARES_PER_IP_HOUR shares per hashed IP per hour, SHARES_PER_DAY overall,
// and every share is deleted after KEEP_DAYS. One SQLite-backed Durable Object holds them all.
import { DurableObject } from "cloudflare:workers";

export const SHARE_HOST = "s.nbamodel.app";
const APP_URL = "https://nbamodel.app/";
const APP_PAGES = [/^https:\/\/nbamodel\.app\//, /^https:\/\/www\.nbamodel\.app\//, /^https:\/\/shyesilbas\.github\.io\//, /^https:\/\/([a-z0-9-]+\.)?nbamodel\.pages\.dev\//];
const MAX_IMAGE_BYTES = 600_000;
const MAX_TEXT = 300;
const SHARES_PER_IP_HOUR = 30;
const SHARES_PER_DAY = 2000;
const KEEP_DAYS = 30;
const IMAGE_CACHE_SECONDS = 86400;
const ID_RE = /^[0-9A-Za-z]{8}$/;
const ALPHABET = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

const json = (body, status, headers) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });

const clip = (value, max = MAX_TEXT) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);

const escapeHtml = (s) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join("");
}

async function hashIp(ip) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`nbamodel-share:${ip}`));
  return Array.from(new Uint8Array(digest).slice(0, 12), (b) => b.toString(16).padStart(2, "0")).join("");
}

const isLocal = (url) => url.hostname === "localhost" || url.hostname === "127.0.0.1";

/** Where links and images point: always the short host, whichever address the app posted to (local runs keep their own). */
const publicOrigin = (url) => (isLocal(url) ? url.origin : `https://${SHARE_HOST}`);

function shareUrl(requestUrl, id) {
  return isLocal(requestUrl) ? `${requestUrl.origin}/s/${id}` : `https://${SHARE_HOST}/${id}`;
}

const store = (env) => env.SHARE_STORE.get(env.SHARE_STORE.idFromName("shares"));

export class ShareStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS shares (id TEXT PRIMARY KEY, created INTEGER NOT NULL, meta TEXT NOT NULL, image BLOB NOT NULL);
      CREATE INDEX IF NOT EXISTS shares_created ON shares (created);
      CREATE TABLE IF NOT EXISTS hits (ip TEXT NOT NULL, hour INTEGER NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (ip, hour));
    `);
  }

  /** Stores one share, or answers why not ("rate" or "full"). */
  async create(ip, meta, image) {
    const now = Date.now();
    const hour = Math.floor(now / 3_600_000);
    this.sql.exec("DELETE FROM shares WHERE created < ?", now - KEEP_DAYS * 86_400_000);
    this.sql.exec("DELETE FROM hits WHERE hour < ?", hour - 1);

    const used = this.sql.exec("SELECT n FROM hits WHERE ip = ? AND hour = ?", ip, hour).toArray()[0]?.n ?? 0;
    if (used >= SHARES_PER_IP_HOUR) return { error: "rate" };
    const today = this.sql.exec("SELECT COUNT(*) AS c FROM shares WHERE created >= ?", now - 86_400_000).one().c;
    if (today >= SHARES_PER_DAY) return { error: "full" };

    let id = newId();
    while (this.sql.exec("SELECT 1 FROM shares WHERE id = ?", id).toArray().length) id = newId();
    this.sql.exec("INSERT INTO shares (id, created, meta, image) VALUES (?, ?, ?, ?)", id, now, JSON.stringify(meta), image);
    this.sql.exec(
      "INSERT INTO hits (ip, hour, n) VALUES (?, ?, 1) ON CONFLICT (ip, hour) DO UPDATE SET n = n + 1",
      ip,
      hour,
    );
    return { id };
  }

  async meta(id) {
    const row = this.sql.exec("SELECT meta, created FROM shares WHERE id = ?", id).toArray()[0];
    if (!row || row.created < Date.now() - KEEP_DAYS * 86_400_000) return null;
    return { ...JSON.parse(row.meta), created: row.created };
  }

  async image(id) {
    const row = this.sql.exec("SELECT image FROM shares WHERE id = ?", id).toArray()[0];
    return row ? row.image : null;
  }
}

async function createShare(request, env, headers) {
  const size = Number(request.headers.get("Content-Length") || 0);
  if (size > MAX_IMAGE_BYTES + 20_000) return json({ error: "too_large" }, 413, headers);
  let form;
  try {
    form = await request.formData();
  } catch {
    return json({ error: "bad_form" }, 400, headers);
  }
  const file = form.get("image");
  if (!file || typeof file === "string" || file.type !== "image/jpeg" || file.size > MAX_IMAGE_BYTES) {
    return json({ error: "bad_image" }, 400, headers);
  }
  const image = new Uint8Array(await file.arrayBuffer());
  // JPEG files start with FF D8 FF; anything else is refused whatever its declared type.
  if (image[0] !== 0xff || image[1] !== 0xd8 || image[2] !== 0xff) return json({ error: "bad_image" }, 400, headers);

  const page = clip(form.get("page"), 500);
  const meta = {
    title: clip(form.get("title"), 140),
    text: clip(form.get("text")),
    kind: clip(form.get("kind"), 40),
    sharer: clip(form.get("sharer"), 40),
    page: APP_PAGES.some((re) => re.test(page)) ? page : APP_URL,
  };
  if (!meta.title) return json({ error: "bad_meta" }, 400, headers);

  const ip = await hashIp(request.headers.get("CF-Connecting-IP") || "unknown");
  const result = await store(env).create(ip, meta, image);
  if (result.error) return json({ error: result.error }, result.error === "rate" ? 429 : 503, headers);
  return json({ id: result.id, url: shareUrl(new URL(request.url), result.id) }, 200, headers);
}

function previewPage(url, id, meta) {
  const imageUrl = `${publicOrigin(url)}/share/${id}.jpg`;
  const link = shareUrl(url, id);
  const target = new URL(meta.page || APP_URL);
  target.searchParams.set("share", id);
  const title = escapeHtml(meta.sharer ? `${meta.title} · ${meta.sharer}` : meta.title);
  const text = escapeHtml(meta.text || meta.title);
  const go = escapeHtml(target.toString());
  // Link preview bots read the tags and run no script; people are moved on at once.
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${title}</title>
<meta name="description" content="${text}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="nbamodel.app">
<meta property="og:url" content="${escapeHtml(link)}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${text}">
<meta property="og:image" content="${escapeHtml(imageUrl)}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="675">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${text}">
<meta name="twitter:image" content="${escapeHtml(imageUrl)}">
<link rel="canonical" href="${go}">
<style>body{font:15px system-ui,sans-serif;margin:0;display:grid;place-items:center;min-height:100vh;background:#09090b;color:#fafafa}a{color:#fafafa}</style>
<script>location.replace(${JSON.stringify(target.toString()).replace(/</g, "\\u003c")});</script>
</head><body><a href="${go}">nbamodel.app</a></body></html>`;
}

/** Handles the share paths; returns null for any other request. */
export async function handleShare(request, env, url, headers) {
  const onShareHost = url.hostname === SHARE_HOST;
  if (url.pathname === "/share" && request.method === "POST") return createShare(request, env, headers);
  if (request.method !== "GET") return null;

  const asset = url.pathname.match(/^\/share\/([0-9A-Za-z]{8})\.(json|jpg)$/);
  if (asset) {
    const [, id, ext] = asset;
    if (ext === "json") {
      const meta = await store(env).meta(id);
      if (!meta) return json({ error: "not_found" }, 404, headers);
      return json(
        { id, title: meta.title, text: meta.text, kind: meta.kind, sharer: meta.sharer, created: meta.created, image: `${publicOrigin(url)}/share/${id}.jpg` },
        200,
        { ...headers, "Cache-Control": "public, max-age=300" },
      );
    }
    const cache = caches.default;
    const key = new Request(`${url.origin}/share/${id}.jpg`);
    const hit = await cache.match(key);
    if (hit) return hit;
    const image = await store(env).image(id);
    if (!image) return new Response("Not found", { status: 404, headers });
    const res = new Response(image, {
      headers: { ...headers, "Content-Type": "image/jpeg", "Cache-Control": `public, max-age=${IMAGE_CACHE_SECONDS}` },
    });
    await cache.put(key, res.clone());
    return res;
  }

  const page = onShareHost ? url.pathname.match(/^\/([0-9A-Za-z]{8})\/?$/) : url.pathname.match(/^\/s\/([0-9A-Za-z]{8})\/?$/);
  if (page && ID_RE.test(page[1])) {
    const meta = await store(env).meta(page[1]);
    if (!meta) return Response.redirect(APP_URL, 302);
    return new Response(previewPage(url, page[1], meta), {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=300" },
    });
  }
  // The short host serves nothing else: its bare address and unknown paths go to the app.
  if (onShareHost) return Response.redirect(APP_URL, 302);
  return null;
}
