import { useEffect, useMemo, useState } from "react";
import { fetchLiveGame, fetchLiveScoreboard, liveBase, matchupKey, type LiveGame, type LiveGameDetail } from "../../api/liveGame";

/** List refresh while the fixture list is on screen; ESPN itself refreshes about every 9 seconds. */
export const SCOREBOARD_MS = 5_000;
/** List refresh while a game detail is open: only needed to notice that the game has ended. */
export const SCOREBOARD_BACKGROUND_MS = 30_000;
/**
 * Open game refresh. ESPN caches its answer for 7 seconds and the relay adds nothing measurable, so
 * this interval is the only delay the app adds: 3 s keeps it small without doubling relay requests.
 */
export const GAME_MS = 3_000;

interface PollResult<T> {
  key: string;
  data?: T;
  prev?: T;
  error?: string;
}

/**
 * Polls `load(key)` every `interval` ms while `key` is set and the page is visible. Keeps the last
 * good payload when a poll fails, ignores responses for an older key, and keeps the previous payload
 * so callers can tell what just arrived.
 */
function usePoll<T>(
  key: string | null,
  load: (key: string, signal: AbortSignal) => Promise<T>,
  interval: number,
  reloadKey: number,
) {
  const [result, setResult] = useState<PollResult<T> | null>(null);
  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const ctrl = new AbortController();
    const tick = () => {
      // A hidden tab does not poll: it saves the relay's daily request budget.
      if (document.visibilityState === "hidden") return;
      load(key, ctrl.signal).then(
        (data) => {
          if (!cancelled) setResult((r) => ({ key, data, prev: r?.key === key ? r.data : undefined }));
        },
        (err: Error) => {
          if (cancelled || err.name === "AbortError") return;
          setResult((r) => ({ key, data: r?.key === key ? r.data : undefined, error: err.message }));
        },
      );
    };
    tick();
    const id = window.setInterval(tick, interval);
    document.addEventListener("visibilitychange", tick);
    return () => {
      cancelled = true;
      ctrl.abort();
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [key, load, interval, reloadKey]);
  return result && result.key === key ? result : null;
}

// Poll keys carry the feed address too ("<base> <id>"), so switching to the mock starts afresh.
const split = (key: string) => {
  const i = key.indexOf(" ");
  return [key.slice(0, i), key.slice(i + 1)] as const;
};
const loadScoreboard = (key: string, signal: AbortSignal) => {
  const [base, date] = split(key);
  return fetchLiveScoreboard(date, signal, base);
};
const loadGame = (key: string, signal: AbortSignal) => {
  const [base, eventId] = split(key);
  return fetchLiveGame(eventId, signal, base);
};

/** ESPN games of `date` (`""` = whatever the feed has) with the last error; `date` null pauses it. */
export function useLiveScoreboardState(date: string | null, interval = SCOREBOARD_MS, base = liveBase(), reloadKey = 0) {
  const result = usePoll<LiveGame[]>(date === null ? null : `${base} ${date}`, loadScoreboard, interval, reloadKey);
  return { games: result?.data, error: result?.error ?? null };
}

/** ESPN games of `date` keyed by `matchupKey`; `date` null pauses it. */
export function useLiveScoreboard(date: string | null, interval = SCOREBOARD_MS): Map<string, LiveGame> {
  const { games } = useLiveScoreboardState(date, interval);
  return useMemo(() => new Map((games ?? []).map((g) => [matchupKey(g.away.abbr, g.home.abbr), g])), [games]);
}

/** One game's play-by-play feed plus the ids of plays that arrived with the latest poll. */
export function useLiveGame(eventId: string | null, reloadKey: number, base = liveBase()) {
  const result = usePoll<LiveGameDetail>(eventId === null ? null : `${base} ${eventId}`, loadGame, GAME_MS, reloadKey);
  const game = result?.data;
  const previous = result?.prev;
  const freshIds = useMemo(() => {
    if (!game || !previous) return new Set<string>();
    const before = new Set(previous.plays.map((p) => p.id));
    return new Set(game.plays.filter((p) => !before.has(p.id)).map((p) => p.id));
  }, [game, previous]);
  return { game, error: result?.error ?? null, freshIds };
}
