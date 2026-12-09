import { useState } from "react";
import { oddsFor, type Bet } from "../../api/pickem";
import { openSignIn } from "../../lib/auth";
import type { GameFeedRow } from "../../types/gameFeed";
import type { LiveGame } from "../../api/liveGame";
import type { PicksState } from "./usePicks";

export const MAX_STAKE = 10000;

export interface GamePick {
  gameId: string;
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
  oddsOf: (team: string) => number | null;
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
  submit: () => Promise<void>;
}

/** State of one game's coin pick, shared by the odds buttons in the team rows and the stake panel. */
export function useGamePick(game: GameFeedRow, live: LiveGame | null | undefined, picks: PicksState): GamePick {
  const [chosen, setChosen] = useState<string | null>(null);
  const [stakeText, setStakeText] = useState("10");
  // Time of the first render; the database closes picks at tip-off whatever the page shows.
  const [now] = useState(() => Date.now());
  const away = game.AWAY_TEAM_ABBREVIATION ?? "";
  const home = game.HOME_TEAM_ABBREVIATION ?? "";
  const start = game.GAME_START_UTC ? Date.parse(game.GAME_START_UTC) : NaN;
  const final = Boolean(game.WINNER_TEAM_ABBREVIATION) || live?.status.state === "post";
  const started = final || (live != null && live.status.state !== "pre") || (Number.isFinite(start) && now >= start);
  const bet = picks.bets[game.GAME_ID];
  const homeProb = picks.odds[game.GAME_ID]?.homeProb ?? null;
  const balance = picks.balance;
  const maxStake = Math.min(MAX_STAKE, balance ?? MAX_STAKE);
  const stake = Math.floor(Number(stakeText));
  const stakeValid = Number.isFinite(stake) && stake >= 1 && stake <= maxStake;
  const pending = picks.pendingId === game.GAME_ID;

  return {
    gameId: game.GAME_ID,
    away,
    home,
    valid: Boolean(away && home && Number.isFinite(start)),
    started,
    final,
    signedIn: picks.signedIn,
    bet,
    homeProb,
    oddsOf: (team) => oddsFor(homeProb, team === home),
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
    errorCode: picks.error?.gameId === game.GAME_ID ? picks.error.message : null,
    settledWinner: picks.odds[game.GAME_ID]?.winner ?? null,
    submit: async () => {
      if (!chosen || !stakeValid) return;
      if (await picks.place(game.GAME_ID, chosen, stake)) setChosen(null);
    },
  };
}
