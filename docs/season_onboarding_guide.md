# NBA Season Onboarding & Bootstrapping Guide

This runbook documents the complete end-to-end command sequence required to ingest, process, audit, and bootstrap a new NBA season (e.g. `2025-26` or `2026-27`) into the production prediction pipeline and frontend application.

---

## The Complete Bootstrapping Workflow

To onboard a season from scratch, execute the following commands sequentially from the project root:

```mermaid
graph TD
    A["1. Bulk Ingest Raw Data (Schedule & Boxscores)"] --> B["2. Discover Core Rosters & Importance Ranks"]
    B --> C["3. Extract Observed Trade Affiliations (Stints)"]
    C --> D["4. Bootstrap Features & Model-Ready Datasets"]
    D --> E["5. Compile High-Speed Frontend SQLite Store"]
    E --> F["6. Run Structural & Path Refactor Audits"]
    F --> G["7. Build Play-by-Play Cache (Optional)"]
```

---

### Step 1: Bulk Ingest Raw Boxscores & Schedule
Fetches the season schedule, team logs, player logs, and traditional box scores from the official NBA API:
```bash
PYTHONPATH=. python3 main.py --season YYYY-YY --update-data
```
- **What it does**: Pulls all raw data via `LeagueGameLog` with randomized jitter and exponential backoff, storing raw outputs under `data/season=YYYY-YY/raw/`.

---

### Step 2: Discover Core Rosters & Player Importance Scores
Identifies franchise stars (`IS_TOP3_CORE`) and primary rotation players (`IS_TOP5_CORE`):
```bash
PYTHONPATH=. python3 main.py --season YYYY-YY --run-roster-analysis
```
- **What it does**: Generates roster tables, calculates player Importance Scores, and writes `data/season=YYYY-YY/analysis/core_players.csv`.
- **Output Report**: Emits a markdown audit under `reports/operations/season=YYYY-YY/roster_analysis.md`.

---

### Step 2b: Build the Opening Elo (new season only)
Sets each team's starting Elo from last season's chained Elo (75% kept) plus the talent of the signed roster:
```bash
PYTHONPATH=. python3 scripts/feature_engineering/build_initial_season_elo.py --season YYYY-YY          # dry run
PYTHONPATH=. python3 scripts/feature_engineering/build_initial_season_elo.py --season YYYY-YY --write  # save
```
- **Needs**: `data/season=YYYY-YY/analysis/team_rosters.csv` holding the signed roster (one row per player and team) and `raw/player_games.csv` of the two previous seasons.
- **What it does**: Player rating = Hollinger game score of the last two seasons shrunk by games played; team talent = star-weighted top 8; writes `data/season=YYYY-YY/analysis/team_elo_initial.json` (tracked bootstrap file, ask before overwriting).
- **Without the file**: the latest season on disk builds the same ratings on the fly when its roster exists; otherwise it falls back to the plain chain with no roster information. Earlier seasons always use the plain chain, as in training.
- **Evidence**: `reports/backtests/2026-10-24_roster_elo_adjustment/README.md`.

---

### Step 3: Extract Observed Trade Affiliations (Stints)
Reconstructs player-team affiliation timelines to eliminate trade leakage:
```bash
PYTHONPATH=. python3 scripts/ingest/build_observed_affiliation_events.py --season YYYY-YY
```
- **What it does**: Outputs transaction stint timelines to `data/season=YYYY-YY/analysis/observed_affiliation_events.csv`.

---

### Step 4: Bootstrap Features & Model-Ready Datasets
Calculates rolling metrics, creates V3 team datasets, and packages initial season context:
```bash
PYTHONPATH=. python3 main.py --season YYYY-YY --bootstrap-season
```
- **What it does**: 
  1. Generates 5/10/20-game rolling team and player features.
  2. Assembles `team_model_ready_{YYYY_YY}.csv` with Dean Oliver Four Factors and Continuous Elo ratings.
  3. Writes season manifests to `data/manifests/`.

---

### Step 5: Build the Frontend Store
Builds the SQLite files the API serves the frontend from:
```bash
PYTHONPATH=. python3 scripts/build_frontend_store.py --season YYYY-YY
```
- **What it does**: Writes `data/frontend_store/season_YYYY_YY.db` (games, box scores, details, player logs, PBP moments, rosters) and refreshes `global.db`. The previous season is sealed automatically once its Finals are decided; `--update-data` keeps the new season's file current.

---

### Step 6: Run Quality Control & Structural Audits
Verifies that all required files exist and paths conform to the season-scoped architecture:
```bash
PYTHONPATH=. python3 scripts/audit/validate_project_structure.py && PYTHONPATH=. python3 scripts/audit/validate_season_path_refactor.py
```
- **What it does**: Validates path resolutions, schema completeness, and production artifact integrity.

---

### Step 7: Build Play-by-Play Cache (Optional)
Generates enriched play-by-play timelines (quarter scores, running player totals, highlight badges):
```bash
# Preview games without API calls
PYTHONPATH=. python3 scripts/build_play_by_play.py --season YYYY-YY --dry-run

# Ingest and cache playoff / Finals games
PYTHONPATH=. python3 scripts/build_play_by_play.py --season YYYY-YY --season-type "NBA Finals"
```
- **What it does**: Writes source caches to `data/season=YYYY-YY/raw/play_by_play/{GAME_ID}.json`. The frontend store condenses them into PBP moments on its next build.
- **Lineups from play-by-play**: `PYTHONPATH=. python3 scripts/build_pbp_lineups.py --season YYYY-YY [--limit N] [--dry-run]` (also `main.py --build-pbp-lineups`) builds stints and on-court player games from the cached play-by-play, with a box score quality check (`processed/pbp_stints.csv`, `pbp_player_games.csv`, `pbp_game_quality.csv`; no API calls).
- **Season highs on built stores**: `PYTHONPATH=. python3 scripts/backfill_season_highs.py` adds the `season_highs` document to season stores built before it existed, without a full rebuild.

---

## Verifying Frontend Delivery

After completing the steps above:
1. Start the stack: `./scripts/start_all.sh`
2. Open the dashboard at `http://localhost:5173`.
3. Check the **Predictions** view:
   - Games should be paginated cleanly week-by-week using the new calendar dropdown navigator.
   - Network payloads should remain minimal (~25 KB per week).
