import type { GameFeedRow } from "../../types/gameFeed";
import { liveOverlay, matchupKey, type LiveGame } from "../../api/liveGame";
import { TEAM_NAME_BY_ABBR, getTeamShortName, isKnownTeamAbbr } from "../../lib/nbaTeams";

export interface GameSide {
  abbr: string;
  /** Nickname ("Knicks"). */
  name: string;
  fullName: string;
  score: number | null;
  won: boolean;
}

/** One game of the day as the list shows it: the stored row, or ESPN's score while the game is on. */
export interface GameView {
  game: GameFeedRow;
  phase: "live" | "final" | "upcoming";
  /** ESPN's copy while it replaces the stored row (game on, or just ended and not stored yet). */
  live: LiveGame | null;
  away: GameSide;
  home: GameSide;
}

const isStoredFinal = (g: GameFeedRow) =>
  g.GAME_STATUS === "Final" ||
  g.GAME_STATUS === "FINAL" ||
  Boolean(g.WINNER_TEAM_ABBREVIATION) ||
  ((Number(g.HOME_SCORE) || 0) > 0 && (Number(g.AWAY_SCORE) || 0) > 0);

export function gameView(game: GameFeedRow, liveGames?: Map<string, LiveGame>): GameView {
  const awayAbbr = game.AWAY_TEAM_ABBREVIATION ?? "";
  const homeAbbr = game.HOME_TEAM_ABBREVIATION ?? "";
  const stored = isStoredFinal(game);
  const live = liveOverlay(stored, liveGames?.get(matchupKey(awayAbbr, homeAbbr)));
  const phase = live ? (live.status.state === "in" ? "live" : "final") : stored ? "final" : "upcoming";
  const awayScore = live ? live.away.score : (game.AWAY_SCORE ?? null);
  const homeScore = live ? live.home.score : (game.HOME_SCORE ?? null);
  const side = (abbr: string, teamName: string | null, score: number | null, other: number | null): GameSide => {
    const fullName = (isKnownTeamAbbr(abbr) ? TEAM_NAME_BY_ABBR[abbr] : null) || teamName || abbr;
    return {
      abbr,
      name: getTeamShortName(abbr, fullName),
      fullName,
      score,
      won: phase === "final" && score != null && other != null && score > other,
    };
  };
  return {
    game,
    phase,
    live,
    away: side(awayAbbr, game.AWAY_TEAM_NAME, awayScore, homeScore),
    home: side(homeAbbr, game.HOME_TEAM_NAME, homeScore, awayScore),
  };
}
