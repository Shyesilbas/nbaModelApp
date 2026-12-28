import { lazy, startTransition, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { normGid, playerTeamFilter } from "./game-results/utils";
import { LayoutGrid, List, RefreshCw } from "lucide-react";
import type { GameDetail, GameFeedRow } from "../types/gameFeed";
import { loadPrivateApi } from "../lib/dataCache";
import { STATIC_DATA } from "../lib/staticData";
import { liveOverlay, matchupKey } from "../api/liveGame";
import { useLiveScoreboard } from "./live/useLive";
import { SCOREBOARD_BACKGROUND_MS } from "../lib/refresh";
import { CURRENT_SEASON } from "../lib/constants";
import { useDataSync } from "../lib/dataSync";
import {
  loadArchivedGameBoxscores,
  loadArchivedGameIndex,
  invalidateGameIndexCache,
} from "../lib/archiveData";
import type { PlayerBoxScore, TeamBoxScore } from "./game-results/types";
import { goBackOr, parseUrlRoute, updateUrlRoute } from "../lib/router";
import type { ActiveView, DisplayMode } from "./fixtures/types";
import { Button, InlineError, PageHeader, Select, Skeleton } from "./common";
import { FixturesScheduleView } from "./fixtures/FixturesScheduleView";
import { SeasonLeadersCard } from "./fixtures/SeasonLeadersCard";
import { DayStrip } from "./fixtures/DayStrip";
import { TodayPlay } from "./fixtures/TodayPlay";
import { useGameRefresh, type RefreshStatus } from "./fixtures/useGameRefresh";
import { computeSeasonTeamRecords } from "../lib/teamRecords";
import { useLanguage } from "../context/useLanguage";

const GameCardDetail = lazy(() =>
  import("./game-results/GameCardDetail").then((m) => ({ default: m.GameCardDetail }))
);
const LiveGameCardDetail = lazy(() =>
  import("./live/LiveGameCardDetail").then((m) => ({ default: m.LiveGameCardDetail }))
);
const FixturesStandingsView = lazy(() =>
  import("./fixtures/FixturesStandingsView").then((m) => ({ default: m.FixturesStandingsView }))
);



/** Section a game page opens on (`detailTab` URL parameter). */
type DetailStart = "game" | "home" | "away" | "pbp" | "pick";

export interface FixturesTabProps {
  /** Page of the games tab, from the `view` URL parameter. */
  activeView: ActiveView;
  onSelectTeam?: (abbr: string) => void;
  onSelectPlayer?: (playerId: number) => void;
  onOpenPickem?: () => void;
  onOpenDraft?: () => void;
  onOpenStatPick?: () => void;
}

export default function FixturesTab({
  activeView,
  onSelectTeam,
  onSelectPlayer,
  onOpenPickem,
  onOpenDraft,
  onOpenStatPick,
}: FixturesTabProps) {
  const { t, language } = useLanguage();
  const [seasonsList, setSeasonsList] = useState<string[]>([
    "2026-27",
    "2025-26",
    "2024-25",
    "2023-24",
    "2022-23",
  ]);
  const [selectedSeason, setSelectedSeason] = useState<string>(
    () => sessionStorage.getItem("nba-results-season") ?? "2026-27"
  );
  const [allResults, setAllResults] = useState<(GameFeedRow & { SEASON?: string | null })[]>([]);
  const [results, setResults] = useState<GameFeedRow[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [pickedDate, setSelectedDate] = useState<string>(
    () => sessionStorage.getItem("nba-results-date") ?? ""
  );
  const [displayMode, setDisplayMode] = useState<DisplayMode>(() => {
    try {
      const saved = localStorage.getItem("fixtures_display_mode");
      return saved === "list" || saved === "cards" ? saved : "cards";
    } catch {
      return "cards";
    }
  });
  const handleDisplayModeChange = (mode: DisplayMode) => {
    setDisplayMode(mode);
    try {
      localStorage.setItem("fixtures_display_mode", mode);
    } catch {
      // ignore storage errors
    }
  };
  const [selectedGameId, setSelectedGameId] = useState<string | null>(() => {
    return parseUrlRoute().gameId ?? null;
  });
  const [initialDetailTab, setInitialDetailTab] = useState<DetailStart>(() => {
    const dt = parseUrlRoute().detailTab;
    return (dt as DetailStart) ?? "game";
  });

  const [gameDetailCache, setGameDetailCache] = useState<
    Record<
      string,
      {
        game_detail: GameDetail | null;
        team_boxscores: TeamBoxScore[];
        player_boxscores: PlayerBoxScore[];
      }
    >
  >({});
  const [detailStatus, setDetailStatus] = useState<{ key: string; done: boolean } | null>(null);
  const [seasonReloadTick, setSeasonReloadTick] = useState(0);
  // Background catch-up with the cloud sync: reload games whenever the store is rebuilt.
  const { running: syncRunning, storeBuiltAt } = useDataSync(selectedSeason);
  const seenStoreStamp = useRef<string | null>(null);

  // Reload the games only when the store is rebuilt while the page is open. The first stamp
  // the sync poll reports is just the baseline of the games already requested: no second request.
  useEffect(() => {
    if (!storeBuiltAt) return;
    if (seenStoreStamp.current && seenStoreStamp.current !== storeBuiltAt) {
      // cached box scores and play-by-play may be missing the newly synced games
      setGameDetailCache({});
      invalidateGameIndexCache();
      setSeasonReloadTick((n) => n + 1);
    }
    seenStoreStamp.current = storeBuiltAt;
  }, [storeBuiltAt]);


  useEffect(() => {
    sessionStorage.setItem("nba-results-date", pickedDate);
    sessionStorage.setItem("nba-results-season", selectedSeason);
  }, [pickedDate, selectedSeason]);

  // Load available seasons
  useEffect(() => {
    loadPrivateApi<string[]>("/frontend-data-api/seasons")
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setSeasonsList(data);
        }
      })
      // Optional: on failure the built-in season list stays in place.
      .catch(() => undefined);
  }, []);

  // Listen to browser popstate (back/forward)
  useEffect(() => {
    const handlePopState = () => {
      const route = parseUrlRoute();
      if (route.tab === "game-results") {
        setSelectedGameId(route.gameId ?? null);
        setInitialDetailTab((route.detailTab as DetailStart) ?? "game");
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Load matches of selected season
  const retrySeasonGames = useCallback(() => {
    setLoading(true);
    setError(null);
    setSeasonReloadTick((n) => n + 1);
  }, []);

  useEffect(() => {
    let active = true;
    loadArchivedGameIndex(selectedSeason)
      .then((rows) => {
        if (!active) return;
        const currentSeasonRows = rows.map((g) => ({ ...g, SEASON: g.SEASON ?? selectedSeason }));
        setAllResults((prev) => [
          ...prev.filter((g) => g.SEASON !== selectedSeason),
          ...currentSeasonRows,
        ]);
        setResults(currentSeasonRows);
        setError(null);
      })
      .catch((e) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedSeason, seasonReloadTick]);

  // Filter pool based on season and season type
  const seasonPool = useMemo(() => {
    return allResults.filter((g) => g.SEASON === selectedSeason);
  }, [allResults, selectedSeason]);

  const sortedResults = useMemo(
    () => [...seasonPool].sort((a, b) => (a.GAME_DATE ?? "").localeCompare(b.GAME_DATE ?? "")),
    [seasonPool]
  );

  const uniqueDates = useMemo(
    () => Array.from(new Set(sortedResults.map((g) => g.GAME_DATE ?? "").filter(Boolean))).sort((a, b) => a.localeCompare(b)),
    [sortedResults]
  );

  const todayStr = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }, []);

  // The picked day, or the next game day (else the last one) when it is not in the list.
  // Derived during render: fixing it up in an effect first rendered every game of the season.
  const selectedDate = useMemo(() => {
    if (uniqueDates.includes(pickedDate)) return pickedDate;
    return uniqueDates.find((day) => day >= todayStr) ?? uniqueDates[uniqueDates.length - 1] ?? "";
  }, [uniqueDates, pickedDate, todayStr]);

  const dateCounts = useMemo(() => {
    const map: Record<string, number> = {};
    sortedResults.forEach((g) => {
      if (g.GAME_DATE) map[g.GAME_DATE] = (map[g.GAME_DATE] ?? 0) + 1;
    });
    return map;
  }, [sortedResults]);

  const dayGames = useMemo(() => sortedResults.filter((g) => g.GAME_DATE === selectedDate), [sortedResults, selectedDate]);

  // Compute regular season team records (W-L) e.g. "4-0"
  const teamRecords = useMemo(() => {
    const recordsMap = computeSeasonTeamRecords(seasonPool);
    const simpleMap = new Map<string, string>();
    for (const [abbr, stat] of recordsMap.entries()) {
      simpleMap.set(abbr, stat.recordFormatted);
    }
    return simpleMap;
  }, [seasonPool]);



  const handleOpenGame = (gameId: string, startTab: DetailStart = "game") => {
    startTransition(() => {
      if (gameId !== selectedGameId) refresh.reset();
      setInitialDetailTab(startTab);
      setSelectedGameId(gameId);
    });
    window.scrollTo({ top: 0, behavior: "instant" });
    updateUrlRoute({ gameId, detailTab: startTab !== "game" ? startTab : null, athleteId: null });
  };

  const selectedGame = useMemo(() => {
    if (!selectedGameId) return null;
    const targetGid = normGid(selectedGameId);
    return (
      results.find((g) => normGid(g.GAME_ID) === targetGid) ??
      (allResults.find((g) => normGid(g.GAME_ID) === targetGid) as GameFeedRow | undefined) ??
      null
    );
  }, [results, allResults, selectedGameId]);

  // Minute clock for the live gate below: polling starts on its own when the first tip-off nears.
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Live scores from ESPN through the Cloudflare relay: the shown day is polled while it is today or
  // yesterday (US evening games run past midnight here) and has an unfinished game whose scheduled
  // tip-off time has passed. Before the first game nothing is polled. With a game detail
  // open the list only needs to notice the end of the game, so it polls slower.
  const liveDate = useMemo(() => {
    const day = selectedGame?.GAME_DATE ?? (activeView === "fixtures" ? selectedDate : "");
    if (!day) return null;
    const y = new Date(`${todayStr}T12:00:00`);
    y.setDate(y.getDate() - 1);
    const yesterdayStr = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, "0")}-${String(y.getDate()).padStart(2, "0")}`;
    if (day !== todayStr && day !== yesterdayStr) return null;
    const active = sortedResults.some((g) => {
      if (g.GAME_DATE !== day || g.GAME_STATUS === "Final" || g.GAME_STATUS === "FINAL" || g.WINNER_TEAM_ABBREVIATION) return false;
      const tip = g.GAME_START_UTC ? Date.parse(g.GAME_START_UTC) : NaN;
      return Number.isNaN(tip) || tip <= nowMs;
    });
    return active ? day : null;
  }, [selectedGame, activeView, selectedDate, todayStr, sortedResults, nowMs]);
  // Under push the list follows the hub's scoreboard socket and these intervals apply only while it
  // is down; with a game open the list is background, needed only to notice the game has ended.
  const liveGames = useLiveScoreboard(liveDate, selectedGame ? SCOREBOARD_BACKGROUND_MS : undefined);

  const selectedDetail = selectedGameId
    ? gameDetailCache[normGid(selectedGameId)] ?? gameDetailCache[selectedGameId] ?? null
    : null;

  const selectedDetailGid = selectedGameId ? normGid(selectedGameId) : null;
  const detailLoading = Boolean(
    selectedGame &&
    selectedGameId &&
    !selectedDetail &&
    detailStatus?.key !== selectedDetailGid
  );

  // Boxscore detail loading
  useEffect(() => {
    if (!selectedGame || !selectedGameId) return;
    const gid = normGid(selectedGameId);
    if (gameDetailCache[gid] || gameDetailCache[selectedGameId]) return;
    let active = true;
    loadArchivedGameBoxscores(selectedSeason, selectedGame.GAME_ID)
      .then((detail) => {
        if (!active) return;
        setGameDetailCache((prev) => ({ ...prev, [gid]: detail, [selectedGameId]: detail }));
        setDetailStatus({ key: gid, done: true });
      })
      .catch(() => {
        // No box score yet (scheduled game, or not in the demo): the detail view shows what it has,
        // and the error must not leak into the fixture list as a season-load failure.
        if (!active) return;
        setDetailStatus({ key: gid, done: true });
      });
    return () => {
      active = false;
    };
  }, [selectedGame, selectedGameId, selectedSeason, gameDetailCache]);

  const applyRefreshed = useCallback((targetGame: GameFeedRow, status: RefreshStatus) => {
    const gid = normGid(targetGame.GAME_ID);
    const detailObj = status.detail as unknown as {
      game_detail: GameDetail;
      team_boxscores: TeamBoxScore[];
      player_boxscores: PlayerBoxScore[];
    };
    setGameDetailCache((prev) => ({
      ...prev,
      [targetGame.GAME_ID]: detailObj,
      [gid]: detailObj,
    }));
    const home = status.detail?.team_boxscores?.find((row) => row.TEAM_ABBREVIATION === targetGame.HOME_TEAM_ABBREVIATION);
    const away = status.detail?.team_boxscores?.find((row) => row.TEAM_ABBREVIATION === targetGame.AWAY_TEAM_ABBREVIATION);
    const markFinal = (row: GameFeedRow): GameFeedRow =>
      normGid(row.GAME_ID) === gid
        ? {
          ...row,
          GAME_STATUS: "Final",
          HOME_SCORE: home?.PTS ?? row.HOME_SCORE,
          AWAY_SCORE: away?.PTS ?? row.AWAY_SCORE,
          WINNER_TEAM_ABBREVIATION:
            home?.WL === "W"
              ? row.HOME_TEAM_ABBREVIATION
              : away?.WL === "W"
                ? row.AWAY_TEAM_ABBREVIATION
                : row.WINNER_TEAM_ABBREVIATION,
        }
        : row;
    setAllResults((prev) => prev.map(markFinal));
    setResults((prev) => prev.map(markFinal));
    invalidateGameIndexCache();
  }, []);

  const refresh = useGameRefresh({
    season: selectedSeason,
    date: selectedDate,
    today: todayStr,
    games: sortedResults,
    syncRunning,
    storeBuiltAt,
    apply: applyRefreshed,
  });
  const {
    refreshingGameId,
    refreshState,
    refreshError,
    refreshDone,
    freshPlayByPlay,
    refreshGame,
    pendingDateGames,
    batchRunning,
    batchMsg,
    batchProgress,
    refreshDateGames,
  } = refresh;

  // If a game detail is selected, show GameCardDetail
  if (selectedGame) {
    const isCompletedGame =
      selectedGame.GAME_STATUS === "Final" ||
      selectedGame.GAME_STATUS === "FINAL" ||
      ((Number(selectedGame.HOME_SCORE) || 0) > 0 && (Number(selectedGame.AWAY_SCORE) || 0) > 0);
    const gid = normGid(selectedGame.GAME_ID);
    const teamRows = selectedDetail?.team_boxscores ?? [];
    const gamePlayers = selectedDetail?.player_boxscores ?? [];
    const homeBS =
      teamRows.find((t) => normGid(t.GAME_ID) === gid && t.TEAM_ABBREVIATION === selectedGame.HOME_TEAM_ABBREVIATION) ?? null;
    const awayBS =
      teamRows.find((t) => normGid(t.GAME_ID) === gid && t.TEAM_ABBREVIATION === selectedGame.AWAY_TEAM_ABBREVIATION) ?? null;

    const handleBackToFixtures = () => {
      goBackOr({ tab: "game-results", gameId: null, detailTab: null, athleteId: null });
    };

    const liveSelected = liveOverlay(
      isCompletedGame,
      liveGames.get(matchupKey(selectedGame.AWAY_TEAM_ABBREVIATION, selectedGame.HOME_TEAM_ABBREVIATION))
    );
    const detailFallback = (
      <div className="space-y-4 rounded border border-border-light bg-background-primary shadow-sm p-5" aria-busy="true">
        <Skeleton className="h-6 w-48" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-24 w-full" />
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );

    return (
      <div className="space-y-4">
        <Suspense fallback={detailFallback}>
          {liveSelected ? (
            <LiveGameCardDetail
              key={liveSelected.id}
              eventId={liveSelected.id}
              game={selectedGame}
              initialTab={initialDetailTab}
              season={selectedSeason}
              onBack={handleBackToFixtures}
              homeRecord={teamRecords.get(selectedGame.HOME_TEAM_ABBREVIATION)}
              awayRecord={teamRecords.get(selectedGame.AWAY_TEAM_ABBREVIATION)}
              onSelectTeam={onSelectTeam}
            />
          ) : isCompletedGame && detailLoading ? (
            detailFallback
          ) : (
            <GameCardDetail
              key={selectedGame.GAME_ID}
              game={selectedGame}
              gameDetail={selectedDetail?.game_detail ?? null}
              homeBS={homeBS}
              awayBS={awayBS}
              homePlayers={playerTeamFilter(gamePlayers, selectedGame.HOME_TEAM_ABBREVIATION)}
              awayPlayers={playerTeamFilter(gamePlayers, selectedGame.AWAY_TEAM_ABBREVIATION)}
              initialTab={initialDetailTab}
              season={selectedSeason}
              refreshState={refreshState}
              refreshError={refreshError}
              refreshDone={refreshDone}
              freshPlayByPlay={freshPlayByPlay}
              onRefresh={() => refreshGame(selectedGame)}
              onBack={handleBackToFixtures}
              homeRecord={teamRecords.get(selectedGame.HOME_TEAM_ABBREVIATION)}
              awayRecord={teamRecords.get(selectedGame.AWAY_TEAM_ABBREVIATION)}
              onSelectTeam={onSelectTeam}
            />
          )}
        </Suspense>
      </div>
    );
  }

  const seasonSelect = (
    <div className="w-28 shrink-0">
      <Select
        aria-label={t.common.season}
        value={selectedSeason}
        className="h-10 py-0 text-xs font-medium tabular-nums sm:h-8 sm:text-xs"
        onChange={(e) => {
          setLoading(true);
          setError(null);
          setSelectedSeason(e.target.value);
          setSelectedGameId(null);
        }}
      >
        {seasonsList.map((season) => (
          <option key={season} value={season}>
            {season}
          </option>
        ))}
      </Select>
    </div>
  );

  // Today's games whose picks are still open, for the side list.
  const openToday = allResults.filter(
    (g) => g.SEASON === CURRENT_SEASON && g.GAME_DATE === todayStr && Date.parse(g.GAME_START_UTC ?? "") > nowMs
  ).length;

  const pageTitle = activeView === "fixtures" ? t.menu.gameResults : activeView === "cup" ? t.menu.cup : t.menu.standings;

  return (
    <div className="space-y-6">
      {activeView !== "fixtures" ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PageHeader title={pageTitle} />
          {seasonSelect}
        </div>
      ) : (
        // No visible title: the navigation already names the page, so the day strip leads.
        <div className="flex flex-wrap items-center justify-between gap-2 lg:-mt-2">
          <h1 className="sr-only">{pageTitle}</h1>
          {uniqueDates.length > 0 ? (
            <DayStrip
              dates={uniqueDates}
              value={selectedDate}
              counts={dateCounts}
              todayStr={todayStr}
              onChange={(d) => startTransition(() => setSelectedDate(d))}
              onOpenStandings={() => updateUrlRoute({ tab: "game-results", view: "standings" })}
            />
          ) : (
            <span />
          )}
          <div className="flex w-full items-center justify-between gap-3 sm:ml-auto sm:w-auto">
            <div
              role="group"
              aria-label={language === "tr" ? "Görünüm" : "View"}
              className="inline-flex shrink-0 items-center gap-1"
            >
              {(
                [
                  ["list", List, language === "tr" ? "Liste" : "List"],
                  ["cards", LayoutGrid, language === "tr" ? "Kart" : "Cards"],
                ] as const
              ).map(([mode, Icon, label]) => {
                const active = displayMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleDisplayModeChange(mode)}
                    className={`inline-flex h-10 items-center gap-1.5 rounded px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus sm:h-8 ${
                      active
                        ? "bg-primary font-semibold text-text-inverse"
                        : "text-text-secondary hover:bg-background-tertiary hover:text-text-primary"
                    }`}
                  >
                    <Icon size={15} strokeWidth={1.5} aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
            {seasonSelect}
          </div>
        </div>
      )}

      {activeView === "fixtures" && syncRunning && !batchRunning && (
        <p role="status" className="flex items-center gap-1.5 text-xs text-text-secondary">
          <RefreshCw size={14} className="animate-spin" aria-hidden="true" />
          {language === "tr" ? "Yeni maç verileri yükleniyor..." : "Loading new game data..."}
        </p>
      )}

      {/* Fetch every finished game of the day that has no data yet (local API only). */}
      {activeView === "fixtures" && selectedDate && !(syncRunning && !batchRunning) && (pendingDateGames.length > 0 || batchRunning || batchProgress) && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-text-secondary">
          <Button
            variant="secondary"
            size="sm"
            onClick={refreshDateGames}
            isLoading={batchRunning}
            leftIcon={<RefreshCw size={14} aria-hidden="true" />}
          >
            {batchRunning
              ? language === "tr" ? "Çekiliyor..." : "Fetching..."
              : language === "tr" ? `Eksik kutu puanları (${pendingDateGames.length})` : `Missing box scores (${pendingDateGames.length})`}
          </Button>
          {batchProgress ? (
            <>
              <div className="h-1.5 w-24 overflow-hidden rounded-full bg-background-tertiary">
                <div
                  className="h-full bg-accent-blue transition-all duration-300"
                  style={{ width: `${Math.round((batchProgress.current / (batchProgress.total || 1)) * 100)}%` }}
                />
              </div>
              <span className="tabular-nums">{batchMsg || `${batchProgress.current}/${batchProgress.total}`}</span>
            </>
          ) : (
            !batchRunning && batchMsg && <span>{batchMsg}</span>
          )}
        </div>
      )}

      {error && <InlineError message={error} onRetry={retrySeasonGames} />}

      {activeView !== "fixtures" ? (
        <Suspense fallback={<Skeleton className="h-96 w-full rounded" />}>
          <FixturesStandingsView
            cup={activeView === "cup"}
            games={allResults.filter((g) => g.SEASON === selectedSeason && g.SEASON_TYPE === "Regular Season")}
            allSeasonGames={seasonPool}
            season={selectedSeason}
            onSelectTeam={onSelectTeam}
            onOpenGame={(gameId) => handleOpenGame(gameId)}
          />
        </Suspense>
      ) : (
        <div className="flex flex-col gap-10 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1">
            {!(error && dayGames.length === 0) && (
              <FixturesScheduleView
                loading={loading}
                games={dayGames}
                isToday={selectedDate === todayStr}
                displayMode={displayMode}
                teamRecords={teamRecords}
                onOpenGame={(gameId) => handleOpenGame(gameId, "game")}
                onRefresh={STATIC_DATA ? undefined : refreshGame}
                refreshingGameId={refreshingGameId}
                liveGames={liveGames}
              />
            )}
          </div>
          <aside className="space-y-8 lg:w-72 lg:shrink-0">
            <SeasonLeadersCard season={selectedSeason} onSelectPlayer={onSelectPlayer} />
            {selectedSeason === CURRENT_SEASON && (
              <TodayPlay openGames={openToday} onOpenPickem={onOpenPickem} onOpenDraft={onOpenDraft} onOpenStatPick={onOpenStatPick} />
            )}
          </aside>
        </div>
      )}
    </div>
  );
}
