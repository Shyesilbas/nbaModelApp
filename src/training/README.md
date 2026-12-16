# Training Domain

Trains WIN, SCORE, and PLAYER production models from YAML feature contracts and training manifests while enforcing pre-fit collinearity guards, expanding-window validation, and provenance tracking.

> [!NOTE]
> **Related Documentation & Runbooks:**
> - **Architecture Deep Dives:** [`docs/reports/models/win_probability_model.md`](../../docs/reports/models/win_probability_model.md) · [`docs/artifact_registry.md`](../../docs/artifact_registry.md) · [`docs/reporting_and_validation_guide.md`](../../docs/reporting_and_validation_guide.md)
> - **Key Entry Points:** [`win_trainer.py`](win_trainer.py) · [`score_trainer.py`](score_trainer.py) · [`player_trainer.py`](player_trainer.py) · [`feature_contract.py`](feature_contract.py) · [`feature_guards.py`](feature_guards.py) · [`training_manifest.py`](training_manifest.py) · [`validation_utils.py`](validation_utils.py) · [`segment_evaluation.py`](segment_evaluation.py) · [`provenance.py`](provenance.py)

## Business Rules & Invariants
- **Feature Contract Enforcement:** `FeatureContract` (`load_feature_contract`) binds trainers to explicit ordered feature lists in `config/features/{win,score,player}.yaml` (WIN and PLAYER: a `features` list; `tests/test_training_contracts.py` checks WIN against `win_features.json`), failing fast (`FeatureContractError`) on missing or mismatched columns.
- **Pre-Fit Feature Matrix Guards:** `check_feature_matrix` blocks or warns on constant columns, `>50%` missingness, near-duplicate pairs (`NEAR_DUPLICATE_ABS_CORR = 0.98`), and exact linear combinations (`LINEAR_DEPENDENCE_R2 = 0.9999` via `linear_dependent_features`).
- **Temporal & Expanding-Window Splits:** `expanding_window_date_splits`, `season_holdout_train_test_split`, and `chronological_train_test_split` enforce strict chronological ordering. Seasons come only from `config/training_manifest.yaml` (train 2020-21 to 2023-24, calibration 2024-25, validation 2025-26, then a refit on all eligible rows); the locked season `2026-27` is not listed, so it never enters training or tuning. `WinModelTrainer` without explicit files reads the same manifest seasons, never a glob over `data/training/`.
- **Production Model Architectures (`v16`):**
  - `WinModelTrainer`: Uncalibrated `LogisticRegression` (`SimpleImputer` + `StandardScaler`), 11 features.
  - `ScoreModelTrainer`: Ridge pace (2), home/away offensive rating (4 each), margin (11), temporal OOF residual corrections, and split regular/playoff 80% conformal radii on actual points.
  - `PlayerModelTrainer`: LightGBM (`objective: l1`, median) per target (`pts`, `reb`, `ast`), 24 features with `rotation_availability: carry_forward`.
- **Provenance & Manifest Governance:** `load_training_manifest` validates `TrainingManifest` seasons and promotion thresholds (`promotion_thresholds`, used by `scripts/retrain_pipeline.py`); `build_training_provenance` hashes input datasets (`sha256_file`) into metadata JSONs.
- **Change rule:** Never promote experimental artifacts into `models/production/` without passing multi-season walk-forward skill gates and regenerating benchmark reports via `scripts/refresh_reports.py`.
