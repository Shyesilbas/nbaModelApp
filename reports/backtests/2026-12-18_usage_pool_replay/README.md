# PLAYER usage pool: hand over only the recent share of an absence (2026-12-18)

Question: when a player is OUT, `redistribute_usage_and_minutes` gives teammates 70% of his points and 60% of his rebounds and assists. Is that right? If he has been out for weeks, teammates' EMA-10 already contains the usage he left behind, so handing over his full line counts it twice.

## Method

- `code/replay.py` replays the live `/predict/game_full` player path on 2025-26, with the holdout models in `models/experimental/holdout_eval/` (fit without 2025-26). It covers 337 regular-season games on 45 dates and 6,987 rows of players who played.
- The injury report is replaced by what actually happened:
  - Everyone who appeared for the team earlier in the season and did not play is OUT.
  - A player returning after missing the previous game is ACTIVE.
  - Healthy scratches are therefore OUT too, which a real report would not say.
- Inside one call the pool runs three ways on the same roster, and each result is reconciled to the same SCORE team total:
  - **served** is the old rule, which hands over the full line.
  - **no_pool** hands over nothing.
  - **presence** multiplies the handed-over line by the share of the team's last 10 games the OUT player played.
- `code/compare.py` produces `results.md` and `results.json`. CIs come from a date-block bootstrap; a negative value means better than served.

The locked 2026-27 season was not used.

## Result (players who played)

| Stat | served | no_pool | presence | EMA-10 | no_pool - served | presence - served |
|---|---:|---:|---:|---:|---|---|
| PTS | 4.649 | 4.709 | 4.640 | 4.715 | +0.061 [+0.008, +0.135] | -0.009 [-0.019, +0.001] |
| REB | 1.991 | 1.972 | 1.963 | 1.959 | -0.019 [-0.044, +0.006] | -0.028 [-0.041, -0.015] |
| AST | 1.363 | 1.361 | 1.353 | 1.384 | -0.002 [-0.012, +0.009] | -0.009 [-0.013, -0.006] |

Team points summed before reconciliation, minus actual: served `+11.3`, no_pool `-11.4`, presence `-0.8`.

## Reading

- The pool itself is needed. Without it, PTS MAE is 0.061 worse, because players who play next to an absence do score above their EMA-10.
- The full-line rule hands over too much: before reconciliation it lands 11 points per team above the real score. The presence rule is nearly unbiased and better on all three stats, significantly so on REB and AST.
- One gap remains in the served chain: on rows of players who played, the raw model (`model` column in `results.md`) scores better than the served line. The gap comes from the rotation cut, which gives about 8% of the players who end up playing a 0, and from reconciliation trims. Both are expected-value choices that pay off on players who sit, so a played-only replay cannot judge them. They were left unchanged. A follow-up over every listed player confirmed that the cut is right (`reports/backtests/2026-12-18_rotation_cut_replay/README.md`).

## Decision

**Adopted (serving only, no retrain).**
- `recent_presence` in `src/features/roster_absence.py` computes the share.
- `get_player_predictions` writes it as `PRESENCE_10`.
- `_lost_production` in `src/api/services/usage_redistribution.py` weights each player's handed-over line by it.
- When the team has no recent game (season opener, a break over 21 days), the full line is kept as before.

A 2-date rerun of the replay after the change reproduces the presence column exactly, with a maximum difference of 0.0. Since that rerun the replay's `served` variant equals `presence`, so the variants are meaningful only against the pre-change code (commit `1618361`).

Rerun:

```bash
NBA_MODEL_DIR=models/experimental/holdout_eval PYTHONPATH=. python3 reports/backtests/2026-12-18_usage_pool_replay/code/replay.py data/experimental/usage_pool_replay_2025_26.parquet 45
PYTHONPATH=. python3 reports/backtests/2026-12-18_usage_pool_replay/code/compare.py data/experimental/usage_pool_replay_2025_26.parquet
```
