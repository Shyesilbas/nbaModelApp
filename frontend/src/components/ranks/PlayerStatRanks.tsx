import { useEffect, useMemo, useState } from "react";
import PlayerPhoto from "../PlayerPhoto";
import { InlineError, Skeleton } from "../common";
import { loadPlayerRanks, type PlayerRankKey, type PlayerRanks } from "../../lib/leagueRanks";
import { PLAYER_ALL as ALL, PLAYER_BASIC as BASIC, PLAYER_SHOOTING as SHOOTING, fmtPlayerStat as fmt, type PlayerStatDef as StatDef } from "./statDefs";
import { useLanguage } from "../../context/useLanguage";
import { StatRankGrid, type StatRankGroup } from "./StatRankGrid";
import { RankingModal, type RankingEntry } from "./RankingModal";

interface PlayerStatRanksProps {
  season: string;
  playerId: number;
  onSelectPlayer: (playerId: number) => void;
}

/** Player per-game stats with league ranks; a stat opens the league player ranking. */
export function PlayerStatRanks({ season, playerId, onSelectPlayer }: PlayerStatRanksProps) {
  const { language } = useLanguage();
  const tr = language === "tr";
  const [result, setResult] = useState<{ key: string; data?: PlayerRanks; error?: string } | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [openStat, setOpenStat] = useState<PlayerRankKey | null>(null);
  const requestKey = `${season}:${reloadKey}`;

  useEffect(() => {
    let cancelled = false;
    loadPlayerRanks(season)
      .then((data) => !cancelled && setResult({ key: requestKey, data }))
      .catch((e: Error) => !cancelled && setResult({ key: requestKey, error: e.message }));
    return () => {
      cancelled = true;
    };
  }, [season, requestKey]);

  const current = result?.key === requestKey ? result : null;
  const data = current?.data;
  const row = data?.players.find((p) => p.id === playerId) ?? null;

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
      { key: "basics", items: items(BASIC) },
      { key: "shooting", items: items(SHOOTING) },
    ];
  }, [row, tr]);

  const openDef = ALL.find((d) => d.key === openStat) ?? null;
  const toEntry = useMemo(
    () => (p: NonNullable<typeof row>, def: StatDef): RankingEntry => ({
      id: String(p.id),
      name: p.name,
      sub: `${p.team} · ${p.values.G} ${tr ? "maç" : "games"}`,
      avatar: <PlayerPhoto playerId={p.id} name={p.name} size={28} className="rounded-full border border-border" />,
      value: fmt(def, p.values[def.key]),
      rank: p.ranks[def.key],
    }),
    [tr]
  );
  const entries: RankingEntry[] = useMemo(() => {
    if (!data || !openDef) return [];
    return data.players
      .filter((p) => p.ranks[openDef.key] != null)
      .sort((a, b) => (a.ranks[openDef.key] ?? 0) - (b.ranks[openDef.key] ?? 0) || a.name.localeCompare(b.name))
      .map((p) => toEntry(p, openDef));
  }, [data, openDef, toEntry]);

  const q = data?.qualifier;
  // One plain line instead of the full qualifier rules; the rules stay in the hover title.
  const qualifierText = tr
    ? "Mavi sayı ligdeki sırası; tam sıralama için dokun. Yeterli maçı olmayanda \"—\" görünür."
    : "Blue number is the league rank; tap for the full table. \"—\" means not enough games yet."
  const qualifierRules = q
    ? tr
      ? `Sıra için en az ${q.min_games} maç; yüzdelerde ayrıca en az ${q.min_made.FG_PCT} isabetli şut, ${q.min_made.FG3_PCT} üçlük, ${q.min_made.FT_PCT} serbest atış.`
      : `Ranks need ${q.min_games} games; percentages also need ${q.min_made.FG_PCT} made field goals, ${q.min_made.FG3_PCT} threes, ${q.min_made.FT_PCT} free throws.`
    : undefined;


  if (current?.error) {
    return (
      <InlineError
        size="compact"
        title={tr ? "Sıralamalar yüklenemedi" : "Rankings failed to load"}
        message={current.error}
        onRetry={() => setReloadKey((n) => n + 1)}
      />
    );
  }

  if (!current) {
    return (
      <section aria-busy="true" aria-label={tr ? "İstatistikler yükleniyor" : "Loading stats"}>
        <div className="space-y-4">
          {[0, 1].map((g) => (
            <div key={g} className="grid grid-cols-4 gap-3 sm:grid-cols-7">
              {Array.from({ length: 7 }).map((_, i) => (
                <Skeleton key={i} height={52} />
              ))}
            </div>
          ))}
        </div>
      </section>
    );
  }

  if (!row) {
    return (
      <section>
        <p className="py-2 text-sm text-text-secondary">
          {tr ? `Oyuncunun ${season} sezonunda süre aldığı maç yok.` : `The player has no minutes in ${season}.`}
        </p>
      </section>
    );
  }

  return (
    <section aria-label={tr ? `${season} maç başı istatistikler ve lig sırası` : `${season} per-game stats and league rank`}>
      <StatRankGrid groups={groups} columns="grid-cols-4 sm:grid-cols-7" onSelect={(k) => setOpenStat(k as PlayerRankKey)} />
      <p className="mt-3 border-t border-border-light pt-3 text-xs text-text-muted" title={qualifierRules}>
        {qualifierText}
      </p>
      <RankingModal
        isOpen={openDef != null}
        onClose={() => setOpenStat(null)}
        title={openDef ? openDef.long[tr ? 0 : 1] : ""}
        description={
          openDef
            ? `${season}${
                openDef.key === "G"
                  ? ""
                  : tr
                    ? ` · ${entries.length} oyuncu barajı geçti`
                    : ` · ${entries.length} players qualify`
              }`
            : ""
        }
        entries={entries}
        highlight={openDef ? toEntry(row, openDef) : null}
        onSelect={(id) => {
          setOpenStat(null);
          onSelectPlayer(Number(id));
        }}
      />
    </section>
  );
}
