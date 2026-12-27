import { useEffect, useState } from "react";
import { normalizeGameFullPrediction, predictGameFull, type NormalizedPrediction } from "../../api/predictions";

export interface GamePredictionState {
  loading: boolean;
  result: NormalizedPrediction | null;
  error: string | null;
  retry: () => void;
}

/** The model's full forecast of one matchup; `enabled` false asks for nothing. */
export function useGamePrediction(home: string, away: string, date: string, enabled: boolean): GamePredictionState {
  const [reloadKey, setReloadKey] = useState(0);
  const key = `${home}|${away}|${date}|${reloadKey}`;
  const [state, setState] = useState<{ key: string; result: NormalizedPrediction | null; error: string | null } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    predictGameFull({ home_team_id: home, away_team_id: away, prediction_date: date }).then(
      (data) => !cancelled && setState({ key, result: normalizeGameFullPrediction(data, home, away, date), error: null }),
      (err) => !cancelled && setState({ key, result: null, error: err instanceof Error ? err.message : String(err) }),
    );
    return () => {
      cancelled = true;
    };
  }, [enabled, key, home, away, date]);

  const current = enabled && state?.key === key ? state : null;
  return {
    loading: enabled && !current,
    result: current?.result ?? null,
    error: current?.error ?? null,
    retry: () => setReloadKey((k) => k + 1),
  };
}
