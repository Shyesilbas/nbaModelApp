import { supabase } from "../lib/supabase";
import {
  fetchMyHistory,
  fetchMySlips,
  pickPayout,
  pickWon,
  slipPayout,
  slipStatusOf,
  slipTotalOdds,
  type BetHistoryRow,
  type Market,
  type SlipHistoryRow,
} from "./pickem";
import { fetchMyStatResults, type StatResult } from "./statPick";

/**
 * User game notifications derived from settled Supabase records:
 *   - Pick'em (`picks`, `spread_picks`, and multi-game `slips` once `games.winner` is written)
 *   - Daily Draft prizes (`draft_prizes`)
 *   - Stat Picks results (`stat_pick_results`)
 * Read state is stored per user in localStorage so no extra backend table is needed.
 */

export type NotificationKind = "pick" | "slip" | "draft" | "stat";
export type NotificationOutcome = "win" | "loss" | "neutral";
export type NotificationTargetTab = "pickem" | "draft" | "stat-pick";

export interface PickNotificationMeta {
  kind: "pick";
  market: Market;
  gameId: string;
  away: string;
  home: string;
  awayScore: number | null;
  homeScore: number | null;
  pick: string;
  line?: number;
  stake: number;
}

export interface SlipNotificationMeta {
  kind: "slip";
  slipId: string;
  legsCount: number;
  totalOdds: number;
  stake: number;
}

export interface DraftNotificationMeta {
  kind: "draft";
  rank: number;
  entrants: number;
  points: number;
}

export interface StatNotificationMeta {
  kind: "stat";
  hits: number;
  picks: number;
}

export type NotificationMeta = PickNotificationMeta | SlipNotificationMeta | DraftNotificationMeta | StatNotificationMeta;

export interface GameNotification {
  id: string;
  kind: NotificationKind;
  outcome: NotificationOutcome;
  /** Net coin change: positive for wins/prizes, negative for lost pick stakes, 0 for 0-coin stat days. */
  coins: number;
  /** US game date (YYYY-MM-DD). */
  date: string;
  /** ISO timestamp used for chronological sorting. */
  sortTime: string;
  tab: NotificationTargetTab;
  meta: NotificationMeta;
}

interface DraftPrizeRow {
  game_date: string;
  rank: number;
  entrants: number;
  points: number;
  coins: number;
  created_at: string;
}

interface StatResultWithTime extends StatResult {
  created_at?: string;
}

const SEEN_STORAGE_PREFIX = "nba-intel-notif-seen:";
const MAX_STORED_SEEN = 250;
const FIRST_VISIT_UNREAD_DAYS = 3;

async function fetchMyDraftPrizes(userId: string, limit = 20): Promise<DraftPrizeRow[]> {
  const { data, error } = await supabase
    .from("draft_prizes")
    .select("game_date, rank, entrants, points, coins, created_at")
    .eq("user_id", userId)
    .order("game_date", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    game_date: String(r.game_date),
    rank: Number(r.rank),
    entrants: Number(r.entrants),
    points: Number(r.points),
    coins: Number(r.coins),
    created_at: String(r.created_at),
  }));
}

async function fetchMyStatResultsWithTime(userId: string, limit = 20): Promise<StatResultWithTime[]> {
  const { data, error } = await supabase
    .from("stat_pick_results")
    .select("game_date, picks, hits, coins, created_at")
    .eq("user_id", userId)
    .order("game_date", { ascending: false })
    .limit(limit);
  if (error) {
    // Fallback to the existing typed helper if created_at is ever unavailable.
    return fetchMyStatResults(userId, limit);
  }
  return (data ?? []).map((r) => ({
    game_date: String(r.game_date),
    picks: Number(r.picks),
    hits: Number(r.hits),
    coins: Number(r.coins),
    created_at: r.created_at ? String(r.created_at) : undefined,
  }));
}

function fromPick(row: BetHistoryRow): GameNotification | null {
  const won = pickWon(row);
  if (won === null) return null;
  const payout = pickPayout(row.stake, row.odds);
  const coins = won ? payout - row.stake : -row.stake;
  return {
    id: `pick:${row.market}:${row.game_id}`,
    kind: "pick",
    outcome: won ? "win" : "loss",
    coins,
    date: row.game_date,
    sortTime: row.start_utc,
    tab: "pickem",
    meta: {
      kind: "pick",
      market: row.market,
      gameId: row.game_id,
      away: row.away,
      home: row.home,
      awayScore: row.away_score,
      homeScore: row.home_score,
      pick: row.pick,
      line: row.line,
      stake: row.stake,
    },
  };
}

function fromDraftPrize(row: DraftPrizeRow): GameNotification {
  return {
    id: `draft:${row.game_date}`,
    kind: "draft",
    outcome: "win",
    coins: row.coins,
    date: row.game_date,
    sortTime: row.created_at,
    tab: "draft",
    meta: {
      kind: "draft",
      rank: row.rank,
      entrants: row.entrants,
      points: row.points,
    },
  };
}

function fromStatResult(row: StatResultWithTime): GameNotification {
  return {
    id: `stat:${row.game_date}`,
    kind: "stat",
    outcome: row.coins > 0 ? "win" : "neutral",
    coins: row.coins,
    date: row.game_date,
    sortTime: row.created_at ?? `${row.game_date}T23:59:59Z`,
    tab: "stat-pick",
    meta: {
      kind: "stat",
      hits: row.hits,
      picks: row.picks,
    },
  };
}

function fromSlip(slip: SlipHistoryRow, now: number): GameNotification | null {
  const status = slipStatusOf(slip, now);
  if (status !== "won" && status !== "lost") return null;
  const active = slip.legs.filter((l) => !l.voided);
  if (active.length === 0) return null;
  const totalOdds = slipTotalOdds(slip.legs);
  const payout = slipPayout(slip.stake, totalOdds);
  const coins = status === "won" ? payout - slip.stake : -slip.stake;
  const latest = active.reduce((best, l) => (l.start_utc > best.start_utc ? l : best), active[0]);
  return {
    id: `slip:${slip.id}`,
    kind: "slip",
    outcome: status === "won" ? "win" : "loss",
    coins,
    date: latest.game_date,
    sortTime: latest.start_utc,
    tab: "pickem",
    meta: {
      kind: "slip",
      slipId: slip.id,
      legsCount: active.length,
      totalOdds,
      stake: slip.stake,
    },
  };
}

/** Fetches the signed-in user's recent settled game notifications, newest first. */
export async function fetchNotifications(userId: string): Promise<GameNotification[]> {
  const now = Date.now();
  const [picks, slips, draftPrizes, statResults] = await Promise.all([
    fetchMyHistory(userId, 40),
    fetchMySlips(userId, 40).catch(() => [] as SlipHistoryRow[]),
    fetchMyDraftPrizes(userId, 20),
    fetchMyStatResultsWithTime(userId, 20),
  ]);

  const items: GameNotification[] = [];
  for (const row of picks) {
    const item = fromPick(row);
    if (item) items.push(item);
  }
  for (const slip of slips) {
    const item = fromSlip(slip, now);
    if (item) items.push(item);
  }
  for (const row of draftPrizes) items.push(fromDraftPrize(row));
  for (const row of statResults) items.push(fromStatResult(row));

  return items
    .sort((a, b) => b.sortTime.localeCompare(a.sortTime) || b.date.localeCompare(a.date) || a.id.localeCompare(b.id))
    .slice(0, 30);
}

/**
 * Loads the set of seen notification IDs for `userId`.
 * On a user's first visit on this browser (no stored key yet), items older than 3 days are
 * seeded as already seen so only recent outcomes appear unread.
 */
export function loadSeenNotificationIds(userId: string, items: GameNotification[]): Set<string> {
  const key = `${SEEN_STORAGE_PREFIX}${userId}`;
  try {
    const raw = localStorage.getItem(key);
    if (raw != null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return new Set(parsed.map(String));
    }
  } catch {
    // Ignore corrupt localStorage entries and fall through to initial seed.
  }

  const cutoff = Date.now() - FIRST_VISIT_UNREAD_DAYS * 86_400_000;
  const seeded = new Set<string>();
  for (const item of items) {
    const ts = Date.parse(item.sortTime);
    if (!Number.isNaN(ts) && ts < cutoff) seeded.add(item.id);
  }
  saveSeenNotificationIds(userId, seeded);
  return seeded;
}

export function saveSeenNotificationIds(userId: string, seen: Set<string>): void {
  const key = `${SEEN_STORAGE_PREFIX}${userId}`;
  try {
    const list = [...seen].slice(-MAX_STORED_SEEN);
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // Ignore storage quota errors.
  }
}
