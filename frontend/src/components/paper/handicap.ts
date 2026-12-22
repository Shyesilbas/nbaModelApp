export type MarginGame = {
  home_team: string;
  away_team: string;
  predicted_margin?: number;
  actual_margin?: number;
};

export type Handicap = { fav: string; dog: string; line: number; favMargin: number | null; held: boolean | null };

/**
 * The model's own handicap: the side behind in the score projection gets the predicted margin's whole
 * part + 0.5 (113-111 gives the underdog +2.5). It holds when the favourite wins by less or loses.
 * Same rule as margin_tracking in src/evaluation/paper_ledger.py. `favMargin` is the real result from
 * the favourite's side, negative when it lost.
 */
export function handicapOf(g: MarginGame): Handicap | null {
  if (g.predicted_margin == null) return null;
  const homeFav = g.predicted_margin >= 0;
  const line = Math.floor(Math.abs(g.predicted_margin)) + 0.5;
  const favMargin = g.actual_margin == null ? null : homeFav ? g.actual_margin : -g.actual_margin;
  return {
    fav: homeFav ? g.home_team : g.away_team,
    dog: homeFav ? g.away_team : g.home_team,
    line,
    favMargin,
    held: favMargin == null ? null : favMargin < line,
  };
}
