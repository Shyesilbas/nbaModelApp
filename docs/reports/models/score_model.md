# SCORE Model (Total Points & Margin)

Predicts each game's expected total points, home-minus-away margin (`PRED_MARGIN`), derived home/away scores, and 80% conformal prediction intervals. This is the single doc for SCORE: live numbers sit in the auto-updated blocks below.

| | |
|---|---|
| Release | `v18` (`config/production_artifacts.yaml`) |
| Artifacts | `models/production/score_model_{pace,home_rtg,away_rtg,margin,ridge_total}.pkl`, `score_metadata.json` |
| Feature contract | `config/features/score.yaml` (checked by `tests/test_training_contracts.py` and `tests/test_score_paths_parity.py`) |
| Model | Standardized `RidgeCV` sub-models + playoff-only OOF total residual (`Ridge`) + conformal intervals |
| Targets | Actual final box-score points (`ACTUAL_PTS`, `ACTUAL_OPP_PTS`, total, and margin) |
| Training data | `2020-21`..`2025-26` (`data/training/team_model_ready_<season>.csv`, 14,780 team rows); locked `2026-27` is never read |
| Baseline | Both teams' last-10 points scored and allowed |

<!-- BEGIN GENERATED: walk-forward (scripts/walk_forward_benchmark.py; do not edit) -->
## Walk-Forward Results (`v18`)

From `reports/evaluation/multi_season_walk_forward_backtest.json` (generated 2026-12-17T11:43:21Z, commit `e9118f3`). 5 expanding-window seasons, 6,276 unseen games.

| Season | Games | Total MAE | Last-10 Total MAE | Margin MAE | Last-10 Margin MAE | 80% Coverage (total / margin) |
|---|---:|---:|---:|---:|---:|---:|
| 2021-22 | 1,256 | 14.58 | 14.62 | 11.09 | 11.56 | 81.8% / 80.3% |
| 2022-23 | 1,248 | 14.78 | 14.97 | 10.23 | 10.57 | 78.3% / 83.7% |
| 2023-24 | 1,259 | 14.67 | 14.78 | 10.98 | 11.58 | 81.5% / 78.3% |
| 2024-25 | 1,256 | 14.88 | 15.02 | 10.90 | 11.50 | 79.4% / 78.6% |
| 2025-26 | 1,257 | 15.29 | 15.38 | 11.30 | 11.86 | 78.6% / 77.8% |
| **Average** | **6,276** | **14.84** | **14.95** | **10.90** | **11.41** | **79.9%** (total) |

Beats the last-10 baseline in 5/5 seasons on total and 5/5 on margin. Measured on the full production pipeline (including playoff-only total residual correction); conformal radii are learned only from each fold's training seasons. Roster availability features are built with the live carry-forward default in training and in this backtest (no box-score look-ahead).
- Total MAE, model minus last-10: mean diff -0.115, 95% CI [-0.189, -0.036] (model better (CI below zero))
- Margin MAE, model minus last-10: mean diff -0.513, 95% CI [-0.597, -0.427] (model better (CI below zero))
<!-- END GENERATED: walk-forward -->

## Locked Season 2026-27 (Live Paper Trading)

<!-- BEGIN GENERATED: ledger-score (scripts/refresh_reports.py; do not edit) -->
Source: `reports/evaluation/paper_ledger_2026_27.md` (2026-12-31, last game 2026-12-30). Pre-tip frozen `v18` live calls, 101 games: total MAE `14.15` (last-10 `14.35`), margin MAE `11.03` (last-10 `11.34`).
- Total MAE, model minus last-10: -0.2040, 95% CI [-0.4297, +0.0814] (not significant (CI includes zero)).
- Margin MAE, model minus last-10: -0.3173, 95% CI [-1.1250, +0.4276] (not significant (CI includes zero)).
<!-- END GENERATED: ledger-score -->

---

## 1. How It Runs (Data to Report)

1. **Data:** `scripts/ops/cloud_morning_sync.py` pulls game logs, box scores, and the official injury PDF. Per-season training rows live in `data/training/team_model_ready_<season>.csv` (`src/processing/rebuild_training_data.py`).
2. **Features:** Rolling pace and offensive/defensive ratings use only prior games (`shift(1)`); strength and rest diffs come from `add_win_strength_features` (`src/features/win_strength_features.py`), and roster availability from `build_absence_deltas` (`src/features/roster_absence.py`).
3. **Training & promotion:** `PYTHONPATH=. python3 scripts/retrain_pipeline.py` (`ScoreModelTrainer`, `src/training/score_trainer.py`). Seasons come from `config/training_manifest.yaml` (locked by default so `2026-27` cannot slip in). An inner holdout copy (`2024-25`) logs calibration metrics, and the promotion gate checks a `2025-26`-unseen copy against `models/production/clean_holdout_metrics.json`. Promoted sub-models refit on all eligible rows; temporal OOF residuals fit the playoff-only total adjustment and 50% / 80% / 90% conformal radii.
4. **Serving:** `build_features` (`src/features/build_matchup_features.py`) builds the pre-game row; `src/api/services/score_prediction.py` and `ScorePredictor` (`src/inference/score_predictor.py`) run the four Ridge sub-models, blend last season's team means during the first 6 games (`docs/early_season_transitions.md`), apply the playoff-only total residual adjustment, and derive `home = (total + margin) / 2` and `away = (total - margin) / 2`. Playoff games use a separate 80% margin radius (`+/-18.8` vs `+/-17.6` in the regular season).
5. **Paper trading:** `scripts/paper_trading_snapshot.py` freezes total, margin, and team scores into `data/predictions/paper_ledger_2026_27.jsonl` before tip-off; `scripts/paper_ledger_report.py` grades them against the last-10 baseline.
6. **Reports:** `scripts/refresh_reports.py` updates the ledger block every morning; `scripts/walk_forward_benchmark.py` reruns whenever production models change. `tests/test_docs_consistency.py` catches drift.

## 2. Sub-Models & Features

| Sub-Model | Artifact | Features | Role |
|---|---|---|---|
| Pace | `score_model_pace.pkl` | `PACE_LAST_10`, `OPP_PACE_LAST_10` (2) | Expected possessions per 48 min |
| Home Off Rtg | `score_model_home_rtg.pkl` | `OFF_RTG_LAST_10`, `OPP_DEF_RTG_LAST_10`, `ABS_DELTA`, `OPP_ABS_DELTA` (4) | Expected home points per 100 poss |
| Away Off Rtg | `score_model_away_rtg.pkl` | `OFF_RTG_LAST_10`, `OPP_DEF_RTG_LAST_10`, `ABS_DELTA`, `OPP_ABS_DELTA` (4) | Expected away points per 100 poss |
| Margin | `score_model_margin.pkl` | `ELO_DIFF`, `CLEAN_NET_RTG_DIFF_LAST_10`, `WINRATE_DIFF_LAST_10`, `DAYS_REST`, `OPP_DAYS_REST`, `IS_B2B`, `OPP_IS_B2B`, `ABS_DIFF`, `MISSING_ROT_MINS_DIFF`, `ROT_CONTINUITY_DIFF`, `ACTIVE_WT_GS_DIFF` (11) | Home minus away point margin |
| Total Residual | `score_model_ridge_total.pkl` | `is_playoff` (1) | Playoff scoring drop adjustment (`ridge_margin` retired in `v17`) |

Total score formula: `total = pace * (home_off_rtg + away_off_rtg) / 100.0`, minus the playoff-only residual. Shipped 80% conformal radii (`score_metadata.json`): total `+/-24.1`, regular-season margin `+/-17.6`, playoff margin `+/-18.8`, home `+/-15.2`, away `+/-14.9`.

## 3. Known Limits

1. **Modest edge on totals:** Restricting `ridge_total` to `is_playoff` in `v17` brought Total MAE (`14.84`) significantly below the last-10 baseline (`14.95`) in 5/5 seasons (`-0.115` pts), though the bigger edge is still on margin (`-0.513` pts under live-like carry-forward roster availability).
2. **Roster availability parity (`v18`):** Prior to `v18`, the four margin roster features (`ABS_DIFF`, `MISSING_ROT_MINS_DIFF`, `ROT_CONTINUITY_DIFF`, `ACTIVE_WT_GS_DIFF`) and `ABS_DELTA` in offensive rating came from each game's own box score in training, creating train-serve skew against the live carry-forward default. Since `v18`, `config/features/score.yaml` sets `rotation_availability: carry_forward` so offline training and the walk-forward backtest rebuild roster features from each team's previous game (cutting live-like Margin MAE from `10.944` to `10.901`, `-0.042`, 95% CI `[-0.069, -0.016]`, 5/5 seasons; Total MAE virtually unchanged). Live injury reports add further signal on top of the carry-forward default.
3. **Relationship with WIN:** SCORE and WIN do not feed each other; winner calls always come from WIN. They share 9 margin inputs (correlation `0.98`) and only disagree on coin-flip games (`reports/backtests/2026-12-16_win_score_coupling/`).
4. **Early-season handover:** Training rows start around game 4; the first 6 games of a season blend pace and ratings from last season's team means (`docs/early_season_transitions.md`).

## 4. Decision Log

| Date / Release | Change | Evidence |
|---|---|---|
| 2026-10-20 | Switched targets from `PACE * OFF_RTG / 100` to actual final points (fixed ~13-pt overtime undercount); trimmed pace/rating to 2 clean inputs; replaced XGBoost with Ridge | `reports/evaluation/multi_season_walk_forward_backtest.md` |
| `v13` (2026-10-25) | Added 3 rotation features to margin (`MISSING_ROT_MINS_DIFF`, `ROT_CONTINUITY_DIFF`, `ACTIVE_WT_GS_DIFF`): raw margin MAE `10.832 -> 10.809` (4/5 seasons) | `reports/backtests/2026-10-25_score_rotation_features/` |
| 2026-12-10 | Tested margin slope shrink by predicted-margin band: no MAE gain, hurt middle bands; not adopted | `reports/backtests/2026-12-10_margin_bands/` |
| 2026-12-10 | Tested total shrink-to-last-10 and in-season drift correction: no gain; not adopted | `reports/backtests/2026-12-10_total_shrink/` |
| 2026-12-16 | Measured WIN/SCORE coupling: rejected deriving margin from WIN; kept both models independent | `reports/backtests/2026-12-16_win_score_coupling/` |
| `v17` (2026-12-16) | Retired `score_model_ridge_margin.pkl` (`10.85 -> 10.81` margin MAE, `-0.0361`) and restricted `score_model_ridge_total.pkl` to `is_playoff` only (`14.87 -> 14.84` total MAE, `-0.0295`, 5/5 seasons significant vs last-10); locked `ScoreModelTrainer` to manifest seasons by default | `reports/backtests/2026-12-16_score_audit/`, `reports/evaluation/training_run_20261216_194733.md` |
| `v18` (2026-12-17) | Switched SCORE roster features in training and walk-forward to `rotation_availability: carry_forward` (`config/features/score.yaml`), eliminating box-score look-ahead and cutting live-like Margin MAE `10.944 -> 10.901` (`-0.042`, CI `[-0.069, -0.016]`, 5/5 seasons); Total MAE `14.84` still beats last-10 in 5/5 seasons (`-0.115`) | `reports/backtests/2026-12-16_score_audit/`, `reports/evaluation/training_run_20261217_114009.md` |
| 2026-12-19 | Compared walk-forward predictions with pre-game market lines (6,275 games): market errs less on margin (`10.57` vs `10.90`, CI `[+0.25, +0.41]`) and total (`14.22` vs `14.84`); the model's side wins 50.7% against the spread (break-even 52.4%) and adds nothing to the line; no change | `reports/backtests/2026-12-19_market_line_comparison/` |

## 5. Train-Serve Parity

- Training and live serving share `add_win_strength_features` and `roster_absence`; each sub-model carries its own `SimpleImputer(mean)` + `StandardScaler`.
- API (`src/api/services/score_prediction.py`) and `ScorePredictor` (`src/inference/score_predictor.py`) apply residual models independently via `feature_names_in_`, verified by `tests/test_score_paths_parity.py`.
- Playoff margin conformal radii are learned only from earlier playoff residuals (>= 100 games): walk-forward playoff margin coverage is `78.7%` with the playoff radius vs `74.5%` with the regular-season radius (452 playoff games).
