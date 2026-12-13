# Analysis Domain

Discovers core team rotation players, applies official player movements (trades, signings, waivers) to season rosters, and refreshes live display rosters for the active season.

> [!NOTE]
> **Related Documentation & Runbooks:**
> - **Architecture Deep Dives:** [`docs/season_onboarding_guide.md`](../../docs/season_onboarding_guide.md) · [`docs/project_status.md`](../../docs/project_status.md)
> - **Key Entry Points:** [`roster_analysis.py`](roster_analysis.py) · [`roster_transactions.py`](roster_transactions.py) · [`live_roster_refresh.py`](live_roster_refresh.py)

## Business Rules & Invariants
- **Bootstrap Roster vs Live Roster Isolation:** Bootstrap rosters (`analysis/team_rosters.csv` and `analysis/core_players.csv`) are built at season start and tracked in git for `2026-27`. Predictions read the bootstrap roster with movements replayed to the game date (`roster_as_of`, used by `src/features/roster_absence.py` and `src/api/services/player_projection.py`). `build_live_roster` writes display updates only to `analysis/team_rosters_live.csv`; it runs in the cloud morning sync (`scripts/ops/cloud_morning_sync.py`), in `refresh_current_season_views` after a local update and in the API's game refresh.
- **Regular-Season Filtering:** `_regular_season_games` includes only regular-season logs (`002` game ID prefix or `SEASON_TYPE == "regular season"`), excluding preseason noise from rotation importance calculations.
- **Chronological Movement Replay:** `load_season_movements`, `apply_movements`, and `roster_as_of` apply trades, signings, and waivers from `data/reference/player_movement.csv` chronologically up to a target date.
- **Accent-Folded Name Matching:** `normalize_player_name` ensures consistent player resolution across official injury PDFs, transaction feeds, and box score tables.
- **Change rule:** Never overwrite `data/season=2026-27/analysis/team_rosters.csv`, `core_players.csv`, or `team_elo_initial.json` automatically during daily refresh jobs.

## Analysis Artifacts Owned
- `data/season=<YYYY-YY>/analysis/`: `core_players.csv`, `team_rosters.csv`, `multi_team_players.csv`, `star_candidates.csv`, `player_name_lookup.csv` (roster analysis, `main.py --run-roster-analysis`), `team_rosters_live.csv` (`build_live_roster`).
- Written elsewhere into the same folder: `team_elo_initial.json` (`scripts/feature_engineering/build_initial_season_elo.py`) and `observed_affiliation_events.csv` (`scripts/ingest/build_observed_affiliation_events.py`).
