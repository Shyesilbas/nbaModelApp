import { useEffect, useMemo, useState } from "react";
import { Check, ChevronRight, Search } from "lucide-react";
import { Card, Input, Skeleton } from "../common";
import TeamLogo from "../TeamLogo";
import { loadArchivedGameIndex } from "../../lib/archiveData";
import { CURRENT_SEASON } from "../../lib/constants";
import { getTeamShortName, TEAM_NAME_BY_ABBR } from "../../lib/nbaTeams";
import type { GameFeedRow } from "../../types/gameFeed";
import { usePicks, type PicksState } from "./usePicks";
import { useSlip, type DraftSlipLeg, type SlipState } from "./useSlip";
import { SlipBox } from "./SlipBox";
import { fmtLine, lineFor, oddsFor, type Bet, type Market } from "../../api/pickem";
import { TR_TZ, usDate } from "../../lib/dates";

const isOver = (g: GameFeedRow) => Boolean(g.WINNER_TEAM_ABBREVIATION) || /final/i.test(g.GAME_STATUS ?? "");

/**
 * Today's and tomorrow's games with the model's odds in a compact 3-column card grid.
 * Tapping Winner or Handicap odds adds or replaces that game's selection in the floating slip
 * (at most one market per game, up to 20 games per slip).
 */
export function OpenGamesCard({
  tr,
  onOpenGame,
  onPlaced,
  onOpenMine,
}: {
  tr: boolean;
  onOpenGame?: (gameId: string) => void;
  onPlaced?: () => void;
  onOpenMine?: () => void;
}) {
  const [loaded, setLoaded] = useState<{ rows: GameFeedRow[]; at: number } | null>(null);
  const [query, setQuery] = useState("");
  const [placedSingles, setPlacedSingles] = useState<{ ml: Record<string, Bet>; spread: Record<string, Bet> }>({
    ml: {},
    spread: {},
  });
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
    const from = usDate(0);
    const to = usDate(1);
    const now = loaded?.at ?? 0;
    return (games ?? [])
      .filter((g) => g.GAME_DATE && g.GAME_DATE.slice(0, 10) >= from && g.GAME_DATE.slice(0, 10) <= to && !isOver(g))
      .filter((g) => !g.GAME_START_UTC || new Date(g.GAME_START_UTC).getTime() > now)
      .sort((a, b) => (a.GAME_START_UTC ?? "").localeCompare(b.GAME_START_UTC ?? ""));
  }, [games, loaded?.at]);

  const picks = usePicks(open.map((g) => g.GAME_ID));

  const existingSingleGameIds = useMemo(() => {
    const ids = new Set<string>();
    for (const id of Object.keys(picks.bets)) ids.add(id);
    for (const id of Object.keys(picks.spreads)) ids.add(id);
    for (const id of Object.keys(placedSingles.ml)) ids.add(id);
    for (const id of Object.keys(placedSingles.spread)) ids.add(id);
    return ids;
  }, [picks.bets, picks.spreads, placedSingles]);

  const slip = useSlip({
    oddsMap: picks.odds,
    existingSingleGameIds,
    onPlaced,
    onPlacedSingle: (gameId, market, bet) => {
      setPlacedSingles((prev) => ({ ...prev, [market]: { ...prev[market], [gameId]: bet } }));
    },
  });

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
      ? new Intl.DateTimeFormat(locale, { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: TR_TZ }).format(
          new Date(utc),
        )
      : "";
  const fmtOdds = (o: number | null) =>
    o == null ? "-" : `${o.toLocaleString(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}x`;

  if (games && open.length === 0) {
    return (
      <>
        <Card padding="md">
          <p className="text-center text-sm text-text-secondary">
            {tr ? "Şu an tahmine açık maç yok." : "No games open for picks right now."}
          </p>
        </Card>
        {slip.legs.length > 0 && <SlipBox slip={slip} tr={tr} onOpenMine={onOpenMine} />}
      </>
    );
  }

  if (!games) {
    return (
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-28 w-full rounded" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3 pb-16 lg:pb-14">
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
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((g) => (
            <OpenGameCard
              key={g.GAME_ID}
              game={g}
              picks={picks}
              placedSingles={placedSingles}
              slip={slip}
              tr={tr}
              when={when(g.GAME_START_UTC)}
              fmtOdds={fmtOdds}
              onOpenGame={onOpenGame}
            />
          ))}
        </div>
      )}

      <SlipBox slip={slip} tr={tr} onOpenMine={onOpenMine} />
    </div>
  );
}

/** One compact open game card: tap winner or handicap odds to add or replace this game in the slip. */
function OpenGameCard({
  game,
  picks,
  placedSingles,
  slip,
  tr,
  when,
  fmtOdds,
  onOpenGame,
}: {
  game: GameFeedRow;
  picks: PicksState;
  placedSingles: { ml: Record<string, Bet>; spread: Record<string, Bet> };
  slip: SlipState;
  tr: boolean;
  when: string;
  fmtOdds: (o: number | null) => string;
  onOpenGame?: (gameId: string) => void;
}) {
  const away = game.AWAY_TEAM_ABBREVIATION ?? "";
  const home = game.HOME_TEAM_ABBREVIATION ?? "";
  const g = picks.odds[game.GAME_ID];
  const mlBet = placedSingles.ml[game.GAME_ID] ?? picks.bets[game.GAME_ID];
  const spreadBet = placedSingles.spread[game.GAME_ID] ?? picks.spreads[game.GAME_ID];
  const selected = slip.legByGame.get(game.GAME_ID);

  const pickOption = (market: Market, abbr: string, odds: number | null, line: number | null) => {
    if (odds == null || !game.GAME_START_UTC) return;
    const leg: DraftSlipLeg = {
      gameId: game.GAME_ID,
      away,
      home,
      startUtc: game.GAME_START_UTC,
      market,
      pick: abbr,
      odds,
      line,
    };
    slip.toggleLeg(leg);
  };

  const teamRow = (abbr: string) => {
    const isHome = abbr === home;
    const mlOdds = oddsFor(g?.homeProb, isHome);
    const spOdds = oddsFor(g?.spreadHomeProb, isHome);
    const spLine = lineFor(g?.spreadHomeLine, isHome);

    const mlActive = selected?.market === "ml" && selected.pick === abbr;
    const spActive = selected?.market === "spread" && selected.pick === abbr;
    const mlMine = mlBet?.pick === abbr;
    const spMine = spreadBet?.pick === abbr;
    const displayLine = spMine && spreadBet?.line != null && !spActive ? spreadBet.line : spLine;

    return (
      <div className="flex items-center gap-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <TeamLogo abbr={abbr} name={abbr} size={20} className="shrink-0" />
          <span className="min-w-0 truncate text-sm font-medium text-text-primary">{getTeamShortName(abbr, abbr)}</span>
        </div>

        <button
          type="button"
          disabled={mlOdds == null}
          aria-pressed={mlActive}
          aria-label={`${tr ? "Kazanan" : "Winner"} ${abbr}`}
          onClick={() => pickOption("ml", abbr, mlOdds, null)}
          className={`flex h-9 w-16 shrink-0 items-center justify-center gap-1 rounded-sm border px-1.5 text-sm font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:cursor-default ${
            mlActive
              ? "border-accent-blue bg-accent-blue-50 text-accent-blue-800"
              : mlOdds != null
                ? "border-border-light text-text-primary hover:border-border"
                : "border-transparent text-text-tertiary"
          }`}
        >
          {mlMine && <Check size={12} strokeWidth={2} className="shrink-0 text-status-success-text" aria-label={tr ? "Tekli tahminin" : "Your single pick"} />}
          {fmtOdds(mlOdds)}
        </button>

        <button
          type="button"
          disabled={spOdds == null || spLine == null}
          aria-pressed={spActive}
          aria-label={`${tr ? "Handikap" : "Handicap"} ${abbr} ${displayLine == null ? "" : fmtLine(displayLine)}`}
          onClick={() => pickOption("spread", abbr, spOdds, spLine)}
          className={`flex h-9 w-28 shrink-0 items-center justify-between gap-1.5 rounded-sm border px-2 text-sm tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:cursor-default ${
            spActive
              ? "border-accent-blue bg-accent-blue-50 text-accent-blue-800"
              : spOdds != null && spLine != null
                ? "border-border-light text-text-primary hover:border-border"
                : "border-transparent text-text-tertiary"
          }`}
        >
          <span className={spActive ? "text-accent-blue-800" : "text-text-secondary"}>
            {displayLine == null ? "-" : fmtLine(displayLine)}
          </span>
          <span className="flex items-center gap-1 font-semibold">
            {spMine && <Check size={12} strokeWidth={2} className="shrink-0 text-status-success-text" aria-label={tr ? "Tekli tahminin" : "Your single pick"} />}
            {fmtOdds(spOdds)}
          </span>
        </button>
      </div>
    );
  };

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-border-light px-3 py-1.5 text-xs text-text-tertiary">
        <div className="flex items-center gap-1">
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
        <div className="flex items-center gap-1.5">
          <span className="w-16 text-center">{tr ? "Kazanan" : "Winner"}</span>
          <span className="w-28 text-center">{tr ? "Handikap" : "Handicap"}</span>
        </div>
      </div>

      <div className="space-y-1.5 px-3 py-2.5" role="group" aria-label={tr ? "Kazanan veya handikap seç" : "Pick winner or handicap"}>
        {teamRow(away)}
        {teamRow(home)}
      </div>
    </Card>
  );
}
