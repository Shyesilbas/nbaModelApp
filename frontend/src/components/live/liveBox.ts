import type { LiveAthlete, LiveGameDetail } from "../../api/liveGame";
import type { PlayerBoxScore, TeamBoxScore } from "../game-results/types";
import type { TeamRosterEntry } from "../../types/gameFeed";
import { Tally } from "./tally";

/**
 * Box score of a game in progress, in the same shape as a finished game's so the same tables and
 * comparisons render it. ESPN's own box score is used when it sends one; otherwise (the local replay
 * mock blanks it) the numbers are counted from the plays and minutes follow the substitutions.
 */

const normName = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, "")
    .replace(/[^a-z]/g, "");

/** ESPN athlete id to NBA player id (for photos and profile links), matched by name within the team. */
export function nbaIdResolver(game: LiveGameDetail, roster: TeamRosterEntry[]) {
  const abbrOf = (teamId: string) => (teamId === game.home.id ? game.home.abbr : teamId === game.away.id ? game.away.abbr : "");
  const byName = new Map<string, number>();
  const byTeamLast = new Map<string, number[]>();
  for (const r of roster) {
    if (!r.PLAYER_NAME) continue;
    byName.set(`${r.TEAM_ABBREVIATION}|${normName(r.PLAYER_NAME)}`, r.PLAYER_ID);
    const parts = r.PLAYER_NAME.split(/\s+/);
    const key = `${r.TEAM_ABBREVIATION}|${normName(parts[0] ?? "")[0] ?? ""}|${normName(parts.slice(1).join(" "))}`;
    byTeamLast.set(key, [...(byTeamLast.get(key) ?? []), r.PLAYER_ID]);
  }
  return (a: LiveAthlete | undefined): number | null => {
    if (!a) return null;
    const team = abbrOf(a.teamId);
    const exact = byName.get(`${team}|${normName(a.name)}`);
    if (exact != null) return exact;
    const parts = a.name.split(/\s+/);
    const loose = byTeamLast.get(`${team}|${normName(parts[0] ?? "")[0] ?? ""}|${normName(parts.slice(1).join(" "))}`);
    return loose && loose.length === 1 ? loose[0] : null;
  };
}

const pair = (v: string | undefined): [number, number] | null => {
  const m = v?.match(/^(\d+)-(\d+)$/);
  return m ? [Number(m[1]), Number(m[2])] : null;
};
const num = (v: string | undefined) => (v == null || v === "" || v === "--" ? null : Number(v.replace("+", "")));
const pct = (made: number | null | undefined, att: number | null | undefined) =>
  made != null && att ? made / att : null;

/** Seconds on the floor per athlete, following substitutions (starters begin on the floor). */
function minutesFromPlays(game: LiveGameDetail): Map<string, number> {
  const seconds = new Map<string, number>();
  const onFloor = new Map<string, Set<string>>();
  for (const a of Object.values(game.athletes)) {
    if (!a.starter) continue;
    const set = onFloor.get(a.teamId) ?? new Set<string>();
    set.add(a.id);
    onFloor.set(a.teamId, set);
  }
  let clock = 0;
  for (const p of game.plays) {
    const dt = Math.max(0, p.elapsed - clock);
    clock = Math.max(clock, p.elapsed);
    for (const set of onFloor.values()) for (const id of set) seconds.set(id, (seconds.get(id) ?? 0) + dt);
    const [a0, a1] = p.athleteIds;
    if (p.type === "Substitution" && a0) {
      const team = game.athletes[a0]?.teamId;
      if (!team) continue;
      const set = onFloor.get(team) ?? new Set<string>();
      if (a1) set.delete(a1);
      set.add(a0);
      onFloor.set(team, set);
    } else {
      // A player who acts without a logged substitution (quarter breaks) is on the floor.
      for (const id of p.athleteIds) {
        const team = game.athletes[id]?.teamId;
        const set = team ? onFloor.get(team) : undefined;
        if (set && !set.has(id) && set.size < 5) set.add(id);
      }
    }
  }
  return seconds;
}

export interface LiveBox {
  home: PlayerBoxScore[];
  away: PlayerBoxScore[];
  homeTeam: TeamBoxScore;
  awayTeam: TeamBoxScore;
}

export function buildLiveBox(game: LiveGameDetail, nbaId: (a: LiveAthlete | undefined) => number | null): LiveBox {
  const athletes = Object.values(game.athletes);
  const fromEspn = athletes.some((a) => a.stats);
  const tally = new Tally();
  game.plays.forEach((p) => tally.apply(p));
  const seconds = fromEspn ? null : minutesFromPlays(game);
  const gid = `live-${game.id}`;
  // Who is on the floor only means something while the game is on (ESPN keeps the last five after it).
  const live = game.status.state === "in" && athletes.filter((a) => a.onCourt).length > 0;
  const abbrOf = (teamId: string) => (teamId === game.home.id ? game.home.abbr : game.away.abbr);

  const row = (a: LiveAthlete): PlayerBoxScore => {
    const base = {
      GAME_ID: gid,
      TEAM_ABBREVIATION: abbrOf(a.teamId),
      // Unmatched players get a negative id: the photo falls back to initials.
      PLAYER_ID: nbaId(a) ?? -Number(a.id),
      ESPN_ATHLETE_ID: a.id,
      PLAYER_NAME: a.name,
      IS_STARTER: a.starter ? 1 : 0,
      ...(live ? { ON_COURT: a.onCourt ? 1 : 0 } : {}),
    };
    if (fromEspn) {
      const s = a.stats ?? {};
      const fg = pair(s.FG);
      const fg3 = pair(s["3PT"]);
      const ft = pair(s.FT);
      return {
        ...base,
        MIN: a.stats ? num(s.MIN) ?? 0 : 0,
        PTS: num(s.PTS),
        FGM: fg?.[0] ?? null,
        FGA: fg?.[1] ?? null,
        FG_PCT: pct(fg?.[0], fg?.[1]),
        FG3M: fg3?.[0] ?? null,
        FG3A: fg3?.[1] ?? null,
        FG3_PCT: pct(fg3?.[0], fg3?.[1]),
        FTM: ft?.[0] ?? null,
        FTA: ft?.[1] ?? null,
        FT_PCT: pct(ft?.[0], ft?.[1]),
        REB: num(s.REB),
        AST: num(s.AST),
        STL: num(s.STL),
        BLK: num(s.BLK),
        TOV: num(s.TO),
        PLUS_MINUS: num(s["+/-"]),
      };
    }
    const c = tally.get(a.id);
    return {
      ...base,
      MIN: Math.round((seconds?.get(a.id) ?? 0) / 60),
      PTS: c.pts,
      FGM: c.fgm,
      FGA: c.fga,
      FG_PCT: pct(c.fgm, c.fga),
      FG3M: c.fg3m,
      FG3A: c.fg3a,
      FG3_PCT: pct(c.fg3m, c.fg3a),
      FTM: c.ftm,
      FTA: c.fta,
      FT_PCT: pct(c.ftm, c.fta),
      REB: c.oreb + c.dreb,
      AST: c.ast,
      STL: c.stl,
      BLK: c.blk,
      TOV: c.tov,
      PLUS_MINUS: null,
    };
  };

  const team = (side: "home" | "away", players: PlayerBoxScore[]): TeamBoxScore => {
    const t = game[side];
    const espn = game.teamStats[t.id];
    const sum = (k: keyof PlayerBoxScore) => players.reduce((acc, p) => acc + (Number(p[k]) || 0), 0);
    const fg = pair(espn?.["fieldGoalsMade-fieldGoalsAttempted"]) ?? [sum("FGM"), sum("FGA")];
    const fg3 = pair(espn?.["threePointFieldGoalsMade-threePointFieldGoalsAttempted"]) ?? [sum("FG3M"), sum("FG3A")];
    const ft = pair(espn?.["freeThrowsMade-freeThrowsAttempted"]) ?? [sum("FTM"), sum("FTA")];
    const other = side === "home" ? game.away : game.home;
    return {
      GAME_ID: gid,
      TEAM_ABBREVIATION: t.abbr,
      TEAM_NAME: t.name,
      MATCHUP: null,
      WL: null,
      PTS: t.score,
      FGM: fg[0],
      FGA: fg[1],
      FG_PCT: pct(fg[0], fg[1]),
      FG3M: fg3[0],
      FG3A: fg3[1],
      FG3_PCT: pct(fg3[0], fg3[1]),
      FTM: ft[0],
      FTA: ft[1],
      FT_PCT: pct(ft[0], ft[1]),
      REB: num(espn?.totalRebounds) ?? sum("REB"),
      AST: num(espn?.assists) ?? sum("AST"),
      STL: num(espn?.steals) ?? sum("STL"),
      BLK: num(espn?.blocks) ?? sum("BLK"),
      TOV: num(espn?.totalTurnovers ?? espn?.turnovers) ?? sum("TOV"),
      PLUS_MINUS: t.score - other.score,
    };
  };

  const home = athletes.filter((a) => a.teamId === game.home.id).map(row);
  const away = athletes.filter((a) => a.teamId === game.away.id).map(row);
  return { home, away, homeTeam: team("home", home), awayTeam: team("away", away) };
}
