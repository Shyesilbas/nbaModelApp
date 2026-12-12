import { useState, useEffect, useMemo } from "react";
import {
  Clock,
  RefreshCw,
  MapPin,
  ArrowLeft,
  Calendar,
} from "lucide-react";
import TeamLogo from "../TeamLogo";
import type { GameFeedRow, GameDetail, TeamRosterEntry } from "../../types/gameFeed";
import type { TeamBoxScore, PlayerBoxScore } from "./types";
import {
  fmtInt,
  fmtTipoffTR,
  teamFull,
  parseOfficials,
  sortPlayersByMinutes,
} from "./utils";
import { PeriodTabs, QuarterPlayerTable } from "./QuarterBreakdown";
import { useGameQuarters } from "./quarters";
import { TeamComparisonBars } from "./TeamComparisonBars";
import { ShootingSummary } from "./ShootingSummary";
import { TopPerformers } from "./TopPerformers";
import { PlayerBoxTable } from "./PlayerBoxTable";
import { HighlightsTab, type PbpData } from "./HighlightsTab";
import { PlayByPlayTab } from "./PlayByPlayTab";
import { FinishedModelSummary } from "./FinishedModelSummary";
import { loadFinishedEspnGame, matchEspnAthleteId } from "../../lib/finishedEspn";
import { Button, Badge, Card, EmptyState, InlineError, LiveScore, ShareButton, Skeleton, Tabs } from "../common";
import { loadPrivateApi, loadPrivateApiFresh } from "../../lib/dataCache";
import { updateUrlRoute } from "../../lib/router";
import PlayerPhoto from "../PlayerPhoto";
import { useLanguage } from "../../context/useLanguage";
import { formatInjuryReason, statusLabel } from "../../lib/injuryReason";
import type { LiveAthlete, LiveGameDetail } from "../../api/liveGame";
import { getTeamShortName } from "../../lib/nbaTeams";
import { LiveFeed } from "../live/LiveFeed";
import { LivePlayerGameView } from "../live/LivePlayerGameView";
import { LiveShotChart } from "../live/LiveShotChart";
import { LiveStatusLabel } from "../live/LiveStatusLabel";
import { WinProbabilityChart } from "../live/WinProbabilityChart";
import { buildFeed } from "../live/feed";
import { statusText } from "../live/playText";
import { GamePredictionPanel } from "../prediction/GamePredictionPanel";
import { GamePickTab } from "../pickem/GamePickTab";
import { buildLiveBox, nbaIdResolver } from "../live/liveBox";
import { extractShotPoints } from "../live/livePlayerStats";
import { currentRun } from "../live/liveStats";

/** A game in progress: ESPN's feed replaces the stored row in the hero, tabs and tables. */
export interface LiveDetailState {
  game: LiveGameDetail;
  freshIds: Set<string>;
  /** Shown under the hero's top bar, e.g. how often it refreshes or that it is the test feed. */
  note: string;
}

export interface GameCardDetailProps {
  game: GameFeedRow;
  gameDetail?: GameDetail | null;
  homeBS?: TeamBoxScore | null;
  awayBS?: TeamBoxScore | null;
  homePlayers?: PlayerBoxScore[];
  awayPlayers?: PlayerBoxScore[];
  initialTab?: "game" | "home" | "away" | "highlights" | "pbp" | string;
  onRefresh?: () => void;
  canRefresh?: boolean;
  refreshState?: string;
  refreshDone?: boolean;
  refreshError?: string | null;
  freshPlayByPlay?: PbpData | null;
  season?: string;
  onBack?: () => void;
  homeRecord?: string;
  awayRecord?: string;
  live?: LiveDetailState | null;
  /** Opens the team page; makes the hero's logos and names clickable. */
  onSelectTeam?: (abbr: string) => void;
}

type DetailTab = "feed" | "game" | "home" | "away" | "highlights" | "pbp" | "prediction" | "pick";

export function GameCardDetail({
  game,
  gameDetail,
  homeBS: initialHomeBS,
  awayBS: initialAwayBS,
  homePlayers: initialHomePlayers,
  awayPlayers: initialAwayPlayers,
  initialTab,
  onRefresh,
  canRefresh,
  refreshState,
  refreshDone,
  refreshError,
  freshPlayByPlay,
  season,
  onBack,
  homeRecord,
  awayRecord,
  live,
  onSelectTeam,
}: GameCardDetailProps) {
  const { language, formatDate } = useLanguage();
  const isCompleted =
    game.GAME_STATUS === "Final" ||
    game.GAME_STATUS === "FINAL" ||
    Boolean(game.WINNER_TEAM_ABBREVIATION) ||
    ((Number(game.HOME_SCORE) || 0) > 0 && (Number(game.AWAY_SCORE) || 0) > 0);

  const lv = live?.game ?? null;
  const isLive = lv != null;
  const [pickedTab, setActiveTab] = useState<DetailTab>(() => {
    if (initialTab === "home" || initialTab === "away") return initialTab;
    if (isLive) return "feed";
    if (initialTab === "highlights") return "highlights";
    if (initialTab === "pbp") return "pbp";
    if (initialTab === "pick") return "pick";
    return isCompleted ? "game" : "prediction";
  });
  const isUpcoming = !isCompleted && !isLive;
  // The feed tab exists only while the game is on; once the result is stored the recap takes over.
  // Prediction and pick tabs exist only before tip-off.
  const activeTab: DetailTab =
    pickedTab === "feed" && !isLive
      ? isCompleted ? "game" : "prediction"
      : (pickedTab === "prediction" || pickedTab === "pick") && !isUpcoming
        ? isLive ? "feed" : "game"
        : (pickedTab === "highlights" || pickedTab === "pbp") && !isCompleted
          ? isLive ? "feed" : "prediction"
          : pickedTab;

  // Rosters, positions and injuries (pre-game panels; live games also use the roster to match photos).
  const [teamRosters, setTeamRosters] = useState<TeamRosterEntry[]>([]);
  const [playerPositions, setPlayerPositions] = useState<Record<number, string>>({});
  const [rostersLoadedKey, setRostersLoadedKey] = useState<string | null>(null);
  const [rosterError, setRosterError] = useState(false);
  const [rosterRetry, setRosterRetry] = useState(0);
  const [injuries, setInjuries] = useState<Record<string, { status: string; reason?: string }>>({});
  // null when the report is known; otherwise why statuses cannot be shown (never display everyone as active)
  const [injuryUnavailable, setInjuryUnavailable] = useState<string | null>(null);
  const [notFiled, setNotFiled] = useState<Set<string>>(new Set());

  // On-demand finished ESPN detail (win probability, shot chart, play-by-play), backed by browser & edge cache.
  const finishedEspnKey = isCompleted && !isLive ? `${game.GAME_ID}|${String(game.GAME_DATE).slice(0, 10)}` : null;
  const [finishedEspnLoaded, setFinishedEspnLoaded] = useState<{ key: string; detail: LiveGameDetail | null } | null>(null);
  useEffect(() => {
    if (!finishedEspnKey) return;
    const ctrl = new AbortController();
    // Optional enrichment: archived games unavailable on ESPN simply omit win probability and shot charts.
    loadFinishedEspnGame(
      game.GAME_ID,
      String(game.GAME_DATE),
      game.HOME_TEAM_ABBREVIATION,
      game.AWAY_TEAM_ABBREVIATION,
      ctrl.signal,
    ).then(
      (detail) => {
        if (!ctrl.signal.aborted) setFinishedEspnLoaded({ key: finishedEspnKey, detail });
      },
      () => {
        if (!ctrl.signal.aborted) setFinishedEspnLoaded({ key: finishedEspnKey, detail: null });
      },
    );
    return () => ctrl.abort();
  }, [finishedEspnKey, game.GAME_ID, game.GAME_DATE, game.HOME_TEAM_ABBREVIATION, game.AWAY_TEAM_ABBREVIATION]);
  const finishedEspn = finishedEspnKey && finishedEspnLoaded?.key === finishedEspnKey ? finishedEspnLoaded.detail : null;
  const espnDetail = lv ?? finishedEspn;

  const resolveNbaId = lv ? nbaIdResolver(lv, teamRosters) : null;
  const liveBox = lv && resolveNbaId ? buildLiveBox(lv, resolveNbaId) : null;
  const liveEntries = useMemo(() => (espnDetail ? buildFeed(espnDetail) : []), [espnDetail]);
  const [selectedLiveAthleteId, setSelectedLiveAthleteId] = useState<string | null>(null);
  const activeLiveAthleteId =
    espnDetail && selectedLiveAthleteId && espnDetail.athletes[selectedLiveAthleteId] ? selectedLiveAthleteId : null;
  const photoFor = (a: LiveAthlete | undefined) => {
    const id = resolveNbaId?.(a) ?? null;
    return { playerId: id ?? 0, src: id ? null : a?.headshot ?? null };
  };
  const liveTeamName = (id: string | null) => {
    const t = espnDetail && id ? (id === espnDetail.home.id ? espnDetail.home : id === espnDetail.away.id ? espnDetail.away : null) : null;
    return t ? getTeamShortName(t.abbr, t.name) : "";
  };

  const homeScore = lv ? lv.home.score : game.HOME_SCORE ?? gameDetail?.home_team?.score ?? null;
  const awayScore = lv ? lv.away.score : game.AWAY_SCORE ?? gameDetail?.away_team?.score ?? null;

  type TeamStatRecord = {
    TEAM_ABBREVIATION?: string;
    team_abbreviation?: string;
  };
  const teamStatsList =
    (gameDetail?.team_stats as TeamStatRecord[] | undefined) ?? [];
  const homeBS =
    liveBox?.homeTeam ??
    initialHomeBS ??
    ((teamStatsList.find(
      (t) =>
        t.TEAM_ABBREVIATION === game.HOME_TEAM_ABBREVIATION ||
        t.team_abbreviation === game.HOME_TEAM_ABBREVIATION
    ) as TeamBoxScore | null) ??
      null);
  const awayBS =
    liveBox?.awayTeam ??
    initialAwayBS ??
    ((teamStatsList.find(
      (t) =>
        t.TEAM_ABBREVIATION === game.AWAY_TEAM_ABBREVIATION ||
        t.team_abbreviation === game.AWAY_TEAM_ABBREVIATION
    ) as TeamBoxScore | null) ??
      null);

  const topHome: PlayerBoxScore[] = sortPlayersByMinutes(
    liveBox ? liveBox.home : initialHomePlayers && initialHomePlayers.length > 0
      ? initialHomePlayers
      : ((gameDetail?.home_team?.players as unknown as
        | PlayerBoxScore[]
        | undefined) ?? [])
  );
  const topAway: PlayerBoxScore[] = sortPlayersByMinutes(
    liveBox ? liveBox.away : initialAwayPlayers && initialAwayPlayers.length > 0
      ? initialAwayPlayers
      : ((gameDetail?.away_team?.players as unknown as
        | PlayerBoxScore[]
        | undefined) ?? [])
  );
  const topGame = [...topHome, ...topAway].sort(
    (a, b) =>
      ((b.PTS ?? (b as { pts?: number | null }).pts) ?? 0) -
      ((a.PTS ?? (a as { pts?: number | null }).pts) ?? 0)
  );

  // For unplayed games or games without player stats, fetch team rosters, player profiles & injury report
  const shouldFetchRosters = !isCompleted || (topHome.length === 0 && topAway.length === 0);
  const activeSeason = season ?? game.SEASON ?? "2026-27";
  const gameDate = game.GAME_DATE ?? "";
  const rosterKey = `${activeSeason}|${gameDate}`;
  const loadingRosters = shouldFetchRosters && rostersLoadedKey !== rosterKey;

  useEffect(() => {
    if (!shouldFetchRosters) return;
    let active = true;

    Promise.all([
      loadPrivateApi<TeamRosterEntry[]>(`/frontend-data-api/team-rosters?season=${encodeURIComponent(activeSeason)}`),
      loadPrivateApi<Array<{ PLAYER_ID: number; POSITION_GROUP?: string; OFFICIAL_POSITION?: string }>>(
        "/frontend-data-api/player-profiles"
      ).catch(() => []),
      // Same daily report as the injuries page and the draft (the static site exports this one).
      loadPrivateApiFresh<{
        players?: Array<{ player_name: string; team: string; status: string; reason?: string }>;
        not_filed?: string[];
        error?: string | null;
      }>(
        `/frontend-data-api/injuries?season=${encodeURIComponent(activeSeason)}&date=${encodeURIComponent(gameDate.slice(0, 10))}`
      ).catch((e: Error) => ({ players: [], not_filed: [], error: e.message })),
    ])
      .then(([rosterData, profileData, injuryData]) => {
        if (!active) return;
        setRosterError(false);
        setTeamRosters(rosterData || []);

        const posMap: Record<number, string> = {};
        (profileData || []).forEach((p) => {
          const raw = (p.POSITION_GROUP || p.OFFICIAL_POSITION || "").toUpperCase();
          if (raw.includes("GUARD") || raw === "G") {
            posMap[p.PLAYER_ID] = "guard";
          } else if (raw.includes("BIG") || raw === "C" || raw.includes("CENTER")) {
            posMap[p.PLAYER_ID] = "center";
          } else {
            posMap[p.PLAYER_ID] = "forward";
          }
        });
        setPlayerPositions(posMap);

        const map: Record<string, { status: string; reason?: string }> = {};
        (injuryData?.players ?? []).forEach((e) => {
          const key = `${e.team}_${e.player_name.toLowerCase().trim()}`;
          map[key] = { status: e.status, reason: e.reason };
          // Also store by name only as fallback
          map[e.player_name.toLowerCase().trim()] = { status: e.status, reason: e.reason };
        });
        setInjuries(map);
        setInjuryUnavailable(injuryData?.error ?? null);
        setNotFiled(new Set(injuryData?.not_filed ?? []));
      })
      .catch(() => {
        if (!active) return;
        setRosterError(true);
        setTeamRosters([]);
        setInjuries({});
        setInjuryUnavailable(language === "tr" ? "Kadro verisi yüklenemedi" : "Roster data could not be loaded");
      })
      .finally(() => {
        if (active) setRostersLoadedKey(rosterKey);
      });

    return () => {
      active = false;
    };
    // language only feeds the fallback message; rosterRetry re-runs the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldFetchRosters, activeSeason, gameDate, rosterKey, rosterRetry]);

  const getPlayerInjury = (team: string, playerName: string) => {
    const trLang = language === "tr";
    const key = `${team}_${playerName.toLowerCase().trim()}`;
    const item = injuries[key] || injuries[playerName.toLowerCase().trim()];
    const active = (reason?: string) => ({
      status: "Active",
      label: statusLabel("Available", trLang),
      variant: "success" as const,
      reason: reason ? formatInjuryReason(reason, trLang) : undefined,
    });
    if (injuryUnavailable) {
      return { status: "Unknown", label: trLang ? "Bilinmiyor" : "Unknown", variant: "neutral" as const, reason: injuryUnavailable };
    }
    if (!item) {
      if (notFiled.has(team)) {
        return {
          status: "Unknown",
          label: trLang ? "Rapor yok" : "Not filed",
          variant: "neutral" as const,
          reason: trLang ? "Takım sakatlık raporunu henüz vermedi" : "Team has not filed its report yet",
        };
      }
      return active();
    }
    const s = item.status.toLowerCase();
    const reason = formatInjuryReason(item.reason, trLang);
    if (s.includes("out")) {
      return { status: "Out", label: statusLabel("Out", trLang), variant: "error" as const, reason };
    }
    if (s.includes("doubtful")) {
      return { status: "Questionable", label: statusLabel("Doubtful", trLang), variant: "warning" as const, reason };
    }
    if (s.includes("questionable")) {
      return { status: "Questionable", label: statusLabel("Questionable", trLang), variant: "warning" as const, reason };
    }
    if (s.includes("probable")) {
      return { ...active(item.reason), label: statusLabel("Probable", trLang) };
    }
    return active(item.reason);
  };

  const homeRoster = teamRosters.filter(
    (p) => p.TEAM_ABBREVIATION === game.HOME_TEAM_ABBREVIATION
  );
  const awayRoster = teamRosters.filter(
    (p) => p.TEAM_ABBREVIATION === game.AWAY_TEAM_ABBREVIATION
  );

  const groupRosterByPosition = (roster: TeamRosterEntry[]) => {
    const guards: TeamRosterEntry[] = [];
    const forwards: TeamRosterEntry[] = [];
    const centers: TeamRosterEntry[] = [];

    roster.forEach((p) => {
      const pos = playerPositions[p.PLAYER_ID] || "forward";
      if (pos === "guard") guards.push(p);
      else if (pos === "center") centers.push(p);
      else forwards.push(p);
    });

    return { guards, forwards, centers };
  };

  const renderPositionColumn = (title: string, players: TeamRosterEntry[], teamAbbr: string) => {
    const tr = language === "tr";
    return (
      <div className="min-w-48 flex-1">
        <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
          <span className="text-xs font-semibold text-text-secondary">
            {title}
          </span>
          <span className="text-xs font-medium tabular-nums text-text-muted">
            {players.length} {tr ? "oyuncu" : "players"}
          </span>
        </div>
        {players.length === 0 ? (
          <p className="py-2 text-xs italic text-text-muted">{tr ? "Oyuncu bulunmuyor" : "No players"}</p>
        ) : (
          <div className="space-y-1.5">
            {players.map((p) => {
              const playerName = p.PLAYER_NAME || `Player ${p.PLAYER_ID}`;
              const injury = getPlayerInjury(teamAbbr, playerName);
              return (
                <button
                  key={p.PLAYER_ID}
                  type="button"
                  onClick={() => updateUrlRoute({ tab: "player-profile", playerId: p.PLAYER_ID })}
                  className="group flex w-full cursor-pointer items-center justify-between gap-3 rounded px-2 py-1.5 text-left transition-colors hover:bg-background-tertiary"
                  title={injury.reason ? `${playerName}: ${injury.label} (${injury.reason})` : `${playerName}: ${injury.label}`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <PlayerPhoto playerId={p.PLAYER_ID} name={playerName} size={32} />
                    <span className="truncate text-xs font-medium text-text-primary group-hover:underline">
                      {playerName}
                    </span>
                  </div>
                  <Badge variant={injury.variant} size="sm">
                    {injury.label}
                  </Badge>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const renderRosterByPositions = (roster: TeamRosterEntry[], teamAbbr: string) => {
    const tr = language === "tr";
    const { guards, forwards, centers } = groupRosterByPosition(roster);
    return (
      <div className="grid grid-cols-1 gap-6 pt-1 md:grid-cols-3">
        {renderPositionColumn(tr ? "Guardlar" : "Guards", guards, teamAbbr)}
        {renderPositionColumn(tr ? "Forvetler" : "Forwards", forwards, teamAbbr)}
        {renderPositionColumn(tr ? "Pivotlar" : "Centers", centers, teamAbbr)}
      </div>
    );
  };

  const officials = parseOfficials(gameDetail?.officials?.length ? gameDetail.officials : game.OFFICIALS);
  const arenaName =
    gameDetail?.arena?.name || (game as { ARENA?: string })?.ARENA;
  const arenaCity =
    [gameDetail?.arena?.city, gameDetail?.arena?.state]
      .filter(Boolean)
      .join(", ") || (game as { LOCATION?: string })?.LOCATION;

  const teamStatHome =
    (gameDetail?.team_stats ?? []).find(
      (t: { TEAM_ABBREVIATION?: string; team_abbreviation?: string }) =>
        t.TEAM_ABBREVIATION === game.HOME_TEAM_ABBREVIATION ||
        t.team_abbreviation === game.HOME_TEAM_ABBREVIATION
    ) ?? homeBS;
  const teamStatAway =
    (gameDetail?.team_stats ?? []).find(
      (t: { TEAM_ABBREVIATION?: string; team_abbreviation?: string }) =>
        t.TEAM_ABBREVIATION === game.AWAY_TEAM_ABBREVIATION ||
        t.team_abbreviation === game.AWAY_TEAM_ABBREVIATION
    ) ?? awayBS;

  const winnerAbbr =
    game.WINNER_TEAM_ABBREVIATION ??
    (isCompleted && Number(homeScore) !== Number(awayScore)
      ? Number(homeScore) > Number(awayScore)
        ? game.HOME_TEAM_ABBREVIATION
        : game.AWAY_TEAM_ABBREVIATION
      : null);

  const homeWon = isCompleted && winnerAbbr === game.HOME_TEAM_ABBREVIATION;
  const awayWon = isCompleted && winnerAbbr === game.AWAY_TEAM_ABBREVIATION;
  const seasonLabel = game.PLAYOFF_ROUND ?? game.SEASON_TYPE ?? "NBA Regular Season";
  const quarterSeason = season ?? game.SEASON ?? gameDetail?.season ?? undefined;
  const { data: quarterData } = useGameQuarters(isCompleted ? game.GAME_ID : null, quarterSeason);
  const fromPbp = (key: "home" | "away") =>
    quarterData?.quarter_scores?.length ? quarterData.quarter_scores.map((q) => q[key]) : undefined;
  const homeQS = lv
    ? lv.home.lines
    : gameDetail?.home_team?.quarter_scores?.length ? gameDetail.home_team.quarter_scores : fromPbp("home");
  const awayQS = lv
    ? lv.away.lines
    : gameDetail?.away_team?.quarter_scores?.length ? gameDetail.away_team.quarter_scores : fromPbp("away");
  const firstHalfScore =
    awayQS && homeQS && awayQS.length >= 2 && homeQS.length >= 2
      ? `${awayQS[0] + awayQS[1]} - ${homeQS[0] + homeQS[1]}`
      : null;
  const [period, setPeriod] = useState<number | "total">("total");
  const nameById: Record<number, string> = {};
  [...topHome, ...topAway].forEach((p) => {
    nameById[p.PLAYER_ID] = p.PLAYER_NAME;
  });

  const nick = (abbr: string, name?: string | null) => {
    const full = teamFull(abbr, name);
    return full.endsWith("Trail Blazers") ? "Trail Blazers" : full.split(" ").slice(-1)[0];
  };

  const hasBox = isCompleted || isLive;
  const run = lv && lv.status.state === "in" ? currentRun(lv) : null;
  const runTeam = run && lv ? (run.teamId === lv.home.id ? lv.home : lv.away) : null;

  const tabs: { id: DetailTab; label: string }[] = isLive ? [
    { id: "feed" as const, label: language === "tr" ? "Akış" : "Feed" },
    { id: "game" as const, label: language === "tr" ? "Maç" : "Game" },
    { id: "away" as const, label: nick(game.AWAY_TEAM_ABBREVIATION, game.AWAY_TEAM_NAME) },
    { id: "home" as const, label: nick(game.HOME_TEAM_ABBREVIATION, game.HOME_TEAM_NAME) },
  ] : [
    ...(isCompleted
      ? [{ id: "game" as const, label: language === "tr" ? "Özet" : "Recap" }]
      : [
          { id: "prediction" as const, label: language === "tr" ? "Model" : "Model" },
          { id: "pick" as const, label: language === "tr" ? "Tahmin" : "Prediction" },
        ]),
    { id: "away" as const, label: nick(game.AWAY_TEAM_ABBREVIATION, game.AWAY_TEAM_NAME) },
    { id: "home" as const, label: nick(game.HOME_TEAM_ABBREVIATION, game.HOME_TEAM_NAME) },
    ...(isCompleted
      ? [
          { id: "highlights" as const, label: language === "tr" ? "Önemli Anlar" : "Highlights" },
          { id: "pbp" as const, label: language === "tr" ? "Maç Akışı" : "Play-by-Play" },
        ]
      : []),
  ];

  const renderTeamPanel = (side: "home" | "away") => {
    const abbr = (side === "home" ? game.HOME_TEAM_ABBREVIATION : game.AWAY_TEAM_ABBREVIATION) ?? "";
    const name = side === "home" ? game.HOME_TEAM_NAME : game.AWAY_TEAM_NAME;
    const detailName = side === "home" ? gameDetail?.home_team?.team_name : gameDetail?.away_team?.team_name;
    const bs = side === "home" ? homeBS : awayBS;
    const score = side === "home" ? homeScore : awayScore;
    const players = side === "home" ? topHome : topAway;
    const roster = side === "home" ? homeRoster : awayRoster;
    const stats = [
      { k: "PTS", v: score ?? "—" },
      { k: "REB", v: fmtInt(bs?.REB ?? null) },
      { k: "AST", v: fmtInt(bs?.AST ?? null) },
      { k: "TOV", v: fmtInt(bs?.TOV ?? null) },
    ];
    return (
      <Card>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <TeamLogo abbr={abbr} name={name} size={32} />
            <h3 className="text-sm font-semibold text-text-primary">
              {detailName || teamFull(abbr, name)}
            </h3>
          </div>
          {hasBox && (
            <p className="flex items-center gap-4 text-xs text-text-muted">
              {stats.map((s) => (
                <span key={s.k}>
                  <span className="text-sm font-semibold tabular-nums text-text-primary">{s.v}</span> {s.k}
                </span>
              ))}
            </p>
          )}
        </div>
        {isCompleted && players.length > 0 && quarterData && quarterData.periods.length > 0 && (
          <div className="mb-3">
            <PeriodTabs
              periods={quarterData.periods}
              value={period}
              onChange={setPeriod}
              totalLabel={language === "tr" ? "Toplam" : "Total"}
            />
          </div>
        )}
        {hasBox && players.length > 0 ? (
          isCompleted && period !== "total" && quarterData ? (
            <QuarterPlayerTable
              data={quarterData}
              team={abbr}
              period={period}
              nameById={nameById}
              onSelectPlayer={(playerId) => updateUrlRoute({ tab: "player-profile", playerId })}
            />
          ) : (
            <PlayerBoxTable
              players={players}
              onSelectPlayer={
                espnDetail
                  ? (p) => {
                      const espnId = p.ESPN_ATHLETE_ID ?? matchEspnAthleteId(espnDetail, p.PLAYER_NAME ?? "", abbr);
                      if (espnId) setSelectedLiveAthleteId(espnId);
                      else if (p.PLAYER_ID) updateUrlRoute({ tab: "player-profile", playerId: p.PLAYER_ID });
                    }
                  : undefined
              }
            />
          )
        ) : loadingRosters ? (
          <div className="grid grid-cols-2 gap-2 py-2 sm:grid-cols-3 md:grid-cols-4">
            {[...Array(8)].map((_, i) => (
              <Skeleton key={i} className="h-9 w-full rounded" />
            ))}
          </div>
        ) : rosterError ? (
          <InlineError
            title={language === "tr" ? "Kadro yüklenemedi" : "Roster failed to load"}
            message={language === "tr" ? "Bağlantıyı kontrol edip tekrar deneyin." : "Check the connection and try again."}
            onRetry={() => {
              setRostersLoadedKey(null);
              setRosterRetry((n) => n + 1);
            }}
            bordered={false}
          />
        ) : roster.length > 0 ? (
          renderRosterByPositions(roster, abbr)
        ) : (
          <EmptyState compact title={language === "tr" ? "Kadro bilgisi bulunamadı" : "Roster not available"} />
        )}
      </Card>
    );
  };

  return (
    <div className="space-y-4">
      {refreshError && (
        <InlineError
          title={language === "tr" ? "Maç verisi yenilenemedi" : "Game data did not refresh"}
          message={refreshError}
          onRetry={onRefresh}
        />
      )}

      {/* ── SCOREBOARD HERO CARD ── */}
      <Card padding="none" className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-light px-4 py-2 text-xs text-text-muted">
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            {onBack && (
              <Button
                variant="secondary"
                size="sm"
                onClick={onBack}
                leftIcon={<ArrowLeft size={14} />}
                className="h-7 px-2 text-xs"
              >
                {language === "tr" ? "Geri" : "Back"}
              </Button>
            )}
            <span className="inline-flex items-center gap-1.5">
              <Calendar size={13} strokeWidth={1.5} />
              {formatDate(game.GAME_DATE)}
            </span>
            <span className="hidden sm:inline">{seasonLabel}</span>
            {game.SERIES_GAME_NUMBER != null && (
              <span>{language === "tr" ? `Maç ${game.SERIES_GAME_NUMBER}` : `Game ${game.SERIES_GAME_NUMBER}`}</span>
            )}
            {game.IS_ELIMINATION_GAME && (
              <Badge variant="error" size="sm">{language === "tr" ? "Eleme Maçı" : "Elimination Match"}</Badge>
            )}
            {arenaName && (
              <span className="hidden items-center gap-1 md:inline-flex">
                <MapPin size={13} strokeWidth={1.5} />
                {[arenaName, arenaCity].filter(Boolean).join(" · ")}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {live && <span className="text-xs text-text-tertiary">{live.note}</span>}
            {(isCompleted || isLive) && (
              <ShareButton
                className="h-7 px-2.5 text-xs"
                getPayload={() => {
                  const awayAbbr = game.AWAY_TEAM_ABBREVIATION ?? "";
                  const homeAbbr = game.HOME_TEAM_ABBREVIATION ?? "";
                  const qs =
                    awayQS && homeQS && awayQS.length > 0 && homeQS.length > 0
                      ? Array.from({ length: Math.min(awayQS.length, homeQS.length) }, (_, idx) => ({
                          label: idx < 4 ? `Q${idx + 1}` : `OT${idx - 3}`,
                          away: awayQS[idx],
                          home: homeQS[idx],
                        }))
                      : undefined;
                  return {
                    kind: "game-score",
                    dateLabel: formatDate(game.GAME_DATE),
                    statusLabel: isLive && lv
                      ? statusText(lv.status, language === "tr")
                      : language === "tr"
                        ? "Maç Sonu"
                        : "Final",
                    awayTeam: awayAbbr,
                    homeTeam: homeAbbr,
                    awayName: teamFull(awayAbbr, game.AWAY_TEAM_NAME),
                    homeName: teamFull(homeAbbr, game.HOME_TEAM_NAME),
                    awayScore: Number(awayScore) || 0,
                    homeScore: Number(homeScore) || 0,
                    awayRecord: awayRecord ?? null,
                    homeRecord: homeRecord ?? null,
                    quarters: qs,
                  };
                }}
              />
            )}
            {canRefresh && !isLive && (
              <Button
                variant="secondary"
                size="sm"
                disabled={refreshState === "running" || refreshDone}
                onClick={onRefresh}
                isLoading={refreshState === "running"}
                leftIcon={!refreshState || refreshState !== "running" ? <RefreshCw size={14} /> : undefined}
                className="h-7 px-2.5 text-xs"
              >
                {refreshDone
                  ? (language === "tr" ? "Veri Alındı" : "Cached")
                  : refreshState === "failed"
                    ? (language === "tr" ? "Yeniden Dene" : "Retry")
                    : (language === "tr" ? "Kutu Puanı Çek" : "Fetch Box Score")}
              </Button>
            )}
          </div>
        </div>

        <div className="px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-6">
            {(["away", "home"] as const).map((side) => {
              const abbr = side === "away" ? game.AWAY_TEAM_ABBREVIATION : game.HOME_TEAM_ABBREVIATION;
              const name = side === "away" ? game.AWAY_TEAM_NAME : game.HOME_TEAM_NAME;
              const record = side === "away" ? awayRecord : homeRecord;
              const won = side === "away" ? awayWon : homeWon;
              const isAway = side === "away";
              const info = (
                <span className={`min-w-0 ${isAway ? "text-center sm:text-right" : "text-center sm:text-left"}`}>
                  <span
                    className="block max-w-full truncate text-sm font-semibold text-text-primary group-hover:underline sm:text-base"
                    title={name ?? ""}
                  >
                    {teamFull(abbr, name)}
                  </span>
                  {record && <span className="block text-xs tabular-nums text-text-muted">{record}</span>}
                </span>
              );
              const content = (
                <>
                  <TeamLogo abbr={abbr} name={name} size={40} className="shrink-0" />
                  {info}
                </>
              );
              return (
                <div
                  key={side}
                  className={`flex min-w-0 ${isAway ? "order-1 justify-center sm:justify-end" : "order-3 justify-center sm:justify-start"} ${
                    isCompleted && !won ? "opacity-70" : ""
                  }`}
                >
                  {onSelectTeam ? (
                    <button
                      type="button"
                      onClick={() => onSelectTeam(abbr)}
                      className={`group flex max-w-full flex-col items-center gap-1.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus sm:gap-3 ${
                        isAway ? "sm:flex-row-reverse" : "sm:flex-row"
                      }`}
                      aria-label={`${teamFull(abbr, name)}: ${language === "tr" ? "takım sayfasını aç" : "open team page"}`}
                    >
                      {content}
                    </button>
                  ) : (
                    <div
                      className={`flex max-w-full flex-col items-center gap-1.5 sm:gap-3 ${
                        isAway ? "sm:flex-row-reverse" : "sm:flex-row"
                      }`}
                    >
                      {content}
                    </div>
                  )}
                </div>
              );
            })}

            <div className="order-2 flex flex-col items-center text-center">
              {lv ? (
                <>
                  <div className="flex items-baseline justify-center gap-1.5 text-3xl font-semibold tabular-nums sm:gap-2.5 sm:text-4xl">
                    <LiveScore value={lv.away.score} className={lv.away.score > lv.home.score ? "text-accent-blue" : "text-text-primary"} />
                    <span className="text-xl font-normal text-text-muted sm:text-2xl">–</span>
                    <LiveScore value={lv.home.score} className={lv.home.score > lv.away.score ? "text-accent-blue" : "text-text-primary"} />
                  </div>
                  <div className="mt-1">
                    <LiveStatusLabel status={lv.status} />
                  </div>
                  {runTeam && run && (
                    <p className="mt-0.5 text-xs tabular-nums text-text-tertiary">
                      {language === "tr" ? `${runTeam.abbr} ${run.points}-0 seri` : `${runTeam.abbr} ${run.points}-0 run`}
                    </p>
                  )}
                </>
              ) : isCompleted ? (
                <>
                  <div className="flex items-baseline justify-center gap-1.5 text-3xl font-semibold tabular-nums sm:gap-2.5 sm:text-4xl">
                    <span className={awayWon ? "text-text-primary" : "text-text-muted"}>{awayScore ?? "—"}</span>
                    <span className="text-xl font-normal text-text-muted sm:text-2xl">–</span>
                    <span className={homeWon ? "text-text-primary" : "text-text-muted"}>{homeScore ?? "—"}</span>
                  </div>
                  <p className="mt-1 text-xs font-medium tabular-nums text-text-muted">
                    {firstHalfScore
                      ? `${language === "tr" ? "İY" : "HT"} ${firstHalfScore}`
                      : (game.GAME_STATUS ?? (language === "tr" ? "Bitti" : "Final"))}
                  </p>
                </>
              ) : (
                <>
                  <span className="text-sm font-semibold text-text-secondary">VS</span>
                  <span className="mt-1 inline-flex items-center gap-1 text-xs font-medium tabular-nums text-text-primary">
                    <Clock size={14} className="text-text-muted" />
                    {fmtTipoffTR(game.GAME_START_UTC, language) ??
                      (game.GAME_STATUS || (language === "tr" ? "Gelecek" : "Upcoming"))}
                  </span>
                </>
              )}
            </div>
          </div>
          {awayQS && homeQS && awayQS.length > 0 && homeQS.length > 0 && (
            <div className="mt-3 flex justify-center border-t border-border-light pt-2.5">
              <table className="w-full max-w-sm text-xs tabular-nums">
                <thead>
                  <tr className="text-text-tertiary">
                    <th className="py-0.5 pr-3 text-left font-medium">
                      <span className="sr-only">{language === "tr" ? "Takım" : "Team"}</span>
                    </th>
                    {awayQS.map((_, i) => (
                      <th key={i} className="px-2 py-0.5 text-center font-medium">
                        {i < 4 ? `Q${i + 1}` : `OT${i - 3}`}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td className={`py-0.5 pr-3 font-medium ${awayWon ? "text-text-primary" : "text-text-secondary"}`}>
                      {game.AWAY_TEAM_ABBREVIATION}
                    </td>
                    {awayQS.map((q, i) => (
                      <td
                        key={i}
                        className={`px-2 py-0.5 text-center ${
                          q > (homeQS[i] ?? -1) ? "font-semibold text-text-primary" : "text-text-tertiary"
                        }`}
                      >
                        {q}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className={`py-0.5 pr-3 font-medium ${homeWon ? "text-text-primary" : "text-text-secondary"}`}>
                      {game.HOME_TEAM_ABBREVIATION}
                    </td>
                    {homeQS.map((q, i) => (
                      <td
                        key={i}
                        className={`px-2 py-0.5 text-center ${
                          q > (awayQS[i] ?? -1) ? "font-semibold text-text-primary" : "text-text-tertiary"
                        }`}
                      >
                        {q}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          {arenaName && (
            <p className="mt-2 flex items-center justify-center gap-1 text-xs text-text-muted md:hidden">
              <MapPin size={12} strokeWidth={1.5} />
              {[arenaName, arenaCity].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>

        <Tabs
          ariaLabel={language === "tr" ? "Maç detay bölümleri" : "Game detail sections"}
          activeKey={activeTab}
          onChange={(id) => {
            setActiveTab(id as DetailTab);
            setPeriod("total");
            setSelectedLiveAthleteId(null);
          }}
          bordered={false}
          className="border-t border-border-light px-4 sm:px-5"
          items={tabs}
        />
      </Card>

      {/* ── TAB PANELS ── */}
      {activeTab === "feed" && lv && live && (
        <div role="tabpanel">
          {activeLiveAthleteId ? (
            <LivePlayerGameView
              game={lv}
              entries={liveEntries}
              athleteId={activeLiveAthleteId}
              photoFor={photoFor}
              onBack={() => setSelectedLiveAthleteId(null)}
              onSelectAthlete={setSelectedLiveAthleteId}
            />
          ) : (
            <LiveFeed
              game={lv}
              freshIds={live.freshIds}
              photoFor={photoFor}
              onSelectAthlete={setSelectedLiveAthleteId}
            />
          )}
        </div>
      )}

      {activeTab === "game" && (
        <div role="tabpanel" className="space-y-4">
          {hasBox ? (
            <>
              {isCompleted && !isLive && (
                <FinishedModelSummary
                  gameId={game.GAME_ID}
                  homeAbbr={game.HOME_TEAM_ABBREVIATION}
                  awayAbbr={game.AWAY_TEAM_ABBREVIATION}
                  homeScore={homeScore != null ? Number(homeScore) : null}
                  awayScore={awayScore != null ? Number(awayScore) : null}
                  winnerAbbr={winnerAbbr}
                />
              )}

              {espnDetail && espnDetail.winProbability.length > 0 && (
                <WinProbabilityChart game={espnDetail} teamName={liveTeamName} />
              )}

              {/* Symmetrical Team Stats & Shooting Summary */}
              <div className="grid items-stretch gap-4 lg:grid-cols-2">
                <TeamComparisonBars
                  away={awayBS}
                  home={homeBS}
                  awayPlayers={topAway}
                  homePlayers={topHome}
                />
                <ShootingSummary
                  away={teamStatAway as TeamBoxScore | null}
                  home={teamStatHome as TeamBoxScore | null}
                />
              </div>

              {/* Game Leaders and Key Contributors */}
              <TopPerformers
                topGame={topGame}
                leaders={gameDetail?.game_leaders}
              />

              {officials.length > 0 && (
                <p className="px-1 text-xs text-text-muted">
                  {language === "tr" ? "Hakemler: " : "Officials: "}
                  {officials.map((o) => o.cleanName).join(", ")}
                </p>
              )}
            </>
          ) : null}
        </div>
      )}

      {/* ── TEAM TABS ── */}
      {(activeTab === "home" || activeTab === "away") && (
        <div role="tabpanel" className="space-y-4">
          {espnDetail && activeLiveAthleteId ? (
            <LivePlayerGameView
              game={espnDetail}
              entries={liveEntries}
              athleteId={activeLiveAthleteId}
              photoFor={photoFor}
              backLabel={language === "tr" ? "Takım tablosuna dön" : "Back to team box score"}
              onBack={() => setSelectedLiveAthleteId(null)}
              onSelectAthlete={setSelectedLiveAthleteId}
            />
          ) : (
            <>
              {renderTeamPanel(activeTab)}
              {espnDetail && (
                <LiveShotChart
                  title={
                    language === "tr"
                      ? `${liveTeamName(espnDetail[activeTab].id)} şut haritası`
                      : `${liveTeamName(espnDetail[activeTab].id)} shot chart`
                  }
                  shots={extractShotPoints(espnDetail, { teamId: espnDetail[activeTab].id })}
                  showShooter
                  onSelectAthlete={setSelectedLiveAthleteId}
                />
              )}
            </>
          )}
        </div>
      )}

      {activeTab === "prediction" && (
        <div role="tabpanel">
          <GamePredictionPanel
            home={game.HOME_TEAM_ABBREVIATION}
            away={game.AWAY_TEAM_ABBREVIATION}
            date={String(game.GAME_DATE).slice(0, 10)}
          />
        </div>
      )}

      {activeTab === "pick" && (
        <div role="tabpanel">
          <GamePickTab game={game} />
        </div>
      )}

      {/* ── HIGHLIGHTS TAB ── */}
      {activeTab === "highlights" && (
        <div role="tabpanel" aria-label="Highlights">
          <HighlightsTab
            gameId={game.GAME_ID}
            season={season ?? game.SEASON ?? gameDetail?.season ?? undefined}
            initialData={freshPlayByPlay}
          />
        </div>
      )}

      {/* ── FULL PLAY-BY-PLAY TAB ── */}
      {activeTab === "pbp" && (
        <div role="tabpanel" aria-label="Play-by-Play">
          {espnDetail && activeLiveAthleteId ? (
            <LivePlayerGameView
              game={espnDetail}
              entries={liveEntries}
              athleteId={activeLiveAthleteId}
              photoFor={photoFor}
              backLabel={language === "tr" ? "Maç akışına dön" : "Back to play-by-play"}
              onBack={() => setSelectedLiveAthleteId(null)}
              onSelectAthlete={setSelectedLiveAthleteId}
            />
          ) : (
            <PlayByPlayTab
              gameId={game.GAME_ID}
              gameDate={String(game.GAME_DATE)}
              homeAbbr={game.HOME_TEAM_ABBREVIATION}
              awayAbbr={game.AWAY_TEAM_ABBREVIATION}
              prefetched={finishedEspn}
              onSelectAthlete={setSelectedLiveAthleteId}
            />
          )}
        </div>
      )}
    </div>
  );
}
