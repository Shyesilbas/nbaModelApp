import { Check, Lock } from "lucide-react";
import { Card } from "../common";
import TeamLogo from "../TeamLogo";
import { useLanguage } from "../../context/useLanguage";
import { TEAM_NAME_BY_ABBR, isKnownTeamAbbr } from "../../lib/nbaTeams";
import type { GameFeedRow } from "../../types/gameFeed";
import { usePicks } from "./usePicks";
import { useGamePick } from "./useGamePick";
import { PickPanel } from "./GamePickParts";

/**
 * "Beat the Model" tab of a game's detail page: both teams with the model's odds and win chance, the
 * stake form after choosing one, and the placed pick with its payout or result.
 */
export function GamePickTab({ game }: { game: GameFeedRow }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const picks = usePicks([game.GAME_ID]);
  const gp = useGamePick(game, null, picks);
  const locale = tr ? "tr-TR" : "en-US";
  const odds = (o: number) => `${o.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`;
  const name = (abbr: string) => (isKnownTeamAbbr(abbr) ? TEAM_NAME_BY_ABBR[abbr] : abbr);

  const subtitle = gp.bet
    ? tr
      ? "Tahminin kaydedildi; değiştirilemez."
      : "Your pick is in; it cannot be changed."
    : gp.started
      ? tr
        ? "Maç başladı, tahminler kapandı."
        : "The game has started; picks are closed."
      : gp.homeProb == null
        ? tr
          ? "Oranlar maçtan iki gün önce açılır."
          : "Odds open two days before the game."
        : tr
          ? "Bir takım seç, coin yatır. Oranlar modelin olasılığından gelir; maç başlayınca tahminler kapanır."
          : "Pick a team and stake coins. Odds come from the model's chances; picks close at tip-off.";

  const side = (team: string) => {
    const o = gp.oddsOf(team);
    const prob = gp.homeProb == null ? null : team === gp.home ? gp.homeProb : 1 - gp.homeProb;
    const active = gp.chosen === team;
    const picked = gp.bet?.pick === team;
    const disabled = !gp.open || o == null || gp.pending;
    return (
      <button
        key={team}
        type="button"
        disabled={disabled}
        aria-pressed={active}
        onClick={() => gp.choose(team)}
        className={`flex flex-1 flex-col items-center gap-2 rounded border p-4 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:cursor-default ${
          active || picked
            ? "border-accent-blue bg-accent-blue-50"
            : disabled
              ? "border-border-light"
              : "border-border hover:border-accent-blue"
        }`}
      >
        <TeamLogo abbr={team} size={48} />
        <span className="text-sm font-medium text-text-primary">{name(team)}</span>
        {o != null ? (
          <span className="text-2xl font-semibold tabular-nums text-text-primary">{odds(o)}</span>
        ) : (
          <span className="text-2xl font-semibold text-text-tertiary">-</span>
        )}
        <span className="flex items-center gap-1 text-xs tabular-nums text-text-tertiary">
          {picked ? (
            <>
              <Check size={14} strokeWidth={1.5} aria-hidden />
              {tr ? "Tahminin" : "Your pick"}
            </>
          ) : prob != null ? (
            `${tr ? "Model" : "Model"} %${Math.round(prob * 100)}`
          ) : null}
        </span>
      </button>
    );
  };

  return (
    <Card padding="none">
      <div className="space-y-4 p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-text-primary">{tr ? "Kim kazanır?" : "Who wins?"}</h2>
            <p className="mt-1 text-sm text-text-secondary">{subtitle}</p>
          </div>
          {gp.started && !gp.bet && <Lock size={16} strokeWidth={1.5} className="mt-1 shrink-0 text-text-tertiary" aria-hidden />}
        </div>
        <div className="flex gap-3" role="group" aria-label={tr ? "Kazananı seç" : "Pick the winner"}>
          {side(gp.away)}
          {side(gp.home)}
        </div>
        {(gp.bet || gp.chosen || gp.errorCode) && <PickPanel gp={gp} showSplit={false} />}
        {picks.signedIn && picks.balance != null && !gp.chosen && gp.open && (
          <p className="text-xs tabular-nums text-text-tertiary">
            {tr ? "Bakiye" : "Balance"} {picks.balance.toLocaleString(locale)} coin
          </p>
        )}
      </div>
    </Card>
  );
}
