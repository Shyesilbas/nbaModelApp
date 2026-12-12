import { pickWon, type BetHistoryRow } from "../../api/pickem";
import type { DraftDayResult } from "../../api/draft";
import type { StatPickDaySummary } from "../../api/statPick";
import { nextWeekStart } from "../../lib/usWeek";

/**
 * Personal form on the profile, one block per game, computed in the browser from the records the
 * page already loads (winner and handicap picks, draft days, stat pick days). No extra table.
 */

export interface Streak {
  /** Successes in a row up to the latest settled entry (0 when the latest one failed). */
  current: number;
  /** Longest run among the loaded history. */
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

/** Coins a settled pick won (net of the stake) or lost. */
const pickCoins = (r: BetHistoryRow, won: boolean) => (won ? Math.floor(r.stake * r.odds) - r.stake : -r.stake);

/** Settled picks in tip-off order; a game's winner pick comes before its handicap pick. */
function settledPicks(picks: BetHistoryRow[]) {
  return picks
    .map((r) => ({ r, won: pickWon(r) }))
    .filter((x): x is { r: BetHistoryRow; won: boolean } => x.won != null)
    .sort((a, b) => a.r.start_utc.localeCompare(b.r.start_utc) || a.r.market.localeCompare(b.r.market));
}

export interface PickWeek {
  won: number;
  lost: number;
  coins: number;
}

/** Correct picks in a row. */
export const pickStreak = (picks: BetHistoryRow[]) => streakOf(settledPicks(picks).map((x) => x.won));

export function pickWeek(monday: string, picks: BetHistoryRow[]): PickWeek {
  const week = settledPicks(picks).filter((x) => inWeek(x.r.game_date, monday));
  return {
    won: week.filter((x) => x.won).length,
    lost: week.filter((x) => !x.won).length,
    coins: week.reduce((s, x) => s + pickCoins(x.r, x.won), 0),
  };
}

export interface DraftWeek {
  days: number;
  bestRank: number | null;
  coins: number;
}

/**
 * Draft days with a prize in a row. A day counts once it is over (before `today`, a US date): its
 * prize is written when the day settles, and no prize then means the lineup finished outside the top half.
 */
export function draftStreak(drafts: DraftDayResult[], today: string): Streak {
  const done = drafts.filter((d) => d.game_date < today).sort((a, b) => a.game_date.localeCompare(b.game_date));
  return streakOf(done.map((d) => (d.prize ?? 0) > 0));
}

export function draftWeek(monday: string, drafts: DraftDayResult[]): DraftWeek {
  const week = drafts.filter((d) => inWeek(d.game_date, monday));
  const ranks = week.map((d) => d.rank).filter((n): n is number => n != null);
  return {
    days: week.length,
    bestRank: ranks.length ? Math.min(...ranks) : null,
    coins: week.reduce((s, d) => s + (d.prize ?? 0), 0),
  };
}

export interface StatWeek {
  hits: number;
  picks: number;
  coins: number;
}

/** Settled stat pick days in a row that paid coins (3 or 4 targets hit). */
export function statStreak(days: StatPickDaySummary[]): Streak {
  const done = days.filter((d) => d.hits != null).sort((a, b) => a.game_date.localeCompare(b.game_date));
  return streakOf(done.map((d) => (d.coins ?? 0) > 0));
}

export function statWeek(monday: string, days: StatPickDaySummary[]): StatWeek {
  const week = days.filter((d) => inWeek(d.game_date, monday) && d.hits != null);
  return {
    hits: week.reduce((s, d) => s + (d.hits ?? 0), 0),
    picks: week.reduce((s, d) => s + d.picks, 0),
    coins: week.reduce((s, d) => s + (d.coins ?? 0), 0),
  };
}

/** Hit rate in whole percent, or null with nothing settled. */
export const hitRate = (won: number, lost: number) => (won + lost > 0 ? Math.round((won / (won + lost)) * 100) : null);

/** Today's US (New York) date as YYYY-MM-DD; game dates use it. */
export function usToday(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(now);
}
