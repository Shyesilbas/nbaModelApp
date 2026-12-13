import { useMemo, useState } from "react";
import { ArrowRightLeft, ChevronRight } from "lucide-react";
import { TEAM_NAME_BY_ABBR, getTeamShortName, isKnownTeamAbbr } from "../../lib/nbaTeams";
import TeamLogo from "../TeamLogo";
import { fmtPct } from "./format";
import { Button, Badge } from "../common";
import { useLanguage } from "../../context/useLanguage";

/* ─────────── Types ─────────── */
export interface GameRow {
  GAME_ID: string;
  GAME_DATE: string | null;
  SEASON: string;
  TEAM_ABBREVIATION: string | null;
  MATCHUP: string | null;
  WL: string | null;
  SEASON_TYPE: string | null;
  DID_NOT_PLAY: boolean;
  HOME_TEAM_ABBREVIATION: string | null;
  HOME_TEAM_NAME: string | null;
  HOME_SCORE: number | null;
  AWAY_TEAM_ABBREVIATION: string | null;
  AWAY_TEAM_NAME: string | null;
  AWAY_SCORE: number | null;
  WINNER_TEAM_ABBREVIATION: string | null;
  IS_PLAYOFF: boolean;
  MIN?: number | null;
  PTS?: number | null;
  REB?: number | null;
  AST?: number | null;
  STL?: number | null;
  BLK?: number | null;
  TOV?: number | null;
  FGM?: number | null;
  FGA?: number | null;
  FG_PCT?: number | null;
  FG3M?: number | null;
  FG3A?: number | null;
  FG3_PCT?: number | null;
  FTM?: number | null;
  FTA?: number | null;
  FT_PCT?: number | null;
  PLUS_MINUS?: number | null;
}

/* ─────────── Sub-components ─────────── */

type RenderItem =
  | { type: "game"; data: GameRow }
  | {
    type: "trade";
    from: string;
    to: string;
    dateBefore: string | null;
    dateAfter: string | null;
  };

function ShotCell({
  made,
  att,
  pct,
}: {
  made?: number | null;
  att?: number | null;
  pct?: number | null;
}) {
  if (made == null || att == null) return <>—</>;
  return (
    <span title={fmtPct(pct)}>
      <span className="text-text-primary">{made}</span>/{att}
    </span>
  );
}

export function GameLogTable({
  games,
  currentTeam,
  onGameClick,
}: {
  games: GameRow[];
  currentTeam?: string | null;
  onGameClick?: (game: GameRow) => void;
}) {
  const { language, formatDate } = useLanguage();
  const tr = language === "tr";
  const fmtGameDate = (d: string | null) => (d ? formatDate(d) : "—");
  const [page, setPage] = useState(0);
  const PAGE_SIZE = 20;

  const renderItems = useMemo(() => {
    const items: RenderItem[] = [];
    // If the player was traded after his latest played game, show the trade banner at the top.
    if (currentTeam && games[0]?.TEAM_ABBREVIATION && currentTeam !== games[0].TEAM_ABBREVIATION) {
      items.push({
        type: "trade",
        from: games[0].TEAM_ABBREVIATION,
        to: currentTeam,
        dateBefore: games[0].GAME_DATE,
        dateAfter: null,
      });
    }
    for (let i = 0; i < games.length; i++) {
      const g = games[i];
      items.push({ type: "game", data: g });

      const nextGame = games[i + 1];
      if (
        nextGame &&
        g.TEAM_ABBREVIATION &&
        nextGame.TEAM_ABBREVIATION &&
        g.TEAM_ABBREVIATION !== nextGame.TEAM_ABBREVIATION
      ) {
        items.push({
          type: "trade",
          from: nextGame.TEAM_ABBREVIATION,
          to: g.TEAM_ABBREVIATION,
          dateBefore: nextGame.GAME_DATE,
          dateAfter: g.GAME_DATE,
        });
      }
    }
    return items;
  }, [games, currentTeam]);

  const totalPages = Math.ceil(renderItems.length / PAGE_SIZE);
  const visible = renderItems.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  const pmColor = (pm: number | null | undefined) => {
    if (pm == null) return "text-text-muted";
    if (pm > 0) return "text-status-success-text font-semibold";
    if (pm < 0) return "text-status-error-text font-semibold";
    return "text-text-secondary";
  };

  return (
    <div className="space-y-3">
      {/* Phone layout: one card per game so every stat fits without sideways scrolling. */}
      <ul className="divide-y divide-border-light overflow-hidden rounded border border-border-light bg-background-primary shadow-sm sm:hidden">
        {visible.map((item, idx) => {
          if (item.type === "trade") {
            return (
              <li key={`m-trade-${idx}`} className="flex items-center gap-2 bg-background-tertiary px-4 py-2 text-xs text-text-secondary">
                <ArrowRightLeft size={14} strokeWidth={1.5} aria-hidden="true" />
                <TeamLogo abbr={item.from} name={item.from} size={16} />
                <span>{item.from}</span>
                <span aria-hidden="true">→</span>
                <TeamLogo abbr={item.to} name={item.to} size={16} />
                <span className="font-semibold text-text-primary">{item.to}</span>
              </li>
            );
          }
          const g = item.data;
          const away = !g.MATCHUP?.includes("vs.");
          const oppAbbr = away ? g.HOME_TEAM_ABBREVIATION : g.AWAY_TEAM_ABBREVIATION;
          const ownScore = away ? g.AWAY_SCORE : g.HOME_SCORE;
          const oppScore = away ? g.HOME_SCORE : g.AWAY_SCORE;
          const score = ownScore != null && oppScore != null ? `${ownScore} – ${oppScore}` : "—";
          const clickable = !!onGameClick && !!g.GAME_ID;
          const cell = (label: string, value: React.ReactNode, strong = false) => (
            <div className="min-w-0">
              <p className="text-xs text-text-muted">{label}</p>
              <p className={`text-sm tabular-nums ${strong ? "font-semibold text-text-primary" : "text-text-secondary"}`}>{value}</p>
            </div>
          );
          return (
            <li key={`m-${g.GAME_ID}-${idx}`}>
              <button
                type="button"
                disabled={!clickable}
                onClick={clickable ? () => onGameClick!(g) : undefined}
                className={`block w-full px-4 py-3 text-left transition-colors ${g.DID_NOT_PLAY ? "opacity-60" : ""} ${clickable ? "cursor-pointer hover:bg-background-tertiary" : ""}`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="text-xs text-text-muted">{away ? "@" : "vs"}</span>
                    {oppAbbr && <TeamLogo abbr={oppAbbr} name={oppAbbr} size={20} />}
                    <span className="truncate text-sm font-medium text-text-primary">
                      {oppAbbr && isKnownTeamAbbr(oppAbbr) ? getTeamShortName(oppAbbr, TEAM_NAME_BY_ABBR[oppAbbr]) : (oppAbbr ?? g.MATCHUP ?? "—")}
                    </span>
                  </div>
                  <span className="shrink-0 text-xs tabular-nums text-text-secondary">{fmtGameDate(g.GAME_DATE)}</span>
                </div>
                {g.DID_NOT_PLAY ? (
                  <p className="mt-2 text-xs text-text-muted">{tr ? "Oynamadı" : "Did Not Play"}</p>
                ) : (
                  <>
                    <p className="mt-1 text-xs tabular-nums">
                      <span className={`mr-1.5 font-semibold ${g.WL === "W" ? "text-status-success-text" : g.WL === "L" ? "text-status-error-text" : "text-text-muted"}`}>
                        {g.WL === "W" ? (tr ? "G" : "W") : g.WL === "L" ? (tr ? "M" : "L") : "-"}
                      </span>
                      <span className="text-text-secondary">{score}</span>
                    </p>
                    <div className="mt-2 grid grid-cols-5 gap-x-2 gap-y-2">
                      {cell("PTS", g.PTS ?? "—", true)}
                      {cell("REB", g.REB ?? "—", true)}
                      {cell("AST", g.AST ?? "—", true)}
                      {cell("MIN", g.MIN != null ? Math.round(g.MIN) : "—")}
                      {cell("+/-", g.PLUS_MINUS != null ? `${g.PLUS_MINUS > 0 ? "+" : ""}${g.PLUS_MINUS}` : "—")}
                      {cell("STL", g.STL ?? "—")}
                      {cell("BLK", g.BLK ?? "—")}
                      {cell("TOV", g.TOV ?? "—")}
                      {cell("FG", <ShotCell made={g.FGM} att={g.FGA} pct={g.FG_PCT} />)}
                      {cell("3P", <ShotCell made={g.FG3M} att={g.FG3A} pct={g.FG3_PCT} />)}
                    </div>
                  </>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="hidden overflow-x-auto rounded border border-border-light bg-background-primary shadow-sm sm:block">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-border bg-background-secondary text-xs font-medium text-text-secondary">
              <th className="sticky left-0 w-32 bg-background-secondary px-3 py-2.5 text-left">
                {tr ? "Tarih" : "Date"}
              </th>
              <th className="px-2 py-2.5 text-left">{tr ? "Rakip" : "Opponent"}</th>
              <th className="px-2 py-2.5 text-right">{tr ? "Sonuç" : "Result"}</th>
              <th className="px-2 py-2.5 text-right">MIN</th>
              <th className="px-2 py-2.5 text-right text-text-primary">PTS</th>
              <th className="px-2 py-2.5 text-right text-text-primary">REB</th>
              <th className="px-2 py-2.5 text-right text-text-primary">AST</th>
              <th className="px-2 py-2.5 text-right font-normal text-text-muted">STL</th>
              <th className="px-2 py-2.5 text-right font-normal text-text-muted">BLK</th>
              <th className="px-2 py-2.5 text-right font-normal text-text-muted">TOV</th>
              <th className="px-2 py-2.5 text-right font-normal text-text-muted">FG</th>
              <th className="px-2 py-2.5 text-right font-normal text-text-muted">3P</th>
              <th className="px-2 py-2.5 text-right font-normal text-text-muted">FT</th>
              <th className="px-2 py-2.5 text-right">+/-</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border-light">
            {visible.map((item, idx) => {
              if (item.type === "trade") {
                return (
                  <tr
                    key={`trade-${idx}`}
                    className="bg-background-tertiary border-y border-border-light"
                  >
                    <td colSpan={15} className="px-3 py-2.5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <Badge variant="neutral" size="sm">
                            <ArrowRightLeft size={14} strokeWidth={1.5} className="mr-1 inline-block" />
                            {tr ? "Takas / Transfer" : "Trade / Move"}
                          </Badge>
                          <div className="flex items-center gap-2 font-medium text-text-primary text-xs">
                            <TeamLogo abbr={item.from} name="" size={18} />
                            <span className="text-text-secondary">{item.from}</span>
                            <ArrowRightLeft size={14} strokeWidth={1.5} className="text-text-muted mx-0.5" />
                            <TeamLogo abbr={item.to} name="" size={18} />
                            <span className="text-text-primary font-semibold">{item.to}</span>
                          </div>
                        </div>
                        <p className="text-xs text-text-muted tabular-nums">
                          {tr ? "Geçiş:" : "Move:"} {fmtGameDate(item.dateBefore)} → {fmtGameDate(item.dateAfter)}
                        </p>
                      </div>
                    </td>
                  </tr>
                );
              }

              const g = item.data;
              const isDnp = g.DID_NOT_PLAY;
              const away = !g.MATCHUP?.includes("vs.");
              const oppAbbr = away ? g.HOME_TEAM_ABBREVIATION : g.AWAY_TEAM_ABBREVIATION;
              const ownScore = away ? g.AWAY_SCORE : g.HOME_SCORE;
              const oppScore = away ? g.HOME_SCORE : g.AWAY_SCORE;
              const score = ownScore != null && oppScore != null ? `${ownScore} – ${oppScore}` : "—";
              const clickable = !!onGameClick && !!g.GAME_ID;

              return (
                <tr
                  key={`${g.GAME_ID}-${idx}`}
                  onClick={clickable ? () => onGameClick!(g) : undefined}
                  onKeyDown={
                    clickable
                      ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onGameClick!(g);
                        }
                      }
                      : undefined
                  }
                  tabIndex={clickable ? 0 : undefined}
                  aria-label={clickable ? `${g.MATCHUP ?? ""} ${fmtGameDate(g.GAME_DATE)} - ${tr ? "kutu skoru" : "box score"}` : undefined}
                  className={`transition-colors duration-150 ${isDnp
                    ? "opacity-60"
                    : "hover:bg-background-tertiary"
                    } ${clickable ? "group cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-border-focus" : ""}`}
                >
                  <td className="sticky left-0 bg-background-primary px-3 py-3 group-hover:bg-background-tertiary transition-colors">
                    <p className="text-xs font-medium text-text-primary tabular-nums whitespace-nowrap">
                      {fmtGameDate(g.GAME_DATE)}
                    </p>
                    {(g.SEASON_TYPE === "Pre Season" || g.IS_PLAYOFF) && (
                      <p className="text-xs text-text-muted">{g.IS_PLAYOFF ? "Playoff" : (tr ? "Hazırlık" : "Preseason")}</p>
                    )}
                  </td>
                  <td className="px-2 py-3">
                    <div className="flex items-center gap-2">
                      <span className="w-5 text-xs text-text-muted">{away ? "@" : "vs"}</span>
                      {oppAbbr && <TeamLogo abbr={oppAbbr} name="" size={20} />}
                      <span className="whitespace-nowrap text-sm font-medium text-text-primary">
                        {oppAbbr && isKnownTeamAbbr(oppAbbr) ? TEAM_NAME_BY_ABBR[oppAbbr] : (oppAbbr ?? g.MATCHUP ?? "—")}
                      </span>
                    </div>
                  </td>
                  {isDnp ? (
                    <td colSpan={12} className="px-2 py-3 text-xs text-text-muted">
                      {tr ? "Oynamadı" : "Did Not Play"}
                    </td>
                  ) : (
                    <>
                      <td className="whitespace-nowrap px-2 py-3 text-right tabular-nums">
                        <span className={`mr-1.5 font-semibold ${g.WL === "W" ? "text-status-success-text" : g.WL === "L" ? "text-status-error-text" : "text-text-muted"}`}>
                          {g.WL === "W" ? (tr ? "G" : "W") : g.WL === "L" ? (tr ? "M" : "L") : "-"}
                        </span>
                        <span className="text-text-secondary">{score}</span>
                      </td>
                      <td className="px-2 py-3 text-right text-text-secondary tabular-nums">
                        {g.MIN != null ? Math.round(g.MIN) : "—"}
                      </td>
                      <td className="px-2 py-3 text-right text-base font-semibold text-text-primary tabular-nums">
                        {g.PTS ?? "—"}
                      </td>
                      <td className="px-2 py-3 text-right text-base font-semibold text-text-primary tabular-nums">
                        {g.REB ?? "—"}
                      </td>
                      <td className="px-2 py-3 text-right text-base font-semibold text-text-primary tabular-nums">
                        {g.AST ?? "—"}
                      </td>
                      <td className="px-2 py-3 text-right text-text-muted tabular-nums">{g.STL ?? "—"}</td>
                      <td className="px-2 py-3 text-right text-text-muted tabular-nums">{g.BLK ?? "—"}</td>
                      <td className="px-2 py-3 text-right text-text-muted tabular-nums">{g.TOV ?? "—"}</td>
                      <td className="px-2 py-3 text-right text-text-muted tabular-nums">
                        <ShotCell made={g.FGM} att={g.FGA} pct={g.FG_PCT} />
                      </td>
                      <td className="px-2 py-3 text-right text-text-muted tabular-nums">
                        <ShotCell made={g.FG3M} att={g.FG3A} pct={g.FG3_PCT} />
                      </td>
                      <td className="px-2 py-3 text-right text-text-muted tabular-nums">
                        <ShotCell made={g.FTM} att={g.FTA} pct={g.FT_PCT} />
                      </td>
                      <td className={`px-2 py-3 text-right tabular-nums ${pmColor(g.PLUS_MINUS)}`}>
                        {g.PLUS_MINUS != null ? `${g.PLUS_MINUS > 0 ? "+" : ""}${g.PLUS_MINUS}` : "—"}
                      </td>
                    </>
                  )}
                  <td className="pr-3 text-right">
                    {clickable && (
                      <ChevronRight
                        size={16}
                        strokeWidth={1.5}
                        className="inline text-text-muted transition-colors group-hover:text-text-primary"
                        aria-hidden="true"
                      />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-between pt-1">
          <p className="text-xs font-normal text-text-secondary tabular-nums">
            {page * PAGE_SIZE + 1}–{Math.min((page + 1) * PAGE_SIZE, games.length)} / {games.length} {tr ? "maç" : "games"}
          </p>
          <div className="flex gap-1.5">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0}
            >
              {tr ? "Önceki" : "Previous"}
            </Button>
            {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
              const pg = Math.max(0, Math.min(page - 2, totalPages - 5)) + i;
              return (
                <button
                  key={pg}
                  type="button"
                  onClick={() => setPage(pg)}
                  className={`h-8 w-8 rounded text-xs font-medium tabular-nums transition-colors cursor-pointer ${pg === page
                    ? "border border-accent-blue bg-accent-blue-50 text-accent-blue-800"
                    : "border border-border bg-background-primary text-text-secondary hover:bg-background-tertiary hover:text-text-primary"
                    }`}
                >
                  {pg + 1}
                </button>
              );
            })}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              disabled={page >= totalPages - 1}
            >
              {tr ? "Sonraki" : "Next"}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
