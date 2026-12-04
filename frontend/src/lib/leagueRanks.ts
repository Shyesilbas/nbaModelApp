import { CURRENT_SEASON } from "./constants";
import { loadPrivateApi, loadPrivateApiFresh } from "./dataCache";

// Season stats with league ranks, computed by the API from the season store with the same season
// definition as the player averages (src/frontend_store/season_stats.py: every game but preseason,
// percentages from season totals). A null rank means the row did not qualify.

export type TeamRankKey =
  | "PTS" | "FG_PCT" | "FG3_PCT" | "FT_PCT" | "AST" | "TOV"
  | "OPP_PTS" | "OPP_FG_PCT" | "OPP_FG3_PCT" | "BLK" | "STL" | "REB";

export type PlayerRankKey =
  | "G" | "PTS" | "REB" | "AST" | "STL" | "BLK" | "TOV" | "MIN"
  | "FG_PCT" | "FG3_PCT" | "FG3A" | "FT_PCT" | "FTA" | "PLUS_MINUS";

export interface TeamRankRow {
  team: string;
  name: string;
  g: number;
  values: Record<TeamRankKey, number | null>;
  ranks: Record<TeamRankKey, number | null>;
}

export interface PlayerRankRow {
  id: number;
  name: string;
  team: string;
  values: Record<PlayerRankKey, number | null>;
  ranks: Record<PlayerRankKey, number | null>;
}

export interface TeamRanks {
  lower_is_better: string[];
  teams: TeamRankRow[];
}

export interface PlayerRanks {
  season_games: number;
  qualifier: { min_games: number; min_made: { FG_PCT: number; FG3_PCT: number; FT_PCT: number } };
  lower_is_better: string[];
  players: PlayerRankRow[];
}

// Closed seasons never change, so they are fetched once per page load; the current one revalidates.
function load<T>(path: string, season: string): Promise<T> {
  return season === CURRENT_SEASON ? loadPrivateApiFresh<T>(path) : loadPrivateApi<T>(path);
}

export function loadTeamRanks(season: string): Promise<TeamRanks> {
  return load<TeamRanks>(`/frontend-data-api/team-ranks?season=${encodeURIComponent(season)}`, season);
}

export function loadPlayerRanks(season: string): Promise<PlayerRanks> {
  return load<PlayerRanks>(`/frontend-data-api/player-ranks?season=${encodeURIComponent(season)}`, season);
}

/** 1 -> "1st" / "1."; a null rank (not qualified) -> "—". */
export function formatRank(rank: number | null | undefined, tr: boolean): string {
  if (rank == null) return "—";
  if (tr) return `${rank}.`;
  const mod100 = rank % 100;
  const suffix = mod100 >= 11 && mod100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[rank % 10] ?? "th";
  return `${rank}${suffix}`;
}
