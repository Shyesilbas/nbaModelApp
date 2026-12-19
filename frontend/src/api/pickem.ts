import { supabase } from "../lib/supabase";

/**
 * Pick'em ("Modeli yen") data: odds, the signed-in user's coin picks and balance, placing a pick and
 * the season and weekly tables. Rules (one of the two teams, before tip-off, enough coins, odds from
 * the model, no changes) are enforced by the database, so a refused write comes back as an error.
 */

/** Winner pick (`picks`) or handicap pick (`spread_picks`, supabase/migrations/0010). */
export type Market = "ml" | "spread";

/** A coin pick: the team, the coins put on it, the odds (and for a handicap the line) frozen when it
 * was placed, and when it was placed. */
export interface Bet {
  pick: string;
  stake: number;
  odds: number;
  created_at: string;
  /** Handicap of the picked team (+2.5 / -2.5); absent on winner picks. */
  line?: number;
}
export type BetMap = Record<string, Bet>;
/** What Supabase knows of a game: the model's home win probability (null until the model has one)
 * and the winner (null until the result is written, which is when picks pay out). */
export interface GameOdds {
  homeProb: number | null;
  winner: string | null;
  /** Home handicap from the model's score margin (-2.5 when home is ahead by 2) and the model's chance
   * that home covers it; null until the model has a score. */
  spreadHomeLine: number | null;
  spreadHomeProb: number | null;
  homeScore: number | null;
  awayScore: number | null;
}
export type OddsMap = Record<string, GameOdds>;

/** Coins won by one user over a period: settled picks (net), draft prizes and stat pick prizes. */
export interface CoinRow {
  user_id: string;
  display_name: string;
  picks: number;
  draft: number;
  stat: number;
  total: number;
  settled_picks: number;
}

const fail = (error: { message: string } | null) => {
  if (error) throw new Error(error.message);
};

const TABLE: Record<Market, string> = { ml: "picks", spread: "spread_picks" };
const COLUMNS: Record<Market, string> = { ml: "pick, stake, odds, created_at", spread: "pick, line, stake, odds, created_at" };

const toBet = (r: Record<string, unknown>): Bet => ({
  pick: String(r.pick),
  stake: Number(r.stake),
  odds: Number(r.odds),
  created_at: String(r.created_at),
  ...(r.line == null ? {} : { line: Number(r.line) }),
});

/** The signed-in user's picks of one market among `gameIds`. */
export async function fetchMyBets(userId: string, gameIds: string[], market: Market = "ml"): Promise<BetMap> {
  if (gameIds.length === 0) return {};
  const { data, error } = await supabase
    .from(TABLE[market])
    .select(`game_id, ${COLUMNS[market]}`)
    .eq("user_id", userId)
    .in("game_id", gameIds);
  fail(error);
  return Object.fromEntries(((data ?? []) as unknown as Record<string, unknown>[]).map((r) => [String(r.game_id), toBet(r)]));
}

/** Odds and settled winner for `gameIds`, as the database will price and pay a pick right now. */
export async function fetchOdds(gameIds: string[]): Promise<OddsMap> {
  if (gameIds.length === 0) return {};
  const full = "game_id, model_home_prob, winner, spread_home_line, spread_home_prob, home_score, away_score";
  let res = await supabase.from("games").select(full).in("game_id", gameIds);
  if (res.error && /spread_home/.test(res.error.message)) {
    // Handicap columns not there yet (migration 0010 not applied): winner odds still work.
    res = (await supabase.from("games").select("game_id, model_home_prob, winner, home_score, away_score").in("game_id", gameIds)) as typeof res;
  }
  const { data, error } = res;
  fail(error);
  const num = (v: unknown) => (v == null ? null : Number(v));
  return Object.fromEntries(
    (data ?? []).map((r) => [
      r.game_id as string,
      {
        homeProb: num(r.model_home_prob),
        winner: (r.winner as string | null) ?? null,
        spreadHomeLine: num(r.spread_home_line),
        spreadHomeProb: num(r.spread_home_prob),
        homeScore: num(r.home_score),
        awayScore: num(r.away_score),
      },
    ]),
  );
}

/** Handicap of a team from the home line: the away side gets the opposite sign. */
export function lineFor(homeLine: number | null | undefined, isHome: boolean): number | null {
  if (homeLine == null) return null;
  return isHome ? homeLine : -homeLine;
}

/** "+2.5" / "-2.5". */
export const fmtLine = (line: number) => `${line > 0 ? "+" : ""}${line.toFixed(1)}`;

/** Did a handicap pick win: the picked side's score plus its line beats the other side (null before the score). */
export function spreadWon(pick: string, line: number, home: string, homeScore: number | null, awayScore: number | null): boolean | null {
  if (homeScore == null || awayScore == null) return null;
  return pick === home ? homeScore + line > awayScore : awayScore + line > homeScore;
}

/** Odds the database gives a team: 1 / the model's probability for it, three decimals. */
export function oddsFor(homeProb: number | null | undefined, isHome: boolean): number | null {
  if (homeProb == null) return null;
  const p = isHome ? homeProb : 1 - homeProb;
  return p > 0 && p < 1 ? Math.round((1 / p) * 1000) / 1000 : null;
}

export const MAX_SLIP_LEGS = 20;
export const MAX_SLIP_PAYOUT = 100_000_000;

const BET_ERRORS: [RegExp, string][] = [
  [/closed at tip-off/i, "closed"],
  [/unknown game/i, "unknown"],
  [/no odds/i, "no-odds"],
  [/minimum stake/i, "min-stake"],
  [/maximum stake/i, "max-stake"],
  [/not enough coins/i, "coins"],
  [/already picked other market/i, "other-market"],
  [/one pick per game/i, "dup-game"],
  [/at least 2 games/i, "min-legs"],
  [/maximum 20 games/i, "max-legs"],
  [/duplicate key/i, "exists"],
];

/** Places a final bet; the database sets the odds (and the handicap line) and returns the stored row. */
export async function placeBet(userId: string, gameId: string, team: string, stake: number, market: Market = "ml"): Promise<Bet> {
  const row = { user_id: userId, game_id: gameId, pick: team, stake, odds: 1, ...(market === "spread" ? { line: 0 } : {}) };
  const { data, error } = await supabase.from(TABLE[market]).insert(row).select(COLUMNS[market]).single();
  if (error) {
    const known = BET_ERRORS.find(([re]) => re.test(error.message));
    throw new Error(known ? known[1] : error.message);
  }
  return toBet(data as unknown as Record<string, unknown>);
}

/** One of the signed-in user's picks with its game, for the "my picks" list. */
export interface BetHistoryRow extends Bet {
  market: Market;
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

/** Won or lost once the result is written (winner pick: the winner; handicap: score plus line). */
export function pickWon(r: BetHistoryRow): boolean | null {
  if (!r.winner) return null;
  if (r.market === "spread" && r.line != null) return spreadWon(r.pick, r.line, r.home, r.home_score, r.away_score);
  return r.pick === r.winner;
}

export const pickStatusOf = (r: BetHistoryRow, now: number): PickStatus => {
  const won = pickWon(r);
  if (won != null) return won ? "won" : "lost";
  return Date.parse(r.start_utc) <= now ? "settling" : "open";
};

/**
 * Coins a winning pick pays back (stake included): floor(stake x odds) as the database computes it in
 * numeric. Odds have 3 decimals, so the product is rounded to thousandths first; plain floating point
 * gives 112.99999 for 100 x 1.13 and would pay one coin less than the balance does.
 */
export const pickPayout = (stake: number, odds: number) => Math.floor(Math.round(stake * odds * 1000) / 1000);

/** Stable key of a history row: a game can hold one winner pick and one handicap pick. */
export const historyKey = (r: BetHistoryRow) => `${r.market}:${r.game_id}`;

async function fetchHistory(userId: string, market: Market, limit: number): Promise<BetHistoryRow[]> {
  const { data, error } = await supabase
    .from(TABLE[market])
    .select(`game_id, ${COLUMNS[market]}, games(game_date, start_utc, home, away, home_score, away_score, winner)`)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  fail(error);
  type Row = Record<string, unknown> & { games: Record<string, unknown> | null };
  return ((data ?? []) as unknown as Row[])
    .filter((r) => r.games)
    .map((r) => {
      const g = r.games as Record<string, unknown>;
      return {
        ...toBet(r),
        market,
        game_id: String(r.game_id),
        game_date: String(g.game_date),
        start_utc: String(g.start_utc),
        home: String(g.home),
        away: String(g.away),
        home_score: g.home_score == null ? null : Number(g.home_score),
        away_score: g.away_score == null ? null : Number(g.away_score),
        winner: (g.winner as string | null) ?? null,
      };
    });
}

/** The signed-in user's latest winner and handicap picks, newest game first. */
export async function fetchMyHistory(userId: string, limit = 100): Promise<BetHistoryRow[]> {
  const [ml, spread] = await Promise.all([fetchHistory(userId, "ml", limit), fetchHistory(userId, "spread", limit)]);
  return [...ml, ...spread]
    .sort((a, b) => b.start_utc.localeCompare(a.start_utc) || a.market.localeCompare(b.market))
    .slice(0, limit);
}

/** One leg submitted to `place_slip`. */
export interface SlipLegInput {
  game_id: string;
  market: Market;
  pick: string;
}

/** One stored leg of a multi-game slip, joined with its game row. */
export interface SlipLegRow {
  game_id: string;
  market: Market;
  pick: string;
  line: number | null;
  odds: number;
  voided: boolean;
  game_date: string;
  start_utc: string;
  home: string;
  away: string;
  home_score: number | null;
  away_score: number | null;
  winner: string | null;
}

/** One stored multi-game slip with all its legs. */
export interface SlipHistoryRow {
  id: string;
  stake: number;
  created_at: string;
  legs: SlipLegRow[];
}

export type SlipStatus = PickStatus | "void";

/** Outcome of one non-voided slip leg (null when voided or not yet settled). */
export function slipLegWon(leg: SlipLegRow): boolean | null {
  if (leg.voided || !leg.winner) return null;
  if (leg.market === "spread" && leg.line != null) return spreadWon(leg.pick, leg.line, leg.home, leg.home_score, leg.away_score);
  return leg.pick === leg.winner;
}

export function slipLegStatus(leg: SlipLegRow, now: number): SlipStatus {
  if (leg.voided) return "void";
  const won = slipLegWon(leg);
  if (won != null) return won ? "won" : "lost";
  return Date.parse(leg.start_utc) <= now ? "settling" : "open";
}

/** Combined odds of non-voided legs, rounded to three decimals (1 when all legs are voided). */
export function slipTotalOdds(legs: readonly { odds: number; voided?: boolean }[]): number {
  const active = legs.filter((l) => !l.voided);
  if (active.length === 0) return 1;
  const prod = active.reduce((acc, l) => acc * l.odds, 1);
  return Math.round(prod * 1000) / 1000;
}

/** Coins a winning slip pays back (stake included), matching `coin_balance` in 0014_slips.sql. */
export const slipPayout = (stake: number, totalOdds: number) =>
  Math.min(Math.floor(Math.round(stake * totalOdds * 1000) / 1000), MAX_SLIP_PAYOUT);

/** Overall status of a slip: void if all legs voided, lost if any active leg lost, won if all active legs won. */
export function slipStatusOf(slip: SlipHistoryRow, now: number): SlipStatus {
  const active = slip.legs.filter((l) => !l.voided);
  if (active.length === 0) return "void";
  const outcomes = active.map((l) => slipLegWon(l));
  if (outcomes.some((w) => w === false)) return "lost";
  if (outcomes.every((w) => w === true)) return "won";
  return active.some((l) => Date.parse(l.start_utc) <= now) ? "settling" : "open";
}

/** Places a multi-game slip (2..20 legs, one market per game) atomically in Supabase. */
export async function placeSlip(stake: number, legs: SlipLegInput[]): Promise<string> {
  const { data, error } = await supabase.rpc("place_slip", { p_stake: stake, p_legs: legs });
  if (error) {
    const known = BET_ERRORS.find(([re]) => re.test(error.message));
    throw new Error(known ? known[1] : error.message);
  }
  return String(data);
}

/** The signed-in user's multi-game slips with joined game details, newest first. */
export async function fetchMySlips(userId: string, limit = 100): Promise<SlipHistoryRow[]> {
  const { data, error } = await supabase
    .from("slips")
    .select(
      "id, stake, created_at, slip_legs(game_id, market, pick, line, odds, voided, games(game_date, start_utc, home, away, home_score, away_score, winner))",
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    // Migration 0014 not applied yet: leave single picks working without erroring.
    if (/slips|slip_legs|schema cache/i.test(error.message)) return [];
    throw new Error(error.message);
  }
  type RawLeg = Record<string, unknown> & { games: Record<string, unknown> | null };
  type RawSlip = { id: string; stake: number; created_at: string; slip_legs: RawLeg[] | null };
  return ((data ?? []) as unknown as RawSlip[]).map((s) => ({
    id: String(s.id),
    stake: Number(s.stake),
    created_at: String(s.created_at),
    legs: (s.slip_legs ?? [])
      .filter((l) => l.games)
      .map((l) => {
        const g = l.games as Record<string, unknown>;
        return {
          game_id: String(l.game_id),
          market: l.market === "spread" ? ("spread" as Market) : ("ml" as Market),
          pick: String(l.pick),
          line: l.line == null ? null : Number(l.line),
          odds: Number(l.odds),
          voided: Boolean(l.voided),
          game_date: String(g.game_date),
          start_utc: String(g.start_utc),
          home: String(g.home),
          away: String(g.away),
          home_score: g.home_score == null ? null : Number(g.home_score),
          away_score: g.away_score == null ? null : Number(g.away_score),
          winner: (g.winner as string | null) ?? null,
        };
      })
      .sort((a, b) => a.start_utc.localeCompare(b.start_utc) || a.game_id.localeCompare(b.game_id)),
  }));
}

export async function fetchBalance(): Promise<number> {
  const { data, error } = await supabase.rpc("my_balance");
  fail(error);
  return Number(data);
}

/**
 * Coin leaderboard from `coin_leaderboard_weekly` (supabase/migrations/0008), summed over the weeks
 * starting on or after `fromWeek` (a Monday, YYYY-MM-DD). Start and daily coins are not counted.
 */
export async function fetchCoinLeaderboard(fromWeek: string): Promise<CoinRow[]> {
  const { data, error } = await supabase
    .from("coin_leaderboard_weekly")
    .select("user_id, display_name, picks, draft, stat, total, settled_picks")
    .gte("week_start", fromWeek);
  fail(error);
  const byUser = new Map<string, CoinRow>();
  for (const r of data ?? []) {
    const row = byUser.get(r.user_id) ?? { user_id: r.user_id, display_name: r.display_name, picks: 0, draft: 0, stat: 0, total: 0, settled_picks: 0 };
    row.picks += Number(r.picks);
    row.draft += Number(r.draft);
    row.stat += Number(r.stat);
    row.total += Number(r.total);
    row.settled_picks += Number(r.settled_picks);
    byUser.set(r.user_id, row);
  }
  return [...byUser.values()].sort((a, b) => b.total - a.total || a.display_name.localeCompare(b.display_name));
}
