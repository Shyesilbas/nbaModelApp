import { BarChart2, CalendarDays, Target, Trophy, type LucideIcon } from "lucide-react";
import type { TranslationKeys } from "../../i18n";

export type MenuKey = keyof TranslationKeys["menu"];

export interface NavLink {
  tab: string;
  /** Second page of a tab (`view` URL parameter), e.g. standings inside the games tab. */
  view?: string;
  labelKey: MenuKey;
  descKey?: MenuKey;
  /** Draws a divider above the link. */
  divided?: boolean;
}

export interface NavGroup {
  id: string;
  labelKey: MenuKey;
  icon: LucideIcon;
  /** The first link is the page the phone bar opens. */
  links: readonly NavLink[];
}

/** Every page reachable from the header menus and the phone navigation, in menu order. */
export const NAV_GROUPS: readonly NavGroup[] = [
  {
    id: "games",
    labelKey: "gameResults",
    icon: CalendarDays,
    links: [
      { tab: "game-results", labelKey: "gameResults", descKey: "gameResultsDesc" },
      { tab: "game-results", view: "standings", labelKey: "standings", descKey: "standingsDesc" },
      { tab: "game-results", view: "cup", labelKey: "cup", descKey: "cupDesc" },
    ],
  },
  {
    id: "league",
    labelKey: "leagueSection",
    icon: Trophy,
    links: [
      { tab: "team-explorer", labelKey: "teamExplorer" },
      { tab: "player-profile", labelKey: "playerProfile" },
      { tab: "player-compare", labelKey: "playerCompare" },
      { tab: "stats", labelKey: "stats" },
      { tab: "injuries", labelKey: "injuries" },
      { tab: "multi-team", labelKey: "tradeDiscovery" },
    ],
  },
  {
    id: "model",
    labelKey: "modelsSection",
    icon: BarChart2,
    links: [
      { tab: "nba-prediction", labelKey: "predictions", descKey: "predictionsDesc" },
      { tab: "paper-trading", labelKey: "paperTrading", descKey: "paperTradingDesc" },
      { tab: "model-changelog", labelKey: "modelChangelog", descKey: "modelChangelogDesc" },
    ],
  },
  {
    id: "play",
    labelKey: "playSection",
    icon: Target,
    links: [
      { tab: "pickem", labelKey: "pickem", descKey: "pickemDesc" },
      { tab: "draft", labelKey: "draft", descKey: "draftDesc" },
      { tab: "stat-pick", labelKey: "statPick", descKey: "statPickDesc" },
      { tab: "leaderboard", labelKey: "leaderboard", divided: true },
      { tab: "docs", labelKey: "docs" },
    ],
  },
];

export const NAV_TABS: ReadonlySet<string> = new Set(NAV_GROUPS.flatMap((g) => g.links.map((l) => l.tab)));

/** Menu group and link of the open page; an unknown `view` falls back to the tab's main page. */
export function findNav(tab: string, view: string | null | undefined): { group: NavGroup | null; link: NavLink | null } {
  for (const group of NAV_GROUPS) {
    const own = group.links.filter((l) => l.tab === tab);
    if (own.length > 0) return { group, link: own.find((l) => l.view === (view ?? undefined)) ?? own[0] };
  }
  return { group: null, link: null };
}
