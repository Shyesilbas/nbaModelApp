# NBA Prediction Platform

Predicts every NBA game before tip-off: who wins (probability), the final score and margin, and each player's points, rebounds and assists. Features use only games played before the one being predicted. Live at [nbamodel.app](https://nbamodel.app/).

> Contributors and AI agents: start with [`AGENTS.md`](AGENTS.md). All other docs: [`docs/README.md`](docs/README.md).

## What is in it

- **Models** (`src/`, `models/production/`): a logistic regression for the winner, ridge models for score and margin, LightGBM for player stats. Details: [`reports/production/model_performance_and_architecture_report.md`](reports/production/model_performance_and_architecture_report.md).
- **Data pipeline**: NBA game logs, box scores, play-by-play and the official injury report, stored as CSV per season and served from one SQLite file per season (`data/frontend_store/`).
- **Dashboard** (`frontend/`, React): fixtures with live scores, game pages, players, teams, stats, injuries, predictions and the model's track record.
- **Coin games** (Supabase): pick the winner or the model's handicap line at the model's odds, a daily 5-player draft and stat picks, with a weekly leaderboard.
- **Paper trading**: for the 2026-27 season every prediction is frozen before tip-off and graded afterwards. The models are never trained or tuned on this season.

## How good are the models

<!-- BEGIN GENERATED: walk-forward-table (scripts/refresh_reports.py; do not edit) -->
Release `v15`, 5 seasons (2021-22 to 2025-26, 6,276 games), each season predicted by models trained only on the seasons before it. Lower is better for Brier and for the errors.

| Prediction | Model | Simple baseline | Seasons better | Real difference? |
| :--- | :--- | :--- | :---: | :---: |
| Game winner | Brier `0.2094`, right 66.5% of the time | Elo + home court `0.2157` | 5 of 5 | yes |
| Point margin | off by `10.85` points | last-10 averages `11.41` | 5 of 5 | yes |
| Total points | off by `14.87` points | last-10 averages `14.95` | 4 of 5 | no |
| Player points / rebounds / assists | off by `4.46 / 1.86 / 1.28` | recent form (EMA-10) `4.63 / 1.93 / 1.33` | 5 of 5 | yes |
<!-- END GENERATED: walk-forward-table -->

<!-- BEGIN GENERATED: walk-forward-significance (scripts/refresh_reports.py; do not edit) -->
Brier is the squared error of the win probability (0.25 = coin flip). "Real difference" means the 95% bootstrap interval of model minus baseline stays below zero. One caveat: in training the roster features come from each game's own box score, while live the model only knows the injury report, so the live winner gain over Elo is smaller (`-0.0026` instead of `-0.0063`). The model's edge is in the winner, the margin and player stats; for total points it is no better than last-10 averages. Per-season tables: `reports/evaluation/multi_season_walk_forward_backtest.md`.
<!-- END GENERATED: walk-forward-significance -->

The live 2026-27 record against the same baselines: [`reports/evaluation/paper_ledger_2026_27.md`](reports/evaluation/paper_ledger_2026_27.md) and the "Model takibi" page of the site. Both blocks above are rewritten by `scripts/refresh_reports.py`.

## Running it locally

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
(cd frontend && npm install)
./scripts/start_all.sh
```

This starts the API on http://127.0.0.1:8001 (`/docs` lists the endpoints) and the dashboard on http://localhost:5173. The daily data update runs in the cloud; at startup and every 30 minutes the API pulls it and rebuilds the local store (`scripts/ops/local_catch_up.py`). For frontend work with hot reload run `cd frontend && npm run dev` instead.

Every command, with a short description of each script:

```bash
PYTHONPATH=. python3 main.py --help
```

The ones used most:

| Task | Command |
| :--- | :--- |
| Catch up with the cloud data now | `PYTHONPATH=. python3 scripts/ops/local_catch_up.py` |
| Update the data on this machine instead | `PYTHONPATH=. python3 main.py --update-data` |
| Rebuild the dashboard's SQLite store | `PYTHONPATH=. python3 scripts/build_frontend_store.py [--season YYYY-YY] [--force]` |
| Predict one game | `PYTHONPATH=. python3 scripts/predict_matchup.py --home LAL --away BOS --prediction-date YYYY-MM-DD` |
| Predict a day's games | `PYTHONPATH=. python3 scripts/predict_daily_schedule.py --date YYYY-MM-DD --season 2026-27` |
| Retrain and compare with production | `PYTHONPATH=. python3 scripts/retrain_pipeline.py --dry-run` |
| Refresh the reports and the numbers above | `PYTHONPATH=. python3 scripts/refresh_reports.py` |
| Tests | `PYTHONPATH=. python3 -m pytest tests -q` |
| All checks before a commit | `./scripts/verify.sh` |

## How it runs in the cloud

No server of our own runs; everything is on free tiers.

- **GitHub Actions** fetches the night's results each morning, freezes predictions before every tip-off (paper trading) and builds the site.
- **Cloudflare Pages** hosts the site as static JSON files; **Cloudflare Worker** `nba-live` relays ESPN live scores to every open page over one WebSocket, keeps the few files that change during the day fresh, settles the coin games and starts the GitHub workflows around tip-offs.
- **Supabase** holds sign-in, coins and the games' rules.

Setup, secrets and troubleshooting: [`docs/cloud_services.md`](docs/cloud_services.md); the live score flow: [`docs/live_data_flow.md`](docs/live_data_flow.md).

## Repository layout

```text
src/                     Python: ingestion, features, training, inference, evaluation, API (FastAPI)
frontend/                React 19 + TypeScript dashboard
scripts/                 Command-line entry points (listed by main.py --help)
models/production/       Active model files (release in config/production_artifacts.yaml)
data/                    Local data, mostly gitignored (layout: docs/artifact_registry.md)
reports/                 Generated evaluations and frozen experiment records
docs/                    Guides, registries and model reports
cloudflare/live-relay/   Cloudflare Worker
supabase/migrations/     Coin game tables and rules
.github/workflows/       Morning sync, pre-tip snapshot, site build
```

## Further reading

- [`docs/project_status.md`](docs/project_status.md): current release, milestones and next steps.
- [`docs/artifact_registry.md`](docs/artifact_registry.md): every model file, dataset and report and where it lives.
- [`docs/pipeline_overview.md`](docs/pipeline_overview.md): how data flows from the NBA to the site.
- [`docs/season_onboarding_guide.md`](docs/season_onboarding_guide.md): adding a new season.
- [`reports/README.md`](reports/README.md): which reports are generated and by which script.
