import { useEffect, useState } from "react";
import {
  addToLineup,
  fetchDayEntries,
  fetchDraftDay,
  fetchDraftLeaderboard,
  fetchMyLineup,
  fetchScores,
  removeFromLineup,
  scoreKey,
  type DraftEntry,
  type DraftGame,
  type DraftLeaderRow,
  type PoolPlayer,
  type ScoreMap,
} from "../../api/draft";
import { openSignIn, useAuth } from "../../lib/auth";
import { fetchLiveFantasy, normName } from "./liveScores";
import { loadPrivateApiFresh } from "../../lib/dataCache";
import { CURRENT_SEASON } from "../../lib/constants";

export const LINEUP_SIZE = 5;
const REFRESH_MS = 120_000;
/** Box scores of games on now, read straight from ESPN for live points (never stored from here). */
const LIVE_MS = 30_000;

export type DayKey = "today" | "tomorrow";
export type GameState = "upcoming" | "live" | "final";

/** US Eastern game date, `offset` days from today, as YYYY-MM-DD. */
function usDate(offset: number): string {
  const d = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
  d.setDate(d.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

interface DayData {
  key: string;
  pool: PoolPlayer[];
  games: DraftGame[];
  error: string | null;
}

/** One player's line in the official injury report of the draft day. */
export interface PlayerInjury {
  status: string;
  reason: string;
}

type InjuryPayload = { players?: { team: string; player_name: string; player_id?: number | null; status: string; reason: string }[] };

export interface LineupSlot {
  entry: DraftEntry;
  player: PoolPlayer | undefined;
  locked: boolean;
  /** Fantasy points so far (null before his game has a box score). */
  fp: number | null;
  final: boolean;
  points: number;
  /** Points if known, else the average times the multiplier. */
  projected: number;
}

/**
 * Daily draft state: the day's pool and games, the signed-in user's lineup, live fantasy points and
 * the day's standings, refreshed every two minutes while the page is visible.
 */
export function useDraft() {
  const auth = useAuth();
  const userId = auth.session?.user.id ?? null;
  const [days] = useState(() => ({ today: usDate(0), tomorrow: usDate(1) }));
  const [dayKey, setDayKeyState] = useState<DayKey>("today");
  // Until the user picks a day, a day without a pool (no games today) moves on to tomorrow.
  const [dayChosen, setDayChosen] = useState(false);
  const day = days[dayKey];
  const [reloadKey, setReloadKey] = useState(0);
  const [tick, setTick] = useState(0);
  const [data, setData] = useState<DayData | null>(null);
  const [lineup, setLineup] = useState<{ key: string; entries: DraftEntry[] } | null>(null);
  const [live, setLive] = useState<{
    key: string;
    scores: ScoreMap;
    board: DraftLeaderRow[];
    entries: (DraftEntry & { user_id: string })[] | null;
    at: number;
  } | null>(null);
  const [espnTick, setEspnTick] = useState(0);
  const [espn, setEspn] = useState<{ day: string; scores: ScoreMap; at: number } | null>(null);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [injuryData, setInjuryData] = useState<{ key: string; players: NonNullable<InjuryPayload["players"]> } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const dataKey = `${day}|${reloadKey}`;
  const lineupKey = userId ? `${userId}|${day}|${reloadKey}` : null;
  const liveKey = `${day}|${tick}|${reloadKey}`;

  useEffect(() => {
    let cancelled = false;
    fetchDraftDay(day).then(
      (d) => {
        if (cancelled) return;
        setData({ key: dataKey, ...d, error: null });
        if (!dayChosen && dayKey === "today" && d.pool.length === 0) setDayKeyState("tomorrow");
      },
      (err) => !cancelled && setData({ key: dataKey, pool: [], games: [], error: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      cancelled = true;
    };
  }, [dataKey, day, dayChosen, dayKey]);

  useEffect(() => {
    if (!lineupKey || !userId) return;
    let cancelled = false;
    fetchMyLineup(userId, day).then(
      (entries) => !cancelled && setLineup({ key: lineupKey, entries }),
      () => !cancelled && setLineup({ key: lineupKey, entries: [] }),
    );
    return () => {
      cancelled = true;
    };
  }, [lineupKey, userId, day]);

  const injuryKey = `${day}|${tick}`;
  useEffect(() => {
    let cancelled = false;
    loadPrivateApiFresh<InjuryPayload>(`/frontend-data-api/injuries?season=${CURRENT_SEASON}&date=${day}`).then(
      (d) => !cancelled && setInjuryData({ key: injuryKey, players: d?.players ?? [] }),
      () => !cancelled && setInjuryData((prev) => prev ?? { key: injuryKey, players: [] }),
    );
    return () => {
      cancelled = true;
    };
  }, [injuryKey, day]);

  const current = data?.key === dataKey ? data : null;
  const gameIds = (current?.games ?? []).map((g) => g.game_id).join(",");

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchScores(gameIds ? gameIds.split(",") : []),
      fetchDraftLeaderboard(day),
      fetchDayEntries(day).catch(() => null),
    ]).then(
      ([scores, board, entries]) => !cancelled && setLive({ key: liveKey, scores, board, entries, at: Date.now() }),
      () => !cancelled && setLive({ key: liveKey, scores: {}, board: [], entries: null, at: Date.now() }),
    );
    return () => {
      cancelled = true;
    };
  }, [liveKey, gameIds, day]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (!document.hidden) setTick((t) => t + 1);
    }, REFRESH_MS);
    const espnTimer = window.setInterval(() => {
      if (!document.hidden) setEspnTick((t) => t + 1);
    }, LIVE_MS);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(espnTimer);
    };
  }, []);

  // Live points: only games that have tipped off, are not settled yet and have someone's player in them.
  const draftedGames = [...new Set([
    ...(live?.entries ?? []).map((e) => e.game_id),
    ...(lineup?.key === lineupKey ? lineup.entries : []).map((e) => e.game_id),
  ])].sort().join(",");
  const settled = Object.entries(live?.scores ?? {}).filter(([, v]) => v.final).map(([k]) => k.split(":")[0]);
  const settledKey = [...new Set(settled)].sort().join(",");

  useEffect(() => {
    if (!current || !draftedGames) return;
    const drafted = new Set(draftedGames.split(","));
    const done = new Set(settledKey ? settledKey.split(",") : []);
    const t = Date.now();
    const onNow = current.games.filter(
      (g) => drafted.has(g.game_id) && !g.winner && !done.has(g.game_id) && Date.parse(g.start_utc) <= t,
    );
    if (onNow.length === 0) return;
    const ctrl = new AbortController();
    fetchLiveFantasy(day, onNow, current.pool, ctrl.signal).then(
      (scores) => setEspn({ day, scores, at: Date.now() }),
      () => undefined,
    );
    return () => ctrl.abort();
  }, [espnTick, current, draftedGames, settledKey, day]);

  const now = Math.max(live?.at ?? 0, espn?.at ?? 0);
  // Stored points win once final; until then the fresher ESPN reading wins.
  const scores: ScoreMap = { ...(live?.scores ?? {}) };
  if (espn?.day === day) {
    for (const [k, v] of Object.entries(espn.scores)) if (!scores[k]?.final) scores[k] = v;
  }
  const games = current?.games ?? [];
  const gameById = new Map(games.map((g) => [g.game_id, g]));
  const finalGames = new Set(Object.entries(scores).filter(([, s]) => s.final).map(([k]) => k.split(":")[0]));

  const gameState = (gameId: string): GameState => {
    const g = gameById.get(gameId);
    if (!g || !now || Date.parse(g.start_utc) > now) return "upcoming";
    return g.winner || finalGames.has(gameId) ? "final" : "live";
  };

  const entries = lineup?.key === lineupKey ? lineup.entries : [];
  const poolById = new Map((current?.pool ?? []).map((p) => [p.player_id, p]));
  const slots: LineupSlot[] = entries.map((entry) => {
    const s = scores[scoreKey(entry.game_id, entry.player_id)];
    const player = poolById.get(entry.player_id);
    const points = s ? s.fp * entry.multiplier : 0;
    return {
      entry,
      player,
      locked: gameState(entry.game_id) !== "upcoming",
      fp: s ? s.fp : null,
      final: Boolean(s?.final),
      points,
      projected: s?.final ? points : s ? Math.max(points, (player?.avg_fp ?? 0) * entry.multiplier) : (player?.avg_fp ?? 0) * entry.multiplier,
    };
  });

  // Report lines by NBA id, else by team and name (the report carries no id for some players).
  const injuryById = new Map<number, PlayerInjury>();
  const injuryByName = new Map<string, PlayerInjury>();
  for (const r of injuryData?.players ?? []) {
    const v = { status: r.status, reason: r.reason };
    if (r.player_id) injuryById.set(Number(r.player_id), v);
    injuryByName.set(`${r.team}|${normName(r.player_name)}`, v);
  }
  const injuryOf = (p: PoolPlayer | undefined): PlayerInjury | undefined =>
    p ? injuryById.get(p.player_id) ?? injuryByName.get(`${p.team}|${normName(p.name)}`) : undefined;

  const setDayKey = (k: DayKey) => {
    setDayKeyState(k);
    setDayChosen(true);
    setError(null);
  };

  const add = async (p: PoolPlayer) => {
    if (!userId) {
      openSignIn();
      return;
    }
    setError(null);
    setPendingId(p.player_id);
    try {
      const entry = await addToLineup(userId, day, p.player_id);
      setLineup({ key: lineupKey ?? "", entries: [...entries, entry] });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPendingId(null);
    }
  };

  const remove = async (playerId: number) => {
    if (!userId) return;
    setError(null);
    setPendingId(playerId);
    try {
      const removed = await removeFromLineup(userId, day, playerId);
      if (removed) setLineup({ key: lineupKey ?? "", entries: entries.filter((x) => x.player_id !== playerId) });
      else setError("locked");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPendingId(null);
    }
  };

  return {
    authReady: auth.ready,
    userId,
    days,
    dayKey,
    setDayKey,
    loading: !current,
    loadError: current?.error ?? null,
    retry: () => setReloadKey((k) => k + 1),
    pool: current?.pool ?? [],
    games,
    gameById,
    gameState,
    injuryOf,
    slots,
    inLineup: new Set(entries.map((e) => e.player_id)),
    full: entries.length >= LINEUP_SIZE,
    board: liveBoard(live?.board ?? [], live?.entries ?? null, scores).sort(
      (a, b) => b.points - a.points || a.display_name.localeCompare(b.display_name),
    ),
    /** When ESPN points were last read (null when no game of the day is on). */
    liveAt: espn?.day === day ? espn.at : null,
    boardLoaded: Boolean(live),
    add,
    remove,
    pendingId,
    error,
    clearError: () => setError(null),
  };
}

export type DraftState = ReturnType<typeof useDraft>;

/** The day's table from the visible lineups and the merged points; the stored table when lineups are unavailable. */
function liveBoard(
  stored: DraftLeaderRow[],
  entries: (DraftEntry & { user_id: string })[] | null,
  scores: ScoreMap,
): DraftLeaderRow[] {
  if (!entries) return [...stored];
  const names = new Map(stored.map((r) => [r.user_id, r.display_name]));
  const rows = new Map<string, DraftLeaderRow>();
  for (const e of entries) {
    const name = names.get(e.user_id);
    if (!name) continue;
    const row = rows.get(e.user_id) ?? { user_id: e.user_id, display_name: name, players: 0, scored: 0, points: 0 };
    const s = scores[scoreKey(e.game_id, e.player_id)];
    row.players += 1;
    if (s) {
      row.scored += 1;
      row.points = Math.round((row.points + s.fp * e.multiplier) * 10) / 10;
    }
    rows.set(e.user_id, row);
  }
  return [...rows.values()];
}
