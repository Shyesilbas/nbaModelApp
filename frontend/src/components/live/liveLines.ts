import { fetchLiveGame, fetchLiveScoreboard, matchupKey, type LiveGameDetail } from "../../api/liveGame";
import { scoreKey, type DraftGame, type ScoreMap } from "../../api/draft";
import type { StatLineMap } from "../../api/statPick";
import { espnLineFantasyPoints } from "../../lib/fantasyPoints";
import { matchPoolPlayer } from "../../lib/names";

/**
 * Live lines of pool players (Draft, StatPick and the profile's day windows) from ESPN box scores:
 * the push hub's day feed, or `fetchLiveBoxes` while the socket is down. Same scoring and name
 * matching as the settle job (`cloudflare/live-relay/src/settle.js`), which stores the final lines
 * once per finished game; these are shown only and never written.
 */

interface PoolRow {
  player_id: number;
  name: string;
  team: string;
  game_id: string;
}

/**
 * Box scores of the ESPN games matching `games` that have tipped off: one scoreboard call finds the
 * ESPN ids, then one summary call per game. The push hub's day box feed gives the same list.
 */
export async function fetchLiveBoxes(day: string, games: DraftGame[], signal?: AbortSignal): Promise<LiveGameDetail[]> {
  if (games.length === 0) return [];
  const board = await fetchLiveScoreboard(day, signal);
  const byMatchup = new Map(board.map((g) => [matchupKey(g.away.abbr, g.home.abbr), g]));
  const details = await Promise.all(
    games.map(async (g) => {
      const ev = byMatchup.get(matchupKey(g.away, g.home));
      if (!ev || ev.status.state === "pre") return null;
      return fetchLiveGame(ev.id, signal).catch(() => null);
    }),
  );
  return details.filter((d): d is LiveGameDetail => d !== null);
}

/** Calls `visit` with each pool player of `games` that has an ESPN box score line. */
function eachLine(
  details: LiveGameDetail[],
  games: DraftGame[],
  pool: PoolRow[],
  visit: (key: string, stats: Record<string, string>) => void,
) {
  const byMatchup = new Map(details.map((d) => [matchupKey(d.away.abbr, d.home.abbr), d]));
  for (const g of games) {
    const detail = byMatchup.get(matchupKey(g.away, g.home));
    if (!detail || detail.status.state === "pre") continue;
    const abbrByTeamId = { [detail.home.id]: detail.home.abbr, [detail.away.id]: detail.away.abbr };
    const gamePool = pool.filter((p) => p.game_id === g.game_id);
    for (const a of Object.values(detail.athletes)) {
      if (!a.stats) continue;
      const p = matchPoolPlayer(gamePool, abbrByTeamId[a.teamId] ?? "", a.name);
      if (p) visit(scoreKey(g.game_id, p.player_id), a.stats);
    }
  }
}

/** Live fantasy points of the pool players in `games`. */
export function liveScoresFrom(details: LiveGameDetail[], games: DraftGame[], pool: PoolRow[]): ScoreMap {
  const out: ScoreMap = {};
  eachLine(details, games, pool, (key, stats) => {
    const fp = espnLineFantasyPoints(stats);
    if (fp != null) out[key] = { fp, final: false };
  });
  return out;
}

const whole = (v: string | undefined) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};

/** Live points, rebounds, assists and threes of the pool players in `games`. */
export function liveStatLinesFrom(details: LiveGameDetail[], games: DraftGame[], pool: PoolRow[]): StatLineMap {
  const out: StatLineMap = {};
  eachLine(details, games, pool, (key, stats) => {
    out[key] = {
      pts: whole(stats.PTS),
      reb: whole(stats.REB),
      ast: whole(stats.AST),
      fg3m: whole(String(stats["3PT"] ?? "0-0").split("-")[0]),
      final: false,
    };
  });
  return out;
}
