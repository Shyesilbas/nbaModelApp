import { useEffect, useRef, type ReactNode } from "react";
import { Modal } from "../common";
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
  const layout = "flex w-full items-center gap-3 rounded px-2 py-1.5 text-left";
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

/** Full league ranking of one stat, the current team or player highlighted and scrolled into view. */
export function RankingModal({ isOpen, onClose, title, description, entries, highlight, onSelect }: RankingModalProps) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const activeRef = useRef<HTMLLIElement>(null);
  const highlightRanked = highlight != null && entries.some((e) => e.id === highlight.id);

  useEffect(() => {
    if (isOpen) activeRef.current?.scrollIntoView({ block: "center" });
  }, [isOpen, title]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} description={description} maxWidth="md">
      {entries.length === 0 ? (
        <p className="py-6 text-center text-sm text-text-secondary">
          {tr ? "Bu istatistikte sıralamaya giren yok." : "No one qualifies for this ranking yet."}
        </p>
      ) : (
        <ol className="-mx-2 max-h-96 overflow-y-auto">
          {entries.map((entry) => {
            const active = entry.id === highlight?.id;
            return (
              <li key={entry.id} ref={active ? activeRef : undefined}>
                <Row entry={entry} active={active} onSelect={onSelect} />
              </li>
            );
          })}
        </ol>
      )}
      {highlight && !highlightRanked && (
        <div className="mt-3 border-t border-border-light pt-3">
          <p className="mb-1 text-xs text-text-muted">
            {tr ? "Sıralama barajının altında" : "Below the ranking qualifier"}
          </p>
          <div className="-mx-2">
            <Row entry={highlight} active />
          </div>
        </div>
      )}
    </Modal>
  );
}
