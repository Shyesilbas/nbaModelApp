#!/usr/bin/env python3
"""How the WIN probability and the SCORE margin relate, on the walk-forward seasons.

Both are fit per fold exactly as scripts/walk_forward_benchmark.py fits them (WIN: production logistic
regression on both team rows; SCORE: score_fold, the production margin pipeline incl. its residual
correction). On every test game we compare:
- agreement of the two winner calls and who is right when they differ;
- correlation of the SCORE margin with the margin implied by the WIN probability;
- WIN-derived margin (a * probit(p), `a` fit on the training seasons' own WIN probabilities) vs the SCORE
  margin on MAE, and SCORE-derived probability (Phi(margin / sigma), sigma from training residuals) vs WIN
  on Brier.
Paired date-block bootstrap (10,000) on the differences. Locked season 2026-27 is not read; nothing in
models/production/ is written.

Usage: PYTHONPATH=. python3 reports/backtests/2026-12-16_win_score_coupling/code/run_coupling.py
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
from scipy.stats import norm
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT))

from scripts.walk_forward_benchmark import load_dataset, score_fold  # noqa: E402
from src.evaluation.bootstrap import paired_block_bootstrap  # noqa: E402

SEED = 42
N_BOOT = 10000
OUT_DIR = Path(__file__).resolve().parents[1]
# The site's own conversion (scripts/ops/sync_supabase.py margin_sigma): walk-forward margin MAE x sqrt(pi/2).
SIGMA = json.loads((ROOT / "reports/evaluation/multi_season_walk_forward_backtest.json").read_text())[
    "aggregate_score"]["model_margin_mae"] * float(np.sqrt(np.pi / 2))


def win_pipe() -> Pipeline:
    return Pipeline([("imputer", SimpleImputer(strategy="mean")), ("scaler", StandardScaler()),
                     ("clf", LogisticRegression(max_iter=1000, random_state=SEED))])


def probit(p: np.ndarray) -> np.ndarray:
    return norm.ppf(np.clip(p, 1e-4, 1 - 1e-4))


def main() -> int:
    win_features = json.loads((ROOT / "models/production/win_features.json").read_text())
    s_meta = json.loads((ROOT / "models/production/score_metadata.json").read_text())
    data = load_dataset()
    seasons = sorted(data["_SEASON"].unique())
    rows, folds = [], []
    for idx, test_season in enumerate(seasons[1:], start=1):
        train = data[data["_SEASON"].isin(seasons[:idx])]
        test = data[data["_SEASON"] == test_season]
        train_win = train.dropna(subset=win_features + ["WIN"])
        model = win_pipe().fit(train_win[win_features], train_win["WIN"].astype(int))

        merged, _, _, _ = score_fold(train, test, s_meta["pace_features"], s_meta["home_off_rtg_features"],
                                     s_meta["away_off_rtg_features"], s_meta["margin_features"])
        home_test = test[test["IS_HOME"] == 1].dropna(subset=win_features + ["WIN"]).set_index("GAME_ID")
        merged = merged.set_index("GAME_ID").join(home_test[win_features], how="inner", rsuffix="_W")
        p = model.predict_proba(merged[win_features])[:, 1]
        m = merged["PRED_MARGIN"].to_numpy(dtype=float)
        am = merged["ACTUAL_MARGIN"].to_numpy(dtype=float)
        y = (am > 0).astype(float)

        # Mappings learned on training seasons only (in-sample WIN probabilities and actual margins).
        train_home = train_win[train_win["IS_HOME"] == 1]
        tr_p = model.predict_proba(train_home[win_features])[:, 1]
        tr_am = (train_home["ACTUAL_PTS"] - train_home["ACTUAL_OPP_PTS"]).to_numpy(dtype=float)
        z = probit(tr_p)
        a = float(np.dot(z, tr_am) / np.dot(z, z))  # margin ~ a * probit(p), through the origin
        sigma = SIGMA

        m_from_win = a * probit(p)
        p_from_score = norm.cdf(m / sigma)
        folds.append({
            "test_season": test_season, "games": int(len(y)),
            "corr_score_margin_vs_win_probit": round(float(np.corrcoef(probit(p), m)[0, 1]), 4),
            "winner_disagreement_rate": round(float(((p >= 0.5) != (m > 0)).mean()), 4),
            "margin_scale_a": round(a, 3), "sigma": round(sigma, 3),
            "mae_score_margin": round(float(np.abs(m - am).mean()), 4),
            "mae_win_derived_margin": round(float(np.abs(m_from_win - am).mean()), 4),
            "brier_win": round(float(brier_score_loss(y, p)), 5),
            "brier_score_derived": round(float(brier_score_loss(y, p_from_score)), 5),
        })
        rows.append((merged["GAME_DATE"].astype(str).to_numpy(), y, am, p, m, m_from_win, p_from_score))

    dates, y, am, p, m, mw, ps = (np.concatenate([r[i] for r in rows]) for i in range(7))
    dis = (p >= 0.5) != (m > 0)
    win_right = ((p >= 0.5) == (y > 0))
    out = {
        "generated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "seed": SEED, "n_boot": N_BOOT, "games": int(len(y)),
        "pooled": {
            "corr_score_margin_vs_win_probit": round(float(np.corrcoef(probit(p), m)[0, 1]), 4),
            "winner_disagreements": int(dis.sum()),
            "winner_disagreement_rate": round(float(dis.mean()), 4),
            "on_disagreement_win_right": int(win_right[dis].sum()),
            "on_disagreement_score_right": int((~win_right)[dis].sum()),
            "disagreement_max_abs_score_margin": round(float(np.abs(m[dis]).max()), 2) if dis.any() else None,
            "disagreement_win_prob_range": [round(float(p[dis].min()), 4), round(float(p[dis].max()), 4)] if dis.any() else None,
            "mae_score_margin": round(float(np.abs(m - am).mean()), 4),
            "mae_win_derived_margin": round(float(np.abs(mw - am).mean()), 4),
            "mae_win_derived_minus_score": paired_block_bootstrap(np.abs(mw - am) - np.abs(m - am), dates, n_boot=N_BOOT, seed=SEED),
            "brier_win": round(float(brier_score_loss(y, p)), 5),
            "brier_score_derived": round(float(brier_score_loss(y, ps)), 5),
            "brier_score_derived_minus_win": paired_block_bootstrap((ps - y) ** 2 - (p - y) ** 2, dates, n_boot=N_BOOT, seed=SEED),
        },
        "folds": folds,
    }
    (OUT_DIR / "results.json").write_text(json.dumps(out, indent=2) + "\n")
    print(json.dumps(out["pooled"], indent=2))
    for f in folds:
        print(f)
    return 0


if __name__ == "__main__":
    sys.exit(main())
