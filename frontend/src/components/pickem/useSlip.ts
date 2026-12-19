import { useCallback, useEffect, useMemo, useState } from "react";
import {
  MAX_SLIP_LEGS,
  lineFor,
  oddsFor,
  placeBet,
  placeSlip,
  slipPayout,
  slipTotalOdds,
  type Bet,
  type Market,
  type OddsMap,
} from "../../api/pickem";
import { openSignIn, refreshBalance, useAuth } from "../../lib/auth";
import { MAX_STAKE, MIN_STAKE } from "./useGamePick";

const STORAGE_KEY = "nba-intel-pickem-slip";

export interface DraftSlipLeg {
  gameId: string;
  away: string;
  home: string;
  startUtc: string;
  market: Market;
  pick: string;
  odds: number;
  line: number | null;
}

export interface ResolvedSlipLeg extends DraftSlipLeg {
  liveOdds: number | null;
  liveLine: number | null;
  started: boolean;
}

export interface SlipSuccess {
  count: number;
  totalOdds: number;
  stake: number;
  payout: number;
}

function loadDraft(): DraftSlipLeg[] {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: DraftSlipLeg[] = [];
    for (const item of parsed) {
      if (
        !item ||
        typeof item.gameId !== "string" ||
        typeof item.away !== "string" ||
        typeof item.home !== "string" ||
        typeof item.startUtc !== "string" ||
        (item.market !== "ml" && item.market !== "spread") ||
        typeof item.pick !== "string" ||
        typeof item.odds !== "number" ||
        seen.has(item.gameId)
      ) {
        continue;
      }
      seen.add(item.gameId);
      out.push({
        gameId: item.gameId,
        away: item.away,
        home: item.home,
        startUtc: item.startUtc,
        market: item.market,
        pick: item.pick,
        odds: item.odds,
        line: typeof item.line === "number" ? item.line : null,
      });
      if (out.length >= MAX_SLIP_LEGS) break;
    }
    return out;
  } catch {
    return [];
  }
}

function saveDraft(legs: DraftSlipLeg[]): void {
  try {
    if (legs.length === 0) sessionStorage.removeItem(STORAGE_KEY);
    else sessionStorage.setItem(STORAGE_KEY, JSON.stringify(legs));
  } catch {
    // Ignore storage quota errors.
  }
}

/**
 * Manages the prediction slip draft (up to 20 games, 1 market per game: moneyline or handicap),
 * resolves live odds from Supabase, and routes 1-leg submissions to single picks and 2..20-leg
 * submissions to `place_slip`.
 */
export function useSlip({
  oddsMap,
  existingSingleGameIds,
  onPlaced,
  onPlacedSingle,
}: {
  oddsMap: OddsMap;
  existingSingleGameIds: Set<string>;
  onPlaced?: () => void;
  onPlacedSingle?: (gameId: string, market: Market, bet: Bet) => void;
}) {
  const { session, balance } = useAuth();
  const userId = session?.user.id ?? null;

  const [legs, setLegs] = useState<DraftSlipLeg[]>(() => loadDraft());
  const [stakeText, setStakeText] = useState("10");
  const [pending, setPending] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [limitNotice, setLimitNotice] = useState(false);
  const [lastSuccess, setLastSuccess] = useState<SlipSuccess | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    saveDraft(legs);
  }, [legs]);

  // Periodically refresh tip-off clock while there are draft legs so started games flag promptly.
  useEffect(() => {
    if (legs.length === 0) return;
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [legs.length]);

  const toggleLeg = useCallback((next: DraftSlipLeg) => {
    setErrorCode(null);
    setLastSuccess(null);
    setNow(Date.now());
    setLegs((prev) => {
      const idx = prev.findIndex((l) => l.gameId === next.gameId);
      if (idx >= 0) {
        const cur = prev[idx];
        // Clicking the exact same selection removes it; clicking another team or market on the
        // same game replaces it so each game always holds at most one market (ML or handicap).
        setLimitNotice(false);
        if (cur.market === next.market && cur.pick === next.pick) {
          return [...prev.slice(0, idx), ...prev.slice(idx + 1)];
        }
        const copy = [...prev];
        copy[idx] = next;
        return copy;
      }
      if (prev.length >= MAX_SLIP_LEGS) {
        setLimitNotice(true);
        return prev;
      }
      setLimitNotice(false);
      return [...prev, next];
    });
  }, []);

  const removeLeg = useCallback((gameId: string) => {
    setErrorCode(null);
    setLimitNotice(false);
    setLegs((prev) => prev.filter((l) => l.gameId !== gameId));
  }, []);

  const clear = useCallback(() => {
    setErrorCode(null);
    setLimitNotice(false);
    setLastSuccess(null);
    setLegs([]);
  }, []);

  const resolvedLegs: ResolvedSlipLeg[] = useMemo(
    () =>
      legs.map((leg) => {
        const g = oddsMap[leg.gameId];
        const isHome = leg.pick === leg.home;
        const liveOdds = g
          ? oddsFor(leg.market === "ml" ? g.homeProb : g.spreadHomeProb, isHome)
          : leg.odds;
        const liveLine =
          leg.market === "spread" ? (g ? lineFor(g.spreadHomeLine, isHome) : leg.line) : null;
        const tipMs = Date.parse(leg.startUtc);
        const started = (Number.isFinite(tipMs) && now >= tipMs) || Boolean(g?.winner);
        return {
          ...leg,
          liveOdds,
          liveLine,
          started,
        };
      }),
    [legs, oddsMap, now],
  );

  const legByGame = useMemo(() => {
    const map = new Map<string, ResolvedSlipLeg>();
    for (const l of resolvedLegs) map.set(l.gameId, l);
    return map;
  }, [resolvedLegs]);

  const allPriced = resolvedLegs.length > 0 && resolvedLegs.every((l) => l.liveOdds != null);
  const hasStartedLeg = resolvedLegs.some((l) => l.started);
  const totalOdds = useMemo(() => {
    if (!allPriced) return null;
    return slipTotalOdds(resolvedLegs.map((l) => ({ odds: l.liveOdds as number })));
  }, [allPriced, resolvedLegs]);

  const singleAlreadyPicked =
    resolvedLegs.length === 1 && existingSingleGameIds.has(resolvedLegs[0].gameId);

  const maxStake = Math.min(MAX_STAKE, balance ?? MAX_STAKE);
  const stake = Math.floor(Number(stakeText));
  const stakeValid = Number.isFinite(stake) && stake >= MIN_STAKE && stake <= maxStake;
  const potentialPayout = stakeValid && totalOdds != null ? slipPayout(stake, totalOdds) : null;

  const canSubmit =
    Boolean(userId) &&
    resolvedLegs.length >= 1 &&
    resolvedLegs.length <= MAX_SLIP_LEGS &&
    allPriced &&
    !hasStartedLeg &&
    !singleAlreadyPicked &&
    stakeValid &&
    !pending;

  const submit = useCallback(async (): Promise<boolean> => {
    if (!userId) {
      openSignIn();
      return false;
    }
    if (!canSubmit || totalOdds == null) return false;
    setErrorCode(null);
    setPending(true);
    try {
      const count = resolvedLegs.length;
      const payout = slipPayout(stake, totalOdds);
      if (count === 1) {
        const leg = resolvedLegs[0];
        const bet = await placeBet(userId, leg.gameId, leg.pick, stake, leg.market);
        onPlacedSingle?.(leg.gameId, leg.market, bet);
      } else {
        await placeSlip(
          stake,
          resolvedLegs.map((l) => ({ game_id: l.gameId, market: l.market, pick: l.pick })),
        );
      }
      setLegs([]);
      setLimitNotice(false);
      setLastSuccess({ count, totalOdds, stake, payout });
      refreshBalance();
      onPlaced?.();
      return true;
    } catch (err) {
      setErrorCode(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setPending(false);
    }
  }, [canSubmit, onPlaced, onPlacedSingle, resolvedLegs, stake, totalOdds, userId]);

  return {
    signedIn: Boolean(userId),
    balance,
    legs: resolvedLegs,
    legByGame,
    totalOdds,
    stakeText,
    setStakeText,
    stake,
    maxStake,
    stakeValid,
    potentialPayout,
    hasStartedLeg,
    allPriced,
    singleAlreadyPicked,
    limitNotice,
    pending,
    errorCode,
    lastSuccess,
    canSubmit,
    toggleLeg,
    removeLeg,
    clear,
    submit,
    dismissSuccess: () => setLastSuccess(null),
  };
}

export type SlipState = ReturnType<typeof useSlip>;
