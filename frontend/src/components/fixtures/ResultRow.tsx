import { RefreshCw } from "lucide-react";
import TeamLogo from "../TeamLogo";
import { Card, LiveScore } from "../common";
import { useLanguage } from "../../context/useLanguage";
import { LiveStatusLabel } from "../live/LiveStatusLabel";
import { fmtTipoffTR, isGameEligibleForRefresh } from "../game-results/utils";
import { FavoriteMark } from "./FavoriteMark";
import type { GameSide, GameView } from "./gameView";

export interface ResultRowProps {
  view: GameView;
  awayRecord?: string;
  homeRecord?: string;
  extra?: string;
  /** Renders as a standalone card when true; otherwise a compact list row. */
  asCard?: boolean;
  onOpen: () => void;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}

/** A game rendered either as a compact scoreboard list row (all phases) or as a card (live/final). */
export function ResultRow({
  view,
  awayRecord,
  homeRecord,
  extra,
  asCard = false,
  onOpen,
  onRefresh,
  isRefreshing = false,
}: ResultRowProps) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const final = view.phase === "final";
  const upcoming = view.phase === "upcoming";
  const canRefresh = upcoming && Boolean(onRefresh) && isGameEligibleForRefresh(view.game);
  const tipLabel = fmtTipoffTR(view.game.GAME_START_UTC, language) ?? (view.game.GAME_STATUS || (tr ? "Saat belli değil" : "Time not set"));

  if (asCard) {
    const cardLine = (s: GameSide, record: string | undefined) => {
      const muted = final && !s.won;
      return (
        <span className="flex items-center gap-2.5">
          <TeamLogo abbr={s.abbr} name={s.fullName} size={28} className="shrink-0" />
          <span className={`min-w-0 flex-1 truncate text-sm ${muted ? "font-medium text-text-secondary" : "font-semibold text-text-primary"}`}>
            {s.name} <FavoriteMark abbr={s.abbr} />
            {record && <span className="ml-1.5 text-xs font-normal tabular-nums text-text-secondary">({record})</span>}
          </span>
          <LiveScore value={s.score} className={`text-lg font-bold tabular-nums ${muted ? "text-text-secondary" : "text-text-primary"}`} />
        </span>
      );
    };

    return (
      <Card padding="none" className="flex flex-col">
        <button
          type="button"
          onClick={onOpen}
          className="flex flex-1 cursor-pointer flex-col gap-2.5 rounded-md p-3.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus"
        >
          <span className="flex items-baseline justify-between gap-2 text-xs text-text-secondary">
            <span className="shrink-0 font-semibold text-text-primary">
              {view.live ? <LiveStatusLabel status={view.live.status} compact /> : tr ? "Bitti" : "Final"}
            </span>
            <span className="truncate">{extra || view.game.ARENA}</span>
          </span>
          {cardLine(view.away, awayRecord)}
          {cardLine(view.home, homeRecord)}
        </button>
      </Card>
    );
  }

  const awayMuted = final && !view.away.won;
  const homeMuted = final && !view.home.won;

  const mobileLine = (s: GameSide, record: string | undefined, muted: boolean) => (
    <span className="flex items-center gap-2">
      <TeamLogo abbr={s.abbr} name={s.fullName} size={22} className="shrink-0" />
      <span className={`min-w-0 flex-1 truncate text-sm ${muted ? "font-medium text-text-secondary" : "font-semibold text-text-primary"}`}>
        {s.name} <FavoriteMark abbr={s.abbr} />
        {record && <span className="ml-1 text-xs font-normal tabular-nums text-text-muted">({record})</span>}
      </span>
      {!upcoming && (
        <LiveScore value={s.score} className={`w-9 shrink-0 text-right text-base font-bold tabular-nums ${muted ? "text-text-secondary" : "text-text-primary"}`} />
      )}
    </span>
  );

  return (
    <div className="flex items-center gap-2 border-b border-border-light py-2.5 transition-colors hover:border-card-border-hover">
      <button
        type="button"
        onClick={onOpen}
        className="flex min-w-0 flex-1 cursor-pointer flex-col gap-1.5 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus sm:flex-row sm:items-center sm:gap-3"
      >
        {/* Mobile stacked layout */}
        <span className="flex flex-col gap-1.5 sm:hidden">
          {mobileLine(view.away, awayRecord, awayMuted)}
          {mobileLine(view.home, homeRecord, homeMuted)}
          <span className="flex items-center gap-2 text-xs text-text-secondary">
            {view.live ? (
              <LiveStatusLabel status={view.live.status} compact />
            ) : upcoming ? (
              <span className="font-medium tabular-nums text-text-primary">{tipLabel}</span>
            ) : (
              <span>{tr ? "Bitti" : "Final"}</span>
            )}
            {(extra || view.game.ARENA) && <span className="truncate">{extra || view.game.ARENA}</span>}
          </span>
        </span>

        {/* Desktop horizontal scoreboard: status left, centered teams + adjacent scores, extra right */}
        <span className="hidden w-16 shrink-0 text-xs text-text-secondary sm:block">
          {view.live ? (
            <LiveStatusLabel status={view.live.status} compact />
          ) : upcoming ? (
            <span className="font-medium tabular-nums text-text-primary">{tipLabel}</span>
          ) : (
            <span>{tr ? "Bitti" : "Final"}</span>
          )}
        </span>

        <span className="hidden min-w-0 flex-1 items-center justify-center gap-2.5 sm:flex">
          <span className="flex min-w-0 flex-1 items-center justify-end gap-2">
            <span className={`truncate text-right text-sm ${awayMuted ? "font-medium text-text-secondary" : "font-semibold text-text-primary"}`}>
              {awayRecord && <span className="mr-1.5 text-xs font-normal tabular-nums text-text-muted">({awayRecord})</span>}
              <FavoriteMark abbr={view.away.abbr} /> {view.away.name}
            </span>
            <TeamLogo abbr={view.away.abbr} name={view.away.fullName} size={24} className="shrink-0" />
          </span>

          {upcoming ? (
            <span className="w-8 shrink-0 text-center text-xs font-medium text-text-muted">@</span>
          ) : (
            <span className="flex w-20 shrink-0 items-center justify-center gap-1.5 text-base font-bold tabular-nums">
              <LiveScore value={view.away.score} className={awayMuted ? "text-text-secondary" : "text-text-primary"} />
              <span className="text-xs font-normal text-text-muted">-</span>
              <LiveScore value={view.home.score} className={homeMuted ? "text-text-secondary" : "text-text-primary"} />
            </span>
          )}

          <span className="flex min-w-0 flex-1 items-center justify-start gap-2">
            <TeamLogo abbr={view.home.abbr} name={view.home.fullName} size={24} className="shrink-0" />
            <span className={`truncate text-sm ${homeMuted ? "font-medium text-text-secondary" : "font-semibold text-text-primary"}`}>
              {view.home.name} <FavoriteMark abbr={view.home.abbr} />
              {homeRecord && <span className="ml-1.5 text-xs font-normal tabular-nums text-text-muted">({homeRecord})</span>}
            </span>
          </span>
        </span>

        <span className="hidden w-32 shrink-0 truncate text-right text-xs text-text-muted md:block">
          {extra || view.game.ARENA}
        </span>
      </button>

      {canRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          disabled={isRefreshing}
          className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1 rounded px-2 text-xs font-semibold text-text-primary hover:bg-background-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:opacity-50 sm:h-8"
        >
          <RefreshCw size={14} strokeWidth={1.5} className={isRefreshing ? "animate-spin" : ""} aria-hidden="true" />
          {tr ? "Sonucu çek" : "Fetch"}
        </button>
      )}
    </div>
  );
}
