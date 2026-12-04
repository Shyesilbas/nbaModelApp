import { formatRank } from "../../lib/leagueRanks";
import { useLanguage } from "../../context/useLanguage";

export interface StatRankItem {
  key: string;
  label: string;
  /** Full name, read by screen readers and shown as the ranking title. */
  longLabel: string;
  value: string;
  rank: number | null;
}

export interface StatRankGroup {
  /** Group heading; omit for an unlabelled row. */
  title?: string;
  key: string;
  items: StatRankItem[];
}

interface StatRankGridProps {
  groups: StatRankGroup[];
  /** Tailwind grid columns for one group, e.g. "grid-cols-3 sm:grid-cols-6". */
  columns: string;
  onSelect: (key: string) => void;
}

/** Stat value with the league rank under it; each cell opens the full league ranking. */
export function StatRankGrid({ groups, columns, onSelect }: StatRankGridProps) {
  const { language } = useLanguage();
  const tr = language === "tr";
  return (
    <div className="divide-y divide-border-light">
      {groups.map((group) => (
        <section key={group.key} className="py-3 first:pt-0 last:pb-0">
          {group.title && <h3 className="mb-1.5 text-xs font-medium text-text-secondary">{group.title}</h3>}
          <ul className={`grid gap-1 ${columns}`}>
            {group.items.map((item) => (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => onSelect(item.key)}
                  aria-label={`${item.longLabel}: ${item.value}, ${
                    item.rank != null
                      ? tr ? `ligde ${item.rank}.` : `ranked ${formatRank(item.rank, false)} in the league`
                      : tr ? "sıralama barajı altında" : "not qualified for a rank"
                  }`}
                  className="flex w-full cursor-pointer flex-col items-center rounded px-1 py-1.5 text-center transition-colors hover:bg-background-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
                >
                  <span className="max-w-full truncate text-xs text-text-muted">{item.label}</span>
                  <span className="text-base font-semibold tabular-nums text-text-primary">{item.value}</span>
                  <span className={`text-xs tabular-nums ${item.rank != null ? "font-medium text-accent-blue" : "text-text-muted"}`}>
                    {formatRank(item.rank, tr)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
