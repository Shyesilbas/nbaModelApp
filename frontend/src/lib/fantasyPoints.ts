/**
 * Standard ESPN fantasy points, matching the daily draft and server settlement (`scripts/ops/settle_supabase.py`):
 * PTS + 2*FGM - FGA + FG3M + FTM - FTA + REB + 2*AST + 4*STL + 4*BLK - 2*TOV.
 */

export interface FantasyStatInputs {
  pts?: number | null;
  fgm?: number | null;
  fga?: number | null;
  fg3m?: number | null;
  ftm?: number | null;
  fta?: number | null;
  reb?: number | null;
  ast?: number | null;
  stl?: number | null;
  blk?: number | null;
  tov?: number | null;
}

export interface UppercaseBoxStats {
  PTS?: number | null;
  FGM?: number | null;
  FGA?: number | null;
  FG3M?: number | null;
  FTM?: number | null;
  FTA?: number | null;
  REB?: number | null;
  AST?: number | null;
  STL?: number | null;
  BLK?: number | null;
  TOV?: number | null;
}

const n = (v: number | null | undefined): number => (v != null && Number.isFinite(v) ? v : 0);

/** Compute ESPN fantasy points from numeric box-score counts. */
export function calcFantasyPoints(s: FantasyStatInputs): number {
  return (
    n(s.pts) +
    2 * n(s.fgm) -
    n(s.fga) +
    n(s.fg3m) +
    n(s.ftm) -
    n(s.fta) +
    n(s.reb) +
    2 * n(s.ast) +
    4 * n(s.stl) +
    4 * n(s.blk) -
    2 * n(s.tov)
  );
}

/** Compute ESPN fantasy points from uppercase box-score fields, or null when no stats are present. */
export function boxFantasyPoints(s: UppercaseBoxStats): number | null {
  if (s.PTS == null && s.REB == null && s.AST == null && s.FGM == null && s.FGA == null) {
    return null;
  }
  return calcFantasyPoints({
    pts: s.PTS,
    fgm: s.FGM,
    fga: s.FGA,
    fg3m: s.FG3M,
    ftm: s.FTM,
    fta: s.FTA,
    reb: s.REB,
    ast: s.AST,
    stl: s.STL,
    blk: s.BLK,
    tov: s.TOV,
  });
}

const madeAtt = (v: string | undefined): [number, number] => {
  const [m, a] = String(v ?? "0-0").split("-");
  const made = Number(m);
  const att = Number(a);
  return [Number.isFinite(made) ? made : 0, Number.isFinite(att) ? att : 0];
};

const count = (v: string | undefined) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

/** ESPN fantasy points from one ESPN box score line ("FG": "7-15", ...); null when the player has no line. */
export function espnLineFantasyPoints(stats: Record<string, string> | null): number | null {
  if (!stats) return null;
  const [fgm, fga] = madeAtt(stats.FG);
  const [fg3m] = madeAtt(stats["3PT"]);
  const [ftm, fta] = madeAtt(stats.FT);
  return calcFantasyPoints({
    pts: count(stats.PTS),
    fgm,
    fga,
    fg3m,
    ftm,
    fta,
    reb: count(stats.REB),
    ast: count(stats.AST),
    stl: count(stats.STL),
    blk: count(stats.BLK),
    tov: count(stats.TO),
  });
}
