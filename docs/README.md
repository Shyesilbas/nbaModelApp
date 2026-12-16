# Docs Map (`/docs`)

Cross-module guides, artifact inventory, and the three model docs live here. Module-specific rules live next to the code in `src/<module>/README.md` and `frontend/src/<module>/README.md`.

## Status & Inventory

| Doc | What it covers |
| :--- | :--- |
| **[artifact_registry.md](artifact_registry.md)** | Shipped `v17` model files, training datasets, SQLite stores, and report paths. |
| **[project_status.md](project_status.md)** | Current release, locked `2026-27` paper-trading summary, known limits, and next steps. |
| **[reporting_and_validation_guide.md](reporting_and_validation_guide.md)** | Data freshness checks, evaluation CLIs, drift/leakage scripts, and backtest harnesses. |

## Pipeline, Serving & Cloud

| Doc | What it covers |
| :--- | :--- |
| **[pipeline_overview.md](pipeline_overview.md)** | End-to-end ingestion, cleaning, CSVs, SQLite store, `shift(1)` features, and inference flow. |
| **[early_season_transitions.md](early_season_transitions.md)** | How WIN, SCORE, and PLAYER blend last season's priors during the first 3-6 games. |
| **[season_onboarding_guide.md](season_onboarding_guide.md)** | Runbook for bootstrapping a new NBA season from scratch. |
| **[nba_prediction_integration.md](nba_prediction_integration.md)** | FastAPI service (`/predict/*`, `/frontend-data-api/*`), startup, rate limits, and CORS. |
| **[cloud_services.md](cloud_services.md)** | Cloudflare Pages/Worker, Supabase auth and coin games, GitHub Actions workflows, and troubleshooting. |
| **[live_data_flow.md](live_data_flow.md)** | Single Durable Object WebSocket push hub for live scores, box scores, and patch protocol. |
| **[ai_compact_game_payload.md](ai_compact_game_payload.md)** | Compact JSON game/boxscore format for LLM context budgets. |

## Production Models

| Doc | What it covers |
| :--- | :--- |
| **[reports/models/win_probability_model.md](reports/models/win_probability_model.md)** | `WIN` (game winner): how it trains and serves, 11 features, auto-updated walk-forward & `2026-27` ledger numbers, limits, and decision log. |
| **[reports/models/score_model.md](reports/models/score_model.md)** | `SCORE` (total & margin): pace/rating/margin Ridge sub-models, playoff-only total residual, conformal intervals, limits, and decision log. |
| **[reports/models/player_props_model.md](reports/models/player_props_model.md)** | `PLAYER` (PTS/REB/AST): 24-feature L1 LightGBM models, carry-forward rotation context, reconciliation chain, limits, and decision log. |

## Generated Reports & Experiment Logs (`/reports`)

See [`reports/README.md`](../reports/README.md) for the full list of auto-generated reports and dated experiment folders:
- **[multi_season_walk_forward_backtest.md](../reports/evaluation/multi_season_walk_forward_backtest.md)** — 5-season expanding walk-forward benchmark with date-block bootstrap intervals.
- **[paper_ledger_2026_27.md](../reports/evaluation/paper_ledger_2026_27.md)** — Locked `2026-27` prospective pre-tip track record.

## Ground Rules

1. **No leakage (`shift(1)`) & train-serve parity:** Offline training and live serving call the same feature builders (`build_features`, `build_absence_deltas`, `add_player_matchup_features`).
2. **Locked `2026-27` season:** Never train, tune, or pick features on the active season; it's strictly for prospective paper trading.
3. **No hand-copied metrics:** Metric tables and headlines are rewritten by `scripts/refresh_reports.py` from JSON reports and checked by `tests/test_docs_consistency.py`.
4. **Atomic writes:** Raw ingestion and SQLite frontend stores write to a temp file and swap via `os.replace`.
