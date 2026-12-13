import { useEffect, useMemo, useState } from "react";
import type { DraftGame } from "../../api/draft";
import type { LiveGameDetail } from "../../api/liveGame";
import { useDayBoxes } from "../live/useLive";
import { DAY_BOXES_MS } from "../../lib/refresh";

interface Row {
  game_id: string;
  start_utc: string | null;
  home: string | null;
  away: string | null;
  game_finished: boolean;
}

/**
 * Live box scores for a profile day window, from the same source as Draft and StatPick
 * (`useDayBoxes`). Null when no game of the rows is on; the stored lines are then the whole answer
 * (the settle job writes them once per finished game). `games` are the games on now.
 */
export function useLiveDay(day: string | null, rows: Row[] | null): { games: DraftGame[]; details: LiveGameDetail[] } | null {
  const [now, setNow] = useState(() => Date.now());
  const pending = Boolean(rows?.some((r) => !r.game_finished));

  // Re-check tip-off times while a game of the day is still to come or on.
  useEffect(() => {
    if (!pending) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setNow(Date.now());
    }, DAY_BOXES_MS);
    return () => window.clearInterval(timer);
  }, [pending]);

  const games = useMemo(() => {
    const out = new Map<string, DraftGame>();
    for (const r of rows ?? []) {
      if (r.game_finished || !r.start_utc || !r.home || !r.away || Date.parse(r.start_utc) > now) continue;
      out.set(r.game_id, { game_id: r.game_id, start_utc: r.start_utc, home: r.home, away: r.away, winner: null });
    }
    return [...out.values()];
  }, [rows, now]);
  const boxes = useDayBoxes(day, games);
  return useMemo(() => (boxes ? { games, details: boxes.details } : null), [boxes, games]);
}
