import { ArrowLeft, RefreshCw } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import TeamLogo from "../TeamLogo";
import type { GameFeedRow } from "../../types/gameFeed";
import { fmtTipoffTR, teamFull } from "./utils";
import { Button, Card, LiveScore, ShareButton, Tabs } from "../common";
import { useLanguage } from "../../context/useLanguage";
import type { LiveGameDetail } from "../../api/liveGame";
import { LiveStatusLabel } from "../live/LiveStatusLabel";
import { periodLabel, statusText } from "../live/playText";
import { currentRun } from "../live/liveStats";


export type DetailTab = "feed" | "game" | "home" | "away" | "highlights" | "pbp" | "prediction" | "players";

/**
 * Top of a game page: a card with both teams, the score or tip-off and one optional line below them
 * (`children`: live or model win chance), then the pinned section tabs.
 */
export function GameHero({
  game,
  lv,
  isCompleted,
  homeScore,
  awayScore,
  homeWon,
  awayWon,
  homeRecord,
  awayRecord,
  homeQS,
  awayQS,
  seasonLabel,
  arenaName,
  onBack,
  onRefresh,
  canRefresh,
  refreshState,
  refreshDone,
  onSelectTeam,
  tabs,
  activeTab,
  onTabChange,
  children,
}: {
  game: GameFeedRow;
  lv: LiveGameDetail | null;
  isCompleted: boolean;
  homeScore: number | string | null;
  awayScore: number | string | null;
  homeWon: boolean;
  awayWon: boolean;
  homeRecord?: string;
  awayRecord?: string;
  homeQS?: number[];
  awayQS?: number[];
  seasonLabel: string;
  arenaName?: string | null;
  onBack?: () => void;
  onRefresh?: () => void;
  canRefresh?: boolean;
  refreshState?: string;
  refreshDone?: boolean;
  onSelectTeam?: (abbr: string) => void;
  tabs: { id: DetailTab; label: string }[];
  activeTab: DetailTab;
  onTabChange: (id: DetailTab) => void;
  children?: ReactNode;
}) {
  const { language, formatDate } = useLanguage();
  const tr = language === "tr";
  const isLive = lv != null;
  const upcoming = !isLive && !isCompleted;
  const run = lv && lv.status.state === "in" ? currentRun(lv) : null;
  const runTeam = run && lv ? (run.teamId === lv.home.id ? lv.home : lv.away) : null;
  const { passed, heroRef } = useHeroPassed();
  const date = formatDate(game.GAME_DATE, { day: "numeric", month: "long" });
  // Playoff and cup context; an ordinary regular season game needs none.
  const context = [
    /regular season/i.test(seasonLabel) ? null : seasonLabel,
    game.SERIES_GAME_NUMBER != null ? `${tr ? "Maç" : "Game"} ${game.SERIES_GAME_NUMBER}` : null,
    game.IS_ELIMINATION_GAME ? (tr ? "Eleme maçı" : "Elimination game") : null,
  ]
    .filter(Boolean)
    .join(", ");

  // Away-home, like the card itself; only once both first-half quarters are over.
  // ESPN sends period 0 once a game has ended, so the state is checked too.
  const halfOver = lv
    ? lv.status.state === "post" || lv.status.halftime || lv.status.period > 2
    : isCompleted;
  const halfScore =
    halfOver && awayQS && homeQS && awayQS.length >= 2 && homeQS.length >= 2
      ? `${tr ? "İY" : "HT"} ${awayQS[0] + awayQS[1]} - ${homeQS[0] + homeQS[1]}`
      : null;

  const team = (side: "away" | "home") => {
    const isAway = side === "away";
    const abbr = isAway ? game.AWAY_TEAM_ABBREVIATION : game.HOME_TEAM_ABBREVIATION;
    const name = teamFull(abbr, isAway ? game.AWAY_TEAM_NAME : game.HOME_TEAM_NAME);
    const record = isAway ? awayRecord : homeRecord;
    const place = isAway ? (tr ? "Deplasman" : "Away") : tr ? "Ev sahibi" : "Home";
    const own = isAway ? awayScore : homeScore;
    const other = isAway ? homeScore : awayScore;
    const behind = lv ? Number(own) < Number(other) : isCompleted && !(isAway ? awayWon : homeWon);
    return (
      <div className={`flex min-w-0 flex-1 flex-col items-center gap-2 sm:gap-6 ${isAway ? "sm:flex-row" : "sm:flex-row-reverse"} sm:justify-between`}>
        <button
          type="button"
          disabled={!onSelectTeam}
          onClick={() => onSelectTeam?.(abbr)}
          aria-label={`${name}: ${tr ? "takım sayfasını aç" : "open team page"}`}
          className={`group flex min-w-0 max-w-full cursor-pointer flex-col items-center gap-2 rounded text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus disabled:cursor-default sm:gap-4 ${
            isAway ? "sm:flex-row sm:text-left" : "sm:flex-row-reverse sm:text-right"
          }`}
        >
          <TeamLogo abbr={abbr} name={name} size={48} className="shrink-0" />
          <span className="min-w-0 max-w-full">
            <span className="block truncate text-base font-semibold text-text-primary group-hover:underline sm:text-lg">
              {name}
              {record && <span className="ml-1.5 text-xs font-normal tabular-nums text-text-secondary">({record})</span>}
            </span>
            <span className="hidden text-xs text-text-secondary sm:block">{place}</span>
          </span>
        </button>
        {!upcoming && (
          <LiveScore
            value={own == null ? null : Number(own)}
            className={`text-3xl font-bold tabular-nums ${behind ? "text-text-secondary" : "text-text-primary"}`}
          />
        )}
      </div>
    );
  };

  return (
    <>
      <div ref={heroRef}>
        <Card padding="md" className="space-y-4">
          <div className="flex min-h-8 items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2.5 text-xs text-text-secondary">
              {onBack ? (
                <>
                  {/* Phones go back from the site header, so they only need the date. */}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={onBack}
                    leftIcon={<ArrowLeft size={14} strokeWidth={1.5} aria-hidden="true" />}
                    aria-label={tr ? "Maçlara dön" : "Back to games"}
                    className="-ml-2 hidden px-2 lg:inline-flex"
                  >
                    {tr ? "Maçlar" : "Games"}
                  </Button>
                  <span className="hidden text-text-muted lg:inline">·</span>
                  <span>{date}</span>
                </>
              ) : (
                <span>{date}</span>
              )}
              {context && <span className="truncate">· {context}</span>}
            </div>
            <div className="flex items-center gap-2">
              {(isCompleted || isLive) && (
                <ShareButton
                  variant="ghost"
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
                  variant="ghost"
                  size="sm"
                  disabled={refreshState === "running" || refreshDone}
                  onClick={onRefresh}
                  isLoading={refreshState === "running"}
                  leftIcon={!refreshState || refreshState !== "running" ? <RefreshCw size={14} /> : undefined}
                  className="h-7 px-2.5 text-xs"
                >
                  {refreshDone
                    ? (language === "tr" ? "Veri alındı" : "Cached")
                    : refreshState === "failed"
                      ? (language === "tr" ? "Yeniden dene" : "Retry")
                      : (language === "tr" ? "Kutu puanı çek" : "Fetch box score")}
                </Button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-8">
            {team("away")}
            <div className="flex shrink-0 flex-col items-center text-center text-sm text-text-secondary">
              {lv ? (
                lv.status.state === "in" ? (
                  <>
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-status-error-text">
                      <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-status-error" aria-hidden="true" />
                      {tr ? "Canlı" : "Live"}
                    </span>
                    {lv.status.halftime || lv.status.endOfPeriod ? (
                      <span className="font-semibold text-text-primary">{statusText(lv.status, tr)}</span>
                    ) : (
                      <>
                        <span className="text-2xl font-bold tabular-nums text-text-primary">{lv.status.clock}</span>
                        <span>{periodLabel(lv.status.period, tr)}</span>
                      </>
                    )}
                    {runTeam && run && (
                      <span className="text-xs tabular-nums">
                        {tr ? `${runTeam.abbr} ${run.points}-0 seri` : `${runTeam.abbr} ${run.points}-0 run`}
                      </span>
                    )}
                  </>
                ) : (
                  <span>{statusText(lv.status, tr)}</span>
                )
              ) : isCompleted ? (
                <span>{tr ? "Bitti" : "Final"}</span>
              ) : (
                <>
                  <span className="text-xl font-bold tabular-nums text-text-primary sm:text-3xl">
                    {fmtTipoffTR(game.GAME_START_UTC, language) ?? (game.GAME_STATUS || (tr ? "Saat belli değil" : "Time not set"))}
                  </span>
                  {arenaName && <span className="hidden text-xs sm:block">{arenaName}</span>}
                </>
              )}
              {halfScore && <span className="text-xs tabular-nums">{halfScore}</span>}
            </div>
            {team("home")}
          </div>
          {children}
        </Card>
      </div>

      {/* Fixed-height sticky tab bar: never changes height on scroll, so scroll anchoring cannot bounce. */}
      <div className="sticky top-14 z-pinned flex items-center justify-between gap-4 border-b border-border-light bg-background-page">
        <Tabs
          ariaLabel={language === "tr" ? "Maç detay bölümleri" : "Game detail sections"}
          activeKey={activeTab}
          onChange={(id) => onTabChange(id as DetailTab)}
          bordered={false}
          items={tabs}
        />
        <div
          aria-hidden={!passed}
          className={`hidden shrink-0 items-center gap-2 text-xs tabular-nums transition-opacity duration-150 lg:flex ${
            passed ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
        >
          <TeamLogo abbr={game.AWAY_TEAM_ABBREVIATION} name={game.AWAY_TEAM_NAME} size={18} className="shrink-0" />
          <span className={awayWon ? "font-semibold text-text-primary" : "font-medium text-text-secondary"}>
            {game.AWAY_TEAM_ABBREVIATION}
          </span>
          {lv ? (
            <span className="font-semibold text-text-primary">
              <LiveScore value={lv.away.score} /> – <LiveScore value={lv.home.score} />
            </span>
          ) : isCompleted ? (
            <span className="font-semibold text-text-primary">
              {awayScore ?? "—"} – {homeScore ?? "—"}
            </span>
          ) : (
            <span className="text-text-tertiary">@</span>
          )}
          <span className={homeWon ? "font-semibold text-text-primary" : "font-medium text-text-secondary"}>
            {game.HOME_TEAM_ABBREVIATION}
          </span>
          <TeamLogo abbr={game.HOME_TEAM_ABBREVIATION} name={game.HOME_TEAM_NAME} size={18} className="shrink-0" />
          {lv && <LiveStatusLabel status={lv.status} compact />}
        </div>
      </div>
    </>
  );
}

/** Site header height (h-14) plus its 1px border: the tab bar pins right below it. */
const HEADER_PX = 57;

/** True once the full hero above the sticky tab bar has scrolled above the site header. */
function useHeroPassed() {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [passed, setPassed] = useState(false);
  useEffect(() => {
    if (!el || typeof IntersectionObserver === "undefined") return;
    const obs = new IntersectionObserver(
      ([entry]) => setPassed(!entry.isIntersecting && entry.boundingClientRect.bottom <= HEADER_PX),
      { rootMargin: `-${HEADER_PX}px 0px 0px 0px`, threshold: 0 },
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [el]);
  return { passed, heroRef: setEl };
}
