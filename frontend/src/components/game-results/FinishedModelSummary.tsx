import { useEffect, useState } from "react";
import { Card } from "../common";
import { fetchMyBets, fetchOdds, fmtLine, pickPayout, spreadWon, type Bet, type GameOdds } from "../../api/pickem";
import { useAuth } from "../../lib/auth";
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

/**
 * Compact post-game strip in Recap: shows the pre-game model forecast (winner & handicap) against the
 * actual result, plus the signed-in user's own coin pick outcome if they played this game.
 */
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
  const spreadFavTeam = odds.spreadHomeLine != null ? (odds.spreadHomeLine < 0 ? homeAbbr : awayAbbr) : null;
  const spreadFavLine = odds.spreadHomeLine != null ? (odds.spreadHomeLine < 0 ? odds.spreadHomeLine : -odds.spreadHomeLine) : null;

  const locale = tr ? "tr-TR" : "en-US";
  const fmtInt = (n: number) => n.toLocaleString(locale);

  const renderBet = (label: string, bet: Bet, won: boolean | null) => {
    const payout = pickPayout(bet.stake, bet.odds);
    const delta = won === true ? `+${fmtInt(payout - bet.stake)}` : won === false ? `-${fmtInt(bet.stake)}` : null;
    const tone = won === true ? "text-status-success-text" : won === false ? "text-status-error-text" : "text-text-tertiary";
    return (
      <span className="inline-flex items-center gap-1.5 tabular-nums">
        <span className="text-text-tertiary">{label}:</span>
        <span className="font-medium text-text-primary">
          {bet.pick}
          {bet.line != null ? ` ${fmtLine(bet.line)}` : ""}
        </span>
        {delta && <span className={`font-semibold ${tone}`}>{delta} coin</span>}
      </span>
    );
  };

  const mlWon = current.mlBet && actualWinner ? current.mlBet.pick === actualWinner : null;
  const spWon =
    current.spreadBet && current.spreadBet.line != null
      ? spreadWon(current.spreadBet.pick, current.spreadBet.line, homeAbbr, hScore, aScore)
      : null;

  return (
    <Card padding="none">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-3 text-xs sm:px-5 sm:text-sm">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
          <span className="font-medium text-text-secondary">{tr ? "Maç öncesi model" : "Pre-game model"}</span>
          <span className="font-semibold text-text-primary">
            {favoredTeam} %{favoredProb}
          </span>
          {modelRight != null && (
            <span className={`inline-flex items-center gap-1.5 font-medium ${modelRight ? "text-status-success-text" : "text-status-error-text"}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${modelRight ? "bg-status-success" : "bg-status-error"}`} aria-hidden />
              {modelRight ? (tr ? "Tuttu" : "Correct") : tr ? "Tutmadı" : "Missed"}
            </span>
          )}
          {spreadFavTeam && spreadFavLine != null && (
            <span className="text-text-tertiary">
              {tr ? "Handikap" : "Line"} {spreadFavTeam} {fmtLine(spreadFavLine)}
            </span>
          )}
        </div>

        {(current.mlBet || current.spreadBet) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            {current.mlBet && renderBet(tr ? "Tahminin" : "Your pick", current.mlBet, mlWon)}
            {current.spreadBet && renderBet(tr ? "Handikap" : "Handicap", current.spreadBet, spWon)}
          </div>
        )}
      </div>
    </Card>
  );
}
