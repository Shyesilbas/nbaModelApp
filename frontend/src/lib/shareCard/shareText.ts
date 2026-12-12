import type { ShareCardPayload } from "./types";

export interface ShareMeta {
  title: string;
  text: string;
  url: string;
  filename: string;
}

export function getDefaultShareUrl(): string {
  if (typeof window === "undefined") return "";
  return window.location.href;
}

export function getDisplayHost(): string {
  if (typeof window === "undefined") return "nbamodel.app";
  const host = window.location.host || "";
  if (!host || host.startsWith("localhost") || host.startsWith("127.0.0.1")) {
    return "nbamodel.app";
  }
  return host;
}

function fmtMult(v: number, tr: boolean): string {
  const s = v.toFixed(1);
  return `${tr ? s.replace(".", ",") : s}x`;
}

export function buildShareMeta(payload: ShareCardPayload, tr: boolean): ShareMeta {
  const url = payload.shareUrl || getDefaultShareUrl();
  const locale = tr ? "tr-TR" : "en-US";

  switch (payload.kind) {
    case "draft": {
      const names = payload.players.map((p) => p.name.split(" ").slice(-1)[0]).join(", ");
      const scorePart =
        payload.totalPoints != null
          ? tr
            ? `${payload.totalPoints.toFixed(1).replace(".", ",")} puan`
            : `${payload.totalPoints.toFixed(1)} pts`
          : "";
      const rankPart =
        payload.rank != null && payload.entrants != null
          ? tr
            ? ` (${payload.rank}. / ${payload.entrants.toLocaleString(locale)})`
            : ` (#${payload.rank}/${payload.entrants.toLocaleString(locale)})`
          : "";
      const title = tr
        ? `Günlük Draft · ${payload.dateLabel}${scorePart ? ` · ${scorePart}` : ""}`
        : `Daily Draft · ${payload.dateLabel}${scorePart ? ` · ${scorePart}` : ""}`;
      const text = tr
        ? `Günlük NBA Draft kadrom (${payload.dateLabel}): ${names}${scorePart ? ` — ${scorePart}${rankPart}` : ""}`
        : `My Daily NBA Draft lineup (${payload.dateLabel}): ${names}${scorePart ? ` — ${scorePart}${rankPart}` : ""}`;
      return { title, text, url, filename: `nba-daily-draft-${payload.dateLabel.replace(/\s+/g, "-")}.png` };
    }

    case "stat-pick": {
      const summary = payload.picks
        .map((p) => `${p.playerName.split(" ").slice(-1)[0]} ${p.statLabel} ${p.target}+ (${fmtMult(p.multiplier, tr)})`)
        .join(" · ");
      const hitPart =
        payload.hits != null
          ? tr
            ? ` · ${payload.hits}/${payload.totalPicks} tuttu`
            : ` · ${payload.hits}/${payload.totalPicks} hit`
          : "";
      const title = tr
        ? `İstatistik Tahmini · ${payload.dateLabel}${hitPart}`
        : `NBA Stat Picks · ${payload.dateLabel}${hitPart}`;
      const text = `${title}\n${summary}`;
      return { title, text, url, filename: `nba-stat-pick-${payload.dateLabel.replace(/\s+/g, "-")}.png` };
    }

    case "pickem": {
      const marketStr =
        payload.market === "spread" && payload.line != null
          ? `${payload.pickedTeamAbbr} ${payload.line > 0 ? `+${payload.line}` : payload.line}`
          : payload.pickedTeamName;
      const statusStr =
        payload.status === "won"
          ? tr
            ? "Kazandı"
            : "Won"
          : payload.status === "lost"
            ? tr
              ? "Kaybetti"
              : "Lost"
            : tr
              ? "Tahminim"
              : "My Pick";
      const title = `${payload.awayTeam} @ ${payload.homeTeam} · ${statusStr}: ${marketStr} (${payload.odds.toFixed(2)}x)`;
      const text = tr
        ? `${payload.awayName} @ ${payload.homeName} tahmin oyununda seçimim: ${marketStr} (${payload.odds.toFixed(2)}x · ${payload.stake} coin)`
        : `My pick for ${payload.awayName} @ ${payload.homeName}: ${marketStr} (${payload.odds.toFixed(2)}x · ${payload.stake} coins)`;
      return { title, text, url, filename: `nba-pick-${payload.awayTeam}-${payload.homeTeam}.png` };
    }

    case "model-prediction": {
      const favIsHome = payload.homeWinProb >= payload.awayWinProb;
      const favTeam = favIsHome ? payload.homeName : payload.awayName;
      const favPct = Math.round(Math.max(payload.homeWinProb, payload.awayWinProb) * 100);
      const title = `${payload.awayTeam} @ ${payload.homeTeam} · ${tr ? "Model Tahmini" : "Model Forecast"}: ${favTeam} %${favPct}`;
      const text = tr
        ? `NBA Model Tahmini: ${payload.awayName} ${payload.predAwayScore.toFixed(0)} - ${payload.predHomeScore.toFixed(0)} ${payload.homeName} (${favTeam} %${favPct})`
        : `NBA Model Forecast: ${payload.awayName} ${payload.predAwayScore.toFixed(0)} - ${payload.predHomeScore.toFixed(0)} ${payload.homeName} (${favTeam} ${favPct}%)`;
      return { title, text, url, filename: `nba-prediction-${payload.awayTeam}-${payload.homeTeam}.png` };
    }

    case "player-compare": {
      const title = `${payload.p1.name} vs ${payload.p2.name} (${payload.season})`;
      const text = tr
        ? `${payload.p1.name} (${payload.p1.team}) vs ${payload.p2.name} (${payload.p2.team}) · ${payload.season} karşılaştırması (${payload.p1.wins}-${payload.p2.wins})`
        : `${payload.p1.name} (${payload.p1.team}) vs ${payload.p2.name} (${payload.p2.team}) · ${payload.season} comparison (${payload.p1.wins}-${payload.p2.wins})`;
      return { title, text, url, filename: `nba-compare-${payload.p1.team}-${payload.p2.team}.png` };
    }

    case "game-score": {
      const title = `${payload.awayName} ${payload.awayScore} - ${payload.homeScore} ${payload.homeName} (${payload.statusLabel})`;
      const text = `${payload.awayTeam} ${payload.awayScore} - ${payload.homeScore} ${payload.homeTeam} · ${payload.statusLabel} (${payload.dateLabel})`;
      return { title, text, url, filename: `nba-game-${payload.awayTeam}-${payload.homeTeam}.png` };
    }

    case "player-profile": {
      const topStats = payload.stats.slice(0, 3).map((s) => `${s.value} ${s.label}`).join(" · ");
      const title = `${payload.name} (${payload.team}) · ${payload.season}`;
      const text = topStats ? `${payload.name} (${payload.teamName} · ${payload.season}): ${topStats}` : title;
      return { title, text, url, filename: `nba-player-${payload.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.png` };
    }

    case "team-profile": {
      const recPart = payload.record ? ` (${payload.record})` : "";
      const title = `${payload.teamName}${recPart} · ${payload.season}`;
      const topStats = payload.stats.slice(0, 3).map((s) => `${s.label} ${s.value}`).join(" · ");
      const text = topStats ? `${title} — ${topStats}` : title;
      return { title, text, url, filename: `nba-team-${payload.team.toLowerCase()}-${payload.season}.png` };
    }

    case "trade": {
      const teamsStr = payload.sides.map((s) => s.team).join(" ↔ ");
      const headline = payload.sides
        .map((s) => `${s.team}: ${s.players.map((p) => p.name.split(" ").slice(-1)[0]).join(", ") || s.assets[0] || ""}`)
        .join(" | ");
      const title = `${tr ? "NBA Takası" : "NBA Trade"} · ${teamsStr} (${payload.dateLabel})`;
      const text = `${title}\n${headline}`;
      return { title, text, url, filename: `nba-trade-${payload.sides.map((s) => s.team).join("-")}.png` };
    }
  }
}

export function buildTwitterIntentUrl(meta: ShareMeta): string {
  const params = new URLSearchParams({
    text: meta.text,
    url: meta.url,
  });
  return `https://x.com/intent/tweet?${params.toString()}`;
}

export function buildRedditSubmitUrl(meta: ShareMeta): string {
  const params = new URLSearchParams({
    title: meta.title,
    url: meta.url,
  });
  return `https://www.reddit.com/submit?${params.toString()}`;
}

export function buildTelegramShareUrl(meta: ShareMeta): string {
  const params = new URLSearchParams({ url: meta.url, text: meta.text });
  return `https://t.me/share/url?${params.toString()}`;
}

export function buildWhatsAppShareUrl(meta: ShareMeta): string {
  const params = new URLSearchParams({
    text: `${meta.text}\n${meta.url}`,
  });
  return `https://wa.me/?${params.toString()}`;
}
