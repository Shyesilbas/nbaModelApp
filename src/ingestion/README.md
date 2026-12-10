# Ingestion Domain

Fetches raw NBA game logs, schedules, box scores, confirmed starting lineups, player transactions, and official NBA injury reports with rate-limit backoff and atomic disk writes.

> [!NOTE]
> **Related Documentation & Runbooks:**
> - **Architecture Deep Dives:** [`docs/pipeline_overview.md`](../../docs/pipeline_overview.md) · [`docs/season_onboarding_guide.md`](../../docs/season_onboarding_guide.md)
> - **Key Entry Points:** [`update_data_service.py`](update_data_service.py) · [`nba_api_client.py`](nba_api_client.py) · [`espn_games_fetcher.py`](espn_games_fetcher.py) · [`nba_injury_report.py`](nba_injury_report.py) · [`starters_fetcher.py`](starters_fetcher.py) · [`boxscore_service.py`](boxscore_service.py) · [`atomic_io.py`](atomic_io.py) · [`ingest_transactions.py`](ingest_transactions.py)

## Business Rules & Invariants
- **Crash-Safe Atomic Writes:** All ingestion CSV and text writes must pass through `write_csv_atomic` or `write_text_atomic` (temp file + `os.replace`) after schema checks so partial downloads never corrupt existing raw files.
- **Rate-Limit Resilience:** Every external `nba_api` request goes through `call_nba_api` with randomized jitter (`0.6-1.2s`), 120s timeout, and exponential backoff (`max_retries = 5`), keeping default `nba_api` headers to avoid CDN blocks.
- **Cloud Ingestion Parity (`espn_games_fetcher.py`):** GitHub Actions morning sync (`scripts/ops/cloud_morning_sync.py`) fetches completed games, starters, and play-by-play from ESPN's public JSON API (`site.api.espn.com`) because `stats.nba.com` blocks datacenter IPs; outputs enforce the same contracts (`check_team_games`, `check_player_games`) and canonical NBA IDs.
- **Moved Games in the Cloud (`espn_schedule.py`):** the morning sync runs `reschedule_from_espn`: rows from today -3 to +7 days take ESPN's date and tip-off, matched by (home, away) pair in tip-off order; pairs whose counts differ stay. `fill_cup_knockouts` names NBA Cup placeholders. Games the schedule lacks (added later by the NBA, the NBA Cup final) are added by `add_unscheduled_games` with IDs `00{2|6}{yy}9NNNN`; a local ScheduleLeagueV2 refresh keeps those IDs (`keep_espn_added_rows`).
- **ESPN Play-by-Play for the Static Demo (`espn_play_by_play.py`):** ESPN plays mapped onto the PlayByPlayV3 layout and built by `payload_from_actions`; `fetch_espn_extras` also writes arena and officials (`raw/game_summaries`).
- **Local Catch-Up (`scripts/ops/local_catch_up.py`):** box scores, the play-by-play cache and the frontend store are gitignored, so the cloud sync never reaches the app by itself; with `NBA_AUTO_CATCH_UP=1` (set by `scripts/start_all.sh`) the API (`src/api/services/data_sync.py`) runs it at startup and every 30 minutes. It fast-forwards the branch, restoring cloud-published files the in-app refresh rewrote when they would block the pull and hold no game the cloud lacks, then rebuilds the store first (scores) and again after box scores and play-by-play. The fixtures page polls `GET /frontend-data-api/data-sync` and reloads when the store changes (log: `logs/local_catch_up.log`).
- **Starter Flag Recovery:** `LeagueGameLog` omits starter indicators; `fetch_game_starters` and `collect_starters` query `BoxScoreTraditionalV3` via `fetch_boxscore_v3_frames` and append `player_starters.csv` alongside `player_games.csv`.
- **Official Injury Report Parsing:** `InjuryReport` (`fetch_report`, `parse_report`, `to_overrides`) fetches and parses official NBA PDF injury bulletins into deterministic status overrides (`OUT`, `DOUBTFUL`, `QUESTIONABLE`, `PROBABLE`) for live inference.
- **Change rule:** Never re-fetch completed historical seasons unless explicitly requested; incremental updates via `UpdateDataService` must detect only missing completed game IDs and preserve raw source semantics.

## Raw Data Outputs Owned
- `data/season=<YYYY-YY>/raw/`: `team_games.csv`, `player_games.csv`, `player_starters.csv`, `schedule.csv`, `finals_schedule.csv`, `boxscores/{team_boxscores,player_boxscores}.csv`, `play_by_play/`.
- `data/reference/`: `player_movement.csv` (updated by `ingest_transactions`).
