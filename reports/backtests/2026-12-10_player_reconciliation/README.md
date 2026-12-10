# PLAYER points: how to fit them to the team score (2026-12-10)

Question: the 2026-27 paper ledger (monitoring only) shows the raw player model adding up to about 130 points per team
against about 110 scored. Reconciliation brings the sum down, but players projected for 28+ minutes are still high
(+0.9 PTS for 28-34 minutes, +3.2 for 34+ on 41 rows), while bench players are slightly low. Would a different
reconciliation rule be better?

Code: `code/replay.py` replays the live `/predict/game_full` path on 2025-26 with the holdout models in
`models/experimental/holdout_eval/` (fit without 2025-26). `code/compare.py` compares the rules on that output;
numbers are in `results.json`. The locked 2026-27 season did not pick anything. Nothing shipped.

## Rules
- **served**: the excess over the team score is taken in proportion to (1 - P(plays)) x points (`src/inference/team_reconciliation.py`).
- **uniform**: every player scaled by the same factor down to the team score.
- **half way**: mean of the two.

## Result (125 games, 1,988 player rows who played, date-block bootstrap seed 42)
| Rule | MAE | Top scorer MAE | Top scorer bias | Team sum abs. error |
|---|---:|---:|---:|---:|
| served | 4.975 | 6.673 | -1.24 | 9.82 |
| uniform | 4.998 | 6.822 | -1.91 | 9.82 |
| half way | 4.984 | 6.741 | -1.58 | 9.82 |
| none | 5.120 | 6.689 | +2.01 | 26.98 |

Uniform minus served: +0.024 [+0.007, +0.044]; half way minus served: +0.009 [+0.001, +0.019]. Both worse.

Caveat: historical injury reports are not stored, so the replay guesses who sits. 92 of 331 players it listed OUT played
(14.9 PTS on average), which pushes every rule about 1.5 PTS low and makes the absolute bias and the EMA-10 comparison
(served +0.10 [+0.03, +0.18] worse) unreliable here. The comparison between rules uses the same rosters and stands.

## Decision
Keep the served rule. The 2026-27 star over-projection does not repeat in the replay (top three -1.0 there), so it is
not treated as systematic. On the site, the player detail now states the minutes behind a line, marks Questionable
and Doubtful lines as "if he plays", and shows the raw-to-served cut (these fields were dropped before reaching it).
