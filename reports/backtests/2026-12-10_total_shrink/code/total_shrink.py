#!/usr/bin/env python3
"""Walk-forward test of two post-processing fixes for the SCORE total.

Motivation (2026-27 paper ledger, monitoring only, not used to pick anything here): the live total
runs high and is more spread out than the last-10 points baseline. Candidates:

  shrink  total = w * model + (1 - w) * last10, with w fit by least squares on the earlier folds'
          out-of-sample predictions only (nested; the first test season has no history and is skipped).
  drift   subtract the mean signed error (model - actual) of the league's previous N finished games,
          strictly before the game date, times a factor k. N and k are fixed up front (N=150, k=0.5).
  both    drift applied to the shrunk total (drift measured on the shrunk total).

Each test season's SCORE models are refit on earlier seasons only (scripts/walk_forward_benchmark.py
score_fold). The locked 2026-27 season is not loaded. Seeds: bootstrap seed 42, 2000 resamples.

    PYTHONPATH=. python3 reports/backtests/2026-12-10_total_shrink/code/total_shrink.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

from src.evaluation.bootstrap import paired_block_bootstrap  # noqa: E402
import walk_forward_benchmark as wf  # noqa: E402

OUT = Path(__file__).resolve().parents[1]
DRIFT_N, DRIFT_K = 150, 0.5


def drift_correction(frame: pd.DataFrame, pred_col: str) -> np.ndarray:
    """Mean signed error of the previous DRIFT_N games finished on earlier dates, per game."""
    err = (frame[pred_col] - frame["ACTUAL_TOTAL"]).to_numpy()
    dates = frame["GAME_DATE"].to_numpy()
    out = np.zeros(len(frame))
    for i in range(len(frame)):
        prior = np.flatnonzero(dates < dates[i])
        if len(prior) >= 30:
            out[i] = err[prior[-DRIFT_N:]].mean()
    return out


def main() -> int:
    data = wf.load_dataset()
    meta = json.loads((ROOT / "models/production/score_metadata.json").read_text())
    seasons = sorted(data["_SEASON"].unique())
    assert "2026-27" not in seasons
    tests = []
    for idx, season in enumerate(seasons[1:], start=1):
        train = data[data["_SEASON"].isin(seasons[:idx])]
        test = data[data["_SEASON"] == season]
        merged, *_ = wf.score_fold(train, test, meta["pace_features"], meta["home_off_rtg_features"],
                                   meta["away_off_rtg_features"], meta["margin_features"])
        merged = merged.sort_values(["GAME_DATE", "GAME_ID"]).reset_index(drop=True)
        merged["BASE_TOTAL"] = (merged["PTS_LAST_10"] + merged["PTS_ALLOWED_LAST_10"]
                                + merged["OPP_PTS_LAST_10"] + merged["OPP_PTS_ALLOWED_LAST_10"]) / 2.0
        merged = merged.dropna(subset=["BASE_TOTAL", "PRED_TOTAL"])
        merged["SEASON"] = season
        tests.append(merged)

    rows, history, per_season = [], [], []
    for frame in tests:
        season = frame["SEASON"].iloc[0]
        f = frame.copy()
        f["DRIFT"] = f["PRED_TOTAL"] - DRIFT_K * drift_correction(f, "PRED_TOTAL")
        if history:
            h = pd.concat(history)
            a = (h["PRED_TOTAL"] - h["BASE_TOTAL"]).to_numpy()
            b = (h["ACTUAL_TOTAL"] - h["BASE_TOTAL"]).to_numpy()
            w = float(np.clip((a @ b) / (a @ a), 0.0, 1.0))
            f["SHRINK"] = w * f["PRED_TOTAL"] + (1 - w) * f["BASE_TOTAL"]
            f["BOTH"] = f["SHRINK"] - DRIFT_K * drift_correction(f, "SHRINK")
            f["BASE_DRIFT"] = f["BASE_TOTAL"] - DRIFT_K * drift_correction(f, "BASE_TOTAL")
            ae = {c: (f[c] - f["ACTUAL_TOTAL"]).abs().mean() for c in ("PRED_TOTAL", "BASE_TOTAL", "SHRINK", "DRIFT", "BOTH", "BASE_DRIFT")}
            per_season.append({"season": season, "games": len(f), "w": round(w, 3),
                               "bias_model": round(float((f["PRED_TOTAL"] - f["ACTUAL_TOTAL"]).mean()), 2),
                               **{f"mae_{k.lower()}": round(float(v), 3) for k, v in ae.items()}})
            rows.append(f)
        history.append(frame)

    ev = pd.concat(rows)
    dates = ev["GAME_DATE"].astype(str).to_numpy()
    def cmp(a: str, b: str) -> dict:
        d = (ev[a] - ev["ACTUAL_TOTAL"]).abs() - (ev[b] - ev["ACTUAL_TOTAL"]).abs()
        ci = paired_block_bootstrap(d.to_numpy(), dates)
        return {"mean": round(float(d.mean()), 3), "ci_low": round(ci["ci_low"], 3), "ci_high": round(ci["ci_high"], 3)}
    result = {
        "drift_n": DRIFT_N, "drift_k": DRIFT_K, "games": len(ev), "per_season": per_season,
        "pooled_mae": {c.lower(): round(float((ev[c] - ev["ACTUAL_TOTAL"]).abs().mean()), 3)
                       for c in ("PRED_TOTAL", "BASE_TOTAL", "SHRINK", "DRIFT", "BOTH", "BASE_DRIFT")},
        "vs_model": {c: cmp(c, "PRED_TOTAL") for c in ("SHRINK", "DRIFT", "BOTH")},
        "vs_last10": {c: cmp(c, "BASE_TOTAL") for c in ("PRED_TOTAL", "SHRINK", "DRIFT", "BOTH")},
    }
    (OUT / "results.json").write_text(json.dumps(result, indent=2))
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
