import { matchupKey, type LiveGameDetail } from "../../api/liveGame";
import { scoreKey, type DraftGame } from "../../api/draft";
import type { StatLineMap, StatPoolPlayer } from "../../api/statPick";
import { fetchLiveBoxes, matchPoolPlayer } from "../draft/liveScores";

const whole = (v: string | undefined) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
};

/**
 * Points, rebounds, assists and threes of the pool players in `games` (on now, or just over and not
 * yet settled), read from the same ESPN box score the server settles from. Shown only; the stored
 * lines are always written by `scripts/ops/settle_supabase.py`.
 */
export async function fetchLiveStatLines(day: string, games: DraftGame[], pool: StatPoolPlayer[], signal?: AbortSignal): Promise<StatLineMap> {
  return liveStatLinesFrom(await fetchLiveBoxes(day, games, signal), games, pool);
}

/** Stat lines of the pool players in `games`, from box scores (fetched or pushed). */
export function liveStatLinesFrom(details: LiveGameDetail[], games: DraftGame[], pool: StatPoolPlayer[]): StatLineMap {
  const byMatchup = new Map(details.map((d) => [matchupKey(d.away.abbr, d.home.abbr), d]));
  const out: StatLineMap = {};
  for (const g of games) {
    const detail = byMatchup.get(matchupKey(g.away, g.home));
    if (!detail || detail.status.state === "pre") continue;
    const abbrByTeamId = { [detail.home.id]: detail.home.abbr, [detail.away.id]: detail.away.abbr };
    const gamePool = pool.filter((p) => p.game_id === g.game_id);
    for (const a of Object.values(detail.athletes)) {
      if (!a.stats) continue;
      const p = matchPoolPlayer(gamePool, abbrByTeamId[a.teamId] ?? "", a.name);
      if (!p) continue;
      out[scoreKey(g.game_id, p.player_id)] = {
        pts: whole(a.stats.PTS),
        reb: whole(a.stats.REB),
        ast: whole(a.stats.AST),
        fg3m: whole(String(a.stats["3PT"] ?? "0-0").split("-")[0]),
        final: false,
      };
    }
  }
  return out;
}
