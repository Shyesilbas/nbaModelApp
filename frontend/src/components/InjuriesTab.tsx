import { useEffect, useMemo, useState } from "react";
import { ArrowRight, ChevronDown, Search, Stethoscope } from "lucide-react";
import { Card, DatePicker, EmptyState, InlineError, Input, Select, Skeleton, PageHeader, SegmentedControl } from "./common";
import TeamLogo from "./TeamLogo";
import PlayerPhoto from "./PlayerPhoto";
import { loadPrivateApi, loadPrivateApiFresh } from "../lib/dataCache";
import { CURRENT_SEASON } from "../lib/constants";
import { reportStampText } from "../lib/injuryTime";
import { formatInjuryReason, statusLabel } from "../lib/injuryReason";
import { TEAM_NAME_BY_ABBR, isKnownTeamAbbr } from "../lib/nbaTeams";
import { updateUrlRoute } from "../lib/router";
import { useLanguage } from "../context/useLanguage";

type InjuredPlayer = {
  team: string;
  player_name: string;
  player_id?: number | null;
  status: string;
  reason: string;
  matchup: string;
  since: string;
  games_missed: number;
  minutes: number | null;
  rotation: boolean;
};

type Change = {
  team: string;
  player_name: string;
  matchup?: string;
  from?: string | null;
  to?: string | null;
  since_report_et?: string;
  steps?: { status: string | null; at: string }[];
};

type Returned = {
  team: string;
  player_name: string;
  listed_from: string;
  listed_to: string;
  returned_on: string;
  games_missed: number;
};

type Payload = {
  season: string;
  date: string;
  live: boolean;
  published_et: string | null;
  not_filed: string[];
  players: InjuredPlayer[];
  changes: Change[];
  recent_returns: Returned[];
  stored_days: string[];
};

type StatusFilter = "all" | "out" | "uncertain";

// Status reads as a small colored dot plus plain text; the dot carries the color, not a box.
const STATUS_DOT: Record<string, string> = {
  Out: "bg-status-error",
  Doubtful: "bg-status-warning",
  Questionable: "bg-status-warning",
  Probable: "bg-status-info",
  Available: "bg-status-success",
};

const CHANGES_PREVIEW = 6;

const isUncertain = (status: string) => status === "Questionable" || status === "Doubtful";

const normName = (s: string) =>
  s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();

const etDateOffset = (offsetDays = 0) => {
  const dt = new Date(Date.now() + offsetDays * 86_400_000);
  return dt.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
};

function StatusLabel({ status }: { status: string | null }) {
  const { language } = useLanguage();
  const strong = status === "Out";
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm">
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${status ? STATUS_DOT[status] ?? "bg-text-tertiary" : "bg-text-tertiary"}`}
        aria-hidden="true"
      />
      <span className={strong ? "font-medium text-text-primary" : "text-text-secondary"}>
        {statusLabel(status, language === "tr")}
      </span>
    </span>
  );
}

function InjuriesSkeleton() {
  const { t } = useLanguage();
  return (
    <div className="space-y-4" aria-busy="true" aria-label={t.injuries.loadingReport}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} height={76} />
        ))}
      </div>
      <Skeleton className="h-9 w-full rounded" />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <Card key={i} padding="none" className="divide-y divide-border-light overflow-hidden">
            <div className="flex items-center justify-between px-4 py-2.5">
              <Skeleton className="h-5 w-36 rounded" />
              <Skeleton className="h-4 w-16 rounded" />
            </div>
            {[0, 1, 2].map((r) => (
              <div key={r} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="flex items-center gap-2.5">
                  <Skeleton variant="circular" width={28} height={28} />
                  <div className="space-y-1">
                    <Skeleton className="h-4 w-28 rounded" />
                    <Skeleton className="h-3 w-40 rounded" />
                  </div>
                </div>
                <Skeleton className="h-5 w-16 rounded-sm" />
              </div>
            ))}
          </Card>
        ))}
      </div>
    </div>
  );
}

export default function InjuriesTab() {
  const { t, language, formatDate } = useLanguage();
  const tr = language === "tr";
  const todayStr = etDateOffset(0);
  const tomorrowStr = etDateOffset(1);

  const [date, setDate] = useState<string>(todayStr);
  const [storedDays, setStoredDays] = useState<string[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [showAllChanges, setShowAllChanges] = useState(false);
  const [result, setResult] = useState<{ key: string; data?: Payload; error?: string } | null>(null);
  const [team, setTeam] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [rotationOnly, setRotationOnly] = useState(false);

  const requestKey = `${date}|${reloadKey}`;

  // The report only carries ids for some rows; profiles let every row open the player profile.
  const [idByName, setIdByName] = useState<Record<string, number>>({});
  useEffect(() => {
    loadPrivateApi<Array<{ PLAYER_ID: number; PLAYER_NAME: string }>>("/frontend-data-api/player-profiles")
      .then((profiles) => {
        const map: Record<string, number> = {};
        (profiles ?? []).forEach((p) => {
          map[normName(p.PLAYER_NAME)] = p.PLAYER_ID;
        });
        setIdByName(map);
      })
      // Optional: without profiles, rows that carry an id from the report still link.
      .catch(() => undefined);
  }, []);
  const idFor = (name: string, id?: number | null) => id || idByName[normName(name)] || 0;
  const openPlayer = (playerId: number) => {
    if (playerId > 0) updateUrlRoute({ tab: "player-profile", playerId });
  };

  useEffect(() => {
    let cancelled = false;
    loadPrivateApiFresh<Payload>(`/frontend-data-api/injuries?season=${CURRENT_SEASON}&date=${date}`)
      .then((data) => {
        if (cancelled) return;
        setResult({ key: requestKey, data });
        if (Array.isArray(data.stored_days) && data.stored_days.length > 0) {
          setStoredDays((prev) => Array.from(new Set([...prev, ...data.stored_days])).sort());
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setResult({
            key: requestKey,
            error: e instanceof Error && e.message ? e.message : t.injuries.loadError,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [date, requestKey, t.injuries.loadError]);

  const loading = result?.key !== requestKey;
  const data = result?.key === requestKey ? result.data : undefined;
  const error = result?.key === requestKey ? result.error : undefined;

  const days = useMemo(
    () => Array.from(new Set([...storedDays, todayStr, tomorrowStr, date])).sort(),
    [storedDays, todayStr, tomorrowStr, date]
  );

  const realChanges = useMemo(() => {
    if (!data?.changes) return [];
    return data.changes.filter((c) => {
      const fromSt = c.from ?? (c.steps?.[0]?.status ?? "Available");
      const toSt = c.to ?? (c.steps?.[c.steps.length - 1]?.status ?? "Available");
      return fromSt !== toSt;
    });
  }, [data]);

  const all = useMemo(() => data?.players ?? [], [data]);
  const outCount = useMemo(() => all.filter((p) => p.status === "Out").length, [all]);
  const uncertainCount = useMemo(() => all.filter((p) => isUncertain(p.status)).length, [all]);
  const rotationCount = useMemo(() => all.filter((p) => p.rotation).length, [all]);

  const players = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((p) => {
      if (team && p.team !== team) return false;
      if (rotationOnly && !p.rotation) return false;
      if (statusFilter === "out" && p.status !== "Out") return false;
      if (statusFilter === "uncertain" && !isUncertain(p.status)) return false;
      if (q && !p.player_name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [all, team, query, statusFilter, rotationOnly]);

  const teams = useMemo(() => Array.from(new Set(all.map((p) => p.team))).sort(), [all]);

  const playersByTeam = useMemo(() => {
    const map: Record<string, InjuredPlayer[]> = {};
    players.forEach((p) => {
      (map[p.team] ??= []).push(p);
    });
    return map;
  }, [players]);

  const resetFilters = () => {
    setQuery("");
    setTeam("");
    setStatusFilter("all");
    setRotationOnly(false);
  };

  const filters: { id: StatusFilter; label: string; count: number }[] = [
    { id: "all", label: t.common.all, count: all.length },
    { id: "out", label: tr ? "Oynamayacak" : "Out", count: outCount },
    { id: "uncertain", label: tr ? "Belirsiz" : "Uncertain", count: uncertainCount },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <PageHeader
          title={tr ? "Sakatlık raporu" : "Injury report"}
          subtitle={tr ? "Resmi NBA oyuncu durumu ve maç öncesi değişiklikler, 15 dakikada bir senkronize edilir" : "Official NBA player availability and status updates, synchronized every 15 minutes"}
        />

        <div className="flex flex-wrap items-center gap-2">
          {data?.published_et && (
            <span className="inline-flex items-center gap-1.5 text-sm tabular-nums text-text-tertiary">
              <span
                className={`h-1.5 w-1.5 rounded-full ${data.live ? "bg-status-success" : "bg-text-tertiary"}`}
                aria-hidden="true"
              />
              {tr ? "Bülten " : "Report "}{reportStampText(data.published_et, language)}
            </span>
          )}
          <DatePicker
            dates={days}
            value={date}
            onChange={setDate}
            todayStr={todayStr}
            formatDate={formatDate}
          />
        </div>
      </div>

      {loading ? (
        <InjuriesSkeleton />
      ) : error || !data ? (
        <InlineError
          title={t.injuries.loadError}
          message={error ?? t.injuries.loadError}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      ) : (
        <>
          {/* Compact KPI Strip */}
          {all.length > 0 && (
            <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Card padding="sm" className="flex flex-col justify-between">
                <dt className="text-xs font-medium text-text-secondary">{tr ? "Toplam kayıt" : "Total listed"}</dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums text-text-primary">{all.length}</dd>
                <p className="mt-1 text-xs tabular-nums text-text-muted">
                  {teams.length} {tr ? "takım" : "teams"}
                </p>
              </Card>
              <Card padding="sm" className="flex flex-col justify-between">
                <dt className="text-xs font-medium text-text-secondary">{tr ? "Oynamayacak" : "Out"}</dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums text-status-error-text">{outCount}</dd>
                <p className="mt-1 text-xs text-text-muted">{tr ? "Maçta yok" : "Ruled out"}</p>
              </Card>
              <Card padding="sm" className="flex flex-col justify-between">
                <dt className="text-xs font-medium text-text-secondary">{tr ? "Belirsiz" : "Uncertain"}</dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums text-status-warning-text">{uncertainCount}</dd>
                <p className="mt-1 text-xs text-text-muted">{tr ? "Belirsiz · Zayıf ihtimal" : "Questionable · Doubtful"}</p>
              </Card>
              <Card padding="sm" className="flex flex-col justify-between">
                <dt className="text-xs font-medium text-text-secondary">{tr ? "Rotasyon oyuncusu" : "Rotation players"}</dt>
                <dd className="mt-1 text-xl font-semibold tabular-nums text-text-primary">{rotationCount}</dd>
                <p className="mt-1 text-xs text-text-muted">{tr ? "Düzenli dakika alanlar" : "Core rotation minutes"}</p>
              </Card>
            </dl>
          )}

          {data.not_filed.length > 0 && (
            <p className="text-sm text-text-tertiary">
              <span className="text-text-secondary">
                {tr ? "Henüz rapor vermeyen takımlar: " : "Teams yet to file: "}
              </span>
              <span className="tabular-nums">{data.not_filed.join(", ")}</span>
            </p>
          )}

          {realChanges.length > 0 && (
            <Card padding="none" aria-labelledby="injury-changes">
              <div className="flex items-baseline justify-between gap-3 px-4 pb-2 pt-4">
                <h2 id="injury-changes" className="text-sm font-semibold text-text-primary">
                  {t.injuries.changesTitle}
                </h2>
                <span className="text-xs tabular-nums text-text-tertiary">{realChanges.length}</span>
              </div>
              <ul className="divide-y divide-border-light">
                {(showAllChanges ? realChanges : realChanges.slice(0, CHANGES_PREVIEW)).map((c, i) => {
                  const pid = idFor(c.player_name);
                  const fromSt = c.from ?? (c.steps?.[0]?.status ?? "Available");
                  const toSt = c.to ?? (c.steps?.[c.steps.length - 1]?.status ?? "Available");
                  return (
                    <li
                      key={`${c.team}-${c.player_name}-${i}`}
                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5"
                    >
                      <button
                        type="button"
                        disabled={!pid}
                        onClick={() => openPlayer(pid)}
                        className="group flex min-w-0 cursor-pointer items-center gap-2.5 text-left disabled:cursor-default"
                      >
                        <PlayerPhoto playerId={pid} name={c.player_name} size={28} className="shrink-0" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-text-primary group-hover:underline">
                            {c.player_name}
                          </span>
                          <span className="block truncate text-xs tabular-nums text-text-tertiary">
                            {c.matchup ? c.matchup.replace("@", " @ ") : c.team}
                          </span>
                        </span>
                      </button>
                      <span className="flex shrink-0 items-center gap-2">
                        <StatusLabel status={fromSt} />
                        <ArrowRight size={14} strokeWidth={1.5} className="text-text-tertiary" aria-label={t.injuries.changedTo} />
                        <StatusLabel status={toSt} />
                      </span>
                    </li>
                  );
                })}
              </ul>
              {realChanges.length > CHANGES_PREVIEW && (
                <button
                  type="button"
                  onClick={() => setShowAllChanges((v) => !v)}
                  className="flex w-full cursor-pointer items-center justify-center gap-1.5 border-t border-border-light px-4 py-2.5 text-sm font-medium text-text-link transition-colors duration-150 hover:text-text-linkHover"
                >
                  {showAllChanges
                    ? (tr ? "Daha az göster" : "Show less")
                    : (tr ? `Tümünü göster (${realChanges.length})` : `Show all (${realChanges.length})`)}
                  <ChevronDown
                    size={16}
                    strokeWidth={1.5}
                    className={`transition-transform ${showAllChanges ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  />
                </button>
              )}
            </Card>
          )}

          {/* Filter Toolbar */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="w-full sm:w-52">
              <Input
                aria-label={t.injuries.searchPlayer}
                type="text"
                autoComplete="off"
                placeholder={tr ? "Oyuncu ara" : "Search player"}
                leftIcon={<Search size={16} strokeWidth={1.5} />}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="h-9"
              />
            </div>
            <div className="w-44">
              <Select aria-label={t.common.team} value={team} onChange={(e) => setTeam(e.target.value)} className="h-9">
                <option value="">
                  {tr ? "Tüm takımlar" : "All teams"}
                </option>
                {teams.map((abbr) => (
                  <option key={abbr} value={abbr}>
                    {isKnownTeamAbbr(abbr) ? `${abbr} — ${TEAM_NAME_BY_ABBR[abbr]}` : abbr}
                  </option>
                ))}
              </Select>
            </div>
            <SegmentedControl
              ariaLabel={tr ? "Durum filtresi" : "Status filter"}
              value={statusFilter}
              onChange={setStatusFilter}
              items={filters}
            />
            <button
              type="button"
              aria-pressed={rotationOnly}
              onClick={() => setRotationOnly((v) => !v)}
              className={`h-9 cursor-pointer rounded border px-3 text-sm font-medium tabular-nums transition-colors duration-150 ${
                rotationOnly
                  ? "border-accent-blue bg-accent-blue-50 text-accent-blue-800"
                  : "border-border bg-background-primary text-text-secondary hover:text-text-primary"
              }`}
            >
              {tr ? "Sadece rotasyon" : "Rotation only"} <span className={rotationOnly ? "" : "text-text-tertiary"}>{rotationCount}</span>
            </button>
          </div>

          {all.length === 0 ? (
            <EmptyState
              icon={<Stethoscope size={32} strokeWidth={1.5} />}
              title={
                data.live
                  ? (tr ? "Bu tarih için henüz rapor yayınlanmadı" : "No reports filed yet for this date")
                  : (tr ? "Bu tarih için kayıt bulunamadı" : "No records found for this date")
              }
              description={
                data.live
                  ? (tr
                    ? "Takımlar maçtan önceki gün ilk listelerini verir ve maç saatine kadar günceller."
                    : "Teams submit preliminary lists the evening before and update continuously until game time.")
                  : (tr
                    ? "Seçilen tarihte bildirilmiş herhangi bir sakatlık kaydı mevcut değil."
                    : "No injury reports were filed on this date.")
              }
            />
          ) : players.length === 0 ? (
            <EmptyState
              title={tr ? "Filtreye uyan oyuncu bulunamadı" : "No players match the filter"}
              description={tr ? "Seçtiğin kriterlere uyan sakatlık kaydı yok." : "No injury entries match your filter criteria."}
              actionLabel={t.injuries.clearFilter}
              onAction={resetFilters}
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
              {Object.entries(playersByTeam).map(([teamAbbr, teamPlayers]) => {
                const teamOut = teamPlayers.filter((p) => p.status === "Out").length;
                const teamUncertain = teamPlayers.filter((p) => isUncertain(p.status)).length;
                const matchup = teamPlayers[0]?.matchup || "";
                const fullName = isKnownTeamAbbr(teamAbbr) ? TEAM_NAME_BY_ABBR[teamAbbr] : teamAbbr;

                return (
                  <Card
                    key={teamAbbr}
                    padding="none"
                    className="overflow-hidden"
                    aria-label={`${fullName} ${tr ? "sakatlık listesi" : "injury list"}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-light px-4 py-3">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <TeamLogo abbr={teamAbbr} name={fullName} size={24} className="shrink-0" />
                        <div className="min-w-0">
                          <h2 className="truncate text-sm font-semibold text-text-primary">{fullName}</h2>
                          {matchup && <p className="text-xs tabular-nums text-text-muted">{matchup}</p>}
                        </div>
                      </div>
                      <p className="shrink-0 text-xs tabular-nums text-text-tertiary">
                        {[
                          teamOut > 0 ? `${teamOut} ${tr ? "oynamayacak" : "out"}` : null,
                          teamUncertain > 0 ? `${teamUncertain} ${tr ? "belirsiz" : "uncertain"}` : null,
                        ].filter(Boolean).join(" · ")}
                      </p>
                    </div>

                    <ul className="divide-y divide-border-light">
                      {teamPlayers.map((p) => {
                        const pid = idFor(p.player_name, p.player_id);
                        const metaParts = [
                          p.rotation ? (tr ? "Rotasyon" : "Rotation") : null,
                          p.games_missed > 0 ? `${p.games_missed} ${tr ? "maç" : "gm"}` : null,
                          p.minutes ? `${p.minutes.toFixed(1)} ${tr ? "dk" : "min"}` : null,
                        ].filter(Boolean);

                        return (
                          <li
                            key={`${p.team}-${p.player_name}`}
                            className="flex items-start justify-between gap-3 px-4 py-2.5 transition-colors hover:bg-background-tertiary"
                            title={p.since ? (tr ? `${formatDate(p.since)} tarihinden beri` : `Since ${formatDate(p.since)}`) : undefined}
                          >
                            <button
                              type="button"
                              disabled={!pid}
                              onClick={() => openPlayer(pid)}
                              className="group flex min-w-0 flex-1 cursor-pointer items-start gap-2.5 text-left disabled:cursor-default"
                            >
                              <PlayerPhoto playerId={pid} name={p.player_name} size={30} className="mt-0.5 shrink-0" />
                              <div className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-medium text-text-primary group-hover:underline">
                                  {p.player_name}
                                </span>
                                <span className="mt-0.5 block text-xs leading-snug text-text-secondary" title={p.reason || undefined}>
                                  {formatInjuryReason(p.reason, tr)}
                                </span>
                                {metaParts.length > 0 && (
                                  <span className="block text-xs tabular-nums text-text-tertiary">{metaParts.join(" · ")}</span>
                                )}
                              </div>
                            </button>
                            <div className="shrink-0 pt-0.5">
                              <StatusLabel status={p.status} />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </Card>
                );
              })}
            </div>
          )}

          {data.recent_returns.length > 0 && (
            <Card padding="none" className="overflow-hidden">
              <div className="border-b border-border-light px-4 py-2.5" title={t.injuries.returnsSubtitle}>
                <h2 className="text-sm font-semibold text-text-primary">{t.injuries.returnsTitle}</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="bg-background-secondary text-xs text-text-secondary">
                    <tr>
                      <th scope="col" className="px-3 py-2 sm:px-4 font-medium">{t.common.player}</th>
                      <th scope="col" className="px-3 py-2 sm:px-4 font-medium">{tr ? "Dönüş tarihi" : "Return date"}</th>
                      <th scope="col" className="hidden px-3 py-2 sm:px-4 font-medium sm:table-cell">{tr ? "Sakatlık dönemi" : "Injury period"}</th>
                      <th scope="col" className="px-3 py-2 sm:px-4 text-right font-medium">{tr ? "Kaçırılan" : "Missed"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border-light">
                    {data.recent_returns.map((r) => {
                      const pid = idFor(r.player_name);
                      return (
                        <tr key={`${r.team}-${r.player_name}`} className="transition-colors hover:bg-background-tertiary">
                          <td className="px-3 py-2 sm:whitespace-nowrap sm:px-4">
                            <button
                              type="button"
                              disabled={!pid}
                              onClick={() => openPlayer(pid)}
                              className="group inline-flex cursor-pointer items-center gap-2.5 text-left disabled:cursor-default"
                            >
                              <PlayerPhoto playerId={pid} name={r.player_name} size={28} className="hidden shrink-0 sm:block" />
                              <span className="font-medium leading-tight text-text-primary group-hover:underline">{r.player_name} <span className="text-xs font-normal text-text-muted">{r.team}</span></span>
                            </button>
                          </td>
                          <td className="px-3 py-2 tabular-nums text-text-secondary sm:whitespace-nowrap sm:px-4">
                            {formatDate(r.returned_on)}
                          </td>
                          <td className="hidden whitespace-nowrap px-3 py-2 sm:px-4 tabular-nums text-text-secondary sm:table-cell">
                            {formatDate(r.listed_from)} – {formatDate(r.listed_to)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-text-secondary sm:px-4">
                            {r.games_missed}<span className="hidden sm:inline"> {tr ? "maç" : "games"}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
