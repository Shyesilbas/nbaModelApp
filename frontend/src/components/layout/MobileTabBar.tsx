import { useEffect, useState, type ReactNode } from "react";
import { MoreHorizontal, X } from "lucide-react";

export interface MobileTabItem {
  id: string;
  label: string;
  section: string | null;
  icon: ReactNode;
}

interface Props {
  items: MobileTabItem[];
  /** Tabs that get their own slot in the bar, in order; the rest open from "More". */
  primary: { id: string; short: string; icon: ReactNode }[];
  active: string;
  tr: boolean;
  onSelect: (id: string) => void;
}

/** Phone navigation: a fixed bar at the bottom with the main tabs and a "More" sheet for the rest. */
export default function MobileTabBar({ items, primary, active, tr, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  const byId = new Map(items.map((item) => [item.id, item]));
  const primaryIds = new Set(primary.map((p) => p.id));
  const rest = items.filter((item) => !primaryIds.has(item.id));
  const moreActive = rest.some((item) => item.id === active);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const pick = (id: string) => {
    setOpen(false);
    onSelect(id);
    window.scrollTo({ top: 0 });
  };

  const slot = (key: string, label: string, icon: ReactNode, isActive: boolean, onClick: () => void, expanded?: boolean) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      aria-current={isActive && expanded === undefined ? "page" : undefined}
      aria-expanded={expanded}
      className={`flex h-14 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus ${
        isActive ? "text-accent-blue" : "text-text-tertiary hover:text-text-primary"
      }`}
    >
      {icon}
      <span className="max-w-full truncate px-1">{label}</span>
    </button>
  );

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-modal lg:hidden" role="dialog" aria-modal="true" aria-label={tr ? "Diğer sayfalar" : "More pages"}>
          <button type="button" aria-label={tr ? "Kapat" : "Close"} className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-x-0 bottom-0 rounded-t-md border-t border-border-light bg-background-primary pb-4 shadow-md">
            <div className="flex items-center justify-between px-4 pb-1 pt-3">
              <p className="text-sm font-semibold text-text-primary">{tr ? "Diğer sayfalar" : "More pages"}</p>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={tr ? "Kapat" : "Close"}
                className="flex h-10 w-10 items-center justify-center rounded text-text-secondary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
              >
                <X size={20} strokeWidth={1.5} />
              </button>
            </div>
            <ul>
              {rest.map((item, i) => (
                <li key={item.id}>
                  {item.section && i > 0 && <p className="px-4 pb-1 pt-3 text-xs font-medium text-text-tertiary">{item.section}</p>}
                  <button
                    type="button"
                    onClick={() => pick(item.id)}
                    aria-current={item.id === active ? "page" : undefined}
                    className={`flex h-12 w-full items-center gap-3 px-4 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus ${
                      item.id === active ? "bg-accent-blue-50 text-accent-blue-800" : "text-text-primary hover:bg-background-tertiary"
                    }`}
                  >
                    <span className="text-text-secondary">{item.icon}</span>
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <nav
        aria-label={tr ? "Ana gezinme (mobil)" : "Main navigation (mobile)"}
        className="fixed inset-x-0 bottom-0 z-header flex border-t border-border-light bg-background-primary lg:hidden"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        {primary.map(({ id, short, icon }) => (byId.has(id) ? slot(id, short, icon, active === id, () => pick(id)) : null))}
        {slot("more", tr ? "Daha fazla" : "More", <MoreHorizontal size={20} strokeWidth={1.5} />, moreActive || open, () => setOpen((v) => !v), open)}
      </nav>
    </>
  );
}
