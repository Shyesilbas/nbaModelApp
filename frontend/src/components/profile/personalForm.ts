import {
  pickPayout,
  pickWon,
  slipPayout,
  slipStatusOf,
  slipTotalOdds,
  type BetHistoryRow,
  type SlipHistoryRow,
} from "../../api/pickem";
import type { DraftDayPrize } from "../../api/draft";
import type { StatResult } from "../../api/statPick";
import { TR_TZ, dayIn, nextWeekStart } from "../../lib/dates";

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

interface SettledEntry {
  game_date: string;
  sortTime: string;
  won: boolean;
  odds: number;
  coins: number;
}

/** Settled single picks and slips in tip-off order. */
function settledEntries(picks: BetHistoryRow[], slips: SlipHistoryRow[]): SettledEntry[] {
  const out: SettledEntry[] = [];
  for (const r of picks) {
    const won = pickWon(r);
    if (won == null) continue;
    out.push({
      game_date: r.game_date,
      sortTime: `${r.start_utc}|${r.market}`,
      won,
      odds: r.odds,
      coins: won ? pickPayout(r.stake, r.odds) - r.stake : -r.stake,
    });
  }
  const now = Date.now();
  for (const s of slips) {
    const st = slipStatusOf(s, now);
    if (st !== "won" && st !== "lost") continue;
    const active = s.legs.filter((l) => !l.voided);
    if (active.length === 0) continue;
    const latest = active.reduce((best, l) => (l.start_utc > best.start_utc ? l : best), active[0]);
    const totalOdds = slipTotalOdds(s.legs);
    const won = st === "won";
    out.push({
      game_date: latest.game_date,
      sortTime: `${latest.start_utc}|slip|${s.id}`,
      won,
      odds: totalOdds,
      coins: won ? slipPayout(s.stake, totalOdds) - s.stake : -s.stake,
    });
  }
  return out.sort((a, b) => a.sortTime.localeCompare(b.sortTime));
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

function pickRecord(list: SettledEntry[]): PickRecord {
  return {
    won: list.filter((x) => x.won).length,
    lost: list.filter((x) => !x.won).length,
    coins: list.reduce((s, x) => s + x.coins, 0),
    wonOdds: avg(list.filter((x) => x.won).map((x) => x.odds)),
    lostOdds: avg(list.filter((x) => !x.won).map((x) => x.odds)),
  };
}

export function pickForm(picks: BetHistoryRow[], thisMonday: string, seasonFrom: string, slips: SlipHistoryRow[] = []) {
  const settled = settledEntries(picks, slips);
  return {
    streak: streakOf(settled.map((x) => x.won)),
    week: pickRecord(settled.filter((x) => inWeek(x.game_date, thisMonday))),
    season: pickRecord(settled.filter((x) => x.game_date >= seasonFrom)),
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
export function draftForm(days: DraftDayPrize[], today: string, thisMonday: string, seasonFrom: string) {
  const done = days.filter((d) => d.game_date < today).sort(byDate);
  return {
    streak: streakOf(done.map((d) => (d.prize ?? 0) > 0)),
    week: draftRecord(days.filter((d) => inWeek(d.game_date, thisMonday))),
    season: draftRecord(days.filter((d) => d.game_date >= seasonFrom)),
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
export function statForm(results: StatResult[], thisMonday: string, seasonFrom: string) {
  const done = [...results].sort(byDate);
  return {
    streak: streakOf(done.map((r) => r.coins > 0)),
    week: statRecord(results.filter((r) => inWeek(r.game_date, thisMonday))),
    season: statRecord(results.filter((r) => r.game_date >= seasonFrom)),
    all: statRecord(results),
  };
}

// ---------------------------------------------------------------- shared

/** Hit rate in whole percent, or null with nothing settled. */
export const hitRate = (won: number, lost: number) => (won + lost > 0 ? Math.round((won / (won + lost)) * 100) : null);

/**
 * Coins won or lost in all games: the balance minus the 100 start coins and the 10 daily coins
 * (Istanbul days since sign-up, as `coin_balance` in supabase/migrations/0010), plus the stakes held
 * by picks not settled yet (the balance takes them out until the game ends).
 */
export function netGameCoins(balance: number, signedUp: Date, now: Date, openStakes: number): number {
  const days = Math.max(0, Math.round((Date.parse(dayIn(now, TR_TZ)) - Date.parse(dayIn(signedUp, TR_TZ))) / 86_400_000));
  return balance - 100 - 10 * days + openStakes;
}
