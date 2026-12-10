import { useEffect, useState } from "react";
import { fetchUpcomingGames, type UpcomingGame } from "../../api/draft";
import { loadPrivateApi } from "../../lib/dataCache";

type Profile = { PLAYER_ID: number; CURRENT_TEAM_ABBREVIATION?: string | null };

/**
 * Next game of each team and the team of each player, for the favorites lists. Both lookups are
 * best effort: a missing one leaves the line out.
 */
export function useNextGames() {
  const [games, setGames] = useState<UpcomingGame[] | null>(null);
  const [teamOf, setTeamOf] = useState<Map<number, string>>(new Map());

  useEffect(() => {
    let cancelled = false;
    fetchUpcomingGames().then(
      (g) => !cancelled && setGames(g),
      () => !cancelled && setGames([]),
    );
    loadPrivateApi<Profile[]>("/frontend-data-api/player-profiles").then(
      (rows) => {
        if (cancelled) return;
        const m = new Map<number, string>();
        for (const r of rows ?? []) if (r.CURRENT_TEAM_ABBREVIATION) m.set(Number(r.PLAYER_ID), r.CURRENT_TEAM_ABBREVIATION);
        setTeamOf(m);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const nextFor = (team: string | undefined): UpcomingGame | null =>
    team ? (games ?? []).find((g) => g.home === team || g.away === team) ?? null : null;

  return { nextFor, teamOf };
}
