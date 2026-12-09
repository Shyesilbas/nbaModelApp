import { ChevronRight, Users } from "lucide-react";
import { useLanguage } from "../../context/useLanguage";

/** Button under the season leaders that opens the daily draft page. */
export function DraftShortcut({ onOpen }: { onOpen: () => void }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-3 rounded border border-border-light bg-background-primary p-4 text-left shadow-sm transition-colors hover:border-accent-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-accent-blue-50 text-accent-blue-800">
        <Users size={20} strokeWidth={1.5} aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-text-primary">{tr ? "Günlük Draft" : "Daily Draft"}</span>
        <span className="block text-xs text-text-secondary">
          {tr ? "Bu geceki maçlardan 5 oyuncu seç, fantezi puanı topla." : "Pick 5 players from tonight's games and score fantasy points."}
        </span>
      </span>
      <ChevronRight size={16} strokeWidth={1.5} className="shrink-0 text-text-tertiary" aria-hidden />
    </button>
  );
}
