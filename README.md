# NBA Prediction Platform

Pre-game NBA predictions built on public box scores, play-by-play, and official injury reports: win probabilities, final scores/margins, and player PTS/REB/AST projections. Every feature is strictly pre-game (`shift(1)` — nothing from the game being predicted leaks in). Live at [nbamodel.app](https://nbamodel.app/).

> Working on the repo? Start with [`AGENTS.md`](AGENTS.md). All architecture and model docs live in [`docs/README.md`](docs/README.md).

## What it does

- **Models** (`src/`, `models/production/`): uncalibrated logistic regression for game winners ([WIN](docs/reports/models/win_probability_model.md)), Ridge models for pace/ratings/margin ([SCORE](docs/reports/models/score_model.md)), and L1 LightGBM models for player stats ([PLAYER](docs/reports/models/player_props_model.md)).
- **Data pipeline**: pulls NBA game logs, box scores, play-by-play, and the 15-minute official injury PDF; writes per-season CSVs and builds one SQLite store per season (`data/frontend_store/`).
- **Dashboard** (`frontend/`, React + TypeScript): live scores, game pages, team/player explorers, injuries, predictions, and model track record.
- **Free coin games** (Supabase): pick'em (winner & model spread), daily 5-player draft, stat picks, and a weekly leaderboard — no real money.
- **Paper trading**: for the locked `2026-27` season, every prediction is frozen ~30 minutes before tip-off and graded after the final. Nothing is ever trained or tuned on `2026-27`.

## How the models perform

<!-- BEGIN GENERATED: walk-forward-table (scripts/refresh_reports.py; do not edit) -->
Release `v17`, 5 seasons (2021-22 to 2025-26, 6,276 games), each season predicted by models trained only on the seasons before it. Lower is better for Brier and for the errors.

| Prediction | Model | Simple baseline | Seasons better | Real difference? |
| :--- | :--- | :--- | :---: | :---: |
| Game winner | Brier `0.2094`, right 66.5% of the time | Elo + home court `0.2157` | 5 of 5 | yes |
| Point margin | off by `10.81` points | last-10 averages `11.41` | 5 of 5 | yes |
| Total points | off by `14.84` points | last-10 averages `14.95` | 5 of 5 | yes |
| Player points / rebounds / assists | off by `4.53 / 1.88 / 1.29` | recent form (EMA-10) `4.63 / 1.93 / 1.33` | 5 of 5 | yes |
<!-- END GENERATED: walk-forward-table -->

<!-- BEGIN GENERATED: walk-forward-significance (scripts/refresh_reports.py; do not edit) -->
Brier is the squared error of the win probability (0.25 = coin flip). "Real difference" means the 95% bootstrap interval of model minus baseline stays below zero. One caveat: in training the roster features come from each game's own box score, while live the model only knows the injury report, so the live winner gain over Elo is smaller (`-0.0026` instead of `-0.0063`). Per-season tables: `reports/evaluation/multi_season_walk_forward_backtest.md`.
<!-- END GENERATED: walk-forward-significance -->

Live `2026-27` paper-trading numbers against the same baselines live in [`reports/evaluation/paper_ledger_2026_27.md`](reports/evaluation/paper_ledger_2026_27.md) and on the site's track-record page. Both blocks above are auto-updated by `scripts/refresh_reports.py`.

## Running locally

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
(cd frontend && npm install)
./scripts/start_all.sh
```

That starts the FastAPI service on `http://127.0.0.1:8001` (`/docs` for endpoints) and the dashboard on `http://localhost:5173`. Daily data updates run in the cloud; on startup and every 30 minutes the local API catches up from the cloud store (`scripts/ops/local_catch_up.py`). For frontend hot reload, run `cd frontend && npm run dev`.

See every CLI command with `PYTHONPATH=. python3 main.py --help`. The ones you'll actually use:

| Task | Command |
| :--- | :--- |
| Pull latest cloud data locally | `PYTHONPATH=. python3 scripts/ops/local_catch_up.py` |
| Run data update locally | `PYTHONPATH=. python3 main.py --update-data` |
| Rebuild SQLite frontend store | `PYTHONPATH=. python3 scripts/build_frontend_store.py [--season YYYY-YY] [--force]` |
| Predict one game | `PYTHONPATH=. python3 scripts/predict_matchup.py --home LAL --away BOS --prediction-date YYYY-MM-DD` |
| Predict a full slate | `PYTHONPATH=. python3 scripts/predict_daily_schedule.py --date YYYY-MM-DD --season 2026-27` |
| Dry-run retrain vs production | `PYTHONPATH=. python3 scripts/retrain_pipeline.py --dry-run` |
| Refresh reports and doc blocks | `PYTHONPATH=. python3 scripts/refresh_reports.py` |
| Run tests | `PYTHONPATH=. python3 -m pytest tests -q` |
| Full pre-commit check | `./scripts/verify.sh` |

## How it runs in production (zero servers)

Everything runs on free tiers, hands-off:

- **GitHub Actions** pulls last night's results every morning, freezes pre-tip predictions for paper trading, and builds the static site.
- **Cloudflare Pages + Worker (`nba-live`)** hosts the site, fans out ESPN live scores to open tabs over one WebSocket, refreshes same-day docs (ledger, injuries, predictions) between builds, settles coin games, and triggers the GitHub workflows around tip-offs.
- **Supabase** handles Google/email sign-in, virtual coins, and game entries.

Setup and troubleshooting live in [`docs/cloud_services.md`](docs/cloud_services.md) and [`docs/live_data_flow.md`](docs/live_data_flow.md).

## Repo layout

```text
src/                     Python backend: ingestion, features, training, inference, evaluation, FastAPI
frontend/                React 19 + TypeScript dashboard
scripts/                 CLI entry points (listed by main.py --help)
models/production/       Shipped model artifacts (release tracked in config/production_artifacts.yaml)
config/                  Feature contracts, training manifest, production artifact manifest
data/                    Local CSVs, SQLite stores, and pre-tip paper ledger (mostly gitignored)
docs/                    Architecture guides and per-model docs
reports/                 Generated benchmarks, ledger reports, and frozen experiment logs
tests/                   Unit, parity, contract, and doc consistency tests
```
