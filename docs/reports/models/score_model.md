# SCORE Model (Total Points & Margin)

Predicts each game's expected total points, home-minus-away margin (`PRED_MARGIN`), derived home/away scores, and 80% conformal prediction intervals. This is the single doc for SCORE: live numbers sit in the auto-updated blocks below.

| | |
|---|---|
| Release | `v17` (`config/production_artifacts.yaml`) |
| Artifacts | `models/production/score_model_{pace,home_rtg,away_rtg,margin,ridge_total}.pkl`, `score_metadata.json` |
| Feature contract | `config/features/score.yaml` (checked by `tests/test_training_contracts.py` and `tests/test_score_paths_parity.py`) |
| Model | Standardized `RidgeCV` sub-models + playoff-only OOF total residual (`Ridge`) + conformal intervals |
| Targets | Actual final box-score points (`ACTUAL_PTS`, `ACTUAL_OPP_PTS`, total, and margin) |
| Training data | `2020-21`..`2025-26` (`data/training/team_model_ready_<season>.csv`, 14,780 team rows); locked `2026-27` is never read |
| Baseline | Both teams' last-10 points scored and allowed |

<!-- BEGIN GENERATED: walk-forward (scripts/walk_forward_benchmark.py; do not edit) -->
## Walk-Forward Results (`v17`)

From `reports/evaluation/multi_season_walk_forward_backtest.json` (generated 2026-12-16T20:23:24Z, commit `be5214b`). 5 expanding-window seasons, 6,276 unseen games.

| Season | Games | Total MAE | Last-10 Total MAE | Margin MAE | Last-10 Margin MAE | 80% Coverage (total / margin) |
|---|---:|---:|---:|---:|---:|---:|
| 2021-22 | 1,256 | 14.58 | 14.62 | 10.98 | 11.56 | 82.3% / 80.2% |
| 2022-23 | 1,248 | 14.80 | 14.97 | 10.10 | 10.57 | 77.6% / 83.7% |
| 2023-24 | 1,259 | 14.67 | 14.78 | 10.98 | 11.58 | 81.4% / 78.1% |
| 2024-25 | 1,256 | 14.89 | 15.02 | 10.82 | 11.50 | 78.6% / 79.5% |
| 2025-26 | 1,257 | 15.28 | 15.38 | 11.18 | 11.86 | 78.5% / 78.0% |
| **Average** | **6,276** | **14.84** | **14.95** | **10.81** | **11.41** | **79.7%** (total) |

Beats the last-10 baseline in 5/5 seasons on total and 5/5 on margin. Measured on the full production pipeline (including playoff-only total residual correction); conformal radii are learned only from each fold's training seasons.
- Total MAE, model minus last-10: mean diff -0.110, 95% CI [-0.183, -0.032] (model better (CI below zero))
- Margin MAE, model minus last-10: mean diff -0.603, 95% CI [-0.705, -0.498] (model better (CI below zero))
<!-- END GENERATED: walk-forward -->

## Locked Season 2026-27 (Live Paper Trading)

<!-- BEGIN GENERATED: ledger-score (scripts/refresh_reports.py; do not edit) -->
Source: `reports/evaluation/paper_ledger_2026_27.md` (2026-12-17, last game 2026-12-16). Pre-tip frozen `v17` live calls, 13 games: total MAE `12.31` (last-10 `12.39`), margin MAE `11.65` (last-10 `12.19`).
- Total MAE, model minus last-10: n/a (not enough data).
- Margin MAE, model minus last-10: n/a (not enough data).
<!-- END GENERATED: ledger-score -->

---

## 1. How It Runs (Data to Report)

1. **Data:** `scripts/ops/cloud_morning_sync.py` pulls game logs, box scores, and the official injury PDF. Per-season training rows live in `data/training/team_model_ready_<season>.csv` (`src/processing/rebuild_training_data.py`).
2. **Features:** Rolling pace and offensive/defensive ratings use only prior games (`shift(1)`); strength and rest diffs come from `add_win_strength_features` (`src/features/win_strength_features.py`), and roster availability from `build_absence_deltas` (`src/features/roster_absence.py`).
3. **Training & promotion:** `PYTHONPATH=. python3 scripts/retrain_pipeline.py` (`ScoreModelTrainer`, `src/training/score_trainer.py`). Seasons come from `config/training_manifest.yaml` (locked by default so `2026-27` cannot slip in). An inner holdout copy (`2024-25`) logs calibration metrics, and the promotion gate checks a `2025-26`-unseen copy against `models/production/clean_holdout_metrics.json`. Promoted sub-models refit on all eligible rows; temporal OOF residuals fit the playoff-only total adjustment and 50% / 80% / 90% conformal radii.
4. **Serving:** `build_features` (`src/features/build_matchup_features.py`) builds the pre-game row; `src/api/services/score_prediction.py` and `ScorePredictor` (`src/inference/score_predictor.py`) run the four Ridge sub-models, blend last season's team means during the first 6 games (`docs/early_season_transitions.md`), apply the playoff-only total residual adjustment, and derive `home = (total + margin) / 2` and `away = (total - margin) / 2`. Playoff games use a separate 80% margin radius (`+/-19.5` vs `+/-17.2` in the regular season).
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

Total score formula: `total = pace * (home_off_rtg + away_off_rtg) / 100.0`, minus the playoff-only residual. Shipped 80% conformal radii (`score_metadata.json`): total `+/-24.0`, regular-season margin `+/-17.2`, playoff margin `+/-19.5`, home `+/-15.0`, away `+/-14.8`.

## 3. Known Limits

1. **Modest edge on totals:** Restricting `ridge_total` to `is_playoff` in `v17` brought Total MAE (`14.84`) significantly below the last-10 baseline (`14.95`) in 5/5 seasons (`-0.110` pts), though the bigger edge is still on margin (`-0.603` pts).
2. **Roster look-ahead in training:** The four margin roster features (`ABS_DIFF`, `MISSING_ROT_MINS_DIFF`, `ROT_CONTINUITY_DIFF`, `ACTIVE_WT_GS_DIFF`) and `ABS_DELTA` in offensive rating come from each game's own box score in training, while live serving uses the injury report plus carry-forward. Per `reports/backtests/2026-12-16_score_audit/`, total MAE has virtually zero gap (`14.872` vs `14.873`), and live-like margin MAE is `10.94` (still `-0.47` better than last-10 in 5/5 seasons); live injury reports close part of the remaining gap.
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

## 5. Train-Serve Parity

- Training and live serving share `add_win_strength_features` and `roster_absence`; each sub-model carries its own `SimpleImputer(mean)` + `StandardScaler`.
- API (`src/api/services/score_prediction.py`) and `ScorePredictor` (`src/inference/score_predictor.py`) apply residual models independently via `feature_names_in_`, verified by `tests/test_score_paths_parity.py`.
- Playoff margin conformal radii are learned only from earlier playoff residuals (>= 100 games): walk-forward playoff margin coverage is `78.3%` with the playoff radius vs `73.9%` with the regular-season radius (452 playoff games).
