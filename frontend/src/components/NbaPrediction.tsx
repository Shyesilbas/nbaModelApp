import { useState, useEffect, useCallback, useMemo } from "react";
import {
  AlertTriangle,
  Activity,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Calendar,
  History,
  Search,
} from "lucide-react";

import TeamLogo from "./TeamLogo";
import { Button, DatePicker, EmptyState, InlineError, Input, Skeleton, PageHeader, ShareButton, Tabs } from "./common";
import {
  normalizeGameFullPrediction,
  predictGameFull,
  type NormalizedPrediction,
} from "../api/predictions";
import type { GameFeedRow } from "../types/gameFeed";
import { loadArchivedGameIndex } from "../lib/archiveData";
import { loadPrivateApiFresh } from "../lib/dataCache";
import { NBA_TEAMS, getTeamShortName } from "../lib/nbaTeams";
import { CURRENT_SEASON, MIN_PREDICTION_DATE } from "../lib/constants";
import { useLanguage } from "../context/useLanguage";
import { fetchOdds, type OddsMap } from "../api/pickem";
import { usDate } from "../lib/dates";

import {
  MatchupHeroCard,
  MatchupTacticalHub,
  ModelExplanationSection,
  PlayerSpotlight,
  InjuryReportPanel,
  InjuryChangesList,
  InjuryReportStamp,
  ModelChangelogModal,
  type InjuryReportSummary,
  type InjuryChange,
} from "./prediction";

interface NbaPredictionProps {
  initialGame?: {
    home: string;
    away: string;
    date: string;
  } | null;
  onClearInitialGame?: () => void;
}


export default function NbaPrediction({ initialGame, onClearInitialGame }: NbaPredictionProps = {}) {
  const { t, language, formatDate } = useLanguage();
  const tr = language === "tr";
  const [home, setHome] = useState(initialGame?.home || "");
  const [away, setAway] = useState(initialGame?.away || "");
  const [date, setDate] = useState(initialGame?.date || "");
  const [result, setResult] = useState<NormalizedPrediction | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [seasonGames, setSeasonGames] = useState<GameFeedRow[]>([]);
  const [selectedDate, setSelectedDate] = useState<string>(initialGame?.date || "");
  const [initialTargetDate] = useState<string | undefined>(initialGame?.date);
  const [loadingData, setLoadingData] = useState(true);
  const [dataLoadFailed, setDataLoadFailed] = useState(false);
  const dataError = dataLoadFailed ? t.predictions.scheduleLoadError : null;

  const [teamQuery, setTeamQuery] = useState("");
  const [injuryState, setInjuryState] = useState<{
    key: string;
    report: InjuryReportSummary | null;
    changes: InjuryChange[];
  } | null>(null);
  const [selectorOpen, setSelectorOpen] = useState(true);
  const [activeResultTab, setActiveResultTab] = useState<"overview" | "explanation" | "players">("overview");
  const [changelogOpen, setChangelogOpen] = useState(false);

  useEffect(() => {
    let active = true;
    loadArchivedGameIndex(CURRENT_SEASON)
      .then((scheduleGames) => {
        if (!active) return;
        setSeasonGames(scheduleGames);
        setDataLoadFailed(false);

        const nbaToday = usDate(0);
        const dates = Array.from(
          new Set(scheduleGames.map((g) => g.GAME_DATE?.slice(0, 10)).filter(Boolean))
        ).sort();

        let initialDate = initialTargetDate;
        if (!initialDate || !dates.includes(initialDate)) {
          initialDate = dates.find((d) => d >= nbaToday) || dates[dates.length - 1] || "";
        }
        setSelectedDate(initialDate);
      })
      .catch((err: unknown) => {
        console.error("Error loading schedule games:", err);
        if (active) setDataLoadFailed(true);
      })
      .finally(() => {
        if (active) setLoadingData(false);
      });
    return () => {
      active = false;
    };
  }, [initialTargetDate]);

  const uniqueDates = useMemo(() => {
    const isCompletedGame = (g: GameFeedRow) => {
      const homeScore = Number(g.HOME_SCORE);
      const awayScore = Number(g.AWAY_SCORE);
      return !isNaN(homeScore) && !isNaN(awayScore) && (homeScore > 0 || awayScore > 0);
    };

    const dates = new Set<string>();
    for (const g of seasonGames) {
      if (!isCompletedGame(g) && g.GAME_DATE) {
        dates.add(g.GAME_DATE.slice(0, 10));
      }
    }
    return Array.from(dates).sort();
  }, [seasonGames]);

  const dateGames = useMemo(() => {
    if (!selectedDate) return [];
    const isCompletedGame = (g: GameFeedRow) => {
      const homeScore = Number(g.HOME_SCORE);
      const awayScore = Number(g.AWAY_SCORE);
      return !isNaN(homeScore) && !isNaN(awayScore) && (homeScore > 0 || awayScore > 0);
    };
    const seen = new Set<string>();
    return seasonGames
      .filter((g) => g.GAME_DATE?.slice(0, 10) === selectedDate && !isCompletedGame(g))
      .filter((g) => {
        if (g.GAME_ID && seen.has(g.GAME_ID)) return false;
        if (g.GAME_ID) seen.add(g.GAME_ID);
        return true;
      });
  }, [selectedDate, seasonGames]);

  const injuryKey =
    home && away && home !== away && date && date >= usDate(0) && date <= usDate(1)
      ? `${home}|${away}|${date}`
      : null;

  useEffect(() => {
    if (!injuryKey) return;
    let active = true;
    loadPrivateApiFresh<{ report: InjuryReportSummary | null; changes: InjuryChange[] }>(
      `/frontend-data-api/injury-changes?home=${encodeURIComponent(home)}&away=${encodeURIComponent(away)}&date=${encodeURIComponent(date)}`
    )
      .then((r) => {
        if (!active) return;
        setInjuryState({ key: injuryKey, report: r.report, changes: r.changes ?? [] });
      })
      .catch(() => {
        if (!active) return;
        setInjuryState({ key: injuryKey, report: null, changes: [] });
      });
    return () => {
      active = false;
    };
  }, [injuryKey, home, away, date]);

  const injuryChanges = injuryKey && injuryState?.key === injuryKey ? injuryState.changes : [];
  const latestReport = injuryKey && injuryState?.key === injuryKey ? injuryState.report : null;

  const todayStr = usDate(0);

  const submitGame = useCallback(
    async (h: string, a: string, d: string) => {
      setError(null);
      setLoading(true);
      try {
        if (!h || !a) throw new Error(t.predictions.selectTeamsError);
        if (h === a) throw new Error(t.predictions.sameTeamError);
        if (!d) throw new Error(tr ? "Lütfen maç tarihini seçin." : "Please select a game date.");
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) {
          throw new Error(tr ? "Geçersiz tarih formatı (YYYY-MM-DD olmalı)." : "Invalid date format (must be YYYY-MM-DD).");
        }
        if (d < MIN_PREDICTION_DATE) {
          throw new Error(t.predictions.dateOutOfRange.replace("{season}", CURRENT_SEASON));
        }

        const data = await predictGameFull({
          home_team_id: h,
          away_team_id: a,
          prediction_date: d,
        });
        const normalized = normalizeGameFullPrediction(data, h, a, d);
        setResult(normalized);
        setActiveResultTab("overview");
        setSelectorOpen(false);
      } catch (e: unknown) {
        const msg = e instanceof Error && e.message ? e.message : "";
        setError(msg || (tr ? "Bilinmeyen bir hata oluştu." : "An unknown error occurred."));
      } finally {
        setLoading(false);
      }
    },
    [t, tr]
  );

  useEffect(() => {
    if (initialGame?.home && initialGame?.away && initialGame?.date) {
      onClearInitialGame?.();
    }
  }, [initialGame, onClearInitialGame]);

  const getTeamInfo = (abbr: string) =>
    NBA_TEAMS.find((team) => team.abbr === abbr) || { abbr, name: abbr, color: NBA_TEAMS[0]?.color || "" };

  const teamAbbr = (abbr: string) => abbr?.toUpperCase?.() || "";

  const handleSelectGame = (game: GameFeedRow) => {
    setHome(game.HOME_TEAM_ABBREVIATION);
    setAway(game.AWAY_TEAM_ABBREVIATION);
    setDate(game.GAME_DATE);
    setResult(null);
    setActiveResultTab("overview");
    setError(null);
    setSelectorOpen(false);
    void submitGame(game.HOME_TEAM_ABBREVIATION, game.AWAY_TEAM_ABBREVIATION, game.GAME_DATE);
  };

  const submit = useCallback(() => {
    return submitGame(home, away, date);
  }, [submitGame, home, away, date]);

  const filteredSchedule = dateGames.filter((g) => {
    const q = teamQuery.trim().toLowerCase();
    if (!q) return true;
    return [g.HOME_TEAM_ABBREVIATION, g.AWAY_TEAM_ABBREVIATION].some((abbr) => {
      const info = getTeamInfo(teamAbbr(abbr));
      return abbr?.toLowerCase().includes(q) || info.name.toLowerCase().includes(q);
    });
  });

  const homeInfo = getTeamInfo(home);
  const awayInfo = getTeamInfo(away);

  // The model's win chance on each card, from the same numbers the pick game prices with. Optional:
  // games without a stored probability (or a failed request) simply show no percentage.
  const oddsKey = dateGames.map((g) => g.GAME_ID).join(",");
  const [cardOdds, setCardOdds] = useState<{ key: string; odds: OddsMap } | null>(null);
  useEffect(() => {
    if (!oddsKey) return;
    let cancelled = false;
    fetchOdds(oddsKey.split(",")).then(
      (odds) => !cancelled && setCardOdds({ key: oddsKey, odds }),
      () => !cancelled && setCardOdds({ key: oddsKey, odds: {} }),
    );
    return () => {
      cancelled = true;
    };
  }, [oddsKey]);
  const oddsByGame = cardOdds?.key === oddsKey ? cardOdds.odds : {};

  const winnerAbbr = result?.win_probability?.predicted_winner || result?.predicted_winner;
  const winnerInfo = winnerAbbr ? getTeamInfo(winnerAbbr) : null;
  // The WIN and SCORE models share most inputs; they name different leaders only in near coin-flip games.
  const predMargin = result?.score_prediction?.predicted_margin;
  const scoreLeader = predMargin == null ? null : predMargin >= 0 ? result?.home_team : result?.away_team;
  const modelsSplit = Boolean(winnerAbbr && scoreLeader && scoreLeader !== winnerAbbr);

  const handleBackToGames = () => {
    setHome("");
    setAway("");
    setDate("");
    setResult(null);
    setError(null);
    setSelectorOpen(true);
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={t.menu.predictions}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setChangelogOpen(true)}
              leftIcon={<History size={15} strokeWidth={1.5} aria-hidden="true" />}
            >
              {tr ? "Değişiklik notları (v16)" : "Changelog (v16)"}
            </Button>
            {home && away && date && (
              <>
                {result && result.win_probability && !result.win_probability.error && (
                  <ShareButton
                    getPayload={() => ({
                      kind: "model-prediction",
                      dateLabel: formatDate(date),
                      awayTeam: away,
                      homeTeam: home,
                      awayName: awayInfo.name,
                      homeName: homeInfo.name,
                      homeWinProb: result.win_probability?.home_win_probability ?? 0.5,
                      awayWinProb: result.win_probability?.away_win_probability ?? 0.5,
                      predHomeScore: result.score_prediction?.predicted_home_score ?? 110,
                      predAwayScore: result.score_prediction?.predicted_away_score ?? 108,
                    })}
                  />
                )}
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleBackToGames}
                  leftIcon={<ArrowLeft size={14} strokeWidth={1.5} aria-hidden="true" />}
                >
                  {tr ? "Maçlara dön" : "Back to games"}
                </Button>
              </>
            )}
          </div>
        }
      />
      <ModelChangelogModal isOpen={changelogOpen} onClose={() => setChangelogOpen(false)} />

      {loadingData ? (
        <div className="space-y-5" aria-busy="true" aria-label={t.predictions.loadingEngine}>
          <Skeleton className="h-24 w-full rounded" />
          <Skeleton className="h-64 w-full rounded" />
        </div>
      ) : (
        <div className="space-y-5">
          {dataError && (
            <div className="flex items-start gap-3 rounded border border-status-warning-border bg-status-warning-bg p-4 text-status-warning-text">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              <p className="m-0 text-xs font-medium">{dataError}</p>
            </div>
          )}

          {/* SECTION 1: SELECTION PANEL */}
          <div className="overflow-hidden rounded border border-border-light bg-background-primary shadow-sm">
            <button
              id="selector-toggle"
              type="button"
              aria-expanded={selectorOpen}
              onClick={() => setSelectorOpen((v) => !v)}
              className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-background-tertiary sm:px-5"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                {home && away && date ? (
                  <>
                    <TeamLogo abbr={away} name={awayInfo.name} size={20} className="shrink-0" />
                    <span className="truncate text-sm font-semibold text-text-primary">
                      {awayInfo.name} @ {homeInfo.name}
                    </span>
                    <TeamLogo abbr={home} name={homeInfo.name} size={20} className="shrink-0" />
                    <span className="hidden text-xs tabular-nums text-text-tertiary sm:inline">· {formatDate(date)}</span>
                  </>
                ) : (
                  <>
                    <Calendar size={16} className="shrink-0 text-text-secondary" aria-hidden="true" />
                    <span className="text-sm text-text-secondary">
                      {tr ? "Maç seç" : "Select a game"}
                    </span>
                  </>
                )}
              </div>
              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-text-secondary">
                {!selectorOpen && home && away && (tr ? "Değiştir" : "Change")}
                {selectorOpen ? (
                  <ChevronUp size={16} aria-hidden="true" />
                ) : (
                  <ChevronDown size={16} aria-hidden="true" />
                )}
              </span>
            </button>

            {selectorOpen && (
              <div className="space-y-4 border-t border-border-light px-5 pb-5 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <DatePicker
                    dates={uniqueDates}
                    value={selectedDate}
                    onChange={setSelectedDate}
                    todayStr={todayStr}
                    formatDate={formatDate}
                    order="asc"
                    className="shrink-0"
                  />
                  <div className="w-full sm:w-64">
                    <Input
                      type="text"
                      autoComplete="off"
                      aria-label={tr ? "Takım ara" : "Search team"}
                      placeholder={tr ? "Takım ara" : "Search team"}
                      leftIcon={<Search size={16} strokeWidth={1.5} />}
                      value={teamQuery}
                      onChange={(e) => setTeamQuery(e.target.value)}
                      className="h-9"
                    />
                  </div>
                </div>

                {filteredSchedule.length === 0 ? (
                  <EmptyState
                    compact
                    title={
                      teamQuery
                        ? (tr ? "Aramaya uyan maç bulunamadı" : "No games match your search")
                        : (tr ? "Bu tarih için oynanmamış maç yok" : "No upcoming games for this date")
                    }
                  />
                ) : (
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    {filteredSchedule.map((g) => {
                      const isSelected =
                        home === g.HOME_TEAM_ABBREVIATION &&
                        away === g.AWAY_TEAM_ABBREVIATION &&
                        date === g.GAME_DATE;
                      const h = getTeamInfo(teamAbbr(g.HOME_TEAM_ABBREVIATION));
                      const a = getTeamInfo(teamAbbr(g.AWAY_TEAM_ABBREVIATION));
                      return (
                        <button
                          key={g.GAME_ID}
                          type="button"
                          onClick={() => handleSelectGame(g)}
                          aria-pressed={isSelected}
                          className={`flex cursor-pointer items-center justify-between gap-3 rounded border p-3 text-left transition-colors ${
                            isSelected
                              ? "border-accent-blue bg-accent-blue-50"
                              : "border-border bg-background-primary hover:border-card-border-hover"
                          }`}
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="flex shrink-0 items-center gap-1">
                              <TeamLogo abbr={a.abbr} name={a.name} size={28} />
                              <TeamLogo abbr={h.abbr} name={h.name} size={28} />
                            </div>
                            <span className="truncate text-sm font-semibold text-text-primary">
                              {getTeamShortName(a.abbr, a.name)} @ {getTeamShortName(h.abbr, h.name)}
                            </span>
                          </div>
                          {(() => {
                            const p = oddsByGame[g.GAME_ID]?.homeProb;
                            if (p == null) {
                              return g.SEASON_TYPE && g.SEASON_TYPE !== "Regular Season" ? (
                                <span className="shrink-0 text-xs text-text-muted">{g.SEASON_TYPE}</span>
                              ) : null;
                            }
                            const fav = p >= 0.5 ? h : a;
                            return (
                              <span className="shrink-0 text-xs tabular-nums text-text-secondary">
                                {fav.abbr}{" "}
                                <span className="font-semibold text-text-primary">%{Math.round(Math.max(p, 1 - p) * 100)}</span>
                              </span>
                            );
                          })()}
                        </button>
                      );
                    })}
                  </div>
                )}

                {home && away && date && (
                  <div className="flex flex-wrap items-center gap-3">
                    <Button
                      type="button"
                      variant="primary"
                      size="md"
                      onClick={submit}
                      isLoading={loading}
                      id="run-prediction-main-btn"
                    >
                      {loading
                        ? tr
                          ? "Hesaplanıyor..."
                          : "Calculating..."
                        : result
                          ? tr
                            ? "Tahmini Yenile"
                            : "Rerun Prediction"
                          : t.predictions.generatePrediction}
                    </Button>
                  </div>
                )}

                {home && away && date && home !== away && date >= usDate(0) && date <= usDate(1) && (
                  <div className="space-y-2">
                    <InjuryReportStamp published={latestReport?.published_et} mode="latest" />
                    {latestReport && (
                      <InjuryReportPanel
                        report={latestReport}
                        homeInfo={getTeamInfo(home)}
                        awayInfo={getTeamInfo(away)}
                      />
                    )}
                    {latestReport && injuryChanges.length === 0 && (
                      <p className="text-xs text-text-secondary">
                        {tr
                          ? "Bugünkü raporlarda bu iki takımın oyuncularında durum değişikliği yok."
                          : "No status changes for these teams in today's reports."}
                      </p>
                    )}
                    {injuryChanges.length > 0 && <InjuryChangesList changes={injuryChanges} />}
                  </div>
                )}
              </div>
            )}
          </div>

          {error && (
            <InlineError
              title={tr ? "Tahmin oluşturulamadı" : "Prediction failed"}
              message={error}
              onRetry={home && away && date ? submit : undefined}
            />
          )}

          {loading && (
            <div className="space-y-5" aria-busy="true" aria-label={tr ? "Tahmin hazırlanıyor" : "Running prediction"}>
              <Skeleton className="h-64 w-full rounded" />
              <Skeleton className="h-96 w-full rounded" />
            </div>
          )}

          {!loading && !error && (!home || !away || !date) && (
            <EmptyState
              icon={<Activity size={24} strokeWidth={1.5} />}
              title={tr ? "Karşılaşma seç" : "Select a matchup"}
              description={
                tr
                  ? "Model simülasyonunu çalıştırmak için yukarıdaki fikstürden bir maç seç."
                  : "Pick a game from the schedule above to run the model."
              }
            />
          )}

          {/* RESULT SECTIONS */}
          {result && !loading && (
            <div className="space-y-5">
              {(result.win_probability?.error || result.score_prediction?.error) && (
                <div className="space-y-1 rounded border border-status-warning-border bg-status-warning-bg p-4 text-xs font-medium text-status-warning-text">
                  {result.win_probability?.error && (
                    <p className="m-0 flex items-center gap-1.5">
                      <AlertTriangle size={16} aria-hidden="true" />
                      {t.predictions.winProbability}: {result.win_probability.error}
                    </p>
                  )}
                  {result.score_prediction?.error && (
                    <p className="m-0 flex items-center gap-1.5">
                      <AlertTriangle size={16} aria-hidden="true" />
                      {t.predictions.expectedScore}: {result.score_prediction.error}
                    </p>
                  )}
                </div>
              )}

              {modelsSplit && winnerAbbr && scoreLeader && predMargin != null && (
                <div className="flex items-start gap-2.5 border-l-2 border-status-info pl-3">
                  <div className="space-y-0.5">
                    <p className="m-0 text-sm font-medium text-text-primary">{tr ? "Başabaş maç" : "Toss-up game"}</p>
                    <p className="m-0 text-xs leading-relaxed text-text-secondary">
                      {tr
                        ? `Kazanma modeli ${winnerAbbr} tarafını, skor modeli ise ${scoreLeader} tarafını ${Math.abs(predMargin).toFixed(1)} sayı önde görüyor. Kazanan tahmini kazanma modelinden gelir.`
                        : `The win model favors ${winnerAbbr}, while the score model has ${scoreLeader} ahead by ${Math.abs(predMargin).toFixed(1)} points. The pick comes from the win model.`}
                    </p>
                  </div>
                </div>
              )}

              {(result.is_preseason ||
                result.season_type === "Pre Season" ||
                result.season_type === "Preseason") && (
                <div className="flex items-start gap-2.5 border-l-2 border-status-info pl-3">
                  <div className="space-y-0.5">
                    <p className="m-0 text-sm font-medium text-text-primary">
                      {tr ? "Hazırlık Maçı Kalibrasyonu Devrede" : "Pre-Season Calibration Active"}
                    </p>
                    <p className="m-0 text-xs leading-relaxed text-text-secondary">
                      {t.predictions.preseasonNote}
                    </p>
                  </div>
                </div>
              )}

              {result.win_probability && !result.win_probability.error && winnerInfo && (
                <MatchupHeroCard
                  result={result}
                  homeInfo={homeInfo}
                  awayInfo={awayInfo}
                  winnerInfo={winnerInfo}
                  date={date}
                  onRefresh={submit}
                  isLoading={loading}
                />
              )}

              <InjuryReportStamp published={result.injury_report?.published_et} mode="used" />

              <section className="overflow-hidden rounded border border-border-light bg-background-primary shadow-sm">
                <Tabs
                  ariaLabel={tr ? "Tahmin raporu bölümleri" : "Prediction report sections"}
                  activeKey={activeResultTab}
                  onChange={setActiveResultTab}
                  className="px-4 sm:px-5"
                  items={[
                    { id: "overview", label: tr ? "Genel bakış" : "Overview" },
                    { id: "explanation", label: tr ? "Gerekçe" : "Rationale" },
                    { id: "players", label: tr ? "Oyuncular" : "Players" },
                  ]}
                />

                <div role="tabpanel" className="space-y-5 p-4 sm:p-5 lg:p-6">
                  {activeResultTab === "overview" && (
                    <>
                      {result.win_probability && !result.win_probability.error && winnerInfo && (
                        <MatchupTacticalHub
                          result={result}
                          homeInfo={homeInfo}
                          awayInfo={awayInfo}
                          winnerInfo={winnerInfo}
                        />
                      )}
                      <div className="border-t border-border-light pt-3 text-xs leading-relaxed text-text-tertiary">
                        {t.predictions.disclaimerText}
                        {result.final_display_recommendation?.warning && (
                          <span className="mt-1 block font-medium text-status-warning-text">
                            {result.final_display_recommendation.warning}
                          </span>
                        )}
                      </div>
                    </>
                  )}

                  {activeResultTab === "explanation" && (
                    <ModelExplanationSection result={result} homeInfo={homeInfo} awayInfo={awayInfo} />
                  )}

                  {activeResultTab === "players" &&
                    (result.player_predictions && !result.player_predictions.error ? (
                      <div className="space-y-5">
                        <InjuryReportPanel
                          report={result.injury_report}
                          homeInfo={homeInfo}
                          awayInfo={awayInfo}
                        />
                        <PlayerSpotlight
                          players={result.player_predictions}
                          homeInfo={homeInfo}
                          awayInfo={awayInfo}
                          gameDate={date}
                          season={CURRENT_SEASON}
                        />
                      </div>
                    ) : (
                      <EmptyState
                        compact
                        title={tr ? "Oyuncu projeksiyonu yok" : "No player projections"}
                        description={tr ? "Bu tahmin için oyuncu projeksiyonları oluşturulamadı." : "Player projections could not be generated for this prediction."}
                      />
                    ))}
                </div>
              </section>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
