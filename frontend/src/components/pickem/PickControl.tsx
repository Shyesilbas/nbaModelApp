import { useState } from "react";
import { useLanguage } from "../../context/useLanguage";
import { openSignIn } from "../../lib/auth";
import { oddsFor } from "../../api/pickem";
import type { GameFeedRow } from "../../types/gameFeed";
import type { LiveGame } from "../../api/liveGame";
import type { PicksState } from "./usePicks";
import { Button } from "../common";

const MAX_STAKE = 10000;

const ERRORS: Record<string, [string, string]> = {
  closed: ["Maç başladı, tahminler kapandı.", "The game has started; picks are closed."],
  unknown: ["Bu maç oyuna henüz eklenmedi.", "This game is not in the game yet."],
  "no-odds": ["Bu maç için henüz oran yok.", "No odds for this game yet."],
  coins: ["Yeterli coin yok.", "Not enough coins."],
  exists: ["Bu maça zaten tahmin yaptın.", "You already picked this game."],
};

/**
 * Coin pick on the winner of one game. Before tip-off: the two teams with the model's odds, then a
 * stake and a final confirm. After: the user's pick, and once final, the coins won or lost.
 */
export function PickControl({
  game,
  live,
  picks,
  className = "",
}: {
  game: GameFeedRow;
  live?: LiveGame | null;
  picks: PicksState;
  className?: string;
}) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const [chosen, setChosen] = useState<string | null>(null);
  const [stakeText, setStakeText] = useState("10");
  // Time of the first render; the database closes picks at tip-off whatever the page shows.
  const [now] = useState(() => Date.now());
  const away = game.AWAY_TEAM_ABBREVIATION;
  const home = game.HOME_TEAM_ABBREVIATION;
  const start = game.GAME_START_UTC ? Date.parse(game.GAME_START_UTC) : NaN;
  const final = Boolean(game.WINNER_TEAM_ABBREVIATION) || live?.status.state === "post";
  const started = final || (live != null && live.status.state !== "pre") || (Number.isFinite(start) && now >= start);
  const bet = picks.bets[game.GAME_ID];
  const pending = picks.pendingId === game.GAME_ID;
  const errorCode = picks.error?.gameId === game.GAME_ID ? picks.error.message : null;
  const homeProb = picks.odds[game.GAME_ID]?.homeProb ?? null;
  // Coins move only when Supabase has the winner; until then a finished game shows "paying out".
  const settledWinner = picks.odds[game.GAME_ID]?.winner ?? null;

  if (!away || !home || !Number.isFinite(start)) return null;

  const fmtOdds = (o: number) => `${o.toLocaleString(tr ? "tr-TR" : "en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`;
  const fmtInt = (n: number) => n.toLocaleString(tr ? "tr-TR" : "en-US");
  const stop = (e: React.MouseEvent) => e.stopPropagation();

  if (bet) {
    const payout = Math.floor(bet.stake * bet.odds);
    const right = settledWinner ? bet.pick === settledWinner : null;
    return (
      <div onClick={stop} className={`flex items-center justify-between gap-3 text-xs ${className}`}>
        <span className="min-w-0 text-text-secondary">
          {tr ? "Tahminin" : "Your pick"}: <span className="font-medium text-text-primary">{bet.pick}</span>
          <span className="tabular-nums">
            {" · "}
            {fmtInt(bet.stake)} coin · {fmtOdds(bet.odds)}
          </span>
        </span>
        {right == null ? (
          final ? (
            <span className="shrink-0 text-text-secondary">{tr ? "Sonuç işleniyor" : "Paying out"}</span>
          ) : (
            <span className="shrink-0 tabular-nums text-text-secondary">
              {tr ? "Kazanırsan" : "Pays"} <span className="font-medium text-text-primary">{fmtInt(payout)}</span>
            </span>
          )
        ) : (
          <span className={`shrink-0 font-medium tabular-nums ${right ? "text-status-success-text" : "text-status-error-text"}`}>
            {right ? `+${fmtInt(payout - bet.stake)}` : `-${fmtInt(bet.stake)}`} coin
          </span>
        )}
      </div>
    );
  }

  if (started) return null;

  const homeOdds = oddsFor(homeProb, true);
  const awayOdds = oddsFor(homeProb, false);
  const balance = picks.balance;
  const maxStake = Math.min(MAX_STAKE, balance ?? MAX_STAKE);
  const stake = Math.floor(Number(stakeText));
  const stakeValid = Number.isFinite(stake) && stake >= 1 && stake <= maxStake;
  const chosenOdds = chosen === home ? homeOdds : chosen === away ? awayOdds : null;

  const teamButton = (team: string, o: number | null) => {
    const active = chosen === team;
    return (
      <button
        key={team}
        type="button"
        disabled={pending || o == null}
        aria-pressed={active}
        onClick={(e) => {
          e.stopPropagation();
          if (!picks.signedIn) openSignIn();
          else setChosen(active ? null : team);
        }}
        className={`inline-flex h-10 min-w-20 items-center justify-center gap-1.5 rounded-sm border px-3 text-xs font-medium tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:opacity-50 sm:h-8 ${
          active
            ? "border-accent-blue bg-accent-blue-50 text-accent-blue-800"
            : "border-border bg-background-primary text-text-secondary hover:border-card-border-hover hover:text-text-primary"
        }`}
      >
        {team}
        {o != null && <span className={active ? "" : "text-text-primary"}>{fmtOdds(o)}</span>}
      </button>
    );
  };

  return (
    <div onClick={stop} className={`space-y-2 ${className}`}>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-text-secondary">
          {tr ? "Kim kazanır?" : "Who wins?"}
          {homeOdds == null && (
            <span className="block text-text-tertiary">
              {tr ? "Oranlar henüz açılmadı" : "Odds not open yet"}
            </span>
          )}
        </span>
        <div className="flex items-center gap-1.5" role="group" aria-label={tr ? "Kazananı seç" : "Pick the winner"}>
          {teamButton(away, awayOdds)}
          {teamButton(home, homeOdds)}
        </div>
      </div>

      {chosen && chosenOdds != null && picks.signedIn && (
        <form
          className="space-y-1.5"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!stakeValid) return;
            if (await picks.place(game.GAME_ID, chosen, stake)) setChosen(null);
          }}
        >
          <div className="flex items-center justify-end gap-2">
            <label className="text-xs text-text-secondary" htmlFor={`stake-${game.GAME_ID}`}>
              Coin
            </label>
            <input
              id={`stake-${game.GAME_ID}`}
              type="number"
              inputMode="numeric"
              min={1}
              max={maxStake}
              step={1}
              value={stakeText}
              onChange={(e) => setStakeText(e.target.value)}
              className="h-10 w-24 rounded-sm border border-border bg-background-primary px-2 text-right text-sm tabular-nums text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus sm:h-8"
            />
            <Button type="submit" variant="primary" size="sm" disabled={!stakeValid || pending}>
              {pending ? "..." : tr ? "Onayla" : "Confirm"}
            </Button>
          </div>
          <p className="text-right text-xs tabular-nums text-text-secondary">
            {stakeValid
              ? tr
                ? `${chosen} kazanırsa ${fmtInt(Math.floor(stake * chosenOdds))} coin alırsın. Onaydan sonra değiştirilemez.`
                : `If ${chosen} wins you get ${fmtInt(Math.floor(stake * chosenOdds))} coins. Final once confirmed.`
              : tr
                ? `1 ile ${fmtInt(maxStake)} arası bir sayı gir.`
                : `Enter a number from 1 to ${fmtInt(maxStake)}.`}
            {balance != null && (
              <span className="block text-text-tertiary">
                {tr ? "Bakiye" : "Balance"}: {fmtInt(balance)} coin
              </span>
            )}
          </p>
        </form>
      )}

      {errorCode && (
        <p className="text-right text-xs text-status-error-text">
          {ERRORS[errorCode] ? ERRORS[errorCode][tr ? 0 : 1] : tr ? "Tahmin kaydedilemedi." : "Pick was not saved."}
        </p>
      )}
    </div>
  );
}
