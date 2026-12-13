import React, { useMemo, useState, useEffect } from "react";
import { ArrowLeftRight, UserRound } from "lucide-react";
import { loadPrivateApi } from "../lib/dataCache";
import { CURRENT_SEASON } from "../lib/constants";
import { updateUrlRoute } from "../lib/router";
import { Button, Card, EmptyState, InlineError, Select, PageHeader, SegmentedControl, ShareButton } from "./common";
import { useLanguage } from "../context/useLanguage";
import type { PlayerProfile, SeasonAverages } from "./player/types";
import { CompareRow, CompareSkeleton } from "./compare/CompareRow";
import { PlayerCompareCard } from "./compare/PlayerCompareCard";
import { CONTEXT_KEYS, DEFAULT_LOAD_ERROR, DEFENSE_KEYS, LEAD_KEYS, OFFENSE_KEYS, SHOOTING_KEYS, getPlayerTeamAbbr, leader, one, pct, shotSub, signed, type AveragesMap, type CompareData, type Metric, type MetricKey, type PlayerCompareProps, type StatCategory } from "./compare/metrics";

/* ─────────── Page ─────────── */

export const PlayerCompare: React.FC<PlayerCompareProps> = ({
  initialP1Id,
  initialP2Id,
  onSelectPlayerProfile,
}) => {
  const { t, language } = useLanguage();
  const tr = language === "tr";
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<{ key: number; data?: CompareData; error?: string } | null>(null);
  const [seasonChoice, setSeasonChoice] = useState<string | null>(null);
  const [category, setCategory] = useState<StatCategory>("all");

  const metrics: Metric[] = useMemo(
    () => [
      {
        key: "games_played",
        label: t.compare.gamesPlayed,
        higherIsBetter: true,
        informational: true,
        format: (v) => String(v),
      },
      {
        key: "MIN",
        label: t.compare.minutes,
        higherIsBetter: true,
        informational: true,
        format: one,
      },
      {
        key: "PTS",
        label: t.compare.points,
        higherIsBetter: true,
        format: one,
      },
      {
        key: "AST",
        label: t.compare.assists,
        higherIsBetter: true,
        format: one,
      },
      {
        key: "REB",
        label: t.compare.rebounds,
        higherIsBetter: true,
        format: one,
      },
      {
        key: "OREB",
        label: tr ? "Hücum Ribaundu" : "Off. Rebounds",
        mobileLabel: tr ? "Hücum Rib." : "Off. Reb.",
        higherIsBetter: true,
        format: one,
      },
      {
        key: "DREB",
        label: tr ? "Savunma Ribaundu" : "Def. Rebounds",
        mobileLabel: tr ? "Savunma Rib." : "Def. Reb.",
        higherIsBetter: true,
        format: one,
      },
      {
        key: "STL",
        label: t.compare.steals,
        higherIsBetter: true,
        format: one,
      },
      {
        key: "BLK",
        label: t.compare.blocks,
        higherIsBetter: true,
        format: one,
      },
      {
        key: "TOV",
        label: t.compare.turnovers,
        higherIsBetter: false,
        format: one,
      },
      {
        key: "FG_PCT",
        label: t.compare.fieldGoalPct,
        higherIsBetter: true,
        format: pct,
        subFormat: (a) => shotSub(a?.FGM, a?.FGA),
      },
      {
        key: "FG3_PCT",
        label: t.compare.threePointPct,
        higherIsBetter: true,
        format: pct,
        subFormat: (a) => shotSub(a?.FG3M, a?.FG3A),
      },
      {
        key: "FT_PCT",
        label: t.compare.freeThrowPct,
        higherIsBetter: true,
        format: pct,
        subFormat: (a) => shotSub(a?.FTM, a?.FTA),
      },
      {
        key: "PLUS_MINUS",
        label: t.compare.plusMinus,
        higherIsBetter: true,
        format: signed,
      },
    ],
    [t, tr]
  );

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      loadPrivateApi<PlayerProfile[]>("/frontend-data-api/player-profiles"),
      loadPrivateApi<AveragesMap>("/frontend-data-api/player-season-averages"),
      loadPrivateApi<string[]>("/frontend-data-api/seasons"),
    ])
      .then(([profiles, averages, seasons]) => {
        if (cancelled) return;
        setResult({
          key: reloadKey,
          data: {
            profiles: profiles ?? [],
            averages: averages ?? {},
            seasons: [...(seasons ?? [])].sort((a, b) => a.localeCompare(b)),
          },
        });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setResult({
          key: reloadKey,
          error: e instanceof Error && e.message ? e.message : DEFAULT_LOAD_ERROR,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const loading = result?.key !== reloadKey;
  const data = result?.key === reloadKey ? result.data : undefined;
  const rawError = result?.key === reloadKey ? result.error : undefined;
  const error =
    rawError === DEFAULT_LOAD_ERROR
      ? tr
        ? "Oyuncu verileri yüklenemedi."
        : "Failed to load player data."
      : rawError;

  const profiles = useMemo(() => data?.profiles ?? [], [data]);
  const averagesMap = useMemo(() => data?.averages ?? {}, [data]);
  const seasons = useMemo(() => data?.seasons ?? [], [data]);

  const byId = (id: number | null | undefined) =>
    id == null ? undefined : profiles.find((p) => p.PLAYER_ID === id);
  const defaultP1 = profiles.find((p) => p.PLAYER_NAME.includes("Luka")) ?? profiles[0];
  const defaultP2 =
    profiles.find((p) => p.PLAYER_NAME.includes("Gilgeous")) ?? profiles.find((p) => p !== defaultP1);

  const p1 = byId(initialP1Id) ?? defaultP1;
  const rawP2 = byId(initialP2Id);
  const p2 =
    rawP2 && rawP2 !== p1
      ? rawP2
      : defaultP2 && defaultP2 !== p1
        ? defaultP2
        : profiles.find((p) => p !== p1);

  const hasData = (p: PlayerProfile | undefined, sea: string) =>
    Boolean(p && averagesMap[String(p.PLAYER_ID)]?.[sea]);
  const dataSeasons = seasons.filter((sea) => hasData(p1, sea) || hasData(p2, sea));
  const availableSeasons = dataSeasons.length > 0 ? dataSeasons : seasons;

  const season =
    seasonChoice && availableSeasons.includes(seasonChoice)
      ? seasonChoice
      : availableSeasons.includes(CURRENT_SEASON)
        ? CURRENT_SEASON
        : (availableSeasons.at(-1) ?? CURRENT_SEASON);

  const statsFor = (p: PlayerProfile | undefined): SeasonAverages | null =>
    p ? (averagesMap[String(p.PLAYER_ID)]?.[season] ?? null) : null;
  const s1 = statsFor(p1);
  const s2 = statsFor(p2);
  const bothHaveData = s1 != null && s2 != null;

  const lead = useMemo(() => {
    let a = 0;
    let b = 0;
    if (!bothHaveData) return { a, b };
    for (const m of metrics) {
      if (!LEAD_KEYS.includes(m.key)) continue;
      const w = leader(m, s1?.[m.key], s2?.[m.key]);
      if (w === 1) a += 1;
      if (w === 2) b += 1;
    }
    return { a, b };
  }, [s1, s2, bothHaveData, metrics]);

  const handlePick1 = (id: number) => {
    updateUrlRoute({ compareP1: id, compareP2: p2?.PLAYER_ID ?? null });
  };

  const handlePick2 = (id: number) => {
    updateUrlRoute({ compareP1: p1?.PLAYER_ID ?? null, compareP2: id });
  };

  const handleSwapPlayers = () => {
    if (!p1 || !p2) return;
    updateUrlRoute({ compareP1: p2.PLAYER_ID, compareP2: p1.PLAYER_ID });
  };

  const metricByKey = useMemo(() => {
    const map = new Map<MetricKey, Metric>();
    for (const m of metrics) map.set(m.key, m);
    return map;
  }, [metrics]);

  const groups = useMemo(() => {
    const pickMetrics = (keys: MetricKey[]) =>
      keys.map((k) => metricByKey.get(k)).filter((m): m is Metric => Boolean(m));

    if (category === "offense") {
      return [{ id: "offense", title: null, items: pickMetrics(OFFENSE_KEYS) }];
    }
    if (category === "defense") {
      return [{ id: "defense", title: null, items: pickMetrics(DEFENSE_KEYS) }];
    }
    if (category === "shooting") {
      return [{ id: "shooting", title: null, items: pickMetrics(SHOOTING_KEYS) }];
    }
    return [
      { id: "offense", title: tr ? "Skor ve oyun kurma" : "Scoring & playmaking", items: pickMetrics(OFFENSE_KEYS) },
      { id: "defense", title: tr ? "Ribaund ve savunma" : "Rebounding & defense", items: pickMetrics(DEFENSE_KEYS) },
      { id: "shooting", title: tr ? "Şut yüzdeleri" : "Shooting splits", items: pickMetrics(SHOOTING_KEYS) },
      { id: "context", title: tr ? "Süre ve katılım" : "Minutes & availability", items: pickMetrics(CONTEXT_KEYS) },
    ];
  }, [category, metricByKey, tr]);

  const categoryTabs: { id: StatCategory; label: string }[] = [
    { id: "all", label: t.common.all },
    { id: "offense", label: tr ? "Hücum" : "Offense" },
    { id: "defense", label: tr ? "Ribaund & Savunma" : "Reb. & Defense" },
    { id: "shooting", label: tr ? "Şut" : "Shooting" },
  ];

  const leadTooltip = tr
    ? `${LEAD_KEYS.length} ana kategoride üstünlük (PTS, REB, AST, STL, BLK, TOV, FG%, 3P%, FT%)`
    : `Lead across ${LEAD_KEYS.length} core categories (PTS, REB, AST, STL, BLK, TOV, FG%, 3P%, FT%)`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 sm:items-center">
        <PageHeader title={t.compare.title} subtitle={t.compare.subtitle} />

        <div className="flex shrink-0 items-center gap-2">
          {p1 && p2 && bothHaveData && (
            <ShareButton
              className="h-9"
              getPayload={() => {
                // Every row of the "All" view, in page order; the share window can switch rows off.
                const shareKeys: MetricKey[] = [...OFFENSE_KEYS, ...DEFENSE_KEYS, ...SHOOTING_KEYS, ...CONTEXT_KEYS];
                const rows = shareKeys
                  .map((k) => metricByKey.get(k))
                  .filter((m): m is Metric => Boolean(m))
                  .map((m) => {
                    const v1 = s1?.[m.key];
                    const v2 = s2?.[m.key];
                    const w = leader(m, v1, v2);
                    return {
                      key: m.key,
                      label: m.label,
                      v1: v1 != null ? m.format(v1) : "—",
                      v2: v2 != null ? m.format(v2) : "—",
                      winner: (w === 1 ? 1 : w === 2 ? 2 : 0) as 0 | 1 | 2,
                    };
                  });
                return {
                  kind: "player-compare",
                  season,
                  p1: {
                    playerId: p1.PLAYER_ID,
                    name: p1.PLAYER_NAME,
                    team: getPlayerTeamAbbr(p1, s1, season) ?? "",
                    wins: lead.a,
                  },
                  p2: {
                    playerId: p2.PLAYER_ID,
                    name: p2.PLAYER_NAME,
                    team: getPlayerTeamAbbr(p2, s2, season) ?? "",
                    wins: lead.b,
                  },
                  rows,
                };
              }}
            />
          )}
          {p1 && p2 && (
            <Button
              variant="secondary"
              size="sm"
              onClick={handleSwapPlayers}
              aria-label={tr ? "Oyuncuların yerini değiştir" : "Swap players"}
              title={tr ? "Oyuncuların yerini değiştir" : "Swap players"}
              className="h-9 px-2.5"
            >
              <ArrowLeftRight size={14} strokeWidth={1.5} aria-hidden="true" />
              <span className="hidden sm:inline">{tr ? "Yer Değiştir" : "Swap"}</span>
            </Button>
          )}
          {availableSeasons.length > 0 && (
            <div className="w-28">
              <Select
                aria-label={t.common.season}
                value={season}
                onChange={(e) => setSeasonChoice(e.target.value)}
                className="h-9"
              >
                {[...availableSeasons].reverse().map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </div>
      </div>

      {loading ? (
        <CompareSkeleton label={t.compare.loading} />
      ) : error ? (
        <InlineError
          title={t.player.loadError}
          message={error}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      ) : profiles.length === 0 ? (
        <EmptyState
          icon={<UserRound size={24} strokeWidth={1.5} />}
          title={tr ? "Oyuncu bulunamadı" : "No players found"}
          description={
            tr
              ? "Karşılaştırma için kullanılabilir oyuncu profili yok."
              : "No player profiles available for comparison."
          }
        />
      ) : (
        <>
          {/* Player Hero Cards & Head-to-Head Lead Summary */}
          <div className="relative grid grid-cols-[1fr_auto_1fr] items-stretch gap-2 lg:static">
            <PlayerCompareCard
              slot={t.compare.slot1}
              player={p1}
              avgs={s1}
              season={season}
              seasonAverages={averagesMap}
              profiles={profiles}
              excludeId={p2?.PLAYER_ID}
              onPick={handlePick1}
              onOpenProfile={onSelectPlayerProfile}
              isLeadingOverall={bothHaveData && lead.a > lead.b}
            />

            <div className="flex flex-col items-center justify-center px-1 md:px-3" title={leadTooltip}>
              {bothHaveData ? (
                <>
                  <div className="flex items-baseline gap-1.5 text-xl font-semibold tabular-nums">
                    <span
                      className={
                        lead.a > lead.b
                          ? "text-accent-blue"
                          : lead.a === lead.b
                            ? "text-text-primary"
                            : "text-text-secondary"
                      }
                    >
                      {lead.a}
                    </span>
                    <span className="text-sm font-normal text-text-muted">-</span>
                    <span
                      className={
                        lead.b > lead.a
                          ? "text-accent-blue"
                          : lead.b === lead.a
                            ? "text-text-primary"
                            : "text-text-secondary"
                      }
                    >
                      {lead.b}
                    </span>
                  </div>
                  <span className="text-xs text-text-muted">
                    {lead.a === lead.b ? (tr ? "eşit" : "tied") : tr ? "üstünlük" : "lead"}
                  </span>
                </>
              ) : (
                <>
                  <span className="text-sm font-semibold text-text-muted">vs</span>
                  <span className="text-xs tabular-nums text-text-muted">{season}</span>
                </>
              )}
            </div>

            <PlayerCompareCard
              slot={t.compare.slot2}
              player={p2}
              avgs={s2}
              season={season}
              seasonAverages={averagesMap}
              profiles={profiles}
              excludeId={p1?.PLAYER_ID}
              onPick={handlePick2}
              onOpenProfile={onSelectPlayerProfile}
              isLeadingOverall={bothHaveData && lead.b > lead.a}
            />
          </div>

          {/* Category Filter + Side-by-Side Metric Table */}
          {s1 == null && s2 == null ? (
            <EmptyState
              icon={<ArrowLeftRight size={24} strokeWidth={1.5} />}
              title={tr ? "Bu sezon için veri yok" : "No data for this season"}
              description={
                tr
                  ? `${season} sezonunda seçili oyunculardan hiçbirinin maç ortalaması bulunmuyor. Farklı bir sezon seçin.`
                  : `Neither selected player has recorded averages in ${season}. Select a different season.`
              }
            />
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <SegmentedControl
                  ariaLabel={tr ? "İstatistik kategorisi" : "Stat category"}
                  value={category}
                  onChange={setCategory}
                  items={categoryTabs}
                />

                <span className="hidden text-xs text-text-muted md:inline">{leadTooltip}</span>
              </div>

              <Card padding="none" className="overflow-hidden">
                <div className="grid grid-cols-[1fr_116px_1fr] items-center gap-2 border-b border-border bg-background-secondary px-3.5 py-2 text-xs font-medium text-text-secondary sm:grid-cols-[1fr_140px_1fr] sm:gap-3">
                  <span className="truncate text-right font-semibold text-text-primary">
                    {p1?.PLAYER_NAME ?? t.compare.slot1}
                  </span>
                  <span className="text-center tabular-nums text-text-secondary">{season}</span>
                  <span className="truncate text-left font-semibold text-text-primary">
                    {p2?.PLAYER_NAME ?? t.compare.slot2}
                  </span>
                </div>

                {groups.map((group, idx) => (
                  <div key={group.id}>
                    {group.title && (
                      <div
                        className={`border-b border-border-light bg-background-secondary px-3.5 py-1.5 text-xs font-medium text-text-secondary ${
                          idx > 0 ? "border-t" : ""
                        }`}
                      >
                        {group.title}
                      </div>
                    )}
                    <div className="divide-y divide-border-light">
                      {group.items.map((m) => (
                        <CompareRow
                          key={m.key}
                          metric={m}
                          s1={s1}
                          s2={s2}
                          lead={leader(m, s1?.[m.key], s2?.[m.key])}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </Card>
            </div>
          )}
        </>
      )}
    </div>
  );
};
