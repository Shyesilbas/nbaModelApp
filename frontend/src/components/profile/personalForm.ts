import { pickPayout, pickWon, type BetHistoryRow } from "../../api/pickem";
import type { DraftDayPrize } from "../../api/draft";
import type { StatResult } from "../../api/statPick";
import { nextWeekStart } from "../../lib/usWeek";

/**
 * Personal form on the profile, one block per game, computed in the browser from records Supabase
 * already holds (winner and handicap picks, draft days and prizes, settled stat pick days). No extra table.
 */

export interface Streak {
  /** Successes in a row up to the latest settled entry (0 when the latest one failed). */
  current: number;
  /** Longest run over all time. */
  best: number;
  /** Settled entries the streak was counted over. */
  settled: number;
}

/** Streak over results in time order (oldest first). */
function streakOf(results: boolean[]): Streak {
  let best = 0;
  let run = 0;
  for (const ok of results) {
    run = ok ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { current: run, best, settled: results.length };
}

const inWeek = (day: string, monday: string) => day >= monday && day < nextWeekStart(monday);
const byDate = <T extends { game_date: string }>(a: T, b: T) => a.game_date.localeCompare(b.game_date);

// ---------------------------------------------------------------- predictions

/** Coins a settled pick won (net of the stake) or lost, as the balance counts them. */
const pickCoins = (r: BetHistoryRow, won: boolean) => (won ? pickPayout(r.stake, r.odds) - r.stake : -r.stake);

/** Settled picks in tip-off order; a game's winner pick comes before its handicap pick. */
function settledPicks(picks: BetHistoryRow[]) {
  return picks
    .map((r) => ({ r, won: pickWon(r) }))
    .filter((x): x is { r: BetHistoryRow; won: boolean } => x.won != null)
    .sort((a, b) => a.r.start_utc.localeCompare(b.r.start_utc) || a.r.market.localeCompare(b.r.market));
}

export interface PickRecord {
  won: number;
  lost: number;
  coins: number;
  /** Average odds of the picks that won and of those that lost (null when there are none). */
  wonOdds: number | null;
  lostOdds: number | null;
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

function pickRecord(list: { r: BetHistoryRow; won: boolean }[]): PickRecord {
  return {
    won: list.filter((x) => x.won).length,
    lost: list.filter((x) => !x.won).length,
    coins: list.reduce((s, x) => s + pickCoins(x.r, x.won), 0),
    wonOdds: avg(list.filter((x) => x.won).map((x) => x.r.odds)),
    lostOdds: avg(list.filter((x) => !x.won).map((x) => x.r.odds)),
  };
}

export function pickForm(picks: BetHistoryRow[], thisMonday: string, lastMonday: string) {
  const settled = settledPicks(picks);
  return {
    streak: streakOf(settled.map((x) => x.won)),
    week: pickRecord(settled.filter((x) => inWeek(x.r.game_date, thisMonday))),
    last: pickRecord(settled.filter((x) => inWeek(x.r.game_date, lastMonday))),
    all: pickRecord(settled),
  };
}

// ---------------------------------------------------------------- daily draft

export interface DraftRecord {
  days: number;
  /** Days that paid a prize. */
  prizeDays: number;
  coins: number;
}

function draftRecord(days: DraftDayPrize[]): DraftRecord {
  return {
    days: days.length,
    prizeDays: days.filter((d) => (d.prize ?? 0) > 0).length,
    coins: days.reduce((s, d) => s + (d.prize ?? 0), 0),
  };
}

/**
 * Draft streak counts prize days in a row. A day counts once it is over (before `today`, a US date):
 * its prize is written when the day settles, and no prize then means the lineup finished outside the top half.
 */
export function draftForm(days: DraftDayPrize[], today: string, thisMonday: string, lastMonday: string) {
  const done = days.filter((d) => d.game_date < today).sort(byDate);
  return {
    streak: streakOf(done.map((d) => (d.prize ?? 0) > 0)),
    week: draftRecord(days.filter((d) => inWeek(d.game_date, thisMonday))),
    last: draftRecord(days.filter((d) => inWeek(d.game_date, lastMonday))),
    all: draftRecord(days),
  };
}

// ---------------------------------------------------------------- stat picks

export interface StatRecord {
  /** Settled days by targets hit: index 0..4. */
  byHits: number[];
  days: number;
  coins: number;
}

function statRecord(results: StatResult[]): StatRecord {
  const byHits = [0, 0, 0, 0, 0];
  for (const r of results) byHits[Math.max(0, Math.min(4, r.hits))] += 1;
  return { byHits, days: results.length, coins: results.reduce((s, r) => s + r.coins, 0) };
}

/** Stat streak counts settled days in a row that paid coins (3 or 4 targets hit). */
export function statForm(results: StatResult[], thisMonday: string, lastMonday: string) {
  const done = [...results].sort(byDate);
  return {
    streak: streakOf(done.map((r) => r.coins > 0)),
    week: statRecord(results.filter((r) => inWeek(r.game_date, thisMonday))),
    last: statRecord(results.filter((r) => inWeek(r.game_date, lastMonday))),
    all: statRecord(results),
  };
}

// ---------------------------------------------------------------- shared

/** Hit rate in whole percent, or null with nothing settled. */
export const hitRate = (won: number, lost: number) => (won + lost > 0 ? Math.round((won / (won + lost)) * 100) : null);

/** Today's date in `timeZone` as YYYY-MM-DD (game dates use New York). */
export function dayIn(now: Date, timeZone = "America/New_York"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
}

/**
 * Coins won or lost in all games: the balance minus the 100 start coins and the 10 daily coins
 * (Istanbul days since sign-up, as `coin_balance` in supabase/migrations/0010), plus the stakes held
 * by picks not settled yet (the balance takes them out until the game ends).
 */
export function netGameCoins(balance: number, signedUp: Date, now: Date, openStakes: number): number {
  const days = Math.max(0, Math.round((Date.parse(dayIn(now, "Europe/Istanbul")) - Date.parse(dayIn(signedUp, "Europe/Istanbul"))) / 86_400_000));
  return balance - 100 - 10 * days + openStakes;
}
