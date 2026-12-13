import { useMemo, useState } from "react";
import { TEAM_NAME_BY_ABBR, isKnownTeamAbbr } from "../../lib/nbaTeams";
import TeamLogo from "../TeamLogo";
import type { SeasonAverages } from "./types";
import { Card } from "../common";
import { useLanguage } from "../../context/useLanguage";
import type { GameRow } from "./GameLogTable";

/* ─────────── Player Trend Radar & Sparkline ─────────── */
type TrendMetric = "PTS" | "REB" | "AST" | "MIN" | "PLUS_MINUS";

interface TrendRadarProps {
  games: GameRow[];
  seasonAvgs?: SeasonAverages | null;
  season: string;
}

export function PlayerTrendRadar({ games, seasonAvgs }: TrendRadarProps) {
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
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-light pb-3">
        <div role="group" aria-label={tr ? "Metrik" : "Metric"} className="inline-flex flex-wrap items-center gap-1">
          {metricLabels.map((m) => {
            const isSelected = metric === m.id;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setMetric(m.id)}
                className={`inline-flex h-8 cursor-pointer items-center rounded px-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus ${
                  isSelected
                    ? "bg-accent-blue-50 text-accent-blue-800"
                    : "text-text-secondary hover:bg-background-tertiary hover:text-text-primary"
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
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
