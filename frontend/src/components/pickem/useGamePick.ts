import { useState } from "react";
import { lineFor, oddsFor, spreadWon, type Bet, type Market } from "../../api/pickem";
import { openSignIn } from "../../lib/auth";
import type { GameFeedRow } from "../../types/gameFeed";
import type { LiveGame } from "../../api/liveGame";
import { slotKey, type PicksState } from "./usePicks";

export const MIN_STAKE = 5;
export const MAX_STAKE = 20000;

export interface GamePick {
  gameId: string;
  /** Winner pick or handicap pick. */
  market: Market;
  away: string;
  home: string;
  /** False for rows without teams or a tip-off time: nothing to show. */
  valid: boolean;
  started: boolean;
  final: boolean;
  signedIn: boolean;
  bet: Bet | undefined;
  /** Model home win probability (null before odds open). */
  homeProb: number | null;
  /** Odds of this market are open (the model has a probability, and for a handicap a line). */
  priced: boolean;
  oddsOf: (team: string) => number | null;
  /** Current handicap of a team (null for winner picks or before the line exists). */
  lineOf: (team: string) => number | null;
  /** Odds buttons are live: before tip-off, no pick yet. */
  open: boolean;
  chosen: string | null;
  choose: (team: string) => void;
  cancel: () => void;
  stakeText: string;
  setStakeText: (v: string) => void;
  stake: number;
  maxStake: number;
  stakeValid: boolean;
  balance: number | null;
  pending: boolean;
  errorCode: string | null;
  /** Supabase winner once coins are paid (null before). */
  settledWinner: string | null;
  /** Whether the placed bet won, once the result is written (null before). */
  betWon: boolean | null;
  submit: () => Promise<void>;
}

/** State of one game's coin pick in one market, shared by the odds buttons and the stake panel. */
export function useGamePick(game: GameFeedRow, live: LiveGame | null | undefined, picks: PicksState, market: Market = "ml"): GamePick {
  const [chosen, setChosen] = useState<string | null>(null);
  const [stakeText, setStakeText] = useState("10");
  // Time of the first render; the database closes picks at tip-off whatever the page shows.
  const [now] = useState(() => Date.now());
  const away = game.AWAY_TEAM_ABBREVIATION ?? "";
  const home = game.HOME_TEAM_ABBREVIATION ?? "";
  const start = game.GAME_START_UTC ? Date.parse(game.GAME_START_UTC) : NaN;
  const final = Boolean(game.WINNER_TEAM_ABBREVIATION) || live?.status.state === "post";
  const started = final || (live != null && live.status.state !== "pre") || (Number.isFinite(start) && now >= start);
  const bet = (market === "ml" ? picks.bets : picks.spreads)[game.GAME_ID];
  const g = picks.odds[game.GAME_ID];
  const homeProb = g?.homeProb ?? null;
  const spreadLine = g?.spreadHomeLine ?? null;
  const spreadProb = g?.spreadHomeProb ?? null;
  const priced = market === "ml" ? homeProb != null : spreadLine != null && spreadProb != null;
  const settledWinner = g?.winner ?? null;
  const betWon =
    bet && settledWinner
      ? market === "spread" && bet.line != null
        ? spreadWon(bet.pick, bet.line, home, g?.homeScore ?? null, g?.awayScore ?? null)
        : bet.pick === settledWinner
      : null;
  const slot = slotKey(market, game.GAME_ID);
  const balance = picks.balance;
  const maxStake = Math.min(MAX_STAKE, balance ?? MAX_STAKE);
  const stake = Math.floor(Number(stakeText));
  const stakeValid = Number.isFinite(stake) && stake >= MIN_STAKE && stake <= maxStake;
  const pending = picks.pendingId === slot;

  return {
    gameId: game.GAME_ID,
    market,
    away,
    home,
    valid: Boolean(away && home && Number.isFinite(start)),
    started,
    final,
    signedIn: picks.signedIn,
    bet,
    homeProb,
    priced,
    oddsOf: (team) => oddsFor(market === "ml" ? homeProb : spreadProb, team === home),
    lineOf: (team) => (market === "spread" ? lineFor(spreadLine, team === home) : null),
    open: !started && !bet,
    chosen: bet ? null : chosen,
    choose: (team) => {
      if (!picks.signedIn) openSignIn();
      else setChosen((c) => (c === team ? null : team));
    },
    cancel: () => setChosen(null),
    stakeText,
    setStakeText,
    stake,
    maxStake,
    stakeValid,
    balance,
    pending,
    errorCode: picks.error?.gameId === slot ? picks.error.message : null,
    settledWinner,
    betWon,
    submit: async () => {
      if (!chosen || !stakeValid) return;
      if (await picks.place(game.GAME_ID, chosen, stake, market)) setChosen(null);
    },
  };
}
