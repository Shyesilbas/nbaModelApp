import React from "react";
import { Calendar } from "lucide-react";
import type { DayGroup, DisplayMode } from "./types";
import { FixtureMatchRow } from "./FixtureMatchRow";
import { FixtureMatchCard } from "./FixtureMatchCard";
import type { GameFeedRow } from "../../types/gameFeed";
import { useLanguage } from "../../context/useLanguage";
import { EmptyState, Skeleton } from "../common";
import { matchupKey, type LiveGame } from "../../api/liveGame";
import { PickControl, usePicks } from "../pickem";

interface FixturesScheduleViewProps {
  loading: boolean;
  dayGroups: DayGroup[];
  displayMode: DisplayMode;
  teamForms: Map<string, ("W" | "L")[]>;
  teamRecords?: Map<string, string>;
  onOpenGame: (gameId: string) => void;
  onSelectTeam?: (abbr: string) => void;
  onPredict?: (game: GameFeedRow) => void;
  onRefresh?: (game: GameFeedRow) => void;
  refreshingGameId?: string | null;
  hasActiveSearch?: boolean;
  onClearSearch?: () => void;
  /** ESPN games of the shown day keyed by `matchupKey`; empty when the day is not polled. */
  liveGames?: Map<string, LiveGame>;
}

export const FixturesScheduleView: React.FC<FixturesScheduleViewProps> = ({
  loading,
  dayGroups,
  displayMode,
  teamForms,
  teamRecords,
  onOpenGame,
  onSelectTeam,
  onPredict,
  onRefresh,
  refreshingGameId,
  hasActiveSearch,
  onClearSearch,
  liveGames,
}) => {
  const { language } = useLanguage();
  const picks = usePicks(
    dayGroups.flatMap((d) => d.games.map((g) => g.GAME_ID)),
  );

  if (loading) {
    return (
      <div className="space-y-3" aria-busy="true">
        <div className="flex items-center justify-between px-1">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3.5 w-16" />
        </div>
        {displayMode === "list" ? (
          <div className="divide-y divide-border-light overflow-hidden rounded border border-border-light bg-background-primary shadow-sm">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="grid grid-cols-12 items-center gap-3 px-4 py-3.5"
              >
                <div className="col-span-9 grid grid-cols-3 items-center gap-4">
                  <div className="flex items-center justify-end gap-2.5">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton variant="circular" className="h-7 w-7" />
                  </div>
                  <div className="flex justify-center">
                    <Skeleton className="h-7 w-20 rounded" />
                  </div>
                  <div className="flex items-center gap-2.5">
                    <Skeleton variant="circular" className="h-7 w-7" />
                    <Skeleton className="h-4 w-24" />
                  </div>
                </div>
                <div className="col-span-3 flex justify-end">
                  <Skeleton className="h-4 w-16" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="space-y-3 rounded border border-border-light bg-background-primary shadow-sm p-4"
              >
                <Skeleton className="h-4 w-24 rounded-sm" />
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <Skeleton variant="circular" className="h-8 w-8" />
                      <Skeleton className="h-4 w-36" />
                    </div>
                    <Skeleton className="h-6 w-10" />
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <Skeleton variant="circular" className="h-8 w-8" />
                      <Skeleton className="h-4 w-36" />
                    </div>
                    <Skeleton className="h-6 w-10" />
                  </div>
                </div>
                <Skeleton className="h-3.5 w-full" />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (dayGroups.length === 0) {
    return (
      <EmptyState
        icon={<Calendar size={32} strokeWidth={1.5} />}
        title={
          language === "tr"
            ? "Aramayla eşleşen maç bulunamadı"
            : "No games found matching your search"
        }
        description={
          language === "tr"
            ? "Filtreleri veya arama kriterini değiştirip tekrar deneyin."
            : "Try adjusting your date selection or search criteria."
        }
        actionLabel={
          hasActiveSearch
            ? language === "tr"
              ? "Aramayı temizle"
              : "Clear search"
            : undefined
        }
        onAction={hasActiveSearch ? onClearSearch : undefined}
      />
    );
  }

  const showDayHeader = Boolean(hasActiveSearch) || dayGroups.length > 1;

  return (
    <div className="space-y-6">
      {dayGroups.map((dayGroup) => (
        <div key={dayGroup.date} className="space-y-2.5">
          {showDayHeader && (
            <div className="flex items-baseline justify-between px-1">
              <h3 className="text-sm font-semibold text-text-primary">
                {dayGroup.formattedDate}
              </h3>
              <span className="text-xs font-medium tabular-nums text-text-secondary">
                {dayGroup.games.length}{" "}
                {language === "tr"
                  ? "maç"
                  : dayGroup.games.length === 1
                    ? "game"
                    : "games"}
              </span>
            </div>
          )}

          {/* Matches List or Grid for that Day */}
          {displayMode === "list" ? (
            <div className="divide-y divide-border-light overflow-hidden rounded border border-border-light bg-background-primary shadow-sm">
              {dayGroup.games.map((game) => {
                const awayAbbr = game.AWAY_TEAM_ABBREVIATION ?? "";
                const homeAbbr = game.HOME_TEAM_ABBREVIATION ?? "";
                return (
                  <div key={game.GAME_ID}>
                    <FixtureMatchRow
                      game={game}
                      onOpen={() => onOpenGame(game.GAME_ID)}
                      onSelectTeam={onSelectTeam}
                      onPredict={onPredict ? () => onPredict(game) : undefined}
                      onRefresh={onRefresh ? () => onRefresh(game) : undefined}
                      isRefreshing={refreshingGameId === game.GAME_ID}
                      awayForm={teamForms.get(awayAbbr) || []}
                      homeForm={teamForms.get(homeAbbr) || []}
                      awayRecord={teamRecords?.get(awayAbbr)}
                      homeRecord={teamRecords?.get(homeAbbr)}
                      live={liveGames?.get(matchupKey(awayAbbr, homeAbbr))}
                    />
                    <PickControl
                      game={game}
                      live={liveGames?.get(matchupKey(awayAbbr, homeAbbr))}
                      picks={picks}
                      className="px-4 pb-3"
                    />
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3">
              {dayGroup.games.map((game) => {
                const awayAbbr = game.AWAY_TEAM_ABBREVIATION ?? "";
                const homeAbbr = game.HOME_TEAM_ABBREVIATION ?? "";
                return (
                  <FixtureMatchCard
                    key={game.GAME_ID}
                    game={game}
                    onOpen={() => onOpenGame(game.GAME_ID)}
                    onSelectTeam={onSelectTeam}
                    onPredict={onPredict ? () => onPredict(game) : undefined}
                    onRefresh={onRefresh ? () => onRefresh(game) : undefined}
                    isRefreshing={refreshingGameId === game.GAME_ID}
                    awayForm={teamForms.get(awayAbbr) || []}
                    homeForm={teamForms.get(homeAbbr) || []}
                    awayRecord={teamRecords?.get(awayAbbr)}
                    homeRecord={teamRecords?.get(homeAbbr)}
                    live={liveGames?.get(matchupKey(awayAbbr, homeAbbr))}
                    pick={
                      <PickControl
                        game={game}
                        live={liveGames?.get(matchupKey(awayAbbr, homeAbbr))}
                        picks={picks}
                      />
                    }
                  />
                );
              })}
            </div>
          )}
        </div>
      ))}
    </div>
  );
};
