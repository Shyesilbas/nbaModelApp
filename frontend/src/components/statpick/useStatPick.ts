import { useEffect, useMemo, useState } from "react";
import { scoreKey, type DraftGame } from "../../api/draft";
import {
  STAT_KEYS,
  STAT_TARGET,
  fetchMyStatPicks,
  fetchMyStatResults,
  fetchRecentStatPickPlayerIds,
  fetchStatLines,
  fetchStatPickDay,
  removeStatPick,
  setStatPick,
  type StatKey,
  type StatLineMap,
  type StatPick,
  type StatPoolPlayer,
  type StatResult,
} from "../../api/statPick";
import { openSignIn, useAuth } from "../../lib/auth";
import { usDate, type DayKey, type GameState } from "../draft/useDraft";
import { useDayInjuries } from "../draft/useDayInjuries";
import { fetchLiveStatLines, liveStatLinesFrom } from "./liveStats";
import { useLiveBoxes } from "../live/useLive";

const REFRESH_MS = 120_000;
/** Box scores of games on now, read straight from ESPN for live values (never stored from here). */
const LIVE_MS = 30_000;

export type PickStatus = "empty" | "upcoming" | "live" | "hit" | "miss";

export interface TargetRow {
  stat: StatKey;
  target: number;
  pick: StatPick | undefined;
  player: StatPoolPlayer | undefined;
  /** The stat so far (null before the player's game has a box score line). */
  value: number | null;
  status: PickStatus;
}

interface DayData {
  key: string;
  pool: StatPoolPlayer[];
  games: DraftGame[];
  error: string | null;
}

/**
 * Stat pick state: the day's pool and games, the signed-in user's four picks with live values, and
 * the user's settled days. Refreshed every two minutes, ESPN every 30 seconds while a picked game is on.
 */
export function useStatPick() {
  const auth = useAuth();
  const userId = auth.session?.user.id ?? null;
  const [days] = useState(() => ({ today: usDate(0), tomorrow: usDate(1) }));
  const [dayKey, setDayKeyState] = useState<DayKey>("today");
  const [dayChosen, setDayChosen] = useState(false);
  const day = days[dayKey];
  const [reloadKey, setReloadKey] = useState(0);
  const [tick, setTick] = useState(0);
  const [espnTick, setEspnTick] = useState(0);
  const [data, setData] = useState<DayData | null>(null);
  const [picks, setPicks] = useState<{ key: string; list: StatPick[] } | null>(null);
  const [cooldown, setCooldown] = useState<{ key: string; map: Map<number, string> } | null>(null);
  const [stored, setStored] = useState<{ key: string; lines: StatLineMap; at: number } | null>(null);
  const [espn, setEspn] = useState<{ day: string; lines: StatLineMap; at: number } | null>(null);
  const [results, setResults] = useState<{ key: string; list: StatResult[] } | null>(null);
  const [pending, setPending] = useState<StatKey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const injuryOf = useDayInjuries(day, tick);

  const dataKey = `${day}|${reloadKey}`;
  const picksKey = userId ? `${userId}|${day}|${reloadKey}` : null;
  const storedKey = `${day}|${tick}|${reloadKey}`;
  const resultsKey = userId ? `${userId}|${tick}|${reloadKey}` : null;

  useEffect(() => {
    let cancelled = false;
    fetchStatPickDay(day).then(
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
    if (!picksKey || !userId) return;
    let cancelled = false;
    fetchMyStatPicks(userId, day).then(
      (list) => !cancelled && setPicks({ key: picksKey, list }),
      () => !cancelled && setPicks({ key: picksKey, list: [] }),
    );
    fetchRecentStatPickPlayerIds(userId, day).then(
      (map) => !cancelled && setCooldown({ key: picksKey, map }),
      () => !cancelled && setCooldown({ key: picksKey, map: new Map() }),
    );
    return () => {
      cancelled = true;
    };
  }, [picksKey, userId, day]);

  useEffect(() => {
    if (!resultsKey || !userId) return;
    let cancelled = false;
    fetchMyStatResults(userId).then(
      (list) => !cancelled && setResults({ key: resultsKey, list }),
      () => !cancelled && setResults((prev) => prev ?? { key: resultsKey, list: [] }),
    );
    return () => {
      cancelled = true;
    };
  }, [resultsKey, userId]);

  const current = data?.key === dataKey ? data : null;
  const myPicks = picks?.key === picksKey ? picks.list : [];
  const pickedGameIds = [...new Set(myPicks.map((p) => p.game_id))].sort().join(",");

  useEffect(() => {
    let cancelled = false;
    fetchStatLines(pickedGameIds ? pickedGameIds.split(",") : []).then(
      (lines) => !cancelled && setStored({ key: storedKey, lines, at: Date.now() }),
      () => !cancelled && setStored({ key: storedKey, lines: {}, at: Date.now() }),
    );
    return () => {
      cancelled = true;
    };
  }, [storedKey, pickedGameIds]);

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

  // Push on: the hub's day box feed replaces the 30 s fetch below while its socket is up.
  // Only while a picked game has tipped off and is not stored as final (time from the last stored
  // refresh, so the socket is not open all day before tip-off).
  const storedAt = stored?.at ?? 0;
  const storedFinal = new Set(
    Object.entries(stored?.key === storedKey ? stored.lines : {}).filter(([, v]) => v.final).map(([k]) => k.split(":")[0]),
  );
  const pickedOn = Boolean(
    current &&
      pickedGameIds &&
      current.games.some(
        (g) =>
          pickedGameIds.split(",").includes(g.game_id) &&
          !g.winner &&
          !storedFinal.has(g.game_id) &&
          Date.parse(g.start_utc) <= storedAt,
      ),
  );
  const boxes = useLiveBoxes(pickedOn ? day : null);
  const boxesOn = boxes !== null;
  const pushed = useMemo(() => {
    if (!boxes || !current || !pickedGameIds) return null;
    const picked = new Set(pickedGameIds.split(","));
    const games = current.games.filter((g) => picked.has(g.game_id) && !g.winner);
    return { day, lines: liveStatLinesFrom(boxes.games, games, current.pool), at: boxes.at };
  }, [boxes, current, pickedGameIds, day]);
  const espnNow = pushed ?? espn;

  const now = Math.max(stored?.at ?? 0, espnNow?.at ?? 0);
  const lines: StatLineMap = { ...(stored?.key === storedKey ? stored.lines : {}) };
  if (espnNow?.day === day) {
    for (const [k, v] of Object.entries(espnNow.lines)) if (!lines[k]?.final) lines[k] = v;
  }
  const games = current?.games ?? [];
  const gameById = new Map(games.map((g) => [g.game_id, g]));
  const finalGames = new Set(Object.entries(lines).filter(([, s]) => s.final).map(([k]) => k.split(":")[0]));

  const gameState = (gameId: string): GameState => {
    const g = gameById.get(gameId);
    if (!g || !now || Date.parse(g.start_utc) > now) return "upcoming";
    return g.winner || finalGames.has(gameId) ? "final" : "live";
  };

  // ESPN: picked games that have tipped off and are not stored as final.
  const liveGames = games.filter((g) => pickedGameIds.includes(g.game_id) && gameState(g.game_id) === "live");
  const liveIds = liveGames.map((g) => g.game_id).join(",");
  useEffect(() => {
    if (!current || !liveIds || boxesOn) return;
    const ctrl = new AbortController();
    const wanted = current.games.filter((g) => liveIds.split(",").includes(g.game_id));
    fetchLiveStatLines(day, wanted, current.pool, ctrl.signal).then(
      (l) => setEspn({ day, lines: l, at: Date.now() }),
      () => undefined,
    );
    return () => ctrl.abort();
  }, [espnTick, current, liveIds, day, boxesOn]);

  const poolById = new Map((current?.pool ?? []).map((p) => [p.player_id, p]));
  const rows: TargetRow[] = STAT_KEYS.map((stat) => {
    const pick = myPicks.find((p) => p.stat === stat);
    const target = STAT_TARGET[stat];
    if (!pick) return { stat, target, pick, player: undefined, value: null, status: "empty" };
    const line = lines[scoreKey(pick.game_id, pick.player_id)];
    const value = line ? line[stat] : null;
    const state = gameState(pick.game_id);
    const status: PickStatus =
      value != null && value >= target ? "hit" : state === "final" ? "miss" : state === "live" ? "live" : "upcoming";
    return { stat, target, pick, player: poolById.get(pick.player_id), value, status };
  });

  const setDayKey = (k: DayKey) => {
    setDayKeyState(k);
    setDayChosen(true);
    setError(null);
  };

  const choose = async (stat: StatKey, p: StatPoolPlayer) => {
    if (!userId) {
      openSignIn();
      return;
    }
    setError(null);
    setPending(stat);
    try {
      const existing = myPicks.find((x) => x.stat === stat);
      const pick = await setStatPick(userId, day, stat, p.player_id, existing);
      setPicks({ key: picksKey ?? "", list: [...myPicks.filter((x) => x.stat !== stat), pick] });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setReloadKey((k) => k + 1);
    } finally {
      setPending(null);
    }
  };

  const remove = async (stat: StatKey) => {
    if (!userId) return;
    setError(null);
    setPending(stat);
    try {
      if (await removeStatPick(userId, day, stat)) setPicks({ key: picksKey ?? "", list: myPicks.filter((x) => x.stat !== stat) });
      else setError("locked");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPending(null);
    }
  };

  const resultList = results?.key === resultsKey ? results.list : [];

  return {
    authReady: auth.ready,
    userId,
    days,
    day,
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
    rows,
    /** Player id -> the target he is picked for. */
    pickedFor: new Map(myPicks.map((p) => [p.player_id, p.stat] as const)),
    /** Player id -> last date picked within the 3-day cooldown window. */
    cooldownByPlayer: cooldown?.key === picksKey ? cooldown.map : new Map<number, string>(),
    /** The day's settled result (null until every picked game is over and the settle job has run). */
    result: resultList.find((r) => r.game_date === day) ?? null,
    history: resultList,
    liveAt: espn?.day === day && liveIds ? espn.at : null,
    choose,
    remove,
    pending,
    error,
  };
}

export type StatPickState = ReturnType<typeof useStatPick>;
