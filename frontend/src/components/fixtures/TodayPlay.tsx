import { BarChart3, ChevronRight, Target, Users, type LucideIcon } from "lucide-react";
import { useLanguage } from "../../context/useLanguage";

/** Plain sidebar section matching SeasonLeadersCard, linking into the three daily coin games. */
export function TodayPlay({
  openGames,
  onOpenPickem,
  onOpenDraft,
  onOpenStatPick,
}: {
  /** Today's games that have not started (picks still open). */
  openGames: number;
  onOpenPickem?: () => void;
  onOpenDraft?: () => void;
  onOpenStatPick?: () => void;
}) {
  const { t, language } = useLanguage();
  const tr = language === "tr";

  const items: { title: string; sub: string; Icon: LucideIcon; onOpen?: () => void }[] = [
    {
      title: t.menu.pickem,
      sub: t.menu.pickemDesc,
      Icon: Target,
      onOpen: onOpenPickem,
    },
    {
      title: t.menu.draft,
      sub: t.menu.draftDesc,
      Icon: Users,
      onOpen: onOpenDraft,
    },
    {
      title: t.menu.statPick,
      sub: t.menu.statPickDesc,
      Icon: BarChart3,
      onOpen: onOpenStatPick,
    },
  ].filter((i) => Boolean(i.onOpen));

  if (items.length === 0) return null;

  return (
    <section className="space-y-3" aria-label={tr ? "Bugünkü oyunlar" : "Play today"}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold text-text-primary">{tr ? "Bugünkü oyunlar" : "Play today"}</h2>
        {openGames > 0 && (
          <span className="inline-flex items-center gap-1.5 text-xs tabular-nums text-text-secondary">
            <span className="h-1.5 w-1.5 rounded-full bg-status-success" aria-hidden="true" />
            {tr ? `${openGames} açık` : `${openGames} open`}
          </span>
        )}
      </div>
      <ul className="divide-y divide-border-light border-t border-border-light">
        {items.map(({ title, sub, Icon, onOpen }) => (
          <li key={title}>
            <button
              type="button"
              onClick={onOpen}
              className="group flex w-full cursor-pointer items-center gap-3 rounded py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
            >
              <Icon
                size={16}
                strokeWidth={1.5}
                className="shrink-0 text-text-secondary transition-colors group-hover:text-text-primary"
                aria-hidden="true"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-text-primary group-hover:underline">{title}</span>
                <span className="block truncate text-xs text-text-secondary">{sub}</span>
              </span>
              <ChevronRight
                size={16}
                strokeWidth={1.5}
                className="shrink-0 text-text-muted transition-colors group-hover:text-text-primary"
                aria-hidden="true"
              />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
