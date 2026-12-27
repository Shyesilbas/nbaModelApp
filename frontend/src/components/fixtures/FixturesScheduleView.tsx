import type { ReactNode } from "react";
import { Calendar } from "lucide-react";
import { useFavorites } from "../../lib/favorites";
import { useLanguage } from "../../context/useLanguage";
import type { GameFeedRow } from "../../types/gameFeed";
import type { LiveGame } from "../../api/liveGame";
import { EmptyState, Skeleton } from "../common";
import { UpcomingGameCard } from "./UpcomingGameCard";
import { ResultRow } from "./ResultRow";
import { gameView, type GameView } from "./gameView";
import type { DisplayMode } from "./types";

interface FixturesScheduleViewProps {
  loading: boolean;
  /** Games of the shown day. */
  games: GameFeedRow[];
  isToday: boolean;
  displayMode: DisplayMode;
  teamRecords: Map<string, string>;
  /** Opens a game detail page. */
  onOpenGame: (gameId: string) => void;
  onRefresh?: (game: GameFeedRow) => void;
  refreshingGameId?: string | null;
  /** ESPN games of the shown day keyed by `matchupKey`; empty when the day is not polled. */
  liveGames?: Map<string, LiveGame>;
}

const GRID = "grid grid-cols-1 gap-3 sm:grid-cols-2";

/** One day of games in card grid or compact list mode, without pre-detail predictions. */
export function FixturesScheduleView({
  loading,
  games,
  isToday,
  displayMode,
  teamRecords,
  onOpenGame,
  onRefresh,
  refreshingGameId,
  liveGames,
}: FixturesScheduleViewProps) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const fav = useFavorites();

  if (loading) {
    return displayMode === "list" ? (
      <div className="space-y-3" aria-busy="true">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-14 w-full rounded" />
        ))}
      </div>
    ) : (
      <div className={GRID} aria-busy="true">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-28 w-full rounded-md" />
        ))}
      </div>
    );
  }
  if (games.length === 0) {
    return (
      <EmptyState
        icon={<Calendar size={32} strokeWidth={1.5} />}
        title={tr ? "Bu sezon için maç bulunamadı" : "No games for this season"}
        description={tr ? "Başka bir sezon seçmeyi dene." : "Try another season."}
      />
    );
  }

  // Games of the user's favorite teams lead each group, in their original order.
  const isFav = (v: GameView) => fav.isFavorite("team", v.home.abbr) || fav.isFavorite("team", v.away.abbr);
  const all = games.map((g) => gameView(g, liveGames));
  const views = [...all.filter(isFav), ...all.filter((v) => !isFav(v))];
  const live = views.filter((v) => v.phase === "live");
  const upcoming = views.filter((v) => v.phase === "upcoming");
  const final = views.filter((v) => v.phase === "final");
  const mixed = views.some((v) => v.phase !== views[0].phase);

  const extraOf = ({ game }: GameView) =>
    [
      game.SEASON_TYPE && game.SEASON_TYPE !== "Regular Season" ? (game.PLAYOFF_ROUND ?? game.SEASON_TYPE) : null,
      game.SERIES_GAME_NUMBER != null ? `${tr ? "Maç" : "Game"} ${game.SERIES_GAME_NUMBER}` : null,
      game.IS_ELIMINATION_GAME ? (tr ? "Eleme maçı" : "Elimination") : null,
    ]
      .filter(Boolean)
      .join(", ");

  const section = (title: string, showTitle: boolean, body: ReactNode) => (
    <section className="space-y-3">
      {showTitle && <h2 className="text-base font-semibold text-text-primary">{title}</h2>}
      {body}
    </section>
  );

  const renderRows = (list: GameView[]) => (
    <div className="border-t border-border-light">
      {list.map((v) => (
        <ResultRow
          key={v.game.GAME_ID}
          view={v}
          awayRecord={teamRecords.get(v.away.abbr)}
          homeRecord={teamRecords.get(v.home.abbr)}
          extra={extraOf(v)}
          onOpen={() => onOpenGame(v.game.GAME_ID)}
          onRefresh={v.phase === "upcoming" && onRefresh ? () => onRefresh(v.game) : undefined}
          isRefreshing={refreshingGameId === v.game.GAME_ID}
        />
      ))}
    </div>
  );

  const renderScoreCards = (list: GameView[]) => (
    <div className={GRID}>
      {list.map((v) => (
        <ResultRow
          key={v.game.GAME_ID}
          view={v}
          asCard
          awayRecord={teamRecords.get(v.away.abbr)}
          homeRecord={teamRecords.get(v.home.abbr)}
          extra={extraOf(v)}
          onOpen={() => onOpenGame(v.game.GAME_ID)}
        />
      ))}
    </div>
  );

  return (
    <div className="space-y-6">
      {live.length > 0 && section(tr ? "Şu an oynanan" : "On now", true, displayMode === "cards" ? renderScoreCards(live) : renderRows(live))}
      {upcoming.length > 0 &&
        section(
          isToday ? (tr ? "Bu gece" : "Tonight") : tr ? "Başlamayanlar" : "Not started",
          isToday || mixed,
          displayMode === "cards" ? (
            <div className={GRID}>
              {upcoming.map((v) => (
                <UpcomingGameCard
                  key={v.game.GAME_ID}
                  view={v}
                  awayRecord={teamRecords.get(v.away.abbr)}
                  homeRecord={teamRecords.get(v.home.abbr)}
                  extra={extraOf(v)}
                  onOpen={() => onOpenGame(v.game.GAME_ID)}
                  onRefresh={onRefresh ? () => onRefresh(v.game) : undefined}
                  isRefreshing={refreshingGameId === v.game.GAME_ID}
                />
              ))}
            </div>
          ) : (
            renderRows(upcoming)
          ),
        )}
      {final.length > 0 && section(tr ? "Bitenler" : "Finished", mixed, displayMode === "cards" ? renderScoreCards(final) : renderRows(final))}
    </div>
  );
}
