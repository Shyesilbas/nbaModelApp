import { useEffect, useState } from "react";
import { loadTeamRanks, type TeamRanks } from "../../lib/leagueRanks";

export interface TeamRanksState {
  /** Undefined while the season is loading. */
  data?: TeamRanks;
  error?: string;
  loading: boolean;
  retry: () => void;
}

/** Team season stats and league ranks of one season, shared by the team page's cards. */
export function useTeamRanks(season: string): TeamRanksState {
  const [result, setResult] = useState<{ key: string; data?: TeamRanks; error?: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const requestKey = `${season}:${reloadKey}`;

  useEffect(() => {
    let cancelled = false;
    loadTeamRanks(season)
      .then((data) => !cancelled && setResult({ key: requestKey, data }))
      .catch((e: Error) => !cancelled && setResult({ key: requestKey, error: e.message }));
    return () => {
      cancelled = true;
    };
  }, [season, requestKey]);

  const current = result?.key === requestKey ? result : null;
  return {
    data: current?.data,
    error: current?.error,
    loading: current == null,
    retry: () => setReloadKey((n) => n + 1),
  };
}
