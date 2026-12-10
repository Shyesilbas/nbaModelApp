#!/usr/bin/env python3
"""Compare ways to fit player points to the team score on the replay rows (code/replay.py output).

    PYTHONPATH=. python3 reports/backtests/2026-12-10_player_reconciliation/code/compare.py REPLAY.parquet
"""
import json, sys
import numpy as np, pandas as pd
from src.evaluation.bootstrap import paired_block_bootstrap

d = pd.read_parquet(sys.argv[1])
a = d[(d.MIN > 0) & ~d.STATUS.isin(["OUT", "DNP"])].copy()
key = [a.GAME_ID, a.TEAM]
S = a.RAW_PTS.groupby(key).transform("sum")
T = a.TEAM_SCORE
V = {"served (cut from uncertain players)": a.PTS, "no reconciliation": a.RAW_PTS,
     "uniform scale to team score": a.RAW_PTS * np.minimum(1.0, T / S)}
V["half way served / uniform"] = 0.5 * V["served (cut from uncertain players)"] + 0.5 * V["uniform scale to team score"]
p = a.PLAYED
rank = a.groupby(key).RAW_PTS.rank(ascending=False, method="first")
out = {"games": int(a.GAME_ID.nunique()), "rows": int(len(a)), "played": int(p.sum()), "methods": {}}
for name, v in V.items():
    err = (v - a.ACT_PTS)
    out["methods"][name] = {
        "mae_played": round(float(err[p].abs().mean()), 3), "bias_played": round(float(err[p].mean()), 3),
        "top_scorer_mae": round(float(err[p & (rank == 1)].abs().mean()), 3), "top_scorer_bias": round(float(err[p & (rank == 1)].mean()), 3),
        "top3_bias": round(float(err[p & (rank <= 3)].mean()), 3), "bench_bias": round(float(err[p & (rank > 5)].mean()), 3),
        "team_sum_abs_err": round(float((v.groupby(key).sum() - a.groupby(key).TEAM_ACT.first()).abs().mean()), 2),
    }
ema = a.EMA_PTS
ok = p & ema.notna()
out["ema10_mae_played"] = round(float((ema - a.ACT_PTS)[ok].abs().mean()), 3)
base = V["served (cut from uncertain players)"]
for name in ("uniform scale to team score", "half way served / uniform"):
    diff = ((V[name] - a.ACT_PTS).abs() - (base - a.ACT_PTS).abs())[p]
    out["methods"][name]["vs_served"] = paired_block_bootstrap(diff.to_numpy(), a.GAME_DATE[p].to_numpy())
diff = ((base - a.ACT_PTS).abs() - (ema - a.ACT_PTS).abs())[ok]
out["served_vs_ema10"] = paired_block_bootstrap(diff.to_numpy(), a.GAME_DATE[ok].to_numpy())
print(json.dumps(out, indent=1, default=float))
