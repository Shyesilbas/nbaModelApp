import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  fetchLiveGame,
  fetchLiveScoreboard,
  liveBase,
  matchupKey,
  parseLiveGame,
  parseScoreboard,
  type Json,
  type LiveGame,
  type LiveGameDetail,
} from "../../api/liveGame";
import { applyPatch, pushUrl } from "../../api/livePush";
import type { DraftGame } from "../../api/draft";
import { fetchLiveBoxes } from "./liveLines";
import { DAY_BOXES_MS, GAME_MS, PUSH_RETRY_MAX_MS, SCOREBOARD_MS } from "../../lib/refresh";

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

/**
 * ESPN games of `date` (`""` = whatever the feed has) with the last error; `date` null pauses it.
 * With push on, a dated list follows the hub's scoreboard socket (one connection however long the
 * list stays open) and polls only while that socket is down.
 */
export function useLiveScoreboardState(date: string | null, interval = SCOREBOARD_MS, base = liveBase(), reloadKey = 0) {
  const board = date ? `board=${date.replace(/-/g, "")}` : null;
  const push = useHubFeed(pushUrl(base), board, parseScoreboard, reloadKey);
  const pushing = Boolean(push?.open && push.data);
  const result = usePoll<LiveGame[]>(
    date === null || pushing ? null : `${base} ${date}`,
    loadScoreboard,
    interval,
    reloadKey,
  );
  // While the socket reconnects, keep its last copy rather than a blank list.
  const games = pushing ? push?.data : result?.data ?? push?.data;
  return { games, error: pushing ? null : result?.error ?? null, pushing };
}

/** ESPN games of `date` keyed by `matchupKey`; `date` null pauses it. */
export function useLiveScoreboard(date: string | null, interval = SCOREBOARD_MS): Map<string, LiveGame> {
  const { games } = useLiveScoreboardState(date, interval);
  return useMemo(() => new Map((games ?? []).map((g) => [matchupKey(g.away.abbr, g.home.abbr), g])), [games]);
}

interface PushState<T> {
  key: string;
  data?: T;
  prev?: T;
  open: boolean;
}


/**
 * One feed over the push hub's WebSocket (api/livePush.ts, cloudflare/live-relay/src/hub.js):
 * `query` picks it (`event=<id>` for a game, `board=YYYYMMDD` for a day's scoreboard). "full"
 * replaces the raw feed, "patch" changes only what changed; a gap in sequence numbers reconnects.
 * Reconnects with a growing pause; a hidden tab closes the socket like polling stops. `open` is true
 * while the socket delivers.
 */
function useHubFeed<T>(
  url: string | null,
  query: string | null,
  parse: (raw: Json) => T,
  reloadKey: number,
): PushState<T> | null {
  const key = url && query ? `${url} ${query} ${reloadKey}` : null;
  const [state, setState] = useState<PushState<T> | null>(null);
  useEffect(() => {
    if (!url || !query || !key) return;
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
          // a missed update: reconnect, the hub starts every connection with the whole feed
          ws?.close(4000, "gap");
          return;
        }
        raw = applyPatch(raw, msg.patch) as Json;
        seq = msg.seq;
      } else return;
      const data = parse(raw as Json);
      setState((s) => ({ key, data, prev: s?.key === key ? s.data : undefined, open: true }));
    };

    const connect = () => {
      if (stopped || document.visibilityState === "hidden") return;
      // v=2: this page applies "patch" messages (only the changed fields).
      ws = new WebSocket(`${url}?${query}&v=2`);
      ws.onmessage = (ev) => {
        retry = 0;
        try {
          apply(JSON.parse(String(ev.data)));
        } catch {
          // a malformed message: the next connection's full update repairs the feed
        }
      };
      ws.onclose = () => {
        ws = null;
        raw = null; // a patch after a reconnect needs the full feed first; the hub sends it on connect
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
    // parse is chosen by query; keeping it out of the deps keeps a new closure from reconnecting
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, query, key]);
  return state && state.key === key ? state : null;
}

/**
 * One game's play-by-play feed plus the ids of plays that arrived with the latest update. Uses the
 * push socket when it is on and delivering, polling otherwise (and while the socket reconnects).
 */
export function useLiveGame(eventId: string | null, reloadKey: number, base = liveBase()) {
  const parse = useCallback((raw: Json) => parseLiveGame(eventId ?? "", raw), [eventId]);
  const push = useHubFeed(pushUrl(base), eventId ? `event=${encodeURIComponent(eventId)}` : null, parse, reloadKey);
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

export interface LiveBoxes {
  /** Box scores of the day's games that have tipped off (header and player rows only). */
  games: LiveGameDetail[];
  /** When this copy arrived. */
  at: number;
}

const parseBoxes = (raw: Json): LiveBoxes => ({
  games: Object.entries((raw.games ?? {}) as Record<string, Json>).map(([id, body]) => parseLiveGame(id, body)),
  at: Date.now(),
});

/**
 * Box scores of one US day (`YYYY-MM-DD`) from the push hub's day feed, for Draft and StatPick: one
 * socket instead of a scoreboard plus a summary per game every 30 s. Null while push is off or the
 * socket is down; callers then fetch as before.
 */
export function useLiveBoxes(day: string | null, base = liveBase()): LiveBoxes | null {
  const feed = useHubFeed(pushUrl(base), day ? `box=${day.replace(/-/g, "")}` : null, parseBoxes, 0);
  return feed?.open && feed.data ? feed.data : null;
}


/**
 * Box scores of `games` (the caller's games on now) for live lines: the hub's day box feed, or the
 * relay every 30 s while the socket is down (only while the tab is visible). Null with no game on.
 */
export function useDayBoxes(day: string | null, games: DraftGame[]): { details: LiveGameDetail[]; at: number } | null {
  const key = day && games.length ? `${day}|${games.map((g) => g.game_id).sort().join(",")}` : null;
  const boxes = useLiveBoxes(key ? day : null);
  const [fetched, setFetched] = useState<{ key: string; details: LiveGameDetail[]; at: number } | null>(null);
  const boxesOn = boxes !== null;
  const gamesRef = useRef(games);
  useEffect(() => {
    gamesRef.current = games;
  });

  useEffect(() => {
    if (!key || !day || boxesOn) return;
    const ctrl = new AbortController();
    const read = () => {
      if (document.hidden) return;
      fetchLiveBoxes(day, gamesRef.current, ctrl.signal).then(
        (details) => setFetched({ key, details, at: Date.now() }),
        () => undefined,
      );
    };
    read();
    const timer = window.setInterval(read, DAY_BOXES_MS);
    return () => {
      ctrl.abort();
      window.clearInterval(timer);
    };
  }, [key, day, boxesOn]);

  if (!key) return null;
  if (boxes) return { details: boxes.games, at: boxes.at };
  return fetched?.key === key ? fetched : null;
}
