import type { ReactNode } from "react";
import { Card } from "../common";
import TeamLogo from "../TeamLogo";
import { useLanguage } from "../../context/useLanguage";
import { getTeamShortName } from "../../lib/nbaTeams";
import type { GameFeedRow } from "../../types/gameFeed";
import { usePicks } from "./usePicks";
import { useGamePick, type GamePick } from "./useGamePick";
import { fmtLine } from "../../api/pickem";
import { PickPanel } from "./GamePickParts";

/**
 * Pick card beside the model's forecast on an upcoming game: the winner and the handicap, each team with
 * its odds, then the stake form of the chosen side or the placed pick.
 */
export function GamePickCard({ game }: { game: GameFeedRow }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const picks = usePicks([game.GAME_ID]);
  const gp = useGamePick(game, null, picks);
  const sp = useGamePick(game, null, picks, "spread");
  const locale = tr ? "tr-TR" : "en-US";
  const odds = (o: number) => o.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const name = (abbr: string) => getTeamShortName(abbr, abbr);

  const mlBlockedBySpread = Boolean(sp.bet && !gp.bet);
  const spreadBlockedByMl = Boolean(gp.bet && !sp.bet);

  const closed = tr ? "Maç başladı, tahminler kapandı." : "The game has started; picks are closed.";
  const oneMarket = tr ? "Maç başına tek tahmin yapılır." : "One pick per game.";
  const note = gp.bet
    ? null
    : gp.started
      ? closed
      : mlBlockedBySpread
        ? oneMarket
        : gp.homeProb == null
          ? tr
            ? "Oranlar maçtan iki gün önce açılır."
            : "Odds open two days before the game."
          : null;
  const spreadNote = sp.bet || sp.started
    ? null
    : spreadBlockedByMl
      ? oneMarket
      : !sp.priced
        ? tr
          ? "Çizgi, model skor tahmini yapınca açılır."
          : "The line opens once the model has a score forecast."
        : tr
          ? "Seçtiğin takımın skoruna çizgi eklenir; rakibi geçerse kazanırsın."
          : "The line is added to your team's score; you win if it beats the other side.";

  const side = (p: GamePick, team: string, blocked: boolean) => {
    const picked = p.bet?.pick === team;
    const o = picked ? p.bet!.odds : p.oddsOf(team);
    const line = p.market === "spread" ? (picked && p.bet?.line != null ? p.bet.line : p.lineOf(team)) : null;
    const active = p.chosen === team || picked;
    const disabled = blocked || !p.open || o == null || p.pending;
    return (
      <button
        key={team}
        type="button"
        disabled={disabled}
        aria-pressed={active}
        aria-label={`${name(team)}${line != null ? ` ${fmtLine(line)}` : ""}${o != null ? `, ${odds(o)}` : ""}${picked ? (tr ? ", tahminin" : ", your pick") : ""}`}
        onClick={() => p.choose(team)}
        className={`flex h-12 min-w-0 flex-1 items-center gap-2 rounded border-2 bg-background-tertiary px-2.5 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:cursor-default ${
          active ? "border-primary text-text-primary" : disabled ? "border-transparent text-text-secondary" : "border-transparent text-text-primary hover:border-border"
        }`}
      >
        <TeamLogo abbr={team} size={28} className="shrink-0" />
        <span className="min-w-0 flex-1 truncate tabular-nums">{line != null ? fmtLine(line) : name(team)}</span>
        <span className="shrink-0 tabular-nums">{o != null ? odds(o) : "-"}</span>
      </button>
    );
  };

  const market = (p: GamePick, title: ReactNode, note: string | null, blocked: boolean, label: string) => (
    <div className="space-y-2.5">
      {title}
      <div className="flex gap-2" role="group" aria-label={label}>
        {side(p, p.away, blocked)}
        {side(p, p.home, blocked)}
      </div>
      {note && <p className="text-xs text-text-secondary">{note}</p>}
      {(p.bet || (!blocked && (p.chosen || p.errorCode))) && <PickPanel gp={p} />}
    </div>
  );

  return (
    <Card className="space-y-5">
      {market(
        gp,
        <h2 className="text-lg font-semibold text-text-primary">{tr ? "Kim kazanır?" : "Who wins?"}</h2>,
        note,
        mlBlockedBySpread,
        tr ? "Kazananı seç" : "Pick the winner",
      )}
      {market(
        sp,
        <h3 className="text-sm font-semibold text-text-primary">{tr ? "Handikap" : "Handicap"}</h3>,
        spreadNote,
        spreadBlockedByMl,
        tr ? "Handikap seç" : "Pick a handicap",
      )}
    </Card>
  );
}
