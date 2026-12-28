import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search, Shield, X } from "lucide-react";
import { loadPrivateApi } from "../../lib/dataCache";
import { NBA_TEAMS, TEAM_NAME_BY_ABBR, getTeamShortName, isKnownTeamAbbr } from "../../lib/nbaTeams";
import { foldText } from "../../lib/names";
import { EmptyState, InlineError, Select, Skeleton } from "../common";
import TeamLogo from "../TeamLogo";
import { useLanguage } from "../../context/useLanguage";
import type { PlayerProfile, SeasonAverages } from "../player/types";
import type { GameRow } from "../player/GameLogTable";
import { PlayerCompareCard } from "./PlayerCompareCard";
import { getPlayerTeamAbbr, type AveragesMap } from "./metrics";

interface PlayerDetailPayload {
  games?: Record<string, GameRow[]> | GameRow[];
}

function flattenGames(raw: PlayerDetailPayload["games"]): GameRow[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  const out: GameRow[] = [];
  for (const [sea, rows] of Object.entries(raw)) {
    if (!Array.isArray(rows)) continue;
    for (const g of rows) {
      out.push(g.SEASON ? g : { ...g, SEASON: sea });
    }
  }
  return out;
}

interface Props {
  player: PlayerProfile | undefined;
  avgs: SeasonAverages | null;
  season: string;
  seasonAverages: AveragesMap;
  profiles: PlayerProfile[];
  onPickPlayer: (id: number) => void;
  onOpenProfile?: (id: number) => void;
}

const opponentOf = (g: GameRow): string | null => {
  const team = g.TEAM_ABBREVIATION;
  if (team && g.HOME_TEAM_ABBREVIATION && g.AWAY_TEAM_ABBREVIATION) {
    return team === g.HOME_TEAM_ABBREVIATION ? g.AWAY_TEAM_ABBREVIATION : g.HOME_TEAM_ABBREVIATION;
  }
  const m = g.MATCHUP?.match(/(?:vs\.|@)\s*([A-Z]{2,3})/i);
  return m ? m[1].toUpperCase() : null;
};

interface AggStats {
  gp: number;
  wins: number;
  losses: number;
  min: number;
  pts: number;
  reb: number;
  ast: number;
  stl: number;
  blk: number;
  tov: number;
  plusMinus: number;
  fgPct: number | null;
  fg3Pct: number | null;
  ftPct: number | null;
}

function aggregateGames(games: GameRow[]): AggStats | null {
  const played = games.filter((g) => !g.DID_NOT_PLAY);
  if (played.length === 0) return null;
  const gp = played.length;
  let wins = 0;
  let losses = 0;
  let min = 0;
  let pts = 0;
  let reb = 0;
  let ast = 0;
  let stl = 0;
  let blk = 0;
  let tov = 0;
  let pm = 0;
  let fgm = 0;
  let fga = 0;
  let fg3m = 0;
  let fg3a = 0;
  let ftm = 0;
  let fta = 0;
  for (const g of played) {
    if (g.WL === "W") wins += 1;
    else if (g.WL === "L") losses += 1;
    min += Number(g.MIN) || 0;
    pts += Number(g.PTS) || 0;
    reb += Number(g.REB) || 0;
    ast += Number(g.AST) || 0;
    stl += Number(g.STL) || 0;
    blk += Number(g.BLK) || 0;
    tov += Number(g.TOV) || 0;
    pm += Number(g.PLUS_MINUS) || 0;
    fgm += Number(g.FGM) || 0;
    fga += Number(g.FGA) || 0;
    fg3m += Number(g.FG3M) || 0;
    fg3a += Number(g.FG3A) || 0;
    ftm += Number(g.FTM) || 0;
    fta += Number(g.FTA) || 0;
  }
  return {
    gp,
    wins,
    losses,
    min: min / gp,
    pts: pts / gp,
    reb: reb / gp,
    ast: ast / gp,
    stl: stl / gp,
    blk: blk / gp,
    tov: tov / gp,
    plusMinus: pm / gp,
    fgPct: fga > 0 ? fgm / fga : null,
    fg3Pct: fg3a > 0 ? fg3m / fg3a : null,
    ftPct: fta > 0 ? ftm / fta : null,
  };
}

/** Player vs specific NBA team: career or season split, delta vs baseline, and game log. */
export function PlayerVsTeam({
  player,
  avgs,
  season,
  seasonAverages,
  profiles,
  onPickPlayer,
  onOpenProfile,
}: Props) {
  const { language, formatDate } = useLanguage();
  const tr = language === "tr";
  const playerTeam = getPlayerTeamAbbr(player, avgs, season);

  const [selectedTeam, setSelectedTeam] = useState<string>("BOS");
  const [scope, setScope] = useState<string>("all");
  const [reloadKey, setReloadKey] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; games?: GameRow[]; error?: string } | null>(null);

  const activeTeam =
    selectedTeam === playerTeam
      ? NBA_TEAMS.find((t) => t.abbr !== playerTeam)?.abbr ?? "BOS"
      : selectedTeam;

  const pid = player?.PLAYER_ID ?? null;
  const requestKey = `${pid ?? "none"}|${reloadKey}`;

  useEffect(() => {
    if (pid == null) return;
    let cancelled = false;
    loadPrivateApi<PlayerDetailPayload>(`/frontend-data-api/players/${encodeURIComponent(String(pid))}`)
      .then((res) => {
        if (!cancelled) setLoaded({ key: requestKey, games: flattenGames(res?.games) });
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoaded({
            key: requestKey,
            error: err instanceof Error ? err.message : tr ? "Maç kayıtları yüklenemedi." : "Failed to load game logs.",
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [pid, requestKey, tr]);

  const loading = pid != null && loaded?.key !== requestKey;
  const error = loaded?.key === requestKey ? loaded.error : undefined;
  const allGames = useMemo(() => (loaded?.key === requestKey ? (loaded.games ?? []) : []), [loaded, requestKey]);

  const seasonsAvailable = useMemo(() => {
    const set = new Set<string>();
    for (const g of allGames) {
      if (g.SEASON) set.add(g.SEASON);
    }
    return [...set].sort((a, b) => b.localeCompare(a));
  }, [allGames]);

  const activeScope = scope !== "all" && seasonsAvailable.includes(scope) ? scope : "all";

  const scopedGames = useMemo(
    () => (activeScope === "all" ? allGames : allGames.filter((g) => g.SEASON === activeScope)),
    [allGames, activeScope],
  );

  const vsGames = useMemo(
    () =>
      scopedGames
        .filter((g) => opponentOf(g) === activeTeam)
        .sort((a, b) => (b.GAME_DATE ?? "").localeCompare(a.GAME_DATE ?? "")),
    [scopedGames, activeTeam],
  );

  const vsStats = useMemo(() => aggregateGames(vsGames), [vsGames]);
  const baseStats = useMemo(() => aggregateGames(scopedGames), [scopedGames]);

  const activeTeamFull = isKnownTeamAbbr(activeTeam) ? TEAM_NAME_BY_ABBR[activeTeam] : activeTeam;
  const activeTeamShort = getTeamShortName(activeTeam, activeTeamFull);

  const fmt1 = (v: number) => v.toFixed(1);
  const fmtPct = (v: number | null) => (v == null ? "—" : `${(v * 100).toFixed(1)}%`);
  const fmtSigned = (v: number) => (v > 0 ? `+${v.toFixed(1)}` : v.toFixed(1));
  const deltaNum = (v: number, base: number | undefined, invert = false) => {
    if (base == null) return null;
    const diff = v - base;
    if (Math.abs(diff) < 0.05) return null;
    const good = invert ? diff < 0 : diff > 0;
    return {
      text: `${diff > 0 ? "+" : ""}${diff.toFixed(1)}`,
      tone: good ? "text-status-success-text" : "text-status-error-text",
    };
  };
  const deltaPct = (v: number | null, base: number | null | undefined) => {
    if (v == null || base == null) return null;
    const diff = (v - base) * 100;
    if (Math.abs(diff) < 0.2) return null;
    return {
      text: `${diff > 0 ? "+" : ""}${diff.toFixed(1)}%`,
      tone: diff > 0 ? "text-status-success-text" : "text-status-error-text",
    };
  };

  const statCells = vsStats
    ? [
        { label: tr ? "Sayı" : "PTS", value: fmt1(vsStats.pts), delta: deltaNum(vsStats.pts, baseStats?.pts), primary: true },
        { label: tr ? "Ribaund" : "REB", value: fmt1(vsStats.reb), delta: deltaNum(vsStats.reb, baseStats?.reb), primary: true },
        { label: tr ? "Asist" : "AST", value: fmt1(vsStats.ast), delta: deltaNum(vsStats.ast, baseStats?.ast), primary: true },
        { label: tr ? "Top Çalma" : "STL", value: fmt1(vsStats.stl), delta: deltaNum(vsStats.stl, baseStats?.stl) },
        { label: tr ? "Blok" : "BLK", value: fmt1(vsStats.blk), delta: deltaNum(vsStats.blk, baseStats?.blk) },
        { label: "FG%", value: fmtPct(vsStats.fgPct), delta: deltaPct(vsStats.fgPct, baseStats?.fgPct) },
        { label: "3P%", value: fmtPct(vsStats.fg3Pct), delta: deltaPct(vsStats.fg3Pct, baseStats?.fg3Pct) },
        { label: "FT%", value: fmtPct(vsStats.ftPct), delta: deltaPct(vsStats.ftPct, baseStats?.ftPct) },
        { label: tr ? "Dakika" : "MIN", value: fmt1(vsStats.min), delta: deltaNum(vsStats.min, baseStats?.min) },
        { label: "+/-", value: fmtSigned(vsStats.plusMinus), delta: deltaNum(vsStats.plusMinus, baseStats?.plusMinus) },
      ]
    : [];

  return (
    <div className="space-y-6">
      {/* Mirrored Player vs Team matchup header */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-b border-border-light pb-6 sm:gap-6">
        <PlayerCompareCard
          slot={tr ? "Oyuncu" : "Player"}
          side="left"
          player={player}
          avgs={avgs}
          season={season}
          seasonAverages={seasonAverages}
          profiles={profiles}
          excludeId={undefined}
          onPick={onPickPlayer}
          onOpenProfile={onOpenProfile}
        />

        <div className="flex flex-col items-center justify-center gap-1 px-1 text-center sm:px-3">
          {vsStats ? (
            <>
              <div className="flex items-baseline gap-1 text-2xl font-bold tabular-nums sm:text-3xl">
                <span className="text-status-success-text">{vsStats.wins}</span>
                <span className="text-sm font-normal text-text-muted">-</span>
                <span className="text-status-error-text">{vsStats.losses}</span>
              </div>
              <span className="text-xs tabular-nums text-text-secondary">
                {vsStats.gp} {tr ? "maç" : vsStats.gp === 1 ? "game" : "games"}
              </span>
            </>
          ) : (
            <span className="text-sm font-semibold text-text-muted">vs</span>
          )}
        </div>

        <TeamSlot
          abbr={activeTeam}
          fullName={activeTeamFull}
          shortName={activeTeamShort}
          excludeAbbr={playerTeam}
          onPick={setSelectedTeam}
          tr={tr}
        />
      </div>

      {/* Scope bar (All seasons vs specific season) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-text-secondary">
          {vsStats
            ? tr
              ? `${activeTeamShort} karşısındaki ortalamalar (alt satır: genel ortalamasına göre fark)`
              : `Averages vs ${activeTeamShort} (sub-line: delta vs overall average)`
            : tr
              ? `${activeTeamShort} karşısındaki maç geçmişi`
              : `Game history vs ${activeTeamShort}`}
        </p>
        {seasonsAvailable.length > 0 && (
          <div className="w-36">
            <Select
              aria-label={tr ? "Sezon kapsamı" : "Season scope"}
              value={activeScope}
              onChange={(e) => setScope(e.target.value)}
              className="h-8 py-1 text-xs font-medium tabular-nums sm:text-xs"
            >
              <option value="all">{tr ? "Tüm sezonlar" : "All seasons"}</option>
              {seasonsAvailable.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </div>
        )}
      </div>

      {loading ? (
        <div className="space-y-4" aria-busy="true">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {Array.from({ length: 10 }, (_, i) => (
              <Skeleton key={i} className="h-16 w-full rounded" />
            ))}
          </div>
          <Skeleton className="h-56 w-full rounded" />
        </div>
      ) : error ? (
        <InlineError
          title={tr ? "Maç kayıtları yüklenemedi" : "Failed to load game logs"}
          message={error}
          onRetry={() => setReloadKey((k) => k + 1)}
        />
      ) : !vsStats ? (
        <EmptyState
          icon={<Shield size={24} strokeWidth={1.5} />}
          title={tr ? `${activeTeamShort} karşısında maç yok` : `No games vs ${activeTeamShort}`}
          description={
            activeScope !== "all"
              ? tr
                ? `${activeScope} sezonunda bu takıma karşı kayıtlı maç yok. "Tüm sezonlar" seçebilirsin.`
                : `No recorded games against this team in ${activeScope}. Try "All seasons".`
              : tr
                ? "Bu oyuncunun seçili takıma karşı arşivlenmiş maçı bulunamadı."
                : "No archived games found for this player against the selected team."
          }
        />
      ) : (
        <>
          {/* Compact 5x2 average + delta grid on flat canvas */}
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-y border-border-light py-4 sm:grid-cols-5">
            {statCells.map((cell) => (
              <div key={cell.label} className="min-w-0 text-center">
                <dt className="text-xs text-text-secondary">{cell.label}</dt>
                <dd
                  className={`mt-0.5 tabular-nums text-text-primary ${
                    cell.primary ? "text-xl font-bold" : "text-base font-semibold"
                  }`}
                >
                  {cell.value}
                </dd>
                <p className={`text-xs tabular-nums ${cell.delta ? cell.delta.tone : "text-text-muted"}`}>
                  {cell.delta ? cell.delta.text : "—"}
                </p>
              </div>
            ))}
          </dl>

          {/* Scrollable matchup game log */}
          <section className="space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-semibold text-text-primary">
                {tr ? `${activeTeamShort} maçları` : `Games vs ${activeTeamShort}`}
              </h2>
              <span className="text-xs tabular-nums text-text-tertiary">{vsGames.length}</span>
            </div>
            <div className="max-h-80 overflow-x-auto overflow-y-auto border-t border-border-light">
              <table className="w-full border-collapse text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-border text-text-secondary">
                    <th className="px-2 py-2 text-left font-medium">{tr ? "Tarih" : "Date"}</th>
                    <th className="hidden px-2 py-2 text-left font-medium sm:table-cell">{tr ? "Sezon" : "Season"}</th>
                    <th className="px-2 py-2 text-left font-medium">{tr ? "Sonuç" : "Result"}</th>
                    <th className="hidden px-2 py-2 text-right font-medium sm:table-cell">{tr ? "Dk" : "MIN"}</th>
                    <th className="px-2 py-2 text-right font-medium text-text-primary">{tr ? "Sayı" : "PTS"}</th>
                    <th className="px-2 py-2 text-right font-medium">{tr ? "Rib" : "REB"}</th>
                    <th className="px-2 py-2 text-right font-medium">{tr ? "Ast" : "AST"}</th>
                    <th className="hidden px-2 py-2 text-right font-medium md:table-cell">FG</th>
                    <th className="hidden px-2 py-2 text-right font-medium md:table-cell">3P</th>
                    <th className="px-2 py-2 text-right font-medium">+/-</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-light">
                  {vsGames.map((g) => {
                    const away = !g.MATCHUP?.includes("vs.");
                    const ownScore = away ? g.AWAY_SCORE : g.HOME_SCORE;
                    const oppScore = away ? g.HOME_SCORE : g.AWAY_SCORE;
                    const pm = g.PLUS_MINUS;
                    return (
                      <tr key={g.GAME_ID} className={g.DID_NOT_PLAY ? "opacity-50" : ""}>
                        <td className="whitespace-nowrap px-2 py-2 text-text-secondary">
                          {g.GAME_DATE ? formatDate(g.GAME_DATE, { day: "numeric", month: "short", year: "2-digit" }) : "—"}
                        </td>
                        <td className="hidden whitespace-nowrap px-2 py-2 text-text-muted sm:table-cell">{g.SEASON}</td>
                        <td className="whitespace-nowrap px-2 py-2">
                          {g.DID_NOT_PLAY ? (
                            <span className="text-text-muted">{tr ? "Oynamadı" : "DNP"}</span>
                          ) : (
                            <>
                              <span
                                className={`mr-1.5 font-semibold ${
                                  g.WL === "W" ? "text-status-success-text" : g.WL === "L" ? "text-status-error-text" : "text-text-muted"
                                }`}
                              >
                                {g.WL === "W" ? (tr ? "G" : "W") : g.WL === "L" ? (tr ? "M" : "L") : "-"}
                              </span>
                              <span className="text-text-primary">
                                {ownScore != null && oppScore != null ? `${ownScore}-${oppScore}` : "—"}
                              </span>
                              <span className="ml-1 text-text-muted">{away ? "@" : "vs"}</span>
                            </>
                          )}
                        </td>
                        <td className="hidden px-2 py-2 text-right text-text-secondary sm:table-cell">
                          {g.DID_NOT_PLAY || g.MIN == null ? "—" : Math.round(g.MIN)}
                        </td>
                        <td className="px-2 py-2 text-right font-semibold text-text-primary">
                          {g.DID_NOT_PLAY ? "—" : (g.PTS ?? "—")}
                        </td>
                        <td className="px-2 py-2 text-right text-text-secondary">{g.DID_NOT_PLAY ? "—" : (g.REB ?? "—")}</td>
                        <td className="px-2 py-2 text-right text-text-secondary">{g.DID_NOT_PLAY ? "—" : (g.AST ?? "—")}</td>
                        <td className="hidden px-2 py-2 text-right text-text-secondary md:table-cell">
                          {g.DID_NOT_PLAY || g.FGM == null ? "—" : `${g.FGM}/${g.FGA ?? 0}`}
                        </td>
                        <td className="hidden px-2 py-2 text-right text-text-secondary md:table-cell">
                          {g.DID_NOT_PLAY || g.FG3M == null ? "—" : `${g.FG3M}/${g.FG3A ?? 0}`}
                        </td>
                        <td
                          className={`px-2 py-2 text-right font-medium ${
                            g.DID_NOT_PLAY || pm == null
                              ? "text-text-muted"
                              : pm > 0
                                ? "text-status-success-text"
                                : pm < 0
                                  ? "text-status-error-text"
                                  : "text-text-secondary"
                          }`}
                        >
                          {g.DID_NOT_PLAY || pm == null ? "—" : pm > 0 ? `+${pm}` : pm}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

/** Right-side team picker mirroring PlayerCompareCard. */
function TeamSlot({
  abbr,
  fullName,
  shortName,
  excludeAbbr,
  onPick,
  tr,
}: {
  abbr: string;
  fullName: string;
  shortName: string;
  excludeAbbr: string | null;
  onPick: (abbr: string) => void;
  tr: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const teams = useMemo(() => {
    const q = foldText(query);
    return NBA_TEAMS.filter((t) => {
      if (t.abbr === excludeAbbr) return false;
      if (!q) return true;
      return foldText(t.name).includes(q) || t.abbr.toLowerCase().includes(q);
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [query, excludeAbbr]);

  return (
    <div ref={ref} aria-label={tr ? "Rakip takım" : "Opponent team"} className="relative min-w-0">
      <div className="flex flex-col items-center gap-2.5 text-center sm:flex-row-reverse sm:items-center sm:gap-4 sm:text-right">
        <TeamLogo abbr={abbr} name={fullName} size={56} className="shrink-0" />
        <div className="min-w-0 flex-1 space-y-1">
          <h2 className="truncate text-base font-bold leading-tight text-text-primary sm:text-lg">{fullName}</h2>
          <p className="text-xs text-text-secondary">{tr ? "Rakip takım" : "Opponent"} · {shortName}</p>
          <div className="pt-0.5 sm:flex sm:justify-end">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded border border-border bg-background-page px-2.5 text-xs font-medium text-text-secondary transition-colors hover:border-card-border-hover hover:text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-focus"
            >
              <span>{tr ? "Takım değiştir" : "Change team"}</span>
              <ChevronDown size={14} strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>

      {open && (
        <div className="absolute right-0 top-full z-dropdown mt-2 w-72 rounded-md border border-border bg-background-primary p-2.5 shadow-md sm:w-80">
          <div className="relative">
            <Search
              size={14}
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary"
            />
            <input
              type="text"
              autoFocus
              autoComplete="off"
              aria-label={tr ? "Takım ara" : "Search team"}
              placeholder={tr ? "Takım adı veya kısaltma ara..." : "Search team name or abbr..."}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && teams.length > 0) {
                  e.preventDefault();
                  onPick(teams[0].abbr);
                  setOpen(false);
                  setQuery("");
                }
              }}
              className="h-9 w-full rounded border border-border bg-background-page pl-8 pr-8 text-xs text-text-primary outline-none focus:border-border-focus"
            />
            {query && (
              <button
                type="button"
                aria-label={tr ? "Aramayı temizle" : "Clear search"}
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer p-1 text-text-secondary hover:text-text-primary"
              >
                <X size={14} strokeWidth={1.5} aria-hidden="true" />
              </button>
            )}
          </div>
          <ul className="mt-2 max-h-64 divide-y divide-border-light overflow-y-auto">
            {teams.map((t) => (
              <li key={t.abbr}>
                <button
                  type="button"
                  onClick={() => {
                    onPick(t.abbr);
                    setOpen(false);
                    setQuery("");
                  }}
                  className="flex w-full cursor-pointer items-center justify-between gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm text-text-primary transition-colors hover:bg-background-tertiary"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <TeamLogo abbr={t.abbr} name={t.name} size={22} className="shrink-0" />
                    <span className="truncate font-medium">{t.name}</span>
                  </span>
                  <span className="shrink-0 text-xs font-medium text-text-secondary">{t.abbr}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
