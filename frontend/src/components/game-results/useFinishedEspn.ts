import { useEffect, useState } from "react";
import type { GameFeedRow } from "../../types/gameFeed";
import type { LiveGameDetail } from "../../api/liveGame";
import { loadFinishedEspnGame } from "../../lib/finishedEspn";

/** ESPN's detail for a finished game (win probability, shot chart, play-by-play); null until loaded or when ESPN has none. */
export function useFinishedEspn(game: GameFeedRow, enabled: boolean): LiveGameDetail | null {
  // On-demand finished ESPN detail (win probability, shot chart, play-by-play), backed by browser & edge cache.
  const finishedEspnKey = enabled ? `${game.GAME_ID}|${String(game.GAME_DATE).slice(0, 10)}` : null;
  const [finishedEspnLoaded, setFinishedEspnLoaded] = useState<{ key: string; detail: LiveGameDetail | null } | null>(null);
  useEffect(() => {
    if (!finishedEspnKey) return;
    const ctrl = new AbortController();
    // Optional enrichment: archived games unavailable on ESPN simply omit win probability and shot charts.
    loadFinishedEspnGame(
      game.GAME_ID,
      String(game.GAME_DATE),
      game.HOME_TEAM_ABBREVIATION,
      game.AWAY_TEAM_ABBREVIATION,
      ctrl.signal,
    ).then(
      (detail) => {
        if (!ctrl.signal.aborted) setFinishedEspnLoaded({ key: finishedEspnKey, detail });
      },
      () => {
        if (!ctrl.signal.aborted) setFinishedEspnLoaded({ key: finishedEspnKey, detail: null });
      },
    );
    return () => ctrl.abort();
  }, [finishedEspnKey, game.GAME_ID, game.GAME_DATE, game.HOME_TEAM_ABBREVIATION, game.AWAY_TEAM_ABBREVIATION]);
  return finishedEspnKey && finishedEspnLoaded?.key === finishedEspnKey ? finishedEspnLoaded.detail : null;
}
