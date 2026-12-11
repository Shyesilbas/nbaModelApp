import { useEffect, useMemo, useState } from "react";
import {
  fetchLiveGame,
  fetchLiveScoreboard,
  liveBase,
  matchupKey,
  parseLiveGame,
  type Json,
  type LiveGame,
  type LiveGameDetail,
} from "../../api/liveGame";
import { applyPatch, pushUrl } from "../../api/livePush";

/** List refresh while the fixture list is on screen; ESPN itself refreshes about every 9 seconds. */
export const SCOREBOARD_MS = 5_000;
/** List refresh while a game detail is open: only needed to notice that the game has ended. */
export const SCOREBOARD_BACKGROUND_MS = 30_000;
/**
 * Interval for "load once, do not repeat": with push on, an open game learns its own status from the
 * socket, so the list behind it keeps its last answer instead of polling (FixturesTab).
 */
export const POLL_ONCE = 0;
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
    const id = interval > 0 ? window.setInterval(tick, interval) : undefined;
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

interface PushState {
  key: string;
  data?: LiveGameDetail;
  prev?: LiveGameDetail;
  open: boolean;
}

/** Longest wait before reconnecting a dropped push socket (doubles from 2 s). */
const PUSH_RETRY_MAX_MS = 30_000;

/**
 * One game over the push hub's WebSocket (api/livePush.ts): "full" replaces the game, "delta" adds
 * new plays and the latest header, box score and win probability. Reconnects with a growing pause;
 * a hidden tab closes the socket like polling stops. `open` is true while the socket delivers.
 */
function usePush(url: string | null, eventId: string | null, reloadKey: number): PushState | null {
  const key = url && eventId ? `${url} ${eventId} ${reloadKey}` : null;
  const [state, setState] = useState<PushState | null>(null);
  useEffect(() => {
    if (!url || !eventId || !key) return;
    let ws: WebSocket | null = null;
    let raw: Json | null = null;
    let seq = 0;
    let retry = 0;
    let timer: number | undefined;
    let stopped = false;

    const apply = (msg: Json) => {
      if (msg.type === "full") {
        raw = msg.game;
        seq = msg.seq;
      } else if (msg.type === "patch" && raw) {
        if (msg.from !== seq) {
          // a missed update: reconnect, the hub starts every connection with the whole game
          ws?.close(4000, "gap");
          return;
        }
        raw = applyPatch(raw, msg.patch) as Json;
        seq = msg.seq;
      } else return;
      const data = parseLiveGame(eventId, raw as Json);
      setState((s) => ({ key, data, prev: s?.key === key ? s.data : undefined, open: true }));
    };

    const connect = () => {
      if (stopped || document.visibilityState === "hidden") return;
      // v=2: this page applies "patch" messages (only the changed fields).
      ws = new WebSocket(`${url}?event=${encodeURIComponent(eventId)}&v=2`);
      ws.onmessage = (ev) => {
        retry = 0;
        try {
          apply(JSON.parse(String(ev.data)));
        } catch {
          // a malformed message: the next full update repairs the game
        }
      };
      ws.onclose = () => {
        ws = null;
        raw = null; // a delta after a reconnect needs the full game first; the hub sends it on connect
        setState((s) => (s?.key === key ? { ...s, open: false } : s));
        if (stopped) return;
        const wait = Math.min(PUSH_RETRY_MAX_MS, 2_000 * 2 ** retry);
        retry += 1;
        timer = window.setTimeout(connect, wait);
      };
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") ws?.close(1000, "hidden");
      else if (!ws) {
        window.clearTimeout(timer);
        retry = 0;
        connect();
      }
    };

    connect();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      ws?.close(1000, "leave");
    };
  }, [url, eventId, key]);
  return state && state.key === key ? state : null;
}

/**
 * One game's play-by-play feed plus the ids of plays that arrived with the latest update. Uses the
 * push socket when it is on and delivering, polling otherwise (and while the socket reconnects).
 */
export function useLiveGame(eventId: string | null, reloadKey: number, base = liveBase()) {
  const push = usePush(pushUrl(base), eventId, reloadKey);
  const pushing = Boolean(push?.open && push.data);
  const polled = usePoll<LiveGameDetail>(
    eventId === null || pushing ? null : `${base} ${eventId}`,
    loadGame,
    GAME_MS,
    reloadKey,
  );
  // Socket dropped: show whichever copy is newer (plays only grow) until polling catches up, so
  // neither a blank page nor the poll answer kept from before the socket opened shows for a moment.
  const pushPlays = push?.data?.plays.length ?? -1;
  const pollPlays = polled?.data?.plays.length ?? -1;
  const result = pushing || pushPlays > pollPlays ? push : polled;
  const game = result?.data;
  const previous = result?.prev;
  const freshIds = useMemo(() => {
    if (!game || !previous) return new Set<string>();
    const before = new Set(previous.plays.map((p) => p.id));
    return new Set(game.plays.filter((p) => !before.has(p.id)).map((p) => p.id));
  }, [game, previous]);
  return { game, error: pushing ? null : polled?.error ?? null, freshIds, pushing };
}
