import { RELAY_BASE } from "../../api/liveGame";
import { isKnownTeamAbbr, TEAM_THEME_BY_ABBR } from "../nbaTeams";
import { FONT_SANS, type CardPalette } from "./theme";
import { getDisplayHost } from "./shareText";
import type { ShareStatGroup, ShareFormat, ShareTheme } from "./types";

export const DIMENSIONS: Record<ShareFormat, { w: number; h: number }> = {
  landscape: { w: 1200, h: 675 },
  portrait: { w: 1080, h: 1350 },
};

/* ─────────── Safe CORS image loader ─────────── */

export function proxiedImageUrl(url: string): string {
  return `${RELAY_BASE}/img?url=${encodeURIComponent(url)}`;
}

export function loadImageSafe(url: string, timeoutMs = 4500): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!url) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = "anonymous";
    let settled = false;
    const done = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(result);
    };
    const timer = window.setTimeout(() => done(null), timeoutMs);
    img.onload = () => done(img);
    img.onerror = () => done(null);
    img.src = proxiedImageUrl(url);
  });
}

/* ─────────── Color & geometry helpers ─────────── */

export function teamColor(abbr?: string | null, fallback = "#2563eb"): string {
  if (abbr && isKnownTeamAbbr(abbr)) {
    const t = TEAM_THEME_BY_ABBR[abbr];
    // SAS primary is pure #000000 which disappears on dark canvas; use silver secondary instead.
    return t.primary === "#000000" ? t.secondary : t.primary;
  }
  return fallback;
}

export function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function fillRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string,
  stroke?: string,
  lineWidth = 1.5,
) {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

export function drawTruncatedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  align: CanvasTextAlign = "left",
) {
  ctx.textAlign = align;
  if (ctx.measureText(text).width <= maxWidth) {
    ctx.fillText(text, x, y);
    return;
  }
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}...`).width > maxWidth) {
    s = s.slice(0, -1);
  }
  ctx.fillText(`${s}...`, x, y);
}

export function drawPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  bg: string,
  fg: string,
  fontSize = 15,
  align: "left" | "right" | "center" = "left",
  border?: string,
) {
  ctx.font = `700 ${fontSize}px ${FONT_SANS}`;
  const padX = Math.round(fontSize * 0.9);
  const h = Math.round(fontSize * 2.0);
  const w = Math.ceil(ctx.measureText(text).width) + padX * 2;
  const rx = align === "right" ? x - w : align === "center" ? x - w / 2 : x;
  fillRoundRect(ctx, rx, y, w, h, h / 2, bg, border, 1);
  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, rx + w / 2, y + h / 2 + 0.5);
  return { w, h };
}

export function drawTeamLogo(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  abbr: string,
  cx: number,
  cy: number,
  size: number,
  pal: CardPalette,
) {
  const r = size / 2;
  if (img) {
    ctx.save();
    // Preserve aspect ratio cleanly inside the square box
    const ratio = Math.min(size / img.width, size / img.height);
    const dw = img.width * ratio;
    const dh = img.height * ratio;
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
    ctx.restore();
    return;
  }
  const color = teamColor(abbr, pal.accent);
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 ${Math.round(size * 0.32)}px ${FONT_SANS}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(abbr.slice(0, 3).toUpperCase(), cx, cy + 1);
  ctx.restore();
}

export function drawPlayerPortrait(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  name: string,
  team: string,
  cx: number,
  cy: number,
  size: number,
  pal: CardPalette,
) {
  const r = size / 2;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = pal.surfaceAlt;
  ctx.fill();
  ctx.strokeStyle = pal.border;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.clip();

  if (img) {
    const scale = Math.max(size / img.width, size / img.height) * 1.06;
    const dw = img.width * scale;
    const dh = img.height * scale;
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2 + size * 0.06, dw, dh);
  } else {
    const initials = name
      .split(" ")
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0])
      .join("")
      .toUpperCase();
    ctx.fillStyle = team ? pal.textPrimary : pal.textSecondary;
    ctx.font = `700 ${Math.round(size * 0.34)}px ${FONT_SANS}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initials || "?", cx, cy + 1);
  }
  ctx.restore();
}

/* ─────────── Full-bleed editorial header & footer ─────────── */

export function drawEditorialChrome(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: CardPalette,
  theme: ShareTheme,
  categoryLabel: string,
  metaRight: string,
  tr: boolean,
) {
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);

  const portrait = h > w;
  const padX = 56;
  const topY = portrait ? 52 : 42;
  const bottomY = h - (portrait ? 46 : 36);

  // Top eyebrow
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = pal.textSecondary;
  ctx.font = `700 ${portrait ? 18 : 15}px ${FONT_SANS}`;
  ctx.fillText(categoryLabel.toUpperCase(), padX, topY);

  ctx.textAlign = "right";
  ctx.fillStyle = pal.textMuted;
  ctx.font = `500 ${portrait ? 19 : 16}px ${FONT_SANS}`;
  ctx.fillText(metaRight, w - padX, topY);

  // Hairline under header
  ctx.strokeStyle = theme === "dark" ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.08)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padX, topY + (portrait ? 28 : 22));
  ctx.lineTo(w - padX, topY + (portrait ? 28 : 22));
  ctx.stroke();

  // Hairline above footer
  ctx.beginPath();
  ctx.moveTo(padX, bottomY - (portrait ? 30 : 24));
  ctx.lineTo(w - padX, bottomY - (portrait ? 30 : 24));
  ctx.stroke();

  // Footer brand mark
  ctx.textAlign = "left";
  ctx.fillStyle = pal.textPrimary;
  ctx.font = `700 ${portrait ? 20 : 17}px ${FONT_SANS}`;
  ctx.fillText(getDisplayHost(), padX, bottomY);

  ctx.textAlign = "right";
  ctx.fillStyle = pal.textMuted;
  ctx.font = `500 ${portrait ? 18 : 15}px ${FONT_SANS}`;
  ctx.fillText(tr ? "NBA Analitik · Tahmin · Oyunlar" : "NBA Analytics · Predictions · Games", w - padX, bottomY);

  return {
    x: padX,
    right: w - padX,
    width: w - padX * 2,
    top: topY + (portrait ? 54 : 44),
    bottom: bottomY - (portrait ? 54 : 44),
  };
}

export function fmtNum(v: number, tr: boolean, digits = 1): string {
  const s = v.toFixed(digits);
  return tr ? s.replace(".", ",") : s;
}

export function glassFill(theme: ShareTheme): string {
  return theme === "dark" ? "rgba(255, 255, 255, 0.04)" : "rgba(255, 255, 255, 0.85)";
}

export function glassBorder(theme: ShareTheme): string {
  return theme === "dark" ? "rgba(255, 255, 255, 0.10)" : "rgba(15, 23, 42, 0.09)";
}

/** Largest font size (down to `min`) at which `text` fits in `maxW`. */
export function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, min: number, maxW: number) {
  let s = size;
  ctx.font = `${weight} ${s}px ${FONT_SANS}`;
  while (s > min && ctx.measureText(text).width > maxW) {
    s -= 1;
    ctx.font = `${weight} ${s}px ${FONT_SANS}`;
  }
}

/**
 * The page's "Season stats" card: one panel, a titled row per group, each stat as label, value and league rank.
 * Ranks use the accent color, as the blue rank numbers on the page.
 */
export function drawStatPanel(
  ctx: CanvasRenderingContext2D,
  groups: ShareStatGroup[],
  x: number,
  top: number,
  width: number,
  height: number,
  pal: CardPalette,
  theme: ShareTheme,
  portrait: boolean,
) {
  fillRoundRect(ctx, x, top, width, height, 16, glassFill(theme), glassBorder(theme), 1.5);
  const padX = portrait ? 28 : 22;
  const padY = portrait ? 22 : 14;
  const n = Math.max(groups.length, 1);
  const groupH = (height - padY * 2) / n;
  const innerW = width - padX * 2;

  groups.forEach((g, gi) => {
    const gy = top + padY + gi * groupH;
    if (gi > 0) {
      ctx.strokeStyle = theme === "dark" ? "rgba(255,255,255,0.08)" : "rgba(15,23,42,0.08)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + padX, gy);
      ctx.lineTo(x + width - padX, gy);
      ctx.stroke();
    }
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillStyle = pal.textSecondary;
    ctx.font = `600 ${portrait ? 20 : 14}px ${FONT_SANS}`;
    ctx.fillText(g.title, x + padX, gy + groupH * 0.15);

    const cols = Math.max(g.items.length, 1);
    const colW = innerW / cols;
    g.items.forEach((it, i) => {
      const cx = x + padX + colW * i + colW / 2;
      ctx.textAlign = "center";
      ctx.fillStyle = pal.textMuted;
      fitFont(ctx, it.label, 500, portrait ? 19 : 14, 11, colW - 8);
      ctx.fillText(it.label, cx, gy + groupH * 0.38);

      ctx.fillStyle = pal.textPrimary;
      fitFont(ctx, it.value, 700, portrait ? 40 : 27, 16, colW - 8);
      ctx.fillText(it.value, cx, gy + groupH * 0.62);

      ctx.fillStyle = it.rank ? pal.accent : pal.textMuted;
      ctx.font = `600 ${portrait ? 21 : 15}px ${FONT_SANS}`;
      ctx.fillText(it.rank ?? "—", cx, gy + groupH * 0.85);
    });
  });
}

/* ─────────── 8. Team Profile Card ─────────── */
