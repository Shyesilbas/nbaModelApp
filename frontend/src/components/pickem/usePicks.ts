import { useEffect, useState } from "react";
import { fetchMyBets, fetchOdds, placeBet, type Bet, type BetMap, type OddsMap } from "../../api/pickem";
import { refreshBalance, useAuth } from "../../lib/auth";

const ODDS_REFRESH_MS = 120_000;

/**
 * Odds for the games on screen (for everyone) and the signed-in user's bets on them, plus `place`.
 * Results are keyed by user and game ids so a late answer for an older day is ignored.
 */
export function usePicks(gameIds: string[]) {
  const { session, balance } = useAuth();
  const userId = session?.user.id ?? null;
  const ids = gameIds.join(",");
  const oddsKey = ids || null;
  const betsKey = userId && ids ? `${userId}|${ids}` : null;
  const [odds, setOdds] = useState<{ key: string; odds: OddsMap } | null>(null);
  const [bets, setBets] = useState<{ key: string; bets: BetMap } | null>(null);
  const [placed, setPlaced] = useState<BetMap>({});
  const [error, setError] = useState<{ gameId: string; message: string } | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);

  // Odds move with new injury reports and results are written minutes after the buzzer, so the odds
  // and winners are read again every two minutes while the page is visible; the balance follows.
  useEffect(() => {
    if (!oddsKey) return;
    let cancelled = false;
    const load = (first: boolean) => {
      if (!first && document.hidden) return;
      fetchOdds(oddsKey.split(",")).then(
        (o) => {
          if (cancelled) return;
          setOdds({ key: oddsKey, odds: o });
          if (!first) refreshBalance();
        },
        () => !cancelled && first && setOdds({ key: oddsKey, odds: {} }),
      );
    };
    load(true);
    const timer = window.setInterval(() => load(false), ODDS_REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [oddsKey]);

  useEffect(() => {
    if (!betsKey || !userId) return;
    let cancelled = false;
    fetchMyBets(userId, betsKey.split("|")[1].split(",")).then(
      (b) => !cancelled && setBets({ key: betsKey, bets: b }),
      () => !cancelled && setBets({ key: betsKey, bets: {} }),
    );
    return () => {
      cancelled = true;
    };
  }, [betsKey, userId]);

  const myBets: BetMap = userId ? { ...(bets?.key === betsKey ? bets.bets : {}), ...placed } : {};

  /** Places a final bet; resolves true when it was stored. */
  const place = async (gameId: string, team: string, stake: number): Promise<boolean> => {
    if (!userId) return false;
    setError(null);
    setPendingId(gameId);
    try {
      const bet: Bet = await placeBet(userId, gameId, team, stake);
      setPlaced((p) => ({ ...p, [gameId]: bet }));
      refreshBalance();
      return true;
    } catch (err) {
      setError({ gameId, message: err instanceof Error ? err.message : String(err) });
      return false;
    } finally {
      setPendingId(null);
    }
  };

  return {
    signedIn: Boolean(userId),
    balance,
    odds: odds?.key === oddsKey ? odds.odds : {},
    bets: myBets,
    place,
    pendingId,
    error,
  };
}

export type PicksState = ReturnType<typeof usePicks>;
