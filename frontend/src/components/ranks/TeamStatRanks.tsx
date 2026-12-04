import { useEffect, useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import TeamLogo from "../TeamLogo";
import { Card, EmptyState, InlineError, Skeleton } from "../common";
import { fmtPct } from "../player/format";
import { TEAM_NAME_BY_ABBR } from "../../lib/nbaTeams";
import { loadTeamRanks, type TeamRankKey, type TeamRanks } from "../../lib/leagueRanks";
import { useLanguage } from "../../context/useLanguage";
import { StatRankGrid, type StatRankGroup } from "./StatRankGrid";
import { RankingModal, type RankingEntry } from "./RankingModal";

interface StatDef {
  key: TeamRankKey;
  short: [string, string]; // [tr, en]
  long: [string, string];
  pct?: boolean;
}

const OFFENSE: StatDef[] = [
  { key: "PTS", short: ["Sayı", "PPG"], long: ["Maç başı sayı", "Points per game"] },
  { key: "FG_PCT", short: ["FG%", "FG%"], long: ["Saha içi isabet", "Field goal %"], pct: true },
  { key: "FG3_PCT", short: ["3P%", "3P%"], long: ["Üçlük isabeti", "Three-point %"], pct: true },
  { key: "FT_PCT", short: ["FT%", "FT%"], long: ["Serbest atış isabeti", "Free throw %"], pct: true },
  { key: "AST", short: ["Asist", "AST"], long: ["Maç başı asist", "Assists per game"] },
  { key: "TOV", short: ["Top kaybı", "TO"], long: ["Maç başı top kaybı", "Turnovers per game"] },
];

const DEFENSE: StatDef[] = [
  { key: "OPP_PTS", short: ["Yenen sayı", "OPPG"], long: ["Maç başı yenen sayı", "Opponent points per game"] },
  { key: "OPP_FG_PCT", short: ["Rakip FG%", "OFG%"], long: ["Rakibin saha içi isabeti", "Opponent field goal %"], pct: true },
  { key: "OPP_FG3_PCT", short: ["Rakip 3P%", "O3P%"], long: ["Rakibin üçlük isabeti", "Opponent three-point %"], pct: true },
  { key: "BLK", short: ["Blok", "BLK"], long: ["Maç başı blok", "Blocks per game"] },
  { key: "STL", short: ["Top çalma", "STL"], long: ["Maç başı top çalma", "Steals per game"] },
  { key: "REB", short: ["Ribaund", "REB"], long: ["Maç başı ribaund", "Rebounds per game"] },
];

const ALL = [...OFFENSE, ...DEFENSE];

const fmt = (def: StatDef, v: number | null | undefined) =>
  v == null ? "—" : def.pct ? fmtPct(v) : v.toFixed(1);

interface TeamStatRanksProps {
  season: string;
  team: string;
  onSelectTeam: (team: string) => void;
}

/** Team season stats with league ranks (offense and defense); a stat opens the league table. */
export function TeamStatRanks({ season, team, onSelectTeam }: TeamStatRanksProps) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const [result, setResult] = useState<{ key: string; data?: TeamRanks; error?: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [openStat, setOpenStat] = useState<TeamRankKey | null>(null);
  const requestKey = `${season}:${reloadKey}`;

  useEffect(() => {
    let cancelled = false;
    loadTeamRanks(season)
      .then((data) => !cancelled && setResult({ key: requestKey, data }))
      .catch((e: Error) => !cancelled && setResult({ key: requestKey, error: e.message }));
    return () => {
      cancelled = true;
    };
  }, [season, requestKey]);

  const current = result?.key === requestKey ? result : null;
  const data = current?.data;
  const row = data?.teams.find((t) => t.team === team) ?? null;
  const lowerBetter = useMemo(() => new Set(data?.lower_is_better ?? []), [data]);

  const groups: StatRankGroup[] = useMemo(() => {
    const items = (defs: StatDef[]) =>
      defs.map((d) => ({
        key: d.key,
        label: d.short[tr ? 0 : 1],
        longLabel: d.long[tr ? 0 : 1],
        value: fmt(d, row?.values[d.key]),
        rank: row?.ranks[d.key] ?? null,
      }));
    return [
      { title: tr ? "Hücum" : "Offense", items: items(OFFENSE) },
      { title: tr ? "Savunma" : "Defense", items: items(DEFENSE) },
    ];
  }, [row, tr]);

  const openDef = ALL.find((d) => d.key === openStat) ?? null;
  const entries: RankingEntry[] = useMemo(() => {
    if (!data || !openDef) return [];
    return data.teams
      .filter((t) => t.ranks[openDef.key] != null)
      .sort((a, b) => (a.ranks[openDef.key] ?? 0) - (b.ranks[openDef.key] ?? 0))
      .map((t) => {
        const name = TEAM_NAME_BY_ABBR[t.team as keyof typeof TEAM_NAME_BY_ABBR] || t.name;
        return {
          id: t.team,
          name,
          sub: `${t.g} ${tr ? "maç" : "games"}`,
          avatar: <TeamLogo abbr={t.team} name={name} size={24} />,
          value: fmt(openDef, t.values[openDef.key]),
          rank: t.ranks[openDef.key],
        };
      });
  }, [data, openDef, tr]);

  const header = (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-sm font-semibold text-text-primary">{tr ? "Sezon istatistikleri" : "Season stats"}</h2>
      <p className="text-xs text-text-muted">
        <span className="tabular-nums">{season}</span>
        {tr ? " normal sezon · lig sırası, dokunarak tüm sıralamayı açın" : " regular season · league rank, tap for the full table"}
      </p>
    </div>
  );

  if (current?.error) {
    return (
      <InlineError
        bordered
        size="compact"
        title={tr ? "Sıralamalar yüklenemedi" : "Rankings failed to load"}
        message={current.error}
        onRetry={() => setReloadKey((n) => n + 1)}
      />
    );
  }

  if (!current) {
    return (
      <Card padding="md" aria-busy="true">
        {header}
        <div className="space-y-4">
          {[0, 1].map((g) => (
            <div key={g} className="grid grid-cols-3 gap-3 sm:grid-cols-6">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} height={52} />
              ))}
            </div>
          ))}
        </div>
      </Card>
    );
  }

  if (!row) {
    return (
      <EmptyState
        compact
        icon={<BarChart3 size={24} strokeWidth={1.5} />}
        title={tr ? "Henüz sıralama yok" : "No rankings yet"}
        description={
          tr
            ? `${season} normal sezonunda bu takımın oynanmış maçı yok.`
            : `This team has no regular-season games in ${season} yet.`
        }
      />
    );
  }

  return (
    <Card padding="md">
      {header}
      <StatRankGrid groups={groups} columns="grid-cols-3 sm:grid-cols-6" onSelect={(k) => setOpenStat(k as TeamRankKey)} />
      <RankingModal
        isOpen={openDef != null}
        onClose={() => setOpenStat(null)}
        title={openDef ? openDef.long[tr ? 0 : 1] : ""}
        description={
          openDef
            ? `${season} ${tr ? "normal sezon" : "regular season"} · ${
                lowerBetter.has(openDef.key)
                  ? tr ? "düşük olan önde" : "lower is better"
                  : tr ? "yüksek olan önde" : "higher is better"
              }`
            : ""
        }
        entries={entries}
        highlight={entries.find((e) => e.id === team) ?? null}
        onSelect={(id) => {
          setOpenStat(null);
          onSelectTeam(id);
        }}
      />
    </Card>
  );
}
