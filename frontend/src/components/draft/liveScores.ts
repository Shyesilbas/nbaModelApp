import { fetchLiveGame, fetchLiveScoreboard, matchupKey, type LiveGameDetail } from "../../api/liveGame";
import { scoreKey, type DraftGame, type PoolPlayer, type ScoreMap } from "../../api/draft";
import { calcFantasyPoints } from "../../lib/fantasyPoints";

/**
 * Live fantasy points in the browser, from the same ESPN box score the server settles from
 * (`scripts/ops/settle_supabase.py`): same scoring, same name matching. Shown only; the stored
 * points are always written by the server.
 */

const split = (v: string | undefined): [number, number] => {
  const [m, a] = String(v ?? "0-0").split("-");
  const made = Number(m);
  const att = Number(a);
  return [Number.isFinite(made) ? made : 0, Number.isFinite(att) ? att : 0];
};

const num = (v: string | undefined) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** ESPN standard points from one box score line; null when the player has no line (did not play). */
export function espnFantasyPoints(stats: Record<string, string> | null): number | null {
  if (!stats) return null;
  const [fgm, fga] = split(stats.FG);
  const [fg3m] = split(stats["3PT"]);
  const [ftm, fta] = split(stats.FT);
  return calcFantasyPoints({
    pts: num(stats.PTS),
    fgm,
    fga,
    fg3m,
    ftm,
    fta,
    reb: num(stats.REB),
    ast: num(stats.AST),
    stl: num(stats.STL),
    blk: num(stats.BLK),
    tov: num(stats.TO),
  });
}

const SUFFIXES = new Set(["jr", "sr", "ii", "iii", "iv"]);
export function normName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/-/g, " ")
    .replace(/[^a-z ]/g, "")
    .split(/\s+/)
    .filter((w) => w && !SUFFIXES.has(w))
    .join(" ");
}

/** Pool player on `team` called `name`: exact normalized name, else a unique same last name and first initial. */
export function matchPoolPlayer<T extends { team: string; name: string }>(pool: T[], team: string, name: string): T | null {
  const mine = pool.filter((p) => p.team === team);
  const n = normName(name);
  const exact = mine.find((p) => normName(p.name) === n);
  if (exact) return exact;
  const parts = n.split(" ");
  if (parts.length < 2) return null;
  const last = parts[parts.length - 1];
  const cands = mine.filter((p) => {
    const pn = normName(p.name);
    return pn.split(" ").slice(-1)[0] === last && pn[0] === n[0];
  });
  return cands.length === 1 ? cands[0] : null;
}

/**
 * Points of the pool players in `games` (games on now, or just over and not yet settled) from ESPN.
 * One scoreboard call finds the ESPN ids, then one box score call per game.
 */
export async function fetchLiveFantasy(day: string, games: DraftGame[], pool: PoolPlayer[], signal?: AbortSignal): Promise<ScoreMap> {
  return liveFantasyFrom(await fetchLiveBoxes(day, games, signal), games, pool);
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

/** Fantasy points of the pool players in `games`, from box scores (fetched or pushed). */
export function liveFantasyFrom(details: LiveGameDetail[], games: DraftGame[], pool: PoolPlayer[]): ScoreMap {
  const byMatchup = new Map(details.map((d) => [matchupKey(d.away.abbr, d.home.abbr), d]));
  const out: ScoreMap = {};
  for (const g of games) {
    const detail = byMatchup.get(matchupKey(g.away, g.home));
    if (!detail || detail.status.state === "pre") continue;
    const abbrByTeamId = { [detail.home.id]: detail.home.abbr, [detail.away.id]: detail.away.abbr };
    const gamePool = pool.filter((p) => p.game_id === g.game_id);
    for (const a of Object.values(detail.athletes)) {
      const fp = espnFantasyPoints(a.stats);
      if (fp == null) continue;
      const p = matchPoolPlayer(gamePool, abbrByTeamId[a.teamId] ?? "", a.name);
      if (p) out[scoreKey(g.game_id, p.player_id)] = { fp, final: false };
    }
  }
  return out;
}
