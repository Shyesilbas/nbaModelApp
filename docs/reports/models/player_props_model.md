# PLAYER Model (PTS / REB / AST)

Projects points, rebounds, and assists for every player expected to play. This is the single doc for the PLAYER model: live numbers sit in the auto-updated blocks below.

| | |
|---|---|
| Release | `v17` (`config/production_artifacts.yaml`; carry-forward rotation promoted in `v16`, refit via manifest in `v17`) |
| Artifacts | `models/production/player_model_{pts,reb,ast}.pkl`, `player_features.pkl`, `player_metadata.json` |
| Model | One LightGBM regressor per target, L1 (median) objective, with `SimpleImputer(mean)` |
| Feature contract | `config/features/player.yaml` (explicit 24-feature list, `rotation_availability: carry_forward`) |
| Training data | `data/training/player_model_ready.csv` (`src/processing/player_dataset_builder.py`), `2020-21`..`2025-26`, 165,988 rows |
| Baseline | Player's pre-game EMA-10 average |

<!-- BEGIN GENERATED: walk-forward (scripts/walk_forward_benchmark.py; do not edit) -->
## Walk-Forward Results (`v17`)

From `reports/evaluation/multi_season_walk_forward_backtest.json` (generated 2026-12-17T11:43:21Z, commit `e9118f3`). 5 expanding-window seasons, 6,276 unseen games.

| Season | Rows | PTS MAE (EMA-10) | REB MAE (EMA-10) | AST MAE (EMA-10) |
|---|---:|---:|---:|---:|
| 2021-22 | 27,894 | 4.546 (4.627) | 1.909 (1.945) | 1.268 (1.302) |
| 2022-23 | 27,651 | 4.586 (4.689) | 1.893 (1.936) | 1.266 (1.308) |
| 2023-24 | 28,105 | 4.465 (4.572) | 1.861 (1.898) | 1.304 (1.350) |
| 2024-25 | 28,134 | 4.553 (4.662) | 1.891 (1.942) | 1.302 (1.349) |
| 2025-26 | 28,594 | 4.508 (4.610) | 1.869 (1.915) | 1.305 (1.348) |
| **Total** | **140,378** | **4.531** (4.632) | **1.885** (1.927) | **1.289** (1.332) |

Seasons better than EMA-10: PTS 5/5, REB 5/5, AST 5/5.

The three rotation features are built with the live carry-forward default in training and in this backtest, so the table above is already the live-like figure (no box-score look-ahead). Without the rotation features: PTS `4.537`, REB `1.886`, AST `1.290`.
<!-- END GENERATED: walk-forward -->

## Locked Season 2026-27 (Live Paper Trading)

<!-- BEGIN GENERATED: ledger-player (scripts/refresh_reports.py; do not edit) -->
Source: `reports/evaluation/paper_ledger_2026_27.md` (2026-12-23). Pre-tip frozen `v18` projections, 42 games, 809 projected players who played (92.1% of projected). Minutes MAE `4.95`; raw points MAE before team-score reconciliation `4.656`.
- PTS: model `4.592`, EMA-10 `4.718`; diff -0.1262, 95% CI [-0.1843, -0.0758] (model better (CI below zero)).
- REB: model `1.857`, EMA-10 `1.881`; diff -0.0238, 95% CI [-0.0437, +0.0044] (not significant (CI includes zero)).
- AST: model `1.312`, EMA-10 `1.344`; diff -0.0320, 95% CI [-0.0438, -0.0196] (model better (CI below zero)).
<!-- END GENERATED: ledger-player -->

---

## 1. How It Runs (Data to Report)

1. **Data:** `scripts/ops/cloud_morning_sync.py` pulls player game logs and the official injury PDF; `src/processing/player_dataset_builder.py` builds one row per player who played.
2. **Features:** Form and rate stats use only prior games (`shift(1)`); position flags and opponent position allowances come from `add_player_matchup_features` (`src/features/player_form.py`). Since `v16`, the three team rotation features train on the live carry-forward default (`rotation_availability: carry_forward`, `apply_player_rotation_availability` in `src/features/roster_absence.py`), and live serving layers the injury report on top (`live_roster_metrics`).
3. **Training & promotion:** `PYTHONPATH=. python3 scripts/retrain_pipeline.py` (`PlayerModelTrainer`, `src/training/player_trainer.py`). Seasons come from `config/training_manifest.yaml` (enforced even when called directly, so `2026-27` can never enter training). Inner holdout is `2024-25`; the shipped model refits on all eligible rows.
4. **Serving chain** (`get_player_predictions`, `src/api/services/player_projection.py`):
   1. Roster & status: active roster, recent games, injury report, and any user overrides.
   2. Raw projections: the three LightGBM models.
   3. Early season: during a player's first 3 games, blend up to 0.40 of last regular season's averages (`blend_early_season_projection`, `docs/early_season_transitions.md`).
   4. Minutes & usage: role-minutes model (`src/features/starter_history.py`) estimates minutes, and `redistribute_usage_and_minutes` (`src/api/services/usage_redistribution.py`) shifts missing players' share to active teammates, weighted by how many of the team's last 10 games each missing player played (`recent_presence`, `src/features/roster_absence.py`), since teammates' EMA-10 already carries the rest of a long absence.
   5. Team-score reconciliation: if raw player points sum above SCORE's team total, `team_reconciliation` (`src/inference/team_reconciliation.py`) trims the excess mostly from lower-play-probability players — never scales up.
   The game page (`/predict/game_full`), player endpoint, and paper-trading snapshots all share this one chain.
5. **Paper trading:** `scripts/paper_trading_snapshot.py` freezes reconciled and raw points, minutes, and status before tip-off; `src/evaluation/ledger_detail.py` grades active players against EMA-10.
6. **Reports:** `scripts/refresh_reports.py` updates the two auto-generated blocks above every morning; `scripts/walk_forward_benchmark.py` reruns whenever production models change.

## 2. Features (24)

| Group | Features |
|---|---|
| Form & efficiency (13) | `PTS_LAST_5`, `PTS_EMA_10`, `PTS_PER_MIN_LAST_10`, `REB_LAST_5`, `REB_EMA_10`, `REB_PER_MIN_LAST_10`, `AST_LAST_5`, `AST_EMA_10`, `AST_PER_MIN_LAST_10`, `MIN_LAST_3`, `MIN_EMA_10`, `MIN_TREND`, `USG_PCT_EMA_10` |
| Game context (3) | `IS_HOME`, `IS_PLAYOFF`, `DAYS_REST` |
| Position & matchup (5) | `IS_GUARD`, `IS_BIG`, `OPP_POS_PTS_ALLOWED_LAST_10`, `OPP_POS_REB_ALLOWED_LAST_10`, `OPP_POS_AST_ALLOWED_LAST_10` |
| Team rotation (3) | `MISSING_ROT_MINS` (missing rotation minutes share), `ROT_CONTINUITY` (active rotation share), `ACTIVE_WT_GS` (minute-weighted Game Score of active roster) |

`check_feature_matrix` flags only two near-duplicate pairs (`PTS_LAST_5`/`PTS_EMA_10` and `AST_LAST_5`/`AST_EMA_10`, r = 0.98), which are harmless in LightGBM.

## 3. Known Limits

1. **No historical injury-report archive (mostly solved in `v16`):** In `v14`/`v15`, training the three rotation features on each game's own box score caused live-like PTS MAE (`4.559`) to underperform a no-rotation model (`4.537`). Switching training to `rotation_availability: carry_forward` in `v16` removed the look-ahead and cut live-like walk-forward MAE to PTS `4.531`, REB `1.885`, AST `1.289` — beating both EMA-10 and no-rotation (`4.537` / `1.886` / `1.290`). Training still only sees the carry-forward floor; live injury reports add extra signal on top.
2. **Raw player points oversum team totals:** Raw conditional-on-playing points sum to ~130 per team vs ~110 actual. `team_reconciliation` trims the excess (`reports/backtests/2026-12-10_player_reconciliation/`).
3. **Walk-forward only scores the raw model:** Backtest rows are players who played; minutes prediction, injury reports, early-season blend, and reconciliation are measured end-to-end in the locked `2026-27` ledger.
4. **Two separate holdouts:** `player_metadata.json` records the trainer's inner `2024-25` holdout (PTS `4.547` vs EMA-10 `4.675`, REB `1.890` vs `1.946`, AST `1.300` vs `1.351`), while `scripts/retrain_pipeline.py` gates on `2025-26` (playoffs included; `reports/evaluation/training_run_20261216_194733.md`, PTS `4.505`, REB `1.867`, AST `1.302`). Use the 5-season walk-forward block above for overall comparisons.

## 4. Decision Log

| Date / Release | Change | Evidence |
|---|---|---|
| `v13` | 21 features: form, efficiency, position flags, opponent allowances | walk-forward PTS `4.537` |
| `v14` (2026-10-25) | Added 3 team rotation features (24 total) | `reports/backtests/2026-10-25_player_rotation_features/` (measured on box score; see Limit 1) |
| `v15` (2026-10-25) | Unified L1 (median) objective across PTS/REB/AST | `reports/backtests/2026-10-25_player_l1_objectives/`: REB `-0.020`, AST `-0.026`, PTS `-0.001` (5/5 seasons) |
| `v16` (2026-12-16) | Switched the 3 rotation features to `carry_forward` in training (`config/features/player.yaml`) | Live-like walk-forward PTS `4.559 -> 4.531` (`-0.028`), REB `1.892 -> 1.885` (`-0.007`), AST `1.295 -> 1.289` (`-0.005`), 5/5 seasons vs EMA-10 |
| `v17` (2026-12-16) | Clean manifest refit (architecture unchanged) | `reports/evaluation/training_run_20261216_194733.md` |
| 2026-10 | Early-season player prior & floor | `reports/backtests/2026-10-21_early_season/`, `reports/backtests/2026-10-23_prior_floor/` |
| 2026-12-18 | Rotation cut kept (top 10 + 12-minute extras, max 13) | `reports/backtests/2026-12-18_rotation_cut_replay/`: over all listed players a wider cut is PTS `+0.086` worse, no cut `+0.245` |
| 2026-12-18 | Usage pool weighted by the OUT player's recent presence (serving only, no retrain) | `reports/backtests/2026-12-18_usage_pool_replay/`: 2025-26 replay with known absences, PTS `-0.009`, REB `-0.028`, AST `-0.009` MAE; team overshoot before reconciliation `+11.3 -> -0.8` |
| 2026-12-18 | Shot-profile features (shot-quality luck, 4th-quarter share x expected margin, shot map) not adopted | `reports/backtests/2026-12-18_shot_profile_features/`: best gain PTS `+0.004`, REB `+0.003`, AST `+0.001` MAE |
| 2026-12-10 | Kept current reconciliation rule (uniform scaling was worse) | `reports/backtests/2026-12-10_player_reconciliation/` |

## 5. Train-Serve Parity

- Training and live serving both call `add_player_matchup_features`; missing values pass as `NaN` and are imputed with the training mean.
- Locked season `2026-27` is excluded by default even when `PlayerModelTrainer` is called directly (`tests/test_training_contracts.py`).
