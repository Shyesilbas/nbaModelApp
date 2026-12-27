import { UserRound, type LucideIcon } from "lucide-react";
import { useLanguage } from "../../context/useLanguage";
import { NAV_GROUPS, type NavLink } from "./navigation";

/** Phone navigation: a fixed bar at the bottom with the four menu groups and the profile. */
export default function MobileTabBar({
  activeGroupId,
  profileActive,
  onSelect,
  onProfile,
}: {
  activeGroupId: string | null;
  profileActive: boolean;
  onSelect: (link: NavLink) => void;
  onProfile: () => void;
}) {
  const { t, language } = useLanguage();
  const tr = language === "tr";

  const slot = (key: string, label: string, Icon: LucideIcon, active: boolean, onClick: () => void) => (
    <button
      key={key}
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={`flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus ${
        active ? "text-text-primary" : "text-text-secondary hover:text-text-primary"
      }`}
    >
      <Icon size={22} strokeWidth={1.5} aria-hidden="true" />
      <span className="max-w-full truncate px-1">{label}</span>
    </button>
  );

  return (
    <nav
      aria-label={tr ? "Ana gezinme (mobil)" : "Main navigation (mobile)"}
      className="fixed inset-x-0 bottom-0 z-header flex border-t border-border-light bg-background-page lg:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      {NAV_GROUPS.map((g) => slot(g.id, t.menu[g.labelKey], g.icon, g.id === activeGroupId, () => onSelect(g.links[0])))}
      {slot("profile", t.menu.profile, UserRound, profileActive, onProfile)}
    </nav>
  );
}
