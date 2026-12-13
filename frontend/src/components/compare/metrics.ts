import { CURRENT_SEASON } from "../../lib/constants";
import type { PlayerProfile, SeasonAverages } from "../player/types";

export type AveragesMap = Record<string, Record<string, SeasonAverages>>;

export interface CompareData {
  profiles: PlayerProfile[];
  averages: AveragesMap;
  seasons: string[];
}

export interface PlayerCompareProps {
  initialP1Id?: number | null;
  initialP2Id?: number | null;
  onSelectPlayerProfile?: (playerId: number) => void;
}

export type MetricKey =
  | "games_played"
  | "MIN"
  | "PTS"
  | "AST"
  | "REB"
  | "OREB"
  | "DREB"
  | "STL"
  | "BLK"
  | "TOV"
  | "FG_PCT"
  | "FG3_PCT"
  | "FT_PCT"
  | "PLUS_MINUS";

export type StatCategory = "all" | "offense" | "defense" | "shooting";

export interface Metric {
  key: MetricKey;
  label: string;
  mobileLabel?: string;
  higherIsBetter: boolean;
  /** Informational rows show both values without picking a leader or drawing bars. */
  informational?: boolean;
  format: (v: number) => string;
  subFormat?: (avgs: SeasonAverages | null) => string | null;
}

export const one = (v: number) => v.toFixed(1);
export const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
export const signed = (v: number) => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1));
export const shotSub = (made?: number | null, att?: number | null) =>
  made != null && att != null ? `${made.toFixed(1)}/${att.toFixed(1)}` : null;


export const getPlayerTeamAbbr = (
  p?: PlayerProfile,
  avgs?: SeasonAverages | null,
  season?: string
): string | null => {
  if (season === CURRENT_SEASON) {
    const cur = p?.CURRENT_TEAM || p?.CURRENT_TEAM_ABBREVIATION;
    if (cur) return cur;
  }
  if (avgs?.teams && avgs.teams.length > 0) return avgs.teams[avgs.teams.length - 1];
  return p?.CURRENT_TEAM || p?.CURRENT_TEAM_ABBREVIATION || null;
};

/** Metrics that count toward the lead score: primary box-score stats only (no rebound splits, no +/-). */
export const LEAD_KEYS: MetricKey[] = ["PTS", "AST", "REB", "STL", "BLK", "TOV", "FG_PCT", "FG3_PCT", "FT_PCT"];

export const OFFENSE_KEYS: MetricKey[] = ["PTS", "AST", "TOV", "PLUS_MINUS"];
export const DEFENSE_KEYS: MetricKey[] = ["REB", "OREB", "DREB", "STL", "BLK"];
export const SHOOTING_KEYS: MetricKey[] = ["FG_PCT", "FG3_PCT", "FT_PCT"];
export const CONTEXT_KEYS: MetricKey[] = ["MIN", "games_played"];

export const DEFAULT_LOAD_ERROR = "__COMPARE_LOAD_ERROR__";
export function leader(metric: Metric, a: number | null | undefined, b: number | null | undefined): 1 | 2 | null {
  if (metric.informational || a == null || b == null || a === b) return null;
  const firstWins = metric.higherIsBetter ? a > b : a < b;
  return firstWins ? 1 : 2;
}
