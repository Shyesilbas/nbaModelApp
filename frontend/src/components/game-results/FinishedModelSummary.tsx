import { useEffect, useState } from "react";
import { Card } from "../common";
import { fetchMyBets, fetchOdds, fmtLine, pickPayout, spreadWon, type Bet, type GameOdds } from "../../api/pickem";
import { useAuth } from "../../lib/auth";
import { getTeamShortName } from "../../lib/nbaTeams";
import { useLanguage } from "../../context/useLanguage";

interface Props {
  gameId: string;
  homeAbbr: string;
  awayAbbr: string;
  homeScore: number | null;
  awayScore: number | null;
  winnerAbbr: string | null;
}

interface Loaded {
  key: string;
  odds: GameOdds | null;
  mlBet: Bet | null;
  spreadBet: Bet | null;
}

/** After the game: whether the model called it, what it expected, and how the user's own pick did. */
export function FinishedModelSummary({ gameId, homeAbbr, awayAbbr, homeScore, awayScore, winnerAbbr }: Props) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const auth = useAuth();
  const userId = auth.session?.user.id ?? null;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const requestKey = `${gameId}|${userId ?? "anon"}`;

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetchOdds([gameId]).catch(() => ({} as Record<string, GameOdds>)),
      userId ? fetchMyBets(userId, [gameId], "ml").catch(() => ({} as Record<string, Bet>)) : Promise.resolve({} as Record<string, Bet>),
      userId ? fetchMyBets(userId, [gameId], "spread").catch(() => ({} as Record<string, Bet>)) : Promise.resolve({} as Record<string, Bet>),
    ]).then(([oddsMap, mlMap, spMap]) => {
      if (cancelled) return;
      // Optional enrichment: archived games without Supabase odds simply omit this card.
      setLoaded({
        key: requestKey,
        odds: oddsMap[gameId] ?? null,
        mlBet: mlMap[gameId] ?? null,
        spreadBet: spMap[gameId] ?? null,
      });
    });
    return () => {
      cancelled = true;
    };
  }, [requestKey, gameId, userId]);

  const current = loaded?.key === requestKey ? loaded : null;
  const odds = current?.odds;
  if (!odds || odds.homeProb == null) return null;

  const favoredTeam = odds.homeProb >= 0.5 ? homeAbbr : awayAbbr;
  const favoredProb = Math.round((odds.homeProb >= 0.5 ? odds.homeProb : 1 - odds.homeProb) * 100);
  const actualWinner = winnerAbbr ?? odds.winner;
  const modelRight = actualWinner ? favoredTeam === actualWinner : null;

  const hScore = homeScore ?? odds.homeScore;
  const aScore = awayScore ?? odds.awayScore;
  // The home line is the expected margin's whole part plus 0.5; shown when it names the same side.
  const lineFavorite = odds.spreadHomeLine == null ? null : odds.spreadHomeLine < 0 ? homeAbbr : awayAbbr;
  const expected = odds.spreadHomeLine != null && lineFavorite === favoredTeam ? Math.floor(Math.abs(odds.spreadHomeLine)) : 0;
  const favored = getTeamShortName(favoredTeam, favoredTeam);
  const pct = tr ? `%${favoredProb}` : `${favoredProb}%`;
  const locale = tr ? "tr-TR" : "en-US";
  const fmtInt = (n: number) => n.toLocaleString(locale);

  const betRow = (label: string, bet: Bet, won: boolean | null) => (
    <div className="flex items-baseline justify-between gap-3 border-t border-border-light pt-3 text-sm">
      <span className="text-text-secondary">
        {label}{" "}
        <span className="font-semibold text-text-primary">
          {getTeamShortName(bet.pick, bet.pick)}
          {bet.line != null ? ` ${fmtLine(bet.line)}` : ""}
        </span>
      </span>
      {won != null && (
        <span className={`shrink-0 font-semibold tabular-nums ${won ? "text-status-success-text" : "text-status-error-text"}`}>
          {won ? `+${fmtInt(pickPayout(bet.stake, bet.odds) - bet.stake)}` : `-${fmtInt(bet.stake)}`} coin
        </span>
      )}
    </div>
  );

  const mlWon = current.mlBet && actualWinner ? current.mlBet.pick === actualWinner : null;
  const spWon =
    current.spreadBet && current.spreadBet.line != null
      ? spreadWon(current.spreadBet.pick, current.spreadBet.line, homeAbbr, hScore, aScore)
      : null;

  return (
    <Card className="space-y-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
        {modelRight != null && (
          <span className={`h-2 w-2 rounded-full ${modelRight ? "bg-status-success" : "bg-status-error"}`} aria-hidden="true" />
        )}
        {modelRight == null
          ? tr ? "Modelin tahmini" : "Model's call"
          : modelRight
            ? tr ? "Model bildi" : "Model was right"
            : tr ? "Model bilemedi" : "Model missed"}
      </h2>
      <p className="text-sm text-text-secondary">
        {tr
          ? `Maç öncesi ${favored} kazanır dedi (${pct})${expected > 0 ? `, beklediği fark ${expected} sayıydı` : ""}.`
          : `Before the game it picked the ${favored} (${pct})${expected > 0 ? `, by about ${expected} points` : ""}.`}
      </p>
      {current.mlBet && betRow(tr ? "Senin tahminin" : "Your pick", current.mlBet, mlWon)}
      {current.spreadBet && betRow(tr ? "Senin handikabın" : "Your handicap", current.spreadBet, spWon)}
    </Card>
  );
}
