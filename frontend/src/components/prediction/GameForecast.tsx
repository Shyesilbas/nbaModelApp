import { Skeleton, WinChanceBar } from "../common";
import { useLanguage } from "../../context/useLanguage";
import type { GamePredictionState } from "./useGamePrediction";

/** The model's call under an upcoming game's teams: both win chances, the bar and the expected score. */
export function GameForecast({ forecast, home, away }: { forecast: GamePredictionState; home: string; away: string }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  if (forecast.loading) return <Skeleton className="mx-auto h-20 w-full max-w-3xl" />;
  const win = forecast.result?.win_probability;
  // A failed forecast is reported with a retry in the Model tab below.
  if (!win || win.error || win.home_win_probability == null) return null;
  const homeProb = win.home_win_probability;
  const score = forecast.result?.score_prediction;
  const pct = (p: number) => (tr ? `%${Math.round(p * 100)}` : `${Math.round(p * 100)}%`);
  const chance = (p: number) => (
    <span className={`text-2xl font-bold tabular-nums ${p >= 0.5 ? "text-text-primary" : "text-text-secondary"}`}>{pct(p)}</span>
  );
  return (
    <div className="mx-auto w-full max-w-2xl space-y-2 border-t border-border-light pt-3.5">
      <div className="flex items-end justify-between gap-4">
        {chance(1 - homeProb)}
        <span className="pb-1 text-center text-xs text-text-secondary">{tr ? "Model kazanma tahmini" : "Model's win chance"}</span>
        {chance(homeProb)}
      </div>
      <WinChanceBar awayAbbr={away} homeAbbr={home} homeProb={homeProb} className="h-2" />
      {score?.predicted_home_score != null && score.predicted_away_score != null && (
        <div className="flex items-baseline justify-between gap-4 text-sm tabular-nums">
          <span className="font-semibold text-text-primary">{score.predicted_away_score.toFixed(0)}</span>
          <span className="text-xs text-text-secondary">{tr ? "Beklenen skor" : "Expected score"}</span>
          <span className="font-semibold text-text-primary">{score.predicted_home_score.toFixed(0)}</span>
        </div>
      )}
    </div>
  );
}
