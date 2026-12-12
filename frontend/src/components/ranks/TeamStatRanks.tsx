import { useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import TeamLogo from "../TeamLogo";
import { Card, EmptyState, InlineError, Skeleton } from "../common";
import { TEAM_NAME_BY_ABBR } from "../../lib/nbaTeams";
import type { TeamRankKey } from "../../lib/leagueRanks";
import { TEAM_ALL as ALL, TEAM_DEFENSE as DEFENSE, TEAM_OFFENSE as OFFENSE, fmtTeamStat as fmt, type TeamStatDef as StatDef } from "./statDefs";
import { useLanguage } from "../../context/useLanguage";
import { StatRankGrid, type StatRankGroup } from "./StatRankGrid";
import { RankingModal, type RankingEntry } from "./RankingModal";
import { useTeamRanks } from "./useTeamRanks";

interface TeamStatRanksProps {
  season: string;
  team: string;
  onSelectTeam: (team: string) => void;
}

/** Team season stats with league ranks (offense and defense); a stat opens the league table. */
export function TeamStatRanks({ season, team, onSelectTeam }: TeamStatRanksProps) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const [openStat, setOpenStat] = useState<TeamRankKey | null>(null);
  const ranks = useTeamRanks(season);
  const { data } = ranks;
  const row = data?.teams.find((t) => t.team === team) ?? null;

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
      { key: "offense", title: tr ? "Hücum" : "Offense", items: items(OFFENSE) },
      { key: "defense", title: tr ? "Savunma" : "Defense", items: items(DEFENSE) },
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
        {tr ? " · maç başı · mavi sayı ligdeki sırası, tam sıralama için dokun" : " · per game · blue number is the league rank, tap for the full table"}
      </p>
    </div>
  );

  if (ranks.error) {
    return (
      <InlineError
        bordered
        size="compact"
        title={tr ? "Sıralamalar yüklenemedi" : "Rankings failed to load"}
        message={ranks.error}
        onRetry={ranks.retry}
      />
    );
  }

  if (ranks.loading) {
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
            ? `Bu takımın ${season} sezonunda oynanmış maçı yok.`
            : `This team has no games in ${season} yet.`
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
        description={openDef ? season : ""}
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
