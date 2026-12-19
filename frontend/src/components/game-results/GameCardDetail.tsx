import { useEffect, useMemo, useState } from "react";
import TeamLogo from "../TeamLogo";
import type { GameFeedRow, GameDetail } from "../../types/gameFeed";
import type { TeamBoxScore, PlayerBoxScore } from "./types";
import { fmtInt, teamFull, parseOfficials, sortPlayersByMinutes } from "./utils";
import { PeriodTabs, QuarterPlayerTable } from "./QuarterBreakdown";
import { useGameQuarters } from "./quarters";
import { TeamComparisonBars } from "./TeamComparisonBars";
import { ShootingSummary } from "./ShootingSummary";
import { TopPerformers } from "./TopPerformers";
import { PlayerBoxTable } from "./PlayerBoxTable";
import { HighlightsTab, type PbpData } from "./HighlightsTab";
import { PlayByPlayTab } from "./PlayByPlayTab";
import { FinishedModelSummary } from "./FinishedModelSummary";
import { matchEspnAthleteId } from "../../lib/finishedEspn";
import { Card, EmptyState, InlineError, Skeleton } from "../common";
import { goBackOr, parseUrlRoute, updateUrlRoute } from "../../lib/router";
import { useLanguage } from "../../context/useLanguage";
import type { LiveAthlete, LiveGameDetail } from "../../api/liveGame";
import { getTeamShortName } from "../../lib/nbaTeams";
import { LiveFeed } from "../live/LiveFeed";
import { LivePlayerGameView } from "../live/LivePlayerGameView";
import { LiveShotChart } from "../live/LiveShotChart";
import { WinProbabilityChart } from "../live/WinProbabilityChart";
import { buildFeed } from "../live/feed";
import { GamePredictionPanel } from "../prediction/GamePredictionPanel";
import { GamePickTab } from "../pickem/GamePickTab";
import { buildLiveBox, nbaIdResolver } from "../live/liveBox";
import { extractShotPoints } from "../live/livePlayerStats";
import { useGameRosters } from "./useGameRosters";
import { useFinishedEspn } from "./useFinishedEspn";
import { RosterByPosition } from "./RosterByPosition";
import { GameHero, type DetailTab } from "./GameHero";

/** Tabs that exist only before tip-off: the model's three views and the pick'em form. */
const PRE_GAME_TABS = new Set<DetailTab>(["prediction", "rationale", "projections", "pick"]);

/** A game in progress: ESPN's feed replaces the stored row in the hero, tabs and tables. */
export interface LiveDetailState {
  game: LiveGameDetail;
  freshIds: Set<string>;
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
  const { language } = useLanguage();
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
    if (!isCompleted && (initialTab === "rationale" || initialTab === "projections")) return initialTab;
    return isCompleted ? "game" : "prediction";
  });
  const isUpcoming = !isCompleted && !isLive;
  // The feed tab exists only while the game is on; once the result is stored the recap takes over.
  // Prediction and pick tabs exist only before tip-off.
  const activeTab: DetailTab =
    pickedTab === "feed" && !isLive
      ? isCompleted ? "game" : "prediction"
      : PRE_GAME_TABS.has(pickedTab) && !isUpcoming
        ? isLive ? "feed" : "game"
        : (pickedTab === "highlights" || pickedTab === "pbp") && !isCompleted
          ? isLive ? "feed" : "prediction"
          : pickedTab;

  const storeHasPlayers =
    Boolean(initialHomePlayers?.length || initialAwayPlayers?.length) ||
    Boolean(gameDetail?.home_team?.players?.length || gameDetail?.away_team?.players?.length);
  // Unplayed games and finished games without player stats list rosters; a live game needs them for photos.
  const shouldFetchRosters = !isCompleted || (!isLive && !storeHasPlayers);
  const activeSeason = season ?? game.SEASON ?? "2026-27";
  const rosters = useGameRosters(shouldFetchRosters, activeSeason, game.GAME_DATE ?? "", language === "tr");
  const teamRosters = rosters.rosters;
  const finishedEspn = useFinishedEspn(game, isCompleted && !isLive);
  const espnDetail = lv ?? finishedEspn;

  const resolveNbaId = lv ? nbaIdResolver(lv, teamRosters) : null;
  const liveBox = lv && resolveNbaId ? buildLiveBox(lv, resolveNbaId) : null;
  const liveEntries = useMemo(() => (espnDetail ? buildFeed(espnDetail) : []), [espnDetail]);
  const [selectedLiveAthleteId, setSelectedLiveAthleteId] = useState<string | null>(
    () => parseUrlRoute().athleteId ?? null
  );
  const activeLiveAthleteId =
    espnDetail && selectedLiveAthleteId && espnDetail.athletes[selectedLiveAthleteId] ? selectedLiveAthleteId : null;

  useEffect(() => {
    const handlePopState = () => {
      const route = parseUrlRoute();
      if (route.tab === "game-results") {
        setSelectedLiveAthleteId(route.athleteId ?? null);
        if (
          route.detailTab === "game" ||
          route.detailTab === "home" ||
          route.detailTab === "away" ||
          route.detailTab === "highlights" ||
          route.detailTab === "pbp" ||
          route.detailTab === "prediction" ||
          route.detailTab === "rationale" ||
          route.detailTab === "projections" ||
          route.detailTab === "pick" ||
          route.detailTab === "feed"
        ) {
          setActiveTab(route.detailTab);
        }
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const openLiveAthlete = (id: string) => {
    setSelectedLiveAthleteId(id);
    updateUrlRoute({ athleteId: id });
  };

  const switchLiveAthlete = (id: string) => {
    setSelectedLiveAthleteId(id);
    updateUrlRoute({ athleteId: id }, true);
  };

  const closeLiveAthlete = () => {
    goBackOr({
      tab: "game-results",
      gameId: game.GAME_ID,
      detailTab: activeTab !== "game" ? activeTab : null,
      athleteId: null,
    });
  };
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

  const homeRoster = teamRosters.filter((p) => p.TEAM_ABBREVIATION === game.HOME_TEAM_ABBREVIATION);
  const awayRoster = teamRosters.filter((p) => p.TEAM_ABBREVIATION === game.AWAY_TEAM_ABBREVIATION);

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
          { id: "rationale" as const, label: language === "tr" ? "Gerekçe" : "Rationale" },
          { id: "projections" as const, label: language === "tr" ? "Oyuncu tahminleri" : "Player projections" },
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
                      if (espnId) openLiveAthlete(espnId);
                      else if (p.PLAYER_ID) updateUrlRoute({ tab: "player-profile", playerId: p.PLAYER_ID });
                    }
                  : undefined
              }
            />
          )
        ) : rosters.loading ? (
          <div className="grid grid-cols-2 gap-2 py-2 sm:grid-cols-3 md:grid-cols-4">
            {[...Array(8)].map((_, i) => (
              <Skeleton key={i} className="h-9 w-full rounded" />
            ))}
          </div>
        ) : rosters.error ? (
          <InlineError
            title={language === "tr" ? "Kadro yüklenemedi" : "Roster failed to load"}
            message={language === "tr" ? "Bağlantıyı kontrol edip tekrar deneyin." : "Check the connection and try again."}
            onRetry={rosters.retry}
            bordered={false}
          />
        ) : roster.length > 0 ? (
          <RosterByPosition roster={roster} teamAbbr={abbr} positions={rosters.positions} injuryOf={rosters.injuryOf} />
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

      {/* Header, tabs and the open tab's content form one card; the header stays pinned while scrolling. */}
      <Card padding="none" group>
      <GameHero
        game={game}
        lv={lv}
        isCompleted={isCompleted}
        homeScore={homeScore}
        awayScore={awayScore}
        homeWon={homeWon}
        awayWon={awayWon}
        homeRecord={homeRecord}
        awayRecord={awayRecord}
        homeQS={homeQS}
        awayQS={awayQS}
        firstHalfScore={firstHalfScore}
        seasonLabel={seasonLabel}
        arenaName={arenaName}
        arenaCity={arenaCity}
        onBack={onBack}
        onRefresh={onRefresh}
        canRefresh={canRefresh}
        refreshState={refreshState}
        refreshDone={refreshDone}
        onSelectTeam={onSelectTeam}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={(id) => {
          setActiveTab(id);
          setPeriod("total");
          setSelectedLiveAthleteId(null);
          updateUrlRoute({ detailTab: id !== "game" ? id : null, athleteId: null }, true);
        }}
      />

      {/* ── TAB PANELS ── */}
      {activeTab === "feed" && lv && live && (
        <div role="tabpanel">
          {activeLiveAthleteId ? (
            <LivePlayerGameView
              game={lv}
              entries={liveEntries}
              athleteId={activeLiveAthleteId}
              photoFor={photoFor}
              onBack={closeLiveAthlete}
              onSelectAthlete={switchLiveAthlete}
            />
          ) : (
            <LiveFeed
              game={lv}
              freshIds={live.freshIds}
              photoFor={photoFor}
              onSelectAthlete={openLiveAthlete}
            />
          )}
        </div>
      )}

      {activeTab === "game" && (
        <div role="tabpanel" className="divide-y divide-border-light">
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
              <div className="grid items-stretch divide-y divide-border-light lg:grid-cols-2 lg:divide-x lg:divide-y-0">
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
                <p className="px-4 py-3 text-xs text-text-muted sm:px-5">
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
        <div role="tabpanel" className="divide-y divide-border-light">
          {espnDetail && activeLiveAthleteId ? (
            <LivePlayerGameView
              game={espnDetail}
              entries={liveEntries}
              athleteId={activeLiveAthleteId}
              photoFor={photoFor}
              backLabel={language === "tr" ? "Takım tablosuna dön" : "Back to team box score"}
              onBack={closeLiveAthlete}
              onSelectAthlete={switchLiveAthlete}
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
                  onSelectAthlete={openLiveAthlete}
                />
              )}
            </>
          )}
        </div>
      )}

      {/* One panel for the three model tabs, so switching between them does not refetch. */}
      {(activeTab === "prediction" || activeTab === "rationale" || activeTab === "projections") && (
        <div role="tabpanel">
          <GamePredictionPanel
            home={game.HOME_TEAM_ABBREVIATION}
            away={game.AWAY_TEAM_ABBREVIATION}
            date={String(game.GAME_DATE).slice(0, 10)}
            section={activeTab === "prediction" ? "overview" : activeTab === "rationale" ? "explanation" : "players"}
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
              onBack={closeLiveAthlete}
              onSelectAthlete={switchLiveAthlete}
            />
          ) : (
            <PlayByPlayTab
              gameId={game.GAME_ID}
              gameDate={String(game.GAME_DATE)}
              homeAbbr={game.HOME_TEAM_ABBREVIATION}
              awayAbbr={game.AWAY_TEAM_ABBREVIATION}
              prefetched={finishedEspn}
              onSelectAthlete={openLiveAthlete}
            />
          )}
        </div>
      )}
      </Card>
    </div>
  );
}
