import { lazy, startTransition, Suspense, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { isGameEligibleForRefresh, normGid, playerTeamFilter } from "./game-results/utils";
import {
  LayoutGrid,
  List,
  RefreshCw,
  Search,
  X,
} from "lucide-react";
import type { GameDetail, GameFeedRow } from "../types/gameFeed";
import { loadPrivateApi, loadPrivateApiFresh, postPrivateApi } from "../lib/dataCache";
import { STATIC_DATA } from "../lib/staticData";
import { fixtureMockOn, liveBase, liveOverlay, matchupKey } from "../api/liveGame";
import { POLL_ONCE, SCOREBOARD_BACKGROUND_MS, useLiveScoreboard } from "./live/useLive";
import { pushUrl } from "../api/livePush";
import { useDataSync } from "../lib/dataSync";
import {
  loadArchivedGameBoxscores,
  loadArchivedGameIndex,
  invalidateGameIndexCache,
} from "../lib/archiveData";
import type { PlayerBoxScore, TeamBoxScore } from "./game-results/types";
import type { PbpData } from "./game-results/HighlightsTab";
import { parseUrlRoute, updateUrlRoute } from "../lib/router";
import type { ActiveView, DayGroup, DisplayMode } from "./fixtures/types";
import { Button, DatePicker, InlineError, Select, Skeleton, SegmentedControl } from "./common";
import { FixturesScheduleView } from "./fixtures/FixturesScheduleView";
import { SeasonLeadersCard } from "./fixtures/SeasonLeadersCard";
import { DraftShortcut, StatPickShortcut } from "./fixtures/DraftShortcut";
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



export interface FixturesTabProps {
  onSelectTeam?: (abbr: string) => void;
  onSelectPlayer?: (playerId: number) => void;
  /** Opens the daily draft page (button under the season leaders). */
  onOpenDraft?: () => void;
  onOpenStatPick?: () => void;
}

export default function FixturesTab({
  onSelectTeam,
  onSelectPlayer,
  onOpenDraft,
  onOpenStatPick,
}: FixturesTabProps) {
  const { t, language, formatDate } = useLanguage();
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

  // Active View: fixtures (Fikstur) | table (Puan Durumu)
  const [activeView, setActiveView] = useState<ActiveView>(() => {
    return (sessionStorage.getItem("nba-fixtures-active-view") as ActiveView) || "fixtures";
  });

  // Display Mode: list (Kompakt Liste) | cards (Detayli Kartlar)
  const [displayMode, setDisplayMode] = useState<DisplayMode>(() => {
    try {
      return (localStorage.getItem("fixtures_display_mode") as DisplayMode) || "list";
    } catch {
      return "list";
    }
  });

  const handleDisplayModeChange = (mode: DisplayMode) => {
    startTransition(() => setDisplayMode(mode));
    try {
      localStorage.setItem("fixtures_display_mode", mode);
    } catch {
      /* ignore localStorage quota errors */
    }
  };

  const [search, setSearch] = useState<string>(() => sessionStorage.getItem("nba-results-search") ?? "");
  const deferredSearch = useDeferredValue(search);
  const [pickedDate, setSelectedDate] = useState<string>(
    () => sessionStorage.getItem("nba-results-date") ?? ""
  );
  const [selectedGameId, setSelectedGameId] = useState<string | null>(() => {
    const urlRoute = parseUrlRoute();
    return urlRoute.gameId ?? sessionStorage.getItem("nba-results-game");
  });
  const [initialDetailTab, setInitialDetailTab] = useState<"game" | "home" | "away" | "pbp">(() => {
    const urlRoute = parseUrlRoute();
    return (urlRoute.detailTab as "game" | "home" | "away" | "pbp") ??
      (sessionStorage.getItem("nba-results-detail-tab") as "game" | "home" | "away" | "pbp" | null) ??
      "game";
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
  const [refreshingGameId, setRefreshingGameId] = useState<string | null>(null);
  const [refreshState, setRefreshState] = useState<"idle" | "running" | "failed">("idle");
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [refreshDone, setRefreshDone] = useState<boolean>(false);
  const [freshPlayByPlay, setFreshPlayByPlay] = useState<PbpData | null>(null);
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
    sessionStorage.setItem("nba-results-search", deferredSearch);
  }, [deferredSearch]);

  useEffect(() => {
    sessionStorage.setItem("nba-fixtures-active-view", activeView);
    sessionStorage.setItem("nba-results-date", pickedDate);
    sessionStorage.setItem("nba-results-season", selectedSeason);
    if (selectedGameId) sessionStorage.setItem("nba-results-game", selectedGameId);
    else sessionStorage.removeItem("nba-results-game");
    sessionStorage.setItem("nba-results-detail-tab", initialDetailTab);

    const currentRoute = parseUrlRoute();
    if (currentRoute.tab === "game-results") {
      updateUrlRoute(
        {
          gameId: selectedGameId || null,
          detailTab: selectedGameId && initialDetailTab !== "game" ? initialDetailTab : null,
        },
        true
      );
    }
  }, [activeView, pickedDate, selectedSeason, selectedGameId, initialDetailTab]);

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
        if (!route.gameId) {
          setSelectedGameId(null);
          sessionStorage.removeItem("nba-results-game");
        } else if (route.gameId !== selectedGameId) {
          setSelectedGameId(route.gameId);
        }
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [selectedGameId]);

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

  const sortedResults = useMemo(() => {
    const q = deferredSearch.trim().toUpperCase();
    return [...seasonPool]
      .filter(
        (x) =>
          !q ||
          (x.HOME_TEAM_ABBREVIATION ?? "").toUpperCase().includes(q) ||
          (x.AWAY_TEAM_ABBREVIATION ?? "").toUpperCase().includes(q) ||
          (x.HOME_TEAM_NAME ?? "").toUpperCase().includes(q) ||
          (x.AWAY_TEAM_NAME ?? "").toUpperCase().includes(q) ||
          (x.ARENA ?? "").toUpperCase().includes(q) ||
          x.GAME_ID.includes(q)
      )
      .sort((a, b) => (a.GAME_DATE ?? "").localeCompare(b.GAME_DATE ?? ""));
  }, [seasonPool, deferredSearch]);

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

  // Group games for the active view
  // If a single date is selected: show that date. If 'all', show all days in range.
  const displayedDayGroups = useMemo<DayGroup[]>(() => {
    const targetDates = selectedDate ? [selectedDate] : uniqueDates;
    return targetDates
      .map((date) => {
        const gamesForDate = sortedResults.filter((g) => g.GAME_DATE === date);
        return {
          date,
          formattedDate: formatDate(date),
          games: gamesForDate,
        };
      })
      .filter((group) => group.games.length > 0);
  }, [sortedResults, selectedDate, uniqueDates, formatDate]);

  // Compute team forms (Son 5 mac) across the whole season pool
  const teamForms = useMemo(() => {
    const formMap = new Map<string, ("W" | "L")[]>();
    const completedGames = [...seasonPool]
      .filter(
        (g) =>
          g.GAME_STATUS === "Final" ||
          g.GAME_STATUS === "FINAL" ||
          ((Number(g.HOME_SCORE) || 0) > 0 && (Number(g.AWAY_SCORE) || 0) > 0)
      )
      .sort((a, b) => (a.GAME_DATE ?? "").localeCompare(b.GAME_DATE ?? ""));

    for (const g of completedGames) {
      const home = g.HOME_TEAM_ABBREVIATION;
      const away = g.AWAY_TEAM_ABBREVIATION;
      if (!home || !away) continue;

      if (!formMap.has(home)) formMap.set(home, []);
      if (!formMap.has(away)) formMap.set(away, []);

      const hWon = g.WINNER_TEAM_ABBREVIATION
        ? g.WINNER_TEAM_ABBREVIATION === home
        : (Number(g.HOME_SCORE) || 0) > (Number(g.AWAY_SCORE) || 0);

      if (hWon) {
        formMap.get(home)!.push("W");
        formMap.get(away)!.push("L");
      } else {
        formMap.get(home)!.push("L");
        formMap.get(away)!.push("W");
      }
    }

    // Keep only last 5
    for (const [team, history] of formMap.entries()) {
      formMap.set(team, history.slice(-5));
    }

    return formMap;
  }, [seasonPool]);

  // Compute regular season team records (W-L) e.g. "4-0"
  const teamRecords = useMemo(() => {
    const recordsMap = computeSeasonTeamRecords(seasonPool);
    const simpleMap = new Map<string, string>();
    for (const [abbr, stat] of recordsMap.entries()) {
      simpleMap.set(abbr, stat.recordFormatted);
    }
    return simpleMap;
  }, [seasonPool]);



  const handleOpenGame = (gameId: string, startTab: "game" | "home" | "away" | "pbp" = "game") => {
    startTransition(() => {
      if (gameId !== selectedGameId) {
        setRefreshState("idle");
        setRefreshError(null);
        setRefreshDone(false);
        setFreshPlayByPlay(null);
      }
      setInitialDetailTab(startTab);
      setSelectedGameId(gameId);
    });
    updateUrlRoute({ gameId, detailTab: startTab !== "game" ? startTab : null });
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
    if (fixtureMockOn()) return day;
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
  // With a game open the list is only background; under push the game's socket reports its status,
  // so the list stops polling (it resumes at once on the way back).
  const liveGames = useLiveScoreboard(
    liveDate,
    selectedGame ? (pushUrl(liveBase()) ? POLL_ONCE : SCOREBOARD_BACKGROUND_MS) : undefined,
  );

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

  type RefreshStatus = {
    status: string;
    detail?: { team_boxscores?: { TEAM_ABBREVIATION: string; PTS: number; WL: string }[] };
    play_by_play?: PbpData | null;
    error?: string;
  };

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
    setFreshPlayByPlay(status.play_by_play ?? null);
    setRefreshDone(true);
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

  const refreshGame = useCallback(
    async (targetGame: GameFeedRow) => {
      if (!targetGame || refreshingGameId === targetGame.GAME_ID) return;
      setRefreshingGameId(targetGame.GAME_ID);
      setRefreshState("running");
      setRefreshError(null);
      try {
        const targetSeason = targetGame.SEASON || selectedSeason || "2026-27";
        await postPrivateApi(`/frontend-data-api/games/${encodeURIComponent(targetGame.GAME_ID)}/refresh`, {
          season: targetSeason,
        });
        const startTime = Date.now();
        const timeoutMs = 5 * 60_000;
        while (Date.now() - startTime < timeoutMs) {
          await new Promise((resolve) => window.setTimeout(resolve, 800));
          const status = await loadPrivateApiFresh<RefreshStatus>(`/frontend-data-api/games/${encodeURIComponent(targetGame.GAME_ID)}/refresh`);
          if (status.status === "complete") {
            applyRefreshed(targetGame, status);
            setRefreshingGameId(null);
            setRefreshState("idle");
            return;
          }
          if (status.status === "failed") throw new Error(status.error || "Maç verileri alınamadı.");
        }
        throw new Error("Veri cekme islemi zaman asimina ugradi. Biraz sonra tekrar deneyin.");
      } catch (err) {
        setRefreshError(err instanceof Error ? err.message : "Maç verileri alınamadı.");
        setRefreshState("failed");
        setRefreshingGameId(null);
      }
    },
    [refreshingGameId, selectedSeason, applyRefreshed]
  );

  // Candidates: the day has come; the backend says which have no box scores yet. One worker runs them in order.
  const dueGames = useMemo(
    () => (selectedDate && selectedDate <= todayStr ? sortedResults.filter((g) => g.GAME_DATE === selectedDate && isGameEligibleForRefresh(g)) : []),
    [sortedResults, selectedDate, todayStr]
  );
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchMsg, setBatchMsg] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number; done: number; failed: number } | null>(null);
  const dueKey =
    dueGames.length > 0 && !batchRunning && !syncRunning
      ? `${selectedSeason}|${selectedDate}|${storeBuiltAt ?? ""}|${dueGames.map((g) => g.GAME_ID).join(",")}`
      : null;
  const [missingState, setMissingState] = useState<{ key: string; ids: string[] }>({ key: "", ids: [] });
  useEffect(() => {
    if (!dueKey) return;
    let active = true;
    loadPrivateApiFresh<{ missing: string[] }>(
      `/frontend-data-api/games/refresh-batch/pending?season=${encodeURIComponent(selectedSeason)}&ids=${dueGames
        .map((g) => encodeURIComponent(g.GAME_ID))
        .join(",")}`
    )
      .then((r) => active && setMissingState({ key: dueKey, ids: r.missing }))
      .catch(() => active && setMissingState({ key: dueKey, ids: [] }));
    return () => {
      active = false;
    };
  }, [dueKey, dueGames, selectedSeason]);
  const pendingDateGames =
    dueKey && missingState.key === dueKey
      ? dueGames.filter((g) => missingState.ids.includes(normGid(g.GAME_ID)))
      : [];

  const refreshDateGames = async () => {
    const games = pendingDateGames;
    if (games.length === 0 || batchRunning) return;
    setBatchRunning(true);
    setBatchProgress({ current: 0, total: games.length, done: 0, failed: 0 });
    setBatchMsg(language === "tr" ? `0/${games.length} maç güncelleniyor...` : `Updating 0/${games.length} games...`);
    const stateOf: Record<string, string> = {};
    const ids = games.map((g) => g.GAME_ID);
    const done = new Set<string>();
    const failed = new Set<string>();
    try {
      await postPrivateApi("/frontend-data-api/games/refresh-batch", { season: selectedSeason, game_ids: ids });
      const deadline = Date.now() + 15 * 60_000;
      while (done.size + failed.size < games.length && Date.now() < deadline) {
        await new Promise((resolve) => window.setTimeout(resolve, 1000));
        const { games: st } = await loadPrivateApiFresh<{ games: Record<string, { status: string }> }>(
          `/frontend-data-api/games/refresh-batch?ids=${ids.map(encodeURIComponent).join(",")}`
        );
        const newlyDone: GameFeedRow[] = [];
        for (const g of games) {
          const gid = normGid(g.GAME_ID);
          stateOf[gid] = st[gid]?.status ?? stateOf[gid];
          if (done.has(gid) || failed.has(gid)) continue;
          if (stateOf[gid] === "complete") {
            newlyDone.push(g);
          } else if (stateOf[gid] === "failed") {
            failed.add(gid);
          }
        }
        if (newlyDone.length > 0) {
          await Promise.all(
            newlyDone.map(async (g) => {
              const detail = await loadPrivateApiFresh<RefreshStatus>(`/frontend-data-api/games/${encodeURIComponent(g.GAME_ID)}/refresh`);
              applyRefreshed(g, detail);
              done.add(normGid(g.GAME_ID));
            })
          );
        }
        const finished = done.size + failed.size;
        setBatchProgress({ current: finished, total: games.length, done: done.size, failed: failed.size });
        setBatchMsg(language === "tr" ? `${finished}/${games.length} maç işlendi` : `${finished}/${games.length} games processed`);
      }
      setBatchMsg(failed.size
        ? (language === "tr" ? `${done.size} alındı, ${failed.size} alınamadı` : `${done.size} fetched, ${failed.size} failed`)
        : (language === "tr" ? `${done.size} maç güncellendi` : `${done.size} games updated`));
    } catch (err) {
      setBatchMsg(err instanceof Error ? err.message : t.fixtures.refreshFailed);
    } finally {
      setBatchRunning(false);
      setTimeout(() => {
        setBatchProgress(null);
      }, 4000);
    }
  };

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
      setSelectedGameId(null);
      sessionStorage.removeItem("nba-results-game");
      updateUrlRoute({ gameId: null, detailTab: null });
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

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="sr-only">{t.menu.gameResults}</h1>
        <SegmentedControl
          ariaLabel={language === "tr" ? "Fikstür görünümü" : "Schedule view"}
          value={activeView}
          onChange={(v) => startTransition(() => setActiveView(v))}
          items={[
            { id: "fixtures", label: language === "tr" ? "Fikstür" : "Schedule" },
            { id: "table", label: language === "tr" ? "Puan tablosu" : "Standings" },
          ]}
        />
        {activeView === "table" && <div className="ml-auto">{seasonSelect}</div>}
        {activeView === "fixtures" && (
          <>
            {uniqueDates.length > 0 && (
              <DatePicker
                dates={uniqueDates}
                value={selectedDate}
                onChange={(d) => startTransition(() => setSelectedDate(d))}
                todayStr={todayStr}
                counts={dateCounts}
                formatDate={formatDate}
                order="asc"
                className="shrink-0"
              />
            )}
            {selectedDate && selectedDate !== todayStr && uniqueDates.includes(todayStr) && (
              <Button variant="secondary" size="sm" onClick={() => startTransition(() => setSelectedDate(todayStr))} title={t.fixtures.goToToday}>
                {t.common.today}
              </Button>
            )}

            {syncRunning && !batchRunning && (
              <span role="status" className="inline-flex items-center gap-1.5 text-xs text-text-secondary">
                <RefreshCw size={14} className="animate-spin text-accent-blue" aria-hidden="true" />
                {language === "tr" ? "Yeni maç verileri yükleniyor..." : "Loading new game data..."}
              </span>
            )}

            {/* Fetch every finished game of the day that has no data yet */}
            {selectedDate && !(syncRunning && !batchRunning) && (pendingDateGames.length > 0 || batchRunning || batchProgress) && (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={refreshDateGames}
                  disabled={batchRunning}
                  className="inline-flex h-9 items-center gap-1.5 rounded border border-border-light bg-background-primary shadow-sm px-3 text-xs font-medium text-text-secondary transition-colors hover:border-card-border-hover hover:text-text-primary disabled:opacity-50"
                  title={language === "tr" ? `${pendingDateGames.length} tamamlanan maçın kutu puanını çek` : `Fetch box scores for ${pendingDateGames.length} finished games`}
                >
                  <RefreshCw size={14} className={batchRunning ? "animate-spin text-accent-blue" : ""} />
                  {batchRunning
                    ? language === "tr" ? "Çekiliyor..." : "Fetching..."
                    : language === "tr" ? `Eksik kutu puanları (${pendingDateGames.length})` : `Missing box scores (${pendingDateGames.length})`}
                </button>
                {batchProgress && (
                  <div className="flex items-center gap-2 text-xs text-text-secondary">
                    <div className="h-1.5 w-24 overflow-hidden rounded-full bg-background-tertiary">
                      <div
                        className="h-full bg-accent-blue transition-all duration-300"
                        style={{ width: `${Math.round((batchProgress.current / (batchProgress.total || 1)) * 100)}%` }}
                      />
                    </div>
                    <span className="tabular-nums">{batchMsg || `${batchProgress.current}/${batchProgress.total}`}</span>
                  </div>
                )}
                {!batchRunning && !batchProgress && batchMsg && (
                  <span className="text-xs text-text-secondary">{batchMsg}</span>
                )}
              </div>
            )}

            <div className="relative ml-auto min-w-28 flex-1 sm:max-w-60 sm:flex-initial">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-secondary" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.fixtures.searchPlaceholder}
                aria-label={t.fixtures.searchPlaceholder}
                className="h-9 w-full rounded border border-border-light bg-background-primary shadow-sm pl-8 pr-7 text-xs text-text-primary outline-none transition-colors placeholder:text-text-muted hover:border-card-border-hover focus:border-border-focus"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-text-secondary transition-colors hover:text-text-primary"
                  title={t.fixtures.clearSearch}
                  aria-label={t.fixtures.clearSearch}
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <SegmentedControl
              ariaLabel={language === "tr" ? "Görünüm" : "View"}
              value={displayMode}
              onChange={handleDisplayModeChange}
              items={([
                ["list", List, language === "tr" ? "Liste" : "List"],
                ["cards", LayoutGrid, language === "tr" ? "Kart" : "Cards"],
              ] as const).map(([mode, Icon, label]) => ({
                id: mode,
                ariaLabel: label,
                icon: <Icon size={16} strokeWidth={1.5} aria-hidden="true" />,
                label: <span className="hidden sm:inline">{label}</span>,
              }))}
            />

            {seasonSelect}
          </>
        )}
      </div>

      {/* Error alert if any */}
      {error && (
        <InlineError
          message={error}
          onRetry={retrySeasonGames}
        />
      )}

      {/* Main Content Area: Standings vs Fixtures Schedule */}
      {activeView === "table" ? (
        <Suspense fallback={<Skeleton className="h-96 w-full rounded" />}>
          <FixturesStandingsView
            games={allResults.filter((g) => g.SEASON === selectedSeason && g.SEASON_TYPE === "Regular Season")}
            allSeasonGames={seasonPool}
            season={selectedSeason}
            onSelectTeam={onSelectTeam}
            onOpenGame={(gameId) => handleOpenGame(gameId, "game")}
          />
        </Suspense>
      ) : (
        <div
          className={displayMode === "list" ? "xl:grid xl:grid-cols-12 xl:items-start xl:gap-6" : ""}
        >
          <div className={displayMode === "list" ? "min-w-0 xl:col-span-8" : ""}>
            <FixturesScheduleView
              loading={loading}
              dayGroups={displayedDayGroups}
              displayMode={displayMode}
              teamForms={teamForms}
              teamRecords={teamRecords}
              onOpenGame={(gameId) => handleOpenGame(gameId, "game")}
              onSelectTeam={onSelectTeam}
              onRefresh={STATIC_DATA ? undefined : refreshGame}
              refreshingGameId={refreshingGameId}
              hasActiveSearch={Boolean(search.trim())}
              onClearSearch={() => setSearch("")}
              liveGames={liveGames}
            />
          </div>
          {displayMode === "list" && (
            <div className="mt-5 space-y-4 xl:sticky xl:top-20 xl:col-span-4 xl:mt-0">
              {onOpenDraft && <DraftShortcut onOpen={onOpenDraft} />}
              {onOpenStatPick && <StatPickShortcut onOpen={onOpenStatPick} />}
              <SeasonLeadersCard season={selectedSeason} onSelectPlayer={onSelectPlayer} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
