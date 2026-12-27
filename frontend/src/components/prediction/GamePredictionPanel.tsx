import { ChevronRight } from "lucide-react";
import PlayerPhoto from "../PlayerPhoto";
import { InlineError, Skeleton } from "../common";
import { NBA_TEAMS } from "../../lib/nbaTeams";
import { updateUrlRoute } from "../../lib/router";
import { useLanguage } from "../../context/useLanguage";
import { ModelReasons } from "./ModelReasons";
import { MissingPlayers } from "./MissingPlayers";
import type { PlayerMatchupData } from "./PlayerMatchupModal";
import type { TeamInfo } from "./types";
import type { GamePredictionState } from "./useGamePrediction";

const TOP_N = 3;

const teamInfo = (abbr: string): TeamInfo => {
  const t = NBA_TEAMS.find((x) => x.abbr === abbr);
  return { abbr, name: t?.shortName ?? abbr, color: t?.color ?? "" };
};

/** Model tab of an upcoming game: why the model picks its side, who is missing, expected top scorers. */
export function GamePredictionPanel({
  forecast,
  home,
  away,
  onShowPlayers,
}: {
  forecast: GamePredictionState;
  home: string;
  away: string;
  /** Opens the tab with every player's expected numbers. */
  onShowPlayers: () => void;
}) {
  const { t, language } = useLanguage();
  const tr = language === "tr";
  const locale = tr ? "tr-TR" : "en-US";

  if (forecast.loading) {
    return (
      <div className="space-y-4" aria-busy="true">
        <Skeleton className="h-7 w-64" />
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }
  const { result } = forecast;
  if (!result) {
    return (
      <InlineError title={tr ? "Tahmin yüklenemedi" : "Prediction failed to load"} message={forecast.error ?? ""} onRetry={forecast.retry} />
    );
  }

  const homeInfo = teamInfo(home);
  const awayInfo = teamInfo(away);
  const projections = result.player_predictions?.error ? null : result.player_predictions;
  const top = (players: PlayerMatchupData[] | undefined) =>
    (players ?? [])
      .filter((p) => p.status !== "OUT" && p.status !== "DNP")
      .sort((a, b) => b.predicted_pts - a.predicted_pts)
      .slice(0, TOP_N);
  const sides = [top(projections?.away_players), top(projections?.home_players)];

  return (
    <div className="space-y-9">
      <ModelReasons result={result} homeInfo={homeInfo} awayInfo={awayInfo} />
      <MissingPlayers report={result.injury_report} homeInfo={homeInfo} awayInfo={awayInfo} />
      {sides.some((s) => s.length > 0) && (
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold text-text-primary">{tr ? "Beklenen oyuncu sayıları" : "Expected points"}</h2>
            <button
              type="button"
              onClick={onShowPlayers}
              className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded text-sm font-semibold text-text-secondary transition-colors hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
            >
              {tr ? "Tüm kadro" : "Full rosters"}
              <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
          <div className="grid gap-x-8 sm:grid-cols-2">
            {sides.map((players, i) => (
              <ul key={i === 0 ? away : home} className="divide-y divide-border-light">
                {players.map((p) => (
                  <li key={p.player_id}>
                    <button
                      type="button"
                      onClick={() => updateUrlRoute({ tab: "player-profile", playerId: Number(p.player_id) })}
                      className="group flex w-full cursor-pointer items-center gap-3 rounded py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
                    >
                      <PlayerPhoto playerId={p.player_id} name={p.player_name} size={36} />
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-text-primary group-hover:underline">{p.player_name}</span>
                      <span className="text-base font-semibold tabular-nums text-text-primary">
                        {p.predicted_pts.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </section>
      )}
      <p className="text-xs text-text-muted">{t.predictions.disclaimerText}</p>
    </div>
  );
}
