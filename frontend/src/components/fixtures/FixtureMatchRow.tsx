import React from "react";
import { ChevronRight, RefreshCw, Sparkles } from "lucide-react";
import TeamLogo from "../TeamLogo";
import type { GameFeedRow } from "../../types/gameFeed";
import { fmtTipoffTR, isGameEligibleForRefresh } from "../game-results/utils";
import { TEAM_NAME_BY_ABBR, getTeamShortName, isKnownTeamAbbr } from "../../lib/nbaTeams";
import { useLanguage } from "../../context/useLanguage";
import { liveOverlay, type LiveGame } from "../../api/liveGame";
import { LiveStatusLabel } from "../live";

interface FixtureMatchRowProps {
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
}

export const FixtureMatchRow: React.FC<FixtureMatchRowProps> = ({
  game,
  onOpen,
  onSelectTeam,
  onPredict,
  onRefresh,
  isRefreshing = false,
  homeRecord,
  awayRecord,
  live,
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
  // Live: the leading side's score in the accent; final: the winner's in bold.
  const scoreClass = (won: boolean, leading: boolean) =>
    isLive
      ? leading
        ? "font-semibold text-accent-blue"
        : "font-medium text-text-primary"
      : won
        ? "font-semibold text-text-primary"
        : "font-medium text-text-secondary";

  const side = (
    abbr: string,
    fullName: string,
    record: string | undefined,
    won: boolean,
    align: "right" | "left"
  ) => {
    const teamTextClass = !isCompleted || isLive
      ? "font-medium text-text-primary"
      : won
        ? "font-semibold text-text-primary"
        : "font-normal text-text-secondary hover:text-text-primary";

    return (
      <div
        className={`flex min-w-0 flex-1 items-center gap-2 sm:gap-3 ${
          align === "right" ? "justify-end text-right" : "justify-start text-left"
        }`}
      >
        {align === "left" && <TeamLogo abbr={abbr} name={fullName} size={28} className="shrink-0" />}
        <div className="min-w-0 leading-tight">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onSelectTeam?.(abbr);
            }}
            className={`block max-w-full truncate text-sm transition-colors hover:underline ${
              align === "right" ? "ml-auto" : ""
            } ${teamTextClass}`}
            title={fullName}
          >
            {getTeamShortName(abbr, fullName)}
          </button>
          {record && (
            <span className="mt-0.5 hidden text-xs tabular-nums text-text-muted sm:block">
              {record}
            </span>
          )}
        </div>
        {align === "right" && <TeamLogo abbr={abbr} name={fullName} size={28} className="shrink-0" />}
      </div>
    );
  };

  const extra = [
    game.SERIES_GAME_NUMBER != null ? `${tr ? "Maç" : "Game"} ${game.SERIES_GAME_NUMBER}` : null,
    game.IS_ELIMINATION_GAME ? (tr ? "Eleme" : "Elimination") : null,
  ].filter(Boolean);

  const statusText: React.ReactNode = lv ? (
    <LiveStatusLabel status={lv.status} compact />
  ) : isCompleted ? (
    tr ? "Bitti" : "Final"
  ) : (
    fmtTipoffTR(game.GAME_START_UTC, language) ?? (game.GAME_STATUS || "-")
  );

  return (
    <div
      onClick={onOpen}
      className="group flex cursor-pointer items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-background-tertiary sm:gap-4"
    >
      <div className="min-w-0 flex-1 space-y-2.5 sm:hidden">
        {[
          { abbr: awayAbbr, name: awayFullName, record: awayRecord, won: awayWon, score: awayScore, leading: (awayScore ?? 0) > (homeScore ?? 0) },
          { abbr: homeAbbr, name: homeFullName, record: homeRecord, won: homeWon, score: homeScore, leading: (homeScore ?? 0) > (awayScore ?? 0) },
        ].map((t) => (
          <div key={t.abbr} className="flex items-center gap-3">
            <TeamLogo abbr={t.abbr} name={t.name} size={28} className="shrink-0" />
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onSelectTeam?.(t.abbr);
                }}
                className={`block max-w-full truncate text-sm transition-colors ${
                  !isCompleted || isLive
                    ? "font-medium text-text-primary"
                    : t.won
                      ? "font-semibold text-text-primary"
                      : "font-normal text-text-secondary"
                }`}
                title={t.name}
              >
                {getTeamShortName(t.abbr, t.name)}
              </button>
              {t.record && <span className="block text-xs tabular-nums text-text-muted">{t.record}</span>}
            </div>
            {showScores && (
              <span className={`text-base tabular-nums ${scoreClass(t.won, t.leading)}`}>
                {t.score}
              </span>
            )}
          </div>
        ))}
      </div>

      {(!isCompleted || lv) && (
        <span className="shrink-0 whitespace-nowrap text-xs font-medium tabular-nums text-text-secondary sm:hidden">
          {statusText}
        </span>
      )}

      <div className="hidden min-w-0 flex-1 items-center gap-2 sm:flex sm:gap-4">
        {side(awayAbbr, awayFullName, awayRecord, awayWon, "right")}

        <div className="flex w-20 shrink-0 items-center justify-center text-center tabular-nums sm:w-24">
          {!showScores ? (
            <span className="inline-flex items-center whitespace-nowrap text-xs font-medium tabular-nums text-text-secondary">
              {statusText}
            </span>
          ) : (
            <div className="flex flex-col items-center gap-0.5">
              <div className="inline-flex items-center justify-center gap-1.5 text-base tabular-nums">
                <span className={scoreClass(awayWon, (awayScore ?? 0) > (homeScore ?? 0))}>{awayScore}</span>
                <span className="text-xs text-text-muted">-</span>
                <span className={scoreClass(homeWon, (homeScore ?? 0) > (awayScore ?? 0))}>{homeScore}</span>
              </div>
              {lv && statusText}
            </div>
          )}
        </div>

        {side(homeAbbr, homeFullName, homeRecord, homeWon, "left")}
      </div>

      <div className="flex shrink-0 items-center justify-end gap-2 sm:w-24">
        {canRefresh ? (
          <button
            type="button"
            disabled={isRefreshing}
            aria-label={tr ? "Yenile" : "Refresh"}
            onClick={(event) => {
              event.stopPropagation();
              onRefresh?.();
            }}
            className="inline-flex items-center gap-1 rounded-sm border border-border bg-background-primary px-2 py-1 text-xs font-medium text-text-secondary transition-colors hover:border-card-border-hover hover:text-text-primary disabled:opacity-50"
          >
            <RefreshCw size={12} strokeWidth={1.5} className={isRefreshing ? "animate-spin text-accent-blue" : ""} />
            <span className="hidden sm:inline">{isRefreshing ? "..." : tr ? "Yenile" : "Refresh"}</span>
          </button>
        ) : isCompleted ? (
          extra.length > 0 && (
            <p className="hidden text-right text-xs font-medium tabular-nums text-text-muted sm:block">
              {extra.join(" · ")}
            </p>
          )
        ) : onPredict && !isLive ? (
          <button
            type="button"
            aria-label={tr ? "Tahmin" : "Predict"}
            onClick={(event) => {
              event.stopPropagation();
              onPredict();
            }}
            className="inline-flex items-center gap-1 rounded-sm px-1.5 py-1 text-xs font-medium text-text-secondary transition-colors hover:bg-background-primary hover:text-accent-blue"
          >
            <Sparkles size={13} strokeWidth={1.5} />
            <span className="hidden sm:inline">{tr ? "Tahmin" : "Predict"}</span>
          </button>
        ) : null}
        <ChevronRight
          size={16}
          strokeWidth={1.5}
          className="hidden text-text-muted transition-colors group-hover:text-text-primary sm:block"
        />
      </div>
    </div>
  );
};
