# WIN Model (Game Winner)

Outputs the home team's win probability for each NBA game (no draws). This is the single doc for the WIN model: live numbers sit in the auto-updated blocks below, and everything else links here.

| | |
|---|---|
| Artifacts | `models/production/win_model.pkl`, `win_features.json`, `win_metadata.json` |
| Feature contract | `config/features/win.yaml` (explicit 11-feature list; checked against the artifact by `tests/test_training_contracts.py`) |
| Model | `SimpleImputer(mean)` -> `StandardScaler` -> `LogisticRegression(C=1)`, uncalibrated |
| Target | `WIN` (did this team row win?); serving scores the home team's row |
| Training data | `2020-21`..`2025-26`, both team rows per game (14,780 rows); locked `2026-27` is never read |
| Release | `v17` (11-feature set promoted in `v12`, refit via manifest in `v17`) |

<!-- BEGIN GENERATED: walk-forward (scripts/walk_forward_benchmark.py; do not edit) -->
## Walk-Forward Results (`v17`)

From `reports/evaluation/multi_season_walk_forward_backtest.json` (generated 2026-12-17T11:43:21Z, commit `e9118f3`). 5 expanding-window seasons, 6,276 unseen games.

| Season | Games | Model Brier | Elo Brier | Diff | Model Log-Loss | Elo Log-Loss | AUC | Accuracy |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 2021-22 | 1,256 | 0.2136 | 0.2206 | -0.0069 | 0.6164 | 0.6326 | 0.7126 | 66.64% |
| 2022-23 | 1,248 | 0.2242 | 0.2290 | -0.0048 | 0.6399 | 0.6503 | 0.6678 | 62.10% |
| 2023-24 | 1,259 | 0.2057 | 0.2114 | -0.0057 | 0.5971 | 0.6094 | 0.7352 | 66.48% |
| 2024-25 | 1,256 | 0.2028 | 0.2118 | -0.0090 | 0.5901 | 0.6106 | 0.7440 | 68.47% |
| 2025-26 | 1,257 | 0.2008 | 0.2058 | -0.0050 | 0.5852 | 0.5987 | 0.7489 | 68.66% |
| **Total** | **6,276** | **0.2094** | **0.2157** | **-0.0063** | - | - | **0.7218** | **66.48%** |

Beats pure Elo + home court in 5/5 seasons.
- Brier, model minus Elo (date-block bootstrap): mean diff -0.0063, 95% CI [-0.0082, -0.0042] (model better (CI below zero))
- Live-like roster (carry-forward default, no injury report): Brier 0.2131 (retrained on it: 0.2120; without the 4 roster features: 0.2137).
- Brier, live-like model minus Elo: mean diff -0.0026, 95% CI [-0.0045, -0.0006] (model better (CI below zero))
<!-- END GENERATED: walk-forward -->

## Locked Season 2026-27 (Live Paper Trading)

<!-- BEGIN GENERATED: ledger-win (scripts/refresh_reports.py; do not edit) -->
Source: `reports/evaluation/paper_ledger_2026_27.md` (2026-12-23, last game 2026-12-22). Pre-tip frozen `v15`-`v18` (same WIN model) live calls, 391 games: Brier `0.2191` (pure Elo `0.2196`), ROC-AUC `0.7091` (Elo `0.7057`), accuracy 66.0%.
- Brier, model minus Elo: -0.0005, 95% CI [-0.0086, +0.0078] (not significant (CI includes zero)).
- Confidence bands (avg confidence / actual): 50-60% (121 games) 54.6% / 57.9%, 60-70% (117 games) 64.4% / 65.0%, 70-80% (107 games) 75.0% / 70.1%, 80-100% (46 games) 84.5% / 80.4%.
- Shadow candidate `win_live_roster_v1`: 238 games, candidate minus prod Brier -0.0006, 95% CI [-0.0040, +0.0030] (not significant (CI includes zero); decision rule: end of regular season and >= 600 shared games).
<!-- END GENERATED: ledger-win -->

---

## 1. How It Runs (Data to Report)

1. **Data:** `scripts/ops/cloud_morning_sync.py` (GitHub Actions `morning-sync.yml`) pulls game logs, box scores, and the official injury PDF. Per-season training rows live in `data/training/team_model_ready_<season>.csv` (`src/processing/rebuild_training_data.py`).
2. **Features:** Elo, form, and rest diffs come from `add_win_strength_features` (`src/features/win_strength_features.py`); the four roster-availability features come from `build_absence_deltas` / `add_absence_columns` (`src/features/roster_absence.py`). Everything is strictly pre-game (`shift(1)`). Elo is built from the full raw game log; live serving runs the exact same chain.
3. **Training & promotion:** `PYTHONPATH=. python3 scripts/retrain_pipeline.py` (`WinModelTrainer`, `src/training/win_trainer.py`). Seasons come from `config/training_manifest.yaml`. Model family (logistic, L1 logistic, LightGBM) is picked by 4-fold expanding Brier, and calibration (none / sigmoid / isotonic) on an inner time block — uncalibrated logistic regression has won every time. A holdout copy (validation season unseen) is checked against `models/production/clean_holdout_metrics.json` and manifest gates (Brier <= `0.216`, AUC >= `0.70`); the promoted model refits on all eligible rows.
4. **Serving:** `build_features` (`src/features/build_matchup_features.py`) builds the pre-game row and applies injury-report overrides; `src/api/services/win_prediction.py` runs the model, `blend_win_probability` (`src/inference/win_blend.py`) blends pure Elo up to 0.40 weight during a team's first 6 games, and `confidence_bucket` (`src/inference/win_predictor.py`) labels the confidence tier. The API, website, CLIs (`scripts/predict_matchup.py`, `scripts/predict_daily_schedule.py`), and paper-trading snapshots all go through this one path.
5. **Paper trading:** The Cloudflare Worker triggers `snapshot.yml` 25-30 minutes before tip-off; `scripts/paper_trading_snapshot.py` freezes the probability, inputs, and shadow candidate into `data/predictions/paper_ledger_2026_27.jsonl`. After finals, `scripts/paper_ledger_report.py` grades them. A release that re-promotes WIN with identical coefficients keeps one WIN record: `win_model.same_model_since` in `config/production_artifacts.yaml` names the first release with today's WIN model, and `scripts/retrain_pipeline.py` moves it only when a promotion changes the coefficients.
6. **Reports:** `scripts/refresh_reports.py` updates the ledger report and the two auto-generated blocks above every morning; `scripts/walk_forward_benchmark.py` reruns whenever production models change. `tests/test_docs_consistency.py` catches drift.

## 2. Features (11)

Standardized coefficients from the shipped artifact (intercept `0.0000`); permutation is holdout log-loss increase from `win_metadata.json` (higher = more important).

| Feature | What it measures | Coef | Permutation |
|---|---|---:|---:|
| `ELO_DIFF` | Pre-game Elo difference | `+0.7197` | `0.1479` |
| `CLEAN_NET_RTG_DIFF_LAST_10` | Garbage-time-cleaned last-10 net rating diff | `+0.2460` | `0.0191` |
| `IS_HOME` | Home-court indicator | `+0.2400` | `0.0102` |
| `MISSING_ROT_MINS_DIFF` | Opponent missing rotation minutes minus own | `+0.2154` | `0.0095` |
| `WINRATE_DIFF_LAST_10` | Last-10 win-rate diff (negative: close-game luck regresses) | `-0.2718` | `0.0074` |
| `ACTIVE_WT_GS_DIFF` | Minute-weighted Game Score diff of active roster | `+0.1623` | `0.0069` |
| `ABS_DIFF` | Game-Score-weighted missing player diff | `+0.0945` | `0.0020` |
| `IS_B2B` / `OPP_IS_B2B` | Back-to-back flags | `-0.0671` / `+0.0668` | `0.0004` / `0.0003` |
| `ROT_CONTINUITY_DIFF` | Tonight's rotation overlap with the last 15 games | `-0.0162` | `0.0002` |
| `REST_DIFF` | Days-rest difference | `+0.0422` | `-0.0002` |

Almost all of the model's signal comes from Elo, clean net rating, home court, and two roster features. `ROT_CONTINUITY_DIFF`, `ABS_DIFF`, and `REST_DIFF` add no measurable lift on holdout (see Section 4).

## 3. Known Limits

1. **Roster look-ahead in training:** Training and the main backtest build the four roster features from each game's own box score (who actually played), while live serving only knows the injury report plus "whoever played last game plays tonight". That makes the headline backtest Brier an upper bound; the live-like row is right below it in the block above. A shadow candidate trained on the live default (`win_live_roster_v1`, `reports/backtests/2026-11-16_win_live_roster_shadow/`) is being logged alongside production in the ledger.
2. **Close to the pre-game ceiling:** Under live-like availability, the gain over pure Elo is ~`0.003` Brier; moving further requires genuinely new info (better lineup/minutes data). Betting odds are excluded by design.
3. **2025-26 holdout reuse:** `2025-26` was used in several past decisions, so the 5-season walk-forward average is the more reliable number.
4. **Relationship with SCORE:** WIN does not read SCORE, and SCORE does not read WIN. Every winner call everywhere (API, ledger, pick'em, site) comes from WIN. Because SCORE's margin model shares 9 of WIN's 11 inputs, the two correlate at `0.98` and only disagree on coin-flip games (~7% walk-forward, ~1% in `2026-27`), where each is right half the time (`reports/backtests/2026-12-16_win_score_coupling/`).

## 4. Decision Log

| Date / Release | Change | Evidence |
|---|---|---|
| 2026-10-20 | Cut 32 features down to 7 via forward selection; dropped two exact linear dependencies; removed early-season feature shrink; aligned training Elo with live Elo | 2026-10-20 audit (git history) |
| 2026-10-23 | Added `ABS_DIFF` (8 features, `v11`) | `reports/backtests/2026-10-23_win_metadata_check/` |
| 2026-10-25 | Added 3 rotation features (11 features, `v12`): 5-season log-loss `0.6088 -> 0.6065`, better in 96.7% of bootstraps | `reports/backtests/2026-10-25_win_rotation_continuity/` |
| 2026-11-16 | Added carry-forward shadow candidate to the ledger with a pre-registered decision rule | `reports/backtests/2026-11-16_win_live_roster_shadow/` |
| 2026-12-16 | Audit: 9-feature set (dropping `ABS_DIFF` + `ROT_CONTINUITY_DIFF`) tied 11 features (simplification candidate for a future release); benchmark aligned to train on both team rows | `reports/backtests/2026-12-16_win_feature_audit/` |
| 2026-12-18 | Simplification deferred to the end of the 2026-27 regular season, with the shadow WIN decision, so the live WIN record is not split mid-season | `docs/project_status.md` (Next Steps) |
| 2026-12-19 | Compared walk-forward win probabilities with margin-free market moneylines (6,270 games): Brier `0.2129` vs market `0.2040` (CI `[+0.0065, +0.0112]`, 5/5 seasons), accuracy 65.8% vs 68.2%; no change | `reports/backtests/2026-12-19_market_line_comparison/` |
| `v17` (2026-12-16) | Clean manifest refit (architecture unchanged) | `reports/evaluation/training_run_20261216_194733.md` |

Things we tried and rejected (don't re-test without new data):
- **`FG3_REGRESSION_DIFF`**: 5-season log-loss `0.6078`, `+0.0013` worse than production.
- **`SCORE_PRED_MARGIN`**: no Brier gain, coupled WIN to SCORE, and dropped games missing OOF rows.
- **Raw `NET_RTG_DIFF_LAST_10`**: garbage-time-cleaned net rating beat it in all 5 seasons.
- **Summed player projections (`TEAM_V3_PROJ_*`)**: leaked because the player model was trained on overlapping outcomes; unusable without date-safe OOF projections.
- **Post-hoc calibration (sigmoid / isotonic) & LightGBM / L1 logistic**: lost to uncalibrated logistic regression on expanding folds every run.

## 5. Train-Serve Parity

- Training (`add_absence_columns`) and live serving (`live_roster_metrics`, `src/features/roster_absence.py`) produce identical numbers given the same player statuses: `tests/test_roster_absence.py::test_rotation_continuity_and_missing_mins_parity` and `test_add_absence_columns_rotation_antisymmetry`.
- Missing values are imputed the same way in training and serving via the pipeline's `SimpleImputer(mean)`.
- The walk-forward benchmark fits on both team rows per game (matching `WinModelTrainer`) and scores home rows.
