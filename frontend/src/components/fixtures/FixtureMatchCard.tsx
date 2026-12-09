import React from "react";
import { Sparkles, RefreshCw } from "lucide-react";
import TeamLogo from "../TeamLogo";
import type { GameFeedRow } from "../../types/gameFeed";
import { TEAM_NAME_BY_ABBR, isKnownTeamAbbr } from "../../lib/nbaTeams";
import { fmtTipoffTR, isGameEligibleForRefresh } from "../game-results/utils";
import { useLanguage } from "../../context/useLanguage";
import { FormDots } from "./FormDots";
import { liveOverlay, type LiveGame } from "../../api/liveGame";
import { LiveStatusLabel } from "../live";

interface FixtureMatchCardProps {
  game: GameFeedRow;
  onOpen: () => void;
  onSelectTeam?: (abbr: string) => void;
  onPredict?: () => void;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  homeForm?: ("W" | "L")[];
  awayForm?: ("W" | "L")[];
  homeRecord?: string;
  awayRecord?: string;
  /** ESPN live state for this matchup, if the day is being polled. */
  live?: LiveGame | null;
  /** Pick'em control, shown above the footer. */
  pick?: React.ReactNode;
}

export const FixtureMatchCard: React.FC<FixtureMatchCardProps> = ({
  game,
  onOpen,
  onSelectTeam,
  onPredict,
  onRefresh,
  isRefreshing = false,
  homeForm = [],
  awayForm = [],
  homeRecord,
  awayRecord,
  live,
  pick,
}) => {
  const { language } = useLanguage();
  const tr = language === "tr";
  const storeCompleted =
    game.GAME_STATUS === "Final" ||
    game.GAME_STATUS === "FINAL" ||
    Boolean(game.WINNER_TEAM_ABBREVIATION) ||
    ((Number(game.HOME_SCORE) || 0) > 0 && (Number(game.AWAY_SCORE) || 0) > 0);
  // While a game is on (or just ended and is not stored yet) ESPN's score replaces the stored row.
  const lv = liveOverlay(storeCompleted, live);
  const isLive = lv?.status.state === "in";
  const isCompleted = lv ? lv.status.state === "post" : storeCompleted;
  const showScores = isCompleted || isLive;
  const awayScore = lv ? lv.away.score : game.AWAY_SCORE;
  const homeScore = lv ? lv.home.score : game.HOME_SCORE;

  const canRefresh = !lv && !isCompleted && isGameEligibleForRefresh(game) && Boolean(onRefresh);

  const awayAbbr = game.AWAY_TEAM_ABBREVIATION ?? "AWAY";
  const homeAbbr = game.HOME_TEAM_ABBREVIATION ?? "HOME";
  const awayFullName = (isKnownTeamAbbr(awayAbbr) ? TEAM_NAME_BY_ABBR[awayAbbr] : null) || game.AWAY_TEAM_NAME || awayAbbr;
  const homeFullName = (isKnownTeamAbbr(homeAbbr) ? TEAM_NAME_BY_ABBR[homeAbbr] : null) || game.HOME_TEAM_NAME || homeAbbr;

  const awayWon = isCompleted && (lv ? lv.away.score > lv.home.score : game.WINNER_TEAM_ABBREVIATION === awayAbbr);
  const homeWon = isCompleted && (lv ? lv.home.score > lv.away.score : game.WINNER_TEAM_ABBREVIATION === homeAbbr);

  const tipoff = fmtTipoffTR(game.GAME_START_UTC, language);
  const meta = [
    isCompleted ? (tr ? "Bitti" : "Final") : (tipoff ?? (game.GAME_STATUS || (tr ? "Programda" : "Scheduled"))),
    game.SEASON_TYPE && game.SEASON_TYPE !== "Regular Season" ? game.SEASON_TYPE : null,
    game.SERIES_GAME_NUMBER != null ? `${tr ? "Maç" : "Game"} ${game.SERIES_GAME_NUMBER}` : null,
    game.IS_ELIMINATION_GAME ? (tr ? "Eleme maçı" : "Elimination") : null,
  ].filter(Boolean);

  const team = (
    abbr: string,
    fullName: string,
    record: string | undefined,
    won: boolean,
    score: number | null | undefined,
    form: ("W" | "L")[],
    leading: boolean
  ) => {
    const teamTextClass = !isCompleted || isLive
      ? "font-medium text-text-primary"
      : won
        ? "font-semibold text-text-primary"
        : "font-normal text-text-secondary hover:text-text-primary";

    return (
      <div className="flex items-center gap-3">
        <TeamLogo abbr={abbr} name={fullName} size={32} className="shrink-0" />
        <div className="min-w-0 flex-1">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onSelectTeam?.(abbr);
            }}
            className={`block max-w-full truncate text-left text-sm transition-colors hover:underline ${teamTextClass}`}
            title={fullName}
          >
            {fullName}
          </button>
          <p className="flex items-center gap-2 text-xs tabular-nums text-text-secondary">
            {record && <span className="font-medium">{record}</span>}
            <FormDots form={form} />
          </p>
        </div>
        {showScores && (
          <span
            className={`text-xl tabular-nums ${
              isLive
                ? leading
                  ? "font-semibold text-accent-blue"
                  : "font-medium text-text-primary"
                : won
                  ? "font-semibold text-text-primary"
                  : "font-medium text-text-secondary"
            }`}
          >
            {score ?? "-"}
          </span>
        )}
      </div>
    );
  };

  return (
    <div
      onClick={onOpen}
      className="group flex w-full cursor-pointer flex-col gap-3 rounded border border-border-light bg-background-primary shadow-sm p-4 transition-colors hover:border-card-border-hover"
    >
      <div className="flex items-center justify-between gap-2 empty:hidden">
        {lv ? (
          <LiveStatusLabel status={lv.status} compact />
        ) : (
          !isCompleted && (
            <span className="inline-flex items-center text-xs font-medium tabular-nums text-text-primary">
              {meta[0]}
            </span>
          )
        )}
        {meta.length > 1 && (
          <span className="truncate text-xs font-medium text-text-secondary">{meta.slice(1).join(" · ")}</span>
        )}
      </div>

      <div className="space-y-2.5">
        {team(awayAbbr, awayFullName, awayRecord, awayWon, awayScore, awayForm, (awayScore ?? 0) > (homeScore ?? 0))}
        {team(homeAbbr, homeFullName, homeRecord, homeWon, homeScore, homeForm, (homeScore ?? 0) > (awayScore ?? 0))}
      </div>

      {pick}

      <div className="flex items-center justify-between gap-2 border-t border-border-light pt-3 text-xs text-text-secondary">
        <span className="min-w-0 truncate tabular-nums" title={game.ARENA ?? undefined}>
          {game.ARENA}
        </span>
        <div className="flex shrink-0 items-center gap-3">
          {canRefresh && (
            <button
              type="button"
              disabled={isRefreshing}
              onClick={(event) => {
                event.stopPropagation();
                onRefresh?.();
              }}
              className="inline-flex items-center gap-1 font-medium text-text-secondary hover:text-text-primary disabled:opacity-50"
            >
              <RefreshCw size={14} className={isRefreshing ? "animate-spin text-accent-blue" : ""} />
              {isRefreshing ? "..." : tr ? "Yenile" : "Refresh"}
            </button>
          )}
          {!isCompleted && !isLive && onPredict && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation();
                onPredict();
              }}
              className="inline-flex items-center gap-1 font-semibold text-accent-blue hover:underline"
            >
              <Sparkles size={14} />
              {tr ? "Tahmin" : "Predict"}
            </button>
          )}
          <span className="font-medium text-text-secondary transition-colors group-hover:text-text-primary">
            {isLive ? (tr ? "Canlı izle" : "Follow live") : isCompleted ? (tr ? "Kutu puanı" : "Box score") : tr ? "Detay" : "Details"}
          </span>
        </div>
      </div>
    </div>
  );
};
