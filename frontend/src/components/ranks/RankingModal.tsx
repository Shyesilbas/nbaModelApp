import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Search, X } from "lucide-react";
import { formatRank } from "../../lib/leagueRanks";
import { useLanguage } from "../../context/useLanguage";

export interface RankingEntry {
  id: string;
  name: string;
  sub?: string;
  avatar: ReactNode;
  value: string;
  rank: number | null;
}

interface RankingModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description: string;
  /** Ranked rows, best first. */
  entries: RankingEntry[];
  /** The page's own team or player; shown below the list when it did not qualify. */
  highlight?: RankingEntry | null;
  onSelect?: (id: string) => void;
}

function Row({ entry, active, onSelect }: { entry: RankingEntry; active: boolean; onSelect?: (id: string) => void }) {
  const tr = useLanguage().language === "tr";
  const body = (
    <>
      <span className={`w-9 shrink-0 text-right text-xs tabular-nums ${active ? "font-semibold" : "text-text-muted"}`}>
        {formatRank(entry.rank, tr)}
      </span>
      <span className="shrink-0">{entry.avatar}</span>
      <span className="min-w-0 flex-1">
        <span className={`line-clamp-2 text-sm ${active ? "font-semibold" : "text-text-primary"}`}>{entry.name}</span>
        {entry.sub && <span className="block text-xs text-text-muted">{entry.sub}</span>}
      </span>
      <span className={`shrink-0 text-sm tabular-nums ${active ? "font-semibold" : "font-medium text-text-primary"}`}>
        {entry.value}
      </span>
    </>
  );
  const tone = active ? "bg-accent-blue-50 text-accent-blue-800" : "";
  const layout = "flex w-full items-center gap-3 rounded px-2.5 py-2 text-left";
  return onSelect && !active ? (
    <button
      type="button"
      onClick={() => onSelect(entry.id)}
      className={`${layout} cursor-pointer transition-colors hover:bg-background-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus`}
    >
      {body}
    </button>
  ) : (
    <div className={`${layout} ${tone}`} aria-current={active ? "true" : undefined}>
      {body}
    </div>
  );
}

/** Full league ranking of one stat in a right-side drawer, current team or player scrolled into view. */
export function RankingModal({ isOpen, onClose, title, description, entries, highlight, onSelect }: RankingModalProps) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const activeRef = useRef<HTMLLIElement>(null);
  const [queryState, setQueryState] = useState<{ title: string; q: string }>({ title: "", q: "" });
  const query = queryState.title === title ? queryState.q : "";
  const setQuery = (q: string) => setQueryState({ title, q });
  const highlightRanked = highlight != null && entries.some((e) => e.id === highlight.id);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter(
      (e) => e.name.toLowerCase().includes(q) || (e.sub?.toLowerCase().includes(q) ?? false)
    );
  }, [entries, query]);

  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen && !query) {
      const frame = requestAnimationFrame(() => activeRef.current?.scrollIntoView({ block: "center" }));
      return () => cancelAnimationFrame(frame);
    }
  }, [isOpen, title, query]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-modal flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <button
        type="button"
        aria-label={tr ? "Kapat" : "Close"}
        onClick={onClose}
        className="fixed inset-0 bg-black/40"
      />
      <aside className="relative flex h-full w-full max-w-md flex-col border-l border-border bg-background-primary shadow-md">
        <div className="flex items-start justify-between gap-3 border-b border-border-light px-5 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-text-primary">{title}</h2>
            {description && <p className="mt-0.5 text-xs tabular-nums text-text-muted">{description}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={tr ? "Kapat" : "Close"}
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded text-text-secondary transition-colors hover:bg-background-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
          >
            <X size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        {entries.length > 10 && (
          <div className="border-b border-border-light px-5 py-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-text-secondary" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={tr ? "Listede ara..." : "Filter list..."}
                aria-label={tr ? "Listede ara" : "Filter list"}
                className="h-9 w-full rounded border border-border-light bg-background-primary pl-8 pr-7 text-xs text-text-primary outline-none transition-colors placeholder:text-text-muted hover:border-card-border-hover focus:border-border-focus"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label={tr ? "Temizle" : "Clear"}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-text-secondary hover:text-text-primary"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-3 py-2">
          {filtered.length === 0 ? (
            <p className="py-8 text-center text-sm text-text-secondary">
              {entries.length === 0
                ? tr
                  ? "Bu istatistikte sıralamaya giren yok."
                  : "No one qualifies for this ranking yet."
                : tr
                  ? "Eşleşen kayıt yok."
                  : "No matching entries."}
            </p>
          ) : (
            <ol className="space-y-0.5">
              {filtered.map((entry) => {
                const active = entry.id === highlight?.id;
                return (
                  <li key={entry.id} ref={active ? activeRef : undefined}>
                    <Row entry={entry} active={active} onSelect={onSelect} />
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        {highlight && !highlightRanked && (
          <div className="border-t border-border-light px-3 py-3">
            <p className="mb-1 px-2.5 text-xs text-text-muted">
              {tr ? "Sıralama barajının altında" : "Below the ranking qualifier"}
            </p>
            <Row entry={highlight} active />
          </div>
        )}
      </aside>
    </div>
  );
}
