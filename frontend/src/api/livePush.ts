/**
 * Live push (cloudflare/live-relay/src/hub.js): an open live game gets its changes over one WebSocket
 * instead of polling the relay every few seconds, so viewers no longer cost a request each poll.
 *
 * Switch: `?push=1` turns it on for this tab, `?push=0` off, `?push=ws://127.0.0.1:8787` points it at
 * a local `wrangler dev` hub. Without a choice `PUSH_DEFAULT` applies. Polling stays as the fallback
 * whenever the socket is down.
 */
import { RELAY_BASE } from "./liveGame";

const PUSH_DEFAULT = true;
const KEY = "nba-live-push";

/**
 * Store a `?push=` choice for this tab. Called once from main.tsx before the app starts, because the
 * router rewrites the address and drops parameters it does not know.
 */
export function capturePushSetting(): void {
  const fromUrl = new URLSearchParams(window.location.search).get("push");
  if (fromUrl !== null) sessionStorage.setItem(KEY, fromUrl);
}

function setting(): string {
  if (typeof window === "undefined") return "";
  return sessionStorage.getItem(KEY) ?? (PUSH_DEFAULT ? "1" : "0");
}

/** WebSocket address of the push hub for this feed address, or null when push is off. */
export function pushUrl(base: string): string | null {
  const s = setting();
  if (/^wss?:\/\//.test(s)) return `${s.replace(/\/$/, "")}/live/ws`;
  if (s !== "1" || base !== RELAY_BASE) return null;
  return `${RELAY_BASE.replace(/^http/, "ws")}/live/ws`;
}

/**
 * Apply a hub patch (cloudflare/live-relay/src/hub.js `diff`) to a game and return the new game.
 * Unchanged branches are shared with the old value; nothing is mutated.
 */
export function applyPatch(value: unknown, patch: unknown): unknown {
  if (!patch || typeof patch !== "object") return value;
  const p = patch as { "="?: unknown; o?: Record<string, unknown>; x?: string[]; a?: Record<string, unknown>; l?: number };
  if ("=" in p) return p["="];
  if (p.a) {
    const out = Array.isArray(value) ? value.slice(0, p.l) : [];
    for (const [i, sub] of Object.entries(p.a)) out[Number(i)] = applyPatch(out[Number(i)], sub);
    if (typeof p.l === "number") out.length = p.l;
    return out;
  }
  const base = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
  const out: Record<string, unknown> = { ...base };
  for (const [k, sub] of Object.entries(p.o ?? {})) out[k] = applyPatch(base[k], sub);
  for (const k of p.x ?? []) delete out[k];
  return out;
}
