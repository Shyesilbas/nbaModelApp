import { useEffect, useMemo, useState } from "react";
import { Check, ChevronRight, Search } from "lucide-react";
import { Card, Input, Skeleton } from "../common";
import TeamLogo from "../TeamLogo";
import { loadArchivedGameIndex } from "../../lib/archiveData";
import { CURRENT_SEASON } from "../../lib/constants";
import { getTeamShortName, TEAM_NAME_BY_ABBR } from "../../lib/nbaTeams";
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
 * Today's and tomorrow's games with the model's odds, arranged in a compact 2-column card grid.
 */
export function OpenGamesCard({ tr, onOpenGame }: { tr: boolean; onOpenGame?: (gameId: string) => void }) {
  const [loaded, setLoaded] = useState<{ rows: GameFeedRow[]; at: number } | null>(null);
  const [query, setQuery] = useState("");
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
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return open;
    return open.filter((g) => {
      const away = g.AWAY_TEAM_ABBREVIATION ?? "";
      const home = g.HOME_TEAM_ABBREVIATION ?? "";
      const hay = [
        away,
        home,
        getTeamShortName(away, away),
        getTeamShortName(home, home),
        TEAM_NAME_BY_ABBR[away as keyof typeof TEAM_NAME_BY_ABBR] ?? "",
        TEAM_NAME_BY_ABBR[home as keyof typeof TEAM_NAME_BY_ABBR] ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [open, query]);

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

  if (!games) {
    return (
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-32 w-full rounded" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="max-w-sm">
        <Input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tr ? "Maç veya takım ara (örn. GSW, Lakers)" : "Search game or team (e.g. GSW, Lakers)"}
          aria-label={tr ? "Maç veya takım ara" : "Search game or team"}
          leftIcon={<Search size={16} strokeWidth={1.5} />}
          className="h-9"
        />
      </div>

      {filtered.length === 0 ? (
        <Card padding="md">
          <p className="text-center text-sm text-text-secondary">
            {tr ? "Bu aramaya uyan açık maç yok." : "No open games match this search."}
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-start">
          {filtered.map((g) => (
            <OpenGameCard
              key={g.GAME_ID}
              game={g}
              picks={picks}
              tr={tr}
              when={when(g.GAME_START_UTC)}
              fmtOdds={fmtOdds}
              onOpenGame={onOpenGame}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/** One open game card: tap winner or handicap odds to stake inline; chevron opens the game detail. */
function OpenGameCard({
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
        className={`flex w-28 shrink-0 items-center justify-between gap-2 rounded-sm border px-2.5 py-1.5 text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:cursor-default ${
          active || mine
            ? "border-accent-blue bg-accent-blue-50"
            : sp.open && odds != null
              ? "border-border-light hover:border-border"
              : "border-transparent"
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

  const teamRow = (abbr: string) => {
    const active = gp.chosen === abbr;
    const mine = gp.bet?.pick === abbr;
    const odds = gp.oddsOf(abbr);
    return (
      <div className="flex items-center gap-2">
        <div className="flex min-w-0 flex-1 items-center gap-2.5 pl-1">
          <TeamLogo abbr={abbr} name={abbr} size={22} className="shrink-0" />
          <span className="min-w-0 truncate text-sm font-medium text-text-primary">{getTeamShortName(abbr, abbr)}</span>
        </div>
        <button
          type="button"
          disabled={!gp.open || odds == null || gp.pending}
          aria-pressed={active}
          aria-label={`${tr ? "Kazanan" : "Winner"} ${abbr}`}
          onClick={() => gp.choose(abbr)}
          className={`flex w-20 shrink-0 items-center justify-center gap-1 rounded-sm border px-2 py-1.5 text-sm font-semibold tabular-nums text-text-primary transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:cursor-default ${
            active || mine
              ? "border-accent-blue bg-accent-blue-50"
              : gp.open && odds != null
                ? "border-border-light hover:border-border"
                : "border-transparent"
          }`}
        >
          {mine && <Check size={14} strokeWidth={1.5} className="shrink-0 text-status-success-text" aria-label={tr ? "Tahminin" : "Your pick"} />}
          {fmtOdds(odds)}
        </button>
        {spreadButton(abbr)}
      </div>
    );
  };

  const hasPanel = Boolean(gp.bet || gp.chosen || gp.errorCode);
  const hasSpreadPanel = Boolean(sp.bet || sp.chosen || sp.errorCode);

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-border-light px-3 py-2 text-xs text-text-tertiary">
        <div className="flex items-center gap-1.5 pl-1">
          <span className="tabular-nums">{when}</span>
          {onOpenGame && (
            <button
              type="button"
              onClick={() => onOpenGame(game.GAME_ID)}
              aria-label={tr ? "Maç sayfasını aç" : "Open the game page"}
              className="flex h-6 w-6 items-center justify-center rounded-sm text-text-muted transition-colors hover:bg-background-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
            >
              <ChevronRight size={14} strokeWidth={1.5} />
            </button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="w-20 text-center">{tr ? "Kazanan" : "Winner"}</span>
          <span className="w-28 text-center">{tr ? "Handikap" : "Handicap"}</span>
        </div>
      </div>

      <div className="space-y-1.5 p-3" role="group" aria-label={tr ? "Kazanan veya handikap seç" : "Pick winner or handicap"}>
        {teamRow(gp.away)}
        {teamRow(gp.home)}
      </div>

      {(hasPanel || hasSpreadPanel) && (
        <div className="space-y-2.5 border-t border-border-light px-3.5 py-2.5">
          {hasPanel && <PickPanel gp={gp} showSplit={false} inline />}
          {hasSpreadPanel && <PickPanel gp={sp} showSplit={false} inline />}
        </div>
      )}
    </Card>
  );
}
