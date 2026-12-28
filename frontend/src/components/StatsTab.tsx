import { useEffect, useMemo, useState } from "react";
import { EmptyState, InlineError, Select, Skeleton, Tabs } from "./common";
import PlayerPhoto from "./PlayerPhoto";
import TeamLogo from "./TeamLogo";
import { loadPrivateApi, loadPrivateApiFresh } from "../lib/dataCache";
import { loadArchivedGameIndex } from "../lib/archiveData";
import { CURRENT_SEASON } from "../lib/constants";
import { useLanguage } from "../context/useLanguage";
import type { GameFeedRow } from "../types/gameFeed";

type Profile = { PLAYER_ID: number; PLAYER_NAME: string; CURRENT_TEAM_ABBREVIATION?: string | null };
type Avg = {
  games_played: number;
  MIN: number | null;
  PTS: number | null;
  REB?: number | null;
  AST?: number | null;
};
type AveragesMap = Record<string, Record<string, Avg>>;
type Row = { id: number; name: string; team: string; value: number; sub: string; gameId?: string };
type StatKey = "PTS" | "AST" | "REB";
type StatsView = "highs" | "games" | "averages";

const TOP_N = 5;
const MIN_GAMES_CURRENT = 5;
const MIN_GAMES_COMPLETED = 25;
const MIN_MINUTES = 10;

/** Flat editorial leaderboard column: prominent #1 spotlight on top, crisp #2-#5 rows below. */
function LeaderColumn({
  title,
  rows,
  digits = 0,
  onSelectPlayer,
  onSelectGame,
}: {
  title: string;
  rows: Row[];
  digits?: number;
  onSelectPlayer?: (id: number) => void;
  onSelectGame?: (gameId: string) => void;
}) {
  const { formatDate } = useLanguage();
  const subText = (sub: string) => sub.replace(/, (\d{4}-\d{2}-\d{2})$/, (_, d: string) => ` · ${formatDate(d)}`);
  const [first, ...rest] = rows;

  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold text-text-primary">{title}</h2>
      {!first ? (
        <p className="border-t border-border-light py-6 text-center text-sm text-text-secondary">—</p>
      ) : (
        <div className="border-t border-border-light">
          {/* #1 Record holder spotlight */}
          <div className="flex items-center gap-3.5 border-b border-border py-4">
            <PlayerPhoto playerId={first.id} name={first.name} size={52} className="shrink-0" />
            <div className="min-w-0 flex-1">
              <button
                type="button"
                onClick={() => onSelectPlayer?.(first.id)}
                className="block max-w-full cursor-pointer truncate text-left text-base font-bold text-text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
              >
                {first.name}
              </button>
              <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs tabular-nums text-text-secondary">
                {first.team && <TeamLogo abbr={first.team} size={15} className="shrink-0" />}
                {first.gameId && onSelectGame ? (
                  <button
                    type="button"
                    onClick={() => onSelectGame(first.gameId!)}
                    className="min-w-0 cursor-pointer truncate text-left hover:text-text-primary hover:underline"
                  >
                    {subText(first.sub)}
                  </button>
                ) : (
                  <span className="min-w-0 truncate">{subText(first.sub)}</span>
                )}
              </div>
            </div>
            <span className="shrink-0 text-3xl font-bold tabular-nums text-text-primary">
              {first.value.toFixed(digits)}
            </span>
          </div>

          {/* #2 - #5 rows */}
          <ol className="divide-y divide-border-light">
            {rest.map((r, i) => (
              <li key={`${r.id}-${r.gameId ?? i}`} className="flex items-center gap-3 py-3">
                <span className="w-4 shrink-0 text-xs font-semibold tabular-nums text-text-secondary">{i + 2}</span>
                <PlayerPhoto playerId={r.id} name={r.name} size={36} className="shrink-0" />
                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => onSelectPlayer?.(r.id)}
                    className="block max-w-full cursor-pointer truncate text-left text-sm font-semibold text-text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
                  >
                    {r.name}
                  </button>
                  <div className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs tabular-nums text-text-secondary">
                    {r.team && <TeamLogo abbr={r.team} size={14} className="shrink-0" />}
                    {r.gameId && onSelectGame ? (
                      <button
                        type="button"
                        onClick={() => onSelectGame(r.gameId!)}
                        className="min-w-0 cursor-pointer truncate text-left hover:text-text-primary hover:underline"
                      >
                        {subText(r.sub)}
                      </button>
                    ) : (
                      <span className="min-w-0 truncate">{subText(r.sub)}</span>
                    )}
                  </div>
                </div>
                <span className="shrink-0 text-lg font-bold tabular-nums text-text-primary">
                  {r.value.toFixed(digits)}
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

/** Flat editorial game-total column: prominent #1 game on top, crisp #2-#5 rows below. */
function GameRecordColumn({
  title,
  games,
  onSelectGame,
}: {
  title: string;
  games: GameFeedRow[];
  onSelectGame?: (gameId: string) => void;
}) {
  const { formatDate } = useLanguage();
  return (
    <section className="space-y-3">
      <h2 className="text-base font-semibold text-text-primary">{title}</h2>
      {games.length === 0 ? (
        <p className="border-t border-border-light py-6 text-center text-sm text-text-secondary">—</p>
      ) : (
        <ol className="divide-y divide-border-light border-t border-border-light">
          {games.map((g, i) => {
            const total = (g.HOME_SCORE ?? 0) + (g.AWAY_SCORE ?? 0);
            const top = i === 0;
            return (
              <li key={g.GAME_ID}>
                <button
                  type="button"
                  onClick={() => onSelectGame?.(g.GAME_ID)}
                  className={`flex w-full cursor-pointer items-center gap-3.5 px-1 text-left transition-colors hover:bg-background-tertiary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus ${
                    top ? "py-4" : "py-3"
                  }`}
                >
                  <span className="w-4 shrink-0 text-xs font-semibold tabular-nums text-text-secondary">{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-sm tabular-nums">
                      <TeamLogo abbr={g.AWAY_TEAM_ABBREVIATION} size={top ? 28 : 22} className="shrink-0" />
                      <span className="font-semibold text-text-primary">
                        {g.AWAY_TEAM_ABBREVIATION} {g.AWAY_SCORE}
                      </span>
                      <span className="text-text-secondary">-</span>
                      <span className="font-semibold text-text-primary">
                        {g.HOME_SCORE} {g.HOME_TEAM_ABBREVIATION}
                      </span>
                      <TeamLogo abbr={g.HOME_TEAM_ABBREVIATION} size={top ? 28 : 22} className="shrink-0" />
                    </div>
                    <p className="mt-0.5 text-xs tabular-nums text-text-secondary">{formatDate(g.GAME_DATE)}</p>
                  </div>
                  <span className={`shrink-0 font-bold tabular-nums text-text-primary ${top ? "text-3xl" : "text-lg"}`}>
                    {total}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

export default function StatsTab({
  onSelectPlayer,
  onSelectGame,
}: {
  onSelectPlayer?: (id: number) => void;
  onSelectGame?: (gameId: string) => void;
}) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const [view, setView] = useState<StatsView>("highs");
  const [season, setSeason] = useState(CURRENT_SEASON);
  const [seasons, setSeasons] = useState<string[]>([CURRENT_SEASON]);
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [averages, setAverages] = useState<AveragesMap>({});
  const [loaded, setLoaded] = useState<{ season: string; games: GameFeedRow[] } | null>(null);
  const [highsState, setHighsState] = useState<{ season: string; rows: Record<StatKey, Row[]> } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      loadPrivateApi<Profile[]>("/frontend-data-api/player-profiles"),
      loadPrivateApi<AveragesMap>("/frontend-data-api/player-season-averages"),
      loadPrivateApi<string[]>("/frontend-data-api/seasons"),
    ])
      .then(([p, a, s]) => {
        if (cancelled) return;
        setProfiles(p ?? []);
        setAverages(a ?? {});
        const list = [...(s ?? [])].sort((x, y) => y.localeCompare(x));
        if (list.length) {
          setSeasons(list);
          setSeason((cur) => (list.includes(cur) ? cur : list[0]));
        }
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [tick]);

  const games = useMemo(() => (loaded?.season === season ? loaded.games : []), [loaded, season]);
  const loading = loaded?.season !== season;
  const emptyHighs = useMemo<Record<StatKey, Row[]>>(() => ({ PTS: [], AST: [], REB: [] }), []);
  const highs = highsState?.season === season ? highsState.rows : emptyHighs;

  const finals = useMemo(() => {
    const done = games.filter((g) => g.GAME_STATUS === "Final" && g.HOME_SCORE != null && g.AWAY_SCORE != null);
    const regular = done.filter((g) => g.SEASON_TYPE === "Regular Season");
    return regular.length ? regular : done;
  }, [games]);

  useEffect(() => {
    let cancelled = false;
    loadArchivedGameIndex(season)
      .then((rows) => {
        if (cancelled) return;
        setLoaded({ season, games: rows });
        setError(null);
      })
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [season, tick]);

  useEffect(() => {
    let cancelled = false;
    loadPrivateApiFresh<Record<StatKey, Row[]>>(`/frontend-data-api/season-highs?season=${encodeURIComponent(season)}`)
      .then((rows) => !cancelled && setHighsState({ season, rows }))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [season, tick]);

  const names = useMemo(() => new Map(profiles.map((p) => [String(p.PLAYER_ID), p])), [profiles]);
  const minGames = season === CURRENT_SEASON ? MIN_GAMES_CURRENT : MIN_GAMES_COMPLETED;

  const seasonLeaders = useMemo(() => {
    const build = (key: StatKey): Row[] => {
      const list: Row[] = [];
      for (const [pid, bySeason] of Object.entries(averages)) {
        const a = bySeason?.[season];
        const val = a?.[key];
        if (!a || val == null || a.games_played < minGames || (a.MIN ?? 0) < MIN_MINUTES) continue;
        const p = names.get(pid);
        list.push({
          id: Number(pid),
          name: p?.PLAYER_NAME ?? pid,
          team: p?.CURRENT_TEAM_ABBREVIATION ?? "",
          value: val,
          sub: `${a.games_played} ${tr ? "maç" : "GP"} · ${(a.MIN ?? 0).toFixed(1)} ${tr ? "dk" : "min"}`,
        });
      }
      list.sort((x, y) => y.value - x.value);
      return list.slice(0, TOP_N);
    };
    return { PTS: build("PTS"), REB: build("REB"), AST: build("AST") };
  }, [averages, names, season, tr, minGames]);

  const byTotal = useMemo(
    () => [...finals].sort((a, b) => a.HOME_SCORE! + a.AWAY_SCORE! - (b.HOME_SCORE! + b.AWAY_SCORE!)),
    [finals],
  );
  const highGames = useMemo(() => byTotal.slice(-TOP_N).reverse(), [byTotal]);
  const lowGames = useMemo(() => byTotal.slice(0, TOP_N), [byTotal]);

  if (error) return <InlineError title={tr ? "Yüklenemedi" : "Load failed"} message={error} onRetry={() => setTick((n) => n + 1)} />;

  const empty = !loading && !finals.length && !seasonLeaders.PTS.length && !highs.PTS.length;

  return (
    <div className="space-y-6">
      <h1 className="sr-only">{tr ? "Rekorlar" : "Records"}</h1>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border-light">
        <Tabs<StatsView>
          ariaLabel={tr ? "Rekor bölümleri" : "Record sections"}
          activeKey={view}
          onChange={setView}
          bordered={false}
          items={[
            { id: "highs", label: tr ? "Tek maç rekorları" : "Single-game highs" },
            { id: "averages", label: tr ? "Sezon ortalamaları" : "Season leaders" },
            { id: "games", label: tr ? "Maç skorları" : "Game totals" },
          ]}
        />
        <div className="w-28 pb-1.5">
          <Select
            aria-label={tr ? "Sezon" : "Season"}
            value={season}
            onChange={(e) => setSeason(e.target.value)}
            className="h-8 py-1 text-xs font-medium tabular-nums sm:text-xs"
            options={seasons.map((s) => ({ value: s, label: s }))}
          />
        </div>
      </div>

      {loading && !finals.length ? (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3" aria-busy="true">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="space-y-3">
              <Skeleton className="h-5 w-28 rounded" />
              <Skeleton className="h-16 w-full rounded" />
              <Skeleton className="h-12 w-full rounded" />
              <Skeleton className="h-12 w-full rounded" />
              <Skeleton className="h-12 w-full rounded" />
            </div>
          ))}
        </div>
      ) : empty ? (
        <EmptyState title={tr ? "Bu sezon için veri yok" : "No data for this season"} />
      ) : view === "highs" ? (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <LeaderColumn title={tr ? "Sayı" : "Points"} rows={highs.PTS} onSelectPlayer={onSelectPlayer} onSelectGame={onSelectGame} />
          <LeaderColumn title={tr ? "Ribaund" : "Rebounds"} rows={highs.REB} onSelectPlayer={onSelectPlayer} onSelectGame={onSelectGame} />
          <LeaderColumn title={tr ? "Asist" : "Assists"} rows={highs.AST} onSelectPlayer={onSelectPlayer} onSelectGame={onSelectGame} />
        </div>
      ) : view === "averages" ? (
        <div className="space-y-4">
          <p className="text-xs text-text-secondary">
            {tr ? `En az ${minGames} maç ve ${MIN_MINUTES} dk ortalama` : `Min. ${minGames} games and ${MIN_MINUTES} mpg`}
          </p>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
            <LeaderColumn title={tr ? "Sayı ortalaması" : "Points per game"} rows={seasonLeaders.PTS} digits={1} onSelectPlayer={onSelectPlayer} />
            <LeaderColumn title={tr ? "Ribaund ortalaması" : "Rebounds per game"} rows={seasonLeaders.REB} digits={1} onSelectPlayer={onSelectPlayer} />
            <LeaderColumn title={tr ? "Asist ortalaması" : "Assists per game"} rows={seasonLeaders.AST} digits={1} onSelectPlayer={onSelectPlayer} />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
          <GameRecordColumn title={tr ? "En çok sayı çıkan maçlar" : "Highest-scoring games"} games={highGames} onSelectGame={onSelectGame} />
          <GameRecordColumn title={tr ? "En az sayı çıkan maçlar" : "Lowest-scoring games"} games={lowGames} onSelectGame={onSelectGame} />
        </div>
      )}
    </div>
  );
}
