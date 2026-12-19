import {
  Clock,
  RefreshCw,
  MapPin,
  ArrowLeft,
  Calendar,
} from "lucide-react";
import { useEffect, useState } from "react";
import TeamLogo from "../TeamLogo";
import type { GameFeedRow } from "../../types/gameFeed";
import { fmtTipoffTR, teamFull } from "./utils";
import { Button, Badge, LiveScore, ShareButton, Tabs } from "../common";
import { useLanguage } from "../../context/useLanguage";
import type { LiveGameDetail } from "../../api/liveGame";
import { LiveStatusLabel } from "../live/LiveStatusLabel";
import { statusText } from "../live/playText";
import { currentRun } from "../live/liveStats";


export type DetailTab = "feed" | "game" | "home" | "away" | "highlights" | "pbp" | "prediction" | "pick";

/** Score header of a game page: date and arena, teams and score, quarter lines, live run, section tabs. */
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
  firstHalfScore,
  seasonLabel,
  arenaName,
  arenaCity,
  onBack,
  onRefresh,
  canRefresh,
  refreshState,
  refreshDone,
  onSelectTeam,
  tabs,
  activeTab,
  onTabChange,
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
  firstHalfScore: string | null;
  seasonLabel: string;
  arenaName?: string | null;
  arenaCity?: string | null;
  onBack?: () => void;
  onRefresh?: () => void;
  canRefresh?: boolean;
  refreshState?: string;
  refreshDone?: boolean;
  onSelectTeam?: (abbr: string) => void;
  tabs: { id: DetailTab; label: string }[];
  activeTab: DetailTab;
  onTabChange: (id: DetailTab) => void;
}) {
  const { language, formatDate } = useLanguage();
  const isLive = lv != null;
  const run = lv && lv.status.state === "in" ? currentRun(lv) : null;
  const runTeam = run && lv ? (run.teamId === lv.home.id ? lv.home : lv.away) : null;
  const { passed, heroRef } = useHeroPassed();
  return (
    <>
      <div ref={heroRef} className="rounded-t bg-background-primary">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-light px-4 py-2 text-xs text-text-muted">
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
          {onBack && (
            // Plain like the date and arena next to it: no frame in a header row.
            <Button
              variant="ghost"
              size="sm"
              onClick={onBack}
              leftIcon={<ArrowLeft size={14} />}
              className="-ml-2 h-7 px-2 text-xs"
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
      </div>

      {/* Fixed-height sticky tab bar: never changes height on scroll, so scroll anchoring cannot bounce. */}
      <div className="sticky top-14 z-pinned flex items-center justify-between gap-4 border-y border-border-light bg-background-primary px-4 sm:px-5">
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
