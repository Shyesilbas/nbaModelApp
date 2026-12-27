import { useState, useEffect, lazy, Suspense, startTransition } from "react";
import { BarChart2, Search } from "lucide-react";
import GameResults from "./components/GameResults";
import { goBackOr, parseUrlRoute, updateUrlRoute } from "./lib/router";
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
import { MobilePageTitle } from "./components/layout/MobilePageTitle";
import { NavMenu } from "./components/layout/NavMenu";
import { PreferenceControls } from "./components/layout/PreferenceControls";
import { findNav, NAV_GROUPS, NAV_TABS, type NavLink } from "./components/layout/navigation";
import { Card } from "./components/common/Card";
import { SharedCardModal } from "./components/common/SharedCardModal";

// "profile", "privacy" and "terms" are reached from the account menu or footer, not the page menus.
const TAB_IDS: string[] = [...NAV_TABS, "profile", "privacy", "terms"];

export default function App() {
  const { t, language } = useLanguage();

  const [activeTab, setActiveTab] = useState(() => {
    const urlRoute = parseUrlRoute();
    if (TAB_IDS.includes(urlRoute.tab)) return urlRoute.tab;
    const savedTab = sessionStorage.getItem("nba-intel-active-tab");
    return savedTab && TAB_IDS.includes(savedTab) ? savedTab : "game-results";
  });

  // The URL's page inside the tab and its open game; every navigation dispatches popstate.
  const [route, setRoute] = useState(parseUrlRoute);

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
        setRoute(route);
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

  const { group: activeGroup, link: activeLink } = findNav(activeTab, route.view);
  const gameOpen = activeTab === "game-results" && Boolean(route.gameId);
  const tr = language === "tr";
  const pageLabel = activeLink
    ? t.menu[activeLink.labelKey]
    : activeTab === "profile"
      ? t.menu.profile
      : activeTab === "privacy"
        ? tr ? "Gizlilik Politikası" : "Privacy Policy"
        : tr ? "Kullanım Şartları" : "Terms of Use";

  const handleTabChange = (tabId: string, view: string | null = null) => {
    startTransition(() => {
      setActiveTab(tabId);
      if (tabId === "player-profile") setProfileTargetPlayerId(null);
    });
    sessionStorage.setItem("nba-intel-active-tab", tabId);
    updateUrlRoute({
      tab: tabId,
      view,
      gameId: null,
      detailTab: null,
      athleteId: null,
      playerId: null,
      playerGameId: null,
    });
  };

  const openPage = (tabId: string, view?: string) => {
    handleTabChange(tabId, view);
    window.scrollTo({ top: 0, behavior: "instant" });
  };
  const openLink = (link: NavLink) => openPage(link.tab, link.view);

  useEffect(() => {
    sessionStorage.setItem("nba-intel-active-tab", activeTab);
    document.title = `${pageLabel} | NBA Intelligence Lab`;
  }, [activeTab, pageLabel]);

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
      <header className="sticky top-0 z-header border-b border-border-light bg-background-page">
        <div className="mx-auto flex h-14 max-w-shell items-center gap-2 px-4 sm:px-6 lg:gap-3 lg:px-8">
          <MobilePageTitle
            title={gameOpen ? (tr ? "Maç detayı" : "Game detail") : pageLabel}
            group={activeGroup}
            active={activeLink}
            onSelect={openLink}
            onBack={
              gameOpen
                ? () => goBackOr({ tab: "game-results", gameId: null, detailTab: null, athleteId: null })
                : undefined
            }
          />

          <button
            type="button"
            onClick={() => openPage("game-results")}
            className="hidden shrink-0 items-center gap-2 rounded py-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus lg:flex"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-sm bg-primary text-text-inverse">
              <BarChart2 size={16} strokeWidth={1.5} aria-hidden="true" />
            </span>
            <span className="whitespace-nowrap text-sm font-bold text-text-primary">NBA Intel</span>
          </button>

          <nav className="ml-2 hidden items-center gap-1 lg:flex" aria-label={t.common.mainNav}>
            {NAV_GROUPS.map((group) => (
              <NavMenu
                key={group.id}
                group={group}
                active={activeLink}
                isActive={group === activeGroup}
                onSelect={openLink}
              />
            ))}
          </nav>

          {/* Global search (Cmd+K): a field on desktop, an icon on phones */}
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            aria-label={t.common.searchCmdK}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center gap-2 rounded text-text-primary transition-colors hover:bg-background-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus lg:ml-auto lg:w-56 lg:justify-start lg:bg-background-primary lg:px-3 lg:text-sm lg:text-text-secondary"
          >
            <Search className="h-5 w-5 shrink-0 lg:h-4 lg:w-4" strokeWidth={1.5} aria-hidden="true" />
            <span className="hidden truncate lg:inline">{tr ? "Oyuncu veya takım ara" : "Search players or teams"}</span>
          </button>

          <div className="flex shrink-0 items-center gap-2">
            <NotificationBell onNavigate={openPage} />
            <AccountButton onNavigate={openPage} />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-shell px-4 pb-24 pt-6 sm:px-6 lg:px-8 lg:pb-8">
            <div className="space-y-4">
              <ErrorBoundary resetKey={activeTab}>
                    {activeTab === "game-results" && (
                      <GameResults
                        activeView={route.view === "standings" || route.view === "cup" ? route.view : "fixtures"}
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
                      {(activeTab === "paper-trading" || activeTab === "model-changelog") && (
                        <PaperTrading
                          releases={activeTab === "model-changelog"}
                          onReleasesChange={(open) => handleTabChange(open ? "model-changelog" : "paper-trading")}
                        />
                      )}
                      {activeTab === "injuries" && <InjuriesTab />}
                      {activeTab === "pickem" && (
                        <PickemTab
                          onOpenFixtures={() => handleTabChange("game-results")}
                          onOpenGame={(gameId) => {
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
                          section={route.view === "history" ? "history" : "overview"}
                          onSectionChange={(section) =>
                            updateUrlRoute({ tab: "profile", view: section === "history" ? section : null }, true)
                          }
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
                      {activeTab === "profile" && (
                        // Phones have no account menu, so the switches live on this page.
                        <Card padding="sm" className="lg:hidden">
                          <PreferenceControls />
                        </Card>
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
        activeGroupId={activeGroup?.id ?? null}
        profileActive={activeTab === "profile"}
        onSelect={openLink}
        onProfile={() => openPage("profile")}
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
