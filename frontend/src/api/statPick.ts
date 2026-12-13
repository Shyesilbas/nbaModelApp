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
/** Base coins by hits of the day (multiplied by the average rarity multiplier of hitting picks). Same as `settle_stat_picks` in supabase/migrations/0012. */
export const STAT_PRIZES: { hits: number; coins: number }[] = [
  { hits: 4, coins: 50 },
  { hits: 3, coins: 15 },
];
/** Players averaging at or above 80% of the target stay at 1.0x; lower averages scale quadratically up to 4.0x. */
export const STAT_RARITY_THRESHOLD_RATIO = 0.8;
export const STAT_RARITY_MAX_MULTIPLIER = 4.0;

/**
 * Rarity multiplier for a player's last-15 average on `stat`.
 * Exact mirror of `public.stat_pick_multiplier(stat, avg_val)` in supabase/migrations/0012.
 */
export function statPickMultiplier(stat: StatKey, avg: number | null | undefined): number {
  if (avg == null) return 1.0;
  const threshold = STAT_TARGET[stat] * STAT_RARITY_THRESHOLD_RATIO;
  if (avg >= threshold) return 1.0;
  if (avg <= 0) return STAT_RARITY_MAX_MULTIPLIER;
  const raw = (threshold / avg) ** 2;
  return Math.round(Math.min(STAT_RARITY_MAX_MULTIPLIER, Math.max(1.0, raw)) * 10) / 10;
}

/** Expected coin payout for `hits` (3 or 4) given the multipliers of those hitting picks. */
export function statPickPayout(hits: 3 | 4, multipliers: number[]): number {
  const base = hits === 4 ? 50 : 15;
  const avgMult = multipliers.length > 0 ? multipliers.reduce((s, m) => s + m, 0) / multipliers.length : 1.0;
  return Math.round(base * avgMult);
}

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
  /** Frozen rarity multiplier (1.0 to 4.0) set by the database at pick time. */
  multiplier: number;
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
  let res = await supabase
    .from("stat_picks")
    .select("stat, player_id, game_id, multiplier")
    .eq("user_id", userId)
    .eq("game_date", day);
  if (res.error && /multiplier/.test(res.error.message)) {
    // Migration 0012 not applied yet: fall back to 1.0x multiplier.
    res = (await supabase
      .from("stat_picks")
      .select("stat, player_id, game_id")
      .eq("user_id", userId)
      .eq("game_date", day)) as typeof res;
  }
  fail(res.error);
  return ((res.data ?? []) as Array<Record<string, unknown>>).map((r) => ({
    stat: r.stat as StatKey,
    player_id: Number(r.player_id),
    game_id: String(r.game_id),
    multiplier: r.multiplier == null ? 1.0 : Number(r.multiplier),
  }));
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
  let res = await supabase
    .from("stat_picks")
    .insert({ user_id: userId, game_date: day, stat, player_id: playerId, game_id: "" })
    .select("stat, player_id, game_id, multiplier")
    .single();
  if (res.error && /multiplier/.test(res.error.message)) {
    res = (await supabase
      .from("stat_picks")
      .insert({ user_id: userId, game_date: day, stat, player_id: playerId, game_id: "" })
      .select("stat, player_id, game_id")
      .single()) as typeof res;
  }
  if (res.error) throw new Error(known(res.error.message));
  const row = res.data as Record<string, unknown>;
  return {
    stat: row.stat as StatKey,
    player_id: Number(row.player_id),
    game_id: String(row.game_id),
    multiplier: row.multiplier == null ? 1.0 : Number(row.multiplier),
  };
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

export interface StatPickDaySummary {
  game_date: string;
  picks: number;
  /** null until the settle job writes the day's result. */
  hits: number | null;
  /** null until the settle job writes the day's result. */
  coins: number | null;
}

/** The signed-in user's stat pick days (both pending and settled), newest first. */
export async function fetchMyStatPickHistory(userId: string, days = 30): Promise<StatPickDaySummary[]> {
  const { data, error } = await supabase
    .from("stat_picks")
    .select("game_date")
    .eq("user_id", userId)
    .order("game_date", { ascending: false })
    .limit(days * 4);
  fail(error);
  const counts = new Map<string, number>();
  for (const r of data ?? []) {
    const d = String(r.game_date);
    counts.set(d, (counts.get(d) ?? 0) + 1);
  }
  const dates = [...counts.keys()].slice(0, days);
  if (dates.length === 0) return [];

  const { data: results, error: resErr } = await supabase
    .from("stat_pick_results")
    .select("game_date, picks, hits, coins")
    .eq("user_id", userId)
    .in("game_date", dates);
  fail(resErr);

  const byDay = new Map((results ?? []).map((r) => [String(r.game_date), { hits: Number(r.hits), coins: Number(r.coins) }]));
  return dates.map((d) => {
    const res = byDay.get(d);
    return {
      game_date: d,
      picks: counts.get(d) ?? 0,
      hits: res ? res.hits : null,
      coins: res ? res.coins : null,
    };
  });
}

export interface StatPickDayPlayer {
  stat: StatKey;
  target: number;
  multiplier: number;
  player_id: number;
  name: string;
  team: string;
  game_id: string;
  /** Tip-off (UTC ISO), so the profile window knows when to read live box scores. */
  start_utc: string | null;
  home: string | null;
  away: string | null;
  game_finished: boolean;
  value: number | null;
  hit: boolean | null;
}

/** One user's stat picks for a specific day, joined with player info, game and final stat lines. */
export async function fetchMyStatPickDayDetail(userId: string, day: string): Promise<StatPickDayPlayer[]> {
  const picks = await fetchMyStatPicks(userId, day);
  if (picks.length === 0) return [];
  const playerIds = picks.map((p) => p.player_id);
  const gameIds = [...new Set(picks.map((p) => p.game_id))];

  const [pool, games, scores] = await Promise.all([
    supabase.from("draft_pool").select("player_id, name, team").eq("game_date", day).in("player_id", playerIds),
    supabase.from("games").select("game_id, start_utc, home, away, winner").in("game_id", gameIds),
    supabase
      .from("draft_scores")
      .select("game_id, player_id, pts, reb, ast, fg3m, final")
      .in("game_id", gameIds)
      .in("player_id", playerIds),
  ]);
  fail(pool.error);
  fail(games.error);
  fail(scores.error);

  const poolById = new Map((pool.data ?? []).map((p) => [Number(p.player_id), p]));
  const gameById = new Map((games.data ?? []).map((g) => [String(g.game_id), g]));
  const scoreByKey = new Map(
    (scores.data ?? []).map((s) => [
      scoreKey(String(s.game_id), Number(s.player_id)),
      {
        pts: s.pts == null ? null : Number(s.pts),
        reb: s.reb == null ? null : Number(s.reb),
        ast: s.ast == null ? null : Number(s.ast),
        fg3m: s.fg3m == null ? null : Number(s.fg3m),
        final: Boolean(s.final),
      },
    ]),
  );

  const order = new Map(STAT_KEYS.map((k, i) => [k, i]));
  return picks
    .map((pick) => {
      const p = poolById.get(pick.player_id);
      const g = gameById.get(pick.game_id);
      const sc = scoreByKey.get(scoreKey(pick.game_id, pick.player_id));
      const target = STAT_TARGET[pick.stat];
      const value = sc ? sc[pick.stat] : null;
      const finished = Boolean(g?.winner) || Boolean(sc?.final);
      const hit = value != null && value >= target ? true : finished ? false : null;
      return {
        stat: pick.stat,
        target,
        multiplier: pick.multiplier,
        player_id: pick.player_id,
        name: p ? String(p.name) : `#${pick.player_id}`,
        team: p ? String(p.team) : "",
        game_id: pick.game_id,
        start_utc: g ? String(g.start_utc) : null,
        home: g ? String(g.home) : null,
        away: g ? String(g.away) : null,
        game_finished: finished,
        value,
        hit,
      };
    })
    .sort((a, b) => (order.get(a.stat) ?? 9) - (order.get(b.stat) ?? 9));
}

/** A stat pick that reached its target, with the rarity multiplier frozen at pick time. */
export interface StatPickHit {
  game_date: string;
  stat: StatKey;
  multiplier: number;
  player_id: number;
  name: string;
  team: string;
  value: number;
  target: number;
}

/**
 * The user's hit stat pick with the highest rarity multiplier over the last `days` pick days (latest
 * first on a tie), or null before the first hit. Reads stat_picks, draft_scores and draft_pool only.
 */
export async function fetchMyBestStatHit(userId: string, days = 60): Promise<StatPickHit | null> {
  const { data, error } = await supabase
    .from("stat_picks")
    .select("game_date, stat, player_id, game_id, multiplier")
    .eq("user_id", userId)
    .order("game_date", { ascending: false })
    .limit(days * 4);
  if (error && /multiplier/.test(error.message)) return null;
  fail(error);
  const picks = (data ?? [])
    .map((r) => ({
      game_date: String(r.game_date),
      stat: r.stat as StatKey,
      player_id: Number(r.player_id),
      game_id: String(r.game_id),
      multiplier: r.multiplier == null ? 1.0 : Number(r.multiplier),
    }))
    .filter((p) => p.game_id)
    // Highest multiplier first; the rows already come newest first, and the sort is stable.
    .sort((a, b) => b.multiplier - a.multiplier)
    .slice(0, 40);
  if (picks.length === 0) return null;

  const { data: scores, error: scoreErr } = await supabase
    .from("draft_scores")
    .select("game_id, player_id, pts, reb, ast, fg3m")
    .in("game_id", [...new Set(picks.map((p) => p.game_id))])
    .in("player_id", [...new Set(picks.map((p) => p.player_id))]);
  fail(scoreErr);
  const lineByKey = new Map((scores ?? []).map((s) => [scoreKey(String(s.game_id), Number(s.player_id)), s]));
  const best = picks.find((p) => {
    const v = lineByKey.get(scoreKey(p.game_id, p.player_id))?.[p.stat];
    return v != null && Number(v) >= STAT_TARGET[p.stat];
  });
  if (!best) return null;

  const { data: pool } = await supabase
    .from("draft_pool")
    .select("name, team")
    .eq("game_date", best.game_date)
    .eq("player_id", best.player_id)
    .maybeSingle();
  return {
    game_date: best.game_date,
    stat: best.stat,
    multiplier: best.multiplier,
    player_id: best.player_id,
    name: pool ? String(pool.name) : `#${best.player_id}`,
    team: pool ? String(pool.team) : "",
    value: Number(lineByKey.get(scoreKey(best.game_id, best.player_id))?.[best.stat]),
    target: STAT_TARGET[best.stat],
  };
}
