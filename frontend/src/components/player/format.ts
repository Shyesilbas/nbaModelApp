import type { SeasonAverages } from "./types";

export const fmtPct = (v: number | null | undefined) =>
  v != null ? `${(v * 100).toFixed(1)}%` : "—";
export const fmtStat = (v: number | null | undefined, dec = 1) =>
  v != null ? v.toFixed(dec) : "—";

/** Leader boards count a player who played at least 70% of his team's games. */
// Mirrored by LEADER_MIN_GP_RATIO in src/api/services/frontend_data.py (season-leaders endpoint).
const MIN_GP_RATIO = 0.7;

export function qualifiesForLeaders(a?: SeasonAverages): a is SeasonAverages {
  return Boolean(a && a.games_total > 0 && a.games_played >= Math.ceil(MIN_GP_RATIO * a.games_total));
}
