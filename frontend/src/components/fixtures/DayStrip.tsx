import { CalendarDays, ChevronLeft, ChevronRight, ListOrdered } from "lucide-react";
import { useLanguage } from "../../context/useLanguage";

const SHOWN = 5;
/** Days shown before the selected one, when the season has them. */
const BEFORE = 2;

const ICON_BUTTON =
  "h-10 w-10 sm:h-8 sm:w-8 shrink-0 items-center justify-center rounded text-text-secondary transition-colors hover:bg-background-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:opacity-40";

const shift = (iso: string, days: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** Compact game-day strip around the selected date, with step arrows and a season date picker. */
export function DayStrip({
  dates,
  value,
  counts,
  todayStr,
  onChange,
  onOpenStandings,
}: {
  /** Game days (YYYY-MM-DD), ascending. */
  dates: string[];
  value: string;
  counts: Record<string, number>;
  todayStr: string;
  onChange: (date: string) => void;
  onOpenStandings?: () => void;
}) {
  const { t, language, formatDate } = useLanguage();
  const tr = language === "tr";
  const index = dates.indexOf(value);
  const start = Math.max(0, Math.min(index - BEFORE, dates.length - SHOWN));
  const shown = dates.slice(start, start + SHOWN);
  // Phones show four days: drop the end farther from the selected day.
  const phoneHidden = shown.length < SHOWN ? -1 : value === shown[SHOWN - 1] ? 0 : SHOWN - 1;

  const near: Record<string, string> = {
    [shift(todayStr, -1)]: tr ? "Dün" : "Yesterday",
    [todayStr]: t.common.today,
    [shift(todayStr, 1)]: tr ? "Yarın" : "Tomorrow",
  };
  const countLabel = (date: string) => {
    const n = counts[date] ?? 0;
    return tr ? `${n} maç` : `${n} ${n === 1 ? "game" : "games"}`;
  };

  return (
    <div className="flex min-w-0 items-center gap-0.5">
      <button
        type="button"
        aria-label={t.common.previousDay}
        disabled={index <= 0}
        onClick={() => onChange(dates[index - 1])}
        className={`hidden sm:inline-flex ${ICON_BUTTON}`}
      >
        <ChevronLeft size={16} strokeWidth={1.5} aria-hidden="true" />
      </button>
      <div role="group" aria-label={t.common.date} className="flex min-w-0 items-center gap-1 overflow-x-auto">
        {shown.map((date, i) => {
          const active = date === value;
          const n = counts[date] ?? 0;
          return (
            <button
              key={date}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(date)}
              className={`h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded px-1.5 sm:px-2.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus sm:h-8 ${
                i === phoneHidden ? "hidden sm:inline-flex" : "inline-flex"
              } ${active ? "bg-primary font-semibold text-text-inverse" : "text-text-secondary hover:bg-background-tertiary hover:text-text-primary"}`}
            >
              <span>{near[date] ?? formatDate(date, { day: "numeric", month: "short" })}</span>
              <span className={`tabular-nums ${active ? "text-text-inverse" : "text-text-muted"}`}>{n}</span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        aria-label={t.common.nextDay}
        disabled={index < 0 || index >= dates.length - 1}
        onClick={() => onChange(dates[index + 1])}
        className={`hidden sm:inline-flex ${ICON_BUTTON}`}
      >
        <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
      </button>
      {/* The system's own list opens from the icon: an invisible select lies over it. */}
      <span className={`relative inline-flex focus-within:ring-2 focus-within:ring-border-focus ${ICON_BUTTON}`}>
        <CalendarDays size={16} strokeWidth={1.5} aria-hidden="true" />
        <select
          aria-label={tr ? "Tarih seç" : "Pick a date"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer text-sm opacity-0"
        >
          {dates.map((date) => (
            <option key={date} value={date}>
              {formatDate(date)}, {countLabel(date)}
            </option>
          ))}
        </select>
      </span>
      {onOpenStandings && (
        <button
          type="button"
          aria-label={t.menu.standings}
          title={t.menu.standings}
          onClick={onOpenStandings}
          className={`inline-flex cursor-pointer ${ICON_BUTTON}`}
        >
          <ListOrdered size={16} strokeWidth={1.5} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
