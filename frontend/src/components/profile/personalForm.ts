import { pickWon, type BetHistoryRow } from "../../api/pickem";
import type { DraftDayResult } from "../../api/draft";
import type { StatPickDaySummary } from "../../api/statPick";
import { nextWeekStart } from "../../lib/usWeek";

/**
 * Personal form on the profile, computed in the browser from the records the page already loads
 * (winner and handicap picks, draft days, stat pick days). No extra table.
 */

export interface PickStreaks {
  /** Correct picks in a row up to the latest settled one (0 when the latest was wrong). */
  current: number;
  /** Longest run of correct picks among the loaded history. */
  best: number;
  /** Settled picks the streaks were counted over. */
  settled: number;
}

/** Streaks over settled picks in tip-off order; a game's winner pick comes before its handicap pick. */
export function pickStreaks(picks: BetHistoryRow[]): PickStreaks {
  const results = picks
    .map((r) => ({ r, won: pickWon(r) }))
    .filter((x): x is { r: BetHistoryRow; won: boolean } => x.won != null)
    .sort((a, b) => a.r.start_utc.localeCompare(b.r.start_utc) || a.r.market.localeCompare(b.r.market))
    .map((x) => x.won);
  let best = 0;
  let run = 0;
  for (const won of results) {
    run = won ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return { current: run, best, settled: results.length };
}

export interface WeekForm {
  /** Settled picks of the week. */
  won: number;
  lost: number;
  /** Coins won or lost on picks, plus draft prizes and stat pick coins of the week. */
  coins: number;
  statHits: number;
  statPicks: number;
  draftDays: number;
  bestRank: number | null;
}

const inWeek = (day: string, monday: string) => day >= monday && day < nextWeekStart(monday);

/** One US week (Monday `monday`, game dates) of the user's three games. */
export function weekForm(
  monday: string,
  picks: BetHistoryRow[],
  drafts: DraftDayResult[],
  statDays: StatPickDaySummary[],
): WeekForm {
  let won = 0;
  let lost = 0;
  let coins = 0;
  for (const r of picks) {
    if (!inWeek(r.game_date, monday)) continue;
    const w = pickWon(r);
    if (w == null) continue;
    if (w) {
      won += 1;
      coins += Math.floor(r.stake * r.odds) - r.stake;
    } else {
      lost += 1;
      coins -= r.stake;
    }
  }
  const weekDrafts = drafts.filter((d) => inWeek(d.game_date, monday));
  const ranks = weekDrafts.map((d) => d.rank).filter((n): n is number => n != null);
  coins += weekDrafts.reduce((s, d) => s + (d.prize ?? 0), 0);
  const weekStats = statDays.filter((d) => inWeek(d.game_date, monday) && d.hits != null);
  coins += weekStats.reduce((s, d) => s + (d.coins ?? 0), 0);
  return {
    won,
    lost,
    coins,
    statHits: weekStats.reduce((s, d) => s + (d.hits ?? 0), 0),
    statPicks: weekStats.reduce((s, d) => s + d.picks, 0),
    draftDays: weekDrafts.length,
    bestRank: ranks.length ? Math.min(...ranks) : null,
  };
}

/** Hit rate in whole percent, or null with nothing settled. */
export const hitRate = (won: number, lost: number) => (won + lost > 0 ? Math.round((won / (won + lost)) * 100) : null);
