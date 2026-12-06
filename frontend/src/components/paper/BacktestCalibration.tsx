import { useCallback, useEffect, useState } from "react";
import { Card, EmptyState, InlineError, Select, Skeleton } from "../common";
import { loadPrivateApi } from "../../lib/dataCache";
import { fill } from "../../lib/fill";
import { useLanguage } from "../../context/useLanguage";

interface CalibrationBand {
  label: string;
  games: number;
  mean_confidence: number;
  accuracy: number;
}

interface CalibrationTable {
  games: number;
  accuracy: number;
  mean_confidence: number;
  ece: number;
  bands: CalibrationBand[];
}

type SeasonTable = CalibrationTable & { season: string };

interface BacktestCalibrationData {
  seasons: SeasonTable[];
  pooled: CalibrationTable | null;
}

const POOLED = "pooled";
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;

// Gap between what the model said and what happened, in percentage points, signed.
const gap = (b: CalibrationBand) => {
  const d = (b.accuracy - b.mean_confidence) * 100;
  return `${d > 0 ? "+" : ""}${d.toFixed(1)}`;
};

interface LiveSeason {
  season: string;
  games: number;
  accuracy: number | null;
  bands: CalibrationBand[];
}

// Live (prospective) season in the same table shape as the backtest seasons; ECE is the games-weighted band gap.
function liveTable(live?: LiveSeason): SeasonTable | null {
  if (!live || live.accuracy == null || live.bands.length === 0) return null;
  const games = live.bands.reduce((n, b) => n + b.games, 0);
  if (games === 0) return null;
  const ece = live.bands.reduce((n, b) => n + b.games * Math.abs(b.accuracy - b.mean_confidence), 0) / games;
  const conf = live.bands.reduce((n, b) => n + b.games * b.mean_confidence, 0) / games;
  return { season: live.season, games: live.games, accuracy: live.accuracy, mean_confidence: conf, ece, bands: live.bands };
}

export default function BacktestCalibration({ live }: { live?: LiveSeason }) {
  const { t } = useLanguage();
  const p = t.paper;
  const [data, setData] = useState<BacktestCalibrationData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState(POOLED);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let active = true;
    loadPrivateApi<BacktestCalibrationData>("/frontend-data-api/backtest-calibration")
      .then((res) => {
        if (!active) return;
        setData(res);
        setError(null);
      })
      .catch((e: Error) => {
        if (active) setError(e.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [reloadTick]);

  const retryLoad = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((n) => n + 1);
  }, []);

  if (error) return <InlineError title={t.common.loadFailed} message={error} onRetry={retryLoad} />;
  if (loading || !data) return <Skeleton height={240} />;
  if (!data.pooled || data.seasons.length === 0) {
    return <EmptyState title={p.backtestEmptyTitle} description={p.backtestEmptyBody} />;
  }

  const liveSeason = liveTable(live);
  const all = liveSeason ? [...data.seasons, liveSeason] : data.seasons;
  const table: CalibrationTable = selected === POOLED ? data.pooled : all.find((s) => s.season === selected) ?? data.pooled;
  const options = [
    { value: POOLED, label: fill(p.backtestAllSeasons, { n: data.seasons.length }) },
    ...all.map((s) => ({ value: s.season, label: s === liveSeason ? `${s.season} (live)` : s.season })),
  ];

  return (
    <Card padding="none" className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div>
          <h2 id="backtest-calibration" className="text-sm font-semibold text-text-primary">{p.backtestTitle}</h2>
          <p className="mt-0.5 max-w-2xl text-xs text-text-secondary">{p.backtestHint}</p>
        </div>
        <div className="w-48">
          <Select
            aria-label={p.backtestSeason}
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
            options={options}
            className="h-9"
          />
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="border-b border-border bg-background-secondary text-xs font-semibold text-text-secondary">
            <tr>
              <th scope="col" className="px-2 py-2.5 sm:px-4">{p.colConfidence}</th>
              <th scope="col" className="px-2 py-2.5 sm:px-4 text-right">{p.colGames}</th>
              <th scope="col" className="px-2 py-2.5 sm:px-4 text-right">{p.colModelSaid}</th>
              <th scope="col" className="px-2 py-2.5 sm:px-4 text-right">{p.colHitRate}</th>
              <th scope="col" className="px-2 py-2.5 sm:px-4 text-right">{p.backtestGap}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-light">
            {table.bands.map((b) => (
              <tr key={b.label} className="transition-colors hover:bg-background-tertiary">
                <td className="whitespace-nowrap px-2 py-2.5 sm:px-4 font-medium tabular-nums text-text-primary">{b.label}</td>
                <td className="px-2 py-2.5 sm:px-4 text-right tabular-nums text-text-secondary">{b.games}</td>
                <td className="px-2 py-2.5 sm:px-4 text-right tabular-nums text-text-secondary">{pct(b.mean_confidence)}</td>
                <td className="px-2 py-2.5 sm:px-4 text-right font-semibold tabular-nums text-text-primary">{pct(b.accuracy)}</td>
                <td className="px-2 py-2.5 sm:px-4 text-right tabular-nums text-text-secondary">{gap(b)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="border-t border-border bg-background-secondary px-4 py-2.5 text-xs tabular-nums text-text-secondary">
        {fill(p.backtestFooter, { games: table.games, acc: pct(table.accuracy), ece: (table.ece * 100).toFixed(1) })}
      </p>
    </Card>
  );
}
