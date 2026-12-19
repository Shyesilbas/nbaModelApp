import type { PlayerBoxScore, TeamBoxScore } from "./types";
import { fmtInt, fmtPair } from "./utils";
import { useLanguage } from "../../context/useLanguage";
import { Card } from "../common";

interface Row {
  key: string;
  label: string;
  away: string;
  home: string;
  /** What decides the better side (a share, a count); null hides the bar. */
  aNum: number | null;
  hNum: number | null;
  higherIsBetter: boolean;
}

const pct = (v: number | null | undefined) => (v == null ? null : Number(v) <= 1 ? Number(v) * 100 : Number(v));
const sum = (players: PlayerBoxScore[], key: "STL" | "BLK") =>
  players.length > 0 ? players.reduce((s, p) => s + (p[key] ?? 0), 0) : null;

/**
 * Both teams' box score totals in one table: shooting (made / attempted and percentage) on the left,
 * counting stats on the right (stacked on phones). Each row shows the two values with a thin split bar;
 * the better side is in the primary text color.
 */
export function TeamStatsTable({
  away,
  home,
  awayPlayers = [],
  homePlayers = [],
}: {
  away: TeamBoxScore | null;
  home: TeamBoxScore | null;
  awayPlayers?: PlayerBoxScore[];
  homePlayers?: PlayerBoxScore[];
}) {
  const { language } = useLanguage();
  const tr = language === "tr";

  if (!away || !home) {
    return (
      <Card className="text-xs text-text-secondary">
        {tr ? "Takım istatistikleri bu maç için bulunamadı." : "Team stats are not available for this game."}
      </Card>
    );
  }

  const shot = (key: string, label: string, am?: number | null, aa?: number | null, ap?: number | null,
                hm?: number | null, ha?: number | null, hp?: number | null): Row => {
    const a = pct(ap);
    const h = pct(hp);
    const fmt = (m?: number | null, att?: number | null, p?: number | null) =>
      `${fmtPair(m, att)}${p != null ? ` · ${p.toFixed(1)}%` : ""}`;
    return { key, label, away: fmt(am, aa, a), home: fmt(hm, ha, h), aNum: a, hNum: h, higherIsBetter: true };
  };
  const count = (key: string, label: string, a: number | null, h: number | null, higherIsBetter = true): Row => ({
    key, label, away: fmtInt(a), home: fmtInt(h), aNum: a, hNum: h, higherIsBetter,
  });

  const shooting: Row[] = [
    shot("fg", tr ? "Saha içi" : "Field goals", away.FGM, away.FGA, away.FG_PCT, home.FGM, home.FGA, home.FG_PCT),
    shot("3pt", tr ? "Üçlük" : "Threes", away.FG3M, away.FG3A, away.FG3_PCT, home.FG3M, home.FG3A, home.FG3_PCT),
    shot("ft", tr ? "Serbest atış" : "Free throws", away.FTM, away.FTA, away.FT_PCT, home.FTM, home.FTA, home.FT_PCT),
  ];
  const counting: Row[] = [
    count("reb", tr ? "Ribaund" : "Rebounds", away.REB, home.REB),
    count("ast", tr ? "Asist" : "Assists", away.AST, home.AST),
    count("stl", tr ? "Top çalma" : "Steals", away.STL ?? sum(awayPlayers, "STL"), home.STL ?? sum(homePlayers, "STL")),
    count("blk", tr ? "Blok" : "Blocks", away.BLK ?? sum(awayPlayers, "BLK"), home.BLK ?? sum(homePlayers, "BLK")),
    count("tov", tr ? "Top kaybı" : "Turnovers", away.TOV, home.TOV, false),
  ].filter((r) => r.aNum != null || r.hNum != null);

  const renderRow = (row: Row) => {
    const a = row.aNum ?? 0;
    const h = row.hNum ?? 0;
    const tied = a === h;
    const awayBetter = !tied && (row.higherIsBetter ? a > h : a < h);
    const homeBetter = !tied && !awayBetter;
    const share = a + h > 0 ? (a / (a + h)) * 100 : 50;
    const tone = (better: boolean) => (better ? "font-semibold text-text-primary" : "text-text-tertiary");
    return (
      <div key={row.key} className="py-2">
        <div className="grid grid-cols-3 items-baseline gap-3 text-xs tabular-nums">
          <span className={tone(awayBetter)}>{row.away}</span>
          <span className="text-center text-text-muted">{row.label}</span>
          <span className={`text-right ${tone(homeBetter)}`}>{row.home}</span>
        </div>
        <div className="mt-1.5 flex h-1 gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
          <div className={`h-full ${awayBetter ? "bg-accent-blue" : "bg-border"}`} style={{ width: `${share}%` }} />
          <div className={`h-full flex-1 ${homeBetter ? "bg-accent-blue" : "bg-border"}`} />
        </div>
      </div>
    );
  };

  return (
    <Card>
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold text-text-primary">{tr ? "Takım istatistikleri" : "Team stats"}</h3>
        <span className="text-xs font-medium text-text-muted">
          {away.TEAM_ABBREVIATION} · {home.TEAM_ABBREVIATION}
        </span>
      </div>
      <div className="grid gap-x-10 lg:grid-cols-2">
        <div className="divide-y divide-border-light">{shooting.map(renderRow)}</div>
        <div className="divide-y divide-border-light">{counting.map(renderRow)}</div>
      </div>
    </Card>
  );
}
