import { useMemo, useState } from "react";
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
import {
  computeLivePlayerStats,
  type PlayerEntryRole,
  type PlayerFeedItem,
  type ShotZoneKey,
} from "./livePlayerStats";
import { LiveShotChart } from "./LiveShotChart";
import { periodLabel, playSentence, SHOT_EN, SHOT_TR, shotTitle, statusText, TURNOVER_TR } from "./playText";
import { FeedScore } from "./FeedScore";

interface Photo {
  playerId: number;
  src: string | null;
}

type ViewTab = "overview" | "breakdown" | "log";
type LogFilter = "all" | "scoring" | "shots";

const ZONE_TR: Record<ShotZoneKey, string> = {
  rim: "Potaya yakın (0-1,5 m)",
  paint: "Boyalı alan (1,5-4,5 m)",
  midrange: "Orta mesafe (4,5-7 m)",
  three: "Üçlük (7+ m)",
};

const ZONE_EN: Record<ShotZoneKey, string> = {
  rim: "At the rim (0-4 ft)",
  paint: "In the paint (5-14 ft)",
  midrange: "Mid-range (15-22 ft)",
  three: "Three-point",
};

const pctText = (made: number, att: number): string => (att > 0 ? `${((made / att) * 100).toFixed(1)}%` : "—");
const pctNum = (made: number, att: number): number => (att > 0 ? Math.min(100, (made / att) * 100) : 0);
const ratioPct = (value: number | null): string => (value != null ? `${(value * 100).toFixed(1)}%` : "—");
const signed = (n: number | null): string => (n == null ? "—" : n > 0 ? `+${n}` : String(n));

const periodShort = (p: number, tr: boolean): string =>
  p <= 4 ? (tr ? `${p}.Ç` : `Q${p}`) : tr ? (p === 5 ? "UZ" : `${p - 4}.UZ`) : p === 5 ? "OT" : `${p - 4}OT`;

const formatElapsedStamp = (sec: number, tr: boolean): string => {
  const s = Math.max(0, Math.round(sec));
  let period: number;
  let rem: number;
  if (s <= 2880) {
    period = Math.min(4, Math.floor(s / 720) + 1);
    if (s > 0 && s % 720 === 0) {
      period = s / 720;
      rem = 0;
    } else {
      rem = 720 - (s % 720);
    }
  } else {
    const otSec = s - 2880;
    period = 5 + Math.floor((otSec - 1) / 300);
    const inOt = otSec - (period - 5) * 300;
    rem = Math.max(0, 300 - inOt);
  }
  const m = Math.floor(rem / 60);
  const r = rem % 60;
  return `${periodShort(period, tr)} ${m}:${String(r).padStart(2, "0")}`;
};

const roleLabel = (role: PlayerEntryRole, tr: boolean): string => {
  switch (role) {
    case "assist":
      return tr ? "Asist" : "Assist";
    case "block":
      return tr ? "Blok" : "Block";
    case "rebound":
      return tr ? "Ribaund" : "Rebound";
    case "steal":
      return tr ? "Top çalma" : "Steal";
    case "subIn":
      return tr ? "Oyuna girdi" : "Subbed in";
    case "subOut":
      return tr ? "Oyundan çıktı" : "Subbed out";
    default:
      return "";
  }
};

function MetricBarRow({ label, made, att }: { label: string; made: number; att: number }) {
  const width = pctNum(made, att);
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="text-text-secondary">{label}</span>
        <span className="tabular-nums">
          <span className="font-semibold text-text-primary">
            {made}/{att}
          </span>
          <span className="ml-2 text-xs text-text-tertiary">{pctText(made, att)}</span>
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-background-tertiary" aria-hidden="true">
        <div
          className="h-full rounded-full bg-accent-blue transition-all duration-300"
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  );
}

export function LivePlayerGameView({
  game,
  entries,
  athleteId,
  photoFor,
  backLabel,
  onBack,
  onSelectAthlete,
}: {
  game: LiveGameDetail;
  entries: FeedEntry[];
  athleteId: string;
  photoFor: (a: LiveAthlete | undefined) => Photo;
  backLabel?: string;
  onBack: () => void;
  onSelectAthlete: (athleteId: string) => void;
}) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const [viewTab, setViewTab] = useState<ViewTab>("overview");
  const [logFilter, setLogFilter] = useState<LogFilter>("all");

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

  const teamName = (teamId: string | null) => {
    const t = teamId === game.home.id ? game.home : teamId === game.away.id ? game.away : null;
    return t ? getTeamShortName(t.abbr, t.name) : "";
  };
  const nameOf = (id: string | null | undefined) => (id ? game.athletes[id]?.shortName ?? "" : "");

  const playerLink = (id: string | null | undefined) => {
    if (!id) return null;
    const label = nameOf(id);
    if (!label) return null;
    if (id === athleteId) return <span className="font-medium text-text-primary">{label}</span>;
    return (
      <button
        type="button"
        onClick={() => onSelectAthlete(id)}
        className="cursor-pointer font-medium text-text-primary underline-offset-2 hover:text-accent-blue hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
      >
        {label}
      </button>
    );
  };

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

  const renderLogRow = ({ entry: e, roles }: PlayerFeedItem) => {
    let title: string;
    let detail: React.ReactNode = null;
    let rightText = "";
    let accent = false;

    if (e.kind === "shot") {
      title = shotTitle(e.shot, e.made, Boolean(e.block), e.distance, tr);
      if (roles.includes("actor")) {
        accent = e.made;
        rightText = e.made ? `+${e.points}` : "";
        if (e.assist) {
          detail = (
            <>
              {tr ? "Asist: " : "Assist: "}
              {playerLink(e.assist.athleteId)}
            </>
          );
        } else if (e.block) {
          detail = (
            <>
              {tr ? "Blok: " : "Blocked by: "}
              {playerLink(e.block.athleteId)}
            </>
          );
        } else if (e.andOne) {
          detail = e.andOne.made
            ? tr ? "Faulle birlikte serbest atış soktu" : "And-one free throw made"
            : tr ? "Faulle birlikte serbest atış kaçırdı" : "And-one free throw missed";
        }
      } else {
        const secondary = roles.filter((r) => r !== "actor").map((r) => roleLabel(r, tr)).join(", ");
        title = `${secondary} · ${title}`;
        accent = roles.includes("assist") || roles.includes("block");
        detail = (
          <>
            {tr ? "Şutör: " : "Shooter: "}
            {playerLink(e.actor.athleteId)}
          </>
        );
      }
    } else if (e.kind === "freeThrows") {
      if (roles.includes("actor")) {
        title = `${e.technical ? (tr ? "Teknik faul atışı" : "Technical free throw") : tr ? "Serbest atış" : "Free throws"} ${e.made}/${e.attempts}`;
        accent = e.made > 0;
        rightText = e.made > 0 ? `+${e.points}` : tr ? "Kaçtı" : "Missed";
      } else {
        title = `${tr ? "Ribaund" : "Rebound"} · ${tr ? "Serbest atış sonrası" : "Off missed FT"}`;
        detail = (
          <>
            {tr ? "Atıcı: " : "Shooter: "}
            {playerLink(e.actor.athleteId)}
          </>
        );
      }
    } else if (e.kind === "turnover") {
      const reason = tr
        ? TURNOVER_TR.find(([re]) => re.test(e.label))?.[1]
        : e.label.replace(/\s*turnover\s*/i, " ").replace(/\s+/g, " ").trim().toLowerCase();
      if (roles.includes("steal")) {
        title = tr ? "Top çalma" : "Steal";
        accent = true;
        detail = e.actor?.athleteId ? (
          <>
            {tr ? "Top kaybı: " : "Turnover by: "}
            {playerLink(e.actor.athleteId)}
          </>
        ) : null;
      } else {
        title = `${tr ? "Top kaybı" : "Turnover"}${reason ? ` · ${reason}` : ""}`;
        detail = e.steal?.athleteId ? (
          <>
            {tr ? "Top çalma: " : "Stolen by: "}
            {playerLink(e.steal.athleteId)}
          </>
        ) : null;
      }
    } else if (e.kind === "substitution") {
      const subIn = roles.includes("subIn");
      title = subIn ? (tr ? "Oyuna girdi" : "Entered the game") : tr ? "Oyundan çıktı" : "Left the game";
    } else {
      title = playSentence(e.play, game.athletes, teamName, tr);
    }

    return (
      <li
        key={`${e.id}-${roles.join("-")}`}
        className="flex items-start justify-between gap-3 border-b border-border-light px-4 py-2.5 last:border-b-0 sm:px-5"
      >
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-xs tabular-nums text-text-tertiary">
            {periodLabel(e.period, tr)} {e.clock} · <FeedScore entry={e} away={game.away} home={game.home} />
          </p>
          <p className={`text-sm font-medium ${accent ? "text-accent-blue" : "text-text-primary"}`}>{title}</p>
          {detail && <p className="text-xs text-text-secondary">{detail}</p>}
        </div>
        {rightText && (
          <span
            className={`shrink-0 text-sm tabular-nums ${accent ? "font-semibold text-accent-blue" : "text-text-tertiary"}`}
          >
            {rightText}
          </span>
        )}
      </li>
    );
  };

  const openProfile = () => {
    if (photo.playerId > 0) updateUrlRoute({ tab: "player-profile", playerId: photo.playerId });
  };

  const hasAssistSection =
    stats.assists.totalAssists > 0 || stats.assists.assistedFgm > 0 || stats.assists.unassistedFgm > 0;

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
          {photo.playerId > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={openProfile}
              rightIcon={<ExternalLink size={14} strokeWidth={1.5} aria-hidden="true" />}
            >
              {tr ? "Sezon profilini aç" : "Open season profile"}
            </Button>
          )}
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
                  {tr ? `${oppShort} karşısında` : `vs ${oppShort}`} ({game.away.abbr} {game.away.score}-{game.home.score} {game.home.abbr} · {statusText(game.status, tr)})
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
        <dl className="grid grid-cols-3 divide-border-light border-t border-border-light bg-background-secondary sm:grid-cols-9 sm:divide-x">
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
          {stats.periods.length > 0 && (
            <Card padding="none">
              <div className="px-4 py-3 sm:px-5">
                <h3 className="text-sm font-semibold text-text-primary">
                  {tr ? "Çeyrek bazlı performans" : "Quarter-by-quarter"}
                </h3>
              </div>
              <div className="overflow-x-auto border-t border-border-light">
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
                  <tbody className="divide-y divide-border-light tabular-nums">
                    {stats.periods.map(({ period, counts: pc }) => {
                      const periodFp = calcFantasyPoints({
                        pts: pc.pts,
                        fgm: pc.fgm,
                        fga: pc.fga,
                        fg3m: pc.fg3m,
                        ftm: pc.ftm,
                        fta: pc.fta,
                        reb: pc.oreb + pc.dreb,
                        ast: pc.ast,
                        stl: pc.stl,
                        blk: pc.blk,
                        tov: pc.tov,
                      });
                      return (
                      <tr key={period} className="text-text-secondary">
                        <td className="px-4 py-2 font-medium text-text-primary sm:px-5">{periodShort(period, tr)}</td>
                        <td className={`px-2.5 py-2 text-right font-semibold ${pc.pts > 0 ? "text-accent-blue" : "text-text-primary"}`}>
                          {pc.pts}
                        </td>
                        <td className="px-2.5 py-2 text-right">{pc.fgm}/{pc.fga}</td>
                        <td className="px-2.5 py-2 text-right">{pc.fg3m}/{pc.fg3a}</td>
                        <td className="px-2.5 py-2 text-right">{pc.ftm}/{pc.fta}</td>
                        <td className="px-2.5 py-2 text-right">{pc.oreb + pc.dreb}</td>
                        <td className="px-2.5 py-2 text-right">{pc.ast}</td>
                        <td className="px-2.5 py-2 text-right">{pc.stl}</td>
                        <td className="px-2.5 py-2 text-right">{pc.blk}</td>
                        <td className="px-2.5 py-2 text-right">{pc.tov}</td>
                        <td className="px-2.5 py-2 text-right">{pc.pf}</td>
                        <td className="px-4 py-2 text-right font-medium text-text-primary sm:px-5">{periodFp}</td>
                      </tr>
                      );
                    })}
                    <tr className="bg-background-secondary font-semibold text-text-primary">
                      <td className="px-4 py-2 sm:px-5">{tr ? "Toplam" : "Total"}</td>
                      <td className="px-2.5 py-2 text-right text-accent-blue">{counts.pts}</td>
                      <td className="px-2.5 py-2 text-right">{counts.fgm}/{counts.fga}</td>
                      <td className="px-2.5 py-2 text-right">{counts.fg3m}/{counts.fg3a}</td>
                      <td className="px-2.5 py-2 text-right">{counts.ftm}/{counts.fta}</td>
                      <td className="px-2.5 py-2 text-right">{reb}</td>
                      <td className="px-2.5 py-2 text-right">{counts.ast}</td>
                      <td className="px-2.5 py-2 text-right">{counts.stl}</td>
                      <td className="px-2.5 py-2 text-right">{counts.blk}</td>
                      <td className="px-2.5 py-2 text-right">{counts.tov}</td>
                      <td className="px-2.5 py-2 text-right">{counts.pf}</td>
                      <td className="px-4 py-2 text-right text-accent-blue sm:px-5">{fantasyPoints}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </Card>
          )}

          {/* Direct rotation stint list */}
          {stats.stints.length > 0 && (() => {
            const formatDur = (sec: number) => {
              const s = Math.max(0, Math.round(sec));
              const m = Math.floor(s / 60);
              return `${m}:${String(s % 60).padStart(2, "0")}`;
            };
            return (
              <Card padding="none">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
                  <h3 className="text-sm font-semibold text-text-primary">
                    {tr ? "Sahada kalma süreleri" : "Rotation stints"}
                  </h3>
                  <span className="text-xs tabular-nums text-text-tertiary">
                    {stats.stints.length} {tr ? "dönem" : stats.stints.length === 1 ? "stint" : "stints"} · {stats.minutesDisplay}
                  </span>
                </div>
                <div className="overflow-x-auto border-t border-border-light">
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
                    <tbody className="divide-y divide-border-light">
                      {stats.stints.map((st, idx) => {
                        const pmClass =
                          st.plusMinus > 0
                            ? "text-status-success-text"
                            : st.plusMinus < 0
                              ? "text-status-error-text"
                              : "text-text-secondary";
                        return (
                          <tr key={`${st.startElapsed}-${st.endElapsed}`}>
                            <td className="px-4 py-2 text-text-tertiary sm:px-5">{idx + 1}</td>
                            <td className="px-3 py-2 font-medium text-text-primary">{formatElapsedStamp(st.startElapsed, tr)}</td>
                            <td className="px-3 py-2 font-medium text-text-primary">{formatElapsedStamp(st.endElapsed, tr)}</td>
                            <td className="px-3 py-2 text-right text-text-secondary">{formatDur(st.endElapsed - st.startElapsed)}</td>
                            <td className={`px-4 py-2 text-right font-semibold sm:px-5 ${pmClass}`}>{signed(st.plusMinus)}</td>
                          </tr>
                        );
                      })}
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
        <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <Card padding="none">
            <div className="px-4 py-3 sm:px-5">
              <h3 className="text-sm font-semibold text-text-primary">
                {tr ? "Şut dağılımı" : "Shot breakdown"}
              </h3>
            </div>
            {stats.shotTypes.length === 0 ? (
              <div className="border-t border-border-light p-4">
                <EmptyState compact title={tr ? "Henüz saha içi şut denemesi yok." : "No field goal attempts yet."} />
              </div>
            ) : (
              <div className="divide-y divide-border-light border-t border-border-light">
                <div className="space-y-3 px-4 py-4 sm:px-5">
                  <p className="text-xs font-medium text-text-tertiary">{tr ? "Şut türüne göre" : "By shot type"}</p>
                  {stats.shotTypes.map((st) => (
                    <MetricBarRow key={st.shot} label={(tr ? SHOT_TR : SHOT_EN)[st.shot]} made={st.made} att={st.attempts} />
                  ))}
                </div>
                {stats.zones.length > 0 && (
                  <div className="space-y-3 px-4 py-4 sm:px-5">
                    <p className="text-xs font-medium text-text-tertiary">{tr ? "Mesafeye göre" : "By distance"}</p>
                    {stats.zones.map((z) => (
                      <MetricBarRow key={z.zone} label={(tr ? ZONE_TR : ZONE_EN)[z.zone]} made={z.made} att={z.attempts} />
                    ))}
                  </div>
                )}
              </div>
            )}
          </Card>

          <Card padding="none">
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-5">
              <h3 className="text-sm font-semibold text-text-primary">
                {tr ? "Asist dağılımı" : "Assist breakdown"}
              </h3>
              {stats.assists.totalAssists > 0 && (
                <span className="text-xs tabular-nums text-text-tertiary">
                  {stats.assists.totalAssists} {tr ? "asist" : "ast"} ·{" "}
                  <span className="font-semibold text-accent-blue">
                    +{stats.assists.pointsCreated} {tr ? "sayı" : "pts"}
                  </span>
                </span>
              )}
            </div>
            {!hasAssistSection ? (
              <div className="border-t border-border-light p-4">
                <EmptyState compact title={tr ? "Asist kaydı yok." : "No assist data yet."} />
              </div>
            ) : (
              <div className="divide-y divide-border-light border-t border-border-light">
                <div className="px-4 py-3.5 sm:px-5">
                  <p className="mb-2.5 text-xs font-medium text-text-tertiary">
                    {tr ? "Kime asist yaptı" : "Assisted teammates"}
                  </p>
                  {stats.assists.byRecipient.length === 0 ? (
                    <p className="text-xs text-text-secondary">
                      {tr ? "Henüz asist kaydı yok." : "No assists recorded yet."}
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {stats.assists.byRecipient.map((row) => {
                        const targetAthlete = game.athletes[row.athleteId];
                        const targetPhoto = photoFor(targetAthlete);
                        return (
                          <div key={row.athleteId} className="flex items-center justify-between gap-2 text-sm">
                            <span className="flex min-w-0 items-center gap-2">
                              <PlayerPhoto
                                playerId={targetPhoto.playerId}
                                src={targetPhoto.src}
                                name={targetAthlete?.name ?? row.name}
                                size={24}
                              />
                              {playerLink(row.athleteId)}
                            </span>
                            <span className="shrink-0 tabular-nums text-xs">
                              <span className="font-semibold text-text-primary">
                                {row.assists} {tr ? "asist" : "ast"}
                              </span>
                              <span className="ml-2 text-text-tertiary">
                                +{row.points} {tr ? "sayı" : "pts"}
                                {row.threes > 0 ? ` · ${row.threes} 3P` : ""}
                              </span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="px-4 py-3.5 sm:px-5">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-medium text-text-tertiary">
                      {tr ? "Kimden asist aldı" : "Assisted by"}
                    </p>
                    {stats.assists.assistedFgm + stats.assists.unassistedFgm > 0 && (
                      <span className="text-xs tabular-nums text-text-tertiary">
                        {stats.assists.assistedFgm} {tr ? "asistli" : "ast'd"} · {stats.assists.unassistedFgm}{" "}
                        {tr ? "kendi ürettiği" : "unassisted"}
                      </span>
                    )}
                  </div>
                  {stats.assists.byPasser.length === 0 ? (
                    <p className="text-xs text-text-secondary">
                      {tr ? "Asist üzerinden isabet yok." : "No assisted field goals yet."}
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {stats.assists.byPasser.map((row) => {
                        const passerAthlete = game.athletes[row.athleteId];
                        const passerPhoto = photoFor(passerAthlete);
                        return (
                          <div key={row.athleteId} className="flex items-center justify-between gap-2 text-sm">
                            <span className="flex min-w-0 items-center gap-2">
                              <PlayerPhoto
                                playerId={passerPhoto.playerId}
                                src={passerPhoto.src}
                                name={passerAthlete?.name ?? row.name}
                                size={24}
                              />
                              {playerLink(row.athleteId)}
                            </span>
                            <span className="shrink-0 tabular-nums text-xs">
                              <span className="font-semibold text-text-primary">
                                {row.assists} {tr ? "isabet" : "FGM"}
                              </span>
                              <span className="ml-2 text-text-tertiary">
                                {row.points} {tr ? "sayı" : "pts"}
                                {row.threes > 0 ? ` · ${row.threes} 3P` : ""}
                              </span>
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </Card>
        </div>
      )}

      {/* ── GAME LOG TAB: Scrollable filtered action feed ── */}
      {viewTab === "log" && (
        <Card padding="none" className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-light px-4 py-3 sm:px-5">
            <h3 className="text-sm font-semibold text-text-primary">
              {tr ? `Maç içi hareketleri (${filteredItems.length})` : `Game log (${filteredItems.length})`}
            </h3>
            <Tabs<LogFilter>
              variant="segmented"
              ariaLabel={tr ? "Oyuncu hareket filtresi" : "Player log filter"}
              activeKey={logFilter}
              onChange={setLogFilter}
              items={[
                { id: "all", label: tr ? "Tümü" : "All" },
                { id: "scoring", label: tr ? "Sayı & Asist" : "Scoring & Ast" },
                { id: "shots", label: tr ? "Şutlar" : "Shots" },
              ]}
            />
          </div>
          {filteredItems.length === 0 ? (
            <div className="p-4">
              <EmptyState compact title={tr ? "Bu filtrede kayıtlı hareket yok." : "No plays match this filter."} />
            </div>
          ) : (
            <ol className="overflow-y-auto" style={{ maxHeight: "min(70vh, 42rem)" }}>
              {filteredItems.map(renderLogRow)}
            </ol>
          )}
        </Card>
      )}
    </div>
  );
}
