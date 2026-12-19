import { Check, Lock } from "lucide-react";
import { Card } from "../common";
import TeamLogo from "../TeamLogo";
import { useLanguage } from "../../context/useLanguage";
import { TEAM_NAME_BY_ABBR, isKnownTeamAbbr } from "../../lib/nbaTeams";
import type { GameFeedRow } from "../../types/gameFeed";
import { usePicks } from "./usePicks";
import { useGamePick, type GamePick } from "./useGamePick";
import { fmtLine } from "../../api/pickem";
import { PickPanel } from "./GamePickParts";

/**
 * "Beat the Model" tab of a game's detail page: the winner pick (both teams with the model's odds and
 * win chance) and the handicap pick (each team's line from the model's score margin and its odds),
 * each with the stake form after choosing a side and the placed pick with its payout or result.
 */
export function GamePickTab({ game }: { game: GameFeedRow }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const picks = usePicks([game.GAME_ID]);
  const gp = useGamePick(game, null, picks);
  const sp = useGamePick(game, null, picks, "spread");
  const locale = tr ? "tr-TR" : "en-US";
  const odds = (o: number) => `${o.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`;
  const name = (abbr: string) => (isKnownTeamAbbr(abbr) ? TEAM_NAME_BY_ABBR[abbr] : abbr);

  const mlBlockedBySpread = Boolean(sp.bet && !gp.bet);
  const spreadBlockedByMl = Boolean(gp.bet && !sp.bet);

  const subtitle = gp.bet
    ? tr
      ? "Tahminin kaydedildi; değiştirilemez."
      : "Your pick is in; it cannot be changed."
    : mlBlockedBySpread
      ? tr
        ? "Bu maça handikap tahmini yaptın; maç başına yalnızca bir market seçilebilir."
        : "You already placed a handicap pick on this game; only one market per game is allowed."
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

  const spreadSubtitle = sp.bet
    ? tr
      ? "Handikap tahminin kaydedildi; değiştirilemez."
      : "Your handicap pick is in; it cannot be changed."
    : spreadBlockedByMl
      ? tr
        ? "Bu maça kazanan tahmini yaptın; maç başına yalnızca bir market seçilebilir."
        : "You already placed a winner pick on this game; only one market per game is allowed."
      : sp.started
        ? tr
          ? "Maç başladı, tahminler kapandı."
          : "The game has started; picks are closed."
        : !sp.priced
          ? tr
            ? "Çizgi, model skor tahmini yapınca açılır."
            : "The line opens once the model has a score forecast."
          : tr
            ? "Çizgi modelin skor farkından gelir: geride gösterilen takım farkın tam sayı kısmı + 0.5 alır. Seçtiğin takımın skoruna çizgiyi ekle; rakibi geçerse kazanırsın."
            : "The line comes from the model's score margin: the side shown behind gets the margin's whole part + 0.5. Add the line to your team's score; if it beats the other side, you win.";

  const side = (p: GamePick, team: string, blocked: boolean) => {
    const o = p.oddsOf(team);
    const line = p.market === "spread" ? (p.bet?.pick === team && p.bet.line != null ? p.bet.line : p.lineOf(team)) : null;
    const prob = p.market === "ml" && p.homeProb != null ? (team === p.home ? p.homeProb : 1 - p.homeProb) : null;
    const active = p.chosen === team;
    const picked = p.bet?.pick === team;
    const disabled = blocked || !p.open || o == null || p.pending;
    return (
      <button
        key={team}
        type="button"
        disabled={disabled}
        aria-pressed={active}
        onClick={() => p.choose(team)}
        className={`flex flex-1 flex-col items-center gap-2 rounded border p-4 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:cursor-default ${
          active || picked
            ? "border-accent-blue bg-accent-blue-50"
            : disabled
              ? "border-border-light"
              : "border-border hover:border-accent-blue"
        }`}
      >
        <TeamLogo abbr={team} size={48} />
        <span className="text-sm font-medium text-text-primary">
          {name(team)}
          {line != null && <span className="ml-1.5 tabular-nums text-text-secondary">{fmtLine(line)}</span>}
        </span>
        {p.bet?.pick === team ? (
          <span className="text-2xl font-semibold tabular-nums text-text-primary">{odds(p.bet.odds)}</span>
        ) : o != null ? (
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
          {side(gp, gp.away, mlBlockedBySpread)}
          {side(gp, gp.home, mlBlockedBySpread)}
        </div>
        {(gp.bet || (!mlBlockedBySpread && (gp.chosen || gp.errorCode))) && <PickPanel gp={gp} showSplit={false} />}
      </div>
      <div className="space-y-4 border-t border-border-light p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-text-primary">{tr ? "Handikap" : "Handicap"}</h2>
            <p className="mt-1 text-sm text-text-secondary">{spreadSubtitle}</p>
          </div>
          {sp.started && !sp.bet && <Lock size={16} strokeWidth={1.5} className="mt-1 shrink-0 text-text-tertiary" aria-hidden />}
        </div>
        <div className="flex gap-3" role="group" aria-label={tr ? "Handikap seç" : "Pick a handicap"}>
          {side(sp, sp.away, spreadBlockedByMl)}
          {side(sp, sp.home, spreadBlockedByMl)}
        </div>
        {(sp.bet || (!spreadBlockedByMl && (sp.chosen || sp.errorCode))) && <PickPanel gp={sp} showSplit={false} />}
        {picks.signedIn && picks.balance != null && !gp.chosen && !sp.chosen && (gp.open || sp.open) && (
          <p className="text-xs tabular-nums text-text-tertiary">
            {tr ? "Bakiye" : "Balance"} {picks.balance.toLocaleString(locale)} coin
          </p>
        )}
      </div>
    </Card>
  );
}
