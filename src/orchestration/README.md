# Orchestration Domain

Coordinates CLI command dispatch, multi-stage feature generation pipelines, season onboarding workflows, and post-update frontend view refreshes.

> [!NOTE]
> **Related Documentation & Runbooks:**
> - **Architecture Deep Dives:** [`docs/season_onboarding_guide.md`](../../docs/season_onboarding_guide.md) · [`docs/pipeline_overview.md`](../../docs/pipeline_overview.md)
> - **Key Entry Points:** [`pipeline_orchestrator.py`](pipeline_orchestrator.py) · [`pipeline_workflows.py`](pipeline_workflows.py) · [`pipeline_runner.py`](pipeline_runner.py) · [`feature_pipeline.py`](feature_pipeline.py) · [`refresh_current_season_views.py`](refresh_current_season_views.py) · [`pipeline_reports.py`](pipeline_reports.py) · [`roster_report.py`](roster_report.py)

## Business Rules & Invariants
- **Single Flag Dispatch (`PipelineOrchestrator`):** `main.py` delegates CLI flags (`--update-data`, `--bootstrap-season`, `--sync-pipeline`, `--build-frontend-store`, `--train-win-model`, `--train-score-models`, `--train-player-models`, etc.) through `PipelineOrchestrator.dispatch()` to workflow handlers in [`pipeline_workflows.py`](pipeline_workflows.py). `main.py` refuses two command flags in one run; with none it runs the feature pipeline ([`feature_pipeline.py`](feature_pipeline.py)), and `--run-roster-analysis` goes to [`roster_report.py`](roster_report.py).
- **Shared Pipeline Steps (`PipelineRunner`):** feature sync (returns a `PipelineResult` with row counts for the sync report), model-ready v2/v3 builds, schedule context and game results, shared by the workflows and `src/ingestion/update_data_service.py`. In `--update-data` the feature sync, game results, v2 dataset and schedule context raise on failure and stop the run; the v3 rebuild (8b), player movement refresh (9a) and live view refresh (9b) only print a warning and continue. `sync_features` falls back to an empty player feature table when the player feature build fails.
- **Post-Update View Refresh:** `refresh_current_season_views` runs as step 9b of `--update-data` (and by hand via `scripts/refresh_current_season_views.py`) to rebuild the live display roster (`build_live_roster`) and the active season's SQLite store plus `global.db`, without touching sealed seasons or frozen bootstrap files.
- **Change rule:** New CLI pipeline workflows belong in [`pipeline_workflows.py`](pipeline_workflows.py) and `PipelineOrchestrator` rather than embedding business logic directly in `main.py`.
