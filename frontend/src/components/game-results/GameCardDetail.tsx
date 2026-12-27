import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { GameFeedRow, GameDetail } from "../../types/gameFeed";
import type { TeamBoxScore, PlayerBoxScore } from "./types";
import { teamFull, parseOfficials, sortPlayersByMinutes } from "./utils";
import { PeriodTabs, QuarterPlayerTable } from "./QuarterBreakdown";
import { useGameQuarters } from "./quarters";
import { TeamStatsTable } from "./TeamStatsTable";
import { TopPerformers } from "./TopPerformers";
import { PlayerBoxTable } from "./PlayerBoxTable";
import { HighlightsTab, type PbpData } from "./HighlightsTab";
import { PlayByPlayTab } from "./PlayByPlayTab";
import { FinishedModelSummary } from "./FinishedModelSummary";
import { QuarterScores } from "./QuarterScores";
import { OnCourt } from "./OnCourt";
import { TeamTopPlayers } from "./TeamTopPlayers";
import { matchEspnAthleteId } from "../../lib/finishedEspn";
import { EmptyState, InlineError, PlainSections, Skeleton, WinChanceBar } from "../common";
import { goBackOr, parseUrlRoute, updateUrlRoute } from "../../lib/router";
import { useLanguage } from "../../context/useLanguage";
import type { LiveAthlete, LiveGameDetail } from "../../api/liveGame";
import { getTeamShortName } from "../../lib/nbaTeams";
import { LiveFeed } from "../live/LiveFeed";
import { LivePlayerGameView } from "../live/LivePlayerGameView";
import { LiveShotChart } from "../live/LiveShotChart";
import { WinProbabilityChart } from "../live/WinProbabilityChart";
import { buildFeed } from "../live/feed";
import { GameForecast } from "../prediction/GameForecast";
import { GamePredictionPanel } from "../prediction/GamePredictionPanel";
import { PlayerProjections } from "../prediction/PlayerProjections";
import { useGamePrediction } from "../prediction/useGamePrediction";
import { GamePickCard } from "../pickem/GamePickCard";
import { buildLiveBox, nbaIdResolver } from "../live/liveBox";
import { extractShotPoints } from "../live/livePlayerStats";
import { useGameRosters } from "./useGameRosters";
import { useFinishedEspn } from "./useFinishedEspn";
import { RosterByPosition } from "./RosterByPosition";
import { GameHero, type DetailTab } from "./GameHero";

const DETAIL_TABS: DetailTab[] = ["feed", "game", "home", "away", "highlights", "pbp", "prediction", "players"];
/** Tabs that exist only before tip-off. */
const PRE_GAME_TABS = new Set<DetailTab>(["prediction", "players"]);
const PICK_CARD_ID = "game-pick";

/** Main column and a 320px side column; phones stack them. */
function Columns({ main, side }: { main: ReactNode; side: ReactNode }) {
  return (
    <div className="flex flex-col gap-9 lg:flex-row lg:items-start lg:gap-10">
      <div className="min-w-0 flex-1">{main}</div>
      <aside className="space-y-8 lg:w-80 lg:shrink-0">{side}</aside>
    </div>
  );
}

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
    if (initialTab === "highlights" || initialTab === "pbp" || initialTab === "players") return initialTab;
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

  const forecast = useGamePrediction(
    game.HOME_TEAM_ABBREVIATION,
    game.AWAY_TEAM_ABBREVIATION,
    String(game.GAME_DATE).slice(0, 10),
    isUpcoming
  );
  // `detailTab=pick` links (the pick game, the day's cards) land on the pick card of the model tab;
  // on phones it sits below the forecast, so once more when that has loaded.
  useEffect(() => {
    if (initialTab === "pick" && isUpcoming) document.getElementById(PICK_CARD_ID)?.scrollIntoView({ block: "center" });
  }, [initialTab, isUpcoming, forecast.loading]);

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
        const next = DETAIL_TABS.find((id) => id === route.detailTab);
        if (next) setActiveTab(next);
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
          { id: "players" as const, label: language === "tr" ? "Oyuncular" : "Players" },
        ]),
    { id: "away" as const, label: nick(game.AWAY_TEAM_ABBREVIATION, game.AWAY_TEAM_NAME) },
    { id: "home" as const, label: nick(game.HOME_TEAM_ABBREVIATION, game.HOME_TEAM_NAME) },
    ...(isCompleted
      ? [
          { id: "highlights" as const, label: language === "tr" ? "Önemli anlar" : "Highlights" },
          { id: "pbp" as const, label: language === "tr" ? "Maç akışı" : "Play-by-play" },
        ]
      : []),
  ];

  const showTab = (id: DetailTab) => {
    setActiveTab(id);
    setPeriod("total");
    setSelectedLiveAthleteId(null);
    updateUrlRoute({ detailTab: id !== "game" ? id : null, athleteId: null }, true);
  };
  const liveHomeProb = lv?.status.state === "in" ? lv.winProbability[lv.winProbability.length - 1]?.home : undefined;

  const renderTeamPanel = (side: "home" | "away") => {
    const abbr = (side === "home" ? game.HOME_TEAM_ABBREVIATION : game.AWAY_TEAM_ABBREVIATION) ?? "";
    const name = side === "home" ? game.HOME_TEAM_NAME : game.AWAY_TEAM_NAME;
    const players = side === "home" ? topHome : topAway;
    const roster = side === "home" ? homeRoster : awayRoster;
    const openBoxPlayer = (p: PlayerBoxScore) => {
      const espnId = espnDetail ? (p.ESPN_ATHLETE_ID ?? matchEspnAthleteId(espnDetail, p.PLAYER_NAME ?? "", abbr)) : null;
      if (espnId) openLiveAthlete(espnId);
      else if (p.PLAYER_ID > 0) updateUrlRoute({ tab: "player-profile", playerId: p.PLAYER_ID });
    };
    return (
      <section className="space-y-5" aria-label={teamFull(abbr, name)}>
        {hasBox && <TeamTopPlayers players={players} onSelect={openBoxPlayer} />}
        {isCompleted && players.length > 0 && quarterData && quarterData.periods.length > 0 && (
          <PeriodTabs
            periods={quarterData.periods}
            value={period}
            onChange={setPeriod}
            totalLabel={language === "tr" ? "Maçın tamamı" : "Full game"}
          />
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
              onSelectPlayer={openBoxPlayer}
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
      </section>
    );
  };

  return (
    <div className="space-y-6">
      {refreshError && (
        <InlineError
          title={language === "tr" ? "Maç verisi yenilenemedi" : "Game data did not refresh"}
          message={refreshError}
          onRetry={onRefresh}
        />
      )}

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
        seasonLabel={seasonLabel}
        arenaName={arenaName}
        onBack={onBack}
        onRefresh={onRefresh}
        canRefresh={canRefresh}
        refreshState={refreshState}
        refreshDone={refreshDone}
        onSelectTeam={onSelectTeam}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={showTab}
      >
        {isUpcoming && (
          <GameForecast forecast={forecast} home={game.HOME_TEAM_ABBREVIATION} away={game.AWAY_TEAM_ABBREVIATION} />
        )}
        {liveHomeProb != null && (
          <div className="mx-auto w-full max-w-xl space-y-2 text-center">
            <WinChanceBar awayAbbr={game.AWAY_TEAM_ABBREVIATION} homeAbbr={game.HOME_TEAM_ABBREVIATION} homeProb={liveHomeProb} />
            <p className="text-xs tabular-nums text-text-secondary">
              {language === "tr"
                ? `Şu an kazanma şansı: %${100 - Math.round(liveHomeProb * 100)} / %${Math.round(liveHomeProb * 100)}`
                : `Win chance right now: ${100 - Math.round(liveHomeProb * 100)}% / ${Math.round(liveHomeProb * 100)}%`}
            </p>
          </div>
        )}
      </GameHero>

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
            <Columns
              main={
                <PlainSections className="space-y-3">
                  <h2 className="text-lg font-semibold text-text-primary">{language === "tr" ? "Son hareketler" : "Latest plays"}</h2>
                  <LiveFeed game={lv} freshIds={live.freshIds} photoFor={photoFor} onSelectAthlete={openLiveAthlete} />
                </PlainSections>
              }
              side={<OnCourt game={lv} photoFor={photoFor} onSelectAthlete={openLiveAthlete} />}
            />
          )}
        </div>
      )}

      {activeTab === "game" && hasBox && (
        <div role="tabpanel">
          <Columns
            main={
              <PlainSections className="space-y-9">
                {espnDetail && espnDetail.winProbability.length > 0 && (
                  <WinProbabilityChart game={espnDetail} teamName={liveTeamName} />
                )}
                <TeamStatsTable
                  away={awayBS ?? (teamStatAway as TeamBoxScore | null)}
                  home={homeBS ?? (teamStatHome as TeamBoxScore | null)}
                  awayPlayers={topAway}
                  homePlayers={topHome}
                />
              </PlainSections>
            }
            side={
              <>
                <TopPerformers topGame={topGame} />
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
                {awayQS && homeQS && awayQS.length > 0 && homeQS.length > 0 && (
                  <QuarterScores
                    away={nick(game.AWAY_TEAM_ABBREVIATION, game.AWAY_TEAM_NAME)}
                    home={nick(game.HOME_TEAM_ABBREVIATION, game.HOME_TEAM_NAME)}
                    awayScores={awayQS}
                    homeScores={homeQS}
                  />
                )}
                {(arenaName || officials.length > 0) && (
                  <div className="space-y-1 text-xs text-text-secondary">
                    {arenaName && <p>{arenaName}</p>}
                    {officials.length > 0 && (
                      <p>
                        {language === "tr" ? "Hakemler: " : "Officials: "}
                        {officials.map((o) => o.cleanName).join(", ")}
                      </p>
                    )}
                  </div>
                )}
              </>
            }
          />
        </div>
      )}

      {/* ── TEAM TABS ── */}
      {(activeTab === "home" || activeTab === "away") && (
        <div role="tabpanel" className="space-y-9">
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

      {activeTab === "prediction" && (
        <div role="tabpanel">
          <Columns
            main={
              <GamePredictionPanel
                forecast={forecast}
                home={game.HOME_TEAM_ABBREVIATION}
                away={game.AWAY_TEAM_ABBREVIATION}
                onShowPlayers={() => showTab("players")}
              />
            }
            side={
              <div id={PICK_CARD_ID}>
                <GamePickCard game={game} />
              </div>
            }
          />
        </div>
      )}

      {activeTab === "players" && (
        <div role="tabpanel">
          <PlayerProjections
            forecast={forecast}
            home={game.HOME_TEAM_ABBREVIATION}
            away={game.AWAY_TEAM_ABBREVIATION}
            date={String(game.GAME_DATE).slice(0, 10)}
          />
        </div>
      )}

      {/* ── HIGHLIGHTS TAB ── */}
      {activeTab === "highlights" && (
        <div role="tabpanel" aria-label="Highlights">
          <HighlightsTab
            gameId={game.GAME_ID}
            season={season ?? game.SEASON ?? gameDetail?.season ?? undefined}
            initialData={freshPlayByPlay}
            onShowAll={() => showTab("pbp")}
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
    </div>
  );
}
