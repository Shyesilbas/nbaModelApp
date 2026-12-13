/**
 * Short share links (https://nbamodel.app/s/<id>, a Pages Function in `frontend/functions/` that passes
 * the request to the relay Worker, `cloudflare/live-relay/src/share.js`). The landscape card goes up as a JPEG with its title and
 * text; the link shows that card as the preview on WhatsApp, X, Telegram and Reddit, and opens the
 * app page it came from with `?share=<id>`, where the shared card window appears.
 * `VITE_SHARE_BASE_URL` points it at a local Worker (`wrangler dev`) for testing.
 */
import { RELAY_BASE } from "../../api/liveGame";

const SHARE_API = (import.meta.env.VITE_SHARE_BASE_URL || RELAY_BASE).replace(/\/$/, "");
export const SHARE_PARAM = "share";
const ID_RE = /^[0-9A-Za-z]{8}$/;

export interface SharedCard {
  id: string;
  title: string;
  text: string;
  kind: string;
  sharer: string;
  created: number;
  image: string;
}

/** Thrown with a code the share window turns into a sentence. */
export class ShareLinkError extends Error {
  readonly code: "rate" | "full" | "network" | "other";
  constructor(code: ShareLinkError["code"]) {
    super(code);
    this.code = code;
  }
}

/** Re-encodes the PNG card as JPEG: a quarter of the size, and what every link preview accepts. */
async function toJpeg(png: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(png);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new ShareLinkError("other");
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.86));
  if (!blob) throw new ShareLinkError("other");
  return blob;
}

/** The page being shared, without an earlier `?share=` it was opened with. */
export function currentPageUrl(): string {
  const url = new URL(window.location.href);
  url.searchParams.delete(SHARE_PARAM);
  return url.toString();
}

export async function createShareLink(input: {
  image: Blob;
  title: string;
  text: string;
  kind: string;
  sharer?: string | null;
}): Promise<string> {
  const form = new FormData();
  form.append("image", await toJpeg(input.image), "card.jpg");
  form.append("title", input.title);
  form.append("text", input.text);
  form.append("kind", input.kind);
  form.append("sharer", input.sharer ?? "");
  form.append("page", currentPageUrl());
  let res: Response;
  try {
    res = await fetch(`${SHARE_API}/share`, { method: "POST", body: form });
  } catch {
    throw new ShareLinkError("network");
  }
  const body = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
  if (res.ok && body.url) return body.url;
  throw new ShareLinkError(res.status === 429 ? "rate" : res.status === 503 ? "full" : "other");
}

export async function loadSharedCard(id: string): Promise<SharedCard> {
  const res = await fetch(`${SHARE_API}/share/${encodeURIComponent(id)}.json`);
  if (!res.ok) throw new Error(res.status === 404 ? "not_found" : `HTTP ${res.status}`);
  return (await res.json()) as SharedCard;
}

/** The `?share=` id the page was opened with, if it looks like one. */
export function shareIdFromUrl(): string | null {
  if (typeof window === "undefined") return null;
  const id = new URLSearchParams(window.location.search).get(SHARE_PARAM);
  return id && ID_RE.test(id) ? id : null;
}

/** Drops `?share=` from the address bar without adding a history entry. */
export function clearShareParam(): void {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(SHARE_PARAM)) return;
  url.searchParams.delete(SHARE_PARAM);
  window.history.replaceState(window.history.state, "", url.toString());
}
