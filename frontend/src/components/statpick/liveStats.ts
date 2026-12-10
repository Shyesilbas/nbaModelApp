import { fetchLiveGame, fetchLiveScoreboard, matchupKey } from "../../api/liveGame";
import { scoreKey, type DraftGame } from "../../api/draft";
import type { StatLineMap, StatPoolPlayer } from "../../api/statPick";
import { matchPoolPlayer } from "../draft/liveScores";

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
  if (games.length === 0) return {};
  const board = await fetchLiveScoreboard(day, signal);
  const byMatchup = new Map(board.map((g) => [matchupKey(g.away.abbr, g.home.abbr), g]));
  const out: StatLineMap = {};
  await Promise.all(
    games.map(async (g) => {
      const ev = byMatchup.get(matchupKey(g.away, g.home));
      if (!ev || ev.status.state === "pre") return;
      const detail = await fetchLiveGame(ev.id, signal).catch(() => null);
      if (!detail) return;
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
    }),
  );
  return out;
}
