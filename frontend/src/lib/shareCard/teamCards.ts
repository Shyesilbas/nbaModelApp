import { getPlayerHeadshotUrl, getTeamLogoUrl } from "../nbaTeams";
import { FONT_SANS, type CardPalette } from "./theme";
import type { ShareTheme, TeamProfileSharePayload, TradeSharePayload } from "./types";
import { drawEditorialChrome, drawPlayerPortrait, drawStatPanel, drawTeamLogo, drawTruncatedText, fillRoundRect, glassBorder, glassFill, loadImageSafe } from "./canvas";

export async function drawTeamProfileCard(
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

export async function drawTradeCard(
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
