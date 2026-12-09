import { useLanguage } from "../../context/useLanguage";
import type { LiveStatus } from "../../api/liveGame";
import { periodLabel, shortStatusText, statusText } from "./playText";

/** Live state for rows and the game hero: pulsing dot, "Live", period and clock. */
export function LiveStatusLabel({
  status,
  stacked = false,
  compact = false,
}: {
  status: LiveStatus;
  stacked?: boolean;
  /** One short line for fixture rows: pulsing dot plus period and clock, no "Live" word. */
  compact?: boolean;
}) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const live = status.state === "in";
  if (compact) {
    return (
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium tabular-nums text-status-error-text">
        {live && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-status-error" aria-hidden="true" />}
        <span className={live ? "" : "text-text-secondary"}>{shortStatusText(status, tr)}</span>
      </span>
    );
  }
  return (
    <span
      className={`inline-flex text-sm tabular-nums text-text-secondary ${
        stacked ? "flex-col items-center gap-0.5 text-center" : "items-center gap-1.5"
      }`}
    >
      {live && (
        <span className="inline-flex items-center gap-1.5 font-medium text-status-error-text">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-status-error" aria-hidden="true" />
          {tr ? "Canlı" : "Live"}
        </span>
      )}
      {stacked && live && !status.halftime && !status.endOfPeriod ? (
        <>
          <span>{periodLabel(status.period, tr)}</span>
          <span className="font-medium text-text-primary">{status.clock}</span>
        </>
      ) : (
        <span>{statusText(status, tr)}</span>
      )}
    </span>
  );
}
