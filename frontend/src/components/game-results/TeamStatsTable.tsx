import type { PlayerBoxScore, TeamBoxScore } from "./types";
import { fmtInt } from "./utils";
import { useLanguage } from "../../context/useLanguage";
import { useTheme } from "../../context/useTheme";
import { readableTeamColor } from "../../lib/nbaTeams";
import TeamLogo from "../TeamLogo";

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

/** Both teams' totals side by side, one row per number with a split bar; the better side in its team color. */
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
  const { theme } = useTheme();

  if (!away || !home) {
    return (
      <p className="text-sm text-text-secondary">
        {tr ? "Takım istatistikleri bu maç için bulunamadı." : "Team stats are not available for this game."}
      </p>
    );
  }

  const shot = (key: string, label: string, am?: number | null, aa?: number | null, ap?: number | null,
                hm?: number | null, ha?: number | null, hp?: number | null): Row => {
    const a = pct(ap);
    const h = pct(hp);
    const fmt = (m?: number | null, att?: number | null, p?: number | null) =>
      [p == null ? null : tr ? `%${Math.round(p)}` : `${Math.round(p)}%`, m == null && att == null ? null : `${fmtInt(m ?? null)}/${fmtInt(att ?? null)}`]
        .filter(Boolean)
        .join("  ") || "-";
    return { key, label, away: fmt(am, aa, a), home: fmt(hm, ha, h), aNum: a, hNum: h, higherIsBetter: true };
  };
  const count = (key: string, label: string, a: number | null, h: number | null, higherIsBetter = true): Row => ({
    key, label, away: fmtInt(a), home: fmtInt(h), aNum: a, hNum: h, higherIsBetter,
  });

  const rows: Row[] = [
    shot("fg", tr ? "Şut isabeti" : "Field goals", away.FGM, away.FGA, away.FG_PCT, home.FGM, home.FGA, home.FG_PCT),
    shot("3pt", tr ? "Üçlük" : "Threes", away.FG3M, away.FG3A, away.FG3_PCT, home.FG3M, home.FG3A, home.FG3_PCT),
    shot("ft", tr ? "Serbest atış" : "Free throws", away.FTM, away.FTA, away.FT_PCT, home.FTM, home.FTA, home.FT_PCT),
    count("reb", tr ? "Ribaund" : "Rebounds", away.REB, home.REB),
    count("ast", tr ? "Asist" : "Assists", away.AST, home.AST),
    count("stl", tr ? "Top çalma" : "Steals", away.STL ?? sum(awayPlayers, "STL"), home.STL ?? sum(homePlayers, "STL")),
    count("blk", tr ? "Blok" : "Blocks", away.BLK ?? sum(awayPlayers, "BLK"), home.BLK ?? sum(homePlayers, "BLK")),
    count("tov", tr ? "Top kaybı" : "Turnovers", away.TOV, home.TOV, false),
  ].filter((r) => r.aNum != null || r.hNum != null);

  const awayAbbr = away.TEAM_ABBREVIATION;
  const homeAbbr = home.TEAM_ABBREVIATION;

  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-3">
        <TeamLogo abbr={awayAbbr} size={28} />
        <h2 className="text-lg font-semibold text-text-primary">{tr ? "Takım karşılaştırması" : "Team comparison"}</h2>
        <TeamLogo abbr={homeAbbr} size={28} />
      </div>
      {rows.map((row) => {
        const a = row.aNum ?? 0;
        const h = row.hNum ?? 0;
        const awayBetter = a !== h && (row.higherIsBetter ? a > h : a < h);
        const homeBetter = a !== h && !awayBetter;
        const share = a + h > 0 ? (a / (a + h)) * 100 : 50;
        const tone = (better: boolean) => (better ? "text-text-primary" : "text-text-secondary");
        const fill = (better: boolean, abbr: string) => (better ? { backgroundColor: readableTeamColor(abbr, theme) } : undefined);
        return (
          <div key={row.key} className="py-2.5">
            <div className="flex items-baseline justify-between gap-3 text-sm font-semibold tabular-nums">
              <span className={tone(awayBetter)}>{row.away}</span>
              <span className="text-xs font-medium text-text-secondary">{row.label}</span>
              <span className={tone(homeBetter)}>{row.home}</span>
            </div>
            <div className="mt-1.5 flex h-1.5 gap-0.5" aria-hidden="true">
              <div className="rounded-full bg-background-tertiary" style={{ width: `${share}%`, ...fill(awayBetter, awayAbbr) }} />
              <div className="flex-1 rounded-full bg-background-tertiary" style={fill(homeBetter, homeAbbr)} />
            </div>
          </div>
        );
      })}
    </section>
  );
}
