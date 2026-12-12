import { RELAY_BASE } from "../../api/liveGame";
import { getPlayerHeadshotUrl, getTeamLogoUrl, isKnownTeamAbbr, TEAM_THEME_BY_ABBR } from "../nbaTeams";
import { CARD_PALETTE, FONT_SANS, type CardPalette } from "./theme";
import { getDisplayHost } from "./shareText";
import type {
  DraftSharePayload,
  GameScoreSharePayload,
  ModelPredictionSharePayload,
  PickemSharePayload,
  PlayerCompareSharePayload,
  PlayerProfileSharePayload,
  ShareStatGroup,
  ShareCardPayload,
  ShareFormat,
  ShareTheme,
  StatPickSharePayload,
  TeamProfileSharePayload,
  TradeSharePayload,
} from "./types";

const DIMENSIONS: Record<ShareFormat, { w: number; h: number }> = {
  landscape: { w: 1200, h: 675 },
  portrait: { w: 1080, h: 1350 },
};

/* ─────────── Safe CORS image loader ─────────── */

function proxiedImageUrl(url: string): string {
  return `${RELAY_BASE}/img?url=${encodeURIComponent(url)}`;
}

function loadImageSafe(url: string, timeoutMs = 4500): Promise<HTMLImageElement | null> {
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

function teamColor(abbr?: string | null, fallback = "#2563eb"): string {
  if (abbr && isKnownTeamAbbr(abbr)) {
    const t = TEAM_THEME_BY_ABBR[abbr];
    // SAS primary is pure #000000 which disappears on dark canvas; use silver secondary instead.
    return t.primary === "#000000" ? t.secondary : t.primary;
  }
  return fallback;
}

function roundRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillRoundRect(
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

function drawTruncatedText(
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

function drawPill(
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

function drawTeamLogo(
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

function drawPlayerPortrait(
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

function drawEditorialChrome(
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

function fmtNum(v: number, tr: boolean, digits = 1): string {
  const s = v.toFixed(digits);
  return tr ? s.replace(".", ",") : s;
}

function glassFill(theme: ShareTheme): string {
  return theme === "dark" ? "rgba(255, 255, 255, 0.04)" : "rgba(255, 255, 255, 0.85)";
}

function glassBorder(theme: ShareTheme): string {
  return theme === "dark" ? "rgba(255, 255, 255, 0.10)" : "rgba(15, 23, 42, 0.09)";
}

/* ─────────── 1. Daily Draft (5-column poster in landscape, spacious rows in portrait) ─────────── */

async function drawDraftCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: CardPalette,
  p: DraftSharePayload,
  theme: ShareTheme,
  tr: boolean,
) {
  const area = drawEditorialChrome(ctx, w, h, pal, theme, tr ? "Günlük Draft" : "Daily Draft", p.dateLabel, tr);
  const portrait = h > w;

  const [avatars, logos] = await Promise.all([
    Promise.all(p.players.map((pl) => (pl.playerId ? loadImageSafe(getPlayerHeadshotUrl(pl.playerId)) : Promise.resolve(null)))),
    Promise.all(p.players.map((pl) => (pl.team ? loadImageSafe(getTeamLogoUrl(pl.team, 64, theme === "dark")) : Promise.resolve(null)))),
  ]);

  const locale = tr ? "tr-TR" : "en-US";

  // Headline row (left: title, right: score/rank/prize only when meaningful)
  const headY = area.top + (portrait ? 26 : 16);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = pal.textPrimary;
  ctx.font = `800 ${portrait ? 44 : 34}px ${FONT_SANS}`;
  ctx.fillText(tr ? "Günün İlk 5'i" : "Starting Five", area.x, headY);

  // Right-side summary metric
  const hasPoints = p.totalPoints != null;
  const rightMain = hasPoints
    ? `${fmtNum(p.totalPoints!, tr)} ${tr ? "PUAN" : "PTS"}`
    : `${p.players.length} / 5 ${tr ? "OYUNCU" : "PLAYERS"}`;
  ctx.textAlign = "right";
  ctx.fillStyle = hasPoints ? pal.accent : pal.textSecondary;
  ctx.font = `800 ${portrait ? 38 : 30}px ${FONT_SANS}`;
  ctx.fillText(rightMain, area.right, headY - (p.rank != null || (p.prize != null && p.prize > 0) ? 10 : 0));

  const subParts: string[] = [];
  if (p.rank != null && p.entrants != null && p.entrants > 1) {
    subParts.push(tr ? `${p.rank}. sıra / ${p.entrants.toLocaleString(locale)}` : `#${p.rank} of ${p.entrants.toLocaleString(locale)}`);
  }
  if (p.prize != null && p.prize > 0) {
    subParts.push(`+${p.prize.toLocaleString(locale)} coin`);
  }
  if (subParts.length > 0) {
    ctx.fillStyle = p.prize && p.prize > 0 ? pal.success : pal.textMuted;
    ctx.font = `600 ${portrait ? 20 : 15}px ${FONT_SANS}`;
    ctx.fillText(subParts.join(" · "), area.right, headY + (portrait ? 26 : 20));
  }

  const contentTop = headY + (portrait ? 66 : 48);
  const availH = area.bottom - contentTop;

  if (!portrait) {
    // LANDSCAPE: 5 bold vertical player cards side-by-side!
    const count = Math.max(p.players.length, 1);
    const gap = 16;
    const cardW = (area.width - gap * (count - 1)) / count;
    const cardH = Math.min(410, availH);
    const startY = contentTop + Math.floor((availH - cardH) / 2);

    p.players.forEach((pl, idx) => {
      const cx = area.x + idx * (cardW + gap);
      const midX = cx + cardW / 2;

      fillRoundRect(ctx, cx, startY, cardW, cardH, 18, glassFill(theme), glassBorder(theme), 1.5);

      // Multiplier pill top-right inside card
      const multText = `${fmtNum(pl.multiplier, tr)}x`;
      const isValue = pl.multiplier >= 1.8;
      drawPill(
        ctx,
        multText,
        cx + cardW - 14,
        startY + 16,
        isValue ? pal.successBg : pal.surfaceAlt,
        isValue ? pal.success : pal.textSecondary,
        14,
        "right",
      );

      // Team logo top-left inside card
      if (pl.team) {
        drawTeamLogo(ctx, logos[idx], pl.team, cx + 28, startY + 30, 28, pal);
      }

      // Big centered headshot
      const avSize = 112;
      drawPlayerPortrait(ctx, avatars[idx], pl.name, pl.team, midX, startY + 132, avSize, pal);

      // Player name (2 lines: first name muted, last name bold)
      const parts = pl.name.split(" ");
      const firstName = parts.length > 1 ? parts.slice(0, -1).join(" ") : "";
      const lastName = parts[parts.length - 1] || pl.name;

      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      if (firstName) {
        ctx.fillStyle = pal.textSecondary;
        ctx.font = `500 16px ${FONT_SANS}`;
        drawTruncatedText(ctx, firstName, midX, startY + 218, cardW - 24, "center");
      }
      ctx.fillStyle = pal.textPrimary;
      ctx.font = `800 22px ${FONT_SANS}`;
      drawTruncatedText(ctx, lastName, midX, startY + (firstName ? 244 : 232), cardW - 20, "center");

      // Matchup
      ctx.fillStyle = pal.textMuted;
      ctx.font = `600 14px ${FONT_SANS}`;
      drawTruncatedText(ctx, pl.matchup || pl.team, midX, startY + 276, cardW - 20, "center");

      // Bottom score strip inside card
      const footY = startY + cardH - 58;
      ctx.strokeStyle = glassBorder(theme);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx + 18, footY - 18);
      ctx.lineTo(cx + cardW - 18, footY - 18);
      ctx.stroke();

      if (pl.weighted != null) {
        ctx.fillStyle = pal.textPrimary;
        ctx.font = `800 28px ${FONT_SANS}`;
        ctx.fillText(fmtNum(pl.weighted, tr), midX, footY + 6);
        ctx.fillStyle = pal.textMuted;
        ctx.font = `500 12px ${FONT_SANS}`;
        ctx.fillText(`${fmtNum(pl.fp ?? 0, tr)} × ${multText}`, midX, footY + 32);
      } else {
        ctx.fillStyle = pal.textMuted;
        ctx.font = `600 14px ${FONT_SANS}`;
        ctx.fillText(tr ? "MAÇ BEKLENİYOR" : "PRE-GAME", midX, footY + 14);
      }
    });
  } else {
    // PORTRAIT: 5 spacious broadcast rows
    const count = Math.max(p.players.length, 1);
    const gap = 22;
    const rowH = Math.min(182, Math.floor((availH - gap * (count - 1)) / count));
    const totalListH = rowH * count + gap * (count - 1);
    const startY = contentTop + Math.floor((availH - totalListH) / 2);

    p.players.forEach((pl, idx) => {
      const ry = startY + idx * (rowH + gap);
      const midY = ry + rowH / 2;

      fillRoundRect(ctx, area.x, ry, area.width, rowH, 20, glassFill(theme), glassBorder(theme), 1.5);

      const avSize = 96;
      drawPlayerPortrait(ctx, avatars[idx], pl.name, pl.team, area.x + 28 + avSize / 2, midY, avSize, pal);

      const textX = area.x + 28 + avSize + 24;
      ctx.textBaseline = "middle";
      ctx.fillStyle = pal.textPrimary;
      ctx.font = `700 30px ${FONT_SANS}`;
      drawTruncatedText(ctx, pl.name, textX, midY - 18, area.width * 0.44, "left");

      // Team logo + matchup
      if (pl.team) {
        drawTeamLogo(ctx, logos[idx], pl.team, textX + 14, midY + 22, 26, pal);
      }
      ctx.fillStyle = pal.textSecondary;
      ctx.font = `500 21px ${FONT_SANS}`;
      drawTruncatedText(ctx, pl.matchup || pl.team, textX + (pl.team ? 36 : 0), midY + 22, area.width * 0.40, "left");

      const multText = `${fmtNum(pl.multiplier, tr)}x`;
      const isValue = pl.multiplier >= 1.8;
      drawPill(
        ctx,
        multText,
        area.right - (pl.weighted != null ? 186 : 28),
        midY - 21,
        isValue ? pal.successBg : pal.surfaceAlt,
        isValue ? pal.success : pal.textSecondary,
        21,
        "right",
      );

      if (pl.weighted != null) {
        ctx.textAlign = "right";
        ctx.fillStyle = pal.textPrimary;
        ctx.font = `800 34px ${FONT_SANS}`;
        ctx.fillText(fmtNum(pl.weighted, tr), area.right - 28, midY - 14);
        ctx.fillStyle = pal.textMuted;
        ctx.font = `500 17px ${FONT_SANS}`;
        ctx.fillText(`${fmtNum(pl.fp ?? 0, tr)} × ${multText}`, area.right - 28, midY + 22);
      }
    });
  }
}

/* ─────────── 2. Stat Picks (2x2 bold grid in landscape, 4 big cards in portrait) ─────────── */

async function drawStatPickCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: CardPalette,
  p: StatPickSharePayload,
  theme: ShareTheme,
  tr: boolean,
) {
  const area = drawEditorialChrome(ctx, w, h, pal, theme, tr ? "İstatistik Tahmini" : "Stat Picks", p.dateLabel, tr);
  const portrait = h > w;

  const avatars = await Promise.all(
    p.picks.map((pk) => (pk.playerId ? loadImageSafe(getPlayerHeadshotUrl(pk.playerId)) : Promise.resolve(null))),
  );

  const headY = area.top + (portrait ? 26 : 16);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = pal.textPrimary;
  ctx.font = `800 ${portrait ? 44 : 34}px ${FONT_SANS}`;
  ctx.fillText(tr ? "Hedef Seçimlerim" : "Target Picks", area.x, headY);

  const locale = tr ? "tr-TR" : "en-US";
  const rightMain =
    p.hits != null
      ? `${p.hits} / ${p.totalPicks} ${tr ? "TUTTU" : "HIT"}`
      : `${p.picks.length} / ${p.totalPicks} ${tr ? "HEDEF" : "PICKS"}`;
  ctx.textAlign = "right";
  ctx.fillStyle = p.coins && p.coins > 0 ? pal.success : pal.accent;
  ctx.font = `800 ${portrait ? 38 : 30}px ${FONT_SANS}`;
  ctx.fillText(rightMain, area.right, headY - (p.coins && p.coins > 0 ? 10 : 0));

  if (p.coins != null && p.coins > 0) {
    ctx.fillStyle = pal.success;
    ctx.font = `700 ${portrait ? 22 : 16}px ${FONT_SANS}`;
    ctx.fillText(`+${p.coins.toLocaleString(locale)} coin`, area.right, headY + (portrait ? 24 : 18));
  }

  const contentTop = headY + (portrait ? 66 : 48);
  const availH = area.bottom - contentTop;

  if (!portrait) {
    // LANDSCAPE: 2x2 bold grid
    const cols = 2;
    const rows = Math.ceil(Math.max(p.picks.length, 1) / cols);
    const gapX = 20;
    const gapY = 20;
    const cellW = (area.width - gapX) / 2;
    const cellH = Math.min(190, Math.floor((availH - gapY * (rows - 1)) / rows));
    const totalH = cellH * rows + gapY * (rows - 1);
    const startY = contentTop + Math.floor((availH - totalH) / 2);

    p.picks.forEach((pk, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const cx = area.x + col * (cellW + gapX);
      const cy = startY + row * (cellH + gapY);
      const midY = cy + cellH / 2;

      fillRoundRect(ctx, cx, cy, cellW, cellH, 18, glassFill(theme), glassBorder(theme), 1.5);

      const avSize = 88;
      drawPlayerPortrait(ctx, avatars[idx], pk.playerName, pk.team, cx + 26 + avSize / 2, midY, avSize, pal);

      const tx = cx + 26 + avSize + 20;
      ctx.textBaseline = "middle";
      ctx.fillStyle = pal.textMuted;
      ctx.font = `700 14px ${FONT_SANS}`;
      drawTruncatedText(ctx, `${pk.statLabel.toUpperCase()} · ${pk.team}`, tx, cy + 44, cellW - 220, "left");

      ctx.fillStyle = pal.textPrimary;
      ctx.font = `800 24px ${FONT_SANS}`;
      drawTruncatedText(ctx, pk.playerName, tx, midY + 4, cellW - 220, "left");

      // Big target callout
      ctx.fillStyle = pal.accent;
      ctx.font = `700 18px ${FONT_SANS}`;
      ctx.textAlign = "left";
      ctx.fillText(`${tr ? "Hedef" : "Target"}: ${pk.target}+`, tx, cy + cellH - 42);

      // Right side: multiplier + hit/miss pill
      const multText = `${fmtNum(pk.multiplier, tr)}x`;
      drawPill(
        ctx,
        multText,
        cx + cellW - 22,
        cy + 28,
        pk.multiplier >= 1.5 ? pal.successBg : pal.surfaceAlt,
        pk.multiplier >= 1.5 ? pal.success : pal.textSecondary,
        16,
        "right",
      );

      const statusLabel =
        pk.hit === true
          ? `${pk.actual != null ? `${pk.actual} · ` : ""}${tr ? "Tuttu" : "Hit"}`
          : pk.hit === false
            ? `${pk.actual != null ? `${pk.actual} · ` : ""}${tr ? "Tutmadı" : "Miss"}`
            : tr
              ? "Bekliyor"
              : "Pending";
      const sBg = pk.hit === true ? pal.successBg : pk.hit === false ? pal.errorBg : pal.surfaceAlt;
      const sFg = pk.hit === true ? pal.success : pk.hit === false ? pal.error : pal.textMuted;
      drawPill(ctx, statusLabel, cx + cellW - 22, cy + cellH - 60, sBg, sFg, 15, "right");
    });
  } else {
    // PORTRAIT: 4 generous horizontal cards
    const count = Math.max(p.picks.length, 1);
    const gap = 24;
    const rowH = Math.min(220, Math.floor((availH - gap * (count - 1)) / count));
    const totalH = rowH * count + gap * (count - 1);
    const startY = contentTop + Math.floor((availH - totalH) / 2);

    p.picks.forEach((pk, idx) => {
      const ry = startY + idx * (rowH + gap);
      const midY = ry + rowH / 2;

      fillRoundRect(ctx, area.x, ry, area.width, rowH, 20, glassFill(theme), glassBorder(theme), 1.5);

      const avSize = 104;
      drawPlayerPortrait(ctx, avatars[idx], pk.playerName, pk.team, area.x + 28 + avSize / 2, midY, avSize, pal);

      const tx = area.x + 28 + avSize + 24;
      ctx.textBaseline = "middle";
      ctx.fillStyle = pal.textMuted;
      ctx.font = `700 18px ${FONT_SANS}`;
      ctx.textAlign = "left";
      ctx.fillText(`${pk.statLabel.toUpperCase()} · ${pk.team}`, tx, midY - 40);

      ctx.fillStyle = pal.textPrimary;
      ctx.font = `800 32px ${FONT_SANS}`;
      drawTruncatedText(ctx, pk.playerName, tx, midY + 2, area.width * 0.44, "left");

      ctx.fillStyle = pal.accent;
      ctx.font = `700 22px ${FONT_SANS}`;
      ctx.fillText(`${tr ? "Hedef" : "Target"}: ${pk.target}+`, tx, midY + 42);

      const multText = `${fmtNum(pk.multiplier, tr)}x`;
      drawPill(
        ctx,
        multText,
        area.right - 28,
        midY - 46,
        pk.multiplier >= 1.5 ? pal.successBg : pal.surfaceAlt,
        pk.multiplier >= 1.5 ? pal.success : pal.textSecondary,
        21,
        "right",
      );

      const statusLabel =
        pk.hit === true
          ? `${pk.actual != null ? `${pk.actual} · ` : ""}${tr ? "Tuttu" : "Hit"}`
          : pk.hit === false
            ? `${pk.actual != null ? `${pk.actual} · ` : ""}${tr ? "Tutmadı" : "Miss"}`
            : tr
              ? "Bekliyor"
              : "Pending";
      const sBg = pk.hit === true ? pal.successBg : pk.hit === false ? pal.errorBg : pal.surfaceAlt;
      const sFg = pk.hit === true ? pal.success : pk.hit === false ? pal.error : pal.textMuted;
      drawPill(ctx, statusLabel, area.right - 28, midY + 8, sBg, sFg, 20, "right");
    });
  }
}

/* ─────────── 3. Pick'em Ticket Card ─────────── */

async function drawPickemCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: CardPalette,
  p: PickemSharePayload,
  theme: ShareTheme,
  tr: boolean,
) {
  const area = drawEditorialChrome(ctx, w, h, pal, theme, tr ? "Tahmin Oyunu" : "Pick'em", p.dateLabel, tr);
  const portrait = h > w;

  const [awayImg, homeImg] = await Promise.all([
    loadImageSafe(getTeamLogoUrl(p.awayTeam, 128, theme === "dark")),
    loadImageSafe(getTeamLogoUrl(p.homeTeam, 128, theme === "dark")),
  ]);

  const logoSize = portrait ? 168 : 128;
  const centerX = area.x + area.width * 0.5;
  const leftX = area.x + area.width * 0.22;
  const rightX = area.x + area.width * 0.78;
  const matchupY = area.top + (portrait ? 210 : 126);

  drawTeamLogo(ctx, awayImg, p.awayTeam, leftX, matchupY, logoSize, pal);
  drawTeamLogo(ctx, homeImg, p.homeTeam, rightX, matchupY, logoSize, pal);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = pal.textPrimary;
  ctx.font = `800 ${portrait ? 34 : 26}px ${FONT_SANS}`;
  drawTruncatedText(ctx, p.awayName, leftX, matchupY + logoSize / 2 + 34, area.width * 0.36, "center");
  drawTruncatedText(ctx, p.homeName, rightX, matchupY + logoSize / 2 + 34, area.width * 0.36, "center");

  ctx.fillStyle = p.finalScore ? pal.textPrimary : pal.textMuted;
  ctx.font = `800 ${portrait ? 64 : 48}px ${FONT_SANS}`;
  ctx.fillText(p.finalScore || "VS", centerX, matchupY);

  // Bold pick ticket card
  const boxTop = matchupY + logoSize / 2 + (portrait ? 120 : 82);
  const boxH = Math.min(portrait ? 440 : 218, area.bottom - boxTop);

  fillRoundRect(ctx, area.x, boxTop, area.width, boxH, 22, glassFill(theme), glassBorder(theme), 1.5);

  const statusText =
    p.status === "won"
      ? tr
        ? "KAZANDI"
        : "WON"
      : p.status === "lost"
        ? tr
          ? "KAYBETTİ"
          : "LOST"
        : p.status === "void"
          ? tr
            ? "İADE"
            : "VOID"
          : tr
            ? "SEÇİMİM"
            : "MY PICK";
  const statusBg =
    p.status === "won" ? pal.successBg : p.status === "lost" ? pal.errorBg : p.status === "void" ? pal.warningBg : pal.accentSoft;
  const statusFg =
    p.status === "won" ? pal.success : p.status === "lost" ? pal.error : p.status === "void" ? pal.warning : pal.accent;

  drawPill(ctx, statusText, centerX, boxTop + (portrait ? 44 : 24), statusBg, statusFg, portrait ? 20 : 14, "center");

  const lineLabel =
    p.market === "spread" && p.line != null
      ? `${p.pickedTeamName} (${p.line > 0 ? `+${p.line}` : p.line})`
      : `${p.pickedTeamName} · ${tr ? "Kazanan" : "Winner"}`;

  ctx.fillStyle = pal.textPrimary;
  ctx.font = `800 ${portrait ? 44 : 34}px ${FONT_SANS}`;
  drawTruncatedText(ctx, lineLabel, centerX, boxTop + (portrait ? 164 : 96), area.width - 56, "center");

  // Metrics strip
  const statsY = boxTop + (portrait ? 316 : 162);
  const locale = tr ? "tr-TR" : "en-US";
  const potential = p.payout ?? Math.round(p.stake * p.odds);
  const metrics = [
    { label: tr ? "ORAN" : "ODDS", value: `${fmtNum(p.odds, tr, 2)}x` },
    { label: tr ? "BAHİS" : "STAKE", value: `${p.stake.toLocaleString(locale)} coin` },
    {
      label: p.status === "won" ? (tr ? "KAZANÇ" : "WON") : tr ? "OLASI KAZANÇ" : "PAYOUT",
      value: `${potential.toLocaleString(locale)} coin`,
    },
  ];
  const mColW = area.width / 3;
  metrics.forEach((m, i) => {
    const mx = area.x + mColW * i + mColW / 2;
    ctx.fillStyle = pal.textMuted;
    ctx.font = `700 ${portrait ? 16 : 13}px ${FONT_SANS}`;
    ctx.fillText(m.label, mx, statsY - (portrait ? 22 : 14));

    ctx.fillStyle = i === 2 && p.status === "won" ? pal.success : pal.textPrimary;
    ctx.font = `800 ${portrait ? 32 : 22}px ${FONT_SANS}`;
    ctx.fillText(m.value, mx, statsY + (portrait ? 18 : 12));
  });
}

/* ─────────── 4. Model Forecast Card ─────────── */

async function drawModelPredictionCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: CardPalette,
  p: ModelPredictionSharePayload,
  theme: ShareTheme,
  tr: boolean,
) {
  const awayCol = teamColor(p.awayTeam, pal.accent);
  const homeCol = teamColor(p.homeTeam, pal.accent);
  const area = drawEditorialChrome(ctx, w, h, pal, theme, tr ? "Model Tahmini" : "Model Forecast", p.dateLabel, tr);
  const portrait = h > w;

  const [awayImg, homeImg] = await Promise.all([
    loadImageSafe(getTeamLogoUrl(p.awayTeam, 128, theme === "dark")),
    loadImageSafe(getTeamLogoUrl(p.homeTeam, 128, theme === "dark")),
  ]);

  const logoSize = portrait ? 172 : 136;
  const centerX = area.x + area.width * 0.5;
  const leftX = area.x + area.width * 0.21;
  const rightX = area.x + area.width * 0.79;
  const topY = area.top + (portrait ? 240 : 142);

  drawTeamLogo(ctx, awayImg, p.awayTeam, leftX, topY, logoSize, pal);
  drawTeamLogo(ctx, homeImg, p.homeTeam, rightX, topY, logoSize, pal);

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = pal.textPrimary;
  ctx.font = `800 ${portrait ? 34 : 26}px ${FONT_SANS}`;
  drawTruncatedText(ctx, p.awayName, leftX, topY + logoSize / 2 + 34, area.width * 0.34, "center");
  drawTruncatedText(ctx, p.homeName, rightX, topY + logoSize / 2 + 34, area.width * 0.34, "center");

  // Projected score hero
  ctx.fillStyle = pal.textMuted;
  ctx.font = `700 ${portrait ? 18 : 14}px ${FONT_SANS}`;
  ctx.fillText(tr ? "BEKLENEN SKOR" : "PROJECTED SCORE", centerX, topY - (portrait ? 64 : 52));

  const aScore = Math.round(p.predAwayScore);
  const hScore = Math.round(p.predHomeScore);
  const gap = portrait ? 28 : 22;
  ctx.font = `800 ${portrait ? 92 : 78}px ${FONT_SANS}`;
  ctx.textAlign = "right";
  ctx.fillStyle = aScore >= hScore ? pal.textPrimary : pal.textSecondary;
  ctx.fillText(String(aScore), centerX - gap, topY + 12);

  ctx.textAlign = "center";
  ctx.fillStyle = pal.textMuted;
  ctx.font = `600 ${portrait ? 54 : 44}px ${FONT_SANS}`;
  ctx.fillText("—", centerX, topY + 6);

  ctx.textAlign = "left";
  ctx.font = `800 ${portrait ? 92 : 78}px ${FONT_SANS}`;
  ctx.fillStyle = hScore >= aScore ? pal.textPrimary : pal.textSecondary;
  ctx.fillText(String(hScore), centerX + gap, topY + 12);

  // Win probability panel
  const barBoxY = topY + logoSize / 2 + (portrait ? 140 : 94);
  const barBoxH = Math.min(portrait ? 310 : 172, area.bottom - barBoxY);
  fillRoundRect(ctx, area.x, barBoxY, area.width, barBoxH, 20, glassFill(theme), glassBorder(theme), 1.5);

  const awayPct = Math.round(p.awayWinProb * 100);
  const homePct = 100 - awayPct;

  ctx.textAlign = "center";
  ctx.fillStyle = pal.textMuted;
  ctx.font = `700 ${portrait ? 18 : 14}px ${FONT_SANS}`;
  ctx.fillText(tr ? "KAZANMA OLASILIĞI" : "WIN PROBABILITY", centerX, barBoxY + (portrait ? 48 : 32));

  const barX = area.x + 40;
  const barW = area.width - 80;
  const barY = barBoxY + (portrait ? 124 : 74);
  const barH = portrait ? 34 : 26;

  const splitW = Math.max(barH, Math.min(barW - barH, Math.round((barW * awayPct) / 100)));
  ctx.save();
  roundRectPath(ctx, barX, barY, barW, barH, barH / 2);
  ctx.clip();
  ctx.fillStyle = awayCol;
  ctx.fillRect(barX, barY, splitW - 3, barH);
  ctx.fillStyle = homeCol;
  ctx.fillRect(barX + splitW + 3, barY, barW - splitW - 3, barH);
  ctx.restore();

  ctx.textAlign = "left";
  ctx.fillStyle = awayPct >= homePct ? pal.textPrimary : pal.textSecondary;
  ctx.font = `800 ${portrait ? 42 : 30}px ${FONT_SANS}`;
  ctx.fillText(`${awayPct}%`, barX, barY + barH + (portrait ? 56 : 38));
  ctx.fillStyle = pal.textMuted;
  ctx.font = `700 ${portrait ? 22 : 16}px ${FONT_SANS}`;
  ctx.fillText(p.awayTeam, barX + (portrait ? 104 : 76), barY + barH + (portrait ? 58 : 40));

  ctx.textAlign = "right";
  ctx.fillStyle = homePct >= awayPct ? pal.textPrimary : pal.textSecondary;
  ctx.font = `800 ${portrait ? 42 : 30}px ${FONT_SANS}`;
  ctx.fillText(`${homePct}%`, barX + barW, barY + barH + (portrait ? 56 : 38));
  ctx.fillStyle = pal.textMuted;
  ctx.font = `700 ${portrait ? 22 : 16}px ${FONT_SANS}`;
  ctx.fillText(p.homeTeam, barX + barW - (portrait ? 104 : 76), barY + barH + (portrait ? 58 : 40));
}

/* ─────────── 5. Player Comparison Card (Dual headshots + visual comparison bars) ─────────── */

async function drawPlayerCompareCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: CardPalette,
  p: PlayerCompareSharePayload,
  theme: ShareTheme,
  tr: boolean,
) {
  const c1 = teamColor(p.p1.team, pal.accent);
  const c2 = teamColor(p.p2.team, pal.accent);
  const area = drawEditorialChrome(ctx, w, h, pal, theme, tr ? "Oyuncu Karşılaştırma" : "Player Comparison", p.season, tr);
  const portrait = h > w;

  const [img1, img2, logo1, logo2] = await Promise.all([
    p.p1.playerId ? loadImageSafe(getPlayerHeadshotUrl(p.p1.playerId)) : Promise.resolve(null),
    p.p2.playerId ? loadImageSafe(getPlayerHeadshotUrl(p.p2.playerId)) : Promise.resolve(null),
    p.p1.team ? loadImageSafe(getTeamLogoUrl(p.p1.team, 64, theme === "dark")) : Promise.resolve(null),
    p.p2.team ? loadImageSafe(getTeamLogoUrl(p.p2.team, 64, theme === "dark")) : Promise.resolve(null),
  ]);

  const midX = area.x + area.width / 2;
  const headerH = portrait ? 230 : 124;
  const avSize = portrait ? 116 : 84;
  const hy = area.top + headerH / 2;

  drawPlayerPortrait(ctx, img1, p.p1.name, p.p1.team, area.x + avSize / 2, hy, avSize, pal);
  drawPlayerPortrait(ctx, img2, p.p2.name, p.p2.team, area.right - avSize / 2, hy, avSize, pal);

  ctx.textBaseline = "middle";
  ctx.fillStyle = pal.textPrimary;
  ctx.font = `800 ${portrait ? 30 : 24}px ${FONT_SANS}`;
  drawTruncatedText(ctx, p.p1.name, area.x + avSize + 20, hy - 16, area.width * 0.30, "left");
  drawTruncatedText(ctx, p.p2.name, area.right - avSize - 20, hy - 16, area.width * 0.30, "right");

  // Team logos + abbrs under names
  if (p.p1.team) {
    drawTeamLogo(ctx, logo1, p.p1.team, area.x + avSize + 32, hy + 20, 24, pal);
    ctx.textAlign = "left";
    ctx.fillStyle = pal.textSecondary;
    ctx.font = `700 ${portrait ? 20 : 16}px ${FONT_SANS}`;
    ctx.fillText(p.p1.team, area.x + avSize + 52, hy + 20);
  }
  if (p.p2.team) {
    drawTeamLogo(ctx, logo2, p.p2.team, area.right - avSize - 32, hy + 20, 24, pal);
    ctx.textAlign = "right";
    ctx.fillStyle = pal.textSecondary;
    ctx.font = `700 ${portrait ? 20 : 16}px ${FONT_SANS}`;
    ctx.fillText(p.p2.team, area.right - avSize - 52, hy + 20);
  }

  // Center category lead score
  ctx.textAlign = "center";
  ctx.fillStyle = pal.textMuted;
  ctx.font = `700 ${portrait ? 15 : 12}px ${FONT_SANS}`;
  ctx.fillText(tr ? "ÜSTÜNLÜK" : "LEAD", midX, hy - (portrait ? 32 : 24));
  ctx.fillStyle = pal.textPrimary;
  ctx.font = `800 ${portrait ? 46 : 34}px ${FONT_SANS}`;
  ctx.fillText(`${p.p1.wins} — ${p.p2.wins}`, midX, hy + (portrait ? 12 : 8));

  // Stat comparison rows with visual mirrored bars
  // Every row the user kept: one column, or two in landscape beyond seven rows; rows shrink to fit.
  const rowsTop = area.top + headerH + (portrait ? 28 : 16);
  const visible = p.rows;
  const cols = !portrait && visible.length > 7 ? 2 : 1;
  const perCol = Math.max(Math.ceil(visible.length / cols), 1);
  const availH = area.bottom - rowsTop;
  const gap = perCol > 8 ? (portrait ? 8 : 6) : portrait ? 18 : 10;
  const colGap = 20;
  const colW = (area.width - colGap * (cols - 1)) / cols;
  const rowH = Math.min(portrait ? 96 : 56, Math.floor((availH - gap * (perCol - 1)) / perCol));
  const totalH = rowH * perCol + gap * (perCol - 1);
  const startY = rowsTop + Math.floor((availH - totalH) / 2);
  const compact = rowH < (portrait ? 70 : 46);

  const parseNum = (s: string) => parseFloat(s.replace(/[^0-9.-]/g, "")) || 0;

  visible.forEach((r, idx) => {
    const col = Math.floor(idx / perCol);
    const rx = area.x + col * (colW + colGap);
    const rRight = rx + colW;
    const cMid = rx + colW / 2;
    const ry = startY + (idx % perCol) * (rowH + gap);
    const my = ry + rowH / 2;
    fillRoundRect(ctx, rx, ry, colW, rowH, compact ? 10 : 14, glassFill(theme), glassBorder(theme), 1);

    const n1 = parseNum(r.v1);
    const n2 = parseNum(r.v2);
    const maxV = Math.max(Math.abs(n1), Math.abs(n2), 0.001);

    // Center label
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.fillStyle = pal.textMuted;
    const labelHalf = cols > 1 ? 62 : portrait ? 86 : 72;
    fitFont(ctx, r.label.toUpperCase(), 700, compact ? (portrait ? 17 : 13) : portrait ? 19 : 14, 10, labelHalf * 2 - 12);
    ctx.fillText(r.label.toUpperCase(), cMid, my);

    // Values
    const valSize = compact ? (portrait ? 24 : 18) : portrait ? 28 : 21;
    const pad = cols > 1 ? 16 : 24;
    ctx.textAlign = "left";
    ctx.fillStyle = r.winner === 1 ? pal.textPrimary : pal.textSecondary;
    ctx.font = `${r.winner === 1 ? 800 : 600} ${valSize}px ${FONT_SANS}`;
    ctx.fillText(r.v1, rx + pad, my);

    ctx.textAlign = "right";
    ctx.fillStyle = r.winner === 2 ? pal.textPrimary : pal.textSecondary;
    ctx.font = `${r.winner === 2 ? 800 : 600} ${valSize}px ${FONT_SANS}`;
    ctx.fillText(r.v2, rRight - pad, my);

    // Mirrored mini bars between value and center label
    const barMaxW = colW * (cols > 1 ? 0.16 : 0.22);
    const barH = compact ? 6 : portrait ? 10 : 8;
    const barY = my - barH / 2;
    const leftBarEnd = cMid - labelHalf;
    const rightBarStart = cMid + labelHalf;

    const w1 = Math.max(8, Math.round((Math.abs(n1) / maxV) * barMaxW));
    const w2 = Math.max(8, Math.round((Math.abs(n2) / maxV) * barMaxW));

    fillRoundRect(ctx, leftBarEnd - barMaxW, barY, barMaxW, barH, barH / 2, pal.surfaceAlt);
    fillRoundRect(ctx, leftBarEnd - w1, barY, w1, barH, barH / 2, r.winner === 1 ? c1 : pal.borderStrong);

    fillRoundRect(ctx, rightBarStart, barY, barMaxW, barH, barH / 2, pal.surfaceAlt);
    fillRoundRect(ctx, rightBarStart, barY, w2, barH, barH / 2, r.winner === 2 ? c2 : pal.borderStrong);
  });
}

/* ─────────── 6. Game Score Broadcast Card ─────────── */

async function drawGameScoreCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: CardPalette,
  p: GameScoreSharePayload,
  theme: ShareTheme,
  tr: boolean,
) {
  const area = drawEditorialChrome(ctx, w, h, pal, theme, tr ? "Maç Skoru" : "Game Score", p.dateLabel, tr);
  const portrait = h > w;

  const [awayImg, homeImg] = await Promise.all([
    loadImageSafe(getTeamLogoUrl(p.awayTeam, 256, theme === "dark")),
    loadImageSafe(getTeamLogoUrl(p.homeTeam, 256, theme === "dark")),
  ]);

  const hasQuarters = Boolean(p.quarters && p.quarters.length > 0);

  // Vertically balance hero depending on whether quarter scores exist
  const logoSize = portrait ? 184 : 156;
  const centerX = area.x + area.width * 0.5;
  const leftX = area.x + area.width * 0.21;
  const rightX = area.x + area.width * 0.79;

  const heroY = portrait
    ? hasQuarters
      ? area.top + 320
      : area.top + (area.bottom - area.top) * 0.46
    : hasQuarters
      ? area.top + 150
      : area.top + (area.bottom - area.top) * 0.46;

  drawTeamLogo(ctx, awayImg, p.awayTeam, leftX, heroY, logoSize, pal);
  drawTeamLogo(ctx, homeImg, p.homeTeam, rightX, heroY, logoSize, pal);

  const awayWon = p.awayScore > p.homeScore;
  const homeWon = p.homeScore > p.awayScore;

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = awayWon ? pal.textPrimary : pal.textSecondary;
  ctx.font = `800 ${portrait ? 34 : 28}px ${FONT_SANS}`;
  drawTruncatedText(ctx, p.awayName, leftX, heroY + logoSize / 2 + 34, area.width * 0.34, "center");

  ctx.fillStyle = homeWon ? pal.textPrimary : pal.textSecondary;
  drawTruncatedText(ctx, p.homeName, rightX, heroY + logoSize / 2 + 34, area.width * 0.34, "center");

  if (p.awayRecord || p.homeRecord) {
    ctx.fillStyle = pal.textMuted;
    ctx.font = `600 ${portrait ? 22 : 17}px ${FONT_SANS}`;
    if (p.awayRecord) ctx.fillText(p.awayRecord, leftX, heroY + logoSize / 2 + 66);
    if (p.homeRecord) ctx.fillText(p.homeRecord, rightX, heroY + logoSize / 2 + 66);
  }

  // Status pill + massive broadcast score
  drawPill(
    ctx,
    p.statusLabel.toUpperCase(),
    centerX,
    heroY - (portrait ? 104 : 84),
    glassFill(theme),
    pal.textSecondary,
    portrait ? 18 : 14,
    "center",
    glassBorder(theme),
  );

  const scoreGap = portrait ? 32 : 28;
  ctx.font = `800 ${portrait ? 112 : 96}px ${FONT_SANS}`;
  ctx.textAlign = "right";
  ctx.fillStyle = awayWon ? pal.textPrimary : pal.textMuted;
  ctx.fillText(String(p.awayScore), centerX - scoreGap, heroY + 12);

  ctx.textAlign = "center";
  ctx.fillStyle = pal.textMuted;
  ctx.font = `500 ${portrait ? 56 : 44}px ${FONT_SANS}`;
  ctx.fillText("—", centerX, heroY + 6);

  ctx.textAlign = "left";
  ctx.font = `800 ${portrait ? 112 : 96}px ${FONT_SANS}`;
  ctx.fillStyle = homeWon ? pal.textPrimary : pal.textMuted;
  ctx.fillText(String(p.homeScore), centerX + scoreGap, heroY + 12);

  // Bottom blocks anchored cleanly above footer
  const cursorY = heroY + logoSize / 2 + (p.awayRecord || p.homeRecord ? (portrait ? 128 : 96) : portrait ? 100 : 76);

  if (hasQuarters && p.quarters) {
    const qH = portrait ? 168 : 104;
    fillRoundRect(ctx, area.x, cursorY, area.width, qH, 16, glassFill(theme), glassBorder(theme), 1.5);

    const cols = p.quarters.length + 2;
    const teamColW = area.width * 0.24;
    const numColW = (area.width - teamColW) / (cols - 1);
    const r1 = cursorY + qH * 0.24;
    const r2 = cursorY + qH * 0.56;
    const r3 = cursorY + qH * 0.84;

    ctx.textBaseline = "middle";
    ctx.font = `700 ${portrait ? 18 : 13}px ${FONT_SANS}`;
    ctx.fillStyle = pal.textMuted;
    ctx.textAlign = "left";
    ctx.fillText(tr ? "TAKIM" : "TEAM", area.x + 26, r1);
    p.quarters.forEach((q, idx) => {
      ctx.textAlign = "center";
      ctx.fillText(q.label, area.x + teamColW + numColW * idx + numColW / 2, r1);
    });
    ctx.textAlign = "center";
    ctx.fillText("T", area.x + teamColW + numColW * p.quarters.length + numColW / 2, r1);

    // Away row
    ctx.textAlign = "left";
    ctx.fillStyle = awayWon ? pal.textPrimary : pal.textSecondary;
    ctx.font = `800 ${portrait ? 22 : 16}px ${FONT_SANS}`;
    ctx.fillText(p.awayTeam, area.x + 26, r2);
    ctx.font = `600 ${portrait ? 22 : 16}px ${FONT_SANS}`;
    ctx.fillStyle = pal.textSecondary;
    p.quarters.forEach((q, idx) => {
      ctx.textAlign = "center";
      ctx.fillText(String(q.away), area.x + teamColW + numColW * idx + numColW / 2, r2);
    });
    ctx.textAlign = "center";
    ctx.font = `800 ${portrait ? 22 : 16}px ${FONT_SANS}`;
    ctx.fillStyle = awayWon ? pal.textPrimary : pal.textSecondary;
    ctx.fillText(String(p.awayScore), area.x + teamColW + numColW * p.quarters.length + numColW / 2, r2);

    // Home row
    ctx.textAlign = "left";
    ctx.fillStyle = homeWon ? pal.textPrimary : pal.textSecondary;
    ctx.font = `800 ${portrait ? 22 : 16}px ${FONT_SANS}`;
    ctx.fillText(p.homeTeam, area.x + 26, r3);
    ctx.font = `600 ${portrait ? 22 : 16}px ${FONT_SANS}`;
    ctx.fillStyle = pal.textSecondary;
    p.quarters.forEach((q, idx) => {
      ctx.textAlign = "center";
      ctx.fillText(String(q.home), area.x + teamColW + numColW * idx + numColW / 2, r3);
    });
    ctx.textAlign = "center";
    ctx.font = `800 ${portrait ? 22 : 16}px ${FONT_SANS}`;
    ctx.fillStyle = homeWon ? pal.textPrimary : pal.textSecondary;
    ctx.fillText(String(p.homeScore), area.x + teamColW + numColW * p.quarters.length + numColW / 2, r3);
  }
}

/* ─────────── 7. Player Profile Card ─────────── */

async function drawPlayerProfileCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: CardPalette,
  p: PlayerProfileSharePayload,
  theme: ShareTheme,
  tr: boolean,
) {
  const area = drawEditorialChrome(ctx, w, h, pal, theme, tr ? "Oyuncu Profili" : "Player Profile", p.season, tr);
  const portrait = h > w;

  const [avatar, logo] = await Promise.all([
    loadImageSafe(getPlayerHeadshotUrl(p.playerId)),
    p.team ? loadImageSafe(getTeamLogoUrl(p.team, 128, theme === "dark")) : Promise.resolve(null),
  ]);

  // Identity header
  const avSize = portrait ? 168 : 132;
  const headTop = area.top + (portrait ? 28 : 16);
  const avCx = area.x + avSize / 2;
  const avCy = headTop + avSize / 2;

  drawPlayerPortrait(ctx, avatar, p.name, p.team, avCx, avCy, avSize, pal);

  const tx = area.x + avSize + (portrait ? 34 : 28);
  const maxTextW = area.right - tx - (portrait ? 16 : 90);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = pal.textPrimary;
  ctx.font = `800 ${portrait ? 48 : 40}px ${FONT_SANS}`;
  drawTruncatedText(ctx, p.name, tx, avCy - (portrait ? 34 : 26), maxTextW, "left");

  // Team logo + name + position
  const subY = avCy + (portrait ? 16 : 12);
  if (p.team) {
    drawTeamLogo(ctx, logo, p.team, tx + 14, subY, 28, pal);
  }
  const teamLine = [p.teamName || p.team, p.position].filter(Boolean).join(" · ");
  ctx.fillStyle = pal.textSecondary;
  ctx.font = `600 ${portrait ? 24 : 20}px ${FONT_SANS}`;
  drawTruncatedText(ctx, teamLine, tx + (p.team ? 38 : 0), subY, maxTextW - 40, "left");

  if (p.bio) {
    ctx.fillStyle = pal.textMuted;
    ctx.font = `500 ${portrait ? 19 : 15}px ${FONT_SANS}`;
    drawTruncatedText(ctx, p.bio, tx, avCy + (portrait ? 56 : 44), maxTextW, "left");
  }

  // Games played pill on right (landscape)
  if (!portrait && p.gamesPlayed != null) {
    drawPill(
      ctx,
      `${p.gamesPlayed} ${tr ? "MAÇ" : "GP"}`,
      area.right,
      avCy - 18,
      glassFill(theme),
      pal.textSecondary,
      16,
      "right",
      glassBorder(theme),
    );
  }

  // Stat grid (4x2 in landscape, 2x4 in portrait)
  const gridTop = headTop + avSize + (portrait ? 56 : 36);
  const availH = area.bottom - gridTop;
  if (p.statGroups && p.statGroups.length > 0) {
    const panelH = Math.min(availH, portrait ? 760 : 320);
    drawStatPanel(ctx, p.statGroups, area.x, gridTop, area.width, panelH, pal, theme, portrait);
    return;
  }
  const cols = portrait ? 2 : 4;
  const stats = p.stats.slice(0, 8);
  const rows = Math.ceil(Math.max(stats.length, 1) / cols);
  const gap = portrait ? 22 : 16;
  const cellW = (area.width - gap * (cols - 1)) / cols;
  const cellH = Math.min(portrait ? 185 : 148, Math.floor((availH - gap * (rows - 1)) / rows));
  const totalH = cellH * rows + gap * (rows - 1);
  const startY = gridTop + Math.floor((availH - totalH) / 2);

  stats.forEach((st, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const cx = area.x + col * (cellW + gap);
    const cy = startY + row * (cellH + gap);

    fillRoundRect(ctx, cx, cy, cellW, cellH, 16, glassFill(theme), glassBorder(theme), 1.5);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = pal.textMuted;
    ctx.font = `700 ${portrait ? 20 : 15}px ${FONT_SANS}`;
    ctx.fillText(st.label.toUpperCase(), cx + cellW / 2, cy + cellH * 0.34);

    ctx.fillStyle = pal.textPrimary;
    ctx.font = `800 ${portrait ? 48 : 38}px ${FONT_SANS}`;
    ctx.fillText(st.value, cx + cellW / 2, cy + cellH * 0.68);
  });
}

/* ─────────── Season stats panel (team and player profile) ─────────── */

/** Largest font size (down to `min`) at which `text` fits in `maxW`. */
function fitFont(ctx: CanvasRenderingContext2D, text: string, weight: number, size: number, min: number, maxW: number) {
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
function drawStatPanel(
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

async function drawTeamProfileCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: CardPalette,
  p: TeamProfileSharePayload,
  theme: ShareTheme,
  tr: boolean,
) {
  const area = drawEditorialChrome(ctx, w, h, pal, theme, tr ? "Takım Profili" : "Team Profile", p.season, tr);
  const portrait = h > w;

  const [logo, leaderImgs] = await Promise.all([
    loadImageSafe(getTeamLogoUrl(p.team, 256, theme === "dark")),
    Promise.all(
      p.leaders.slice(0, 3).map((l) => (l.playerId ? loadImageSafe(getPlayerHeadshotUrl(l.playerId)) : Promise.resolve(null))),
    ),
  ]);

  const groups = p.statGroups && p.statGroups.length > 0 ? p.statGroups : null;

  // Team header
  const logoSize = groups ? (portrait ? 140 : 84) : portrait ? 160 : 124;
  const headTop = area.top + (portrait ? 24 : 14);
  const ly = headTop + logoSize / 2;
  drawTeamLogo(ctx, logo, p.team, area.x + logoSize / 2, ly, logoSize, pal);

  const tx = area.x + logoSize + (portrait ? 32 : 28);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = pal.textPrimary;
  ctx.font = `800 ${portrait ? 46 : 38}px ${FONT_SANS}`;
  drawTruncatedText(ctx, p.teamName, tx, ly - (portrait ? 24 : 18), area.right - tx - (portrait ? 0 : 180), "left");

  const metaLine = [p.conference, p.record, p.streak].filter(Boolean).join(" · ");
  if (metaLine) {
    ctx.fillStyle = pal.textSecondary;
    ctx.font = `600 ${portrait ? 26 : 20}px ${FONT_SANS}`;
    drawTruncatedText(ctx, metaLine, tx, ly + (portrait ? 24 : 20), area.right - tx, "left");
  }

  // Record callout on right in landscape
  if (!portrait && p.record) {
    ctx.textAlign = "right";
    ctx.fillStyle = pal.textPrimary;
    ctx.font = `800 44px ${FONT_SANS}`;
    ctx.fillText(p.record, area.right, ly);
  }

  // Team KPI strip, or the season stats panel with league ranks
  const kpiTop = headTop + logoSize + (groups ? (portrait ? 40 : 18) : portrait ? 48 : 30);
  const kpiH = groups ? (portrait ? 460 : 246) : portrait ? 160 : 112;
  const stats = p.stats.slice(0, 4);
  if (groups) {
    drawStatPanel(ctx, groups, area.x, kpiTop, area.width, kpiH, pal, theme, portrait);
  } else if (stats.length > 0) {
    const gap = 16;
    const cellW = (area.width - gap * (stats.length - 1)) / stats.length;
    stats.forEach((st, idx) => {
      const cx = area.x + idx * (cellW + gap);
      fillRoundRect(ctx, cx, kpiTop, cellW, kpiH, 16, glassFill(theme), glassBorder(theme), 1.5);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = pal.textMuted;
      ctx.font = `700 ${portrait ? 18 : 14}px ${FONT_SANS}`;
      ctx.fillText(st.label.toUpperCase(), cx + cellW / 2, kpiTop + kpiH * 0.32);

      ctx.fillStyle = pal.textPrimary;
      ctx.font = `800 ${portrait ? 40 : 32}px ${FONT_SANS}`;
      ctx.fillText(st.value, cx + cellW / 2, kpiTop + kpiH * 0.68);
    });
  }

  // Team leaders
  const leaders = p.leaders.slice(0, 3);
  if (leaders.length > 0) {
    const leadTitleY = kpiTop + kpiH + (groups ? (portrait ? 44 : 24) : portrait ? 56 : 36);
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = pal.textMuted;
    ctx.font = `700 ${portrait ? 18 : 14}px ${FONT_SANS}`;
    ctx.fillText((tr ? "Takım Liderleri" : "Team Leaders").toUpperCase(), area.x, leadTitleY);

    const listTop = leadTitleY + (groups ? (portrait ? 26 : 16) : portrait ? 28 : 20);
    const availH = area.bottom - listTop;

    if (!portrait) {
      const gap = 16;
      const cw = (area.width - gap * (leaders.length - 1)) / leaders.length;
      const ch = Math.min(130, availH);
      leaders.forEach((l, idx) => {
        const cx = area.x + idx * (cw + gap);
        const my = listTop + ch / 2;
        fillRoundRect(ctx, cx, listTop, cw, ch, 16, glassFill(theme), glassBorder(theme), 1.5);
        const avS = 68;
        drawPlayerPortrait(ctx, leaderImgs[idx], l.name, p.team, cx + 22 + avS / 2, my, avS, pal);
        const lx = cx + 22 + avS + 16;
        ctx.textAlign = "left";
        ctx.fillStyle = pal.textPrimary;
        ctx.font = `700 20px ${FONT_SANS}`;
        drawTruncatedText(ctx, l.name, lx, my - 13, cw - avS - 48, "left");
        ctx.fillStyle = pal.textSecondary;
        ctx.font = `600 15px ${FONT_SANS}`;
        drawTruncatedText(ctx, l.line, lx, my + 14, cw - avS - 48, "left");
      });
    } else {
      const gap = 22;
      const rh = Math.min(168, Math.floor((availH - gap * (leaders.length - 1)) / leaders.length));
      leaders.forEach((l, idx) => {
        const ry = listTop + idx * (rh + gap);
        const my = ry + rh / 2;
        fillRoundRect(ctx, area.x, ry, area.width, rh, 18, glassFill(theme), glassBorder(theme), 1.5);
        const avS = 96;
        drawPlayerPortrait(ctx, leaderImgs[idx], l.name, p.team, area.x + 28 + avS / 2, my, avS, pal);
        const lx = area.x + 28 + avS + 24;
        ctx.textAlign = "left";
        ctx.fillStyle = pal.textPrimary;
        ctx.font = `700 30px ${FONT_SANS}`;
        drawTruncatedText(ctx, l.name, lx, my - 18, area.width - avS - 80, "left");
        ctx.fillStyle = pal.textSecondary;
        ctx.font = `600 22px ${FONT_SANS}`;
        drawTruncatedText(ctx, l.line, lx, my + 20, area.width - avS - 80, "left");
      });
    }
  }
}

/* ─────────── 9. Trade Card ─────────── */

async function drawTradeCard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pal: CardPalette,
  p: TradeSharePayload,
  theme: ShareTheme,
  tr: boolean,
) {
  const area = drawEditorialChrome(ctx, w, h, pal, theme, tr ? "NBA Takası" : "NBA Trade", p.dateLabel, tr);
  const portrait = h > w;
  const sides = p.sides.slice(0, 3);

  const [logos, sideAvatars] = await Promise.all([
    Promise.all(sides.map((s) => loadImageSafe(getTeamLogoUrl(s.team, 128, theme === "dark")))),
    Promise.all(
      sides.map((s) =>
        Promise.all(
          s.players.slice(0, 4).map((pl) => (pl.playerId ? loadImageSafe(getPlayerHeadshotUrl(pl.playerId)) : Promise.resolve(null))),
        ),
      ),
    ),
  ]);

  // Headline: BKN <-> NOP
  const headY = area.top + (portrait ? 26 : 16);
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillStyle = pal.textPrimary;
  ctx.font = `800 ${portrait ? 42 : 34}px ${FONT_SANS}`;
  ctx.fillText(sides.map((s) => s.team).join(" ↔ "), area.x, headY);

  const totalPlayers = sides.reduce((acc, s) => acc + s.players.length, 0);
  ctx.textAlign = "right";
  ctx.fillStyle = pal.textSecondary;
  ctx.font = `600 ${portrait ? 22 : 18}px ${FONT_SANS}`;
  ctx.fillText(
    `${totalPlayers} ${tr ? "oyuncu" : totalPlayers === 1 ? "player" : "players"}`,
    area.right,
    headY,
  );

  const contentTop = headY + (portrait ? 58 : 44);
  const availH = area.bottom - contentTop;

  if (!portrait) {
    // Side-by-side columns in landscape
    const gap = 18;
    const colW = (area.width - gap * (sides.length - 1)) / Math.max(sides.length, 1);
    const colH = Math.min(410, availH);
    const startY = contentTop + Math.floor((availH - colH) / 2);

    sides.forEach((s, sIdx) => {
      const cx = area.x + sIdx * (colW + gap);
      fillRoundRect(ctx, cx, startY, colW, colH, 18, glassFill(theme), glassBorder(theme), 1.5);

      // Column header: logo + team receives
      drawTeamLogo(ctx, logos[sIdx], s.team, cx + 38, startY + 42, 42, pal);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = pal.textPrimary;
      ctx.font = `800 22px ${FONT_SANS}`;
      drawTruncatedText(ctx, s.teamName, cx + 70, startY + 34, colW - 88, "left");
      ctx.fillStyle = pal.textMuted;
      ctx.font = `600 13px ${FONT_SANS}`;
      ctx.fillText(tr ? "GELENLER" : "RECEIVES", cx + 70, startY + 56);

      // Divider
      ctx.strokeStyle = glassBorder(theme);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx + 20, startY + 78);
      ctx.lineTo(cx + colW - 20, startY + 78);
      ctx.stroke();

      // Players list
      const visiblePlayers = s.players.slice(0, 4);
      let py = startY + 114;
      visiblePlayers.forEach((pl, pIdx) => {
        drawPlayerPortrait(ctx, sideAvatars[sIdx][pIdx], pl.name, s.team, cx + 44, py, 48, pal);
        ctx.fillStyle = pal.textPrimary;
        ctx.font = `700 20px ${FONT_SANS}`;
        drawTruncatedText(ctx, pl.name, cx + 80, py, colW - 100, "left");
        py += 64;
      });

      if (s.players.length > 4) {
        ctx.fillStyle = pal.textMuted;
        ctx.font = `600 15px ${FONT_SANS}`;
        ctx.fillText(`+${s.players.length - 4} ${tr ? "oyuncu daha" : "more"}`, cx + 24, py - 10);
      }

      if (s.assets.length > 0) {
        ctx.fillStyle = pal.textSecondary;
        ctx.font = `500 14px ${FONT_SANS}`;
        drawTruncatedText(ctx, `+ ${s.assets.join(", ")}`, cx + 22, startY + colH - 26, colW - 44, "left");
      }
    });
  } else {
    // Stacked team blocks in portrait
    const gap = 24;
    const blockH = Math.min(460, Math.floor((availH - gap * (sides.length - 1)) / Math.max(sides.length, 1)));
    const totalH = blockH * sides.length + gap * (sides.length - 1);
    const startY = contentTop + Math.floor((availH - totalH) / 2);

    sides.forEach((s, sIdx) => {
      const by = startY + sIdx * (blockH + gap);
      fillRoundRect(ctx, area.x, by, area.width, blockH, 20, glassFill(theme), glassBorder(theme), 1.5);

      drawTeamLogo(ctx, logos[sIdx], s.team, area.x + 48, by + 48, 52, pal);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = pal.textPrimary;
      ctx.font = `800 28px ${FONT_SANS}`;
      drawTruncatedText(ctx, s.teamName, area.x + 88, by + 38, area.width - 120, "left");
      ctx.fillStyle = pal.textMuted;
      ctx.font = `700 15px ${FONT_SANS}`;
      ctx.fillText(tr ? "GELENLER" : "RECEIVES", area.x + 88, by + 66);

      ctx.strokeStyle = glassBorder(theme);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(area.x + 24, by + 92);
      ctx.lineTo(area.right - 24, by + 92);
      ctx.stroke();

      const visiblePlayers = s.players.slice(0, 4);
      const cols = visiblePlayers.length > 2 ? 2 : 1;
      const cellW = (area.width - 48) / cols;
      visiblePlayers.forEach((pl, pIdx) => {
        const col = pIdx % cols;
        const row = Math.floor(pIdx / cols);
        const px = area.x + 28 + col * cellW;
        const py = by + 144 + row * 82;
        drawPlayerPortrait(ctx, sideAvatars[sIdx][pIdx], pl.name, s.team, px + 30, py, 60, pal);
        ctx.fillStyle = pal.textPrimary;
        ctx.font = `700 24px ${FONT_SANS}`;
        drawTruncatedText(ctx, pl.name, px + 76, py, cellW - 88, "left");
      });

      if (s.assets.length > 0) {
        ctx.fillStyle = pal.textSecondary;
        ctx.font = `500 17px ${FONT_SANS}`;
        drawTruncatedText(ctx, `+ ${s.assets.join(", ")}`, area.x + 28, by + blockH - 30, area.width - 56, "left");
      }
    });
  }
}

/* ─────────── Public entrypoint ─────────── */

export async function renderShareCardBlob(
  payload: ShareCardPayload,
  format: ShareFormat,
  theme: ShareTheme,
  tr: boolean,
): Promise<{ blob: Blob; dataUrl: string }> {
  const { w, h } = DIMENSIONS[format];
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context unavailable");

  const pal = CARD_PALETTE[theme];

  switch (payload.kind) {
    case "draft":
      await drawDraftCard(ctx, w, h, pal, payload, theme, tr);
      break;
    case "stat-pick":
      await drawStatPickCard(ctx, w, h, pal, payload, theme, tr);
      break;
    case "pickem":
      await drawPickemCard(ctx, w, h, pal, payload, theme, tr);
      break;
    case "model-prediction":
      await drawModelPredictionCard(ctx, w, h, pal, payload, theme, tr);
      break;
    case "player-compare":
      await drawPlayerCompareCard(ctx, w, h, pal, payload, theme, tr);
      break;
    case "game-score":
      await drawGameScoreCard(ctx, w, h, pal, payload, theme, tr);
      break;
    case "player-profile":
      await drawPlayerProfileCard(ctx, w, h, pal, payload, theme, tr);
      break;
    case "team-profile":
      await drawTeamProfileCard(ctx, w, h, pal, payload, theme, tr);
      break;
    case "trade":
      await drawTradeCard(ctx, w, h, pal, payload, theme, tr);
      break;
  }

  const dataUrl = canvas.toDataURL("image/png");
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG export failed"))), "image/png");
  });

  return { blob, dataUrl };
}
