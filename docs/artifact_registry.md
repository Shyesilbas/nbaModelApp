# Artifact Registry

Canonical list of shipped model files, training datasets, SQLite stores, and reports. Never overwrite production paths listed here without explicit approval.

---

## 1. Production Model Artifacts (`v18`)

| Model | Path | Release | Spec | Status | Doc |
|---|---|---|---|:---:|---|
| **WIN Model** | `models/production/win_model.pkl` | **v17** | 11 features (uncalibrated Logistic Regression) | **ACTIVE** | [`docs/reports/models/win_probability_model.md`](reports/models/win_probability_model.md) |
| **WIN Features** | `models/production/win_features.json` | **v17** | Explicit 11-feature order | **ACTIVE** | [`config/features/win.yaml`](../config/features/win.yaml) |
| **WIN Metadata** | `models/production/win_metadata.json` | **v17** | Training date, manifest, CV & holdout metrics | **ACTIVE** | [`models/production/win_metadata.json`](../models/production/win_metadata.json) |
| **SCORE Home Rtg** | `models/production/score_model_home_rtg.pkl` | **v18** | RidgeCV (4 features: `OFF_RTG_LAST_10`, `OPP_DEF_RTG_LAST_10`, `ABS_DELTA`, `OPP_ABS_DELTA`; carry-forward roster) | **ACTIVE** | [`docs/reports/models/score_model.md`](reports/models/score_model.md) |
| **SCORE Away Rtg** | `models/production/score_model_away_rtg.pkl` | **v18** | RidgeCV (same 4 features, away perspective; carry-forward roster) | **ACTIVE** | [`docs/reports/models/score_model.md`](reports/models/score_model.md) |
| **SCORE Pace** | `models/production/score_model_pace.pkl` | **v18** | RidgeCV (2 features: `PACE_LAST_10`, `OPP_PACE_LAST_10`) | **ACTIVE** | [`docs/reports/models/score_model.md`](reports/models/score_model.md) |
| **SCORE Margin** | `models/production/score_model_margin.pkl` | **v18** | RidgeCV (11 features: Elo, clean net rating, win rate, rest/B2B, 4 carry-forward roster features; no margin residual layer) | **ACTIVE** | [`docs/reports/models/score_model.md`](reports/models/score_model.md) |
| **SCORE Total Residual** | `models/production/score_model_ridge_total.pkl` | **v18** | Temporal OOF playoff-only total adjustment (`is_playoff`) | **ACTIVE** | [`docs/reports/models/score_model.md`](reports/models/score_model.md) |
| **SCORE Metadata** | `models/production/score_metadata.json` | **v18** | Metrics, coefficients, `rotation_availability`, and conformal offsets | **ACTIVE** | [`models/production/score_metadata.json`](../models/production/score_metadata.json) |
| **PLAYER PTS** | `models/production/player_model_pts.pkl` | **v17** | LightGBM L1 (24 features: form + carry-forward rotation) | **ACTIVE** | [`docs/reports/models/player_props_model.md`](reports/models/player_props_model.md) |
| **PLAYER REB** | `models/production/player_model_reb.pkl` | **v17** | LightGBM L1 (24 features: form + carry-forward rotation) | **ACTIVE** | [`docs/reports/models/player_props_model.md`](reports/models/player_props_model.md) |
| **PLAYER AST** | `models/production/player_model_ast.pkl` | **v17** | LightGBM L1 (24 features: form + carry-forward rotation) | **ACTIVE** | [`docs/reports/models/player_props_model.md`](reports/models/player_props_model.md) |
| **PLAYER Features** | `models/production/player_features.pkl` | **v17** | Explicit 24-feature list (`rotation_availability: carry_forward`) | **ACTIVE** | [`config/features/player.yaml`](../config/features/player.yaml) |
| **PLAYER Metadata** | `models/production/player_metadata.json` | **v17** | Holdout MAE, `rotation_availability`, and hyperparameters | **ACTIVE** | [`models/production/player_metadata.json`](../models/production/player_metadata.json) |
| **Clean Holdout Metrics** | `models/production/clean_holdout_metrics.json` | **v18** | Active release `run_id` and promotion-gate holdout metrics | **ACTIVE** | [`reports/evaluation/training_run_20261217_114009.md`](../reports/evaluation/training_run_20261217_114009.md) |
| **Release Backups** | `models/production/backup/<run_id>/` | - | Pre-promotion backups for rollback | **ARCHIVE** | - |

---

## 2. Core Datasets

| Dataset | Path | Size / Scope | Role |
|---|---|---:|---|
| **Team Training Data** | `data/training/team_model_ready_{YYYY_YY}.csv` | 2,500+ / season | Pre-game Elo, Four Factors, rest/B2B, and decoupled rotation features |
| **Player Training Data** | `data/training/player_model_ready.csv` | 165,988 rows | 6 seasons of player form, usage, position flags, opponent allowances, and rotation context |
| **Season Team Features** | `data/season={YYYY-YY}/features/team_features.csv` | Per season | Pre-game `shift(1)` team rolling stats |
| **Season Player Features** | `data/season={YYYY-YY}/features/player_features.csv` | Per season | Pre-game player form and minutes features |
| **Confirmed Starters** | `data/season={YYYY-YY}/raw/player_starters.csv` | 10 / game | Starters parsed from BoxScoreTraditionalV3 |
| **Core Rotation Players** | `data/season={YYYY-YY}/analysis/core_players.csv` | Per team | Top rotation players per team |
| **Opening Elo Ratings** | `data/season=2026-27/analysis/team_elo_initial.json` | 30 teams | Prior-season carry-over plus 2-season roster talent adjustment |

---

## 3. Stores, Ledgers & Cloud State

| Store | Path | Status | Purpose |
|---|---|:---:|---|
| **Season SQLite Store** | `data/frontend_store/season_{YYYY_YY}.db` | **ACTIVE** | Games, box scores, player form, and play-by-play |
| **Global SQLite Store** | `data/frontend_store/global.db` | **ACTIVE** | Player profiles, trade history, and league summaries |
| **Live Prediction Log** | `data/predictions/shadow_predictions_log.jsonl` | **ACTIVE** | API call log (not guaranteed pre-tip; prospective grading uses the paper ledger) |
| **Paper Trading Ledger** | `data/predictions/paper_ledger_2026_27.jsonl` | **ACTIVE** | Locked `2026-27` pre-tip frozen predictions, inputs, player projections, and shadow WIN probabilities |
| **Slim Player History** | `data/training/player_history_slim.csv` | **ACTIVE** | Compact raw player game rows (~24 MB) used by cloud snapshots (`src/processing/player_history_slim.py`) |
| **Shadow WIN Candidate** | `models/experimental/win_live_roster_shadow.pkl` | **SHADOW** | Carry-forward-trained logistic regression; logged to ledger only, never served |
| **Static Site State (cloud)** | GitHub release `demo-data`: `stores-closed.tar.gz`, `static-api.tar.gz` | **ACTIVE** | Closed-season stores and prior static export restored by `pages.yml` ([`cloud_services.md`](cloud_services.md)) |
| **Live Site Docs (cloud)** | Worker `nba-live`, Durable Object `DocStore` | **ACTIVE** | Same-day ledger, injury report, and today/tomorrow predictions written by `scripts/ops/live_docs.py` |
| **Game Database (cloud)** | Supabase (`supabase/migrations/`) | **ACTIVE** | Games, model odds, pick'em, handicap, draft, stat picks, and virtual coins ([`supabase/README.md`](../supabase/README.md)) |

---

## 4. Reports & Audits

| Report | Path | Scope |
|---|---|---|
| **Walk-Forward Benchmark (auto)** | [`reports/evaluation/multi_season_walk_forward_backtest.md`](../reports/evaluation/multi_season_walk_forward_backtest.md) | 5-season expanding walk-forward vs baselines with date-block bootstrap CIs (`scripts/walk_forward_benchmark.py`) |
| **Paper Trading Report (auto)** | [`reports/evaluation/paper_ledger_2026_27.md`](../reports/evaluation/paper_ledger_2026_27.md) | Locked `2026-27` pre-tip calls vs pure Elo & last-10, split by release (`scripts/paper_ledger_report.py`) |
| **WIN Model Doc** | [`docs/reports/models/win_probability_model.md`](reports/models/win_probability_model.md) | Single home for WIN: pipeline, features, auto-updated walk-forward & ledger blocks, limits, decision log |
| **SCORE Model Doc** | [`docs/reports/models/score_model.md`](reports/models/score_model.md) | Single home for SCORE: sub-models, auto-updated walk-forward & ledger blocks, limits, decision log |
| **PLAYER Model Doc** | [`docs/reports/models/player_props_model.md`](reports/models/player_props_model.md) | Single home for PLAYER: serving chain, features, live-like audit, ledger block, decision log |
| **Early-Season Transitions** | [`docs/early_season_transitions.md`](early_season_transitions.md) | Prior-season blending rules for the first 3-6 games |

All dated experiment folders (`reports/backtests/`) and audits (`reports/audits/`) are linked from each model doc's decision log; see [`reports/README.md`](../reports/README.md) for generation rules.
