import { useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { useLanguage } from "../../context/useLanguage";
import type { NavGroup, NavLink } from "./navigation";
import { useDismiss } from "./useDismiss";

/** The pages of one menu group, shared by the header drop-down and the phone page menu. */
export function NavLinkList({
  group,
  active,
  onSelect,
  large = false,
}: {
  group: NavGroup;
  active: NavLink | null;
  onSelect: (link: NavLink) => void;
  /** Taller rows for touch. */
  large?: boolean;
}) {
  const { t } = useLanguage();
  return (
    <ul>
      {group.links.map((link) => {
        const current = link === active;
        return (
          <li key={link.labelKey} className={link.divided ? "mt-1.5 border-t border-border-light pt-1.5" : ""}>
            <button
              type="button"
              aria-current={current ? "page" : undefined}
              onClick={() => onSelect(link)}
              className={`flex w-full flex-col justify-center rounded px-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus ${
                large ? "min-h-14 py-2" : "py-2"
              } ${current ? "bg-accent-blue-50" : "hover:bg-background-tertiary"}`}
            >
              <span className={`font-semibold text-text-primary ${large ? "text-base" : "text-sm"}`}>{t.menu[link.labelKey]}</span>
              {link.descKey && <span className="text-xs text-text-secondary">{t.menu[link.descKey]}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Desktop header entry: a button that opens the group's pages under it. */
export function NavMenu({
  group,
  active,
  isActive,
  onSelect,
}: {
  group: NavGroup;
  active: NavLink | null;
  isActive: boolean;
  onSelect: (link: NavLink) => void;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  useDismiss(open, wrapRef, () => setOpen(false));

  // Arrow keys open the menu and walk through its pages.
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    if (!open) {
      setOpen(true);
      return;
    }
    const buttons = Array.from(wrapRef.current?.querySelectorAll("button") ?? []);
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = at + (e.key === "ArrowDown" ? 1 : -1);
    buttons[(next + buttons.length) % buttons.length]?.focus();
  };

  return (
    <div ref={wrapRef} className="relative" onKeyDown={onKeyDown}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex h-10 items-center gap-1 rounded px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus ${
          open || isActive ? "text-text-primary" : "text-text-secondary hover:text-text-primary"
        } ${open ? "bg-accent-blue-50" : ""}`}
      >
        {t.menu[group.labelKey]}
        <ChevronDown
          size={16}
          strokeWidth={1.5}
          aria-hidden="true"
          className={`transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open && (
        <div
          id={panelId}
          className="absolute left-0 top-full z-dropdown mt-2 w-64 rounded-md border border-border-light bg-background-primary p-2 shadow-md"
        >
          <NavLinkList
            group={group}
            active={active}
            onSelect={(link) => {
              setOpen(false);
              onSelect(link);
            }}
          />
        </div>
      )}
    </div>
  );
}
