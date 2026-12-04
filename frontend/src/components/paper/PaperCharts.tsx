import { useMemo, useState } from "react";
import { Card, ChartPoint, ChartTooltip } from "../common";
import { fill } from "../../lib/fill";
import { useLanguage } from "../../context/useLanguage";

export interface ChartGame {
  game_date: string;
  home_team: string;
  status: "final" | "pending";
  valid: boolean;
  correct?: boolean;
  actual_winner?: string;
}

export interface ChartBand {
  label: string;
  games: number;
  accuracy: number;
  mean_confidence: number;
}

const WINDOW_DAYS = 30;
const MIN_GAMES = 10;

const pct = (v: number, digits = 0) => `${(v * 100).toFixed(digits)}%`;
const dayNumber = (iso: string) => Math.floor(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86_400_000);

interface RollingPoint {
  date: string;
  day: number;
  model: number;
  home: number;
  games: number;
}

function ChartFrame({
  title,
  description,
  summary,
  yTicks,
  xTicks,
  legend,
  children,
}: {
  title: string;
  description: string;
  summary: string;
  yTicks: string[];
  xTicks: string[];
  legend?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <Card padding="md" className="space-y-3">
      <div>
        <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
        <p className="text-xs text-text-secondary">{description}</p>
      </div>
      <figure className="m-0" role="img" aria-label={`${title}. ${summary}`}>
        <div className="flex gap-2">
          <div className="flex h-44 flex-col justify-between text-right text-xs tabular-nums text-text-secondary" aria-hidden="true">
            {yTicks.map((t) => (
              <span key={t}>{t}</span>
            ))}
          </div>
          <div className="relative h-44 flex-1 border-b border-l border-border">{children}</div>
        </div>
        <div className="mt-1.5 flex justify-between pl-10 text-xs tabular-nums text-text-secondary" aria-hidden="true">
          {xTicks.map((t) => (
            <span key={t}>{t}</span>
          ))}
        </div>
      </figure>
      {legend}
      <p className="border-t border-border-light pt-2.5 text-xs tabular-nums text-text-secondary">{summary}</p>
    </Card>
  );
}

function Legend({ items }: { items: { label: string; className: string }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-secondary">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5">
          <span className={`h-0.5 w-4 ${i.className}`} aria-hidden="true" />
          {i.label}
        </li>
      ))}
    </ul>
  );
}

export function RollingAccuracyChart({ games }: { games: ChartGame[] }) {
  const { t, language, formatDate } = useLanguage();
  const tr = language === "tr";
  const p = t.paper;
  const [active, setActive] = useState<number | null>(null);
  const points = useMemo<RollingPoint[]>(() => {
    const graded = games
      .filter((g) => g.status === "final" && g.valid && g.correct != null)
      .map((g) => ({ ...g, day: dayNumber(g.game_date) }))
      .sort((a, b) => a.day - b.day);
    const dates = Array.from(new Set(graded.map((g) => g.game_date))).sort();
    const out: RollingPoint[] = [];
    for (const date of dates) {
      const end = dayNumber(date);
      const win = graded.filter((g) => g.day <= end && g.day > end - WINDOW_DAYS);
      if (win.length < MIN_GAMES) continue;
      out.push({
        date,
        day: end,
        games: win.length,
        model: win.filter((g) => g.correct).length / win.length,
        home: win.filter((g) => g.actual_winner === g.home_team).length / win.length,
      });
    }
    return out;
  }, [games]);

  if (points.length < 2) {
    return (
      <Card padding="md" className="space-y-1">
        <h2 className="text-sm font-semibold text-text-primary">{fill(p.chartRollingTitle, { days: WINDOW_DAYS })}</h2>
        <p className="text-xs text-text-secondary">{fill(p.chartRollingEmpty, { min: MIN_GAMES, days: WINDOW_DAYS })}</p>
      </Card>
    );
  }

  const values = points.flatMap((p) => [p.model, p.home]);
  const lo = Math.max(0, Math.floor((Math.min(...values) - 0.05) * 20) / 20);
  const hi = Math.min(1, Math.max(Math.ceil((Math.max(...values) + 0.05) * 20) / 20, lo + 0.2));
  const first = points[0].day;
  const span = Math.max(points[points.length - 1].day - first, 1);
  const x = (day: number) => ((day - first) / span) * 100;
  const y = (v: number) => (1 - (v - lo) / (hi - lo)) * 100;
  const line = (key: "model" | "home") => points.map((p) => `${x(p.day).toFixed(2)},${y(p[key]).toFixed(2)}`).join(" ");
  const last = points[points.length - 1];
  const edge = last.model - last.home;

  return (
    <ChartFrame
      title={fill(p.chartRollingTitle, { days: WINDOW_DAYS })}
      description={fill(p.chartRollingDesc, { days: WINDOW_DAYS })}
      summary={fill(p.chartRollingSummary, { date: last.date, games: last.games, model: pct(last.model, 1), home: pct(last.home, 1), edge: `${edge >= 0 ? "+" : ""}${(edge * 100).toFixed(1)}` })}
      yTicks={[pct(hi), pct((hi + lo) / 2), pct(lo)]}
      xTicks={[points[0].date, last.date]}
      legend={
        <Legend
          items={[
            { label: p.chartModel, className: "bg-accent-blue" },
            { label: p.chartHome, className: "bg-text-muted" },
          ]}
        />
      }
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
        <line x1="0" x2="100" y1="50" y2="50" className="stroke-border-light" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        <polyline points={line("home")} fill="none" className="stroke-text-muted" strokeWidth="2" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
        <polyline points={line("model")} fill="none" className="stroke-accent-blue" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      {points.map((pt, i) => (
        <ChartPoint
          key={pt.date}
          xPct={x(pt.day)}
          yPct={100 - y(pt.model)}
          active={active === i}
          emphasized={i === points.length - 1}
          label={
            tr
              ? `${formatDate(pt.date)}: model ${pct(pt.model, 1)}, ev sahibi ${pct(pt.home, 1)}, ${pt.games} maç`
              : `${formatDate(pt.date)}: model ${pct(pt.model, 1)}, home ${pct(pt.home, 1)}, ${pt.games} games`
          }
          onActivate={() => setActive(i)}
          onDeactivate={() => setActive(null)}
        />
      ))}
      {active != null && points[active] && (() => {
        const pt = points[active];
        const diff = (pt.model - pt.home) * 100;
        return (
          <ChartTooltip xPct={x(pt.day)} yPct={100 - y(pt.model)}>
            <p className="text-xs tabular-nums text-text-tertiary">
              {formatDate(pt.date)} · {tr ? `son ${WINDOW_DAYS} gün` : `last ${WINDOW_DAYS} days`}
            </p>
            <dl className="mt-1.5 space-y-1 text-sm tabular-nums">
              <div className="flex items-center justify-between gap-4">
                <dt className="flex items-center gap-1.5 text-text-secondary">
                  <span className="h-1.5 w-1.5 rounded-full bg-accent-blue" aria-hidden="true" />
                  {p.chartModel}
                </dt>
                <dd className="font-semibold text-text-primary">{pct(pt.model, 1)}</dd>
              </div>
              <div className="flex items-center justify-between gap-4">
                <dt className="flex items-center gap-1.5 text-text-secondary">
                  <span className="h-1.5 w-1.5 rounded-full bg-text-muted" aria-hidden="true" />
                  {p.chartHome}
                </dt>
                <dd className="text-text-secondary">{pct(pt.home, 1)}</dd>
              </div>
            </dl>
            <p className="mt-1.5 flex justify-between gap-4 border-t border-border-light pt-1.5 text-xs tabular-nums">
              <span className={diff >= 0 ? "font-medium text-status-success-text" : "font-medium text-status-error-text"}>
                {diff >= 0 ? "+" : ""}{diff.toFixed(1)} {tr ? "puan fark" : "pts edge"}
              </span>
              <span className="text-text-tertiary">{pt.games} {tr ? "maç" : "games"}</span>
            </p>
          </ChartTooltip>
        );
      })()}
    </ChartFrame>
  );
}

export function CalibrationChart({ bands }: { bands: ChartBand[] }) {
  const { t, language } = useLanguage();
  const tr = language === "tr";
  const p = t.paper;
  const [active, setActive] = useState<number | null>(null);
  const usable = bands.filter((b) => b.games > 0);
  if (usable.length === 0) return null;

  const total = usable.reduce((n, b) => n + b.games, 0);
  const gap = usable.reduce((n, b) => n + Math.abs(b.accuracy - b.mean_confidence) * b.games, 0) / total;
  const lo = 0.4;
  const hi = 1;
  const pos = (v: number) => ((Math.min(Math.max(v, lo), hi) - lo) / (hi - lo)) * 100;

  return (
    <ChartFrame
      title={p.chartCalTitle}
      description={p.chartCalDesc}
      summary={fill(p.chartCalSummary, { bands: usable.length, games: total, gap: (gap * 100).toFixed(1) })}
      yTicks={[pct(hi), pct((hi + lo) / 2), pct(lo)]}
      xTicks={[pct(lo), pct((hi + lo) / 2), pct(hi)]}
    >
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
        <line x1="0" y1="100" x2="100" y2="0" className="stroke-text-muted" strokeWidth="1" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
      </svg>
      {usable.map((b, i) => (
        <ChartPoint
          key={b.label}
          xPct={pos(b.mean_confidence)}
          yPct={pos(b.accuracy)}
          active={active === i}
          label={
            tr
              ? `${b.label}: model ${pct(b.mean_confidence, 1)}, isabet ${pct(b.accuracy, 1)}, ${b.games} maç`
              : `${b.label}: model said ${pct(b.mean_confidence, 1)}, hit ${pct(b.accuracy, 1)}, ${b.games} games`
          }
          onActivate={() => setActive(i)}
          onDeactivate={() => setActive(null)}
        />
      ))}
      {active != null && usable[active] && (() => {
        const b = usable[active];
        const diff = (b.accuracy - b.mean_confidence) * 100;
        return (
          <ChartTooltip xPct={pos(b.mean_confidence)} yPct={pos(b.accuracy)}>
            <p className="text-xs tabular-nums text-text-tertiary">
              {tr ? "Güven aralığı" : "Confidence band"} {b.label}
            </p>
            <dl className="mt-1.5 space-y-1 text-sm tabular-nums">
              <div className="flex justify-between gap-4">
                <dt className="text-text-secondary">{tr ? "Modelin verdiği" : "Model said"}</dt>
                <dd className="text-text-secondary">{pct(b.mean_confidence, 1)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-text-secondary">{tr ? "Gerçekleşen" : "Actual hit rate"}</dt>
                <dd className="font-semibold text-text-primary">{pct(b.accuracy, 1)}</dd>
              </div>
            </dl>
            <p className="mt-1.5 flex justify-between gap-4 border-t border-border-light pt-1.5 text-xs tabular-nums">
              <span className={Math.abs(diff) <= 5 ? "font-medium text-status-success-text" : "font-medium text-status-warning-text"}>
                {Math.abs(diff) <= 5
                  ? (tr ? "Kalibre" : "Well calibrated")
                  : diff > 0
                    ? (tr ? `${diff.toFixed(1)} puan temkinli` : `${diff.toFixed(1)} pts underconfident`)
                    : (tr ? `${Math.abs(diff).toFixed(1)} puan iddialı` : `${Math.abs(diff).toFixed(1)} pts overconfident`)}
              </span>
              <span className="text-text-tertiary">{b.games} {tr ? "maç" : "games"}</span>
            </p>
          </ChartTooltip>
        );
      })()}
    </ChartFrame>
  );
}
