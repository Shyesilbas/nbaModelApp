#!/usr/bin/env python3
"""SCORE model audit: OOF residual correction, live-like roster availability, and margin simplification.

Questions:
1. Does the OOF residual correction (ridge_total, ridge_margin) help or hurt on 5-season
   expanding walk-forward? Specifically: ridge_margin re-fits B2B and rest indicators already
   present in margin_model.
2. How much do Total MAE and Margin MAE shift when served under the live roster default
   (carry-forward, no injury report) instead of each game's own box score? Does retraining
   on carry-forward improve live-like MAE, and do roster features beat no-roster?
3. Do ABS_DIFF and ROT_CONTINUITY_DIFF earn their place in the 11-feature margin model
   (parallel to the 2026-12-16 WIN feature audit)?

Evaluated on the same 5-season expanding walk-forward as scripts/walk_forward_benchmark.py
(2021-22..2025-26, 6,276 games), 10,000 date-block bootstrap resamples, seed 42.
Nothing under models/production/ is written and the locked season 2026-27 is not read.

Usage: PYTHONPATH=. python3 reports/backtests/2026-12-16_score_audit/code/run_audit.py
"""
from __future__ import annotations

import json
import sys
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.linear_model import Ridge

ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT))

from scripts.walk_forward_benchmark import (  # noqa: E402
    _carry_forward_frame,
    _correction_features,
    _ridge_pipeline,
    load_dataset,
)
from src.evaluation.bootstrap import paired_block_bootstrap  # noqa: E402
from src.training.score_trainer import ScoreModelTrainer  # noqa: E402

SEED = 42
N_BOOT = 10000
OUT_DIR = Path(__file__).resolve().parents[1]
ROSTER_RTG = {"ABS_DELTA", "OPP_ABS_DELTA"}
ROSTER_MARGIN = {"ABS_DIFF", "MISSING_ROT_MINS_DIFF", "ROT_CONTINUITY_DIFF", "ACTIVE_WT_GS_DIFF"}


def _prepare_targets(df: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame]:
    h = df[df["IS_HOME"] == 1].copy()
    a = df[df["IS_HOME"] == 0].copy()
    h["TARGET_PACE"] = h["PACE"]
    h["TARGET_HOME_OFF_RTG"] = h["OFF_RTG"]
    h["TARGET_MARGIN"] = h["ACTUAL_PTS"] - h["ACTUAL_OPP_PTS"]
    a["TARGET_AWAY_OFF_RTG"] = a["OFF_RTG"]
    return h, a


def _fit_and_predict_submodels(
    tr_df: pd.DataFrame,
    te_df: pd.DataFrame,
    pace_feats: list[str],
    home_feats: list[str],
    away_feats: list[str],
    margin_feats: list[str],
    with_oof: bool = False,
) -> pd.DataFrame:
    h_tr, a_tr = _prepare_targets(tr_df)
    h_te, a_te = _prepare_targets(te_df)
    h_te = h_te.copy()
    a_te = a_te.copy()

    h_te["PRED_PACE"] = _ridge_pipeline().fit(h_tr[pace_feats], h_tr["TARGET_PACE"]).predict(h_te[pace_feats])
    h_te["PRED_HOME_RTG"] = _ridge_pipeline().fit(h_tr[home_feats], h_tr["TARGET_HOME_OFF_RTG"]).predict(h_te[home_feats])
    h_te["PRED_MARGIN_RAW"] = _ridge_pipeline().fit(h_tr[margin_feats], h_tr["TARGET_MARGIN"]).predict(h_te[margin_feats])
    a_te["PRED_AWAY_RTG"] = _ridge_pipeline().fit(a_tr[away_feats], a_tr["TARGET_AWAY_OFF_RTG"]).predict(a_te[away_feats])

    merged = h_te.merge(a_te[["GAME_ID", "PRED_AWAY_RTG"]], on="GAME_ID", how="inner")
    merged = merged.dropna(subset=["PRED_PACE", "PRED_HOME_RTG", "PRED_AWAY_RTG", "PRED_MARGIN_RAW"]).copy()
    merged["ACTUAL_TOTAL"] = merged["ACTUAL_PTS"] + merged["ACTUAL_OPP_PTS"]
    merged["ACTUAL_MARGIN"] = merged["ACTUAL_PTS"] - merged["ACTUAL_OPP_PTS"]
    merged["PRED_TOTAL_RAW"] = merged["PRED_PACE"] * (merged["PRED_HOME_RTG"] + merged["PRED_AWAY_RTG"]) / 100.0

    if with_oof:
        oof = h_tr.copy()
        oof["PRED_PACE"] = ScoreModelTrainer._temporal_oof_predictions(h_tr, pace_feats, "TARGET_PACE", _ridge_pipeline())
        oof["PRED_HOME_RTG"] = ScoreModelTrainer._temporal_oof_predictions(h_tr, home_feats, "TARGET_HOME_OFF_RTG", _ridge_pipeline())
        oof["PRED_MARGIN_RAW"] = ScoreModelTrainer._temporal_oof_predictions(h_tr, margin_feats, "TARGET_MARGIN", _ridge_pipeline())
        away_oof = a_tr[["GAME_ID"]].copy()
        away_oof["PRED_AWAY_RTG"] = ScoreModelTrainer._temporal_oof_predictions(a_tr, away_feats, "TARGET_AWAY_OFF_RTG", _ridge_pipeline())
        oof = oof.merge(away_oof, on="GAME_ID", how="inner").dropna(
            subset=["PRED_PACE", "PRED_HOME_RTG", "PRED_AWAY_RTG", "PRED_MARGIN_RAW"]
        )
        oof["ACTUAL_TOTAL"] = oof["ACTUAL_PTS"] + oof["ACTUAL_OPP_PTS"]
        oof["ACTUAL_MARGIN"] = oof["ACTUAL_PTS"] - oof["ACTUAL_OPP_PTS"]
        oof["PRED_TOTAL_RAW"] = oof["PRED_PACE"] * (oof["PRED_HOME_RTG"] + oof["PRED_AWAY_RTG"]) / 100.0

        x_oof = _correction_features(oof)
        x_te = _correction_features(merged)

        ridge_total = Ridge(alpha=1.0).fit(x_oof, oof["PRED_TOTAL_RAW"] - oof["ACTUAL_TOTAL"])
        ridge_margin = Ridge(alpha=1.0).fit(x_oof, oof["PRED_MARGIN_RAW"] - oof["ACTUAL_MARGIN"])
        ridge_total_po = Ridge(alpha=1.0).fit(x_oof[["is_playoff"]], oof["PRED_TOTAL_RAW"] - oof["ACTUAL_TOTAL"])

        merged["PRED_TOTAL_OOF"] = merged["PRED_TOTAL_RAW"] - ridge_total.predict(x_te)
        merged["PRED_MARGIN_OOF"] = merged["PRED_MARGIN_RAW"] - ridge_margin.predict(x_te)
        merged["PRED_TOTAL_PO_ONLY"] = merged["PRED_TOTAL_RAW"] - ridge_total_po.predict(x_te[["is_playoff"]])

    home_edge = float((h_tr["ACTUAL_PTS"] - h_tr["ACTUAL_OPP_PTS"]).mean())
    merged["BASE_TOTAL"] = (
        merged["PTS_LAST_10"] + merged["PTS_ALLOWED_LAST_10"]
        + merged["OPP_PTS_LAST_10"] + merged["OPP_PTS_ALLOWED_LAST_10"]
    ) / 2.0
    merged["BASE_MARGIN"] = (
        (merged["PTS_LAST_10"] - merged["PTS_ALLOWED_LAST_10"])
        - (merged["OPP_PTS_LAST_10"] - merged["OPP_PTS_ALLOWED_LAST_10"])
    ) / 2.0 + home_edge
    return merged


def _ci_summary(err_cand: np.ndarray, err_ref: np.ndarray, dates: np.ndarray, fold_cand: list[float], fold_ref: list[float]) -> dict:
    ci = paired_block_bootstrap(err_cand - err_ref, dates, n_boot=N_BOOT, seed=SEED)
    return {
        "mae": round(float(err_cand.mean()), 4),
        "ref_mae": round(float(err_ref.mean()), 4),
        "mean_diff": round(float(ci["mean_diff"]), 4),
        "ci_low": round(float(ci["ci_low"]), 4),
        "ci_high": round(float(ci["ci_high"]), 4),
        "p_better": round(float(ci["p_model_better"]), 4),
        "seasons_better": sum(a < b for a, b in zip(fold_cand, fold_ref)),
    }


def main() -> int:
    meta = json.loads((ROOT / "models/production/score_metadata.json").read_text())
    pace_f = meta["pace_features"]
    home_f = meta["home_off_rtg_features"]
    away_f = meta["away_off_rtg_features"]
    margin_f = meta["margin_features"]

    home_no_r = [f for f in home_f if f not in ROSTER_RTG]
    away_no_r = [f for f in away_f if f not in ROSTER_RTG]
    margin_no_r = [f for f in margin_f if f not in ROSTER_MARGIN]

    margin_variants = {
        "margin_11": margin_f,
        "margin_drop_abs_10": [f for f in margin_f if f != "ABS_DIFF"],
        "margin_drop_rot_10": [f for f in margin_f if f != "ROT_CONTINUITY_DIFF"],
        "margin_drop_both_9": [f for f in margin_f if f not in ("ABS_DIFF", "ROT_CONTINUITY_DIFF")],
    }

    print("Loading datasets (box-score and carry-forward)...", flush=True)
    data = load_dataset()
    data_cf = _carry_forward_frame(data)
    seasons = sorted(data["_SEASON"].unique())

    dates_list = []
    # Store per-game absolute errors per variant
    tot_errs: dict[str, list[np.ndarray]] = {}
    mar_errs: dict[str, list[np.ndarray]] = {}
    tot_folds: dict[str, list[float]] = {}
    mar_folds: dict[str, list[float]] = {}

    def record(store_e, store_f, key: str, actual: pd.Series, pred: pd.Series):
        ae = (actual - pred).abs().to_numpy(dtype=float)
        store_e.setdefault(key, []).append(ae)
        store_f.setdefault(key, []).append(float(ae.mean()))

    for idx, test_season in enumerate(seasons[1:], start=1):
        train_seasons = seasons[:idx]
        tr_box = data[data["_SEASON"].isin(train_seasons)]
        te_box = data[data["_SEASON"] == test_season]
        tr_cf = data_cf.loc[tr_box.index]
        te_cf = data_cf.loc[te_box.index]

        # 1. Production (box-score train & test) with and without OOF
        m_box = _fit_and_predict_submodels(tr_box, te_box, pace_f, home_f, away_f, margin_f, with_oof=True)
        dates_list.append(m_box["GAME_DATE"].astype(str).to_numpy())
        act_t, act_m = m_box["ACTUAL_TOTAL"], m_box["ACTUAL_MARGIN"]

        record(tot_errs, tot_folds, "prod_oof", act_t, m_box["PRED_TOTAL_OOF"])
        record(tot_errs, tot_folds, "raw_no_oof", act_t, m_box["PRED_TOTAL_RAW"])
        record(tot_errs, tot_folds, "oof_playoff_only", act_t, m_box["PRED_TOTAL_PO_ONLY"])
        record(tot_errs, tot_folds, "last10_base", act_t, m_box["BASE_TOTAL"])

        record(mar_errs, mar_folds, "prod_oof", act_m, m_box["PRED_MARGIN_OOF"])
        record(mar_errs, mar_folds, "raw_no_oof", act_m, m_box["PRED_MARGIN_RAW"])
        record(mar_errs, mar_folds, "last10_base", act_m, m_box["BASE_MARGIN"])

        # 2. Live-like availability audit (raw Ridge + OOF total)
        m_serve = _fit_and_predict_submodels(tr_box, te_cf, pace_f, home_f, away_f, margin_f, with_oof=True)
        m_retrain = _fit_and_predict_submodels(tr_cf, te_cf, pace_f, home_f, away_f, margin_f, with_oof=True)
        m_noroster = _fit_and_predict_submodels(tr_box, te_box, pace_f, home_no_r, away_no_r, margin_no_r, with_oof=True)

        for label, frame in (("live_serve", m_serve), ("live_retrain", m_retrain), ("no_roster", m_noroster)):
            assert len(frame) == len(m_box), f"row count mismatch on {test_season} {label}"
            record(tot_errs, tot_folds, f"{label}_oof", frame["ACTUAL_TOTAL"], frame["PRED_TOTAL_OOF"])
            record(tot_errs, tot_folds, f"{label}_raw", frame["ACTUAL_TOTAL"], frame["PRED_TOTAL_RAW"])
            record(mar_errs, mar_folds, f"{label}_oof", frame["ACTUAL_MARGIN"], frame["PRED_MARGIN_OOF"])
            record(mar_errs, mar_folds, f"{label}_raw", frame["ACTUAL_MARGIN"], frame["PRED_MARGIN_RAW"])

        # 3. Margin feature simplification (raw Ridge, box-score & live-like retrain)
        h_tr_b, _ = _prepare_targets(tr_box)
        h_te_b, _ = _prepare_targets(te_box)
        h_tr_c, _ = _prepare_targets(tr_cf)
        h_te_c, _ = _prepare_targets(te_cf)
        # Align to m_box GAME_IDs
        h_te_b = h_te_b.set_index("GAME_ID").loc[m_box["GAME_ID"]].reset_index()
        h_te_c = h_te_c.set_index("GAME_ID").loc[m_box["GAME_ID"]].reset_index()
        y_m = h_te_b["TARGET_MARGIN"]

        for vname, cols in margin_variants.items():
            p_b = _ridge_pipeline().fit(h_tr_b[cols], h_tr_b["TARGET_MARGIN"]).predict(h_te_b[cols])
            p_c = _ridge_pipeline().fit(h_tr_c[cols], h_tr_c["TARGET_MARGIN"]).predict(h_te_c[cols])
            record(mar_errs, mar_folds, f"feat_box/{vname}", y_m, pd.Series(p_b, index=y_m.index))
            record(mar_errs, mar_folds, f"feat_cf/{vname}", y_m, pd.Series(p_c, index=y_m.index))

    dates = np.concatenate(dates_list)
    tot_p = {k: np.concatenate(v) for k, v in tot_errs.items()}
    mar_p = {k: np.concatenate(v) for k, v in mar_errs.items()}

    results = {
        "generated_utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "seed": SEED,
        "n_boot": N_BOOT,
        "games": int(len(dates)),
        "part1_oof_correction": {
            "total_raw_vs_prod_oof": _ci_summary(tot_p["raw_no_oof"], tot_p["prod_oof"], dates, tot_folds["raw_no_oof"], tot_folds["prod_oof"]),
            "total_po_only_vs_prod_oof": _ci_summary(tot_p["oof_playoff_only"], tot_p["prod_oof"], dates, tot_folds["oof_playoff_only"], tot_folds["prod_oof"]),
            "total_po_only_vs_raw": _ci_summary(tot_p["oof_playoff_only"], tot_p["raw_no_oof"], dates, tot_folds["oof_playoff_only"], tot_folds["raw_no_oof"]),
            "total_po_only_vs_last10": _ci_summary(tot_p["oof_playoff_only"], tot_p["last10_base"], dates, tot_folds["oof_playoff_only"], tot_folds["last10_base"]),
            "margin_raw_vs_prod_oof": _ci_summary(mar_p["raw_no_oof"], mar_p["prod_oof"], dates, mar_folds["raw_no_oof"], mar_folds["prod_oof"]),
            "margin_raw_vs_last10": _ci_summary(mar_p["raw_no_oof"], mar_p["last10_base"], dates, mar_folds["raw_no_oof"], mar_folds["last10_base"]),
        },
        "part2_live_availability": {
            "total_oof_live_serve_vs_last10": _ci_summary(tot_p["live_serve_oof"], tot_p["last10_base"], dates, tot_folds["live_serve_oof"], tot_folds["last10_base"]),
            "total_oof_live_retrain_vs_serve": _ci_summary(tot_p["live_retrain_oof"], tot_p["live_serve_oof"], dates, tot_folds["live_retrain_oof"], tot_folds["live_serve_oof"]),
            "total_oof_no_roster_vs_serve": _ci_summary(tot_p["no_roster_oof"], tot_p["live_serve_oof"], dates, tot_folds["no_roster_oof"], tot_folds["live_serve_oof"]),
            "margin_raw_live_serve_vs_last10": _ci_summary(mar_p["live_serve_raw"], mar_p["last10_base"], dates, mar_folds["live_serve_raw"], mar_folds["last10_base"]),
            "margin_raw_live_retrain_vs_serve": _ci_summary(mar_p["live_retrain_raw"], mar_p["live_serve_raw"], dates, mar_folds["live_retrain_raw"], mar_folds["live_serve_raw"]),
            "margin_raw_no_roster_vs_serve": _ci_summary(mar_p["no_roster_raw"], mar_p["live_serve_raw"], dates, mar_folds["no_roster_raw"], mar_folds["live_serve_raw"]),
            "margin_raw_live_retrain_vs_no_roster": _ci_summary(mar_p["live_retrain_raw"], mar_p["no_roster_raw"], dates, mar_folds["live_retrain_raw"], mar_folds["no_roster_raw"]),
            "margin_oof_live_retrain_vs_serve": _ci_summary(mar_p["live_retrain_oof"], mar_p["live_serve_oof"], dates, mar_folds["live_retrain_oof"], mar_folds["live_serve_oof"]),
            "margin_raw_vs_oof_on_live_serve": _ci_summary(mar_p["live_serve_raw"], mar_p["live_serve_oof"], dates, mar_folds["live_serve_raw"], mar_folds["live_serve_oof"]),
        },
        "part3_margin_simplification": {
            f"box/{k}": _ci_summary(mar_p[f"feat_box/{k}"], mar_p["feat_box/margin_11"], dates, mar_folds[f"feat_box/{k}"], mar_folds["feat_box/margin_11"])
            for k in margin_variants if k != "margin_11"
        } | {
            f"cf/{k}": _ci_summary(mar_p[f"feat_cf/{k}"], mar_p["feat_cf/margin_11"], dates, mar_folds[f"feat_cf/{k}"], mar_folds["feat_cf/margin_11"])
            for k in margin_variants if k != "margin_11"
        },
        "summary_maes": {
            "total": {k: round(float(v.mean()), 4) for k, v in tot_p.items()},
            "margin": {k: round(float(v.mean()), 4) for k, v in mar_p.items()},
        },
    }

    (OUT_DIR / "results.json").write_text(json.dumps(results, indent=2) + "\n")
    print("\n=== SUMMARY TOTAL MAE ===")
    for k, v in results["summary_maes"]["total"].items():
        print(f"  {k:25s}: {v:.4f}")
    print("\n=== SUMMARY MARGIN MAE ===")
    for k, v in results["summary_maes"]["margin"].items():
        print(f"  {k:25s}: {v:.4f}")
    for section in ("part1_oof_correction", "part2_live_availability", "part3_margin_simplification"):
        print(f"\n=== {section} ===")
        for k, r in results[section].items():
            print(f"  {k:40s} {r['mae']:.4f} vs {r['ref_mae']:.4f}  diff {r['mean_diff']:+.4f} [{r['ci_low']:+.4f}, {r['ci_high']:+.4f}]  better {r['seasons_better']}/5")
    return 0


if __name__ == "__main__":
    sys.exit(main())
