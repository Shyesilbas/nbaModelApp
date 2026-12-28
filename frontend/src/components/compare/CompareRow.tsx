import { Skeleton } from "../common";
import type { SeasonAverages } from "../player/types";
import { type Metric } from "./metrics";

/** One mirrored head-to-head stat row with proportional bars and crisp leader typography. */
export function CompareRow({
  metric,
  s1,
  s2,
  lead,
  color1,
  color2,
  compact = false,
}: {
  metric: Metric;
  s1: SeasonAverages | null;
  s2: SeasonAverages | null;
  lead: 1 | 2 | null;
  color1?: string;
  color2?: string;
  /** Tighter spacing and shorter bars when two stat columns sit side-by-side. */
  compact?: boolean;
}) {
  const v1 = s1?.[metric.key] ?? null;
  const v2 = s2?.[metric.key] ?? null;
  const sub1 = metric.subFormat ? metric.subFormat(s1) : null;
  const sub2 = metric.subFormat ? metric.subFormat(s2) : null;

  const showBars = !metric.informational && v1 != null && v2 != null && v1 >= 0 && v2 >= 0 && Math.max(v1, v2) > 0;
  const max = showBars ? Math.max(v1, v2) : 1;
  const pctWidth = (v: number) => `${v > 0 ? Math.max(8, Math.min(100, Math.round((v / max) * 100))) : 0}%`;

  const valClass = (side: 1 | 2, val: number | null) => {
    if (val == null) return "text-xs text-text-muted";
    if (lead === side) return compact ? "text-sm font-bold text-text-primary" : "text-base font-bold text-text-primary";
    if (metric.informational) return "text-xs font-medium text-text-primary";
    return "text-xs font-medium text-text-secondary";
  };

  return (
    <div
      className={`grid items-center gap-2 ${
        compact
          ? "grid-cols-[1fr_100px_1fr] py-1.5 sm:grid-cols-[1fr_118px_1fr] sm:gap-3"
          : "grid-cols-[1fr_108px_1fr] py-2.5 sm:grid-cols-[1fr_148px_1fr] sm:gap-4"
      }`}
    >
      {/* Player 1 Side */}
      <div className="flex items-center justify-end gap-2.5">
        {showBars && v1 != null && (
          <div
            className={`hidden h-1.5 flex-1 overflow-hidden rounded-full bg-background-tertiary sm:flex sm:justify-end ${
              compact ? "max-w-32" : "max-w-44"
            }`}
          >
            <div
              className={`h-full rounded-full transition-all duration-150 ${lead === 1 ? "" : "bg-border"}`}
              style={{
                width: pctWidth(v1),
                backgroundColor: lead === 1 ? color1 : undefined,
              }}
            />
          </div>
        )}
        <div className="shrink-0 text-right tabular-nums">
          <span className={valClass(1, v1)}>{v1 == null ? "—" : metric.format(v1)}</span>
          {sub1 && <span className="ml-1 hidden text-xs text-text-muted xl:inline">({sub1})</span>}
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
        <div className="shrink-0 text-left tabular-nums">
          <span className={valClass(2, v2)}>{v2 == null ? "—" : metric.format(v2)}</span>
          {sub2 && <span className="ml-1 hidden text-xs text-text-muted xl:inline">({sub2})</span>}
        </div>
        {showBars && v2 != null && (
          <div
            className={`hidden h-1.5 flex-1 overflow-hidden rounded-full bg-background-tertiary sm:flex ${
              compact ? "max-w-32" : "max-w-44"
            }`}
          >
            <div
              className={`h-full rounded-full transition-all duration-150 ${lead === 2 ? "" : "bg-border"}`}
              style={{
                width: pctWidth(v2),
                backgroundColor: lead === 2 ? color2 : undefined,
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}

export function CompareSkeleton({ label }: { label: string }) {
  return (
    <div className="space-y-6" aria-busy="true" aria-label={label}>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-4 border-b border-border-light pb-6">
        <Skeleton className="h-16 w-full rounded" />
        <Skeleton className="h-12 w-16 rounded" />
        <Skeleton className="h-16 w-full rounded" />
      </div>
      <Skeleton className="h-8 w-72 rounded" />
      <div className="space-y-2">
        {Array.from({ length: 10 }, (_, i) => (
          <Skeleton key={i} className="h-10 w-full rounded" />
        ))}
      </div>
    </div>
  );
}
