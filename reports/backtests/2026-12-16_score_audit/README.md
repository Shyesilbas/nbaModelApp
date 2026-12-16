# SCORE Audit: OOF Residual Correction, Live-Like Roster Availability, and Margin Simplification

**Date:** 2026-12-16 · **Status:** promoted in `v17` (`reports/evaluation/training_run_20261216_194733.md`) · **Seed:** 42 · **Bootstrap:** 10,000 date-block resamples · **Code:** [`code/run_audit.py`](code/run_audit.py) · **Numbers:** [`results.json`](results.json)

## Questions

1. **OOF residual correction (`ridge_total`, `ridge_margin`):** `ridge_margin` refits `is_playoff`, `home_b2b`, `away_b2b`, `home_rest_advantage`, `away_rest_advantage` on OOF residuals even though `margin_model` already includes `IS_B2B`, `OPP_IS_B2B`, `DAYS_REST`, `OPP_DAYS_REST`. Does removing `ridge_margin` improve Margin MAE? And for `ridge_total`, does keeping only `is_playoff` (the one large coefficient, `+6.67`) beat the 5-feature residual layer and the last-10 baseline?
2. **Live-like roster availability (`carry_forward` vs `box_score`):** How much do Total and Margin MAE degrade when served under the live default ("whoever played the previous game plays", no injury report) instead of each game's own box score? Does retraining on `carry_forward` improve live-like MAE?
3. **Margin feature simplification (11 vs 9):** Parallel to `../2026-12-16_win_feature_audit/`, do `ABS_DIFF` and `ROT_CONTINUITY_DIFF` earn their place in `margin_model`?

## Method

Same 5-season expanding walk-forward as `scripts/walk_forward_benchmark.py` (`2021-22`..`2025-26`, 6,276 unseen games), standardized `RidgeCV` sub-models, paired date-block bootstrap (10,000 resamples, seed 42). The locked season `2026-27` is not read; nothing under `models/production/` is written.

## Results

### 1. OOF Residual Correction (box-score features)

| Variant | Total MAE | Margin MAE | Diff vs Reference (95% CI) | Seasons Better |
|---|---:|---:|---|---:|
| Production (`ridge_total` 5 feat + `ridge_margin` 5 feat) | 14.8724 | 10.8472 | reference | - |
| Raw Ridge (no OOF correction) | 14.9016 | **10.8111** | Margin vs prod: **-0.0361** `[-0.0647, -0.0075]` | 3/5 |
| `ridge_total` (`is_playoff` only) | **14.8429** | - | Total vs prod: **-0.0295** `[-0.0503, -0.0088]` | 4/5 |
| `ridge_total` (`is_playoff` only) vs Last-10 (`14.9533`) | **14.8429** | - | Total vs last-10: **-0.1104** `[-0.1838, -0.0360]` | **5/5** |
| Raw Margin vs Last-10 (`11.4137`) | - | **10.8111** | Margin vs last-10: **-0.6026** `[-0.7073, -0.4955]` | **5/5** |

- Removing `ridge_margin` significantly improves Margin MAE by `-0.0361` pts (CI entirely below zero), and also improves live-like serve Margin MAE (`10.9436` vs `10.9716`, diff `-0.0280`, CI `[-0.0570, +0.0003]`).
- Simplifying `ridge_total` to `is_playoff` only significantly beats the 5-feature `ridge_total` (`-0.0295`, 4/5 seasons) and pushes Total MAE significantly below the last-10 baseline across all 5 seasons (`-0.1104`, CI `[-0.1838, -0.0360]`, 5/5 seasons).

### 2. Live-Like Roster Availability (`carry_forward`, no injury report)

| Variant | Total MAE (OOF) | Margin MAE (raw) | Margin MAE (OOF) |
|---|---:|---:|---:|
| Box-score train & test (upper bound) | 14.8724 | 10.8111 | 10.8472 |
| Box-score model, served with `carry_forward` | 14.8731 | 10.9436 | 10.9716 |
| Retrained & tested on `carry_forward` | 14.8638 | **10.9011** | 10.9444 |
| No roster features | 14.8719 | 10.9716 | 11.0113 |
| Last-10 baseline | 14.9533 | 11.4137 | 11.4137 |

- **Total:** virtually zero look-ahead gap (`14.8724` vs `14.8731`); `ABS_DELTA` barely moves total points (`no_roster` `14.8719`).
- **Margin:** serving the box-score model with `carry_forward` moves raw Margin MAE from `10.8111` to `10.9436` (still `-0.4701` better than last-10, 5/5 seasons). Retraining on `carry_forward` improves live-like Margin MAE to `10.9011` (diff `-0.0424` vs `live_serve`, CI `[-0.0687, -0.0164]`, 5/5 seasons; `-0.0705` vs `no_roster`, CI `[-0.1132, -0.0262]`, 5/5 seasons). As with WIN, live serving also has the injury report on top of `carry_forward`, so live availability sits between `carry_forward` and box-score.

### 3. Margin Feature Simplification (raw Ridge)

| Feature Set | Box-score MAE | Diff vs 11 (95% CI) | `carry_forward` MAE | Diff vs 11 (95% CI) |
|---|---:|---|---:|---|
| Production, 11 | 10.8111 | reference | 10.9011 | reference |
| Drop `ABS_DIFF`, 10 | 10.8149 | +0.0038 `[+0.0001, +0.0075]` (0/5) | 10.9017 | +0.0005 `[-0.0034, +0.0044]` (3/5) |
| Drop `ROT_CONTINUITY_DIFF`, 10 | 10.8105 | -0.0006 `[-0.0024, +0.0011]` (4/5) | 10.9000 | -0.0011 `[-0.0037, +0.0016]` (4/5) |
| Drop both, 9 | 10.8174 | +0.0063 `[-0.0008, +0.0133]` (0/5) | 10.8940 | -0.0071 `[-0.0167, +0.0025]` (3/5) |

## Decisions

1. **Promoted in `v17`:** Retired `score_model_ridge_margin.pkl` (significant `-0.0361` Margin MAE gain) and restricted `score_model_ridge_total.pkl` to `is_playoff` only (significant `-0.0295` Total MAE gain over `v16`, beating last-10 significantly in 5/5 seasons). Promoted via `scripts/retrain_pipeline.py --promote` (`reports/evaluation/training_run_20261216_194733.md`).
2. **Keep `ABS_DIFF` in SCORE margin:** Unlike WIN, dropping `ABS_DIFF` slightly hurts box-score Margin MAE (`+0.0038`, 0/5 seasons better) and is neutral on `carry_forward`. Keep the 11-feature margin set unless paired with a `carry_forward` retrain.
3. **Trainer safety & hygiene applied immediately (non-breaking):** `ScoreModelTrainer.resolve_dataset_files()` now defaults to manifest seasons (preventing accidental reads of locked `2026-27`), and dead code (`apply_player_projection_enrichment`, unused `score_oof_margins.parquet` export, unused `margin_extra_features`) is removed.
