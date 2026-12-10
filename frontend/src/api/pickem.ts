import { supabase } from "../lib/supabase";

/**
 * Pick'em ("Modeli yen") data: odds, the signed-in user's coin picks and balance, placing a pick and
 * the season and weekly tables. Rules (one of the two teams, before tip-off, enough coins, odds from
 * the model, no changes) are enforced by the database, so a refused write comes back as an error.
 */

/** A coin pick: the team, the coins put on it, the odds frozen when it was placed, and when it was placed. */
export interface Bet {
  pick: string;
  stake: number;
  odds: number;
  created_at: string;
}
export type BetMap = Record<string, Bet>;
/** What Supabase knows of a game: the model's home win probability (null until the model has one)
 * and the winner (null until the result is written, which is when picks pay out). */
export interface GameOdds {
  homeProb: number | null;
  winner: string | null;
}
export type OddsMap = Record<string, GameOdds>;

export interface LeaderRow {
  user_id: string;
  display_name: string;
  graded: number;
  correct: number;
  /** The model on the same games this user picked. */
  model_correct: number;
  model_graded: number;
}

export interface ModelRecord {
  graded: number;
  correct: number;
}

const fail = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

/** The signed-in user's picks among `gameIds`. */
export async function fetchMyBets(userId: string, gameIds: string[]): Promise<BetMap> {
  if (gameIds.length === 0) return {};
  const { data, error } = await supabase
    .from("picks")
    .select("game_id, pick, stake, odds, created_at")
    .eq("user_id", userId)
    .in("game_id", gameIds);
  fail(error);
  return Object.fromEntries(
    (data ?? []).map((r) => [
      r.game_id as string,
      { pick: r.pick as string, stake: Number(r.stake), odds: Number(r.odds), created_at: String(r.created_at) },
    ]),
  );
}

/** Odds and settled winner for `gameIds`, as the database will price and pay a pick right now. */
export async function fetchOdds(gameIds: string[]): Promise<OddsMap> {
  if (gameIds.length === 0) return {};
  const { data, error } = await supabase.from("games").select("game_id, model_home_prob, winner").in("game_id", gameIds);
  fail(error);
  return Object.fromEntries(
    (data ?? []).map((r) => [
      r.game_id as string,
      { homeProb: r.model_home_prob == null ? null : Number(r.model_home_prob), winner: (r.winner as string | null) ?? null },
    ]),
  );
}

/** Odds the database gives a team: 1 / the model's probability for it, three decimals. */
export function oddsFor(homeProb: number | null | undefined, isHome: boolean): number | null {
  if (homeProb == null) return null;
  const p = isHome ? homeProb : 1 - homeProb;
  return p > 0 && p < 1 ? Math.round((1 / p) * 1000) / 1000 : null;
}

const BET_ERRORS: [RegExp, string][] = [
  [/closed at tip-off/i, "closed"],
  [/unknown game/i, "unknown"],
  [/no odds/i, "no-odds"],
  [/not enough coins/i, "coins"],
  [/duplicate key/i, "exists"],
];

/** Places a final bet; the database sets the odds and returns the stored row. */
export async function placeBet(userId: string, gameId: string, team: string, stake: number): Promise<Bet> {
  const { data, error } = await supabase
    .from("picks")
    .insert({ user_id: userId, game_id: gameId, pick: team, stake, odds: 1 })
    .select("pick, stake, odds, created_at")
    .single();
  if (error) {
    const known = BET_ERRORS.find(([re]) => re.test(error.message));
    throw new Error(known ? known[1] : error.message);
  }
  return { pick: data.pick as string, stake: Number(data.stake), odds: Number(data.odds), created_at: String(data.created_at) };
}

/** One of the signed-in user's picks with its game, for the "my picks" list. */
export interface BetHistoryRow extends Bet {
  game_id: string;
  game_date: string;
  start_utc: string;
  home: string;
  away: string;
  home_score: number | null;
  away_score: number | null;
  /** null until the result is written; that is when the pick pays out. */
  winner: string | null;
}

export type PickStatus = "open" | "settling" | "won" | "lost";

export const pickStatusOf = (r: BetHistoryRow, now: number): PickStatus =>
  r.winner ? (r.pick === r.winner ? "won" : "lost") : Date.parse(r.start_utc) <= now ? "settling" : "open";

/** The signed-in user's latest picks, newest game first. */
export async function fetchMyHistory(userId: string, limit = 100): Promise<BetHistoryRow[]> {
  const { data, error } = await supabase
    .from("picks")
    .select("game_id, pick, stake, odds, created_at, games(game_date, start_utc, home, away, home_score, away_score, winner)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  fail(error);
  type Row = { game_id: string; pick: string; stake: number; odds: number; created_at: string; games: Record<string, unknown> | null };
  return ((data ?? []) as unknown as Row[])
    .filter((r) => r.games)
    .map((r) => {
      const g = r.games as Record<string, unknown>;
      return {
        game_id: r.game_id,
        pick: r.pick,
        stake: Number(r.stake),
        odds: Number(r.odds),
        created_at: r.created_at,
        game_date: String(g.game_date),
        start_utc: String(g.start_utc),
        home: String(g.home),
        away: String(g.away),
        home_score: g.home_score == null ? null : Number(g.home_score),
        away_score: g.away_score == null ? null : Number(g.away_score),
        winner: (g.winner as string | null) ?? null,
      };
    })
    .sort((a, b) => b.start_utc.localeCompare(a.start_utc));
}

export async function fetchBalance(): Promise<number> {
  const { data, error } = await supabase.rpc("my_balance");
  fail(error);
  return Number(data);
}

export async function fetchLeaderboard(season: string): Promise<LeaderRow[]> {
  const { data, error } = await supabase
    .from("leaderboard")
    .select("user_id, display_name, graded, correct, model_correct, model_graded")
    .eq("season", season);
  fail(error);
  return (data ?? []) as LeaderRow[];
}

export async function fetchWeeklyLeaderboard(season: string, weekStart: string): Promise<LeaderRow[]> {
  const { data, error } = await supabase
    .from("leaderboard_weekly")
    .select("user_id, display_name, graded, correct, model_correct, model_graded")
    .eq("season", season)
    .eq("week_start", weekStart);
  fail(error);
  return (data ?? []) as LeaderRow[];
}

export async function fetchModelRecord(season: string): Promise<ModelRecord | null> {
  const { data, error } = await supabase.from("model_record").select("graded, correct").eq("season", season).maybeSingle();
  fail(error);
  return (data as ModelRecord | null) ?? null;
}
