import { supabase } from "../lib/supabase";
import { scoreKey, type DraftGame } from "./draft";

/**
 * Player stat picks in Supabase: one player per target and day from the draft pool (25+ points, 7+
 * rebounds, 7+ assists, 3+ threes), the stat lines the settle job writes, and the user's results.
 * Rules (pool player, game not started, four different players) are enforced by the database.
 */

export type StatKey = "pts" | "reb" | "ast" | "fg3m";
export const STAT_KEYS: StatKey[] = ["pts", "reb", "ast", "fg3m"];
/** A pick hits when the player reaches this many. Same as `settle_stat_picks` in supabase/migrations/0007. */
export const STAT_TARGET: Record<StatKey, number> = { pts: 25, reb: 7, ast: 7, fg3m: 3 };
/** Coins by hits of the day; fewer hits pay nothing. */
export const STAT_PRIZES: { hits: number; coins: number }[] = [
  { hits: 4, coins: 30 },
  { hits: 3, coins: 10 },
];

export interface StatPoolPlayer {
  player_id: number;
  name: string;
  team: string;
  game_id: string;
  avg: Record<StatKey, number | null>;
}

export interface StatPick {
  stat: StatKey;
  player_id: number;
  game_id: string;
}

export interface StatLine {
  pts: number;
  reb: number;
  ast: number;
  fg3m: number;
  final: boolean;
}

/** "game_id:player_id" -> stat line. */
export type StatLineMap = Record<string, StatLine>;

export interface StatResult {
  game_date: string;
  picks: number;
  hits: number;
  coins: number;
}

const fail = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

const orNull = (v: unknown) => (v == null ? null : Number(v));

export async function fetchStatPickDay(day: string): Promise<{ pool: StatPoolPlayer[]; games: DraftGame[] }> {
  const [pool, games] = await Promise.all([
    supabase.from("draft_pool").select("player_id, name, team, game_id, avg_pts, avg_reb, avg_ast, avg_fg3m").eq("game_date", day),
    supabase.from("games").select("game_id, start_utc, home, away, winner").eq("game_date", day),
  ]);
  fail(pool.error);
  fail(games.error);
  return {
    pool: (pool.data ?? []).map((p) => ({
      player_id: p.player_id,
      name: p.name,
      team: p.team,
      game_id: p.game_id,
      avg: { pts: orNull(p.avg_pts), reb: orNull(p.avg_reb), ast: orNull(p.avg_ast), fg3m: orNull(p.avg_fg3m) },
    })),
    games: (games.data ?? []) as DraftGame[],
  };
}

export async function fetchMyStatPicks(userId: string, day: string): Promise<StatPick[]> {
  const { data, error } = await supabase
    .from("stat_picks")
    .select("stat, player_id, game_id")
    .eq("user_id", userId)
    .eq("game_date", day);
  fail(error);
  return (data ?? []) as StatPick[];
}

export async function fetchStatLines(gameIds: string[]): Promise<StatLineMap> {
  if (gameIds.length === 0) return {};
  const { data, error } = await supabase
    .from("draft_scores")
    .select("game_id, player_id, pts, reb, ast, fg3m, final")
    .in("game_id", gameIds)
    .not("pts", "is", null);
  fail(error);
  return Object.fromEntries(
    (data ?? []).map((s) => [
      scoreKey(s.game_id, s.player_id),
      { pts: Number(s.pts), reb: Number(s.reb), ast: Number(s.ast), fg3m: Number(s.fg3m), final: Boolean(s.final) },
    ]),
  );
}

export async function fetchMyStatResults(userId: string, limit = 14): Promise<StatResult[]> {
  const { data, error } = await supabase
    .from("stat_pick_results")
    .select("game_date, picks, hits, coins")
    .eq("user_id", userId)
    .order("game_date", { ascending: false })
    .limit(limit);
  fail(error);
  return (data ?? []) as StatResult[];
}

const PICK_ERRORS: [RegExp, string][] = [
  [/game has started/i, "started"],
  [/not in the pool/i, "pool"],
  [/player_id_key|stat_picks_user_id_game_date_player_id/i, "used"],
  [/duplicate key/i, "taken"],
];

const known = (message: string) => PICK_ERRORS.find(([re]) => re.test(message))?.[1] ?? message;

async function insertPick(userId: string, day: string, stat: StatKey, playerId: number): Promise<StatPick> {
  const { data, error } = await supabase
    .from("stat_picks")
    .insert({ user_id: userId, game_date: day, stat, player_id: playerId, game_id: "" })
    .select("stat, player_id, game_id")
    .single();
  if (error) throw new Error(known(error.message));
  return data as StatPick;
}

/** Removes the pick for `stat`; resolves false when the database kept it (its game has started). */
export async function removeStatPick(userId: string, day: string, stat: StatKey): Promise<boolean> {
  const { data, error } = await supabase
    .from("stat_picks")
    .delete()
    .eq("user_id", userId)
    .eq("game_date", day)
    .eq("stat", stat)
    .select("stat");
  fail(error);
  return (data ?? []).length > 0;
}

/**
 * Picks `playerId` for `stat`, replacing `current` (removed first; put back if the new pick is refused).
 */
export async function setStatPick(userId: string, day: string, stat: StatKey, playerId: number, current?: StatPick): Promise<StatPick> {
  if (current) {
    if (!(await removeStatPick(userId, day, stat))) throw new Error("locked");
    try {
      return await insertPick(userId, day, stat, playerId);
    } catch (err) {
      await insertPick(userId, day, stat, current.player_id).catch(() => undefined);
      throw err;
    }
  }
  return insertPick(userId, day, stat, playerId);
}
