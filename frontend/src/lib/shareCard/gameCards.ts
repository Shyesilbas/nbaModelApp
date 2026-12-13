import { getPlayerHeadshotUrl, getTeamLogoUrl } from "../nbaTeams";
import { FONT_SANS, type CardPalette } from "./theme";
import type { DraftSharePayload, PickemSharePayload, ShareTheme, StatPickSharePayload } from "./types";
import { drawEditorialChrome, drawPill, drawPlayerPortrait, drawTeamLogo, drawTruncatedText, fillRoundRect, fmtNum, glassBorder, glassFill, loadImageSafe } from "./canvas";

/* ─────────── 1. Daily Draft (5-column poster in landscape, spacious rows in portrait) ─────────── */

export async function drawDraftCard(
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

export async function drawStatPickCard(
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

export async function drawPickemCard(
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
