import { getPlayerHeadshotUrl, getTeamLogoUrl } from "../nbaTeams";
import { FONT_SANS, type CardPalette } from "./theme";
import type { PlayerCompareSharePayload, PlayerProfileSharePayload, ShareTheme } from "./types";
import { drawEditorialChrome, drawPill, drawPlayerPortrait, drawStatPanel, drawTeamLogo, drawTruncatedText, fillRoundRect, fitFont, glassBorder, glassFill, loadImageSafe, teamColor } from "./canvas";

export async function drawPlayerCompareCard(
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

export async function drawPlayerProfileCard(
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
