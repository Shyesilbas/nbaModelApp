import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Search, ArrowLeft, Calendar, ArrowLeftRight, X, User } from "lucide-react";
import { loadPrivateApi } from "../lib/dataCache";
import { TEAM_NAME_BY_ABBR, isKnownTeamAbbr } from "../lib/nbaTeams";
import { goBackOr, parseUrlRoute, updateUrlRoute } from "../lib/router";
import PlayerPhoto from "./PlayerPhoto";
import PlayerHeroCard from "./player/PlayerHeroCard";
import PlayerGameCard from "./player/PlayerGameCard";
import { fmtPct, fmtStat } from "./player/format";
import { PlayerStatRanks } from "./ranks/PlayerStatRanks";
import { playerShareGroups } from "./ranks/statDefs";
import { loadPlayerRanks } from "../lib/leagueRanks";
import type { PlayerProfile, SeasonAverages } from "./player/types";
import { Button, Input, EmptyState, InlineError, ShareButton, Tabs } from "./common";
import { useLanguage } from "../context/useLanguage";
import { GameLogTable } from "./player/GameLogTable";
import { PlayerTrendRadar } from "./player/PlayerTrendRadar";
import { DiscoveryGrid } from "./player/DiscoveryGrid";
import { PlayerPageSkeleton } from "./player/PlayerPageSkeleton";
import type { GameRow } from "./player/GameLogTable";

/* ─────────── Main Component ─────────── */
export default function PlayerPage({
  initialPlayerId = null,
  onSelectGame,
  onCompare,
}: {
  initialPlayerId?: number | null;
  onSelectGame?: (gameId: string, season?: string) => void;
  /** Opens head-to-head with this player on the left. */
  onCompare?: (playerId: number) => void;
}) {
  const { t, language } = useLanguage();
  const [seasonsList, setSeasonsList] = useState<string[]>([
    "2022-23",
    "2023-24",
    "2024-25",
    "2025-26",
    "2026-27",
  ]);
  const [profiles, setProfiles] = useState<PlayerProfile[]>([]);
  const [gamesData, setGamesData] = useState<Record<string, Record<string, GameRow[]>>>({});
  const [averagesData, setAveragesData] = useState<Record<string, Record<string, SeasonAverages>>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [search, setSearch] = useState("");
  const [showDropdown, setShowDropdown] = useState(false);
  const [playerOverride, setPlayerOverride] = useState<{
    forInitialId: number | null | undefined;
    player: PlayerProfile | null;
  } | null>(null);
  const selectedPlayer = useMemo(() => {
    if (playerOverride && playerOverride.forInitialId === initialPlayerId) {
      return playerOverride.player;
    }
    if (initialPlayerId != null && profiles.length > 0) {
      return profiles.find((profile) => profile.PLAYER_ID === initialPlayerId) ?? null;
    }
    return null;
  }, [playerOverride, initialPlayerId, profiles]);
  const setSelectedPlayer = useCallback(
    (player: PlayerProfile | null) => setPlayerOverride({ forInitialId: initialPlayerId, player }),
    [initialPlayerId]
  );
  const [openGameId, setOpenGameId] = useState<string | null>(() => parseUrlRoute().playerGameId ?? null);
  const [selectedSeason, setSelectedSeason] = useState("2026-27");
  const [opponentSearch, setOpponentSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "RS" | "PO">("all");
  const [hideDnp, setHideDnp] = useState(false);
  const [profileSection, setProfileSection] = useState<"games" | "trends">("games");
  const seasonSyncedPidRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    if (initialPlayerId != null) {
      loadPrivateApi(
        `/frontend-data-api/players/${encodeURIComponent(String(initialPlayerId))}`
      ).catch(() => undefined); // Warm-up prefetch; the real request below reports errors.
    }

    loadPrivateApi<string[]>("/frontend-data-api/seasons")
      .then((data) => {
        if (active && Array.isArray(data) && data.length > 0) {
          const asc = [...data].sort((a, b) => a.localeCompare(b));
          setSeasonsList(asc);
        }
      })
      // Optional: on failure the built-in season list stays in place.
      .catch(() => undefined);

    Promise.all([
      loadPrivateApi<PlayerProfile[]>("/frontend-data-api/player-profiles"),
      loadPrivateApi<Record<string, Record<string, SeasonAverages>>>(
        "/frontend-data-api/player-season-averages"
      ),
    ])
      .then(([prof, avgs]) => {
        if (!active) return;
        setProfiles(prof);
        setAveragesData(avgs);
        setError(null);
      })
      .catch((e: unknown) => {
        if (!active) return;
        setError(e instanceof Error && e.message ? e.message : "__LOAD_ERROR__");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [initialPlayerId, reloadTick]);

  const loadData = useCallback(() => {
    setLoading(true);
    setError(null);
    setReloadTick((n) => n + 1);
  }, []);

  const filteredProfiles = useMemo(() => {
    if (!search.trim()) return profiles.slice(0, 20);
    const q = search.toLowerCase();
    return profiles.filter((p) => p.PLAYER_NAME?.toLowerCase().includes(q)).slice(0, 20);
  }, [profiles, search]);

  const handleSelectPlayer = useCallback(
    (p: PlayerProfile) => {
      setSelectedPlayer(p);
      setOpenGameId(null);
      setOpponentSearch("");
      setSearch("");
      setShowDropdown(false);
      updateUrlRoute({ playerId: p.PLAYER_ID, playerGameId: null });
    },
    [setSelectedPlayer]
  );

  const selectedPid = selectedPlayer ? String(selectedPlayer.PLAYER_ID) : null;

  useEffect(() => {
    if (!selectedPid) return;
    let active = true;
    loadPrivateApi<{
      player_id: string;
      games: Record<string, GameRow[]>;
      averages: Record<string, SeasonAverages>;
    }>(`/frontend-data-api/players/${encodeURIComponent(selectedPid)}`)
      .then((payload) => {
        if (!active) return;
        setGamesData((prev) => ({ ...prev, [payload.player_id]: payload.games }));
        setAveragesData((prev) => ({ ...prev, [payload.player_id]: payload.averages }));

        if (seasonSyncedPidRef.current !== selectedPid) {
          seasonSyncedPidRef.current = selectedPid;
          const games = payload.games ?? {};
          const avgs = payload.averages ?? {};
          const available = seasonsList.filter(
            (s) => games[s]?.length > 0 || avgs[s] != null || s === "2026-27"
          );
          if (available.length > 0) {
            setSelectedSeason(available[available.length - 1]);
          }
        }
      })
      .catch((e: unknown) => {
        if (!active) return;
        setError(e instanceof Error && e.message ? e.message : "__LOAD_ERROR__");
      });
    return () => {
      active = false;
    };
  }, [selectedPid, seasonsList]);

  // Listen to browser popstate (back/forward)
  useEffect(() => {
    const handlePopState = () => {
      const route = parseUrlRoute();
      if (route.tab === "player-profile") {
        setOpenGameId(route.playerGameId ?? null);
        if (route.playerId == null) {
          setSelectedPlayer(null);
        } else if (profiles.length > 0) {
          const target = profiles.find((profile) => profile.PLAYER_ID === route.playerId);
          if (target && target.PLAYER_ID !== selectedPlayer?.PLAYER_ID) {
            setSelectedPlayer(target);
            setOpponentSearch("");
            setSearch("");
            setShowDropdown(false);
          }
        }
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [profiles, selectedPlayer?.PLAYER_ID, setSelectedPlayer]);

  const pid = selectedPlayer ? String(selectedPlayer.PLAYER_ID) : null;
  const playerGames = useMemo(() => (pid ? gamesData[pid] ?? {} : {}), [pid, gamesData]);
  const openGame = useMemo<GameRow | null>(() => {
    if (!openGameId) return null;
    const inSelected = playerGames[selectedSeason]?.find((g) => g.GAME_ID === openGameId);
    if (inSelected) return inSelected;
    for (const list of Object.values(playerGames)) {
      const found = list.find((g) => g.GAME_ID === openGameId);
      if (found) return found;
    }
    return null;
  }, [openGameId, playerGames, selectedSeason]);
  const playerAvgs = useMemo(() => (pid ? averagesData[pid] ?? {} : {}), [pid, averagesData]);
  const availableSeasons = useMemo(() => {
    return seasonsList.filter(
      (s) => playerGames[s]?.length > 0 || playerAvgs[s] != null || s === "2026-27"
    );
  }, [seasonsList, playerGames, playerAvgs]);
  const currentAvgs = playerAvgs[selectedSeason] ?? null;
  const teamForSeason = (s: string) => {
    if (s === "2026-27" && selectedPlayer?.CURRENT_TEAM) return selectedPlayer.CURRENT_TEAM;
    return playerAvgs[s]?.teams?.at(-1) ?? playerGames[s]?.[0]?.TEAM_ABBREVIATION ?? null;
  };

  const currentGames = useMemo(() => {
    const games = playerGames[selectedSeason] ?? [];
    const sorted = [...games].sort((a, b) => {
      const dateA = a.GAME_DATE ?? "";
      const dateB = b.GAME_DATE ?? "";
      return dateB.localeCompare(dateA);
    });

    const query = opponentSearch.toLowerCase().trim();
    const base = sorted.filter(
      (g) =>
        (typeFilter === "all" || (typeFilter === "PO" ? g.IS_PLAYOFF : !g.IS_PLAYOFF)) &&
        (!hideDnp || !g.DID_NOT_PLAY)
    );
    if (!query) return base;

    return base.filter((g) => {
      const teamAbbr = g.TEAM_ABBREVIATION ?? "";
      const home = g.HOME_TEAM_ABBREVIATION ?? "";
      const away = g.AWAY_TEAM_ABBREVIATION ?? "";
      const homeName = g.HOME_TEAM_NAME ?? "";
      const awayName = g.AWAY_TEAM_NAME ?? "";
      const matchup = g.MATCHUP ?? "";

      const oppAbbr = (teamAbbr === home ? away : home).toLowerCase();
      const oppName = (teamAbbr === home ? awayName : homeName).toLowerCase();

      return (
        oppAbbr.includes(query) ||
        oppName.includes(query) ||
        matchup.toLowerCase().includes(query)
      );
    });
  }, [playerGames, selectedSeason, opponentSearch, typeFilter, hideDnp]);

  const seasonRawGames = useMemo(() => playerGames[selectedSeason] ?? [], [playerGames, selectedSeason]);
  const hasPlayoffGames = useMemo(() => seasonRawGames.some((g) => g.IS_PLAYOFF), [seasonRawGames]);
  const hasDnpGames = useMemo(() => seasonRawGames.some((g) => g.DID_NOT_PLAY), [seasonRawGames]);

  if (loading) {
    return <PlayerPageSkeleton initialPlayer={initialPlayerId != null} />;
  }

  if (error) {
    return (
      <div className="py-8">
        <InlineError
          title={t.player.loadError}
          message={error === "__LOAD_ERROR__" ? t.player.loadError : error}
          onRetry={loadData}
        />
      </div>
    );
  }

  const playerSearchBox = (
    <div className="relative min-w-52 flex-1 sm:max-w-sm">
      <Input
        id="player-profile-search"
        type="text"
        aria-label={t.player.searchAria}
        autoComplete="off"
        placeholder={t.player.searchPlaceholder}
        leftIcon={<Search size={16} strokeWidth={1.5} />}
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setShowDropdown(true);
        }}
        onFocus={() => {
          if (search.trim().length > 0) setShowDropdown(true);
        }}
        onBlur={() => setTimeout(() => setShowDropdown(false), 200)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && filteredProfiles.length > 0) {
            handleSelectPlayer(filteredProfiles[0]);
            setShowDropdown(false);
          }
        }}
        className="h-9 pr-9"
      />
      {search && (
        <button
          type="button"
          onClick={() => {
            setSearch("");
            setShowDropdown(false);
          }}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-text-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-border-focus cursor-pointer"
          aria-label={t.player.clearSearch}
        >
          <X size={16} strokeWidth={1.5} />
        </button>
      )}

      {showDropdown && search.trim().length > 0 && (
        <div className="absolute left-0 right-0 z-dropdown mt-1.5 max-h-72 overflow-y-auto rounded border border-border bg-background-primary shadow-md divide-y divide-border-light">
          {filteredProfiles.length > 0 ? (
            filteredProfiles.map((p) => (
              <button
                key={p.PLAYER_ID}
                type="button"
                onMouseDown={() => {
                  handleSelectPlayer(p);
                  setShowDropdown(false);
                }}
                className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-background-tertiary focus-visible:bg-background-tertiary focus-visible:outline-none cursor-pointer"
              >
                <PlayerPhoto
                  playerId={p.PLAYER_ID}
                  name={p.PLAYER_NAME ?? ""}
                  size={32}
                  className="border border-border"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-text-primary">{p.PLAYER_NAME}</p>
                  <p className="text-xs text-text-secondary truncate">
                    {[
                      p.OFFICIAL_POSITION,
                      p.CURRENT_TEAM,
                      p.FROM_YEAR && p.TO_YEAR && `${p.FROM_YEAR}–${p.TO_YEAR}`,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              </button>
            ))
          ) : (
            <div className="p-4 text-center text-xs text-text-muted">
              {language === "tr"
                ? `"${search}" ile eşleşen oyuncu bulunamadı.`
                : `No players matching "${search}".`}
            </div>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div className="space-y-5">
      {!selectedPlayer && (
        <h1 className="sr-only">{language === "tr" ? "Oyuncular" : "Players"}</h1>
      )}

      {/* Player Profile View */}
      {selectedPlayer && (
        openGame ? (
          <PlayerGameCard
            game={openGame}
            playerId={selectedPlayer.PLAYER_ID}
            playerName={selectedPlayer.PLAYER_NAME ?? ""}
            onClose={() => {
              goBackOr({ tab: "player-profile", playerId: selectedPlayer.PLAYER_ID, playerGameId: null });
            }}
            onOpenGame={(gameId) => {
              if (onSelectGame) {
                onSelectGame(gameId, openGame.SEASON || selectedSeason);
              } else {
                updateUrlRoute({ tab: "game-results", gameId, detailTab: null, athleteId: null });
              }
            }}
          />
        ) : (
        <div className="space-y-5">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSelectedPlayer(null);
              setOpenGameId(null);
              setSearch("");
              updateUrlRoute({ playerId: null, playerGameId: null });
            }}
            leftIcon={<ArrowLeft size={16} strokeWidth={1.5} />}
          >
            {language === "tr" ? "Oyuncular" : "All players"}
          </Button>

          <PlayerHeroCard
            player={selectedPlayer}
            season={selectedSeason}
            seasons={availableSeasons}
            avgs={currentAvgs}
            onSeasonChange={setSelectedSeason}
            teamFor={teamForSeason}
            actions={
              <div className="flex items-center gap-1">
                {onCompare && (
                  <button
                    type="button"
                    onClick={() => onCompare(selectedPlayer.PLAYER_ID)}
                    title={language === "tr" ? "Karşılaştır" : "Compare"}
                    aria-label={language === "tr" ? "Karşılaştır" : "Compare"}
                    className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded text-text-secondary transition-colors hover:bg-background-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
                  >
                    <ArrowLeftRight size={17} strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}
                <ShareButton
                  iconOnly
                  className="h-8 w-8 shrink-0"
                  getPayload={async () => {
                    const trLang = language === "tr";
                    // Same league table as the Season stats card; the card falls back to the eight averages without it.
                    const ranks = await loadPlayerRanks(selectedSeason).catch(() => null);
                    const rankRow = ranks?.players.find((r) => r.id === selectedPlayer.PLAYER_ID) ?? null;
                    const abbr = teamForSeason(selectedSeason) ?? selectedPlayer.CURRENT_TEAM ?? "";
                    const teamName = abbr && isKnownTeamAbbr(abbr) ? TEAM_NAME_BY_ABBR[abbr] : abbr;
                    const bioParts = [
                      selectedPlayer.HEIGHT,
                      selectedPlayer.WEIGHT ? `${selectedPlayer.WEIGHT} lbs` : null,
                      selectedPlayer.COUNTRY,
                      selectedPlayer.DRAFT_YEAR ? `Draft ${selectedPlayer.DRAFT_YEAR}` : null,
                    ].filter(Boolean);
                    const stats = currentAvgs
                      ? [
                          { label: trLang ? "Sayı" : "PTS", value: fmtStat(currentAvgs.PTS) },
                          { label: trLang ? "Ribaund" : "REB", value: fmtStat(currentAvgs.REB) },
                          { label: trLang ? "Asist" : "AST", value: fmtStat(currentAvgs.AST) },
                          { label: trLang ? "Dakika" : "MIN", value: fmtStat(currentAvgs.MIN) },
                          { label: "FG%", value: fmtPct(currentAvgs.FG_PCT) },
                          { label: "3P%", value: fmtPct(currentAvgs.FG3_PCT) },
                          { label: "FT%", value: fmtPct(currentAvgs.FT_PCT) },
                          { label: trLang ? "T. Çalma" : "STL", value: fmtStat(currentAvgs.STL) },
                        ]
                      : [];
                    return {
                      kind: "player-profile",
                      season: selectedSeason,
                      playerId: selectedPlayer.PLAYER_ID,
                      name: selectedPlayer.PLAYER_NAME ?? String(selectedPlayer.PLAYER_ID),
                      team: abbr,
                      teamName,
                      position: selectedPlayer.OFFICIAL_POSITION ?? null,
                      bio: bioParts.length > 0 ? bioParts.join(" · ") : null,
                      gamesPlayed: currentAvgs?.games_played ?? null,
                      stats,
                      statGroups: rankRow ? playerShareGroups(rankRow, trLang) : undefined,
                    };
                  }}
                />
              </div>
            }
          >
            {availableSeasons.length > 0 && (
              <PlayerStatRanks
                season={selectedSeason}
                playerId={selectedPlayer.PLAYER_ID}
                onSelectPlayer={(id) => {
                  const profile = profiles.find((p) => p.PLAYER_ID === id);
                  if (profile) handleSelectPlayer(profile);
                }}
              />
            )}
          </PlayerHeroCard>

          {availableSeasons.length === 0 ? (
            <EmptyState
              icon={<User size={28} strokeWidth={1.5} />}
              title={language === "tr" ? "Maç kaydı bulunamadı" : "No game log found"}
              description={language === "tr" ? "Bu oyuncu için veritabanında henüz maç kaydı bulunmuyor." : "No games are recorded for this player in the database."}
            />
          ) : (
            <>
              <Tabs<"games" | "trends">
                variant="underline"
                ariaLabel={language === "tr" ? "Oyuncu profili sekmeleri" : "Player profile sections"}
                activeKey={profileSection}
                onChange={setProfileSection}
                items={[
                  { id: "games", label: language === "tr" ? "Maç günlüğü" : "Game log", count: currentGames.length },
                  { id: "trends", label: language === "tr" ? "Form & trend" : "Form & trends" },
                ]}
              />

              {profileSection === "trends" ? (
                <PlayerTrendRadar
                  games={playerGames[selectedSeason] ?? []}
                  seasonAvgs={playerAvgs[selectedSeason] ?? null}
                  season={selectedSeason}
                />
              ) : (
                <div className="space-y-3">
                  {seasonRawGames.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative min-w-44 flex-1 sm:max-w-xs">
                        <Input
                          type="text"
                          aria-label={language === "tr" ? "Rakip takıma göre filtrele" : "Filter by opponent"}
                          autoComplete="off"
                          placeholder={language === "tr" ? "Rakip takım (örn. GSW)" : "Filter opponent (e.g. GSW)"}
                          leftIcon={<Search size={16} strokeWidth={1.5} />}
                          value={opponentSearch}
                          onChange={(e) => setOpponentSearch(e.target.value)}
                          className="h-9 pr-9"
                        />
                        {opponentSearch && (
                          <button
                            type="button"
                            onClick={() => setOpponentSearch("")}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-text-muted hover:text-text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-border-focus cursor-pointer"
                            aria-label={language === "tr" ? "Filtreyi temizle" : "Clear filter"}
                          >
                            <X size={16} strokeWidth={1.5} />
                          </button>
                        )}
                      </div>

                      {(hasPlayoffGames || hasDnpGames) && (
                        <div className="flex flex-wrap items-center gap-1 sm:ml-auto">
                          {hasPlayoffGames && (
                            <div
                              role="group"
                              aria-label={language === "tr" ? "Maç türü" : "Game type"}
                              className="inline-flex items-center gap-1"
                            >
                              {(
                                [
                                  ["all", language === "tr" ? "Tümü" : "All"],
                                  ["RS", language === "tr" ? "Normal sezon" : "Regular"],
                                  ["PO", "Playoff"],
                                ] as const
                              ).map(([id, label]) => {
                                const active = typeFilter === id;
                                return (
                                  <button
                                    key={id}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() => setTypeFilter(id)}
                                    className={`inline-flex h-8 cursor-pointer items-center rounded px-2.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus ${
                                      active
                                        ? "bg-accent-blue-50 text-accent-blue-800"
                                        : "text-text-secondary hover:bg-background-tertiary hover:text-text-primary"
                                    }`}
                                  >
                                    {label}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                          {hasDnpGames && (
                            <button
                              type="button"
                              aria-pressed={hideDnp}
                              onClick={() => setHideDnp((v) => !v)}
                              className={`inline-flex h-8 cursor-pointer items-center rounded px-2.5 text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus ${
                                hideDnp
                                  ? "bg-accent-blue-50 text-accent-blue-800"
                                  : "text-text-secondary hover:bg-background-tertiary hover:text-text-primary"
                              }`}
                            >
                              {language === "tr" ? "DNP gizle" : "Hide DNP"}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {seasonRawGames.length > 0 ? (
                    currentGames.length > 0 ? (
                      <GameLogTable
                        key={`${selectedSeason}-${typeFilter}-${hideDnp}-${opponentSearch}`}
                        games={currentGames}
                        currentTeam={selectedSeason === "2026-27" ? selectedPlayer?.CURRENT_TEAM : null}
                        onGameClick={(g) => {
                          setOpenGameId(g.GAME_ID);
                          updateUrlRoute({ playerGameId: g.GAME_ID });
                          window.scrollTo({ top: 0 });
                        }}
                      />
                    ) : (
                      <EmptyState
                        title={language === "tr" ? "Eşleşen maç bulunamadı" : "No matching games"}
                        description={language === "tr" ? `"${opponentSearch}" aramasıyla eşleşen karşılaşma kaydı bulunmuyor.` : `No games found matching "${opponentSearch}".`}
                        actionLabel={language === "tr" ? "Filtreyi temizle" : "Clear filter"}
                        onAction={() => setOpponentSearch("")}
                      />
                    )
                  ) : selectedSeason === "2026-27" ? (
                    <EmptyState
                      icon={<Calendar size={28} strokeWidth={1.5} />}
                      title={language === "tr" ? "Henüz maç oynanmadı" : "Season not started"}
                      description={language === "tr" ? "Maç kayıtları sezon başladığında burada görüntülenecektir." : "Game records will appear here as the season progresses."}
                    />
                  ) : (
                    <EmptyState
                      icon={<Calendar size={28} strokeWidth={1.5} />}
                      title={language === "tr" ? "Maç kaydı bulunamadı" : "No games recorded"}
                      description={language === "tr" ? `${selectedSeason} sezonu için kayıtlı maç bulunmuyor.` : `No games recorded for the ${selectedSeason} season.`}
                    />
                  )}
                </div>
              )}
            </>
          )}
        </div>
        )
      )}

      {/* Discovery grid (shown when no player selected) */}
      {!selectedPlayer && profiles.length > 0 && (
        <DiscoveryGrid
          profiles={profiles}
          averagesData={averagesData}
          onSelect={handleSelectPlayer}
          seasons={seasonsList}
          searchSlot={playerSearchBox}
        />
      )}
    </div>
  );
}
