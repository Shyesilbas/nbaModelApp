# PLAYER rotation cut: who gets a line of 0 (2026-12-18)

Question: `redistribute_usage_and_minutes` gives minutes to a team's top 10 players by EMA-10 minutes, plus anyone averaging 12+ minutes, up to 13 players. Everyone else gets 0. On a played-only replay (`reports/backtests/2026-12-18_usage_pool_replay/`) the served line lost to the raw model, because about 8% of the players who played had been cut to 0. Is the cut too tight?

## Method

- `code/replay.py` replays the live `/predict/game_full` player path on 2025-26 with the holdout models in `models/experimental/holdout_eval/` (fit without 2025-26).
- The injury report is approximated by what a real one lists:
  - A rotation player (15+ minutes over his last 10 games) who did not play is OUT.
  - A player returning after missing the previous game is ACTIVE.
  - Bench players who sat are not listed, so the cut has to pick which of them play, as it does live.
- The cut runs with four settings on the same roster. Each result is reconciled to the same SCORE team total.

| Setting | Core | Extra floor | Max |
|---|---:|---:|---:|
| served | 10 | 12 min | 13 |
| narrow | 9 | 15 min | 11 |
| wide | 11 | 8 min | 14 |
| no_cut | everyone | | |

- The run was planned for 322 games on 40 dates. It stopped at 275 games because the machine went to sleep, which still leaves 8,867 listed rows that were not reported OUT. 63% of them played.
- `code/compare.py` scores every listed player who was not reported OUT, with 0 for a player who sat (`results.md`, `results.json`).
- CIs come from a date-block bootstrap. A negative value means better than served.

The locked 2026-27 season was not used.

## Result

| Rows | Stat | served | narrow - served | wide - served | no_cut - served |
|---|---|---:|---|---|---|
| all listed | PTS | 4.013 | -0.003 [-0.035, +0.028] | +0.086 [+0.073, +0.100] | +0.245 [+0.225, +0.267] |
| all listed | REB | 1.656 | +0.011 [-0.004, +0.026] | +0.043 [+0.034, +0.051] | +0.126 [+0.115, +0.139] |
| all listed | AST | 1.112 | -0.000 [-0.009, +0.008] | +0.013 [+0.009, +0.016] | +0.030 [+0.025, +0.036] |
| played only | PTS | 4.638 | +0.129 | -0.033 | -0.018 |

By EMA-10 minutes, served setting:

| Minutes | Played | Cut to 0 | Of those cut, played | served PTS MAE | no_cut PTS MAE |
|---|---:|---:|---:|---:|---:|
| under 8 | 22% | 88% | 12% | 0.57 | 1.40 |
| 8-12 | 39% | 79% | 31% | 1.66 | 2.42 |
| 12-16 | 63% | 14% | 33% | 3.36 | 3.40 |
| 16-20 | 76% | 7% | 42% | 4.00 | 3.98 |
| 20+ | 84% | 1% | 44% | 6.16 | 6.14 |

## Reading

- Over every listed player, the served cut is best or tied. Widening it costs 0.086 PTS and removing it costs 0.245 PTS. Narrowing it ties.
- On players who played, wider cuts look better. That is a selection effect: only 22% of players averaging under 8 minutes play, so a 0 for them is the right call most nights. The played-only gap in the usage-pool report is explained by this and needs no fix.
- Between 12 and 20 minutes the cut rarely triggers, and served and no_cut are equal there.

## Decision

**No change.** The rotation settings in `src/api/services/usage_redistribution.py` stay as they are.

Rerun:

```bash
NBA_MODEL_DIR=models/experimental/holdout_eval PYTHONPATH=. python3 reports/backtests/2026-12-18_rotation_cut_replay/code/replay.py data/experimental/rotation_cut_replay_2025_26.parquet 40
PYTHONPATH=. python3 reports/backtests/2026-12-18_rotation_cut_replay/code/compare.py data/experimental/rotation_cut_replay_2025_26.parquet
```
