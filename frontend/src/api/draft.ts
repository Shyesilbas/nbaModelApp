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

/** Every lineup row of the day the caller may see: their own, and everyone's once that game has started. */
export async function fetchDayEntries(day: string): Promise<(DraftEntry & { user_id: string })[]> {
  const { data, error } = await supabase
    .from("draft_entries")
    .select("user_id, player_id, game_id, multiplier")
    .eq("game_date", day);
  fail(error);
  return (data ?? []).map((r) => ({ ...r, multiplier: Number(r.multiplier) })) as (DraftEntry & { user_id: string })[];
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

export interface DraftDayResult {
  game_date: string;
  players: number;
  points: number;
  scored: number;
  /** Rank among the day's lineups (null before the first game of the day starts). */
  rank: number | null;
  entrants: number;
  /** Coins paid for the day (null until the day is settled or when outside the top half). */
  prize: number | null;
}

/** The signed-in user's draft days, newest first, with points and rank among that day's lineups. */
export async function fetchMyDraftHistory(userId: string, days = 30): Promise<DraftDayResult[]> {
  const { data, error } = await supabase
    .from("draft_entries")
    .select("game_date")
    .eq("user_id", userId)
    .order("game_date", { ascending: false })
    .limit(days * 5);
  fail(error);
  const counts = new Map<string, number>();
  for (const r of data ?? []) counts.set(r.game_date, (counts.get(r.game_date) ?? 0) + 1);
  const dates = [...counts.keys()].slice(0, days);
  if (dates.length === 0) return [];
  const [board, prizes] = await Promise.all([
    supabase.from("draft_leaderboard").select("user_id, game_date, scored, points").in("game_date", dates),
    supabase.from("draft_prizes").select("game_date, coins").eq("user_id", userId).in("game_date", dates),
  ]);
  fail(board.error);
  const prizeByDay = new Map((prizes.data ?? []).map((p) => [p.game_date as string, Number(p.coins)]));
  const byDay = new Map<string, { user_id: string; scored: number; points: number }[]>();
  for (const r of board.data ?? []) {
    const list = byDay.get(r.game_date) ?? [];
    list.push({ user_id: r.user_id, scored: r.scored, points: Number(r.points) });
    byDay.set(r.game_date, list);
  }
  return dates.map((d) => {
    const list = (byDay.get(d) ?? []).sort((a, b) => b.points - a.points);
    const idx = list.findIndex((r) => r.user_id === userId);
    const mine = idx >= 0 ? list[idx] : null;
    return {
      game_date: d,
      players: counts.get(d) ?? 0,
      points: mine?.points ?? 0,
      scored: mine?.scored ?? 0,
      rank: mine ? list.filter((r) => r.points > mine.points).length + 1 : null,
      entrants: list.length,
      prize: prizeByDay.get(d) ?? null,
    };
  });
}

/** One draft day of the user over all time, with the coins it paid (null: none, or not settled yet). */
export interface DraftDayPrize {
  game_date: string;
  prize: number | null;
}

/** Every day the user drafted a lineup, newest first, with its prize (for all-time totals and streaks). */
export async function fetchMyDraftDays(userId: string): Promise<DraftDayPrize[]> {
  const [entries, prizes] = await Promise.all([
    // At most 5 rows a day, so 1000 rows cover about 200 days, a whole season.
    supabase.from("draft_entries").select("game_date").eq("user_id", userId).order("game_date", { ascending: false }).limit(1000),
    supabase.from("draft_prizes").select("game_date, coins").eq("user_id", userId).limit(1000),
  ]);
  fail(entries.error);
  fail(prizes.error);
  const prizeByDay = new Map((prizes.data ?? []).map((p) => [String(p.game_date), Number(p.coins)]));
  const days = [...new Set((entries.data ?? []).map((r) => String(r.game_date)))];
  return days.map((d) => ({ game_date: d, prize: prizeByDay.get(d) ?? null }));
}

export interface UpcomingGame {
  game_id: string;
  start_utc: string;
  home: string;
  away: string;
}

export interface DraftDayPlayer {
  player_id: number;
  name: string;
  team: string;
  game_id: string;
  /** Tip-off (UTC ISO), so the profile window knows when to read live box scores. */
  start_utc: string | null;
  home: string | null;
  away: string | null;
  game_finished: boolean;
  multiplier: number;
  fp: number | null;
  weighted: number | null;
  final: boolean;
}

/** One user's 5-player lineup for a specific draft day, joined with player info, game and scores. */
export async function fetchMyDraftDayDetail(userId: string, day: string): Promise<DraftDayPlayer[]> {
  const entries = await fetchMyLineup(userId, day);
  if (entries.length === 0) return [];
  const playerIds = entries.map((e) => e.player_id);
  const gameIds = [...new Set(entries.map((e) => e.game_id))];

  const [pool, games, scores] = await Promise.all([
    supabase.from("draft_pool").select("player_id, name, team, game_id").eq("game_date", day).in("player_id", playerIds),
    supabase.from("games").select("game_id, start_utc, home, away, winner").in("game_id", gameIds),
    supabase.from("draft_scores").select("game_id, player_id, fp, final").in("game_id", gameIds).in("player_id", playerIds),
  ]);
  fail(pool.error);
  fail(games.error);
  fail(scores.error);

  const poolById = new Map((pool.data ?? []).map((p) => [Number(p.player_id), p]));
  const gameById = new Map((games.data ?? []).map((g) => [String(g.game_id), g]));
  const scoreByKey = new Map(
    (scores.data ?? []).map((s) => [scoreKey(String(s.game_id), Number(s.player_id)), { fp: Number(s.fp), final: Boolean(s.final) }]),
  );

  return entries
    .map((e) => {
      const p = poolById.get(e.player_id);
      const g = gameById.get(e.game_id);
      const sc = scoreByKey.get(scoreKey(e.game_id, e.player_id));
      const fp = sc ? sc.fp : null;
      const weighted = fp != null ? Math.round(fp * e.multiplier * 10) / 10 : null;
      return {
        player_id: e.player_id,
        name: p ? String(p.name) : `#${e.player_id}`,
        team: p ? String(p.team) : "",
        game_id: e.game_id,
        start_utc: g ? String(g.start_utc) : null,
        home: g ? String(g.home) : null,
        away: g ? String(g.away) : null,
        game_finished: Boolean(g?.winner),
        multiplier: e.multiplier,
        fp,
        weighted,
        final: sc?.final ?? false,
      };
    })
    .sort((a, b) => (b.weighted ?? -Infinity) - (a.weighted ?? -Infinity) || b.multiplier - a.multiplier);
}

/** Games from now on (the cloud copy holds about a week ahead), earliest first. */
export async function fetchUpcomingGames(): Promise<UpcomingGame[]> {
  const { data, error } = await supabase
    .from("games")
    .select("game_id, start_utc, home, away")
    .gt("start_utc", new Date(Date.now() - 3 * 3600_000).toISOString())
    .is("winner", null)
    .order("start_utc");
  fail(error);
  return (data ?? []) as UpcomingGame[];
}
