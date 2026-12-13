// Live documents of the static site: the few files of https://nbamodel.app/api/ that change between
// Pages builds (the paper ledger, today's injury report, today's and tomorrow's predictions and their
// injury changes, the data-sync stamps, site.json). GitHub Actions exports them
// (scripts/ops/live_docs.py) and stores them here, so a ledger commit or a new injury report reaches the
// site in seconds instead of through a two-minute Pages build. The site asks here first and falls back
// to its own copy (frontend/src/lib/staticData.ts).
//
// PUT  /docs           multipart form: `manifest` = {"generated_at": ISO time, "docs": [{"path", "etag"}]}
//                      and one gzip-compressed JSON file per entry, field `d<index>`. Needs
//                      `Authorization: Bearer <DOCS_WRITE_KEY>` (Worker secret). Per path the newer
//                      export wins: an entry whose generated_at is older than the stored one is skipped,
//                      so a long Pages export finishing after a snapshot never puts older data back.
//                      Answers {"written", "skipped"}.
// GET  /docs           [{path, generated_at}] of every stored document.
// GET  /docs/<path>    the document (gzip, ETag, `Cache-Control: no-cache`), 404 when absent.
//
// The Worker never decompresses or parses the documents (the CPU limit is 10 ms a request): it stores
// and serves the gzip bytes as they came. One SQLite-backed Durable Object holds them; rows a week old
// are dropped (past days' predictions), and each colo keeps an answer for EDGE_SECONDS.
import { DurableObject } from "cloudflare:workers";

const PATH_RE = /^(?!.*\.\.)[A-Za-z0-9._/-]{1,200}\.json$/;
const MAX_DOCS = 400;
const MAX_DOC_BYTES = 1_900_000; // a SQLite value holds at most 2 MB
const KEEP_DAYS = 7;
const EDGE_SECONDS = 15;
const CACHE_HOST = "https://docs.nba-live.internal/";

export class DocStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      "CREATE TABLE IF NOT EXISTS docs (path TEXT PRIMARY KEY, generated_at TEXT NOT NULL, etag TEXT NOT NULL, stored INTEGER NOT NULL, body BLOB NOT NULL)",
    );
  }

  /** Stores the entries that are not older than what is there; returns the paths written and skipped. */
  async put(generatedAt, entries) {
    const now = Date.now();
    const written = [];
    const skipped = [];
    for (const { path, etag, body } of entries) {
      const row = this.sql.exec("SELECT generated_at FROM docs WHERE path = ?", path).toArray()[0];
      if (row && row.generated_at > generatedAt) {
        skipped.push(path);
        continue;
      }
      this.sql.exec(
        "INSERT INTO docs (path, generated_at, etag, stored, body) VALUES (?, ?, ?, ?, ?) ON CONFLICT (path) DO UPDATE SET generated_at = excluded.generated_at, etag = excluded.etag, stored = excluded.stored, body = excluded.body",
        path,
        generatedAt,
        etag,
        now,
        body,
      );
      written.push(path);
    }
    this.sql.exec("DELETE FROM docs WHERE stored < ?", now - KEEP_DAYS * 86_400_000);
    return { written, skipped };
  }

  async get(path) {
    const row = this.sql.exec("SELECT etag, generated_at, body FROM docs WHERE path = ?", path).toArray()[0];
    return row ? { etag: row.etag, generatedAt: row.generated_at, body: row.body } : null;
  }

  async list() {
    return this.sql.exec("SELECT path, generated_at FROM docs ORDER BY path").toArray();
  }
}

const store = (env) => env.DOC_STORE.get(env.DOC_STORE.idFromName("docs"));

const json = (body, status, headers) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });

async function authorized(request, env) {
  const key = env.DOCS_WRITE_KEY;
  const given = (request.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!key || !given) return false;
  const a = new TextEncoder().encode(key);
  const b = new TextEncoder().encode(given);
  return a.byteLength === b.byteLength && crypto.subtle.timingSafeEqual(a, b);
}

async function putDocs(request, env, headers) {
  if (!env.DOCS_WRITE_KEY) return json({ error: "DOCS_WRITE_KEY is not set" }, 503, headers);
  if (!(await authorized(request, env))) return json({ error: "unauthorized" }, 401, headers);
  let form;
  let manifest;
  try {
    form = await request.formData();
    manifest = JSON.parse(String(form.get("manifest") ?? ""));
  } catch {
    return json({ error: "expected a multipart form with a manifest" }, 400, headers);
  }
  const generatedAt = String(manifest?.generated_at ?? "");
  const list = Array.isArray(manifest?.docs) ? manifest.docs : null;
  if (Number.isNaN(Date.parse(generatedAt)) || !list || list.length === 0 || list.length > MAX_DOCS) {
    return json({ error: "manifest needs generated_at and 1 to 400 docs" }, 400, headers);
  }
  const entries = [];
  for (const [i, doc] of list.entries()) {
    const file = form.get(`d${i}`);
    const path = String(doc?.path ?? "");
    const etag = String(doc?.etag ?? "");
    if (!PATH_RE.test(path) || !/^[0-9a-f]{16,64}$/.test(etag) || !file || typeof file === "string") {
      return json({ error: `bad entry ${i}` }, 400, headers);
    }
    const body = await file.arrayBuffer();
    if (body.byteLength === 0 || body.byteLength > MAX_DOC_BYTES) return json({ error: `bad size ${path}` }, 400, headers);
    entries.push({ path, etag, body });
  }
  const result = await store(env).put(generatedAt, entries);
  const cache = typeof caches === "undefined" ? null : caches.default;
  if (cache) await Promise.all(result.written.map((p) => cache.delete(new Request(CACHE_HOST + p))));
  return json({ written: result.written.length, skipped: result.skipped }, 200, headers);
}

async function getDoc(request, env, path, headers) {
  if (!PATH_RE.test(path)) return new Response("Not found", { status: 404, headers });
  const cache = typeof caches === "undefined" ? null : caches.default;
  const key = new Request(CACHE_HOST + path);
  let cached = cache ? await cache.match(key) : null;
  if (!cached) {
    const doc = await store(env).get(path);
    cached = doc
      ? new Response(doc.body, { headers: { "X-Etag": doc.etag, "X-Generated-At": doc.generatedAt, "Cache-Control": `max-age=${EDGE_SECONDS}` } })
      : new Response(null, { status: 404, headers: { "Cache-Control": `max-age=${EDGE_SECONDS}` } });
    if (cache) await cache.put(key, cached.clone());
  }
  if (cached.status === 404) return new Response("Not found", { status: 404, headers: { ...headers, "Cache-Control": "no-cache" } });
  const etag = `"${cached.headers.get("X-Etag")}"`;
  const common = { ...headers, ETag: etag, "Cache-Control": "no-cache", "X-Generated-At": cached.headers.get("X-Generated-At") ?? "" };
  if (request.headers.get("If-None-Match") === etag) return new Response(null, { status: 304, headers: common });
  // The stored bytes are already gzip: sent as they are, with the encoding the browser undoes.
  return new Response(cached.body, {
    headers: { ...common, "Content-Type": "application/json; charset=utf-8", "Content-Encoding": "gzip" },
    encodeBody: "manual",
  });
}

/** Answers /docs and /docs/<path>, or null for other paths. */
export async function handleDocs(request, env, url, headers) {
  if (url.pathname !== "/docs" && !url.pathname.startsWith("/docs/")) return null;
  if (url.pathname === "/docs") {
    if (request.method === "PUT") return putDocs(request, env, headers);
    if (request.method === "GET") return json(await store(env).list(), 200, { ...headers, "Cache-Control": "no-cache" });
    return new Response("Method not allowed", { status: 405, headers });
  }
  if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers });
  return getDoc(request, env, url.pathname.slice("/docs/".length), headers);
}
