"""Compare walk-forward model predictions with pre-game market lines, 2021-22..2025-26.

Inputs: data/experimental/market_lines/lines_<season>.csv (fetch_lines.py) and
data/experimental/market_lines/model_walk_forward.csv (model_predictions.py).
Outputs: results.json and results.md next to this folder's README. CIs: date-block bootstrap,
10,000 resamples, seed 42. Negative "model - market" means the model erred less.
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT))
from src.evaluation.bootstrap import paired_block_bootstrap  # noqa: E402

DATA = ROOT / "data/experimental/market_lines"
HERE = Path(__file__).resolve().parents[1]
SEASONS = ["2021-22", "2022-23", "2023-24", "2024-25", "2025-26"]
BREAKEVEN = 110 / 210  # -110 on both sides


def implied(ml: float) -> float:
    return 100 / (ml + 100) if ml > 0 else -ml / (-ml + 100)


def ci(diff, dates) -> dict:
    r = paired_block_bootstrap(np.asarray(diff, float), np.asarray(dates), n_boot=10000) or {}
    return {"mean": float(np.nanmean(diff)), "ci_low": r.get("ci_low"), "ci_high": r.get("ci_high")}


def wilson(k: int, n: int) -> tuple[float, float]:
    if n == 0:
        return (float("nan"), float("nan"))
    p, z = k / n, 1.96
    d = 1 + z * z / n
    c = p + z * z / (2 * n)
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return ((c - h) / d, (c + h) / d)


def load() -> pd.DataFrame:
    lines = pd.concat([pd.read_csv(DATA / f"lines_{s}.csv") for s in SEASONS if (DATA / f"lines_{s}.csv").exists()], ignore_index=True)
    lines["date"] = pd.to_datetime(lines["date"])
    model = pd.read_csv(DATA / "model_walk_forward.csv", dtype={"GAME_ID": str})
    model["GAME_DATE"] = pd.to_datetime(model["GAME_DATE"])
    # ESPN dates are the UTC start: evening US games fall on the next UTC day. Match teams within one day.
    m = model.merge(lines, left_on=["HOME", "AWAY"], right_on=["home", "away"], how="left")
    m = m[(m["date"] - m["GAME_DATE"]).dt.days.between(0, 1)]
    m = m.sort_values("date").drop_duplicates("GAME_ID")
    return m, len(model), lines


def ats(frame: pd.DataFrame, pred: str, line: str, actual: str, thresholds=(0, 1, 2, 3, 4, 5)) -> list[dict]:
    out = []
    for t in thresholds:
        f = frame[(frame[pred] - frame[line]).abs() > t] if t else frame[frame[pred] != frame[line]]
        side = np.sign(f[pred] - f[line])
        res = (f[actual] - f[line]) * side
        w, l = int((res > 0).sum()), int((res < 0).sum())
        lo, hi = wilson(w, w + l)
        out.append({"gap_over": t, "games": w + l, "pushes": int((res == 0).sum()), "model_side_wins": w,
                    "win_rate": w / (w + l) if w + l else None, "ci_low": lo, "ci_high": hi})
    return out


def main() -> None:
    m, n_model, lines = load()
    spread = m.dropna(subset=["mkt_home_margin"]).copy()
    totals = m.dropna(subset=["total"]).copy()
    ml = m.dropna(subset=["home_ml", "away_ml", "P_HOME_MODEL"]).copy()
    ph, pa = ml["home_ml"].map(implied), ml["away_ml"].map(implied)
    ml["P_HOME_MKT"] = ph / (ph + pa)
    ml["VIG"] = ph + pa - 1
    y = (ml["ACTUAL_MARGIN"] > 0).astype(float)

    res = {"coverage": {"model_games": n_model, "matched": len(m), "with_spread": len(spread), "with_total": len(totals),
                        "with_moneyline": len(ml), "providers": lines["provider"].value_counts().to_dict()}}

    def block(f: pd.DataFrame) -> dict:
        sp, to = f.dropna(subset=["mkt_home_margin"]), f.dropna(subset=["total"])
        e_mod, e_mkt = (sp["ACTUAL_MARGIN"] - sp["PRED_MARGIN"]).abs(), (sp["ACTUAL_MARGIN"] - sp["mkt_home_margin"]).abs()
        t_mod, t_mkt = (to["ACTUAL_TOTAL"] - to["PRED_TOTAL"]).abs(), (to["ACTUAL_TOTAL"] - to["total"]).abs()
        g = f.dropna(subset=["P_HOME_MKT"]) if "P_HOME_MKT" in f else f.iloc[0:0]
        yy = (g["ACTUAL_MARGIN"] > 0).astype(float)
        out = {
            "games": len(sp),
            "margin_mae_model": float(e_mod.mean()), "margin_mae_market": float(e_mkt.mean()),
            "margin_diff": ci(e_mod - e_mkt, sp["GAME_DATE"].dt.date),
            "total_mae_model": float(t_mod.mean()), "total_mae_market": float(t_mkt.mean()),
            "total_diff": ci(t_mod - t_mkt, to["GAME_DATE"].dt.date),
            "mean_abs_gap_margin": float((sp["PRED_MARGIN"] - sp["mkt_home_margin"]).abs().mean()),
            "corr_margin": float(np.corrcoef(sp["PRED_MARGIN"], sp["mkt_home_margin"])[0, 1]),
        }
        if len(g):
            b_mod, b_mkt = (g["P_HOME_MODEL"] - yy) ** 2, (g["P_HOME_MKT"] - yy) ** 2
            out.update({"brier_model": float(b_mod.mean()), "brier_market": float(b_mkt.mean()),
                        "brier_diff": ci(b_mod - b_mkt, g["GAME_DATE"].dt.date),
                        "accuracy_model": float(((g["P_HOME_MODEL"] > 0.5) == (yy == 1)).mean()),
                        "accuracy_market": float(((g["P_HOME_MKT"] > 0.5) == (yy == 1)).mean()),
                        "mean_vig": float(g["VIG"].mean())})
        return out

    full = m.merge(ml[["GAME_ID", "P_HOME_MKT", "VIG"]], on="GAME_ID", how="left")
    res["pooled"] = block(full)
    res["by_season"] = {s: block(full[full["SEASON"] == s]) for s in SEASONS}
    res["ats_spread"] = ats(spread, "PRED_MARGIN", "mkt_home_margin", "ACTUAL_MARGIN")
    res["ats_total"] = ats(totals, "PRED_TOTAL", "total", "ACTUAL_TOTAL")

    # Does the model add anything to the line? Leave-one-season-out: fit actual ~ a + b*line + c*model
    # on the other four seasons, predict the held-out one, compare with the line alone.
    blend_rows = []
    for s in SEASONS:
        tr, te = spread[spread["SEASON"] != s], spread[spread["SEASON"] == s]
        X = np.column_stack([np.ones(len(tr)), tr["mkt_home_margin"], tr["PRED_MARGIN"]])
        coef, *_ = np.linalg.lstsq(X, tr["ACTUAL_MARGIN"].to_numpy(), rcond=None)
        pred = coef[0] + coef[1] * te["mkt_home_margin"] + coef[2] * te["PRED_MARGIN"]
        blend_rows.append(pd.DataFrame({"date": te["GAME_DATE"].dt.date,
                                        "diff": (te["ACTUAL_MARGIN"] - pred).abs() - (te["ACTUAL_MARGIN"] - te["mkt_home_margin"]).abs(),
                                        "w_model": coef[2]}))
    b = pd.concat(blend_rows)
    res["blend_margin"] = {"blend_minus_market": ci(b["diff"], b["date"]),
                           "model_weight_by_fold": [float(r["w_model"].iloc[0]) for r in blend_rows]}

    (HERE / "results.json").write_text(json.dumps(res, indent=2, default=float))
    write_md(res)
    print(json.dumps({k: res[k] for k in ("coverage", "pooled", "blend_margin")}, indent=2, default=float))


def fmt_ci(d: dict, digits: int = 3) -> str:
    lo, hi = d.get("ci_low"), d.get("ci_high")
    band = f" [{lo:+.{digits}f}, {hi:+.{digits}f}]" if lo is not None else ""
    return f"{d['mean']:+.{digits}f}{band}"


def write_md(res: dict) -> None:
    L = ["# Results: model vs market lines (2021-22..2025-26)", "",
         f"Matched {res['coverage']['matched']} of {res['coverage']['model_games']} walk-forward games; "
         f"{res['coverage']['with_spread']} with a spread, {res['coverage']['with_moneyline']} with moneylines. "
         f"Providers: {res['coverage']['providers']}.", "",
         "| Season | Games | Margin MAE model | Market | Diff [95% CI] | Total MAE model | Market | Diff [95% CI] | Brier model | Market | Diff [95% CI] |",
         "|---|---:|---:|---:|---|---:|---:|---|---:|---:|---|"]
    for name, r in list(res["by_season"].items()) + [("All", res["pooled"])]:
        L.append(f"| {name} | {r['games']} | {r['margin_mae_model']:.2f} | {r['margin_mae_market']:.2f} | {fmt_ci(r['margin_diff'], 2)} | "
                 f"{r['total_mae_model']:.2f} | {r['total_mae_market']:.2f} | {fmt_ci(r['total_diff'], 2)} | "
                 f"{r.get('brier_model', float('nan')):.4f} | {r.get('brier_market', float('nan')):.4f} | {fmt_ci(r['brier_diff'], 4) if 'brier_diff' in r else ''} |")
    p = res["pooled"]
    L += ["", f"Mean gap between model margin and the line: {p['mean_abs_gap_margin']:.2f} points; correlation {p['corr_margin']:.3f}. "
          f"Winner accuracy: model {p['accuracy_model']:.1%}, market {p['accuracy_market']:.1%}. Mean bookmaker margin on moneylines: {p['mean_vig']:.1%}.", ""]
    for key, title in (("ats_spread", "Model side against the spread"), ("ats_total", "Model side against the total")):
        L += [f"## {title} (break-even at -110: {BREAKEVEN:.1%})", "", "| Gap over | Games | Model side wins | Rate [95% CI] |", "|---:|---:|---:|---|"]
        for r in res[key]:
            rate = f"{r['win_rate']:.1%} [{r['ci_low']:.1%}, {r['ci_high']:.1%}]" if r["games"] else "-"
            L.append(f"| {r['gap_over']} | {r['games']} | {r['model_side_wins']} | {rate} |")
        L.append("")
    bl = res["blend_margin"]
    L += ["## Line plus model (leave one season out)", "",
          f"Blend MAE minus line MAE: {fmt_ci(bl['blend_minus_market'], 3)}; model weight by fold: "
          + ", ".join(f"{w:.2f}" for w in bl["model_weight_by_fold"]) + "."]
    (HERE / "results.md").write_text("\n".join(L) + "\n")


if __name__ == "__main__":
    main()
