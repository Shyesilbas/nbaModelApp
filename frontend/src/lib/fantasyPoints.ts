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
