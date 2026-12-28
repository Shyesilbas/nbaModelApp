import React, { useMemo, useState, useEffect } from "react";
import { ArrowLeftRight, UserRound } from "lucide-react";
import { loadPrivateApi } from "../lib/dataCache";
import { CURRENT_SEASON } from "../lib/constants";
import { readableTeamColor } from "../lib/nbaTeams";
import { updateUrlRoute } from "../lib/router";
import { EmptyState, InlineError, Select, ShareButton, Tabs } from "./common";
import { useLanguage } from "../context/useLanguage";
import { useTheme } from "../context/useTheme";
import type { PlayerProfile, SeasonAverages } from "./player/types";
import { CompareRow, CompareSkeleton } from "./compare/CompareRow";
import { CompareRadar } from "./compare/CompareRadar";
import { PlayerCompareCard } from "./compare/PlayerCompareCard";
import { PlayerVsTeam } from "./compare/PlayerVsTeam";
import {
  CONTEXT_KEYS,
  DEFAULT_LOAD_ERROR,
  DEFENSE_KEYS,
  LEAD_KEYS,
  OFFENSE_KEYS,
  SHOOTING_KEYS,
  getPlayerTeamAbbr,
  leader,
  one,
  pct,
  shotSub,
  signed,
  type AveragesMap,
  type CompareData,
  type Metric,
  type MetricKey,
  type PlayerCompareProps,
} from "./compare/metrics";

export const PlayerCompare: React.FC<PlayerCompareProps> = ({
  initialP1Id,
  initialP2Id,
  onSelectPlayerProfile,
}) => {
  const { t, language } = useLanguage();
  const { theme } = useTheme();
  const tr = language === "tr";
  const [reloadKey, setReloadKey] = useState(0);
  const [result, setResult] = useState<{ key: number; data?: CompareData; error?: string } | null>(null);
  const [seasonChoice, setSeasonChoice] = useState<string | null>(null);
  const [mode, setMode] = useState<"players" | "team">("players");

  const metrics: Metric[] = useMemo(
    () => [
      { key: "games_played", label: t.compare.gamesPlayed, higherIsBetter: true, informational: true, format: (v) => String(v) },
      { key: "MIN", label: t.compare.minutes, higherIsBetter: true, informational: true, format: one },
      { key: "PTS", label: t.compare.points, higherIsBetter: true, format: one },
      { key: "AST", label: t.compare.assists, higherIsBetter: true, format: one },
      { key: "REB", label: t.compare.rebounds, higherIsBetter: true, format: one },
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
      { key: "STL", label: t.compare.steals, higherIsBetter: true, format: one },
      { key: "BLK", label: t.compare.blocks, higherIsBetter: true, format: one },
      { key: "TOV", label: t.compare.turnovers, higherIsBetter: false, format: one },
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
      { key: "PLUS_MINUS", label: t.compare.plusMinus, higherIsBetter: true, format: signed },
    ],
    [t, tr],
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
      ? tr ? "Oyuncu verileri yüklenemedi." : "Failed to load player data."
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

  const team1 = getPlayerTeamAbbr(p1, s1, season);
  const team2 = getPlayerTeamAbbr(p2, s2, season);
  const fallback1 = theme === "dark" ? "#f5f5f6" : "#0a0a0a";
  const fallback2 = theme === "dark" ? "#a9a9b2" : "#52525b";
  const color1 = team1 ? readableTeamColor(team1, theme) : fallback1;
  // If both players are on the same team, give player 2 a neutral contrast tone so the radar stays legible.
  const color2 = team2 && team2 !== team1 ? readableTeamColor(team2, theme) : fallback2;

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

  const tapeMetrics = useMemo(() => {
    const keys: MetricKey[] = [
      "PTS",
      "REB",
      "AST",
      "STL",
      "BLK",
      "TOV",
      "FG_PCT",
      "FG3_PCT",
      "FT_PCT",
      "PLUS_MINUS",
      "MIN",
      "games_played",
    ];
    return keys.map((k) => metricByKey.get(k)).filter((m): m is Metric => Boolean(m));
  }, [metricByKey]);

  const headlineTriad = useMemo(
    () => [
      { label: tr ? "SAYI" : "PTS", v1: s1?.PTS ?? null, v2: s2?.PTS ?? null },
      { label: tr ? "RİB" : "REB", v1: s1?.REB ?? null, v2: s2?.REB ?? null },
      { label: "AST", v1: s1?.AST ?? null, v2: s2?.AST ?? null },
    ],
    [s1, s2, tr],
  );

  return (
    <div className="space-y-4">
      <h1 className="sr-only">{t.compare.title}</h1>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-light">
        <Tabs<"players" | "team">
          ariaLabel={tr ? "Karşılaştırma türü" : "Comparison mode"}
          activeKey={mode}
          onChange={setMode}
          bordered={false}
          items={[
            { id: "players", label: tr ? "Oyuncu vs Oyuncu" : "Player vs Player" },
            { id: "team", label: tr ? "Oyuncu vs Takım" : "Player vs Team" },
          ]}
        />

        {mode === "players" && (
          <div className="flex shrink-0 items-center gap-2 pb-1.5">
            {p1 && p2 && bothHaveData && (
              <ShareButton
                variant="ghost"
                className="h-8 px-2.5 text-xs"
                getPayload={() => {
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
                      team: team1 ?? "",
                      wins: lead.a,
                    },
                    p2: {
                      playerId: p2.PLAYER_ID,
                      name: p2.PLAYER_NAME,
                      team: team2 ?? "",
                      wins: lead.b,
                    },
                    rows,
                  };
                }}
              />
            )}
            {availableSeasons.length > 0 && (
              <div className="w-28">
                <Select
                  aria-label={t.common.season}
                  value={season}
                  onChange={(e) => setSeasonChoice(e.target.value)}
                  className="h-8 py-1 text-xs font-medium tabular-nums sm:text-xs"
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
        )}
      </div>

      {loading ? (
        <CompareSkeleton label={t.compare.loading} />
      ) : error ? (
        <InlineError title={t.player.loadError} message={error} onRetry={() => setReloadKey((k) => k + 1)} />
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
      ) : mode === "team" ? (
        <PlayerVsTeam
          player={p1}
          avgs={s1}
          season={season}
          seasonAverages={averagesMap}
          profiles={profiles}
          onPickPlayer={handlePick1}
          onOpenProfile={onSelectPlayerProfile}
        />
      ) : (
        <>
          {/* Flat mirrored head-to-head header */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-border-light pb-4 sm:gap-6">
            <PlayerCompareCard
              slot={t.compare.slot1}
              side="left"
              player={p1}
              avgs={s1}
              season={season}
              seasonAverages={averagesMap}
              profiles={profiles}
              excludeId={p2?.PLAYER_ID}
              onPick={handlePick1}
              onOpenProfile={onSelectPlayerProfile}
            />

            <div className="flex flex-col items-center justify-center gap-1 px-1 sm:px-3">
              {bothHaveData ? (
                <div className="flex items-baseline gap-1.5 text-2xl font-bold tabular-nums sm:text-3xl">
                  <span className={lead.a >= lead.b ? "text-text-primary" : "text-text-muted"}>{lead.a}</span>
                  <span className="text-sm font-normal text-text-muted">-</span>
                  <span className={lead.b >= lead.a ? "text-text-primary" : "text-text-muted"}>{lead.b}</span>
                </div>
              ) : (
                <span className="text-sm font-semibold text-text-muted">vs</span>
              )}
              {p1 && p2 && (
                <button
                  type="button"
                  onClick={handleSwapPlayers}
                  aria-label={tr ? "Oyuncuların yerini değiştir" : "Swap players"}
                  title={tr ? "Oyuncuların yerini değiştir" : "Swap players"}
                  className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-background-tertiary hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
                >
                  <ArrowLeftRight size={15} strokeWidth={1.5} aria-hidden="true" />
                </button>
              )}
            </div>

            <PlayerCompareCard
              slot={t.compare.slot2}
              side="right"
              player={p2}
              avgs={s2}
              season={season}
              seasonAverages={averagesMap}
              profiles={profiles}
              excludeId={p1?.PLAYER_ID}
              onPick={handlePick2}
              onOpenProfile={onSelectPlayerProfile}
            />
          </div>

          {/* Single-screen Broadcast Layout: Left (Headline Triad + 6-axis Radar) | Right (Tale of the Tape) */}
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
            <div className="grid grid-cols-1 items-center gap-6 lg:grid-cols-12 lg:gap-8">
              {/* Left: Headline PTS/REB/AST spotlight + Archetype Radar */}
              <div className="space-y-4 lg:col-span-5">
                <div className="grid grid-cols-3 divide-x divide-border-light border-b border-border-light pb-4 text-center">
                  {headlineTriad.map((item) => {
                    const p1Wins = item.v1 != null && item.v2 != null && item.v1 > item.v2;
                    const p2Wins = item.v1 != null && item.v2 != null && item.v2 > item.v1;
                    return (
                      <div key={item.label} className="px-2">
                        <p className="text-xs font-medium text-text-secondary">{item.label}</p>
                        <div className="mt-1 flex items-baseline justify-center gap-1.5 tabular-nums">
                          <span className={p1Wins ? "text-xl font-bold text-text-primary" : "text-base font-medium text-text-secondary"}>
                            {item.v1 != null ? one(item.v1) : "—"}
                          </span>
                          <span className="text-xs text-text-muted">/</span>
                          <span className={p2Wins ? "text-xl font-bold text-text-primary" : "text-base font-medium text-text-secondary"}>
                            {item.v2 != null ? one(item.v2) : "—"}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {bothHaveData && p1 && p2 && (
                  <CompareRadar
                    s1={s1}
                    s2={s2}
                    name1={p1.PLAYER_NAME}
                    name2={p2.PLAYER_NAME}
                    color1={color1}
                    color2={color2}
                    tr={tr}
                  />
                )}
              </div>

              {/* Right: Compact Tale of the Tape */}
              <div className="divide-y divide-border-light border-y border-border-light lg:col-span-7">
                {tapeMetrics.map((m) => (
                  <CompareRow
                    key={m.key}
                    metric={m}
                    s1={s1}
                    s2={s2}
                    lead={leader(m, s1?.[m.key], s2?.[m.key])}
                    color1={color1}
                    color2={color2}
                    compact
                  />
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};
