import { Skeleton } from "../common";
import type { SeasonAverages } from "../player/types";
import { type Metric } from "./metrics";

/* ─────────── Comparison Row & Leader Helper ─────────── */

export function CompareRow({
  metric,
  s1,
  s2,
  lead,
}: {
  metric: Metric;
  s1: SeasonAverages | null;
  s2: SeasonAverages | null;
  lead: 1 | 2 | null;
}) {
  const v1 = s1?.[metric.key] ?? null;
  const v2 = s2?.[metric.key] ?? null;
  const sub1 = metric.subFormat ? metric.subFormat(s1) : null;
  const sub2 = metric.subFormat ? metric.subFormat(s2) : null;

  const showBars = !metric.informational && v1 != null && v2 != null && v1 >= 0 && v2 >= 0 && Math.max(v1, v2) > 0;
  const max = showBars ? Math.max(v1, v2) : 1;

  const valClass = (side: 1 | 2, val: number | null) => {
    if (val == null) return "text-text-muted";
    if (lead === side) return "font-semibold text-accent-blue";
    if (metric.informational) return "font-medium text-text-primary";
    return "font-medium text-text-secondary";
  };

  return (
    <div className="grid grid-cols-[1fr_116px_1fr] items-center gap-2 px-3.5 py-2 transition-colors hover:bg-background-tertiary sm:grid-cols-[1fr_140px_1fr] sm:gap-3">
      {/* Player 1 Side */}
      <div className="flex items-center justify-end gap-2.5">
        {showBars && v1 != null && (
          <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-background-tertiary sm:flex sm:justify-end md:w-28 lg:w-36">
            <div
              className={`h-full rounded-full ${lead === 1 ? "bg-accent-blue" : "bg-border"}`}
              style={{ width: `${v1 > 0 ? Math.max(6, Math.min(100, Math.round((v1 / max) * 100))) : 0}%` }}
            />
          </div>
        )}
        <div className="text-right tabular-nums">
          <span className={`text-sm ${valClass(1, v1)}`}>{v1 == null ? "—" : metric.format(v1)}</span>
          {sub1 && <span className="ml-1.5 hidden text-xs text-text-muted md:inline">({sub1})</span>}
        </div>
      </div>

      {/* Center Metric Label */}
      <div className="text-center">
        <span className="inline-block text-xs font-medium text-text-secondary">
          <span className={metric.mobileLabel ? "hidden sm:inline" : undefined}>{metric.label}</span>
          {metric.mobileLabel && <span className="sm:hidden">{metric.mobileLabel}</span>}
        </span>
      </div>

      {/* Player 2 Side */}
      <div className="flex items-center justify-start gap-2.5">
        <div className="text-left tabular-nums">
          <span className={`text-sm ${valClass(2, v2)}`}>{v2 == null ? "—" : metric.format(v2)}</span>
          {sub2 && <span className="ml-1.5 hidden text-xs text-text-muted md:inline">({sub2})</span>}
        </div>
        {showBars && v2 != null && (
          <div className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-background-tertiary sm:flex md:w-28 lg:w-36">
            <div
              className={`h-full rounded-full ${lead === 2 ? "bg-accent-blue" : "bg-border"}`}
              style={{ width: `${v2 > 0 ? Math.max(6, Math.min(100, Math.round((v2 / max) * 100))) : 0}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
export function CompareSkeleton({ label }: { label: string }) {
  return (
    <div className="space-y-4" aria-busy="true" aria-label={label}>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <Skeleton className="h-24 w-full rounded" />
        <Skeleton className="h-10 w-14 rounded" />
        <Skeleton className="h-24 w-full rounded" />
      </div>
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-8 w-72 rounded" />
        <Skeleton className="hidden h-4 w-48 rounded md:block" />
      </div>
      <Skeleton className="h-96 w-full rounded" />
    </div>
  );
}
