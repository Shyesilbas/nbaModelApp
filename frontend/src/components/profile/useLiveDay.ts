import { useEffect, useState } from "react";
import type { DraftGame } from "../../api/draft";
import type { LiveGameDetail } from "../../api/liveGame";
import { fetchLiveBoxes } from "../draft/liveScores";
import { useLiveBoxes } from "../live/useLive";

const FETCH_MS = 30_000;

interface Row {
  game_id: string;
  start_utc: string | null;
  home: string | null;
  away: string | null;
  game_finished: boolean;
}

/** The day's games of the given rows that have tipped off and have no stored winner yet. */
export function liveGamesOf(rows: Row[], now: number): DraftGame[] {
  const out = new Map<string, DraftGame>();
  for (const r of rows) {
    if (r.game_finished || !r.start_utc || !r.home || !r.away || Date.parse(r.start_utc) > now) continue;
    out.set(r.game_id, { game_id: r.game_id, start_utc: r.start_utc, home: r.home, away: r.away, winner: null });
  }
  return [...out.values()];
}

/**
 * Live box scores for a profile day window, the same sources as Draft and StatPick: the push hub's
 * day box feed, or a relay read every 30 s while the socket is down. Null when no game of the rows
 * is on; the stored lines are then the whole answer. `games` are the games on (the settle job writes them once per game).
 */
export function useLiveDay(day: string | null, rows: Row[] | null): { games: DraftGame[]; details: LiveGameDetail[] } | null {
  const [now, setNow] = useState(() => Date.now());
  const [fetched, setFetched] = useState<{ key: string; games: LiveGameDetail[] } | null>(null);
  const games = rows ? liveGamesOf(rows, now) : [];
  const key = day && games.length ? `${day}|${games.map((g) => g.game_id).join(",")}` : null;
  const boxes = useLiveBoxes(key ? day : null);

  useEffect(() => {
    if (!rows || rows.every((r) => r.game_finished)) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, FETCH_MS);
    return () => window.clearInterval(timer);
  }, [rows]);

  useEffect(() => {
    if (!key || !day || boxes) return;
    const ctrl = new AbortController();
    fetchLiveBoxes(day, games, ctrl.signal).then(
      (g) => setFetched({ key, games: g }),
      () => undefined,
    );
    return () => ctrl.abort();
    // `now` re-runs the read every 30 s; `games` follows from `key`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, day, boxes, now]);

  if (!key) return null;
  if (boxes) return { games, details: boxes.games };
  return fetched?.key === key ? { games, details: fetched.games } : null;
}
