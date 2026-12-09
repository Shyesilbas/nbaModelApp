import { supabase } from "../lib/supabase";

/**
 * Daily draft data in Supabase: the day's player pool with multipliers, the day's games (tip-off is
 * each player's lock), the signed-in user's lineup, fantasy points and the day's table. Rules (5
 * players, in the pool, game not started, multiplier from the pool) are enforced by the database.
 */

export interface PoolPlayer {
  player_id: number;
  name: string;
  team: string;
  game_id: string;
  avg_fp: number;
  games: number;
  multiplier: number;
}

export interface DraftGame {
  game_id: string;
  start_utc: string;
  home: string;
  away: string;
  winner: string | null;
}

export interface DraftEntry {
  player_id: number;
  game_id: string;
  multiplier: number;
}

/** "game_id:player_id" -> {fp, final}. */
export type ScoreMap = Record<string, { fp: number; final: boolean }>;

export interface DraftLeaderRow {
  user_id: string;
  display_name: string;
  players: number;
  scored: number;
  points: number;
}

const fail = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

export const scoreKey = (gameId: string, playerId: number) => `${gameId}:${playerId}`;

export async function fetchDraftDay(day: string): Promise<{ pool: PoolPlayer[]; games: DraftGame[] }> {
  const [pool, games] = await Promise.all([
    supabase.from("draft_pool").select("player_id, name, team, game_id, avg_fp, games, multiplier").eq("game_date", day),
    supabase.from("games").select("game_id, start_utc, home, away, winner").eq("game_date", day),
  ]);
  fail(pool.error);
  fail(games.error);
  return {
    pool: (pool.data ?? []).map((p) => ({ ...p, avg_fp: Number(p.avg_fp), multiplier: Number(p.multiplier) })) as PoolPlayer[],
    games: (games.data ?? []) as DraftGame[],
  };
}

export async function fetchMyLineup(userId: string, day: string): Promise<DraftEntry[]> {
  const { data, error } = await supabase
    .from("draft_entries")
    .select("player_id, game_id, multiplier")
    .eq("user_id", userId)
    .eq("game_date", day);
  fail(error);
  return (data ?? []).map((e) => ({ ...e, multiplier: Number(e.multiplier) })) as DraftEntry[];
}

export async function fetchScores(gameIds: string[]): Promise<ScoreMap> {
  if (gameIds.length === 0) return {};
  const { data, error } = await supabase.from("draft_scores").select("game_id, player_id, fp, final").in("game_id", gameIds);
  fail(error);
  return Object.fromEntries((data ?? []).map((s) => [scoreKey(s.game_id, s.player_id), { fp: Number(s.fp), final: Boolean(s.final) }]));
}

export async function fetchDraftLeaderboard(day: string): Promise<DraftLeaderRow[]> {
  const { data, error } = await supabase
    .from("draft_leaderboard")
    .select("user_id, display_name, players, scored, points")
    .eq("game_date", day);
  fail(error);
  return (data ?? []).map((r) => ({ ...r, points: Number(r.points) })) as DraftLeaderRow[];
}

const ADD_ERRORS: [RegExp, string][] = [
  [/game has started/i, "started"],
  [/lineup is full/i, "full"],
  [/not in the pool/i, "pool"],
  [/duplicate key/i, "exists"],
];

export async function addToLineup(userId: string, day: string, playerId: number): Promise<DraftEntry> {
  const { data, error } = await supabase
    .from("draft_entries")
    .insert({ user_id: userId, game_date: day, player_id: playerId, game_id: "", multiplier: 1 })
    .select("player_id, game_id, multiplier")
    .single();
  if (error) {
    const known = ADD_ERRORS.find(([re]) => re.test(error.message));
    throw new Error(known ? known[1] : error.message);
  }
  return { ...data, multiplier: Number(data.multiplier) } as DraftEntry;
}

/** Removes a player; resolves false when the database kept him (his game has started). */
export async function removeFromLineup(userId: string, day: string, playerId: number): Promise<boolean> {
  const { data, error } = await supabase
    .from("draft_entries")
    .delete()
    .eq("user_id", userId)
    .eq("game_date", day)
    .eq("player_id", playerId)
    .select("player_id");
  fail(error);
  return (data ?? []).length > 0;
}
