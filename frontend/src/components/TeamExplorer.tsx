import React, { useState, useMemo, useEffect, useCallback } from "react";
import { ArrowDown, ArrowUp, Users } from "lucide-react";
import TeamLogo from "./TeamLogo";
import TeamGamesCard from "./team/TeamGamesCard";
import FavoriteButton from "./profile/FavoriteButton";
import PlayerPhoto from "./PlayerPhoto";
import { NBA_TEAM_ABBRS, TEAM_NAME_BY_ABBR } from "../lib/nbaTeams";
import { loadPrivateApi } from "../lib/dataCache";
import { CURRENT_SEASON } from "../lib/constants";
import { updateUrlRoute } from "../lib/router";
import { loadArchivedGameIndex } from "../lib/archiveData";
import { computeSeasonTeamRecords, type TeamRecordsMap } from "../lib/teamRecords";
import type { GameFeedRow, TeamRosterEntry } from "../types/gameFeed";
import { Card, Skeleton, EmptyState, InlineError, Select, ShareButton, Tabs } from "./common";
import { useLanguage } from "../context/useLanguage";
import { TeamStatRanks } from "./ranks/TeamStatRanks";
import { teamShareGroups } from "./ranks/statDefs";
import { loadTeamRanks } from "../lib/leagueRanks";

interface TeamRosterItem {
  TEAM_ABBREVIATION: string;
  PLAYER_ID: number;
  PLAYER_NAME: string;
  GP: number;
  AVG_MIN: number;
  AVG_PTS: number;
  AVG_REB: number;
  AVG_AST: number;
  IMPORTANCE_SCORE: number;
  STATS_SEASON?: string | null;
}

interface TeamExplorerProps {
  rosters?: TeamRosterEntry[];
  onSelectPlayer: (playerId: number) => void;
  onSelectGame?: (gameId: string, season: string) => void;
  initialTeam?: string;
}

type SortKey = "IMPORTANCE_SCORE" | "GP" | "AVG_MIN" | "AVG_PTS" | "AVG_REB" | "AVG_AST";

function TeamExplorerSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      {/* Header skeleton */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Skeleton variant="circular" width={40} height={40} className="shrink-0" />
          <div className="space-y-1.5">
            <Skeleton className="h-5 w-44 rounded" />
            <Skeleton className="h-3.5 w-32 rounded" />
          </div>
        </div>
        <div className="flex gap-2">
          <Skeleton className="h-9 w-40 rounded" />
          <Skeleton className="h-9 w-28 rounded" />
        </div>
      </div>

      {/* Season stats skeleton */}
      <Skeleton height={232} />

      {/* Tabs skeleton */}
      <Skeleton className="h-9 w-64 rounded" />

      {/* Roster + Recent games skeleton */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <Card padding="none" className="divide-y divide-border-light overflow-hidden">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="flex items-center gap-2.5">
                  <Skeleton variant="circular" width={28} height={28} />
                  <Skeleton className="h-4 w-32 rounded" />
                </div>
                <div className="flex gap-4">
                  <Skeleton className="h-4 w-8 rounded" />
                  <Skeleton className="h-4 w-8 rounded" />
                  <Skeleton className="h-4 w-10 rounded" />
                </div>
              </div>
            ))}
          </Card>
        </div>
        <div className="lg:col-span-4">
          <Skeleton height={280} />
        </div>
      </div>
    </div>
  );
}

const isGameCompleted = (g: GameFeedRow): boolean =>
  g.GAME_STATUS === "Final" ||
  g.GAME_STATUS === "FINAL" ||
  Boolean(g.WINNER_TEAM_ABBREVIATION) ||
  ((Number(g.HOME_SCORE) || 0) > 0 && (Number(g.AWAY_SCORE) || 0) > 0);

const hasCurrentSeasonStats = (entry: TeamRosterEntry, season: string): boolean => {
  const s = entry.STATS_SEASON;
  return s !== "previous" && (s == null || s === season);
};

const TeamExplorer: React.FC<TeamExplorerProps> = ({ onSelectPlayer, onSelectGame, initialTeam }) => {
  const { t, language } = useLanguage();
  const tr = language === "tr";
  const [selectedSeason, setSelectedSeason] = useState<string>(CURRENT_SEASON);
  const [activeRosters, setActiveRosters] = useState<TeamRosterEntry[]>([]);
  const [seasonGames, setSeasonGames] = useState<GameFeedRow[]>([]);
  const [teamRecords, setTeamRecords] = useState<TeamRecordsMap | null>(null);
  const [loadingSeason, setLoadingSeason] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [teamOverride, setTeamOverride] = useState<{ base: string | undefined; team: string } | null>(null);
  const [sortBy, setSortBy] = useState<{ key: SortKey; dir: "desc" | "asc" }>({
    key: "IMPORTANCE_SCORE",
    dir: "desc",
  });

  const selectedTeam =
    teamOverride && teamOverride.base === initialTeam
      ? teamOverride.team
      : initialTeam || "BOS";
  const setSelectedTeam = useCallback(
    (team: string) => {
      setTeamOverride({ base: initialTeam, team });
      updateUrlRoute({ tab: "team-explorer", team });
    },
    [initialTeam]
  );

  const [view, setView] = useState<"overview" | "league">("overview");

  const seasonsList = useMemo(
    () => ["2026-27", "2025-26", "2024-25", "2023-24", "2022-23", "2021-22", "2020-21"],
    []
  );

  useEffect(() => {
    let active = true;
    Promise.all([
      loadPrivateApi<TeamRosterEntry[]>(
        `/frontend-data-api/team-rosters?season=${encodeURIComponent(selectedSeason)}`
      ),
      loadArchivedGameIndex(selectedSeason).catch(() => []),
    ])
      .then(([rosterData, gamesData]) => {
        if (!active) return;
        const games = gamesData || [];
        setActiveRosters(rosterData || []);
        setSeasonGames(games);
        setTeamRecords(computeSeasonTeamRecords(games));
        setLoadError(null);
      })
      .catch(() => {
        if (!active) return;
        setLoadError(`${selectedSeason} ${tr ? "kadro verileri yüklenemedi." : "roster data could not be loaded."}`);
        setActiveRosters([]);
        setSeasonGames([]);
        setTeamRecords(null);
      })
      .finally(() => {
        if (active) setLoadingSeason(false);
      });
    return () => {
      active = false;
    };
  }, [selectedSeason, reloadTick, tr]);

  const fetchRosters = useCallback(() => {
    setLoadingSeason(true);
    setLoadError(null);
    setReloadTick((n) => n + 1);
  }, []);

  const teamsList = useMemo(() => {
    if (!activeRosters || activeRosters.length === 0) return [...NBA_TEAM_ABBRS];
    const extracted = Array.from(
      new Set(activeRosters.map((r) => r.TEAM_ABBREVIATION))
    ).filter(Boolean);
    return extracted.length > 0 ? (extracted as string[]).sort() : [...NBA_TEAM_ABBRS];
  }, [activeRosters]);

  const activeTeam = teamsList.includes(selectedTeam) ? selectedTeam : teamsList[0] || "BOS";
  const activeTeamFull = TEAM_NAME_BY_ABBR[activeTeam as keyof typeof TEAM_NAME_BY_ABBR] || activeTeam;
  const activeRecord = teamRecords?.get(activeTeam);

  const rawTeamRoster: TeamRosterItem[] = useMemo(() => {
    if (!activeRosters) return [];
    return activeRosters
      .filter((r) => r.TEAM_ABBREVIATION === activeTeam)
      .map((r) => {
        const hasStats = hasCurrentSeasonStats(r, selectedSeason);
        const gp = hasStats ? Number(r.GP || 0) : 0;
        return {
          TEAM_ABBREVIATION: r.TEAM_ABBREVIATION,
          PLAYER_ID: Number(r.PLAYER_ID),
          PLAYER_NAME: r.PLAYER_NAME || `Player ${r.PLAYER_ID}`,
          GP: gp,
          AVG_MIN: gp > 0 ? Number(r.AVG_MIN || 0) : 0,
          AVG_PTS: gp > 0 ? Number(r.AVG_PTS || 0) : 0,
          AVG_REB: gp > 0 ? Number(r.AVG_REB || 0) : 0,
          AVG_AST: gp > 0 ? Number(r.AVG_AST || 0) : 0,
          IMPORTANCE_SCORE: gp > 0 ? Number(r.IMPORTANCE_SCORE || 0) : 0,
          STATS_SEASON: r.STATS_SEASON,
        };
      });
  }, [activeRosters, activeTeam, selectedSeason]);

  const sortedTeamRoster = useMemo(() => {
    const mult = sortBy.dir === "desc" ? -1 : 1;
    return [...rawTeamRoster].sort((a, b) => {
      if ((a.GP > 0) !== (b.GP > 0)) return a.GP > 0 ? -1 : 1;
      const diff = (a[sortBy.key] - b[sortBy.key]) * mult;
      return diff !== 0 ? diff : b.IMPORTANCE_SCORE - a.IMPORTANCE_SCORE;
    });
  }, [rawTeamRoster, sortBy]);

  const leagueTeamRanks = useMemo(() => {
    if (!activeRosters || activeRosters.length === 0) return [];
    const teamScores: Record<string, number[]> = {};
    activeRosters.forEach((r) => {
      const team = r.TEAM_ABBREVIATION;
      if (!team || !hasCurrentSeasonStats(r, selectedSeason) || Number(r.GP || 0) <= 0) return;
      if (!teamScores[team]) teamScores[team] = [];
      teamScores[team].push(Number(r.IMPORTANCE_SCORE || 0));
    });

    return Object.entries(teamScores)
      .map(([team, scores]) => {
        const top3 = scores.sort((a, b) => b - a).slice(0, 3);
        const avg = top3.length ? top3.reduce((sum, val) => sum + val, 0) / top3.length : 0;
        return { team, score: avg };
      })
      .sort((a, b) => b.score - a.score);
  }, [activeRosters, selectedSeason]);

  const leagueAverage = useMemo(() => {
    if (!leagueTeamRanks.length) return 0;
    return leagueTeamRanks.reduce((sum, item) => sum + item.score, 0) / leagueTeamRanks.length;
  }, [leagueTeamRanks]);

  const maxTeamScore = leagueTeamRanks[0]?.score ?? 1;

  const leaguePlayerLeaders = useMemo(() => {
    if (!activeRosters) return [];
    return activeRosters
      .filter((r) => hasCurrentSeasonStats(r, selectedSeason) && Number(r.GP || 0) > 0)
      .map((r) => ({
        ...r,
        PLAYER_NAME: r.PLAYER_NAME || `Player ${r.PLAYER_ID}`,
        AVG_PTS: Number(r.AVG_PTS || 0),
        AVG_REB: Number(r.AVG_REB || 0),
        AVG_AST: Number(r.AVG_AST || 0),
        IMPORTANCE_SCORE: Number(r.IMPORTANCE_SCORE || 0),
      }))
      .sort((a, b) => b.IMPORTANCE_SCORE - a.IMPORTANCE_SCORE)
      .slice(0, 15);
  }, [activeRosters, selectedSeason]);

  // Every completed game of the season, newest first; the list scrolls inside its card.
  const teamRecentGames = useMemo(() => {
    return seasonGames
      .filter((g) => (g.HOME_TEAM_ABBREVIATION === activeTeam || g.AWAY_TEAM_ABBREVIATION === activeTeam) && isGameCompleted(g))
      .sort((a, b) => (b.GAME_DATE ?? "").localeCompare(a.GAME_DATE ?? ""));
  }, [seasonGames, activeTeam]);


  // The next few scheduled games, shown above the results.
  const teamUpcomingGames = useMemo(() => {
    return seasonGames
      .filter((g) => (g.HOME_TEAM_ABBREVIATION === activeTeam || g.AWAY_TEAM_ABBREVIATION === activeTeam) && !isGameCompleted(g))
      .sort((a, b) => (a.GAME_DATE ?? "").localeCompare(b.GAME_DATE ?? ""))
      .slice(0, 5);
  }, [seasonGames, activeTeam]);

  const toggleSort = (key: SortKey) => {
    setSortBy((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "desc" ? "asc" : "desc" }
        : { key, dir: "desc" }
    );
  };

  const sortHeader = (key: SortKey, label: string, title?: string, extraClass = "") => {
    const active = sortBy.key === key;
    const Icon = sortBy.dir === "desc" ? ArrowDown : ArrowUp;
    return (
      <th scope="col" className={`px-2 py-2.5 text-right font-medium sm:px-2.5 ${extraClass}`} title={title}>
        <button
          type="button"
          onClick={() => toggleSort(key)}
          className={`inline-flex cursor-pointer items-center justify-end gap-1 transition-colors hover:text-text-primary ${
            active ? "font-semibold text-text-primary" : ""
          }`}
        >
          {active && <Icon size={12} strokeWidth={1.5} />}
          <span>{label}</span>
        </button>
      </th>
    );
  };

  const renderRosterTable = (players: TeamRosterItem[]) => (
    <div className="space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold text-text-primary">{tr ? "Kadro" : "Roster"}</h2>
        <span className="text-xs tabular-nums text-text-tertiary">{players.length}</span>
      </div>
      <div className="overflow-x-auto border-t border-border-light">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className="border-b border-border text-text-secondary">
              <th scope="col" className="w-8 px-2 py-2.5 text-right font-medium sm:w-9 sm:px-2">#</th>
              <th scope="col" className="px-2 py-2.5 text-left font-medium">{tr ? "Oyuncu" : "Player"}</th>
              {sortHeader("GP", tr ? "Maç" : "GP", tr ? "Oynanan maç" : "Games played", "hidden sm:table-cell")}
              {sortHeader("AVG_MIN", tr ? "Dk" : "MIN", tr ? "Ortalama dakika" : "Minutes per game", "hidden sm:table-cell")}
              {sortHeader("AVG_PTS", tr ? "Sayı" : "PTS", tr ? "Maç başı sayı" : "Points per game")}
              {sortHeader("AVG_REB", tr ? "Rib" : "REB", tr ? "Maç başı ribaund" : "Rebounds per game")}
              {sortHeader("AVG_AST", tr ? "Ast" : "AST", tr ? "Maç başı asist" : "Assists per game")}
              {sortHeader("IMPORTANCE_SCORE", tr ? "Etki" : "Impact", tr ? "Model etki puanı" : "Model impact score", "pr-2")}
            </tr>
          </thead>
          <tbody className="divide-y divide-border-light tabular-nums">
            {players.map((p, idx) => {
              const played = p.GP > 0;
              const dash = (v: string) => (played ? v : "—");
              return (
                <tr
                  key={p.PLAYER_ID}
                  onClick={() => onSelectPlayer(p.PLAYER_ID)}
                  className="group cursor-pointer transition-colors hover:bg-background-tertiary"
                >
                  <td className="px-2 py-2.5 text-right text-text-muted">{idx + 1}</td>
                  <td className="px-2 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <PlayerPhoto
                        playerId={p.PLAYER_ID}
                        name={p.PLAYER_NAME}
                        size={28}
                        className="shrink-0 rounded-full border border-border"
                      />
                      <span className="text-sm font-medium leading-tight text-text-primary group-hover:underline">
                        {p.PLAYER_NAME}
                      </span>
                    </div>
                  </td>
                  <td className="hidden px-2.5 py-2.5 text-right text-text-muted sm:table-cell">
                    {played ? p.GP : "—"}
                  </td>
                  <td className="hidden px-2.5 py-2.5 text-right text-text-secondary sm:table-cell">{dash(p.AVG_MIN.toFixed(0))}</td>
                  <td className="px-2 py-2.5 text-right font-semibold text-text-primary sm:px-2.5">{dash(p.AVG_PTS.toFixed(1))}</td>
                  <td className="px-2 py-2.5 text-right text-text-secondary sm:px-2.5">{dash(p.AVG_REB.toFixed(1))}</td>
                  <td className="px-2 py-2.5 text-right text-text-secondary sm:px-2.5">{dash(p.AVG_AST.toFixed(1))}</td>
                  <td className="px-2 py-2.5 text-right font-semibold text-text-primary sm:px-2.5">
                    {dash(p.IMPORTANCE_SCORE.toFixed(1))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  if (loadingSeason && activeRosters.length === 0) {
    return <TeamExplorerSkeleton />;
  }

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <TeamLogo abbr={activeTeam} name={activeTeamFull} size={40} />
          <div className="min-w-0">
            <div className="flex items-center gap-1">
              <h1 className="truncate text-xl font-bold leading-tight text-text-primary sm:text-2xl">
                {activeTeamFull}
              </h1>
              <FavoriteButton kind="team" refId={activeTeam} name={activeTeamFull} iconOnly className="h-8 w-8 shrink-0" />
              <ShareButton
                iconOnly
                className="h-8 w-8 shrink-0"
                getPayload={async () => {
                  // Same league table as the Season stats card; the card falls back to the four totals without it.
                  const ranks = await loadTeamRanks(selectedSeason).catch(() => null);
                  const rankRow = ranks?.teams.find((t) => t.team === activeTeam) ?? null;
                  const gp = teamRecentGames.length;
                  let ptsFor = 0;
                  let ptsAgainst = 0;
                  for (const g of teamRecentGames) {
                    const isHome = g.HOME_TEAM_ABBREVIATION === activeTeam;
                    const h = Number(g.HOME_SCORE) || 0;
                    const a = Number(g.AWAY_SCORE) || 0;
                    ptsFor += isHome ? h : a;
                    ptsAgainst += isHome ? a : h;
                  }
                  const ppg = gp > 0 ? (ptsFor / gp).toFixed(1) : "—";
                  const oppPpg = gp > 0 ? (ptsAgainst / gp).toFixed(1) : "—";
                  const diffVal = gp > 0 ? (ptsFor - ptsAgainst) / gp : null;
                  const diffStr = diffVal != null ? `${diffVal >= 0 ? "+" : ""}${diffVal.toFixed(1)}` : "—";
                  const top3 = [...sortedTeamRoster]
                    .sort((a, b) => Number(b.AVG_PTS || 0) - Number(a.AVG_PTS || 0))
                    .slice(0, 3)
                    .map((p) => ({
                      playerId: p.PLAYER_ID,
                      name: p.PLAYER_NAME || `Player ${p.PLAYER_ID}`,
                      line: `${Number(p.AVG_PTS || 0).toFixed(1)} PTS · ${Number(p.AVG_REB || 0).toFixed(1)} REB · ${Number(p.AVG_AST || 0).toFixed(1)} AST`,
                    }));
                  return {
                    kind: "team-profile",
                    season: selectedSeason,
                    team: activeTeam,
                    teamName: activeTeamFull,
                    conference: activeRecord?.conference
                      ? tr
                        ? activeRecord.conference === "East"
                          ? "Doğu"
                          : "Batı"
                        : activeRecord.conference
                      : null,
                    record: activeRecord?.recordFormatted ?? null,
                    streak:
                      activeRecord?.streak && activeRecord.streak !== "-"
                        ? tr
                          ? activeRecord.streak.replace(/^W/, "G").replace(/^L/, "M")
                          : activeRecord.streak
                        : null,
                    stats: [
                      { label: tr ? "Maç" : "GP", value: String(gp) },
                      { label: tr ? "Sayı" : "PPG", value: ppg },
                      { label: tr ? "Yenen" : "OPP", value: oppPpg },
                      { label: tr ? "Fark" : "DIFF", value: diffStr },
                    ],
                    statGroups: rankRow ? teamShareGroups(rankRow, tr) : undefined,
                    leaders: top3,
                  };
                }}
              />
            </div>
            <p className="mt-0.5 text-xs font-medium tabular-nums text-text-secondary">
              {[
                activeRecord?.conference ? (tr ? (activeRecord.conference === "East" ? "Doğu" : "Batı") : activeRecord.conference) : null,
                activeRecord?.recordFormatted,
                activeRecord?.streak && activeRecord.streak !== "-"
                  ? (tr ? activeRecord.streak.replace(/^W/, "G").replace(/^L/, "M") : activeRecord.streak)
                  : null,
              ].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-44">
            <Select
              aria-label={t.team.selectTeam}
              value={activeTeam}
              onChange={(e) => setSelectedTeam(e.target.value)}
            >
              {teamsList.map((team) => (
                <option key={team} value={team}>
                  {TEAM_NAME_BY_ABBR[team as keyof typeof TEAM_NAME_BY_ABBR] || team}
                </option>
              ))}
            </Select>
          </div>
          <div className="w-28">
            <Select
              aria-label={t.team.selectSeason}
              value={selectedSeason}
              onChange={(e) => {
                setLoadingSeason(true);
                setLoadError(null);
                setSelectedSeason(e.target.value);
              }}
            >
              {seasonsList.map((season) => (
                <option key={season} value={season}>
                  {season}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </div>

      {loadingSeason && <p className="text-xs text-text-secondary">{t.team.loadingRosters}</p>}
      {loadError && <InlineError title={t.common.error} message={loadError} onRetry={fetchRosters} />}

      {/* View Switcher */}
      <Tabs
        ariaLabel={tr ? "Takım görünümleri" : "Team views"}
        activeKey={view}
        onChange={setView}
        items={[
          { id: "overview" as const, label: tr ? "Genel bakış" : "Overview" },
          { id: "league" as const, label: tr ? "Lig sıralaması" : "League rankings" },
        ]}
      />

      {view !== "league" ? (
        <div className="space-y-5">
          {/* Season stats with league ranks */}
          <TeamStatRanks season={selectedSeason} team={activeTeam} onSelectTeam={setSelectedTeam} />

          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
            {/* Roster Table */}
            <section className="min-w-0 lg:col-span-7">
              {sortedTeamRoster.length === 0 ? (
                <EmptyState
                  icon={<Users size={28} strokeWidth={1.5} />}
                  title={tr ? "Kadro bulunamadı" : "No roster found"}
                  description={
                    tr
                      ? `${activeTeamFull} için ${selectedSeason} sezonunda kayıtlı oyuncu bulunamadı.`
                      : `No registered players found for ${activeTeamFull} in the ${selectedSeason} season.`
                  }
                />
              ) : (
                renderRosterTable(sortedTeamRoster)
              )}
            </section>

            {/* Team fixture */}
            <section className="min-w-0 lg:col-span-5">
              <TeamGamesCard
                team={activeTeam}
                upcoming={teamUpcomingGames}
                results={teamRecentGames}
                tr={tr}
                onSelectGame={(gid) => onSelectGame?.(gid, selectedSeason)}
              />
            </section>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-8 xl:grid-cols-2">
          {/* Franchise strength section */}
          <section className="space-y-3">
            <div
              className="flex items-baseline justify-between gap-2"
              title={tr ? "İlk 3 oyuncunun ortalama etki puanı" : "Average impact score of the top 3 players"}
            >
              <h2 className="text-base font-semibold text-text-primary">
                {tr ? "Takım güç endeksi" : "Team power index"}
              </h2>
              <span className="text-xs tabular-nums text-text-muted">
                {tr ? "ort." : "avg"} {leagueAverage.toFixed(1)}
              </span>
            </div>
            <div className="divide-y divide-border-light border-t border-border-light">
              {leagueTeamRanks.map((item, index) => {
                const difference = item.score - leagueAverage;
                const barPct = Math.max(4, Math.min(100, (item.score / (maxTeamScore || 1)) * 100));
                return (
                  <button
                    key={item.team}
                    type="button"
                    onClick={() => {
                      setSelectedTeam(item.team);
                      setView("overview");
                    }}
                    className="flex w-full cursor-pointer items-center gap-3 px-1 py-2 text-left text-xs transition-colors hover:bg-background-tertiary"
                  >
                    <span className="w-5 text-right tabular-nums text-text-muted">
                      {index + 1}
                    </span>
                    <TeamLogo abbr={item.team} size={22} />
                    <span className="w-36 truncate font-medium text-text-primary">
                      {TEAM_NAME_BY_ABBR[item.team as keyof typeof TEAM_NAME_BY_ABBR] || item.team}
                    </span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-background-tertiary">
                      <div
                        className="h-full rounded-full bg-accent-blue"
                        style={{ width: `${barPct}%` }}
                      />
                    </div>
                    <span className="w-10 text-right font-semibold tabular-nums text-text-primary">
                      {item.score.toFixed(1)}
                    </span>
                    <span
                      className={`hidden w-12 text-right tabular-nums sm:block ${
                        difference >= 0 ? "font-medium text-status-success-text" : "text-text-muted"
                      }`}
                    >
                      {difference >= 0 ? "+" : ""}
                      {difference.toFixed(1)}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* League leaders section */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-base font-semibold text-text-primary">
                {tr ? "Lig liderleri" : "League leaders"}
              </h2>
              <span className="text-xs text-text-muted">
                {tr ? "Etki puanına göre" : "By impact score"}
              </span>
            </div>
            <div className="divide-y divide-border-light border-t border-border-light">
              {leaguePlayerLeaders.map((player, index) => (
                <button
                  key={`${player.TEAM_ABBREVIATION}-${player.PLAYER_ID}`}
                  type="button"
                  onClick={() => onSelectPlayer(player.PLAYER_ID)}
                  className="flex w-full cursor-pointer items-center gap-3 px-1 py-2 text-left text-xs transition-colors hover:bg-background-tertiary"
                  aria-label={`Open ${player.PLAYER_NAME} player profile`}
                >
                  <span className="w-5 text-right tabular-nums text-text-muted">
                    {index + 1}
                  </span>
                  <PlayerPhoto
                    playerId={player.PLAYER_ID}
                    name={player.PLAYER_NAME}
                    size={28}
                    className="rounded-full border border-border"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-text-primary">
                      {player.PLAYER_NAME}
                    </p>
                    <p className="truncate text-xs tabular-nums text-text-muted">
                      {player.TEAM_ABBREVIATION} · {player.AVG_PTS.toFixed(1)} {tr ? "SAY" : "PTS"} · {player.AVG_REB.toFixed(1)} {tr ? "RİB" : "REB"} · {player.AVG_AST.toFixed(1)} AST
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums text-text-primary">
                    {player.IMPORTANCE_SCORE.toFixed(1)}
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};

export default TeamExplorer;
