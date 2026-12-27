import { RefreshCw } from "lucide-react";
import TeamLogo from "../TeamLogo";
import { Card } from "../common";
import { useLanguage } from "../../context/useLanguage";
import { fmtTipoffTR, isGameEligibleForRefresh } from "../game-results/utils";
import { FavoriteMark } from "./FavoriteMark";
import type { GameSide, GameView } from "./gameView";

/** A game that has not started: tip-off, both teams and records. */
export function UpcomingGameCard({
  view,
  awayRecord,
  homeRecord,
  extra,
  onOpen,
  onRefresh,
  isRefreshing,
}: {
  view: GameView;
  awayRecord?: string;
  homeRecord?: string;
  /** Playoff or cup context ("Maç 3"). */
  extra?: string;
  onOpen: () => void;
  onRefresh?: () => void;
  isRefreshing: boolean;
}) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const { game } = view;
  // Long past its tip-off without a result: offer to fetch it (local API only).
  const canRefresh = Boolean(onRefresh) && isGameEligibleForRefresh(game);

  const row = (s: GameSide, record: string | undefined) => (
    <span className="flex items-center gap-2.5">
      <TeamLogo abbr={s.abbr} name={s.fullName} size={28} className="shrink-0" />
      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-text-primary">
        {s.name} <FavoriteMark abbr={s.abbr} />
        {record && <span className="ml-1.5 text-xs font-normal tabular-nums text-text-secondary">({record})</span>}
      </span>
    </span>
  );

  return (
    <Card padding="none" className="flex flex-col">
      <button
        type="button"
        onClick={onOpen}
        className="flex flex-1 cursor-pointer flex-col gap-2.5 rounded-md p-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus"
      >
        <span className="flex items-baseline justify-between gap-2">
          <span className="shrink-0 text-xs font-semibold tabular-nums text-text-primary">
            {fmtTipoffTR(game.GAME_START_UTC, language) ?? (game.GAME_STATUS || (tr ? "Saat belli değil" : "Time not set"))}
          </span>
          <span className="truncate text-xs text-text-secondary">{extra || game.ARENA}</span>
        </span>
        {row(view.away, awayRecord)}
        {row(view.home, homeRecord)}
      </button>
      {canRefresh && (
        <div className="flex items-center justify-end border-t border-border-light px-3.5 py-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded text-xs font-semibold text-text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:opacity-50"
          >
            <RefreshCw size={14} strokeWidth={1.5} className={isRefreshing ? "animate-spin" : ""} aria-hidden="true" />
            {tr ? "Sonucu çek" : "Fetch result"}
          </button>
        </div>
      )}
    </Card>
  );
}
