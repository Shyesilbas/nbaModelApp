#!/usr/bin/env python3
"""Compare rotation-cut settings written by replay.py.

Scored on every listed player who is not reported OUT (OUT rows are 0 in every variant), with 0 for players who
sat; also on players who played, and per EMA-10 minutes band. Date-block bootstrap on per-row error differences
against the served setting (negative = better than served).

    PYTHONPATH=. python3 reports/backtests/2026-12-18_rotation_cut_replay/code/compare.py REPLAY.parquet
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from src.evaluation.bootstrap import paired_block_bootstrap

OUT = Path(__file__).resolve().parents[1]
VARIANTS = ("served", "narrow", "wide", "no_cut")
d = pd.read_parquet(sys.argv[1])
d = d[d["served_STATUS"] != "OUT"].copy()
d["BAND"] = pd.cut(d["MIN_EMA_10"].fillna(0), [-1, 8, 12, 16, 20, 99], labels=["<8", "8-12", "12-16", "16-20", "20+"])
res = {"games": int(d.GAME_ID.nunique()), "rows": int(len(d)), "played_share": float(d.PLAYED.mean()), "segments": {}, "bands": {}}
fmt = lambda c: f"{c['mean_diff']:+.3f} [{c['ci_low']:+.3f}, {c['ci_high']:+.3f}]" if c else ""
lines = ["| rows | stat | n | served | narrow | wide | no_cut | narrow - served | wide - served | no_cut - served |",
         "|---|---|---:|---:|---:|---:|---:|---|---|---|"]
for seg, x in (("all listed", d), ("played", d[d.PLAYED])):
    res["segments"][seg] = {}
    for s in ("PTS", "REB", "AST"):
        y = x[f"ACT_{s}"].to_numpy()
        err = {v: np.abs(y - x[f"{v}_{s}"].to_numpy()) for v in VARIANTS}
        dates = x.GAME_DATE.astype(str).to_numpy()
        ci = {v: paired_block_bootstrap(err[v] - err["served"], dates) for v in VARIANTS[1:]}
        res["segments"][seg][s] = {"n": int(len(x)), "mae": {v: float(e.mean()) for v, e in err.items()}, "ci_vs_served": ci}
        lines.append(f"| {seg} | {s} | {len(x)} | " + " | ".join(f"{err[v].mean():.3f}" for v in VARIANTS) + " | "
                     + " | ".join(fmt(ci[v]) for v in VARIANTS[1:]) + " |")
band_lines = ["| EMA-10 minutes | n | played | served PTS MAE | no_cut PTS MAE | served share zeroed | served zeroed but played |",
              "|---|---:|---:|---:|---:|---:|---:|"]
for band, x in d.groupby("BAND", observed=True):
    zero = x["served_STATUS"] == "DNP"
    entry = {"n": int(len(x)), "played": float(x.PLAYED.mean()),
             "served_mae": float((x.ACT_PTS - x.served_PTS).abs().mean()), "no_cut_mae": float((x.ACT_PTS - x.no_cut_PTS).abs().mean()),
             "zeroed": float(zero.mean()), "zeroed_played": float((zero & x.PLAYED).sum() / max(zero.sum(), 1))}
    res["bands"][str(band)] = entry
    band_lines.append(f"| {band} | {entry['n']} | {entry['played']:.2f} | {entry['served_mae']:.3f} | {entry['no_cut_mae']:.3f} | "
                      f"{entry['zeroed']:.2f} | {entry['zeroed_played']:.2f} |")
(OUT / "results.json").write_text(json.dumps(res, indent=2))
(OUT / "results.md").write_text("\n".join(lines) + "\n\n" + "\n".join(band_lines) + "\n")
print(f"{res['games']} games, {res['rows']} rows, played share {res['played_share']:.2f}")
print("\n".join(lines))
print()
print("\n".join(band_lines))
