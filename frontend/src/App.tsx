import { useState, useEffect, lazy, Suspense, startTransition, type ReactNode } from "react";
import {
  Search,
  CalendarDays,
  BarChart2,
  Trophy,
  BookOpen,
  Target,
} from "lucide-react";
import GameResults from "./components/GameResults";
import { parseUrlRoute, updateUrlRoute } from "./lib/router";
import { ThemeToggle } from "./components/common/ThemeToggle";
import { LanguageToggle } from "./components/common/LanguageToggle";
import { ErrorBoundary } from "./components/common/ErrorBoundary";
import { Skeleton } from "./components/common/Skeleton";
import { Tabs } from "./components/common/Tabs";
import { useLanguage } from "./context/useLanguage";

const CommandPalette = lazy(() =>
  import("./components/common/CommandPalette").then((m) => ({ default: m.CommandPalette }))
);

const TeamExplorer = lazy(() => import("./components/TeamExplorer"));
const TradeBoard = lazy(() => import("./components/TradeBoard"));
const NbaPrediction = lazy(() => import("./components/NbaPrediction"));
const PlayerPage = lazy(() => import("./components/PlayerPage"));
const PaperTrading = lazy(() => import("./components/PaperTrading"));
const ModelChangelogTab = lazy(() => import("./components/ModelChangelogTab"));
const StatsTab = lazy(() => import("./components/StatsTab"));
const InjuriesTab = lazy(() => import("./components/InjuriesTab"));
const PickemTab = lazy(() => import("./components/PickemTab"));
const DraftTab = lazy(() => import("./components/DraftTab"));
const StatPickTab = lazy(() => import("./components/StatPickTab"));
const LeaderboardTab = lazy(() => import("./components/LeaderboardTab"));
const DocsTab = lazy(() => import("./components/DocsTab"));
const ProfileTab = lazy(() => import("./components/ProfileTab"));
const LegalPage = lazy(() => import("./components/LegalPage"));
import { AccountButton } from "./components/pickem/AccountButton";
import { NotificationBell } from "./components/notifications/NotificationBell";
const PlayerCompare = lazy(() =>
  import("./components/PlayerCompare").then((m) => ({ default: m.PlayerCompare }))
);

import MobileTabBar from "./components/layout/MobileTabBar";
import { SharedCardModal } from "./components/common/SharedCardModal";

type NavGroupId = "games" | "league" | "model" | "play";

const NAV_GROUPS: readonly {
  id: NavGroupId;
  labelKey: "gameResults" | "leagueSection" | "modelsSection" | "playSection";
  icon: ReactNode;
  mobileIcon: ReactNode;
  defaultTab: string;
  tabs: readonly string[];
}[] = [
  {
    id: "games",
    labelKey: "gameResults",
    icon: <CalendarDays size={16} strokeWidth={1.5} />,
    mobileIcon: <CalendarDays size={20} strokeWidth={1.5} />,
    defaultTab: "game-results",
    tabs: ["game-results"],
  },
  {
    id: "league",
    labelKey: "leagueSection",
    icon: <Trophy size={16} strokeWidth={1.5} />,
    mobileIcon: <Trophy size={20} strokeWidth={1.5} />,
    defaultTab: "team-explorer",
    tabs: ["team-explorer", "player-profile", "stats", "injuries", "multi-team"],
  },
  {
    id: "model",
    labelKey: "modelsSection",
    icon: <BarChart2 size={16} strokeWidth={1.5} />,
    mobileIcon: <BarChart2 size={20} strokeWidth={1.5} />,
    defaultTab: "nba-prediction",
    tabs: ["nba-prediction", "paper-trading", "model-changelog"],
  },
  {
    id: "play",
    labelKey: "playSection",
    icon: <Target size={16} strokeWidth={1.5} />,
    mobileIcon: <Target size={20} strokeWidth={1.5} />,
    defaultTab: "pickem",
    tabs: ["pickem", "draft", "stat-pick", "leaderboard"],
  },
];

const TAB_LABEL_KEYS: Record<string, string> = {
  "game-results": "gameResults",
  "team-explorer": "teamExplorer",
  "player-profile": "playerProfile",
  stats: "stats",
  injuries: "injuries",
  "multi-team": "tradeDiscovery",
  "nba-prediction": "predictions",
  "paper-trading": "paperTrading",
  "model-changelog": "modelChangelog",
  pickem: "pickem",
  draft: "draft",
  "stat-pick": "statPick",
  leaderboard: "leaderboard",
  docs: "docs",
};

// Pages opened from inside another page (a button on the player page); the sub-tab bar marks the parent.
const SUB_PAGES: Record<string, { parent: string; labelKey: "playerCompare" }> = {
  "player-compare": { parent: "player-profile", labelKey: "playerCompare" },
};

// "profile", "privacy" and "terms" are reached from the account menu or footer, not the sidebar.
const TAB_IDS: string[] = [
  ...Object.keys(TAB_LABEL_KEYS),
  ...Object.keys(SUB_PAGES),
  "profile",
  "privacy",
  "terms",
];

export default function App() {
  const { t, language } = useLanguage();

  type MenuEntry = { id: string; label: string; section: string | null; icon: ReactNode };
  const primaryMenu: MenuEntry[] = NAV_GROUPS.map((group) => ({
    id: group.id,
    label: t.menu[group.labelKey],
    section: null,
    icon: group.icon,
  }));
  const utilityMenu: MenuEntry[] = [
    {
      id: "docs",
      label: t.menu.docs,
      section: null,
      icon: <BookOpen size={16} strokeWidth={1.5} />,
    },
  ];
  const mobileMenu: MenuEntry[] = [...primaryMenu, ...utilityMenu];

  const [activeTab, setActiveTab] = useState(() => {
    const urlRoute = parseUrlRoute();
    if (TAB_IDS.includes(urlRoute.tab)) return urlRoute.tab;
    const savedTab = sessionStorage.getItem("nba-intel-active-tab");
    return savedTab && TAB_IDS.includes(savedTab) ? savedTab : "game-results";
  });

  const [predictionTarget, setPredictionTarget] = useState<{ home: string; away: string; date: string } | null>(() => {
    const urlRoute = parseUrlRoute();
    if (urlRoute.predictHome && urlRoute.predictAway && urlRoute.predictDate) {
      return { home: urlRoute.predictHome, away: urlRoute.predictAway, date: urlRoute.predictDate };
    }
    return null;
  });

  const [profileTargetPlayerId, setProfileTargetPlayerId] = useState<number | null>(() => {
    return parseUrlRoute().playerId ?? null;
  });

  const [targetTeam, setTargetTeam] = useState<string | null>(() => {
    return parseUrlRoute().team ?? null;
  });

  const [compareP1, setCompareP1] = useState<number | null>(() => {
    const urlRoute = parseUrlRoute();
    return urlRoute.compareP1 ?? null;
  });

  const [compareP2, setCompareP2] = useState<number | null>(() => {
    const urlRoute = parseUrlRoute();
    return urlRoute.compareP2 ?? null;
  });

  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);

  // Global keyboard shortcut for Command Palette (Cmd + K or Ctrl + K)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Sync state changes from popstate (browser back/forward buttons)
  useEffect(() => {
    const handlePopState = () => {
      const route = parseUrlRoute();
      startTransition(() => {
        if (TAB_IDS.includes(route.tab)) {
          setActiveTab(route.tab);
        }
        setProfileTargetPlayerId(route.playerId ?? null);
        setTargetTeam(route.team ?? null);
        setCompareP1(route.compareP1 ?? null);
        setCompareP2(route.compareP2 ?? null);
        if (route.predictHome && route.predictAway && route.predictDate) {
          setPredictionTarget({
            home: route.predictHome,
            away: route.predictAway,
            date: route.predictDate,
          });
        } else {
          setPredictionTarget(null);
        }
      });
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const navTab = SUB_PAGES[activeTab]?.parent ?? activeTab;
  const activeGroup = NAV_GROUPS.find((group) => group.tabs.includes(navTab)) ?? null;
  const activeNavId = activeGroup?.id ?? navTab;

  const handleTabChange = (tabId: string) => {
    const parentTab = SUB_PAGES[tabId]?.parent ?? tabId;
    const targetGroup = NAV_GROUPS.find((group) => group.tabs.includes(parentTab));
    if (targetGroup) {
      sessionStorage.setItem(`nba-intel-group-tab-${targetGroup.id}`, parentTab);
    }
    startTransition(() => {
      setActiveTab(tabId);
      if (tabId === "player-profile") setProfileTargetPlayerId(null);
    });
    sessionStorage.setItem("nba-intel-active-tab", tabId);
    updateUrlRoute({
      tab: tabId,
      gameId: null,
      detailTab: null,
      athleteId: null,
      playerId: null,
      playerGameId: null,
    });
  };

  const handleNavSelect = (id: string) => {
    const group = NAV_GROUPS.find((g) => g.id === id);
    if (!group) {
      handleTabChange(id);
      return;
    }
    // Clicking the active group while on a nested sub-page returns to its parent tab.
    if (activeGroup?.id === group.id && SUB_PAGES[activeTab]) {
      handleTabChange(navTab);
      return;
    }
    const remembered = sessionStorage.getItem(`nba-intel-group-tab-${group.id}`);
    const targetTab = remembered && group.tabs.includes(remembered) ? remembered : group.defaultTab;
    handleTabChange(targetTab);
  };

  useEffect(() => {
    sessionStorage.setItem("nba-intel-active-tab", activeTab);
    const parentTab = SUB_PAGES[activeTab]?.parent ?? activeTab;
    const ownerGroup = NAV_GROUPS.find((group) => group.tabs.includes(parentTab));
    if (ownerGroup) {
      sessionStorage.setItem(`nba-intel-group-tab-${ownerGroup.id}`, parentTab);
    }
    const sub = SUB_PAGES[activeTab];
    const labelKey = TAB_LABEL_KEYS[activeTab];
    const label = sub
      ? t.menu[sub.labelKey]
      : labelKey
        ? t.menu[labelKey as keyof typeof t.menu]
        : activeTab === "profile"
          ? (language === "tr" ? "Profil" : "Profile")
          : undefined;
    document.title = label ? `${label} | NBA Intelligence Lab` : "NBA Intelligence Lab";
  }, [activeTab, language, t]);

  useEffect(() => {
    if (predictionTarget) {
      sessionStorage.setItem("nba-intel-prediction-target", JSON.stringify(predictionTarget));
    } else {
      sessionStorage.removeItem("nba-intel-prediction-target");
    }
  }, [predictionTarget]);

  useEffect(() => {
    if (profileTargetPlayerId != null) {
      sessionStorage.setItem("nba-intel-profile-player-id", String(profileTargetPlayerId));
    } else {
      sessionStorage.removeItem("nba-intel-profile-player-id");
    }
  }, [profileTargetPlayerId]);

  useEffect(() => {
    if (targetTeam) {
      sessionStorage.setItem("nba-intel-target-team", targetTeam);
    } else {
      sessionStorage.removeItem("nba-intel-target-team");
    }
  }, [targetTeam]);

  useEffect(() => {
    let timer: number | undefined;
    const flush = () => sessionStorage.setItem("nba-intel-scroll-y", String(window.scrollY));
    const saveScroll = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(flush, 200);
    };
    window.addEventListener("scroll", saveScroll, { passive: true });
    window.addEventListener("pagehide", flush);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", saveScroll);
      window.removeEventListener("pagehide", flush);
    };
  }, []);

  useEffect(() => {
    const savedScroll = Number(sessionStorage.getItem("nba-intel-scroll-y") ?? 0);
    if (!savedScroll) return;
    const frame = requestAnimationFrame(() => window.scrollTo(0, savedScroll));
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="min-h-screen bg-background-page text-text-primary">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-header border-b border-border-light bg-background-primary">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => handleTabChange("game-results")}
            className="flex shrink-0 items-center gap-2 rounded py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
          >
            <div className="flex h-7 w-7 items-center justify-center rounded bg-primary text-text-inverse">
              <BarChart2 size={16} strokeWidth={1.5} />
            </div>
            <span className="hidden whitespace-nowrap text-sm font-semibold text-text-primary sm:inline">NBA Intel</span>
          </button>

          {/* Desktop Primary Navigation */}
          <nav className="ml-2 hidden items-center gap-1 lg:flex" aria-label={t.common.mainNav}>
            {primaryMenu.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavSelect(item.id)}
                aria-current={activeNavId === item.id ? "page" : undefined}
                className={`inline-flex h-9 items-center rounded px-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus ${
                  activeNavId === item.id
                    ? "bg-accent-blue-50 text-accent-blue-800"
                    : "text-text-secondary hover:bg-background-tertiary hover:text-text-primary"
                }`}
              >
                {item.label}
              </button>
            ))}
            <span className="mx-1 h-4 w-px bg-border-light" aria-hidden="true" />
            {utilityMenu.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavSelect(item.id)}
                aria-current={activeNavId === item.id ? "page" : undefined}
                className={`inline-flex h-9 items-center rounded px-2.5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus ${
                  activeNavId === item.id
                    ? "bg-accent-blue-50 text-accent-blue-800"
                    : "text-text-tertiary hover:bg-background-tertiary hover:text-text-primary"
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Global Search Trigger (Cmd+K) */}
          <div className="ml-auto min-w-0 max-w-xs flex-1 lg:max-w-56">
            <button
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              aria-label={t.common.searchCmdK}
              className="flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded border border-border-light bg-background-primary px-3 text-sm text-text-muted transition-colors duration-150 hover:border-card-border-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
            >
              <div className="flex min-w-0 items-center gap-2">
                <Search size={15} strokeWidth={1.5} className="shrink-0" />
                <span className="truncate">{t.common.searchPlaceholder}</span>
              </div>
              <kbd className="hidden shrink-0 text-xs font-medium text-text-muted sm:inline">⌘K</kbd>
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <NotificationBell onNavigate={handleTabChange} />
            <AccountButton onNavigate={handleTabChange} />
            <LanguageToggle />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-8">
            <div className="space-y-4">
              {activeGroup && activeGroup.tabs.length > 1 && (
                <Tabs
                  items={activeGroup.tabs.map((tabId) => ({
                    id: tabId,
                    label: t.menu[TAB_LABEL_KEYS[tabId] as keyof typeof t.menu],
                  }))}
                  activeKey={navTab}
                  onChange={handleTabChange}
                  ariaLabel={t.menu[activeGroup.labelKey]}
                />
              )}
              <ErrorBoundary resetKey={activeTab}>
                    {activeTab === "game-results" && (
                      <GameResults
                        onOpenPickem={() => handleTabChange("pickem")}
                        onOpenDraft={() => handleTabChange("draft")}
                        onOpenStatPick={() => handleTabChange("stat-pick")}
                        onSelectTeam={(abbr) => {
                          startTransition(() => {
                            setTargetTeam(abbr);
                            setActiveTab("team-explorer");
                          });
                          updateUrlRoute({ tab: "team-explorer", team: abbr });
                        }}
                        onSelectPlayer={(playerId) => {
                          startTransition(() => {
                            setProfileTargetPlayerId(playerId);
                            setActiveTab("player-profile");
                          });
                          updateUrlRoute({ tab: "player-profile", playerId });
                        }}
                      />
                    )}
                    <Suspense
                      fallback={
                        <div className="space-y-4" aria-busy="true" aria-label={t.common.loadingScreen}>
                          <Skeleton className="h-10 w-1/3 rounded" />
                          <Skeleton className="h-64 w-full rounded" />
                        </div>
                      }
                    >
                      {activeTab === "player-profile" && (
                        <PlayerPage
                          initialPlayerId={profileTargetPlayerId}
                          onCompare={(playerId) => {
                            setCompareP1(playerId);
                            setCompareP2(null);
                            setActiveTab("player-compare");
                            updateUrlRoute({ tab: "player-compare", compareP1: playerId, compareP2: null });
                          }}
                          onSelectGame={(gameId, season) => {
                            if (season) sessionStorage.setItem("nba-results-season", season);
                            setActiveTab("game-results");
                            updateUrlRoute({ tab: "game-results", gameId, detailTab: null, athleteId: null });
                          }}
                        />
                      )}
                      {activeTab === "paper-trading" && <PaperTrading />}
                      {activeTab === "model-changelog" && <ModelChangelogTab />}
                      {activeTab === "injuries" && <InjuriesTab />}
                      {activeTab === "pickem" && (
                        <PickemTab
                          onOpenFixtures={() => {
                            sessionStorage.setItem("nba-fixtures-active-view", "fixtures");
                            handleTabChange("game-results");
                          }}
                          onOpenGame={(gameId) => {
                            sessionStorage.setItem("nba-fixtures-active-view", "fixtures");
                            setActiveTab("game-results");
                            updateUrlRoute({ tab: "game-results", gameId, detailTab: "pick" });
                          }}
                        />
                      )}
                      {activeTab === "draft" && <DraftTab />}
                      {activeTab === "stat-pick" && <StatPickTab />}
                      {activeTab === "leaderboard" && <LeaderboardTab />}
                      {activeTab === "docs" && <DocsTab onOpenTab={handleTabChange} />}
                      {activeTab === "profile" && (
                        <ProfileTab
                          onOpenTab={handleTabChange}
                          onOpenTeam={(abbr) => {
                            setTargetTeam(abbr);
                            setActiveTab("team-explorer");
                            updateUrlRoute({ tab: "team-explorer", team: abbr });
                          }}
                          onOpenPlayer={(playerId) => {
                            setProfileTargetPlayerId(playerId);
                            setActiveTab("player-profile");
                            updateUrlRoute({ tab: "player-profile", playerId });
                          }}
                        />
                      )}
                      {activeTab === "stats" && (
                        <StatsTab
                          onSelectGame={(gameId) => {
                            setActiveTab("game-results");
                            updateUrlRoute({ tab: "game-results", gameId, detailTab: null, athleteId: null });
                          }}
                          onSelectPlayer={(playerId) => {
                            setProfileTargetPlayerId(playerId);
                            setActiveTab("player-profile");
                            updateUrlRoute({ tab: "player-profile", playerId });
                          }}
                        />
                      )}
                      {activeTab === "player-compare" && (
                        <PlayerCompare
                          initialP1Id={compareP1}
                          initialP2Id={compareP2}
                          onSelectPlayerProfile={(playerId) => {
                            setProfileTargetPlayerId(playerId);
                            setActiveTab("player-profile");
                            updateUrlRoute({ tab: "player-profile", playerId });
                          }}
                        />
                      )}
                      {activeTab === "team-explorer" && (
                        <TeamExplorer
                          initialTeam={targetTeam ?? undefined}
                          onSelectGame={(gameId, season) => {
                            // the fixtures page opens on the season the game belongs to
                            sessionStorage.setItem("nba-results-season", season);
                            startTransition(() => setActiveTab("game-results"));
                            updateUrlRoute({ tab: "game-results", gameId });
                          }}
                          onSelectPlayer={(playerId) => {
                            startTransition(() => {
                              setProfileTargetPlayerId(playerId);
                              setActiveTab("player-profile");
                            });
                            updateUrlRoute({ tab: "player-profile", playerId });
                          }}
                        />
                      )}
                      {activeTab === "multi-team" && (
                        <TradeBoard
                          onSelectTeam={(abbr) => {
                            setTargetTeam(abbr);
                            setActiveTab("team-explorer");
                            updateUrlRoute({ tab: "team-explorer", team: abbr });
                          }}
                          onSelectPlayer={(playerId) => {
                            setProfileTargetPlayerId(playerId);
                            setActiveTab("player-profile");
                            updateUrlRoute({ tab: "player-profile", playerId });
                          }}
                        />
                      )}
                      {activeTab === "nba-prediction" && (
                        <NbaPrediction
                          initialGame={predictionTarget}
                          onClearInitialGame={() => {
                            setPredictionTarget(null);
                            updateUrlRoute(
                              {
                                predictHome: null,
                                predictAway: null,
                                predictDate: null,
                              },
                              true
                            );
                          }}
                        />
                      )}
                      {(activeTab === "privacy" || activeTab === "terms") && (
                        <LegalPage
                          mode={activeTab}
                          onSwitch={(tab) => {
                            startTransition(() => setActiveTab(tab));
                            updateUrlRoute({ tab });
                          }}
                        />
                      )}
                    </Suspense>
                  </ErrorBoundary>
                  <footer className="mt-10 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border-light pt-4 text-xs text-text-tertiary">
                    <span>nbamodel.app</span>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <a
                        href="/privacy"
                        onClick={(e) => {
                          e.preventDefault();
                          startTransition(() => setActiveTab("privacy"));
                          updateUrlRoute({ tab: "privacy" });
                        }}
                        className="transition-colors hover:text-text-primary"
                      >
                        {language === "tr" ? "Gizlilik Politikası" : "Privacy Policy"}
                      </a>
                      <a
                        href="/terms"
                        onClick={(e) => {
                          e.preventDefault();
                          startTransition(() => setActiveTab("terms"));
                          updateUrlRoute({ tab: "terms" });
                        }}
                        className="transition-colors hover:text-text-primary"
                      >
                        {language === "tr" ? "Kullanım Şartları" : "Terms of Use"}
                      </a>
                      <a
                        href="mailto:shyesilbas@gmail.com"
                        className="transition-colors hover:text-text-primary"
                      >
                        shyesilbas@gmail.com
                      </a>
                    </div>
                  </footer>
            </div>
          </main>

      <MobileTabBar
        items={mobileMenu}
        primary={NAV_GROUPS.map((group) => ({
          id: group.id,
          short: t.menu[group.labelKey],
          icon: group.mobileIcon,
        }))}
        active={activeNavId}
        tr={language === "tr"}
        onSelect={handleNavSelect}
      />

      {/* Card from a short share link (?share=<id>) */}
      <SharedCardModal />

      {/* Global Command Palette (Cmd + K) */}
      {commandPaletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette
            isOpen={commandPaletteOpen}
            onClose={() => setCommandPaletteOpen(false)}
            onSelectPlayer={(playerId) => {
              startTransition(() => {
                setProfileTargetPlayerId(playerId);
                setActiveTab("player-profile");
              });
              updateUrlRoute({ tab: "player-profile", playerId });
            }}
            onSelectTeam={(abbr) => {
              startTransition(() => {
                setTargetTeam(abbr);
                setActiveTab("team-explorer");
              });
              updateUrlRoute({ tab: "team-explorer", team: abbr });
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
