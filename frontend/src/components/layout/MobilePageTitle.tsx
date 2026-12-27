import { useId, useRef, useState } from "react";
import { ArrowLeft, ChevronDown } from "lucide-react";
import { useLanguage } from "../../context/useLanguage";
import { NavLinkList } from "./NavMenu";
import type { NavGroup, NavLink } from "./navigation";
import { useDismiss } from "./useDismiss";

/**
 * Phone header title. A page of a menu group opens the group's other pages from its title; a detail
 * page (`onBack`) gets a back arrow instead.
 */
export function MobilePageTitle({
  title,
  group,
  active,
  onSelect,
  onBack,
}: {
  title: string;
  group: NavGroup | null;
  active: NavLink | null;
  onSelect: (link: NavLink) => void;
  onBack?: () => void;
}) {
  const { language } = useLanguage();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  useDismiss(open, wrapRef, () => setOpen(false));

  if (onBack) {
    return (
      <div className="flex min-w-0 flex-1 items-center gap-1 lg:hidden">
        <button
          type="button"
          onClick={onBack}
          aria-label={language === "tr" ? "Geri" : "Back"}
          className="-ml-2 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
        >
          <ArrowLeft size={20} strokeWidth={1.5} aria-hidden="true" />
        </button>
        <span className="truncate text-lg font-bold text-text-primary">{title}</span>
      </div>
    );
  }

  if (!group) {
    return <span className="min-w-0 flex-1 truncate text-lg font-bold text-text-primary lg:hidden">{title}</span>;
  }

  return (
    <div ref={wrapRef} className="min-w-0 flex-1 lg:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-10 max-w-full items-center gap-1 rounded text-lg font-bold text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
      >
        <span className="truncate">{title}</span>
        <ChevronDown
          size={20}
          strokeWidth={1.5}
          aria-hidden="true"
          className={`shrink-0 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <>
          <div aria-hidden="true" onClick={() => setOpen(false)} className="fixed inset-x-0 bottom-0 top-14 bg-black/60" />
          <div
            id={panelId}
            className="absolute inset-x-0 top-full rounded-b-md border-b border-border-light bg-background-primary p-2 shadow-md"
          >
            <NavLinkList
              large
              group={group}
              active={active}
              onSelect={(link) => {
                setOpen(false);
                onSelect(link);
              }}
            />
          </div>
        </>
      )}
    </div>
  );
}
