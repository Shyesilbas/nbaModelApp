# SCORE total: shrink to last-10 and in-season drift correction (2026-12-10)

Question: the 2026-27 paper ledger (monitoring only) shows the live total about 3.8 points high and more spread out than the
last-10 points baseline (MAE 15.55 vs 15.08, CI includes 0). Would either of two post-processing fixes have helped on the
unseen historical seasons?

Code: `code/total_shrink.py`; numbers: `results.json`. The locked 2026-27 season was not loaded and did not pick anything.
Nothing shipped; no model or production file changed.

## Candidates
- **shrink**: total = w x model + (1 - w) x last-10 total, w fit by least squares on the earlier folds' out-of-sample predictions only.
- **drift**: subtract 0.5 x the mean signed error of the league's previous 150 finished games (strictly earlier dates). N and k fixed before the run.
- **both**: drift applied on top of shrink.

## Result (walk-forward, models refit per fold, 2022-23..2025-26, 5,020 games)
Pooled MAE: model 14.917, last-10 15.038, shrink 14.924, drift 14.899, both 14.916.

| Candidate - model | Mean | 95% CI (date-block bootstrap, seed 42) |
|---|---:|---|
| shrink | +0.007 | [-0.031, +0.046] |
| drift | -0.018 | [-0.046, +0.009] |
| both | -0.001 | [-0.051, +0.049] |

The fitted shrink weight moved from 0.35 to 0.65 across folds; the model alone already beats last-10 by -0.120 [-0.203, -0.037].
Drift helped in 3 of 4 seasons by at most 0.06 and lost 0.01 in 2024-25. Confirming a 0.018 gain at 80% power needs about
225,000 games (paired SD about 3.05).

## Decision
No gain, not adopted. Historical model bias was below 1 point per season (-0.43 .. +0.78), so the 2026-27 overshoot is
mostly this season's lower league scoring (the last-10 baseline is also +2.5 high). Keep watching the ledger; revisit only
if the bias persists through the regular season.
