import { loadPrivateApi, loadPrivateApiFresh } from "./dataCache";
import { CURRENT_SEASON } from "./constants";
import type { GameDetail, GameFeedRow } from "../types/gameFeed";
import type { PbpData } from "../components/game-results/HighlightsTab";
import type { PlayerBoxScore, TeamBoxScore } from "../components/game-results/types";

export type GameBoxscores = {
  game_id: string;
  game_detail: GameDetail | null;
  team_boxscores: TeamBoxScore[];
  player_boxscores: PlayerBoxScore[];
};

const normId = (id: string | number) =>
  String(id ?? "").replace(/\D/g, "").padStart(10, "0");

const pbpCache = new Map<string, Promise<PbpData>>();

/** Drop cached play-by-play so a refreshed game is fetched again. */
export function invalidateGameIndexCache() {
  pbpCache.clear();
}

// Pages mounted together (fixtures, predictions, team explorer) ask for the same season index;
// callers that arrive while a request is in flight share it. Later calls still revalidate by ETag.
const gameIndexInFlight = new Map<string, Promise<GameFeedRow[]>>();

export function loadArchivedGameIndex(season?: string | null): Promise<GameFeedRow[]> {
  const seasonKey = season || CURRENT_SEASON;
  const pending = gameIndexInFlight.get(seasonKey);
  if (pending) return pending;
  const request = loadPrivateApiFresh<GameFeedRow[]>(
    `/frontend-data-api/games?season=${encodeURIComponent(seasonKey)}`
  )
    .then((rows) => rows.map((row) => ({ ...row, GAME_ID: normId(row.GAME_ID), SEASON: seasonKey })))
    .finally(() => gameIndexInFlight.delete(seasonKey));
  gameIndexInFlight.set(seasonKey, request);
  return request;
}

export async function loadArchivedGameBoxscores(season: string | null | undefined, gameId: string) {
  const seasonParam = season ? `?season=${encodeURIComponent(season)}` : "";
  return loadPrivateApiFresh<GameBoxscores>(`/frontend-data-api/games/${encodeURIComponent(gameId)}${seasonParam}`);
}

export async function loadArchivedPlayByPlay(gameId: string, season?: string | null) {
  const gid = normId(gameId);
  const seasonKey = season ?? CURRENT_SEASON;
  const cacheKey = `${seasonKey}:${gid}`;
  if (!pbpCache.has(cacheKey)) {
    const request = loadPrivateApi<PbpData>(
      `/frontend-data-api/play-by-play/${encodeURIComponent(gid)}?season=${encodeURIComponent(seasonKey)}`
    ).catch((error) => {
      pbpCache.delete(cacheKey);
      throw error;
    });
    pbpCache.set(cacheKey, request);
  }
  return pbpCache.get(cacheKey)!;
}
