import { RELAY_BASE, parseLiveGame, parseScoreboard, type LiveGameDetail } from "../api/liveGame";

/**
 * Loader for finished ESPN game details (plays, shot coordinates, win probability).
 * Finished games are immutable, so requests pass `&final=1` to the Cloudflare Worker, which caches
 * responses at the edge for 7 days (`Cache-Control: public, max-age=604800`) and lets the browser's
 * standard HTTP cache reuse them across reloads. An in-memory map deduplicates within the session.
 */

const memoryCache = new Map<string, LiveGameDetail | null>();
const inflight = new Map<string, Promise<LiveGameDetail | null>>();

function cacheKeyOf(gameId: string, gameDate: string, homeAbbr: string, awayAbbr: string): string {
  return `${gameId}|${gameDate.slice(0, 10)}|${awayAbbr}@${homeAbbr}`;
}

async function fetchFinalJson(url: string, signal?: AbortSignal) {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`ESPN relay answered ${res.status}`);
  return res.json();
}

export function clearFinishedEspnCache(gameId: string, gameDate: string, homeAbbr: string, awayAbbr: string): void {
  const key = cacheKeyOf(gameId, gameDate, homeAbbr, awayAbbr);
  memoryCache.delete(key);
  inflight.delete(key);
}

/**
 * Loads the full finished ESPN game detail (plays, shot chart coordinates, win probability, athletes).
 * Returns null if the archived game is not found on ESPN or has no plays.
 */
export function loadFinishedEspnGame(
  gameId: string,
  gameDate: string,
  homeAbbr: string,
  awayAbbr: string,
  signal?: AbortSignal,
): Promise<LiveGameDetail | null> {
  const key = cacheKeyOf(gameId, gameDate, homeAbbr, awayAbbr);
  if (memoryCache.has(key)) return Promise.resolve(memoryCache.get(key) ?? null);
  const existing = inflight.get(key);
  if (existing) return existing;

  const task = (async () => {
    const day = gameDate.slice(0, 10).replace(/-/g, "");
    const sbBody = await fetchFinalJson(`${RELAY_BASE}/espn/scoreboard?dates=${encodeURIComponent(day)}&final=1`, signal);
    const games = parseScoreboard(sbBody);
    const match = games.find((g) => g.home.abbr === homeAbbr && g.away.abbr === awayAbbr);
    if (!match) {
      memoryCache.set(key, null);
      return null;
    }

    const sumBody = await fetchFinalJson(`${RELAY_BASE}/espn/summary?event=${encodeURIComponent(match.id)}&final=1`, signal);
    const detail = parseLiveGame(match.id, sumBody);
    const result = detail.plays.length > 0 ? detail : null;
    memoryCache.set(key, result);
    return result;
  })().finally(() => {
    inflight.delete(key);
  });

  inflight.set(key, task);
  return task;
}

/** Matches an NBA box-score player name + team to an ESPN athlete ID inside a finished LiveGameDetail. */
export function matchEspnAthleteId(detail: LiveGameDetail, playerName: string, teamAbbr: string): string | null {
  const fold = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, "")
      .replace(/[^a-z0-9]/g, "");

  const target = fold(playerName);
  const teamId = detail.home.abbr === teamAbbr ? detail.home.id : detail.away.abbr === teamAbbr ? detail.away.id : null;
  for (const a of Object.values(detail.athletes)) {
    if (teamId && a.teamId !== teamId) continue;
    if (fold(a.name) === target) return a.id;
  }
  return null;
}
