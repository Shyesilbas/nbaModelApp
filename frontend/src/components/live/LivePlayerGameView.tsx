import { useMemo, useState, type ReactNode } from "react";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { Button, Card, EmptyState, Select, Tabs } from "../common";
import PlayerPhoto from "../PlayerPhoto";
import TeamLogo from "../TeamLogo";
import { useLanguage } from "../../context/useLanguage";
import type { LiveAthlete, LiveGameDetail } from "../../api/liveGame";
import { getTeamShortName } from "../../lib/nbaTeams";
import { updateUrlRoute } from "../../lib/router";
import { calcFantasyPoints } from "../../lib/fantasyPoints";
import type { FeedEntry } from "./feed";
import { computeLivePlayerStats } from "./livePlayerStats";
import { LiveShotChart } from "./LiveShotChart";
import { statusText } from "./playText";
import { PlayerLogRow } from "./PlayerLogRow";
import { PlayerBreakdownTab } from "./PlayerBreakdownTab";
import { MetricBarRow } from "./LivePlayerParts";
import { formatElapsedStamp, periodShort, ratioPct, signed, type LogFilter, type Photo, type ViewTab } from "./livePlayerFormat";

export function LivePlayerGameView({
  game,
  entries,
  athleteId,
  photoFor,
  backLabel,
  hideProfileLink = false,
  headerAction,
  onBack,
  onSelectAthlete,
}: {
  game: LiveGameDetail;
  entries: FeedEntry[];
  athleteId: string;
  photoFor: (a: LiveAthlete | undefined) => Photo;
  backLabel?: string;
  /** Hide "Open season profile" when already opened from that player's profile. */
  hideProfileLink?: boolean;
  /** Optional action rendered inline on the right of the top bar (e.g. "Open game details"). */
  headerAction?: ReactNode;
  onBack: () => void;
  onSelectAthlete: (athleteId: string) => void;
}) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const [viewTab, setViewTab] = useState<ViewTab>("overview");
  const [logFilter, setLogFilter] = useState<LogFilter>("all");
  const [selectedPeriod, setSelectedPeriod] = useState<string>("total");
  const [selectedStint, setSelectedStint] = useState<string>("total");

  const stats = useMemo(() => computeLivePlayerStats(game, athleteId, entries), [game, athleteId, entries]);
  const espnFloor = Object.values(game.athletes).some((a) => a.onCourt);
  const onFloor = espnFloor ? Boolean(game.athletes[athleteId]?.onCourt) : Boolean(stats?.onFloor);

  const teammateOptions = useMemo(() => {
    const cur = game.athletes[athleteId];
    if (!cur) return [];
    return Object.values(game.athletes)
      .filter((a) => a.teamId === cur.teamId)
      .sort((a, b) => Number(b.starter) - Number(a.starter) || a.name.localeCompare(b.name))
      .map((a) => ({
        value: a.id,
        label: a.jersey ? `#${a.jersey} ${a.name}` : a.name,
      }));
  }, [game.athletes, athleteId]);

  const filteredItems = useMemo(() => {
    if (!stats) return [];
    const list = stats.feedItems.filter(({ entry, roles }) => {
      if (logFilter === "scoring") {
        return (
          (roles.includes("actor") && entry.points > 0) ||
          roles.includes("assist")
        );
      }
      if (logFilter === "shots") {
        return roles.includes("actor") && (entry.kind === "shot" || entry.kind === "freeThrows");
      }
      return true;
    });
    return [...list].reverse();
  }, [stats, logFilter]);

  if (!stats) {
    return (
      <Card padding="md" className="space-y-3">
        <Button variant="ghost" size="sm" onClick={onBack} leftIcon={<ArrowLeft size={14} strokeWidth={1.5} aria-hidden="true" />}>
          {tr ? "Maç akışına dön" : "Back to game feed"}
        </Button>
        <p className="text-sm text-text-secondary">
          {tr ? "Oyuncu bilgisi bulunamadı." : "Player details not found."}
        </p>
      </Card>
    );
  }

  const { athlete, counts } = stats;
  const team = athlete.teamId === game.home.id ? game.home : game.away;
  const opp = athlete.teamId === game.home.id ? game.away : game.home;
  const teamShort = getTeamShortName(team.abbr, team.name);
  const oppShort = getTeamShortName(opp.abbr, opp.name);
  const photo = photoFor(athlete);
  const reb = counts.oreb + counts.dreb;
  const fg2m = counts.fgm - counts.fg3m;
  const fg2a = counts.fga - counts.fg3a;
  const fantasyPoints = calcFantasyPoints({
    pts: counts.pts,
    fgm: counts.fgm,
    fga: counts.fga,
    fg3m: counts.fg3m,
    ftm: counts.ftm,
    fta: counts.fta,
    reb,
    ast: counts.ast,
    stl: counts.stl,
    blk: counts.blk,
    tov: counts.tov,
  });

  const primaryStats = [
    { label: tr ? "SAYI" : "PTS", value: String(counts.pts), accent: counts.pts > 0 },
    {
      label: tr ? "RİB" : "REB",
      value: String(reb),
      sub: reb > 0 ? `${counts.oreb}${tr ? "H" : "O"}/${counts.dreb}${tr ? "S" : "D"}` : undefined,
      accent: false,
    },
    { label: "AST", value: String(counts.ast), accent: false },
  ];

  const secondaryStats: { label: string; value: string; tone?: "success" | "error" | "accent" }[] = [
    { label: tr ? "DK" : "MIN", value: stats.minutesDisplay },
    { label: "FG", value: `${counts.fgm}/${counts.fga}` },
    { label: "3P", value: `${counts.fg3m}/${counts.fg3a}` },
    { label: tr ? "TÇ" : "STL", value: String(counts.stl) },
    { label: "BLK", value: String(counts.blk) },
    { label: tr ? "TK" : "TOV", value: String(counts.tov) },
    { label: tr ? "FAUL" : "PF", value: String(counts.pf) },
    {
      label: "+/-",
      value: signed(stats.plusMinus),
      tone:
        stats.plusMinus == null || stats.plusMinus === 0
          ? undefined
          : stats.plusMinus > 0
            ? "success"
            : "error",
    },
    { label: "FP", value: String(fantasyPoints), tone: "accent" },
  ];

  const shootingRows = [
    { label: tr ? "Saha içi (FG)" : "Field goals (FG)", made: counts.fgm, att: counts.fga },
    { label: tr ? "İki sayılık (2P)" : "Two-pointers (2P)", made: fg2m, att: fg2a },
    { label: tr ? "Üç sayılık (3P)" : "Three-pointers (3P)", made: counts.fg3m, att: counts.fg3a },
    { label: tr ? "Serbest atış (FT)" : "Free throws (FT)", made: counts.ftm, att: counts.fta },
  ];


  const openProfile = () => {
    if (photo.playerId > 0) updateUrlRoute({ tab: "player-profile", playerId: photo.playerId });
  };

  return (
    <div className="space-y-4">
      {/* Top navigation bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="secondary"
          size="sm"
          onClick={onBack}
          leftIcon={<ArrowLeft size={14} strokeWidth={1.5} aria-hidden="true" />}
        >
          {backLabel ?? (tr ? "Maç akışına dön" : "Back to game feed")}
        </Button>
        <div className="flex flex-wrap items-center gap-2">
          {teammateOptions.length > 1 && (
            <div className="w-48">
              <Select
                aria-label={tr ? "Takım arkadaşı seç" : "Switch teammate"}
                value={athleteId}
                options={teammateOptions}
                onChange={(ev) => {
                  onSelectAthlete(ev.target.value);
                }}
              />
            </div>
          )}
          {!hideProfileLink && photo.playerId > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={openProfile}
              rightIcon={<ExternalLink size={14} strokeWidth={1.5} aria-hidden="true" />}
            >
              {tr ? "Sezon profilini aç" : "Open season profile"}
            </Button>
          )}
          {headerAction}
        </div>
      </div>

      {/* Player hero card with strong typographic hierarchy + section tabs */}
      <Card padding="none" className="overflow-hidden">
        <div className="flex flex-col gap-4 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-3.5">
            {photo.playerId > 0 ? (
              <button
                type="button"
                onClick={openProfile}
                aria-label={`${athlete.name} ${tr ? "profilini aç" : "open profile"}`}
                className="shrink-0 cursor-pointer rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
              >
                <PlayerPhoto playerId={photo.playerId} src={photo.src} name={athlete.name} size={56} />
              </button>
            ) : (
              <PlayerPhoto playerId={photo.playerId} src={photo.src} name={athlete.name} size={56} />
            )}
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-xl font-semibold text-text-primary">
                  {photo.playerId > 0 ? (
                    <button
                      type="button"
                      onClick={openProfile}
                      className="cursor-pointer text-left underline-offset-2 transition-colors hover:text-accent-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
                    >
                      {athlete.name}
                    </button>
                  ) : (
                    athlete.name
                  )}
                  {athlete.jersey ? (
                    <span className="ml-2 text-base font-normal tabular-nums text-text-tertiary">#{athlete.jersey}</span>
                  ) : null}
                </h2>
                {game.status.state === "in" && (
                  <span className="inline-flex items-center gap-1.5 text-xs text-text-secondary">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${onFloor ? "bg-status-success" : "bg-text-muted"}`}
                      aria-hidden="true"
                    />
                    {onFloor ? (tr ? "Sahada" : "On court") : tr ? "Kenarda" : "On bench"}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-text-secondary">
                <span className="inline-flex items-center gap-1.5 font-medium text-text-primary">
                  <TeamLogo abbr={team.abbr} size={16} />
                  {teamShort}
                </span>
                <span className="text-text-tertiary">·</span>
                <span>{athlete.starter ? (tr ? "İlk 5" : "Starter") : tr ? "Yedek" : "Bench"}</span>
                <span className="text-text-tertiary">·</span>
                <span className="tabular-nums">
                  {athlete.teamId === game.away.id ? `@ ${oppShort}` : oppShort} ({game.away.abbr} {game.away.score}-{game.home.score} {game.home.abbr} · {statusText(game.status, tr)})
                </span>
              </div>
            </div>
          </div>

          {/* Primary triad (PTS / REB / AST) prominently sized */}
          <dl className="grid shrink-0 grid-cols-3 divide-x divide-border-light border-t border-border-light pt-3 lg:border-t-0 lg:pt-0">
            {primaryStats.map((item) => (
              <div key={item.label} className="px-4 text-center first:pl-0 last:pr-0 lg:px-5">
                <dt className="text-xs font-medium text-text-tertiary">{item.label}</dt>
                <dd className={`mt-0.5 text-2xl font-semibold tabular-nums ${item.accent ? "text-accent-blue" : "text-text-primary"}`}>
                  {item.value}
                </dd>
                {item.sub && <p className="text-xs tabular-nums text-text-tertiary">{item.sub}</p>}
              </div>
            ))}
          </dl>
        </div>

        {/* Secondary stat bar */}
        <dl className="grid grid-cols-3 divide-border-light border-t border-border-light sm:grid-cols-9 sm:divide-x">
          {secondaryStats.map((item) => {
            const valClass =
              item.tone === "success"
                ? "text-status-success-text"
                : item.tone === "error"
                  ? "text-status-error-text"
                  : item.tone === "accent"
                    ? "text-accent-blue"
                    : "text-text-primary";
            return (
              <div key={item.label} className="px-2.5 py-2 text-center">
                <dt className="text-xs text-text-tertiary">{item.label}</dt>
                <dd className={`mt-0.5 text-sm font-semibold tabular-nums ${valClass}`}>{item.value}</dd>
              </div>
            );
          })}
        </dl>

        <Tabs<ViewTab>
          variant="underline"
          ariaLabel={tr ? "Oyuncu performans sekmeleri" : "Player performance sections"}
          activeKey={viewTab}
          onChange={setViewTab}
          bordered={false}
          className="border-t border-border-light px-4 sm:px-5"
          items={[
            { id: "overview", label: tr ? "Özet" : "Overview" },
            { id: "breakdown", label: tr ? "Şut & Asist" : "Shooting & Assists" },
            { id: "log", label: tr ? "Hareketler" : "Game log", count: stats.feedItems.length },
          ]}
        />
      </Card>

      {/* ── OVERVIEW TAB: Shot chart + Efficiency bars side-by-side, Quarter table, Compact timeline ── */}
      {viewTab === "overview" && (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
            <LiveShotChart
              title={tr ? "Şut haritası" : "Shot chart"}
              shots={stats.shots}
            />

            <Card padding="none">
              <div className="px-4 py-3 sm:px-5">
                <h3 className="text-sm font-semibold text-text-primary">
                  {tr ? "Şut ve verimlilik" : "Shooting & efficiency"}
                </h3>
              </div>
              <div className="space-y-3.5 border-t border-border-light px-4 py-4 sm:px-5">
                {shootingRows.map((row) => (
                  <MetricBarRow key={row.label} label={row.label} made={row.made} att={row.att} />
                ))}
              </div>
              <dl className="grid grid-cols-2 divide-x divide-border-light border-t border-border-light sm:grid-cols-4">
                <div className="px-3 py-3 text-center">
                  <dt className="text-xs text-text-tertiary">eFG%</dt>
                  <dd className="mt-0.5 text-base font-semibold tabular-nums text-text-primary">{ratioPct(stats.efgPct)}</dd>
                </div>
                <div className="px-3 py-3 text-center">
                  <dt className="text-xs text-text-tertiary">TS%</dt>
                  <dd className="mt-0.5 text-base font-semibold tabular-nums text-text-primary">{ratioPct(stats.tsPct)}</dd>
                </div>
                <div className="border-t border-border-light px-3 py-3 text-center sm:border-t-0">
                  <dt className="text-xs text-text-tertiary">GmSc</dt>
                  <dd
                    className={`mt-0.5 text-base font-semibold tabular-nums ${
                      stats.gameScore > 0 ? "text-status-success-text" : stats.gameScore < 0 ? "text-status-error-text" : "text-text-primary"
                    }`}
                  >
                    {stats.gameScore.toFixed(1)}
                  </dd>
                </div>
                <div className="border-t border-border-light px-3 py-3 text-center sm:border-t-0">
                  <dt className="text-xs text-text-tertiary">AST/TK</dt>
                  <dd className="mt-0.5 text-base font-semibold tabular-nums text-text-primary">
                    {stats.astToRatio != null ? stats.astToRatio.toFixed(2) : "—"}
                  </dd>
                </div>
              </dl>
            </Card>
          </div>

          {/* Quarter-by-quarter breakdown */}
          {stats.periods.length > 0 && (() => {
            const activePeriod =
              selectedPeriod !== "total" && stats.periods.some((p) => String(p.period) === selectedPeriod)
                ? selectedPeriod
                : "total";
            const periodTabItems = [
              { id: "total", label: tr ? "Toplam" : "Total" },
              ...stats.periods.map(({ period }) => ({
                id: String(period),
                label: periodShort(period, tr),
              })),
            ];
            const selectedEntry =
              activePeriod === "total"
                ? null
                : stats.periods.find((p) => String(p.period) === activePeriod) ?? null;
            const pc = selectedEntry ? selectedEntry.counts : counts;
            const periodReb = selectedEntry ? pc.oreb + pc.dreb : reb;
            const periodFp = selectedEntry
              ? calcFantasyPoints({
                  pts: pc.pts,
                  fgm: pc.fgm,
                  fga: pc.fga,
                  fg3m: pc.fg3m,
                  ftm: pc.ftm,
                  fta: pc.fta,
                  reb: periodReb,
                  ast: pc.ast,
                  stl: pc.stl,
                  blk: pc.blk,
                  tov: pc.tov,
                })
              : fantasyPoints;
            const activeLabel = selectedEntry ? periodShort(selectedEntry.period, tr) : tr ? "Toplam" : "Total";
            const isTotal = !selectedEntry;

            return (
              <Card padding="none">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
                  <h3 className="text-sm font-semibold text-text-primary">
                    {tr ? "Çeyrek bazlı performans" : "Quarter-by-quarter"}
                  </h3>
                  <Tabs
                    variant="segmented"
                    ariaLabel={tr ? "Periyot seçimi" : "Select period"}
                    activeKey={activePeriod}
                    onChange={setSelectedPeriod}
                    items={periodTabItems}
                  />
                </div>
                <div
                  role="tabpanel"
                  aria-label={`${tr ? "Çeyrek bazlı performans" : "Quarter-by-quarter"}: ${activeLabel}`}
                  tabIndex={0}
                  className="overflow-x-auto border-t border-border-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus"
                >
                  <table className="w-full min-w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-border-light bg-background-secondary text-text-tertiary">
                        <th className="px-4 py-2 font-medium sm:px-5">{tr ? "Periyot" : "Period"}</th>
                        <th className="px-2.5 py-2 text-right font-medium">{tr ? "SAYI" : "PTS"}</th>
                        <th className="px-2.5 py-2 text-right font-medium">{tr ? "ŞUT" : "FG"}</th>
                        <th className="px-2.5 py-2 text-right font-medium">3PT</th>
                        <th className="px-2.5 py-2 text-right font-medium">{tr ? "SA" : "FT"}</th>
                        <th className="px-2.5 py-2 text-right font-medium">{tr ? "RİB" : "REB"}</th>
                        <th className="px-2.5 py-2 text-right font-medium">AST</th>
                        <th className="px-2.5 py-2 text-right font-medium">{tr ? "TÇ" : "STL"}</th>
                        <th className="px-2.5 py-2 text-right font-medium">BLK</th>
                        <th className="px-2.5 py-2 text-right font-medium">{tr ? "TK" : "TOV"}</th>
                        <th className="px-2.5 py-2 text-right font-medium">{tr ? "FAUL" : "PF"}</th>
                        <th className="px-4 py-2 text-right font-medium sm:px-5">FP</th>
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      <tr className={isTotal ? "font-semibold text-text-primary" : "text-text-secondary"}>
                        <td className="px-4 py-2.5 font-medium text-text-primary sm:px-5">{activeLabel}</td>
                        <td className={`px-2.5 py-2.5 text-right font-semibold ${isTotal || pc.pts > 0 ? "text-accent-blue" : "text-text-primary"}`}>
                          {pc.pts}
                        </td>
                        <td className="px-2.5 py-2.5 text-right">{pc.fgm}/{pc.fga}</td>
                        <td className="px-2.5 py-2.5 text-right">{pc.fg3m}/{pc.fg3a}</td>
                        <td className="px-2.5 py-2.5 text-right">{pc.ftm}/{pc.fta}</td>
                        <td className="px-2.5 py-2.5 text-right">{periodReb}</td>
                        <td className="px-2.5 py-2.5 text-right">{pc.ast}</td>
                        <td className="px-2.5 py-2.5 text-right">{pc.stl}</td>
                        <td className="px-2.5 py-2.5 text-right">{pc.blk}</td>
                        <td className="px-2.5 py-2.5 text-right">{pc.tov}</td>
                        <td className="px-2.5 py-2.5 text-right">{pc.pf}</td>
                        <td className={`px-4 py-2.5 text-right sm:px-5 ${isTotal ? "font-semibold text-accent-blue" : "font-medium text-text-primary"}`}>
                          {periodFp}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </Card>
            );
          })()}

          {/* Direct rotation stint list */}
          {stats.stints.length > 0 && (() => {
            const formatDur = (sec: number) => {
              const s = Math.max(0, Math.round(sec));
              const m = Math.floor(s / 60);
              return `${m}:${String(s % 60).padStart(2, "0")}`;
            };
            const activeStint =
              selectedStint !== "total" && Number(selectedStint) >= 1 && Number(selectedStint) <= stats.stints.length
                ? selectedStint
                : "total";
            const stintTabItems = [
              { id: "total", label: tr ? "Toplam" : "Total" },
              ...stats.stints.map((_, idx) => ({
                id: String(idx + 1),
                label: `#${idx + 1}`,
              })),
            ];
            const isTotal = activeStint === "total";
            const st = isTotal ? null : stats.stints[Number(activeStint) - 1];
            const rowLabel = isTotal ? (tr ? "Toplam" : "Total") : `#${activeStint}`;
            const startElapsed = st ? st.startElapsed : stats.stints[0].startElapsed;
            const endElapsed = st ? st.endElapsed : stats.stints[stats.stints.length - 1].endElapsed;
            const durationSec = st
              ? st.endElapsed - st.startElapsed
              : stats.stints.reduce((acc, item) => acc + Math.max(0, item.endElapsed - item.startElapsed), 0);
            const plusMinusVal = st
              ? st.plusMinus
              : stats.stints.reduce((acc, item) => acc + item.plusMinus, 0);
            const pmClass =
              plusMinusVal > 0
                ? "text-status-success-text"
                : plusMinusVal < 0
                  ? "text-status-error-text"
                  : "text-text-secondary";

            return (
              <Card padding="none">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
                  <div className="flex flex-wrap items-baseline gap-2">
                    <h3 className="text-sm font-semibold text-text-primary">
                      {tr ? "Sahada kalma süreleri" : "Rotation stints"}
                    </h3>
                    <span className="text-xs tabular-nums text-text-tertiary">
                      {stats.stints.length} {tr ? "dönem" : stats.stints.length === 1 ? "stint" : "stints"} · {stats.minutesDisplay}
                    </span>
                  </div>
                  <Tabs
                    variant="segmented"
                    ariaLabel={tr ? "Dönem seçimi" : "Select stint"}
                    activeKey={activeStint}
                    onChange={setSelectedStint}
                    items={stintTabItems}
                  />
                </div>
                <div
                  role="tabpanel"
                  aria-label={`${tr ? "Sahada kalma süreleri" : "Rotation stints"}: ${rowLabel}`}
                  tabIndex={0}
                  className="overflow-x-auto border-t border-border-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-focus"
                >
                  <table className="w-full text-left text-xs tabular-nums">
                    <thead>
                      <tr className="border-b border-border-light bg-background-secondary text-text-tertiary">
                        <th className="px-4 py-2 font-medium sm:px-5">#</th>
                        <th className="px-3 py-2 font-medium">{tr ? "Giriş" : "In"}</th>
                        <th className="px-3 py-2 font-medium">{tr ? "Çıkış" : "Out"}</th>
                        <th className="px-3 py-2 text-right font-medium">{tr ? "Süre" : "Duration"}</th>
                        <th className="px-4 py-2 text-right font-medium sm:px-5">+/-</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className={isTotal ? "font-semibold" : ""}>
                        <td className={`px-4 py-2.5 sm:px-5 ${isTotal ? "text-text-primary" : "text-text-tertiary"}`}>
                          {rowLabel}
                        </td>
                        <td className="px-3 py-2.5 font-medium text-text-primary">{formatElapsedStamp(startElapsed, tr)}</td>
                        <td className="px-3 py-2.5 font-medium text-text-primary">{formatElapsedStamp(endElapsed, tr)}</td>
                        <td className="px-3 py-2.5 text-right text-text-secondary">{formatDur(durationSec)}</td>
                        <td className={`px-4 py-2.5 text-right font-semibold sm:px-5 ${pmClass}`}>{signed(plusMinusVal)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </Card>
            );
          })()}
        </div>
      )}

      {/* ── BREAKDOWN TAB: Shot profile bars + Assist breakdown ── */}
      {viewTab === "breakdown" && (
        <PlayerBreakdownTab stats={stats} game={game} athleteId={athleteId} tr={tr} onSelectAthlete={onSelectAthlete} photoFor={photoFor} />
      )}

      {/* ── GAME LOG TAB: Scrollable filtered action feed ── */}
      {viewTab === "log" && (
        <Card padding="none" className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-light px-4 py-2.5 sm:px-5">
            <div role="group" aria-label={tr ? "Oyuncu hareket filtresi" : "Player log filter"} className="inline-flex items-center gap-1">
              {(
                [
                  ["all", tr ? "Tümü" : "All"],
                  ["scoring", tr ? "Sayı & Asist" : "Scoring & Ast"],
                  ["shots", tr ? "Şutlar" : "Shots"],
                ] as const
              ).map(([id, label]) => {
                const active = logFilter === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setLogFilter(id)}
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
            <span className="text-xs tabular-nums text-text-tertiary">{filteredItems.length}</span>
          </div>
          {filteredItems.length === 0 ? (
            <div className="p-4">
              <EmptyState compact title={tr ? "Bu filtrede kayıtlı hareket yok." : "No plays match this filter."} />
            </div>
          ) : (
            <ol className="overflow-y-auto" style={{ maxHeight: "min(70vh, 42rem)" }}>
              {filteredItems.map((item) => (
                <PlayerLogRow key={`${item.entry.id}-${item.roles.join("-")}`} item={item} game={game} athleteId={athleteId} tr={tr} onSelectAthlete={onSelectAthlete} />
              ))}
            </ol>
          )}
        </Card>
      )}
    </div>
  );
}
