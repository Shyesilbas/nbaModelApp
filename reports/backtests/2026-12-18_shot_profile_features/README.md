# Shot-profile features for PLAYER (shot location, quarter, shot quality)

Question: shot location and quarter data now exist. Can they add signal to PLAYER PTS/REB/AST beyond the EMA-10 form features?

Data: every field goal attempt for 2020-21..2025-26, regular season and playoffs. Source is stats.nba.com `ShotChartDetail`, one call per team, season and season type (`code/fetch_shots.py`, saved to `data/experimental/shots/`, 1.37M shots, every game). The locked 2026-27 season was not fetched or used.

Features (`code/shot_profile_exp.py`) are pre-game, using only earlier games of the same player (`shift(1)` before an EMA-10). They are added to the 24 production features (carry-forward rotation, as shipped in `v17`):

| Group | Features | Idea |
|---|---|---|
| A luck | `XPTS_EMA_10`, `LUCK_EMA_10` | Expected FG points per game from zone and distance (league make rate of the previous season), and actual minus expected. Hot or cold shooting should regress. |
| B blowout | `Q4_FGA_SHARE_EMA_10`, `EXP_ABS_MARGIN`, `BLOWOUT_EXPOSURE` | Share of attempts taken in the 4th quarter, times the pre-game expected margin (Elo diff with home court, divided by 28). Players who score late lose those minutes in lopsided games. |
| C shot map | `RIM_SHARE_EMA_10`, `THREE_SHARE_EMA_10`, `MID_SHARE_EMA_10` | Restricted-area, three-point and mid-range share of attempts. |

Walk-forward over 5 folds: each fold trains on all earlier seasons and tests on the next, covering 2021-22..2025-26 (140,378 rows). Model settings are the production LightGBM ones. The production column reproduces the published `v17` walk-forward (PTS `4.531`, REB `1.885`, AST `1.289`). The CI is a date-block bootstrap (`paired_block_bootstrap`). Gain is the production MAE minus the variant MAE, so positive means the variant is better.

| Target | Production MAE | Best variant | Gain | 95% CI | Seasons better |
|---|---:|---|---:|---|---:|
| PTS | 4.5312 | ALL | +0.0040 | [+0.0013, +0.0068] | 3/5 |
| PTS | | B blowout | +0.0035 | [+0.0018, +0.0052] | 4/5 |
| REB | 1.8849 | ALL | +0.0027 | [+0.0016, +0.0037] | 5/5 |
| AST | 1.2893 | ALL | +0.0010 | [+0.0004, +0.0017] | 5/5 |

The full table, with every group, is in `results.md`, and the per-fold numbers are in `results.json`.

## Reading

- The gains are real but tiny, at most 0.09% of MAE. The best single group for PTS is B, the 4th-quarter share times the expected margin, at +0.0035. Shot-quality luck (A) adds +0.0011 for PTS, with a CI that crosses zero, so EMA-10 already absorbs most of the shooting regression. The shot map (C) helps REB and AST by about 0.001-0.002.
- All gains are below the project's 0.01 MAE adoption bar, and serving them live would need a new daily shot feed into the cloud pipeline. The earlier box-score opportunity test (`reports/backtests/2026-10-23_opportunity_features/`) landed in the same range.
- Conclusion: the remaining error is per-game noise (a player's single-game points vary about +/-6 from their EMA-10), not missing shot-profile context.

**Verdict: no gain, not adopted.** Production is unchanged.

Rerun:

```bash
PYTHONPATH=. python3 reports/backtests/2026-12-18_shot_profile_features/code/fetch_shots.py
PYTHONPATH=. python3 reports/backtests/2026-12-18_shot_profile_features/code/shot_profile_exp.py
```
