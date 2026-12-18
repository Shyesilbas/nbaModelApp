#!/usr/bin/env python3
"""Compare the usage-pool variants written by replay.py on players who played.

Segments: all teams; teams with an OUT player who played at least half of the previous 10 team games
("fresh" absence, teammates' EMA-10 does not carry it yet); teams whose OUT players were all mostly absent already.
Date-block bootstrap (src.evaluation.bootstrap.paired_block_bootstrap) on per-row error differences.

    PYTHONPATH=. python3 reports/backtests/2026-12-18_usage_pool_replay/code/compare.py REPLAY.parquet
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from src.evaluation.bootstrap import paired_block_bootstrap

OUT = Path(__file__).resolve().parents[1]
d = pd.read_parquet(sys.argv[1])
d = d[d.PLAYED].copy()
segments = {
    "all": d,
    "fresh_out": d[d.TEAM_OUT_FRESH > 0],
    "stale_out_only": d[(d.TEAM_OUT_N > 0) & (d.TEAM_OUT_FRESH == 0)],
}
res = {"games": int(d.GAME_ID.nunique()), "rows": int(len(d)), "segments": {}}
lines = ["| segment | stat | rows | model | served | no_pool | presence | EMA-10 | no_pool - served [CI] | presence - served [CI] |",
         "|---|---|---:|---:|---:|---:|---:|---:|---|---|"]
for seg, x in segments.items():
    res["segments"][seg] = {}
    for s in ("PTS", "REB", "AST"):
        y = x[f"ACT_{s}"].to_numpy()
        err = {k: np.abs(y - x[f"{k}_{s}"].to_numpy()) for k in ("model", "served", "no_pool", "presence")}
        err["ema10"] = np.abs(y - x[f"EMA_{s}"].fillna(x[f"model_{s}"]).to_numpy())
        dates = x.GAME_DATE.astype(str).to_numpy()
        ci = {k: paired_block_bootstrap(err[k] - err["served"], dates) for k in ("no_pool", "presence")}
        bias = {k: float((x[f"{k}_{s}"] - x[f"ACT_{s}"]).mean()) for k in ("served", "no_pool", "presence")}
        res["segments"][seg][s] = {"rows": int(len(x)), "mae": {k: float(v.mean()) for k, v in err.items()}, "bias": bias, "ci_vs_served": ci}
        fmt = lambda c: f"{c['mean_diff']:+.3f} [{c['ci_low']:+.3f}, {c['ci_high']:+.3f}]" if c else ""
        lines.append(f"| {seg} | {s} | {len(x)} | {err['model'].mean():.3f} | {err['served'].mean():.3f} | {err['no_pool'].mean():.3f} | "
                     f"{err['presence'].mean():.3f} | {err['ema10'].mean():.3f} | {fmt(ci['no_pool'])} | {fmt(ci['presence'])} |")
# Team points: how much each variant adds to a team before reconciliation, vs what the team scored.
t = d.groupby(["GAME_ID", "TEAM"]).agg(**{f"{k}": (f"{k}_PRE_PTS", "sum") for k in ("served", "no_pool", "presence")},
                                       ACT=("ACT_PTS", "sum"), FRESH=("TEAM_OUT_FRESH", "first"))
res["team_pre_reconciliation_pts"] = {k: float((t[k] - t.ACT).mean()) for k in ("served", "no_pool", "presence")}
(OUT / "results.json").write_text(json.dumps(res, indent=2))
(OUT / "results.md").write_text("\n".join(lines) + "\n")
print(f"{res['games']} games, {res['rows']} rows")
print("\n".join(lines))
print("team pre-reconciliation PTS minus actual:", {k: round(v, 2) for k, v in res["team_pre_reconciliation_pts"].items()})
