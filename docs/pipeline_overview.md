# NBA Pipeline Overview

This document describes the end-to-end data flow, feature engineering, model dataset assembly, and inference delivery in the NBA Predictor platform.

---

## 1. Data Ingestion

- **Season-Scoped Storage**: Raw files are partitioned per season under `data/season={YYYY-YY}/raw/` to ensure deterministic isolation.
- **Team Game Logs**: Fetched via `LeagueGameLog` (`nba_api`) into `team_games.csv` and `team_boxscores.csv`.
- **Player Game Logs**: Fetched via `LeagueGameLog` into `player_games.csv` and `player_boxscores.csv`.
- **Schedule**: Stored in `schedule.csv` and combined with upcoming fixtures into `schedule_combined.csv`. The cloud cannot reach stats.nba.com: each morning sync moves rescheduled games to ESPN's date and adds games ESPN lists but the schedule lacks (games the NBA adds after the NBA Cup group stage, the NBA Cup final with SEASON_TYPE `NBA Cup`, outside the team records), with GAME_IDs whose sixth digit is 9 ([`src/ingestion/README.md`](../src/ingestion/README.md)).
- **Starter Flags**: `LeagueGameLog` has no starter column; `src/ingestion/starters_fetcher.py` reads per-game starters from `BoxScoreTraditionalV3` (append-only, next to `player_games.csv`). Historical seasons: `scripts/backfill_starters.py`.
- **Transactions**: `src/ingestion/ingest_transactions.py` (official NBA player movement feed, refreshed by `--update-data`) and `scripts/ingest/ingest_espn_transactions.py` write to `data/reference/`. `src/analysis/roster_transactions.py` applies trades, signings and waivers to the season roster for live player predictions and the frontend live roster.
- **Write safety and contracts**: ingestion writes go through `src/ingestion/atomic_io.py` (temp file + `os.replace`). Raw team/player logs and team model-ready datasets are checked by `src/validation/contracts.py` before they are written; a violation stops the run and keeps the previous file.
- **Dynamic Updates**: The local morning routine (`scripts/ops/morning.py`) runs `scripts/update_all_game_data.py` (game logs, box scores, results, play-by-play, then the PBP situational table and the frontend store); the GitHub Actions morning sync runs `scripts/ops/cloud_morning_sync.py`. Daily updates run via `python3 main.py --update-data`, detecting missing completed games with randomized jitter and exponential backoff to handle API limits. The update also records starters and then runs `scripts/refresh_current_season_views.py` (live roster and the season's SQLite store).

---

## 2. Cleaning & Standardization

- Dates are standardized to ISO `YYYY-MM-DD`.
- Game identifiers (`GAME_ID`) are formatted as 10-digit zero-padded strings.
- Minutes in player logs are converted from `MM:SS` string notation into floating-point numbers.
- Venue and matchup strings are normalized symmetrically to eliminate home/away indexing discrepancies.

---

## 3. Data Layer (CSV & Frontend Store)

1. **CSV pipeline data**: one CSV per table in every layer (raw, features, processed, analysis, training). Parquet copies were removed on 2026-10-21: 14 of 119 had gone stale and readers needed "newer of the two" logic; reads are fast enough as CSV (e.g. `team_model_ready_v3_2025_26` 95 ms).
   - `player_model_ready.csv`: 165,988 player-game records.
2. **Frontend Store (`data/frontend_store/`)**, the frontend's only data source:
   - One SQLite file per season (`season_YYYY_YY.db`: games feed, box scores, game details, player game logs and averages, PBP moments, rosters, movers) plus `global.db` (seasons, player profiles, season averages, trades). Built by `scripts/build_frontend_store.py` (`src/frontend_store/`) straight from `data/`; each file is built in a temp file and swapped in atomically.
   - A season is **closed** once a team has won four Finals games. A closed season's file is built once and then skipped (unless `STORE_VERSION` changes or `--force`), so past seasons cost nothing on daily updates. Measured: closed season ~20-30 s once, active season ~3 s, global ~2 s.
   - Served by `src/api/services/frontend_data.py` under `/frontend-data-api/*` (games, weeks, game detail, play-by-play, players, player profiles/averages, seasons, rosters, movers, trades, game results). Not tracked in git; `frontend/public/data/` no longer exists.

---

## 4. Feature Engineering & Leakage Prevention

### Team Features (V3 - 189 Features)
- **Continuous Elo Engine**: Dynamic K-factor with historical carryover and in-memory rating state caching.
- **Dean Oliver Four Factors**: Rolling eFG%, turnover percentage, offensive rebound rate, and free throw rate.
- **Shooting & Pace Metrics**: 3-point regression delta, havoc rate, foul rate, FT margin, and paint share.
- **Schedule Fatigue**: Days rest, back-to-back flags, travel distance (Haversine formula), and timezone differentials.
- **Core Player Availability** (`TEAM_CORE_*` / `OPP_CORE_*`, not used by production models): per game, the top 3/5 players by importance over the team's previous 20 games (min 3 played, traded players excluded), whether each plays, their expected (window-average) minutes and their shift(1) rolling stats. Rewritten on 2026-10-21; the previous version picked cores from full-season averages and used the game's actual minutes.

### Player Features (V4 USG)
- **Usage Rate Trends**: Rolling 5, 10, and 20-game Exponential Moving Averages (`USG_PCT_EMA_5`, `USG_PCT_TREND`).
- **Defense vs Position**: Opponent allowances segmented by position group (Guards, Wings, Bigs).
- **Minutes Expectations**: Rolling form projections used to avoid post-tipoff minutes leakage.

### Leakage Controls
- **Observed Affiliation Events (Stints)**: Historical trades are reconstructed strictly by timeline to prevent future roster assignment leakage.
- **Walk-Forward Splits**: All rolling features apply `shift(1)` to ensure zero lookahead bias.

---

## 5. Dataset Assembly Layers

- **Team Model-Ready V3**: `data/training/team_model_ready_{YYYY_YY}.csv`. Built by `scripts/rebuild_training_data.py` for all seasons, by `--bootstrap-season` for a new season, and refreshed daily for the in-progress season by `--update-data`.
- **Player Model-Ready V4**: `data/training/player_model_ready.csv`.
- **Score Model Dataset**: Joint features combining pace, ratings, travel, and rest indicators.

---

## 6. Model Inference & Serving Architecture

1. **Active Production Models**:
   - **WIN Probability (v15)**: Uncalibrated logistic regression on 11 features (Elo diff, home, clean net rating diff, win-rate diff, rest diff, back-to-backs, ABS_DIFF roster availability, missing rotation minutes, rotation continuity, active lineup Game Score) plus an early-season Elo blend (`docs/early_season_transitions.md`).
   - **SCORE Prediction (v15)**: Ridge regressors for pace (2 features), each side's offensive rating (4 features each) and the margin (11 features: WIN inputs plus rotation features), with a Ridge residual correction; trained on actual points.
   - **PLAYER Projection (v15)**: LightGBM regressors for PTS, REB, AST (L1 median objectives) on 24 features including position flags, the opponent's allowance to the player's position and team rotation context.
2. **Serving**:
   - FastAPI ML service (`src/api`). Measured warm WIN prediction: p50 ~430 ms, p95 ~820 ms, dominated by feature building (log loading and form roll-forward), not the model call.
   - React 19 dashboard; all data requests go to `/frontend-data-api/*` (`frontend/src/lib/dataCache.ts`).
3. **Public static demo (Cloudflare Pages, `https://nbamodel.app`)**: no server. `scripts/ops/build_static_site.py` answers every GET the frontend makes once, through the FastAPI app in-process, and writes it to a JSON file whose path `static_file` derives from the URL; the frontend built with `VITE_STATIC_DATA=1` reads those files (`frontend/src/lib/staticData.ts`, same mapping, pinned by `tests/test_static_site.py`). `POST /predict/game_full` is precomputed for today's and tomorrow's scheduled games with the injury report applied; refresh and publish actions are hidden.
   - `.github/workflows/pages.yml` runs after the morning sync (when it published data or the site was not built yet that US day); it has no schedule, and one job builds and deploys. The Cloudflare Worker dispatches the morning sync 30 to 35 minutes after the night's last final score (every game of the last 16 hours has a winner and none tips off in the next 8), so results and the paper ledger grades follow within the hour, and at 07:45 UTC as a fallback. State lives in the `demo-data` release: `stores-closed.tar.gz` (closed-season stores, built once locally, since their raw data is not in git) and `static-api.tar.gz` (the previous export). Each run rebuilds the current season's store from the tracked raw logs, keeps finished games and past injury days from the previous export (`--keep-existing`), refreshes the rest and saves the export back; then it builds the frontend, packs the closed seasons' per-game files into bundles in the deployed copy only (`scripts/ops/bundle_static_site.py`, about 13,100 files down to 2,900; Cloudflare Pages allows 20,000 per deployment) and uploads to the Cloudflare Pages project `nbamodel`, which sends only changed files. Hosting, DNS and the deploy token: [cloud_services.md](cloud_services.md). Ranks and player profiles (about 1,600 files, 160 MB) are written again only when their inputs changed or 24 hours passed (`api/_export_state.json`): the current season's ranks and the profiles of players with a current-season game follow its final games, closed-season ranks and the other profiles the closed-season stores; a run without new results writes about 40 files. The workflow caches `frontend/node_modules` by lockfile hash and drops macOS `._*` files from the restored archives.
   - New games: the cloud cannot reach stats.nba.com, so before the store build `scripts/ops/fetch_espn_extras.py` writes play-by-play (mapped onto the PlayByPlayV3 layout by `src/ingestion/espn_play_by_play.py` and built by the shared `src/processing/pbp_payload.py`), arena and officials from ESPN for finished games the export lacks; quarter scores, moments and per-quarter lines then come out as for local games.
   - Live documents: the few files that change between builds (current paper ledger, today's injury report, today's and tomorrow's predictions and injury changes, data-sync stamps, `site.json`) are also stored in the Cloudflare Worker (`cloudflare/live-relay/src/docs.js`), and the site asks there first (`LIVE_PREFIXES` in `staticData.ts` and `build_static_site.py`). `pages.yml` uploads them after deploying; between builds `snapshot.yml` (dispatched by the Worker cron around tip-offs and hourly on game days) runs `scripts/ops/live_docs.py refresh`, which compares the Worker's `site.json` with its checkout: the ledger part when the ledger has more frozen predictions than `ledger_games`, the injury part when the newest official report's fingerprint (listed games, teams not yet submitted, player statuses; `pages_stale.py`) differs or the day changed. NBA republishes the report every 15 minutes, mostly unchanged, so most new reports change nothing. Snapshot then writes the pick'em odds (`sync_supabase.py --odds-only`) and starts a Pages build only when the Worker could not be updated.
   - Limits: ESPN play-by-play differs slightly from stats.nba.com in per-quarter attempt and foul counts. Trade impact values the cloud cannot compute are carried over from the previous export.
4. **Telegram notifications**: `scripts/ops/notify_telegram.py` messages the owner when `snapshot.yml` commits new ledger rows (pick, probability, score, players out), when `morning-sync.yml` adds finished games (each graded against its frozen call, plus the season accuracy), and when either workflow fails. It reads the `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` repository secrets, compares against the commit the run started from, and never fails a run.
5. **Live scores (Cloudflare Worker)**: ESPN refuses browsers, so `cloudflare/live-relay/src/index.js` (deployed as `nba-live` on workers.dev, free tier 100,000 requests a day) fetches ESPN's scoreboard and game summary server side, adds CORS, turns away browsers on other websites (only nbamodel.app, www.nbamodel.app, the Pages project's own addresses and localhost are allowed) and caches each answer for 3 seconds (7 days for finished-game requests marked `final=1`). Pages get live data from a single Durable Object hub (`cloudflare/live-relay/src/hub.js`) over one WebSocket each: the open game, the fixture list's scoreboard and the day's box scores for Draft and StatPick. The hub fetches ESPN once for every viewer and sends only what changed, so requests no longer grow with viewers; polling the relay (5 s list, 3 s game, 30 s Draft) is only the fallback. Details in [live_data_flow.md](live_data_flow.md). Nothing is committed or rebuilt during a game. Locally, `scripts/start_all.sh` also starts the replay mock `scripts/ops/mock_live_espn.py` (port 8010), which the localhost-only Mock Live page in the sidebar shows; that page can switch the fixture list of the current browser tab to the mock.
6. **Pick'em (Supabase)**: signed-in users (Google or e-mail link) put coins on a game's winner or handicap before tip-off, from the "Tahmin" tab of a game's detail page; the Prediction Game page lists open games and the user's picks, and the Leaderboard page ranks coins won across the three games (`coin_leaderboard_weekly`, `supabase/migrations/0008_coin_leaderboard.sql`). Supabase (Postgres, free tier) holds only the game tables (`games`, `profiles`, `picks`, `spread_picks`, the draft and stat pick tables, `favorites`; `supabase/README.md`); full game data stays in the SQLite stores and the static site. Every user starts with 100 coins plus 10 a day; a pick stakes 1 to 200 coins (at most the balance; cap since `0011_stat_pick_cooldown_and_stake_cap.sql`) at odds of 1 / the model's probability, frozen at the moment of the pick, final, closed at tip-off; the database sets the odds and refuses anything else. A handicap pick (`spread_picks`, `supabase/migrations/0010_handicap_picks.sql`) works the same way on the model's own score margin: the side behind gets the margin's whole part + 0.5 (no market data), the odds are 1 / the model's chance of covering under the walk-forward margin error, and line and odds are frozen at the pick. After each export `pages.yml` runs `scripts/ops/sync_supabase.py --site site/api`, which upserts only games from yesterday to a week ahead (tip-off, score, winner) and the model's probability and handicap line (ledger pre-tip record, else the fresh prediction file) with the `SUPABASE_SECRET_KEY` repository secret; between builds `snapshot.yml` runs it with `--odds-only` (model columns of today's and tomorrow's games, after a new ledger record or prediction). Payouts do not wait for that: the Cloudflare Worker's cron trigger (every 5 minutes) runs the settle job (`cloudflare/live-relay/src/settle.js`, same rules as `scripts/ops/settle_supabase.py`), which writes ESPN's final score and winner to games that started without a result yet, and balances, being computed from results, pay out at once. The browser holds only the publishable key (`frontend/src/lib/supabase.ts`).
7. **Daily draft (Supabase)**: each day a signed-in user picks 5 players of any position; a player scores his ESPN fantasy points (standard points scoring) times a multiplier, 45 / his ESPN fantasy average over the last 15 games, between 1.0x and 3.0x, frozen when he is added. Each player locks at his own game's tip-off. `sync_supabase.py` writes the pool for today and tomorrow (at least 5 games and 10 minutes a game) from the season store's box scores; the settle job writes the final fantasy points once per game from ESPN's final box score (live points are computed in the browser from the hub's box score broadcast, never written), and pays percentile coin prizes (top 1% 100 down to top 50% 10) once a day's games are over.
8. **Stat picks (Supabase)**: each day a signed-in user picks one player of the draft pool per target (25+ points, 7+ rebounds, 7+ assists, 3+ threes), four different players, free to enter; each pick locks at its player's tip-off and freezes a rarity multiplier (1.0x for a player averaging at least 80% of the target over his last 15 games, up to 4.0x for rarer ones; `0012_stat_pick_rarity_multiplier.sql`). `sync_supabase.py` adds each pool player's last-15 averages for the four stats; the settle job writes the four stats with the fantasy points and, once a day's picked games are over, pays 15 coins for 3 hits and 50 for 4, times the average multiplier of the hitting picks (up to 60 and 200; `settle_stat_picks()`).
