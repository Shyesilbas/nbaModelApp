import { useEffect, useMemo, useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import { Card, Skeleton } from "../common";
import TeamLogo from "../TeamLogo";
import { loadArchivedGameIndex } from "../../lib/archiveData";
import { CURRENT_SEASON } from "../../lib/constants";
import { getTeamShortName } from "../../lib/nbaTeams";
import { oddsFor } from "../../api/pickem";
import type { GameFeedRow } from "../../types/gameFeed";
import { usePicks } from "./usePicks";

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
          {tr ? "Oran, modelin o takıma verdiği şanstan gelir. Tahmin için maça dokun." : "Odds come from the model's chance for each team. Tap a game to pick."}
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
          {open.map((g) => {
            const home = g.HOME_TEAM_ABBREVIATION || "";
            const away = g.AWAY_TEAM_ABBREVIATION || "";
            const prob = picks.odds[g.GAME_ID]?.homeProb ?? null;
            const mine = picks.bets[g.GAME_ID]?.pick;
            const team = (abbr: string, isHome: boolean) => (
              <span className="flex min-w-0 items-center gap-2">
                <TeamLogo abbr={abbr} name={abbr} size={22} className="shrink-0" />
                <span className="truncate text-sm font-medium text-text-primary">{getTeamShortName(abbr, abbr)}</span>
                {mine === abbr && <Check size={14} strokeWidth={1.5} className="shrink-0 text-status-success-text" aria-label={tr ? "Tahminin" : "Your pick"} />}
                <span className="ml-auto shrink-0 pl-2 text-sm font-semibold tabular-nums text-text-primary">{fmtOdds(oddsFor(prob, isHome))}</span>
              </span>
            );
            return (
              <li key={g.GAME_ID}>
                <button
                  type="button"
                  onClick={() => onOpenGame?.(g.GAME_ID)}
                  className="flex w-full items-center gap-4 px-4 py-3 text-left transition-colors hover:bg-background-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus"
                >
                  <span className="w-20 shrink-0 text-xs tabular-nums text-text-tertiary">{when(g.GAME_START_UTC)}</span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                    {team(away, false)}
                    {team(home, true)}
                  </span>
                  <ChevronRight size={16} strokeWidth={1.5} className="shrink-0 text-text-muted" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
