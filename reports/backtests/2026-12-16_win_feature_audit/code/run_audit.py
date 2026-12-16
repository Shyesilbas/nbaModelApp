#!/usr/bin/env python3
"""WIN model audit: feature-set simplification and training-row perspective.

Questions:
1. Do ABS_DIFF and ROT_CONTINUITY_DIFF still earn their place next to the other two roster
   features? The 2026-10-25 record found a 10-feature set without ABS_DIFF equal to the shipped
   11 features, and the v15 coefficient of ROT_CONTINUITY_DIFF is close to zero.
2. Does the walk-forward benchmark (fits on home rows only) measure the same model the trainer
   ships (src/training/win_trainer.py fits on both team rows of every game)?

Every variant is scored on the same expanding walk-forward as scripts/walk_forward_benchmark.py
(2021-22..2025-26, home rows), twice: with box-score roster features (as in training) and with
the live default "whoever played the previous game plays" (carry-forward, no injury report),
retrained on that default. Paired date-block bootstrap vs the production feature set.
Nothing under models/production/ is written and the locked season 2026-27 is not read.

Usage: PYTHONPATH=. python3 reports/backtests/2026-12-16_win_feature_audit/code/run_audit.py
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss, log_loss
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT))

from scripts.walk_forward_benchmark import _carry_forward_frame, load_dataset  # noqa: E402
from src.evaluation.bootstrap import paired_block_bootstrap  # noqa: E402

SEED = 42
N_BOOT = 10000
OUT_DIR = Path(__file__).resolve().parents[1]


def pipeline() -> Pipeline:
    """Same estimator as production (uncalibrated logistic regression)."""
    return Pipeline([
        ("imputer", SimpleImputer(strategy="mean")),
        ("scaler", StandardScaler()),
        ("clf", LogisticRegression(max_iter=1000, random_state=SEED)),
    ])


def main() -> int:
    prod = json.loads((ROOT / "models/production/win_features.json").read_text())
    variants = {
        "production_11": prod,
        "drop_abs_diff_10": [f for f in prod if f != "ABS_DIFF"],
        "drop_rot_continuity_10": [f for f in prod if f != "ROT_CONTINUITY_DIFF"],
        "drop_both_9": [f for f in prod if f not in ("ABS_DIFF", "ROT_CONTINUITY_DIFF")],
    }
    data = load_dataset()
    data_cf = _carry_forward_frame(data)
    seasons = sorted(data["_SEASON"].unique())

    # (variant, mode) -> lists over folds
    preds: dict[tuple[str, str], list[np.ndarray]] = {}
    y_all, dates_all, fold_rows = [], [], []
    for idx, test_season in enumerate(seasons[1:], start=1):
        in_train = data["_SEASON"].isin(seasons[:idx])
        train_both = data[in_train].dropna(subset=prod + ["WIN"])
        train_home = train_both[train_both["IS_HOME"] == 1]
        test = data[(data["_SEASON"] == test_season) & (data["IS_HOME"] == 1)].dropna(subset=prod + ["WIN"])
        y = test["WIN"].astype(int).to_numpy(dtype=float)
        y_all.append(y)
        dates_all.append(test["GAME_DATE"].astype(str).to_numpy())
        te_cf = data_cf.loc[test.index]
        fold = {"test_season": test_season, "games": int(len(y))}
        for name, cols in variants.items():
            runs = {
                "box_score": pipeline().fit(train_home[cols], train_home["WIN"].astype(int)).predict_proba(test[cols])[:, 1],
                "live_like_retrain": pipeline().fit(data_cf.loc[train_home.index, cols], train_home["WIN"].astype(int))
                .predict_proba(te_cf[cols])[:, 1],
            }
            if name == "production_11":
                # The trainer fits on both team rows of every game; scored on the same home rows.
                runs["box_score_both_rows"] = pipeline().fit(train_both[cols], train_both["WIN"].astype(int)).predict_proba(test[cols])[:, 1]
            for mode, p in runs.items():
                preds.setdefault((name, mode), []).append(p)
                fold[f"{name}/{mode}"] = round(float(brier_score_loss(y, p)), 5)
        fold_rows.append(fold)

    y = np.concatenate(y_all)
    dates = np.concatenate(dates_all)
    pooled = {f"{n}/{m}": np.concatenate(v) for (n, m), v in preds.items()}

    def summary(key: str, ref_key: str) -> dict:
        p, ref = pooled[key], pooled[ref_key]
        diff = (p - y) ** 2 - (ref - y) ** 2
        ci = paired_block_bootstrap(diff, dates, n_boot=N_BOOT, seed=SEED)
        seasons_better = sum(f[key] < f[ref_key] for f in fold_rows) if key != ref_key else None
        return {
            "brier": round(float(brier_score_loss(y, p)), 5),
            "log_loss": round(float(log_loss(y, np.clip(p, 1e-6, 1 - 1e-6))), 5),
            "vs_reference": ref_key,
            "brier_diff_vs_reference": None if key == ref_key else {k: (round(v, 5) if isinstance(v, float) else v) for k, v in ci.items()},
            "seasons_better_than_reference": seasons_better,
        }

    results = {}
    for key in pooled:
        mode = key.split("/", 1)[1]
        ref = "production_11/box_score" if mode == "box_score_both_rows" else f"production_11/{mode}"
        results[key] = summary(key, ref)

    out = {
        "generated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "seed": SEED,
        "n_boot": N_BOOT,
        "games": int(len(y)),
        "variants": variants,
        "results": results,
        "folds": fold_rows,
    }
    (OUT_DIR / "results.json").write_text(json.dumps(out, indent=2) + "\n")
    for key, r in results.items():
        d = r["brier_diff_vs_reference"]
        ci = "" if d is None else f"  diff {d['mean_diff']:+.5f} [{d['ci_low']:+.5f}, {d['ci_high']:+.5f}] better {r['seasons_better_than_reference']}/5"
        print(f"{key:45s} brier {r['brier']:.5f} ll {r['log_loss']:.5f}{ci}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
