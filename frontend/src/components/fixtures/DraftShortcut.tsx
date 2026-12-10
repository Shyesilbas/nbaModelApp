import type { ReactNode } from "react";
import { ChevronRight, ListChecks, Users } from "lucide-react";
import { useLanguage } from "../../context/useLanguage";

/** One card-sized button opening a game page. */
function Shortcut({ icon, title, text, onOpen }: { icon: ReactNode; title: string; text: string; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex w-full items-center gap-3 rounded border border-border-light bg-background-primary p-4 text-left shadow-sm transition-colors hover:border-accent-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded bg-accent-blue-50 text-accent-blue-800">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-text-primary">{title}</span>
        <span className="block text-xs text-text-secondary">{text}</span>
      </span>
      <ChevronRight size={16} strokeWidth={1.5} className="shrink-0 text-text-tertiary" aria-hidden />
    </button>
  );
}

/** Button above the season leaders that opens the daily draft page. */
export function DraftShortcut({ onOpen }: { onOpen: () => void }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  return (
    <Shortcut
      onOpen={onOpen}
      icon={<Users size={20} strokeWidth={1.5} aria-hidden />}
      title={tr ? "Günlük Draft" : "Daily Draft"}
      text={tr ? "Bu geceki maçlardan 5 oyuncu seç, fantezi puanı topla." : "Pick 5 players from tonight's games and score fantasy points."}
    />
  );
}

/** Button under the draft shortcut that opens the stat picks page. */
export function StatPickShortcut({ onOpen }: { onOpen: () => void }) {
  const { language } = useLanguage();
  const tr = language === "tr";
  return (
    <Shortcut
      onOpen={onOpen}
      icon={<ListChecks size={20} strokeWidth={1.5} aria-hidden />}
      title={tr ? "İstatistik Tahmini" : "Stat Picks"}
      text={tr ? "Dört hedefe birer oyuncu seç, 3 tutarsa coin kazan." : "Pick a player for four targets, hit 3 to win coins."}
    />
  );
}
