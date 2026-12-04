import { useEffect, useMemo, useState } from "react";
import { BarChart3 } from "lucide-react";
import PlayerPhoto from "../PlayerPhoto";
import { Card, EmptyState, InlineError, Skeleton } from "../common";
import { fmtPct } from "../player/format";
import { loadPlayerRanks, type PlayerRankKey, type PlayerRanks } from "../../lib/leagueRanks";
import { useLanguage } from "../../context/useLanguage";
import { StatRankGrid, type StatRankGroup } from "./StatRankGrid";
import { RankingModal, type RankingEntry } from "./RankingModal";

interface StatDef {
  key: PlayerRankKey;
  short: [string, string]; // [tr, en]
  long: [string, string];
  kind?: "pct" | "int" | "signed";
}

const BASIC: StatDef[] = [
  { key: "G", short: ["Maç", "G"], long: ["Oynanan maç", "Games played"], kind: "int" },
  { key: "PTS", short: ["Sayı", "PTS"], long: ["Maç başı sayı", "Points per game"] },
  { key: "REB", short: ["Ribaund", "REB"], long: ["Maç başı ribaund", "Rebounds per game"] },
  { key: "AST", short: ["Asist", "AST"], long: ["Maç başı asist", "Assists per game"] },
  { key: "STL", short: ["Top çalma", "STL"], long: ["Maç başı top çalma", "Steals per game"] },
  { key: "BLK", short: ["Blok", "BLK"], long: ["Maç başı blok", "Blocks per game"] },
  { key: "TOV", short: ["Top kaybı", "TO"], long: ["Maç başı top kaybı", "Turnovers per game"] },
];

const SHOOTING: StatDef[] = [
  { key: "MIN", short: ["Dakika", "MIN"], long: ["Maç başı dakika", "Minutes per game"] },
  { key: "FG_PCT", short: ["FG%", "FG%"], long: ["Saha içi isabet", "Field goal %"], kind: "pct" },
  { key: "FG3_PCT", short: ["3P%", "3P%"], long: ["Üçlük isabeti", "Three-point %"], kind: "pct" },
  { key: "FG3A", short: ["3PA", "3PA"], long: ["Maç başı üçlük denemesi", "Three-point attempts per game"] },
  { key: "FT_PCT", short: ["FT%", "FT%"], long: ["Serbest atış isabeti", "Free throw %"], kind: "pct" },
  { key: "FTA", short: ["FTA", "FTA"], long: ["Maç başı serbest atış", "Free throw attempts per game"] },
  { key: "PLUS_MINUS", short: ["+/-", "+/-"], long: ["Maç başı artı/eksi", "Plus/minus per game"], kind: "signed" },
];

const ALL = [...BASIC, ...SHOOTING];

function fmt(def: StatDef, v: number | null | undefined): string {
  if (v == null) return "—";
  if (def.kind === "pct") return fmtPct(v);
  if (def.kind === "int") return String(v);
  if (def.kind === "signed") return `${v > 0 ? "+" : ""}${v.toFixed(1)}`;
  return v.toFixed(1);
}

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
      { title: tr ? "Temel" : "Basics", items: items(BASIC) },
      { title: tr ? "Dakika ve şut" : "Minutes and shooting", items: items(SHOOTING) },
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
  const qualifierText = q
    ? tr
      ? `Değerler profil kartıyla aynı sezon ortalamaları (yüzdeler sezon toplamı isabet / deneme). Maç başı sıralamalar en az ${q.min_games} maç ister; yüzdeler ayrıca en az ${q.min_made.FG_PCT} isabetli şut, ${q.min_made.FG3_PCT} üçlük, ${q.min_made.FT_PCT} serbest atış (NBA lider barajı, normal sezonun oynanan kısmına oranlanmış). Barajın altında kalan istatistikte sıra yerine "—" görünür.`
      : `Values are the season averages of the profile card (percentages are season made / attempted). Per-game ranks need at least ${q.min_games} games; percentages also need ${q.min_made.FG_PCT} made field goals, ${q.min_made.FG3_PCT} threes, ${q.min_made.FT_PCT} free throws (NBA leader minimums, pro-rated to the regular season so far). Below the qualifier the rank shows "—".`
    : "";

  const header = (
    <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-sm font-semibold text-text-primary">{tr ? "Lig sırası" : "League rank"}</h2>
      <p className="text-xs text-text-muted">
        <span className="tabular-nums">{season}</span>
        {tr ? " · hazırlık maçları hariç, maç başı · dokunarak tüm sıralamayı açın" : " · all games but preseason, per game · tap for the full table"}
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
            <div key={g} className="grid grid-cols-4 gap-3 sm:grid-cols-7">
              {Array.from({ length: 7 }).map((_, i) => (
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
        title={tr ? "Bu sezon sıralama yok" : "No rankings this season"}
        description={
          tr
            ? `Oyuncunun ${season} sezonunda süre aldığı maç yok.`
            : `The player has no minutes in ${season}.`
        }
      />
    );
  }

  return (
    <Card padding="md">
      {header}
      <StatRankGrid groups={groups} columns="grid-cols-4 sm:grid-cols-7" onSelect={(k) => setOpenStat(k as PlayerRankKey)} />
      <p className="mt-3 border-t border-border-light pt-3 text-xs text-text-muted">{qualifierText}</p>
      <RankingModal
        isOpen={openDef != null}
        onClose={() => setOpenStat(null)}
        title={openDef ? openDef.long[tr ? 0 : 1] : ""}
        description={
          openDef
            ? `${season} · ${tr ? "yüksek olan önde" : "highest first"}${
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
    </Card>
  );
}
