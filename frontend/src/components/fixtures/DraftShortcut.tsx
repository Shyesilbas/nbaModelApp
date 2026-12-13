import type { ReactNode } from "react";
import { ListChecks, Target, Users } from "lucide-react";
import { Card } from "../common";
import { useLanguage } from "../../context/useLanguage";

interface ShortcutItem {
  id: string;
  icon: ReactNode;
  title: string;
  sub: string;
  onOpen: () => void;
}

/** Compact 3-up horizontal shortcut strip for Prediction Game, Daily Draft, and Stat Picks. */
export function DraftShortcut({
  onOpenPickem,
  onOpenDraft,
  onOpenStatPick,
}: {
  onOpenPickem?: () => void;
  onOpenDraft?: () => void;
  onOpenStatPick?: () => void;
}) {
  const { language } = useLanguage();
  const tr = language === "tr";

  const items: ShortcutItem[] = [];
  if (onOpenPickem) {
    items.push({
      id: "pickem",
      icon: <Target size={16} strokeWidth={1.5} aria-hidden />,
      title: tr ? "Tahmin" : "Picks",
      sub: tr ? "Kazananı bil" : "Pick winners",
      onOpen: onOpenPickem,
    });
  }
  if (onOpenDraft) {
    items.push({
      id: "draft",
      icon: <Users size={16} strokeWidth={1.5} aria-hidden />,
      title: "Draft",
      sub: tr ? "5 oyuncu seç" : "Pick 5 players",
      onOpen: onOpenDraft,
    });
  }
  if (onOpenStatPick) {
    items.push({
      id: "stat-pick",
      icon: <ListChecks size={16} strokeWidth={1.5} aria-hidden />,
      title: tr ? "Stat Pick" : "Stat Picks",
      sub: tr ? "4 hedef tuttur" : "Hit 4 targets",
      onOpen: onOpenStatPick,
    });
  }

  if (items.length === 0) return null;

  return (
    <Card padding="none" className="overflow-hidden">
      <div className={`grid divide-x divide-border-light ${items.length === 3 ? "grid-cols-3" : items.length === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={item.onOpen}
            className="flex cursor-pointer flex-col items-center justify-center gap-1 px-2 py-3 text-center transition-colors duration-150 hover:bg-background-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus"
          >
            <span className="text-accent-blue">{item.icon}</span>
            <span className="text-xs font-semibold text-text-primary">{item.title}</span>
            <span className="truncate max-w-full text-xs text-text-muted">{item.sub}</span>
          </button>
        ))}
      </div>
    </Card>
  );
}
