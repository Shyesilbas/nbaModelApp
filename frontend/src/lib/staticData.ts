// Static demo mode (VITE_STATIC_DATA=1, the public site): every GET is answered by a JSON file that
// scripts/ops/build_static_site.py wrote from the real API, and writes are not available.
// staticPath must stay in step with `static_file` in that script (tests/test_static_site.py).

export const STATIC_DATA = import.meta.env.VITE_STATIC_DATA === "1";

const UNSAFE = /[^A-Za-z0-9._-]/g;

/** `/a/b?y=2&x=1` -> `a/b/x_1_y_2.json`; no query -> `a/b/index.json`. */
export function staticPath(url: string): string {
  const [rawPath, rawQuery = ""] = url.split("?", 2);
  const path = rawPath.replace(/^\/+|\/+$/g, "");
  const params = new URLSearchParams(rawQuery);
  params.sort();
  const query = params.toString();
  const name = query ? query.replace(/[=&]/g, "_").replace(UNSAFE, "_") : "index";
  return `${path}/${name}.json`;
}

export function predictionPath(date: string, home: string, away: string): string {
  return `predict/game_full/${date}_${home.toUpperCase()}_${away.toUpperCase()}.json`;
}

function isTurkish(): boolean {
  return typeof document !== "undefined" && document.documentElement.lang === "tr";
}

export function staticUnavailableMessage(kind: "data" | "action" | "prediction"): string {
  const tr = isTurkish();
  if (kind === "action") {
    return tr ? "Bu işlem demo sürümünde kullanılamıyor." : "This action is not available in the demo.";
  }
  if (kind === "prediction") {
    return tr
      ? "Demo sürümünde yalnızca bugünün ve yarının fikstürdeki maçları için tahmin var."
      : "The demo only has predictions for today's and tomorrow's scheduled games.";
  }
  return tr ? "Bu veri demo sürümünde yok." : "This data is not part of the demo.";
}

/**
 * Closed seasons' per-game files (detail, play-by-play, quarters) are deployed packed: 100
 * consecutive games per file, keyed by GAME_ID (scripts/ops/bundle_static_site.py writes them;
 * tests/test_static_site.py pins both sides). `bundles/index.json` lists the packed seasons.
 * `frontend-data-api/games/0022400123/season_2024-25.json` ->
 * `frontend-data-api/bundles/games/2024-25/00224001.json`, entry "0022400123".
 */
const GAME_FILE = /^frontend-data-api\/(games|play-by-play|game-quarters)\/(\d{10})\/season_(\d{4}-\d{2})\.json$/;

export function bundleFor(relativePath: string): { path: string; season: string; gameId: string } | null {
  const match = GAME_FILE.exec(relativePath);
  if (!match) return null;
  const [, kind, gameId, season] = match;
  return { path: `frontend-data-api/bundles/${kind}/${season}/${gameId.slice(0, -2)}.json`, season, gameId };
}

let bundledSeasons: Promise<Set<string>> | null = null;
const bundles = new Map<string, Promise<Record<string, unknown>>>();

function loadBundledSeasons(): Promise<Set<string>> {
  bundledSeasons ??= fetchFile<{ seasons?: string[] }>("frontend-data-api/bundles/index.json", "data")
    .then((index) => new Set(index.seasons ?? []))
    .catch(() => {
      bundledSeasons = null;
      return new Set<string>();
    });
  return bundledSeasons;
}

function loadBundle(path: string): Promise<Record<string, unknown>> {
  let job = bundles.get(path);
  if (!job) {
    job = fetchFile<Record<string, unknown>>(path, "data");
    job.catch(() => bundles.delete(path));
    bundles.set(path, job);
  }
  return job;
}

/**
 * Fetch an exported file; a missing file becomes a readable error instead of a 404.
 * The host may let browsers reuse a file for minutes, so a plain fetch could show an old
 * prediction after a rebuild for a newer injury report. "no-cache" revalidates by ETag on every
 * call: an unchanged file costs a 304, a rebuilt one is downloaded at once.
 */
async function fetchFile<T>(relativePath: string, kind: "data" | "prediction"): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}api/${relativePath}`, { cache: "no-cache" });
  if (!response.ok) throw new Error(staticUnavailableMessage(kind));
  // A host that answers a missing file with an HTML page must not surface as a JSON parse error.
  return (await response.json().catch(() => {
    throw new Error(staticUnavailableMessage(kind));
  })) as T;
}

export async function fetchStatic<T>(relativePath: string, kind: "data" | "prediction" = "data"): Promise<T> {
  const packed = bundleFor(relativePath);
  if (packed && (await loadBundledSeasons()).has(packed.season)) {
    const entry = (await loadBundle(packed.path))[packed.gameId];
    if (entry === undefined) throw new Error(staticUnavailableMessage(kind));
    return entry as T;
  }
  return fetchFile<T>(relativePath, kind);
}
