import { EmptyState, InlineError, Skeleton } from "../common";
import { CURRENT_SEASON } from "../../lib/constants";
import { NBA_TEAMS } from "../../lib/nbaTeams";
import { useLanguage } from "../../context/useLanguage";
import { PlayerSpotlight } from "./PlayerSpotlight";
import type { GamePredictionState } from "./useGamePrediction";

const teamInfo = (abbr: string) => NBA_TEAMS.find((t) => t.abbr === abbr) ?? { abbr, name: abbr, color: "" };

/** Players tab of an upcoming game: every rotation player's expected numbers. */
export function PlayerProjections({ forecast, home, away, date }: { forecast: GamePredictionState; home: string; away: string; date: string }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  if (forecast.loading) return <Skeleton className="h-96 w-full" />;
  if (!forecast.result) {
    return (
      <InlineError title={tr ? "Tahmin yüklenemedi" : "Prediction failed to load"} message={forecast.error ?? ""} onRetry={forecast.retry} />
    );
  }
  const players = forecast.result.player_predictions;
  if (!players || players.error) {
    return (
      <EmptyState
        compact
        title={tr ? "Oyuncu tahmini yok" : "No player projections"}
        description={tr ? "Bu maç için oyuncu sayıları hesaplanamadı." : "Player numbers could not be computed for this game."}
      />
    );
  }
  return <PlayerSpotlight players={players} homeInfo={teamInfo(home)} awayInfo={teamInfo(away)} gameDate={date} season={CURRENT_SEASON} />;
}
