import { useState, useEffect, lazy, Suspense, startTransition, type ReactNode } from "react";
import {
  Search,
  CalendarDays,
  BarChart2,
  UserCircle,
  ClipboardCheck,
  Stethoscope,
  Trophy,
  PanelLeftClose,
  PanelLeft,
  BookOpen,
  ListChecks, Medal, Radio, Target, Users } from "lucide-react";
import GameResults from "./components/GameResults";
import { parseUrlRoute, updateUrlRoute } from "./lib/router";
import { ThemeToggle } from "./components/common/ThemeToggle";
import { LanguageToggle } from "./components/common/LanguageToggle";
import { ErrorBoundary } from "./components/common/ErrorBoundary";
import { Skeleton } from "./components/common/Skeleton";
import { useLanguage } from "./context/useLanguage";

const CommandPalette = lazy(() =>
  import("./components/common/CommandPalette").then((m) => ({ default: m.CommandPalette }))
);

const TeamExplorer = lazy(() => import("./components/TeamExplorer"));
const TradeBoard = lazy(() => import("./components/TradeBoard"));
const NbaPrediction = lazy(() => import("./components/NbaPrediction"));
const PlayerPage = lazy(() => import("./components/PlayerPage"));
const PaperTrading = lazy(() => import("./components/PaperTrading"));
const StatsTab = lazy(() => import("./components/StatsTab"));
const InjuriesTab = lazy(() => import("./components/InjuriesTab"));
const MockLiveTab = lazy(() => import("./components/MockLiveTab"));
const PickemTab = lazy(() => import("./components/PickemTab"));
const DraftTab = lazy(() => import("./components/DraftTab"));
const StatPickTab = lazy(() => import("./components/StatPickTab"));
const LeaderboardTab = lazy(() => import("./components/LeaderboardTab"));
const DocsTab = lazy(() => import("./components/DocsTab"));
const ProfileTab = lazy(() => import("./components/ProfileTab"));
import { AccountButton } from "./components/pickem/AccountButton";
import { NotificationBell } from "./components/notifications/NotificationBell";
const PlayerCompare = lazy(() =>
  import("./components/PlayerCompare").then((m) => ({ default: m.PlayerCompare }))
);

import { LOCAL_DEV } from "./api/liveGame";
import MobileTabBar from "./components/layout/MobileTabBar";
import { SharedCardModal } from "./components/common/SharedCardModal";

const MENU_ITEMS = [
  { id: "game-results", labelKey: "gameResults", icon: <CalendarDays size={16} strokeWidth={1.5} />, sectionKey: "leagueSection" },
  { id: "player-profile", labelKey: "playerProfile", icon: <UserCircle size={16} strokeWidth={1.5} />, sectionKey: null },
  { id: "team-explorer", labelKey: "teamExplorer", icon: <Search size={16} strokeWidth={1.5} />, sectionKey: null },
  { id: "stats", labelKey: "stats", icon: <Trophy size={16} strokeWidth={1.5} />, sectionKey: null },
  { id: "injuries", labelKey: "injuries", icon: <Stethoscope size={16} strokeWidth={1.5} />, sectionKey: null },
  { id: "nba-prediction", labelKey: "predictions", icon: <BarChart2 size={16} strokeWidth={1.5} />, sectionKey: "modelsSection" },
  { id: "paper-trading", labelKey: "paperTrading", icon: <ClipboardCheck size={16} strokeWidth={1.5} />, sectionKey: null },
  { id: "pickem", labelKey: "pickem", icon: <Target size={16} strokeWidth={1.5} />, sectionKey: "gameSection" },
  { id: "draft", labelKey: "draft", icon: <Users size={16} strokeWidth={1.5} />, sectionKey: null },
  { id: "stat-pick", labelKey: "statPick", icon: <ListChecks size={16} strokeWidth={1.5} />, sectionKey: null },
  { id: "leaderboard", labelKey: "leaderboard", icon: <Medal size={16} strokeWidth={1.5} />, sectionKey: null },
  { id: "docs", labelKey: "docs", icon: <BookOpen size={16} strokeWidth={1.5} />, sectionKey: null },
] as const;

// Pages opened from inside another page (a button on the player or team page); the sidebar marks the parent.
const SUB_PAGES: Record<string, { parent: string; labelKey: "playerCompare" | "tradeDiscovery" }> = {
  "player-compare": { parent: "player-profile", labelKey: "playerCompare" },
  "multi-team": { parent: "team-explorer", labelKey: "tradeDiscovery" },
};

// Local test tools: shown only when the app runs on this machine, never on the public static site.
const MOCK_LIVE_TAB = "mock-live";
// "profile" is reached from the account menu, not the sidebar.
const TAB_IDS: string[] = [...MENU_ITEMS.map((item) => item.id), ...Object.keys(SUB_PAGES), "profile", ...(LOCAL_DEV ? [MOCK_LIVE_TAB] : [])];

export default function App() {
  const { t, language } = useLanguage();

  type MenuEntry = { id: string; label: string; section: string | null; icon: ReactNode };
  const menu = MENU_ITEMS.map(
    (item): MenuEntry => ({
      id: item.id,
      label: t.menu[item.labelKey as keyof typeof t.menu],
      section: item.sectionKey ? t.menu[item.sectionKey as keyof typeof t.menu] : null,
      icon: item.icon,
    })
  ).concat(
    LOCAL_DEV
      ? [
          {
            id: MOCK_LIVE_TAB,
            label: "Mock Live",
            section: language === "tr" ? "Yerel test" : "Local testing",
            icon: <Radio size={16} strokeWidth={1.5} />,
          },
        ]
      : []
  );

  const [activeTab, setActiveTab] = useState(() => {
    const urlRoute = parseUrlRoute();
    if (TAB_IDS.includes(urlRoute.tab)) return urlRoute.tab;
    const savedTab = sessionStorage.getItem("nba-intel-active-tab");
    return savedTab && TAB_IDS.includes(savedTab) ? savedTab : "game-results";
  });

  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    return localStorage.getItem("nba-intel-sidebar-collapsed") === "true";
  });

  const toggleSidebar = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      localStorage.setItem("nba-intel-sidebar-collapsed", String(next));
      return next;
    });
  };

  const [predictionTarget, setPredictionTarget] = useState<{ home: string; away: string; date: string } | null>(() => {
    const urlRoute = parseUrlRoute();
    if (urlRoute.predictHome && urlRoute.predictAway && urlRoute.predictDate) {
      return { home: urlRoute.predictHome, away: urlRoute.predictAway, date: urlRoute.predictDate };
    }
    try {
      const saved = sessionStorage.getItem("nba-intel-prediction-target");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [profileTargetPlayerId, setProfileTargetPlayerId] = useState<number | null>(() => {
    const urlRoute = parseUrlRoute();
    if (urlRoute.playerId != null) return urlRoute.playerId;
    const saved = sessionStorage.getItem("nba-intel-profile-player-id");
    return saved ? Number(saved) : null;
  });

  const [targetTeam, setTargetTeam] = useState<string | null>(() => {
    const urlRoute = parseUrlRoute();
    if (urlRoute.team) return urlRoute.team;
    return sessionStorage.getItem("nba-intel-target-team");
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

  const handleTabChange = (tabId: string) => {
    startTransition(() => {
      setActiveTab(tabId);
    });
    sessionStorage.setItem("nba-intel-active-tab", tabId);
    updateUrlRoute({ tab: tabId });
  };

  useEffect(() => {
    sessionStorage.setItem("nba-intel-active-tab", activeTab);
    const sub = SUB_PAGES[activeTab];
    const navItem = MENU_ITEMS.find((item) => item.id === activeTab);
    const label = sub
      ? t.menu[sub.labelKey]
      : navItem
        ? t.menu[navItem.labelKey as keyof typeof t.menu]
        : activeTab === "profile"
          ? (language === "tr" ? "Profil" : "Profile")
          : activeTab === MOCK_LIVE_TAB
            ? "Mock Live"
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
      <div className="flex min-h-screen">
        {/* ── Sidebar ── */}
        <aside
          className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-border bg-background-primary text-text-primary lg:flex ${sidebarCollapsed ? "w-16" : "w-60"
            }`}
        >
          {/* Collapse Toggle Header (Replaces former NBA Intel / Model dashboard text) */}
          <div className="flex h-14 items-center border-b border-border px-3">
            <button
              type="button"
              onClick={toggleSidebar}
              title={sidebarCollapsed ? t.common.expandSidebar : t.common.collapseSidebar}
              aria-label={sidebarCollapsed ? t.common.expandSidebar : t.common.collapseSidebar}
              aria-expanded={!sidebarCollapsed}
              className={`flex h-8 w-8 items-center justify-center rounded text-text-secondary hover:bg-background-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus ${sidebarCollapsed ? "mx-auto" : "ml-auto"
                }`}
            >
              {sidebarCollapsed ? (
                <PanelLeft size={18} strokeWidth={1.5} />
              ) : (
                <PanelLeftClose size={18} strokeWidth={1.5} />
              )}
            </button>
          </div>

          {/* Nav */}
          <nav className="flex-1 overflow-y-auto p-2" aria-label={t.common.mainNav}>
            {menu.map((item) => (
              <div key={item.id} className="mb-1">
                {item.section && !sidebarCollapsed && (
                  <p className="px-3 pb-1 pt-3 text-xs font-medium text-text-secondary">
                    {item.section}
                  </p>
                )}
                <button
                  onClick={() => handleTabChange(item.id)}
                  title={sidebarCollapsed ? item.label : undefined}
                  aria-label={sidebarCollapsed ? item.label : undefined}
                  aria-current={navTab === item.id ? "page" : undefined}
                  className={`flex w-full items-center gap-3 rounded px-3 py-2 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus ${navTab === item.id
                      ? "bg-accent-blue-50 text-accent-blue-800"
                      : "text-text-secondary hover:bg-background-tertiary hover:text-text-primary"
                    } ${sidebarCollapsed ? "justify-center px-0" : ""}`}
                >
                  <span className={navTab === item.id ? "text-current" : "text-text-secondary"}>
                    {item.icon}
                  </span>
                  {!sidebarCollapsed && <span>{item.label}</span>}
                </button>
              </div>
            ))}
          </nav>
        </aside>

        {/* ── Main ── */}
        <div className="min-w-0 flex-1">
          {/* Top Bar for Desktop and Mobile */}
          <header className="sticky top-0 z-header flex items-center justify-between gap-2 border-b border-border-light bg-background-primary px-4 py-2.5 lg:px-8">
            <div className="flex shrink-0 items-center gap-2 lg:hidden">
              <div className="flex h-7 w-7 items-center justify-center rounded bg-primary text-text-inverse">
                <BarChart2 size={16} strokeWidth={1.5} />
              </div>
              <span className="hidden whitespace-nowrap text-sm font-semibold text-text-primary sm:inline">NBA Intel</span>
            </div>

            {/* Global Search Bar (Trigger for Cmd+K) */}
            <div className="min-w-0 max-w-md flex-1">
              <button
                type="button"
                onClick={() => setCommandPaletteOpen(true)}
                aria-label={t.common.searchCmdK}
                // lint-design-allow-fill: the search trigger looks like an input on purpose
                className="flex h-9 w-full min-w-0 items-center justify-between gap-2 rounded border border-border bg-background-secondary px-3 text-sm text-text-muted transition-colors duration-150 hover:border-card-border-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <Search size={16} strokeWidth={1.5} className="shrink-0" />
                  <span className="truncate">{t.common.searchPlaceholder}</span>
                </div>
                <kbd className="hidden sm:inline-flex items-center gap-0.5 rounded border border-border bg-background-tertiary px-1.5 py-0.5 text-xs text-text-secondary">
                  ⌘K
                </kbd>
              </button>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <NotificationBell onNavigate={handleTabChange} />
              <AccountButton onNavigate={handleTabChange} />
              <LanguageToggle />
              <ThemeToggle />
            </div>
          </header>



          <main className="mx-auto w-full max-w-7xl px-4 pb-24 pt-8 sm:px-6 lg:px-8 lg:pb-8">
            <div className="space-y-4">
              <ErrorBoundary resetKey={activeTab}>
                    {activeTab === "game-results" && (
                      <GameResults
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
                          onSelectGame={(gameId) => {
                            setActiveTab("game-results");
                            updateUrlRoute({ tab: "game-results", gameId });
                          }}
                        />
                      )}
                      {activeTab === "paper-trading" && <PaperTrading />}
                      {activeTab === MOCK_LIVE_TAB && LOCAL_DEV && (
                        <MockLiveTab
                          onOpenFixtures={() => {
                            sessionStorage.setItem("nba-fixtures-active-view", "fixtures");
                            handleTabChange("game-results");
                          }}
                        />
                      )}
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
                            updateUrlRoute({ tab: "game-results", gameId });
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
                          onOpenTrade={() => handleTabChange("multi-team")}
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
                            updateUrlRoute({
                              predictHome: null,
                              predictAway: null,
                              predictDate: null,
                            });
                          }}
                        />
                      )}
                    </Suspense>
                  </ErrorBoundary>
            </div>
          </main>
        </div>
      </div>

      <MobileTabBar
        items={menu}
        primary={[
          { id: "game-results", short: language === "tr" ? "Maçlar" : "Games", icon: <CalendarDays size={20} strokeWidth={1.5} /> },
          { id: "team-explorer", short: language === "tr" ? "Takımlar" : "Teams", icon: <Search size={20} strokeWidth={1.5} /> },
          { id: "pickem", short: language === "tr" ? "Tahmin" : "Picks", icon: <Target size={20} strokeWidth={1.5} /> },
          { id: "draft", short: "Draft", icon: <Users size={20} strokeWidth={1.5} /> },
        ]}
        active={navTab}
        tr={language === "tr"}
        onSelect={handleTabChange}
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
