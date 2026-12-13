import { useCallback, useEffect, useMemo, useState } from "react";
import type { GameFeedRow } from "../../types/gameFeed";
import type { PbpData } from "../game-results/HighlightsTab";
import { isGameEligibleForRefresh, normGid } from "../game-results/utils";
import { loadPrivateApiFresh, postPrivateApi } from "../../lib/dataCache";
import { useLanguage } from "../../context/useLanguage";

/** The local API's answer while a box score fetch runs. */
export type RefreshStatus = {
  status: string;
  detail?: { team_boxscores?: { TEAM_ABBREVIATION: string; PTS: number; WL: string }[] };
  play_by_play?: PbpData | null;
  error?: string;
};

/**
 * Fetching box scores on demand (local API only): one game from its detail page, or every finished
 * game of the shown day that still has none. `apply` stores a finished fetch in the page's data.
 */
export function useGameRefresh({
  season,
  date,
  today,
  games,
  syncRunning,
  storeBuiltAt,
  apply,
}: {
  season: string;
  date: string;
  today: string;
  games: GameFeedRow[];
  syncRunning: boolean;
  storeBuiltAt: string | null | undefined;
  apply: (game: GameFeedRow, status: RefreshStatus) => void;
}) {
  const { t, language } = useLanguage();
  const tr = language === "tr";
  const failedText = t.fixtures.refreshFailed;
  const [refreshingGameId, setRefreshingGameId] = useState<string | null>(null);
  const [refreshState, setRefreshState] = useState<"idle" | "running" | "failed">("idle");
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [refreshDone, setRefreshDone] = useState<boolean>(false);
  const [freshPlayByPlay, setFreshPlayByPlay] = useState<PbpData | null>(null);

  const reset = useCallback(() => {
    setRefreshState("idle");
    setRefreshError(null);
    setRefreshDone(false);
    setFreshPlayByPlay(null);
  }, []);

  const finishSingle = useCallback(
    (game: GameFeedRow, status: RefreshStatus) => {
      apply(game, status);
      setFreshPlayByPlay(status.play_by_play ?? null);
      setRefreshDone(true);
    },
    [apply],
  );

  const refreshGame = useCallback(
    async (targetGame: GameFeedRow) => {
      if (!targetGame || refreshingGameId === targetGame.GAME_ID) return;
      setRefreshingGameId(targetGame.GAME_ID);
      setRefreshState("running");
      setRefreshError(null);
      try {
        const targetSeason = targetGame.SEASON || season || "2026-27";
        await postPrivateApi(`/frontend-data-api/games/${encodeURIComponent(targetGame.GAME_ID)}/refresh`, {
          season: targetSeason,
        });
        const startTime = Date.now();
        const timeoutMs = 5 * 60_000;
        while (Date.now() - startTime < timeoutMs) {
          await new Promise((resolve) => window.setTimeout(resolve, 800));
          const status = await loadPrivateApiFresh<RefreshStatus>(`/frontend-data-api/games/${encodeURIComponent(targetGame.GAME_ID)}/refresh`);
          if (status.status === "complete") {
            finishSingle(targetGame, status);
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
    [refreshingGameId, season, finishSingle]
  );

  // Candidates: the day has come; the backend says which have no box scores yet. One worker runs them in order.
  const dueGames = useMemo(
    () => (date && date <= today ? games.filter((g) => g.GAME_DATE === date && isGameEligibleForRefresh(g)) : []),
    [games, date, today]
  );
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchMsg, setBatchMsg] = useState<string | null>(null);
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number; done: number; failed: number } | null>(null);
  const dueKey =
    dueGames.length > 0 && !batchRunning && !syncRunning
      ? `${season}|${date}|${storeBuiltAt ?? ""}|${dueGames.map((g) => g.GAME_ID).join(",")}`
      : null;
  const [missingState, setMissingState] = useState<{ key: string; ids: string[] }>({ key: "", ids: [] });
  useEffect(() => {
    if (!dueKey) return;
    let active = true;
    loadPrivateApiFresh<{ missing: string[] }>(
      `/frontend-data-api/games/refresh-batch/pending?season=${encodeURIComponent(season)}&ids=${dueGames
        .map((g) => encodeURIComponent(g.GAME_ID))
        .join(",")}`
    )
      .then((r) => active && setMissingState({ key: dueKey, ids: r.missing }))
      .catch(() => active && setMissingState({ key: dueKey, ids: [] }));
    return () => {
      active = false;
    };
  }, [dueKey, dueGames, season]);
  const pendingDateGames =
    dueKey && missingState.key === dueKey
      ? dueGames.filter((g) => missingState.ids.includes(normGid(g.GAME_ID)))
      : [];

  const refreshDateGames = async () => {
    const pending = pendingDateGames;
    if (pending.length === 0 || batchRunning) return;
    setBatchRunning(true);
    setBatchProgress({ current: 0, total: pending.length, done: 0, failed: 0 });
    setBatchMsg(tr ? `0/${pending.length} maç güncelleniyor...` : `Updating 0/${pending.length} games...`);
    const stateOf: Record<string, string> = {};
    const ids = pending.map((g) => g.GAME_ID);
    const done = new Set<string>();
    const failed = new Set<string>();
    try {
      await postPrivateApi("/frontend-data-api/games/refresh-batch", { season: season, game_ids: ids });
      const deadline = Date.now() + 15 * 60_000;
      while (done.size + failed.size < pending.length && Date.now() < deadline) {
        await new Promise((resolve) => window.setTimeout(resolve, 1000));
        const { games: st } = await loadPrivateApiFresh<{ games: Record<string, { status: string }> }>(
          `/frontend-data-api/games/refresh-batch?ids=${ids.map(encodeURIComponent).join(",")}`
        );
        const newlyDone: GameFeedRow[] = [];
        for (const g of pending) {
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
              apply(g, detail);
              done.add(normGid(g.GAME_ID));
            })
          );
        }
        const finished = done.size + failed.size;
        setBatchProgress({ current: finished, total: pending.length, done: done.size, failed: failed.size });
        setBatchMsg(tr ? `${finished}/${pending.length} maç işlendi` : `${finished}/${pending.length} games processed`);
      }
      setBatchMsg(failed.size
        ? (tr ? `${done.size} alındı, ${failed.size} alınamadı` : `${done.size} fetched, ${failed.size} failed`)
        : (tr ? `${done.size} maç güncellendi` : `${done.size} games updated`));
    } catch (err) {
      setBatchMsg(err instanceof Error ? err.message : failedText);
    } finally {
      setBatchRunning(false);
      setTimeout(() => {
        setBatchProgress(null);
      }, 4000);
    }
  };

  return {
    refreshingGameId,
    refreshState,
    refreshError,
    refreshDone,
    freshPlayByPlay,
    reset,
    refreshGame,
    pendingDateGames,
    batchRunning,
    batchMsg,
    batchProgress,
    refreshDateGames,
  };
}
