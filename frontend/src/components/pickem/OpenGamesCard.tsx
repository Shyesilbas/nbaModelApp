import { useEffect, useMemo, useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import { Card, Skeleton } from "../common";
import TeamLogo from "../TeamLogo";
import { loadArchivedGameIndex } from "../../lib/archiveData";
import { CURRENT_SEASON } from "../../lib/constants";
import { getTeamShortName } from "../../lib/nbaTeams";
import type { GameFeedRow } from "../../types/gameFeed";
import { usePicks, type PicksState } from "./usePicks";
import { useGamePick } from "./useGamePick";
import { PickPanel } from "./GamePickParts";
import { fmtLine } from "../../api/pickem";

/** YYYY-MM-DD of a US (Eastern) day, `offset` days from today: game dates are US dates. */
function usDay(offset: number): string {
  const us = new Date(new Date().toLocaleString("en-US", { timeZone: "America/New_York" }));
  us.setDate(us.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${us.getFullYear()}-${pad(us.getMonth() + 1)}-${pad(us.getDate())}`;
}

const isOver = (g: GameFeedRow) => Boolean(g.WINNER_TEAM_ABBREVIATION) || /final/i.test(g.GAME_STATUS ?? "");

/**
 * Today's and tomorrow's games with the model's odds, for everyone: a visitor sees what there is to
 * play before signing in. A row opens the game's "Tahmin" tab, where the pick is placed.
 */
export function OpenGamesCard({ tr, onOpenGame }: { tr: boolean; onOpenGame?: (gameId: string) => void }) {
  const [loaded, setLoaded] = useState<{ rows: GameFeedRow[]; at: number } | null>(null);
  const games = loaded?.rows ?? null;
  useEffect(() => {
    let cancelled = false;
    // Optional enrichment: if the game index fails, the card is simply left out.
    loadArchivedGameIndex(CURRENT_SEASON).then(
      (rows) => !cancelled && setLoaded({ rows, at: Date.now() }),
      () => !cancelled && setLoaded({ rows: [], at: Date.now() }),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const open = useMemo(() => {
    const from = usDay(0);
    const to = usDay(1);
    const now = loaded?.at ?? 0;
    return (games ?? [])
      .filter((g) => g.GAME_DATE && g.GAME_DATE.slice(0, 10) >= from && g.GAME_DATE.slice(0, 10) <= to && !isOver(g))
      .filter((g) => !g.GAME_START_UTC || new Date(g.GAME_START_UTC).getTime() > now)
      .sort((a, b) => (a.GAME_START_UTC ?? "").localeCompare(b.GAME_START_UTC ?? ""));
  }, [games, loaded?.at]);

  const picks = usePicks(open.map((g) => g.GAME_ID));
  const locale = tr ? "tr-TR" : "en-US";
  const when = (utc?: string | null) =>
    utc
      ? new Intl.DateTimeFormat(locale, { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Europe/Istanbul" }).format(
          new Date(utc),
        )
      : "";
  const fmtOdds = (o: number | null) =>
    o == null ? "-" : `${o.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`;

  if (games && open.length === 0) return null;

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="border-b border-border-light px-4 py-3">
        <h2 className="text-sm font-semibold text-text-primary">{tr ? "Açık maçlar" : "Open games"}</h2>
        <p className="mt-0.5 text-xs text-text-tertiary">
          {tr
            ? "Soldaki oran kazanana, sağdaki handikapa: çizgi modelin skor farkından gelir, seçtiğin takımın skoruna eklenir. Oranlar modelin şansından gelir. Dokun, coin seç, onayla."
            : "The left odds are for the winner, the right ones for the handicap: the line comes from the model's score margin and is added to your team's score. Odds come from the model's chances. Tap, pick coins, confirm."}
        </p>
      </div>
      {!games ? (
        <div className="space-y-2 p-4">
          <Skeleton className="h-10 w-full rounded" />
          <Skeleton className="h-10 w-full rounded" />
          <Skeleton className="h-10 w-full rounded" />
        </div>
      ) : (
        <ul className="divide-y divide-border-light">
          {open.map((g) => (
            <OpenGameRow key={g.GAME_ID} game={g} picks={picks} tr={tr} when={when(g.GAME_START_UTC)} fmtOdds={fmtOdds} onOpenGame={onOpenGame} />
          ))}
        </ul>
      )}
    </Card>
  );
}

/** One open game: tap a team to open the stake form right here; the arrow opens the game page. */
function OpenGameRow({
  game,
  picks,
  tr,
  when,
  fmtOdds,
  onOpenGame,
}: {
  game: GameFeedRow;
  picks: PicksState;
  tr: boolean;
  when: string;
  fmtOdds: (o: number | null) => string;
  onOpenGame?: (gameId: string) => void;
}) {
  const gp = useGamePick(game, null, picks);
  const sp = useGamePick(game, null, picks, "spread");
  const spreadButton = (abbr: string) => {
    const active = sp.chosen === abbr;
    const mine = sp.bet?.pick === abbr;
    const line = mine && sp.bet?.line != null ? sp.bet.line : sp.lineOf(abbr);
    const odds = mine ? (sp.bet?.odds ?? null) : sp.oddsOf(abbr);
    return (
      <button
        type="button"
        disabled={!sp.open || odds == null || sp.pending}
        aria-pressed={active}
        aria-label={`${tr ? "Handikap" : "Handicap"} ${abbr} ${line == null ? "" : fmtLine(line)}`}
        onClick={() => sp.choose(abbr)}
        className={`flex w-24 shrink-0 items-center justify-between gap-1.5 sm:w-28 sm:gap-2 rounded-sm border px-2 py-1.5 text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:cursor-default ${
          active || mine ? "border-accent-blue bg-accent-blue-50" : sp.open && odds != null ? "border-border-light hover:border-border" : "border-transparent"
        }`}
      >
        <span className="text-text-secondary">{line == null ? "-" : fmtLine(line)}</span>
        <span className="flex items-center gap-1 font-semibold text-text-primary">
          {mine && <Check size={14} strokeWidth={1.5} className="text-status-success-text" aria-label={tr ? "Tahminin" : "Your pick"} />}
          {fmtOdds(odds)}
        </span>
      </button>
    );
  };
  const team = (abbr: string) => {
    const active = gp.chosen === abbr;
    const mine = gp.bet?.pick === abbr;
    const odds = gp.oddsOf(abbr);
    return (
      <div className="flex min-w-0 items-center gap-1.5">
      <button
        type="button"
        disabled={!gp.open || odds == null || gp.pending}
        aria-pressed={active}
        onClick={() => gp.choose(abbr)}
        className={`flex min-w-0 flex-1 items-center gap-2 rounded-sm border px-2 py-1.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:cursor-default ${
          active || mine ? "border-accent-blue bg-accent-blue-50" : gp.open && odds != null ? "border-transparent hover:border-border" : "border-transparent"
        }`}
      >
        <TeamLogo abbr={abbr} name={abbr} size={22} className="shrink-0" />
        <span className="truncate text-sm font-medium text-text-primary">{getTeamShortName(abbr, abbr)}</span>
        {mine && <Check size={14} strokeWidth={1.5} className="shrink-0 text-status-success-text" aria-label={tr ? "Tahminin" : "Your pick"} />}
        <span className="ml-auto shrink-0 pl-2 text-sm font-semibold tabular-nums text-text-primary">{fmtOdds(odds)}</span>
      </button>
      {spreadButton(abbr)}
      </div>
    );
  };
  const hasPanel = Boolean(gp.bet || gp.chosen || gp.errorCode);
  const hasSpreadPanel = Boolean(sp.bet || sp.chosen || sp.errorCode);
  return (
    <li className="px-4 py-3">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-4">
        <div className="flex items-center gap-3 md:w-96 md:shrink-0">
          <span className="hidden w-20 shrink-0 text-xs tabular-nums text-text-tertiary sm:block">{when}</span>
          <div className="flex min-w-0 flex-1 flex-col gap-1" role="group" aria-label={tr ? "Kazananı seç" : "Pick the winner"}>
            <span className="text-xs tabular-nums text-text-tertiary sm:hidden">{when}</span>
            {team(gp.away)}
            {team(gp.home)}
          </div>
          <button
            type="button"
            onClick={() => onOpenGame?.(game.GAME_ID)}
            aria-label={tr ? "Maç sayfasını aç" : "Open the game page"}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-sm text-text-muted transition-colors hover:bg-background-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus md:hidden"
          >
            <ChevronRight size={16} strokeWidth={1.5} />
          </button>
        </div>
        {(hasPanel || hasSpreadPanel) && (
          <div className="min-w-0 flex-1 space-y-3 border-t border-border-light pt-3 md:border-l md:border-t-0 md:pl-4 md:pt-0">
            {hasPanel && <PickPanel gp={gp} showSplit={false} inline />}
            {hasSpreadPanel && <PickPanel gp={sp} showSplit={false} inline />}
          </div>
        )}
        <button
          type="button"
          onClick={() => onOpenGame?.(game.GAME_ID)}
          aria-label={tr ? "Maç sayfasını aç" : "Open the game page"}
          className="ml-auto hidden h-10 w-10 shrink-0 items-center justify-center rounded-sm text-text-muted transition-colors hover:bg-background-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus md:flex"
        >
          <ChevronRight size={16} strokeWidth={1.5} />
        </button>
      </div>
    </li>
  );
}
