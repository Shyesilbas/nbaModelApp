#!/usr/bin/env python3
"""Walk-forward check of big predicted margins, and a margin slope shrink.

Motivation (2026-27 paper ledger, monitoring only, not used to pick anything here): in the 10+ point
band of predicted margin the model's own handicap line held 60% of 45 games, which would mean big
margins run too large. This checks the same bands on unseen historical seasons, and tests one fix:

  slope   margin = b * model margin, with b fit by least squares through the origin on the earlier
          folds' out-of-sample predictions only (nested; the first test season is skipped).

Each test season's SCORE models are refit on earlier seasons only (scripts/walk_forward_benchmark.py
score_fold). The locked 2026-27 season is not loaded. Bootstrap seed 42.

    PYTHONPATH=. python3 reports/backtests/2026-12-10_margin_bands/code/margin_bands.py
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
BANDS = [(0.0, 3.0), (3.0, 6.0), (6.0, 10.0), (10.0, np.inf)]


def band_table(pred: np.ndarray, act: np.ndarray) -> list[dict]:
    side = np.where(pred >= 0, 1.0, -1.0)
    fp, fa = np.abs(pred), act * side
    line = np.floor(fp) + 0.5
    out = []
    for lo, hi in BANDS:
        m = (fp >= lo) & (fp < hi)
        if m.sum():
            out.append({"band": f"{lo:g}+" if np.isinf(hi) else f"{lo:g}-{hi:g}", "games": int(m.sum()),
                        "mean_predicted": round(float(fp[m].mean()), 2), "mean_actual": round(float(fa[m].mean()), 2),
                        "favorite_won": round(float((fa[m] > 0).mean()), 4), "line_held": round(float((fa[m] < line[m]).mean()), 4)})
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
        merged = merged.dropna(subset=["PRED_MARGIN", "ACTUAL_MARGIN"]).sort_values(["GAME_DATE", "GAME_ID"])
        merged["SEASON"] = season
        tests.append(merged)

    per_season, rows, history = [], [], []
    for f in tests:
        season = f["SEASON"].iloc[0]
        pred, act = f["PRED_MARGIN"].to_numpy(float), f["ACTUAL_MARGIN"].to_numpy(float)
        entry = {"season": season, "games": len(f), "bands": band_table(pred, act)}
        if history:
            h = pd.concat(history)
            hp, ha = h["PRED_MARGIN"].to_numpy(float), h["ACTUAL_MARGIN"].to_numpy(float)
            b = float(hp @ ha / (hp @ hp))
            g = f.copy()
            g["SLOPE"] = b * g["PRED_MARGIN"]
            entry.update({"b": round(b, 3), "mae_model": round(float(np.abs(pred - act).mean()), 3),
                          "mae_slope": round(float((g["SLOPE"] - g["ACTUAL_MARGIN"]).abs().mean()), 3)})
            rows.append(g)
        per_season.append(entry)
        history.append(f)

    allp = pd.concat(tests)
    ev = pd.concat(rows)
    d = (ev["SLOPE"] - ev["ACTUAL_MARGIN"]).abs() - (ev["PRED_MARGIN"] - ev["ACTUAL_MARGIN"]).abs()
    ci = paired_block_bootstrap(d.to_numpy(), ev["GAME_DATE"].astype(str).to_numpy())
    result = {
        "pooled_bands": band_table(allp["PRED_MARGIN"].to_numpy(float), allp["ACTUAL_MARGIN"].to_numpy(float)),
        "per_season": per_season,
        "slope_games": len(ev),
        "slope_bands": band_table(ev["SLOPE"].to_numpy(float), ev["ACTUAL_MARGIN"].to_numpy(float)),
        "slope_vs_model_mae": {"mean": round(float(d.mean()), 4), "ci_low": round(ci["ci_low"], 4), "ci_high": round(ci["ci_high"], 4)},
    }
    (OUT / "results.json").write_text(json.dumps(result, indent=2))
    print(json.dumps({k: v for k, v in result.items() if k != "per_season"}, indent=1))
    for s in per_season:
        big = [b for b in s["bands"] if b["band"] == "10+"]
        print(s["season"], s.get("b"), big)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
