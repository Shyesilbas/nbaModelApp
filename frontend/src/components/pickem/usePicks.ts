import { useEffect, useState } from "react";
import { fetchMyBets, fetchOdds, placeBet, type Bet, type BetMap, type Market, type OddsMap } from "../../api/pickem";
import { refreshBalance, useAuth } from "../../lib/auth";
import { ODDS_MS } from "../../lib/refresh";


/** Key of one pick slot: a game holds one winner pick and one handicap pick. */
export const slotKey = (market: Market, gameId: string) => `${market}:${gameId}`;

/**
 * Odds for the games on screen (for everyone) and the signed-in user's winner and handicap bets on
 * them, plus `place`.
 * Results are keyed by user and game ids so a late answer for an older day is ignored.
 */
export function usePicks(gameIds: string[]) {
  const { session, balance } = useAuth();
  const userId = session?.user.id ?? null;
  const ids = gameIds.join(",");
  const oddsKey = ids || null;
  const betsKey = userId && ids ? `${userId}|${ids}` : null;
  const [odds, setOdds] = useState<{ key: string; odds: OddsMap } | null>(null);
  const [bets, setBets] = useState<{ key: string; bets: BetMap; spreads: BetMap } | null>(null);
  const [placed, setPlaced] = useState<{ ml: BetMap; spread: BetMap }>({ ml: {}, spread: {} });
  // `gameId` here is a slot key (market:game).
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
    const timer = window.setInterval(() => load(false), ODDS_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [oddsKey]);

  useEffect(() => {
    if (!betsKey || !userId) return;
    let cancelled = false;
    const gameIds = betsKey.split("|")[1].split(",");
    // A failed handicap read (e.g. before the table exists) leaves the winner picks working.
    Promise.all([fetchMyBets(userId, gameIds, "ml"), fetchMyBets(userId, gameIds, "spread").catch(() => ({}))]).then(
      ([b, sp]) => !cancelled && setBets({ key: betsKey, bets: b, spreads: sp }),
      () => !cancelled && setBets({ key: betsKey, bets: {}, spreads: {} }),
    );
    return () => {
      cancelled = true;
    };
  }, [betsKey, userId]);

  const fresh = bets?.key === betsKey ? bets : null;
  const myBets: BetMap = userId ? { ...(fresh?.bets ?? {}), ...placed.ml } : {};
  const mySpreads: BetMap = userId ? { ...(fresh?.spreads ?? {}), ...placed.spread } : {};

  /** Places a final bet; resolves true when it was stored. */
  const place = async (gameId: string, team: string, stake: number, market: Market = "ml"): Promise<boolean> => {
    if (!userId) return false;
    const slot = slotKey(market, gameId);
    setError(null);
    setPendingId(slot);
    try {
      const bet: Bet = await placeBet(userId, gameId, team, stake, market);
      setPlaced((p) => ({ ...p, [market]: { ...p[market], [gameId]: bet } }));
      refreshBalance();
      return true;
    } catch (err) {
      setError({ gameId: slot, message: err instanceof Error ? err.message : String(err) });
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
    spreads: mySpreads,
    place,
    pendingId,
    error,
  };
}

export type PicksState = ReturnType<typeof usePicks>;
