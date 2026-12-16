# WIN Audit: Feature-Set Simplification and Training-Row Perspective

**Date:** 2026-12-16 · **Status:** measured, nothing promoted · **Seed:** 42 · **Bootstrap:** 10,000 date-block resamples · **Code:** [`code/run_audit.py`](code/run_audit.py) · **Numbers:** [`results.json`](results.json)

## Questions

1. Do `ABS_DIFF` and `ROT_CONTINUITY_DIFF` still earn their place? The 2026-10-25 record (`../2026-10-25_win_rotation_continuity/`) found a 10-feature set without `ABS_DIFF` equal to the 11 shipped features, and the `v15` coefficient of `ROT_CONTINUITY_DIFF` is `-0.016` (it was `+0.073` in the `v12` run: an unstable sign).
2. Does `scripts/walk_forward_benchmark.py` measure the model the trainer ships? The benchmark fitted on home rows only; `src/training/win_trainer.py` fits on both team rows of every game.

## Method

Expanding walk-forward 2021-22..2025-26 (6,276 games), scored on home rows, production estimator (uncalibrated logistic regression). Each feature set is scored with box-score roster features (as in training) and under the live default "whoever played the previous game plays" (carry-forward, no injury report), retrained on that default. Differences are paired against the 11 shipped features in the same mode. The locked season 2026-27 is not read; nothing under `models/production/` is written.

## Results (Brier, pooled)

| Feature set | Box score | Diff vs 11 (95% CI) | Live-like | Diff vs 11 (95% CI) |
|---|---:|---|---:|---|
| Production, 11 | 0.20981 | | 0.21242 | |
| Without `ABS_DIFF`, 10 | 0.20982 | +0.00001 [-0.00012, +0.00014] | 0.21239 | -0.00003 [-0.00024, +0.00019] |
| Without `ROT_CONTINUITY_DIFF`, 10 | 0.20976 | -0.00005 [-0.00018, +0.00007] | 0.21242 | +0.00000 [-0.00010, +0.00010] |
| Without both, 9 | 0.20984 | +0.00003 [-0.00020, +0.00025] | 0.21220 | -0.00022 [-0.00057, +0.00013] |

Training perspective, 11 features, box score: home rows only `0.20981`, both team rows `0.20943`, difference `-0.00038` [-0.00064, -0.00013]. Most of it comes from the first fold (2021-22, one training season: `0.2156` -> `0.2136`); from 2023-24 on the two agree within `0.0001`.

## Decisions

1. **Simplification:** the 9-feature set is indistinguishable from the 11 shipped features in both modes (no interval excludes zero). It is the simplification candidate for the next release retrain (two fewer roster inputs to build live, no unstable coefficient). Not promoted now: the gain is nil and a promotion needs a release bump through `scripts/retrain_pipeline.py`. Recorded in `docs/reports/models/win_probability_model.md`.
2. **Benchmark alignment:** `scripts/walk_forward_benchmark.py` and `scripts/win_learning_curve.py` now fit WIN on both team rows, as the trainer does. The generated reports moved from Brier `0.2098` to `0.2094` (live-like `0.2135` to `0.2131`); the production model did not change.
