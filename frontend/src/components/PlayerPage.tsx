import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  ArrowLeft,
  Calendar,
  ArrowRightLeft,
  ArrowLeftRight,
  X,
  User,
  ChevronRight,
  ChevronDown,
} from "lucide-react";
import { loadPrivateApi } from "../lib/dataCache";
import { CURRENT_SEASON } from "../lib/constants";
import { TEAM_NAME_BY_ABBR, getTeamShortName, isKnownTeamAbbr } from "../lib/nbaTeams";
import { updateUrlRoute, parseUrlRoute } from "../lib/router";
import PlayerPhoto from "./PlayerPhoto";
import TeamLogo from "./TeamLogo";
import PlayerHeroCard from "./player/PlayerHeroCard";
import PlayerGameCard from "./player/PlayerGameCard";
import { fmtPct, fmtStat } from "./player/format";
import { PlayerStatRanks } from "./ranks/PlayerStatRanks";
import { playerShareGroups } from "./ranks/statDefs";
import { loadPlayerRanks } from "../lib/leagueRanks";
import type { PlayerProfile, SeasonAverages } from "./player/types";
import { Card, Button, Badge, Input, Skeleton, EmptyState, InlineError, PageHeader, SegmentedControl, ShareButton, Tabs } from "./common";
import { useLanguage } from "../context/useLanguage";

/* ─────────── Types ─────────── */
interface GameRow {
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

function GameLogTable({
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

/* ─────────── Player Trend Radar & Sparkline ─────────── */
type TrendMetric = "PTS" | "REB" | "AST" | "MIN" | "PLUS_MINUS";

interface TrendRadarProps {
  games: GameRow[];
  seasonAvgs?: SeasonAverages | null;
  season: string;
}

function PlayerTrendRadar({ games, seasonAvgs, season }: TrendRadarProps) {
  const { language, formatDate } = useLanguage();
  const tr = language === "tr";
  const [metric, setMetric] = useState<TrendMetric>("PTS");
  const [activePoint, setActivePoint] = useState<number | null>(null);

  // Filter out DNP games and sort chronologically (oldest to newest for charting)
  const playedGamesChronological = useMemo(() => {
    return [...games]
      .filter((g) => !g.DID_NOT_PLAY && g.SEASON_TYPE !== "Pre Season" && (g[metric] != null || metric === "PLUS_MINUS"))
      .sort((a, b) => (a.GAME_DATE ?? "").localeCompare(b.GAME_DATE ?? ""));
  }, [games, metric]);

  const recent10 = useMemo(() => playedGamesChronological.slice(-10), [playedGamesChronological]);
  const recent5 = useMemo(() => playedGamesChronological.slice(-5), [playedGamesChronological]);

  if (recent5.length < 1) {
    return null; // No played game this season yet
  }

  // Calculate averages
  const calcAvg = (rows: GameRow[], m: TrendMetric): number => {
    const valid = rows.map((r) => Number(r[m] ?? 0)).filter((v) => !isNaN(v));
    if (valid.length === 0) return 0;
    return valid.reduce((acc, v) => acc + v, 0) / valid.length;
  };

  const l5Avg = calcAvg(recent5, metric);
  const l10Avg = calcAvg(recent10, metric);
  const seasonBenchmark = seasonAvgs ? Number(seasonAvgs[metric as keyof SeasonAverages] ?? 0) : l10Avg;
  const diffFromSeason = l5Avg - seasonBenchmark;

  // Chart scaling (0..100 normalized coordinates)
  const values = recent10.map((g) => Number(g[metric] ?? 0));
  const rawMax = Math.max(...values, seasonBenchmark, 1);
  const rawMin = Math.min(...values, 0);
  const pad = Math.max((rawMax - rawMin) * 0.1, 0.5);
  const minVal = rawMin === 0 ? 0 : rawMin - pad;
  const maxVal = rawMax + pad;
  const range = maxVal - minVal || 1;

  const points = recent10.map((g, idx) => {
    const xPct = recent10.length > 1 ? (idx / (recent10.length - 1)) * 100 : 50;
    const val = Number(g[metric] ?? 0);
    const yPct = ((val - minVal) / range) * 100;
    return { xPct, yPct, val, game: g };
  });

  const polylinePoints = points.map((p) => `${p.xPct.toFixed(2)},${(100 - p.yPct).toFixed(2)}`).join(" ");
  const benchmarkPct = ((seasonBenchmark - minVal) / range) * 100;

  const metricLabels: { id: TrendMetric; label: string }[] = [
    { id: "PTS", label: tr ? "Sayı" : "PTS" },
    { id: "REB", label: tr ? "Ribaund" : "REB" },
    { id: "AST", label: tr ? "Asist" : "AST" },
    { id: "MIN", label: tr ? "Dakika" : "MIN" },
    { id: "PLUS_MINUS", label: "+/-" },
  ];

  const lastGame = recent10[recent10.length - 1];
  const metricName = metricLabels.find((m) => m.id === metric)?.label ?? metric;
  const formatValue = (v: number) => (metric === "PLUS_MINUS" && v > 0 ? `+${v}` : String(v));

  // Opponent, venue and score for one game row, from the player's team point of view.
  const gameInfo = (g: GameRow) => {
    const team = g.TEAM_ABBREVIATION ?? "";
    const isHome = g.HOME_TEAM_ABBREVIATION ? g.HOME_TEAM_ABBREVIATION === team : (g.MATCHUP ?? "").includes("vs");
    const opp = (isHome ? g.AWAY_TEAM_ABBREVIATION : g.HOME_TEAM_ABBREVIATION) || (g.MATCHUP ?? "").split(" ").pop() || "";
    const teamScore = isHome ? g.HOME_SCORE : g.AWAY_SCORE;
    const oppScore = isHome ? g.AWAY_SCORE : g.HOME_SCORE;
    return { isHome, opp, teamScore, oppScore };
  };

  const active = activePoint != null ? points[activePoint] : null;
  const activeInfo = active ? gameInfo(active.game) : null;

  return (
    <Card padding="md" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-light pb-3">
        <div className="flex items-center gap-2.5">
          <div>
            <h3 className="text-sm font-semibold text-text-primary">
              {tr ? "Form ve Trend" : "Form & Trend"}
            </h3>
            <p className="text-xs text-text-secondary">
              <span className="tabular-nums">{season}</span> · {tr ? "son maçlar vs sezon ortalaması" : "recent games vs season average"}
            </p>
          </div>
        </div>

        <SegmentedControl ariaLabel={tr ? "Metrik" : "Metric"} value={metric} onChange={setMetric} items={metricLabels} />
      </div>

      <div className="space-y-4">
        {/* Summary row: recent form against the season baseline */}
        <dl className="grid grid-cols-3 gap-4">
          <div className="min-w-0">
            <dt className="truncate text-xs text-text-secondary">
              {tr ? `Son ${recent5.length}` : `Last ${recent5.length}`}
            </dt>
            <dd className="mt-0.5 text-xl font-semibold tabular-nums text-text-primary">
              {l5Avg.toFixed(1)}
            </dd>
            <dd className="mt-0.5 truncate text-xs font-medium tabular-nums">
              {diffFromSeason > 0.3 ? (
                <span className="text-status-success-text">
                  +{diffFromSeason.toFixed(1)} {tr ? "sezona göre" : "vs season"}
                </span>
              ) : diffFromSeason < -0.3 ? (
                <span className="text-status-error-text">
                  {diffFromSeason.toFixed(1)} {tr ? "sezona göre" : "vs season"}
                </span>
              ) : (
                <span className="text-text-muted">{tr ? "Stabil" : "Steady"}</span>
              )}
            </dd>
          </div>

          <div className="min-w-0">
            <dt className="truncate text-xs text-text-secondary">{tr ? `Son ${recent10.length}` : `Last ${recent10.length}`}</dt>
            <dd className="mt-0.5 text-xl font-semibold tabular-nums text-text-primary">{l10Avg.toFixed(1)}</dd>
            <dd className="mt-0.5 truncate text-xs text-text-muted">{tr ? "maç ortalaması" : "game average"}</dd>
          </div>

          <div className="min-w-0">
            <dt className="truncate text-xs text-text-secondary">{tr ? "Sezon" : "Season"}</dt>
            <dd className="mt-0.5 text-xl font-semibold tabular-nums text-text-primary">{seasonBenchmark.toFixed(1)}</dd>
            <dd className="mt-0.5 truncate text-xs text-text-muted">{tr ? "referans" : "baseline"}</dd>
          </div>
        </dl>

        {/* Trend sparkline */}
        <div className="border-t border-border-light pt-4">
          <div className="mb-2 flex items-center justify-between text-xs text-text-secondary">
            <span>
              {tr ? `Son ${recent10.length} karşılaşma` : `Last ${recent10.length} games`}
            </span>
            <span className="flex items-center gap-1.5 font-medium tabular-nums">
              <span className="inline-block h-0.5 w-3 border-b border-dashed border-text-muted" />
              {tr ? "Sezon ort." : "Season avg"}: {seasonBenchmark.toFixed(1)}
            </span>
          </div>

          <div className="px-2">
            <div className="relative h-24 w-full">
              <svg
                viewBox="0 0 100 100"
                className="absolute inset-0 h-full w-full overflow-visible"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                {benchmarkPct >= 0 && benchmarkPct <= 100 && (
                  <line
                    x1="0"
                    y1={100 - benchmarkPct}
                    x2="100"
                    y2={100 - benchmarkPct}
                    className="stroke-text-muted opacity-40"
                    strokeDasharray="4 3"
                    strokeWidth="1.2"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
                {points.length > 1 && (
                  <polyline
                    points={polylinePoints}
                    fill="none"
                    className="stroke-accent-blue"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
              </svg>

              {points.map((p, i) => {
                const info = gameInfo(p.game);
                const isActive = activePoint === i;
                const isLast = i === points.length - 1;
                return (
                  <button
                    key={p.game.GAME_ID || i}
                    type="button"
                    aria-label={`${p.game.GAME_DATE ? formatDate(p.game.GAME_DATE) : ""}, ${info.isHome ? "vs" : "@"} ${info.opp}: ${formatValue(p.val)} ${metricName}`}
                    aria-pressed={isActive}
                    onMouseEnter={() => setActivePoint(i)}
                    onMouseLeave={() => setActivePoint(null)}
                    onFocus={() => setActivePoint(i)}
                    onBlur={() => setActivePoint(null)}
                    onClick={() => setActivePoint(i)}
                    className="absolute flex h-8 w-8 -translate-x-1/2 translate-y-1/2 cursor-pointer items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
                    style={{ left: `${p.xPct}%`, bottom: `${p.yPct}%` }}
                  >
                    <span
                      className={`rounded-full bg-accent-blue transition-transform duration-150 ${
                        isActive ? "h-3 w-3 ring-2 ring-background-primary" : isLast ? "h-2.5 w-2.5 ring-2 ring-background-primary" : "h-2 w-2"
                      }`}
                    />
                  </button>
                );
              })}

              {active && activeInfo && (
                <div
                  role="tooltip"
                  className={`pointer-events-none absolute z-dropdown w-max min-w-40 rounded border border-border bg-background-primary px-3 py-2 text-left shadow-md ${
                    active.xPct < 20 ? "-translate-x-3" : active.xPct > 80 ? "translate-x-3" : "-translate-x-1/2"
                  }`}
                  style={{
                    // Near the edges the card anchors to that side; near the top it opens below the point.
                    ...(active.xPct > 80 ? { right: `${100 - active.xPct}%` } : { left: `${active.xPct}%` }),
                    ...(active.yPct > 55
                      ? { top: `calc(${100 - active.yPct}% + 0.875rem)` }
                      : { bottom: `calc(${active.yPct}% + 0.875rem)` }),
                  }}
                >
                  <p className="text-xs tabular-nums text-text-tertiary">
                    {active.game.GAME_DATE ? formatDate(active.game.GAME_DATE) : "—"}
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-sm font-medium text-text-primary">
                    <span className="text-text-tertiary">{activeInfo.isHome ? "vs" : "@"}</span>
                    {activeInfo.opp && <TeamLogo abbr={activeInfo.opp} name={activeInfo.opp} size={16} className="shrink-0" />}
                    {isKnownTeamAbbr(activeInfo.opp) ? TEAM_NAME_BY_ABBR[activeInfo.opp] : activeInfo.opp}
                  </p>
                  {(active.game.WL || activeInfo.teamScore != null) && (
                    <p className="mt-0.5 text-xs tabular-nums text-text-secondary">
                      {active.game.WL && (
                        <span
                          className={`mr-1.5 font-semibold ${
                            active.game.WL === "W" ? "text-status-success-text" : "text-status-error-text"
                          }`}
                        >
                          {active.game.WL === "W" ? (tr ? "Galibiyet" : "Win") : (tr ? "Mağlubiyet" : "Loss")}
                        </span>
                      )}
                      {activeInfo.teamScore != null && activeInfo.oppScore != null && `${activeInfo.teamScore}-${activeInfo.oppScore}`}
                    </p>
                  )}
                  <p className="mt-1.5 flex items-baseline gap-1 border-t border-border-light pt-1.5">
                    <span className="text-base font-semibold tabular-nums text-accent-blue">{formatValue(active.val)}</span>
                    <span className="text-xs text-text-secondary">{metricName}</span>
                    {metric !== "MIN" && active.game.MIN != null && (
                      <span className="ml-auto pl-3 text-xs tabular-nums text-text-tertiary">
                        {Math.round(Number(active.game.MIN))} {tr ? "dk" : "min"}
                      </span>
                    )}
                  </p>
                </div>
              )}
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between border-t border-border-light pt-1.5 text-xs tabular-nums text-text-muted">
            <span>{recent10[0]?.GAME_DATE ? formatDate(recent10[0].GAME_DATE) : "—"}</span>
            {lastGame && (
              <span className="font-medium text-text-secondary">
                {tr ? "Son maç" : "Last"}: {lastGame[metric] ?? 0} {metric} ({lastGame.MATCHUP ?? ""})
              </span>
            )}
            <span>{lastGame?.GAME_DATE ? formatDate(lastGame.GAME_DATE) : "—"}</span>
          </div>
        </div>
      </div>
    </Card>
  );
}

/* ─────────── League leaders (landing) ─────────── */
type LeaderKey = "PTS" | "REB" | "AST" | "STL" | "BLK" | "FG_PCT" | "FG3_PCT";
const LEADER_COLS: { key: LeaderKey; label: string; pct?: boolean }[] = [
  { key: "PTS", label: "PTS" },
  { key: "REB", label: "REB" },
  { key: "AST", label: "AST" },
  { key: "STL", label: "STL" },
  { key: "BLK", label: "BLK" },
  { key: "FG_PCT", label: "FG%", pct: true },
  { key: "FG3_PCT", label: "3P%", pct: true },
];
const POSITION_GROUPS = [
  { id: "all", label: "Tümü" },
  { id: "GUARD", label: "Guard" },
  { id: "FORWARD", label: "Forward" },
  { id: "CENTER", label: "Center" },
];
const PAGE_SIZE = 25;
const MIN_GP_RATIO = 0.7;

function qualifiesForLeaders(a?: SeasonAverages): a is SeasonAverages {
  return Boolean(
    a &&
    a.games_total > 0 &&
    a.games_played >= Math.ceil(MIN_GP_RATIO * a.games_total)
  );
}

function DiscoveryGrid({
  profiles,
  averagesData,
  onSelect,
  seasons,
}: {
  profiles: PlayerProfile[];
  averagesData: Record<string, Record<string, SeasonAverages>>;
  onSelect: (p: PlayerProfile) => void;
  seasons: string[];
}) {
  const { t, language } = useLanguage();
  const seasonsDesc = useMemo(() => [...seasons].reverse(), [seasons]);
  const defaultSeason = useMemo(
    () =>
      seasonsDesc.find((sn) =>
        profiles.some((p) => qualifiesForLeaders(averagesData[String(p.PLAYER_ID)]?.[sn]))
      ) ??
      seasonsDesc[0] ??
      "",
    [profiles, averagesData, seasonsDesc]
  );
  const [season, setSeason] = useState(defaultSeason);
  const [team, setTeam] = useState("all");
  const [position, setPosition] = useState("all");
  const [sortKey, setSortKey] = useState<LeaderKey>("PTS");
  const [shown, setShown] = useState(PAGE_SIZE);

  const rows = useMemo(
    () =>
      profiles.flatMap((p) => {
        const a = averagesData[String(p.PLAYER_ID)]?.[season];
        if (!qualifiesForLeaders(a)) return [];
        const rowTeam =
          season === CURRENT_SEASON && p.CURRENT_TEAM
            ? p.CURRENT_TEAM
            : a.teams?.[a.teams.length - 1] ?? p.CURRENT_TEAM ?? null;
        return [{ p, a, team: rowTeam }];
      }),
    [profiles, averagesData, season]
  );
  const teams = useMemo(
    () => [...new Set(rows.map((r) => r.team).filter(Boolean) as string[])].sort(),
    [rows]
  );
  const list = useMemo(
    () =>
      rows
        .filter(
          (r) =>
            (team === "all" || r.team === team) &&
            (position === "all" || r.p.POSITION_GROUP === position)
        )
        .sort((x, y) => (y.a[sortKey] ?? -1) - (x.a[sortKey] ?? -1)),
    [rows, team, position, sortKey]
  );
  const reset = () => setShown(PAGE_SIZE);

  const selectCls =
    "h-9 rounded border border-border-light bg-background-primary shadow-sm px-3 text-sm font-medium text-text-primary focus:border-border-focus focus:ring-1 focus:ring-border-focus focus:outline-none transition-colors";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-text-primary">
            {language === "tr" ? "Lig liderleri" : "League Leaders"}
          </h2>
          <p className="text-xs sm:text-sm text-text-secondary">
            {language === "tr"
              ? "Maç başına ortalamalar · en az %70 maç · "
              : "Per-game averages · min. 70% games · "}
            <span className="tabular-nums font-medium text-text-primary">{list.length}</span> {language === "tr" ? "oyuncu" : "players"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t.common.season}
            value={season}
            onChange={(e) => {
              setSeason(e.target.value);
              setTeam("all");
              reset();
            }}
            className={`${selectCls} tabular-nums`}
          >
            {seasonsDesc.map((sn) => (
              <option key={sn} value={sn}>
                {sn}
              </option>
            ))}
          </select>
          <select
            aria-label={t.common.team}
            value={team}
            onChange={(e) => {
              setTeam(e.target.value);
              reset();
            }}
            className={selectCls}
          >
            <option value="all">{language === "tr" ? "Tüm takımlar" : "All teams"}</option>
            {teams.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <SegmentedControl
            ariaLabel={language === "tr" ? "Pozisyon" : "Position"}
            value={position}
            onChange={(id) => {
              setPosition(id);
              reset();
            }}
            items={POSITION_GROUPS.map((g) => ({
              id: g.id,
              label:
                g.id === "all"
                  ? (language === "tr" ? "Tümü" : "All")
                  : g.id === "FORWARD"
                    ? (language === "tr" ? "Forvet" : "Forward")
                    : g.id === "CENTER"
                      ? (language === "tr" ? "Pivot" : "Center")
                      : g.label,
            }))}
          />
        </div>
      </div>

      <div className="overflow-x-auto rounded border border-border-light bg-background-primary shadow-sm">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-background-tertiary text-left text-xs font-semibold text-text-secondary">
              <th className="w-8 px-2 py-2.5 sm:w-10 sm:px-3">#</th>
              <th className="px-3 py-2.5">{language === "tr" ? "Oyuncu" : "Player"}</th>
              <th className="hidden px-3 py-2.5 sm:table-cell">{language === "tr" ? "Takım" : "Team"}</th>
              <th className="hidden px-3 py-2.5 text-right sm:table-cell">{language === "tr" ? "Maç" : "GP"}</th>
              {LEADER_COLS.map((c, ci) => (
                <th key={c.key} className={`px-0.5 py-1 text-right sm:px-2 ${ci >= 3 ? "hidden sm:table-cell" : ""}`}>
                  <button
                    type="button"
                    onClick={() => {
                      setSortKey(c.key);
                      reset();
                    }}
                    aria-sort={sortKey === c.key ? "descending" : "none"}
                    className={`inline-flex cursor-pointer items-center justify-end gap-0.5 rounded px-1 py-1 transition-colors hover:text-text-primary sm:px-1.5 ${sortKey === c.key ? "font-semibold text-text-primary" : ""
                      }`}
                  >
                    <span>{c.label}</span>
                    {sortKey === c.key && <ChevronDown size={14} strokeWidth={1.5} className="text-accent-blue" />}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border-light">
            {list.slice(0, shown).map(({ p, a, team: t }, i) => (
              <tr
                key={p.PLAYER_ID}
                onClick={() => onSelect(p)}
                className="cursor-pointer hover:bg-background-tertiary transition-colors"
              >
                <td className="px-2 py-2.5 tabular-nums text-text-secondary text-xs sm:px-3">{i + 1}</td>
                <td className="px-2 py-2.5 sm:px-3">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelect(p);
                    }}
                    className="flex items-center gap-2 text-left cursor-pointer sm:gap-3"
                  >
                    <PlayerPhoto
                      playerId={p.PLAYER_ID}
                      name={p.PLAYER_NAME ?? ""}
                      size={32}
                      className="rounded-full border border-border"
                    />
                    <div className="max-w-28 leading-tight sm:max-w-none sm:whitespace-nowrap">
                      <span className="font-medium text-text-primary">{p.PLAYER_NAME}</span>
                      {p.OFFICIAL_POSITION && (
                        <span className="ml-2 hidden text-xs text-text-secondary font-normal sm:inline">
                          {p.OFFICIAL_POSITION}
                        </span>
                      )}
                    </div>
                  </button>
                </td>
                <td className="hidden px-3 py-2.5 sm:table-cell">
                  {t && (
                    <span className="flex items-center gap-2 text-text-secondary text-xs font-medium">
                      <TeamLogo abbr={t} name={t} size={20} />
                      <span className="hidden sm:inline">{t}</span>
                    </span>
                  )}
                </td>
                <td className="hidden px-3 py-2.5 text-right tabular-nums text-text-secondary text-xs whitespace-nowrap sm:table-cell">
                  {a.games_played}/{a.games_total}
                </td>
                {LEADER_COLS.map((c, ci) => (
                  <td
                    key={c.key}
                    className={`px-2 py-2.5 text-right tabular-nums text-xs sm:px-3 ${ci >= 3 ? "hidden sm:table-cell" : ""} ${sortKey === c.key
                      ? "font-semibold text-text-primary"
                      : "text-text-secondary font-normal"
                      }`}
                  >
                    {c.pct ? fmtPct(a[c.key]) : fmtStat(a[c.key])}
                  </td>
                ))}
              </tr>
            ))}
            {list.length === 0 && (
              <tr>
                <td colSpan={4 + LEADER_COLS.length} className="px-4 py-8">
                  <EmptyState
                    icon={<User size={28} strokeWidth={1.5} />}
                    title={language === "tr" ? "Oyuncu bulunamadı" : "No players found"}
                    description={
                      language === "tr"
                        ? "Seçilen filtre kriterlerine uygun oyuncu kaydı mevcut değil."
                        : "No players match the selected filters."
                    }
                    actionLabel={language === "tr" ? "Filtreleri sıfırla" : "Reset filters"}
                    onAction={() => {
                      setTeam("all");
                      setPosition("all");
                      reset();
                    }}
                  />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {shown < list.length && (
        <div className="flex justify-center pt-2">
          <Button variant="secondary" size="md" onClick={() => setShown((n) => n + PAGE_SIZE)}>
            {language === "tr" ? "Daha fazla göster" : "Show more"}
          </Button>
        </div>
      )}
    </div>
  );
}

function PlayerPageSkeleton({ initialPlayer }: { initialPlayer?: boolean }) {
  return (
    <div className="space-y-6">
      {/* Search Bar Skeleton (list view only) */}
      {!initialPlayer && <Skeleton className="h-10 w-full rounded" />}

      {initialPlayer ? (
        <div className="space-y-5">
          {/* Back button skeleton */}
          <Skeleton className="h-8 w-36 rounded" />

          {/* Hero Card Skeleton */}
          <Card padding="md" className="space-y-4">
            <div className="flex items-start gap-4">
              <Skeleton variant="circular" width={64} height={64} className="shrink-0" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-6 w-48 rounded" />
                <Skeleton className="h-4 w-72 rounded" />
              </div>
              <Skeleton className="h-9 w-28 rounded" />
            </div>
            <div className="border-t border-border-light pt-4 flex gap-6">
              <Skeleton className="h-12 w-20 rounded" />
              <Skeleton className="h-12 w-20 rounded" />
              <Skeleton className="h-12 w-20 rounded" />
              <Skeleton className="h-12 w-32 rounded" />
            </div>
          </Card>

          {/* Table Skeleton */}
          <Card padding="md" className="space-y-4">
            <div className="flex justify-between items-center">
              <Skeleton className="h-5 w-40 rounded" />
              <Skeleton className="h-7 w-24 rounded" />
            </div>
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-9 w-full rounded" />
              ))}
            </div>
          </Card>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <div className="space-y-1">
              <Skeleton className="h-5 w-32 rounded" />
              <Skeleton className="h-4 w-48 rounded" />
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-9 w-24 rounded" />
              <Skeleton className="h-9 w-32 rounded" />
              <Skeleton className="h-9 w-40 rounded" />
            </div>
          </div>
          <Card padding="none" className="overflow-hidden">
            <div className="space-y-1 p-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full rounded" />
              ))}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}

/* ─────────── Main Component ─────────── */
export default function PlayerPage({
  initialPlayerId = null,
  onSelectGame,
  onCompare,
}: {
  initialPlayerId?: number | null;
  onSelectGame?: (gameId: string) => void;
  /** Opens head-to-head with this player on the left. */
  onCompare?: (playerId: number) => void;
}) {
  const { t, language } = useLanguage();
  const [seasonsList, setSeasonsList] = useState<string[]>([
    "2022-23",
    "2023-24",
    "2024-25",
    "2025-26",
    "2026-27",
  ]);
  const [profiles, setProfiles] = useState<PlayerProfile[]>([]);
  const [gamesData, setGamesData] = useState<Record<string, Record<string, GameRow[]>>>({});
  const [averagesData, setAveragesData] = useState<Record<string, Record<string, SeasonAverages>>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [search, setSearch] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const [playerOverride, setPlayerOverride] = useState<{
    forInitialId: number | null | undefined;
    player: PlayerProfile | null;
  } | null>(null);
  const selectedPlayer = useMemo(() => {
    if (playerOverride && playerOverride.forInitialId === initialPlayerId) {
      return playerOverride.player;
    }
    if (initialPlayerId != null && profiles.length > 0) {
      return profiles.find((profile) => profile.PLAYER_ID === initialPlayerId) ?? null;
    }
    return null;
  }, [playerOverride, initialPlayerId, profiles]);
  const setSelectedPlayer = useCallback(
    (player: PlayerProfile | null) => setPlayerOverride({ forInitialId: initialPlayerId, player }),
    [initialPlayerId]
  );
  const [openGame, setOpenGame] = useState<GameRow | null>(null);
  const [selectedSeason, setSelectedSeason] = useState("2026-27");
  const [opponentSearch, setOpponentSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "RS" | "PO">("all");
  const [hideDnp, setHideDnp] = useState(false);
  const [profileSection, setProfileSection] = useState<"games" | "trends">("games");
  const seasonSyncedPidRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    if (initialPlayerId != null) {
      loadPrivateApi(
        `/frontend-data-api/players/${encodeURIComponent(String(initialPlayerId))}`
      ).catch(() => undefined); // Warm-up prefetch; the real request below reports errors.
    }

    loadPrivateApi<string[]>("/frontend-data-api/seasons")
      .then((data) => {
        if (active && Array.isArray(data) && data.length > 0) {
          const asc = [...data].sort((a, b) => a.localeCompare(b));
          setSeasonsList(asc);
        }
      })
      // Optional: on failure the built-in season list stays in place.
      .catch(() => undefined);

    Promise.all([
      loadPrivateApi<PlayerProfile[]>("/frontend-data-api/player-profiles"),
      loadPrivateApi<Record<string, Record<string, SeasonAverages>>>(
        "/frontend-data-api/player-season-averages"
      ),
    ])
      .then(([prof, avgs]) => {
        if (!active) return;
        setProfiles(prof);
        setAveragesData(avgs);
        setError(null);
      })
      .catch((e: unknown) => {
        if (!active) return;
        setError(e instanceof Error && e.message ? e.message : "__LOAD_ERROR__");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [initialPlayerId, reloadTick]);

  const loadData = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((n) => n + 1);
  }, []);

  const filteredProfiles = useMemo(() => {
    if (!search.trim()) return profiles.slice(0, 20);
    const q = search.toLowerCase();
    return profiles.filter((p) => p.PLAYER_NAME?.toLowerCase().includes(q)).slice(0, 20);
  }, [profiles, search]);

  const handleSelectPlayer = useCallback(
    (p: PlayerProfile) => {
      setSelectedPlayer(p);
      setOpponentSearch("");
      setSearch("");
      setShowDropdown(false);
      updateUrlRoute({ playerId: p.PLAYER_ID });
    },
    [setSelectedPlayer]
  );

  const selectedPid = selectedPlayer ? String(selectedPlayer.PLAYER_ID) : null;

  useEffect(() => {
    if (!selectedPid) return;
    let active = true;
    loadPrivateApi<{
      player_id: string;
      games: Record<string, GameRow[]>;
      averages: Record<string, SeasonAverages>;
    }>(`/frontend-data-api/players/${encodeURIComponent(selectedPid)}`)
      .then((payload) => {
        if (!active) return;
        setGamesData((prev) => ({ ...prev, [payload.player_id]: payload.games }));
        setAveragesData((prev) => ({ ...prev, [payload.player_id]: payload.averages }));

        if (seasonSyncedPidRef.current !== selectedPid) {
          seasonSyncedPidRef.current = selectedPid;
          const games = payload.games ?? {};
          const avgs = payload.averages ?? {};
          const available = seasonsList.filter(
            (s) => games[s]?.length > 0 || avgs[s] != null || s === "2026-27"
          );
          if (available.length > 0) {
            setSelectedSeason(available[available.length - 1]);
          }
        }
      })
      .catch((e: unknown) => {
        if (!active) return;
        setError(e instanceof Error && e.message ? e.message : "__LOAD_ERROR__");
      });
    return () => {
      active = false;
    };
  }, [selectedPid, seasonsList]);

  // Listen to browser popstate (back/forward)
  useEffect(() => {
    const handlePopState = () => {
      const route = parseUrlRoute();
      if (route.tab === "player-profile") {
        if (route.playerId == null) {
          setSelectedPlayer(null);
        } else if (profiles.length > 0) {
          const target = profiles.find((profile) => profile.PLAYER_ID === route.playerId);
          if (target && target.PLAYER_ID !== selectedPlayer?.PLAYER_ID) {
            handleSelectPlayer(target);
          }
        }
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [handleSelectPlayer, profiles, selectedPlayer?.PLAYER_ID, setSelectedPlayer]);

  const pid = selectedPlayer ? String(selectedPlayer.PLAYER_ID) : null;
  const playerGames = useMemo(() => (pid ? gamesData[pid] ?? {} : {}), [pid, gamesData]);
  const playerAvgs = useMemo(() => (pid ? averagesData[pid] ?? {} : {}), [pid, averagesData]);
  const availableSeasons = useMemo(() => {
    return seasonsList.filter(
      (s) => playerGames[s]?.length > 0 || playerAvgs[s] != null || s === "2026-27"
    );
  }, [seasonsList, playerGames, playerAvgs]);
  const currentAvgs = playerAvgs[selectedSeason] ?? null;
  const teamForSeason = (s: string) => {
    if (s === "2026-27" && selectedPlayer?.CURRENT_TEAM) return selectedPlayer.CURRENT_TEAM;
    return playerAvgs[s]?.teams?.at(-1) ?? playerGames[s]?.[0]?.TEAM_ABBREVIATION ?? null;
  };

  const currentGames = useMemo(() => {
    const games = playerGames[selectedSeason] ?? [];
    const sorted = [...games].sort((a, b) => {
      const dateA = a.GAME_DATE ?? "";
      const dateB = b.GAME_DATE ?? "";
      return dateB.localeCompare(dateA);
    });

    const query = opponentSearch.toLowerCase().trim();
    const base = sorted.filter(
      (g) =>
        (typeFilter === "all" || (typeFilter === "PO" ? g.IS_PLAYOFF : !g.IS_PLAYOFF)) &&
        (!hideDnp || !g.DID_NOT_PLAY)
    );
    if (!query) return base;

    return base.filter((g) => {
      const teamAbbr = g.TEAM_ABBREVIATION ?? "";
      const home = g.HOME_TEAM_ABBREVIATION ?? "";
      const away = g.AWAY_TEAM_ABBREVIATION ?? "";
      const homeName = g.HOME_TEAM_NAME ?? "";
      const awayName = g.AWAY_TEAM_NAME ?? "";
      const matchup = g.MATCHUP ?? "";

      const oppAbbr = (teamAbbr === home ? away : home).toLowerCase();
      const oppName = (teamAbbr === home ? awayName : homeName).toLowerCase();

      return (
        oppAbbr.includes(query) ||
        oppName.includes(query) ||
        matchup.toLowerCase().includes(query)
      );
    });
  }, [playerGames, selectedSeason, opponentSearch, typeFilter, hideDnp]);

  if (loading) {
    return <PlayerPageSkeleton initialPlayer={initialPlayerId != null} />;
  }

  if (error) {
    return (
      <div className="py-8">
        <InlineError
          title={t.player.loadError}
          message={error === "__LOAD_ERROR__" ? t.player.loadError : error}
          onRetry={loadData}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* The hero card carries the h1 once a player is open; the list has the page header. */}
      {!selectedPlayer && (
        <PageHeader
          title={language === "tr" ? "Oyuncular" : "Players"}
          subtitle={
            language === "tr"
              ? "Bir oyuncuyu ara ya da lig liderlerinden seç."
              : "Search for a player or pick one from the league leaders."
          }
        />
      )}
      {/* Search bar: only on the list; the open profile switches players from the global search. */}
      {!selectedPlayer && (
        <div className="relative w-full">
          <Input
            id="player-profile-search"
            type="text"
            aria-label={t.player.searchAria}
            autoComplete="off"
            placeholder={t.player.searchPlaceholder}
            leftIcon={<Search size={16} strokeWidth={1.5} />}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setShowDropdown(true);
            }}
            onFocus={() => {
              if (search.trim().length > 0) setShowDropdown(true);
            }}
            onBlur={() => setTimeout(() => setShowDropdown(false), 200)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && filteredProfiles.length > 0) {
                handleSelectPlayer(filteredProfiles[0]);
                setShowDropdown(false);
              }
            }}
            className="h-10 pr-9"
          />
          {search && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setShowDropdown(false);
              }}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-text-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-border-focus cursor-pointer"
              aria-label={t.player.clearSearch}
            >
              <X size={16} strokeWidth={1.5} />
            </button>
          )}

          {showDropdown && search.trim().length > 0 && (
            <div className="absolute left-0 right-0 z-dropdown mt-1.5 max-h-72 overflow-y-auto rounded border border-border bg-background-primary shadow-md divide-y divide-border-light">
              {filteredProfiles.length > 0 ? (
                filteredProfiles.map((p) => (
                  <button
                    key={p.PLAYER_ID}
                    type="button"
                    onMouseDown={() => {
                      handleSelectPlayer(p);
                      setShowDropdown(false);
                    }}
                    className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-background-tertiary focus-visible:bg-background-tertiary focus-visible:outline-none cursor-pointer"
                  >
                    <PlayerPhoto
                      playerId={p.PLAYER_ID}
                      name={p.PLAYER_NAME ?? ""}
                      size={32}
                      className="border border-border"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-text-primary">{p.PLAYER_NAME}</p>
                      <p className="text-xs text-text-secondary truncate">
                        {[
                          p.OFFICIAL_POSITION,
                          p.CURRENT_TEAM,
                          p.FROM_YEAR && p.TO_YEAR && `${p.FROM_YEAR}–${p.TO_YEAR}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                  </button>
                ))
              ) : (
                <div className="p-4 text-center text-xs text-text-muted">
                  {language === "tr"
                    ? `"${search}" ile eşleşen oyuncu bulunamadı.`
                    : `No players matching "${search}".`}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Player Profile View */}
      {selectedPlayer && (
        <div className="space-y-5">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSelectedPlayer(null);
              setSearch("");
              updateUrlRoute({ playerId: null });
            }}
            leftIcon={<ArrowLeft size={16} strokeWidth={1.5} />}
          >
            {language === "tr" ? "Oyuncu profilleri" : "All Player Profiles"}
          </Button>

          <PlayerHeroCard
            player={selectedPlayer}
            season={selectedSeason}
            seasons={availableSeasons}
            avgs={currentAvgs}
            onSeasonChange={setSelectedSeason}
            teamFor={teamForSeason}
            actions={
              <div className="flex items-center gap-1">
                {onCompare && (
                  <button
                    type="button"
                    onClick={() => onCompare(selectedPlayer.PLAYER_ID)}
                    title={language === "tr" ? "Karşılaştır" : "Compare"}
                    aria-label={language === "tr" ? "Karşılaştır" : "Compare"}
                    className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded text-text-secondary transition-colors hover:bg-background-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
                  >
                    <ArrowLeftRight size={17} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}
                <ShareButton
                  iconOnly
                  className="h-8 w-8 shrink-0"
                  getPayload={async () => {
                    const trLang = language === "tr";
                    // Same league table as the Season stats card; the card falls back to the eight averages without it.
                    const ranks = await loadPlayerRanks(selectedSeason).catch(() => null);
                    const rankRow = ranks?.players.find((r) => r.id === selectedPlayer.PLAYER_ID) ?? null;
                    const abbr = teamForSeason(selectedSeason) ?? selectedPlayer.CURRENT_TEAM ?? "";
                    const teamName = abbr && isKnownTeamAbbr(abbr) ? TEAM_NAME_BY_ABBR[abbr] : abbr;
                    const bioParts = [
                      selectedPlayer.HEIGHT,
                      selectedPlayer.WEIGHT ? `${selectedPlayer.WEIGHT} lbs` : null,
                      selectedPlayer.COUNTRY,
                      selectedPlayer.DRAFT_YEAR ? `Draft ${selectedPlayer.DRAFT_YEAR}` : null,
                    ].filter(Boolean);
                    const stats = currentAvgs
                      ? [
                          { label: trLang ? "Sayı" : "PTS", value: fmtStat(currentAvgs.PTS) },
                          { label: trLang ? "Ribaund" : "REB", value: fmtStat(currentAvgs.REB) },
                          { label: trLang ? "Asist" : "AST", value: fmtStat(currentAvgs.AST) },
                          { label: trLang ? "Dakika" : "MIN", value: fmtStat(currentAvgs.MIN) },
                          { label: "FG%", value: fmtPct(currentAvgs.FG_PCT) },
                          { label: "3P%", value: fmtPct(currentAvgs.FG3_PCT) },
                          { label: "FT%", value: fmtPct(currentAvgs.FT_PCT) },
                          { label: trLang ? "T. Çalma" : "STL", value: fmtStat(currentAvgs.STL) },
                        ]
                      : [];
                    return {
                      kind: "player-profile",
                      season: selectedSeason,
                      playerId: selectedPlayer.PLAYER_ID,
                      name: selectedPlayer.PLAYER_NAME ?? String(selectedPlayer.PLAYER_ID),
                      team: abbr,
                      teamName,
                      position: selectedPlayer.OFFICIAL_POSITION ?? null,
                      bio: bioParts.length > 0 ? bioParts.join(" · ") : null,
                      gamesPlayed: currentAvgs?.games_played ?? null,
                      stats,
                      statGroups: rankRow ? playerShareGroups(rankRow, trLang) : undefined,
                    };
                  }}
                />
              </div>
            }
          >
            {availableSeasons.length > 0 && (
              <PlayerStatRanks
                season={selectedSeason}
                playerId={selectedPlayer.PLAYER_ID}
                onSelectPlayer={(id) => {
                  const profile = profiles.find((p) => p.PLAYER_ID === id);
                  if (profile) handleSelectPlayer(profile);
                }}
              />
            )}
          </PlayerHeroCard>

          {availableSeasons.length === 0 ? (
            <EmptyState
              icon={<User size={28} strokeWidth={1.5} />}
              title={language === "tr" ? "Maç kaydı bulunamadı" : "No game log found"}
              description={language === "tr" ? "Bu oyuncu için veritabanında henüz maç kaydı bulunmuyor." : "No games are recorded for this player in the database."}
            />
          ) : (
            <>
              <Tabs<"games" | "trends">
                variant="underline"
                ariaLabel={language === "tr" ? "Oyuncu profili sekmeleri" : "Player profile sections"}
                activeKey={profileSection}
                onChange={setProfileSection}
                items={[
                  { id: "games", label: language === "tr" ? "Maç günlüğü" : "Game log", count: currentGames.length },
                  { id: "trends", label: language === "tr" ? "Form & trend" : "Form & trends" },
                ]}
              />

              {profileSection === "trends" ? (
                <PlayerTrendRadar
                  games={playerGames[selectedSeason] ?? []}
                  seasonAvgs={playerAvgs[selectedSeason] ?? null}
                  season={selectedSeason}
                />
              ) : (
                <Card padding="md" className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-light pb-4">
                  <div>
                    <h2 className="text-lg font-semibold text-text-primary">
                      <span className="tabular-nums">{selectedSeason}</span> {language === "tr" ? "maç günlüğü" : "Game Log"}
                    </h2>
                    <p className="text-xs text-text-secondary tabular-nums">
                      {currentGames.length} {language === "tr" ? "karşılaşma" : "games"}
                    </p>
                  </div>
                  {(currentGames.some((g) => g.DID_NOT_PLAY) || currentGames.some((g) => g.IS_PLAYOFF)) && (
                    <div className="flex flex-wrap items-center gap-2">
                      {currentGames.some((g) => g.DID_NOT_PLAY) && (
                        <Badge variant="warning" size="sm">
                          <span className="tabular-nums">
                            {currentGames.filter((g) => g.DID_NOT_PLAY).length}
                          </span>{" "}
                          DNP
                        </Badge>
                      )}
                      {currentGames.some((g) => g.IS_PLAYOFF) && (
                        <Badge variant="info" size="sm">
                          <span className="tabular-nums">
                            {currentGames.filter((g) => g.IS_PLAYOFF).length}
                          </span>{" "}
                          playoff
                        </Badge>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  {(playerGames[selectedSeason] ?? []).length > 0 && (
                    <div className="relative w-full sm:max-w-sm">
                      <Input
                        type="text"
                        aria-label={language === "tr" ? "Rakip takıma göre filtrele" : "Filter by opponent"}
                        autoComplete="off"
                        placeholder={language === "tr" ? "Rakip takım (örn. GSW)" : "Filter opponent (e.g. GSW)"}
                        leftIcon={<Search size={16} strokeWidth={1.5} />}
                        value={opponentSearch}
                        onChange={(e) => setOpponentSearch(e.target.value)}
                        className="h-9 pr-9"
                      />
                      {opponentSearch && (
                        <button
                          type="button"
                          onClick={() => setOpponentSearch("")}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-text-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-border-focus cursor-pointer"
                          aria-label={language === "tr" ? "Filtreyi temizle" : "Clear filter"}
                        >
                          <X size={16} strokeWidth={1.5} />
                        </button>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2.5 sm:ml-auto">
                    <SegmentedControl
                      ariaLabel={language === "tr" ? "Maç türü" : "Game type"}
                      value={typeFilter}
                      onChange={setTypeFilter}
                      items={[
                        { id: "all", label: language === "tr" ? "Tümü" : "All" },
                        { id: "RS", label: language === "tr" ? "Normal sezon" : "Regular" },
                        { id: "PO", label: "Playoff" },
                      ]}
                    />
                    <button
                      type="button"
                      aria-pressed={hideDnp}
                      onClick={() => setHideDnp((v) => !v)}
                      className={`cursor-pointer rounded border px-2.5 py-1 text-xs font-medium transition-colors ${hideDnp
                        ? "border-accent-blue bg-accent-blue-50 font-semibold text-accent-blue-800"
                        : "border-border bg-background-primary text-text-secondary hover:text-text-primary"
                        }`}
                    >
                      {language === "tr" ? "DNP gizle" : "Hide DNP"}
                    </button>
                  </div>
                </div>

                {(playerGames[selectedSeason] ?? []).length > 0 ? (
                  currentGames.length > 0 ? (
                    <>
                      {selectedPlayer && (
                        <PlayerGameCard
                          game={openGame}
                          playerId={selectedPlayer.PLAYER_ID}
                          playerName={selectedPlayer.PLAYER_NAME ?? ""}
                          onClose={() => setOpenGame(null)}
                          onOpenGame={(gameId) => {
                            setOpenGame(null);
                            if (onSelectGame) {
                              onSelectGame(gameId);
                            } else {
                              updateUrlRoute({ tab: "game-results", gameId });
                            }
                          }}
                        />
                      )}
                      <GameLogTable
                        key={`${selectedSeason}-${typeFilter}-${hideDnp}-${opponentSearch}`}
                        games={currentGames}
                        currentTeam={selectedSeason === "2026-27" ? selectedPlayer?.CURRENT_TEAM : null}
                        onGameClick={setOpenGame}
                      />
                    </>
                  ) : (
                    <EmptyState
                      title={language === "tr" ? "Eşleşen maç bulunamadı" : "No matching games"}
                      description={language === "tr" ? `"${opponentSearch}" aramasıyla eşleşen karşılaşma kaydı bulunmuyor.` : `No games found matching "${opponentSearch}".`}
                      actionLabel={language === "tr" ? "Filtreyi temizle" : "Clear filter"}
                      onAction={() => setOpponentSearch("")}
                    />
                  )
                ) : selectedSeason === "2026-27" ? (
                  <EmptyState
                    icon={<Calendar size={28} strokeWidth={1.5} />}
                    title={language === "tr" ? "Henüz maç oynanmadı" : "Season not started"}
                    description={language === "tr" ? "Maç kayıtları sezon başladığında burada görüntülenecektir." : "Game records will appear here as the season progresses."}
                  />
                ) : (
                  <EmptyState
                    icon={<Calendar size={28} strokeWidth={1.5} />}
                    title={language === "tr" ? "Maç kaydı bulunamadı" : "No games recorded"}
                    description={language === "tr" ? `${selectedSeason} sezonu için kayıtlı maç bulunmuyor.` : `No games recorded for the ${selectedSeason} season.`}
                  />
                )}
              </Card>
              )}
            </>
          )}
        </div>
      )}

      {/* Discovery grid (shown when no player selected) */}
      {!selectedPlayer && profiles.length > 0 && (
        <DiscoveryGrid
          profiles={profiles}
          averagesData={averagesData}
          onSelect={handleSelectPlayer}
          seasons={seasonsList}
        />
      )}
    </div>
  );
}
