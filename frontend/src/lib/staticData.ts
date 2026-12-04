// Static demo mode (VITE_STATIC_DATA=1, GitHub Pages): every GET is answered by a JSON file that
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
 * Fetch an exported file; a missing file becomes a readable error instead of a 404.
 * GitHub Pages sends max-age=600, so a plain fetch could show a 10-minute-old prediction after a
 * rebuild for a newer injury report. "no-cache" revalidates by ETag on every call: an unchanged
 * file costs a 304, a rebuilt one is downloaded at once.
 */
export async function fetchStatic<T>(relativePath: string, kind: "data" | "prediction" = "data"): Promise<T> {
  const response = await fetch(`${import.meta.env.BASE_URL}api/${relativePath}`, { cache: "no-cache" });
  if (!response.ok) throw new Error(staticUnavailableMessage(kind));
  return (await response.json()) as T;
}
