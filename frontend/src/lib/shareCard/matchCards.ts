import { getTeamLogoUrl } from "../nbaTeams";
import { FONT_SANS, type CardPalette } from "./theme";
import type { GameScoreSharePayload, ModelPredictionSharePayload, ShareTheme } from "./types";
import { drawEditorialChrome, drawPill, drawTeamLogo, drawTruncatedText, fillRoundRect, glassBorder, glassFill, loadImageSafe, roundRectPath, teamColor } from "./canvas";

export async function drawModelPredictionCard(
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

export async function drawGameScoreCard(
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
