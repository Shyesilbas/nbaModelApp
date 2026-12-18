"""Shot-profile features for PLAYER PTS/REB/AST, walk-forward against the production v17 feature list.

Every field goal attempt (data/experimental/shots, fetched by fetch_shots.py) is turned into pre-game
player features. All rolling values use only earlier games of the same player (shift(1) before the EMA).

Groups tested on top of the 24 production features (carry-forward rotation, as in production):
  A  shot quality / luck: XPTS_EMA_10 (expected FG points per game from shot zone + distance),
     LUCK_EMA_10 (actual FG points minus expected, per game). Hot or cold shooting that should regress.
  B  blowout exposure: Q4_FGA_SHARE_EMA_10 (share of the player's attempts taken in the 4th quarter),
     EXP_ABS_MARGIN (|pre-game Elo diff with home court| / 28, a point-scale expected margin),
     BLOWOUT_EXPOSURE (their product). Starters who score late lose those minutes in lopsided games.
  C  shot map: RIM_SHARE_EMA_10 (restricted area), THREE_SHARE_EMA_10, MID_SHARE_EMA_10.

Expected FG% table: league make rate by (zone, 2-ft distance bin) of the previous season; 2020-21 uses its own
season (it is only ever a training season, never a test season). The locked 2026-27 season is not used.
Model settings: production LightGBM (PlayerModelTrainer._model_pipeline). Seed: LightGBM default seed and
numpy default_rng(0) for nothing stochastic here; CIs use the project's date-block bootstrap.
Usage: PYTHONPATH=. python3 reports/backtests/2026-12-18_shot_profile_features/code/shot_profile_exp.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from scripts.walk_forward_benchmark import PLAYER_ROTATION_FEATURES, SEASONS, _player_carry_forward
from src.core.data_paths import PLAYER_TRAINING_CSV
from src.evaluation.bootstrap import paired_block_bootstrap
from src.features.continuous_elo import HOME_COURT_ADVANTAGE
from src.features.player_form import add_player_matchup_features
from src.features.roster_absence import load_raw_player_games
from src.training.player_trainer import PlayerModelTrainer

ROOT = Path(__file__).resolve().parents[4]
OUT = Path(__file__).resolve().parents[1]
SHOTS = ROOT / "data/experimental/shots"
ELO_PER_POINT = 28.0

GROUPS = {
    "A_luck": ["XPTS_EMA_10", "LUCK_EMA_10"],
    "B_blowout": ["Q4_FGA_SHARE_EMA_10", "EXP_ABS_MARGIN", "BLOWOUT_EXPOSURE"],
    "C_shotmap": ["RIM_SHARE_EMA_10", "THREE_SHARE_EMA_10", "MID_SHARE_EMA_10"],
}
GROUPS["ALL"] = GROUPS["A_luck"] + GROUPS["B_blowout"] + GROUPS["C_shotmap"]


def load_shots() -> pd.DataFrame:
    frames = []
    for s in SEASONS:
        df = pd.read_csv(SHOTS / f"shots_{s}.csv", dtype={"GAME_ID": str})
        df["_SEASON"] = s
        frames.append(df)
    sh = pd.concat(frames, ignore_index=True)
    sh["GAME_ID"] = sh["GAME_ID"].str.zfill(10)
    sh["IS3"] = (sh["SHOT_TYPE"] == "3PT Field Goal").astype(int)
    sh["VAL"] = np.where(sh["IS3"] == 1, 3, 2)
    sh["DBIN"] = sh["SHOT_DISTANCE"].clip(upper=40) // 2
    # Previous season's league make rate per (zone, distance bin), keyed by the season it is applied to;
    # 2020-21 falls back to itself.
    prev = {s: SEASONS[i - 1] if i else s for i, s in enumerate(SEASONS)}
    rate_applied = []
    for s in SEASONS:
        src = prev[s]
        r = sh[sh["_SEASON"] == src].groupby(["SHOT_ZONE_BASIC", "DBIN"])["SHOT_MADE_FLAG"].agg(["sum", "count"]).reset_index()
        r["_SEASON"] = s
        rate_applied.append(r)
    rate = pd.concat(rate_applied, ignore_index=True)
    zone = rate.groupby(["_SEASON", "SHOT_ZONE_BASIC"])[["sum", "count"]].transform("sum")
    rate["XFG"] = (rate["sum"] + 20 * zone["sum"] / zone["count"]) / (rate["count"] + 20)  # shrink thin bins to zone rate
    sh = sh.merge(rate[["_SEASON", "SHOT_ZONE_BASIC", "DBIN", "XFG"]], on=["_SEASON", "SHOT_ZONE_BASIC", "DBIN"], how="left")
    sh["XFG"] = sh["XFG"].fillna(sh["SHOT_MADE_FLAG"].mean())
    sh["XPTS"] = sh["XFG"] * sh["VAL"]
    sh["FGPTS"] = sh["SHOT_MADE_FLAG"] * sh["VAL"]
    sh["Q4"] = (sh["PERIOD"] == 4).astype(int)
    sh["RIM"] = (sh["SHOT_ZONE_BASIC"] == "Restricted Area").astype(int)
    sh["MID"] = (sh["SHOT_ZONE_BASIC"] == "Mid-Range").astype(int)
    g = sh.groupby(["PLAYER_ID", "GAME_ID"]).agg(
        FGA=("VAL", "size"), XPTS=("XPTS", "sum"), FGPTS=("FGPTS", "sum"), Q4=("Q4", "sum"),
        RIM=("RIM", "sum"), THREE=("IS3", "sum"), MIDC=("MID", "sum")).reset_index()
    return g


def player_shot_features() -> pd.DataFrame:
    """Per player-game shot aggregates on the box-score spine (games with zero attempts count as zero)."""
    logs = load_raw_player_games(SEASONS)
    logs["GAME_ID"] = logs["Game_ID"].astype(str).str.zfill(10)
    logs["GAME_DATE"] = pd.to_datetime(logs["GAME_DATE"])
    logs["MIN"] = pd.to_numeric(logs["MIN"], errors="coerce")
    sp = logs[logs["MIN"] > 0][["Player_ID", "GAME_ID", "GAME_DATE"]].drop_duplicates(["Player_ID", "GAME_ID"])
    sp = sp.merge(load_shots().rename(columns={"PLAYER_ID": "Player_ID"}), on=["Player_ID", "GAME_ID"], how="left")
    cnt = ["FGA", "XPTS", "FGPTS", "Q4", "RIM", "THREE", "MIDC"]
    sp[cnt] = sp[cnt].fillna(0.0)
    sp["LUCK"] = sp["FGPTS"] - sp["XPTS"]
    fga = sp["FGA"].where(sp["FGA"] > 0)
    sp["Q4_SH"], sp["RIM_SH"], sp["THREE_SH"], sp["MID_SH"] = (sp["Q4"] / fga, sp["RIM"] / fga,
                                                              sp["THREE"] / fga, sp["MIDC"] / fga)
    sp = sp.sort_values(["Player_ID", "GAME_DATE", "GAME_ID"])
    grp = sp.groupby("Player_ID")
    for src, dst in (("XPTS", "XPTS_EMA_10"), ("LUCK", "LUCK_EMA_10"), ("Q4_SH", "Q4_FGA_SHARE_EMA_10"),
                     ("RIM_SH", "RIM_SHARE_EMA_10"), ("THREE_SH", "THREE_SHARE_EMA_10"), ("MID_SH", "MID_SHARE_EMA_10")):
        # shift(1): only games completed before this one. Share EMAs skip zero-attempt games (NaN).
        sp[dst] = grp[src].transform(lambda x: x.shift(1).ewm(span=10, min_periods=3, ignore_na=True).mean())
    return sp[["Player_ID", "GAME_ID"] + [c for c in GROUPS["ALL"] if c.endswith("_EMA_10")]]


def load_players(feats: list[str]) -> pd.DataFrame:
    """The walk-forward player rows (same filter as scripts/walk_forward_benchmark.py) plus join keys."""
    keep = {"SEASON_ID", "GAME_ID", "Player_ID", "TEAM_ABBREVIATION", "GAME_DATE", "TARGET_PTS", "TARGET_REB",
            "TARGET_AST", "PLAYER_POSITION_GROUP", "PTS_EMA_10", "REB_EMA_10", "AST_EMA_10", "ELO_DIFF"} | set(feats)
    d = pd.read_csv(PLAYER_TRAINING_CSV, usecols=lambda c: c in keep or "_ALLOWED_LAST_10" in c)
    d = add_player_matchup_features(d)
    year = pd.to_numeric(d["SEASON_ID"], errors="coerce") % 10000
    d["_SEASON"] = year.map(lambda y: f"{int(y)}-{str(int(y) + 1)[-2:]}" if pd.notna(y) else None)
    d = d[d["_SEASON"].isin(SEASONS)]
    d["GAME_DATE"] = pd.to_datetime(d["GAME_DATE"], errors="coerce")
    d = d.dropna(subset=["_SEASON", "GAME_DATE"]).sort_values("GAME_DATE").reset_index(drop=True)
    d["GAME_ID"] = d["GAME_ID"].astype(str).str.split(".").str[0].str.zfill(10)
    return d


def main() -> int:
    feats = list(joblib.load(ROOT / "models/production/player_features.pkl"))
    d = load_players(feats)
    d[PLAYER_ROTATION_FEATURES] = _player_carry_forward(d)  # production contract: carry-forward rotation
    n0 = len(d)
    d = d.merge(player_shot_features(), on=["Player_ID", "GAME_ID"], how="left")
    assert len(d) == n0, "shot merge changed the row count"
    signed = d["ELO_DIFF"] + np.where(d["IS_HOME"] == 1, HOME_COURT_ADVANTAGE, -HOME_COURT_ADVANTAGE)
    d["EXP_ABS_MARGIN"] = signed.abs() / ELO_PER_POINT
    d["BLOWOUT_EXPOSURE"] = d["Q4_FGA_SHARE_EMA_10"] * d["EXP_ABS_MARGIN"]
    coverage = d[GROUPS["ALL"]].notna().mean().round(3).to_dict()
    print(f"rows {len(d)}, coverage {coverage}", flush=True)

    variants = {"prod": feats} | {k: feats + v for k, v in GROUPS.items()}
    seasons = sorted(d["_SEASON"].unique())
    rows, pooled = [], {}
    for idx, test in enumerate(seasons[1:], start=1):
        tr_d, te_d = d[d["_SEASON"].isin(seasons[:idx])], d[d["_SEASON"] == test]
        for tgt in ("pts", "reb", "ast"):
            col, basecol = f"TARGET_{tgt.upper()}", f"{tgt.upper()}_EMA_10"
            tr, te = tr_d.dropna(subset=[col]), te_d.dropna(subset=[col, basecol])
            y = te[col].to_numpy(dtype=float)
            errs = {}
            for name, fs in variants.items():
                m = PlayerModelTrainer()._model_pipeline(tgt)
                m.fit(tr[fs], tr[col])
                errs[name] = np.abs(y - m.predict(te[fs]))
            errs["ema10"] = np.abs(y - te[basecol].to_numpy(dtype=float))
            for name, e in errs.items():
                pooled.setdefault((tgt, name), []).append(e)
            pooled.setdefault((tgt, "_date"), []).append(te["GAME_DATE"].dt.strftime("%Y-%m-%d").to_numpy())
            rows.append({"season": test, "target": tgt, "n": len(te)} | {k: float(v.mean()) for k, v in errs.items()})
            print(f"{test} {tgt}: " + " ".join(f"{k} {v.mean():.4f}" for k, v in errs.items()), flush=True)

    summary = {"generated_for": "2026-12-18_shot_profile_features", "rows": int(len(d)), "coverage": coverage,
               "folds": rows, "pooled": {}}
    names = list(variants) + ["ema10"]
    lines = ["| target | variant | MAE | gain vs prod | 95% CI (date-block) | seasons better than prod |",
             "|---|---|---:|---:|---|---:|"]
    for tgt in ("pts", "reb", "ast"):
        dates = np.concatenate(pooled[(tgt, "_date")])
        base = np.concatenate(pooled[(tgt, "prod")])
        for name in names:
            e = np.concatenate(pooled[(tgt, name)])
            entry = {"mae": float(e.mean())}
            gain_txt, ci_txt, better_txt = "", "", ""
            if name != "prod":
                diff = e - base  # negative = variant better
                bs = paired_block_bootstrap(diff, dates) or {}
                entry["delta_vs_prod"] = float(diff.mean())
                entry["bootstrap"] = bs
                better = sum(r[name] < r["prod"] for r in rows if r["target"] == tgt)
                entry["seasons_better"] = int(better)
                gain_txt = f"{-diff.mean():+.4f}"
                lo, hi = bs.get("ci_low"), bs.get("ci_high")
                ci_txt = f"[{-hi:+.4f}, {-lo:+.4f}]" if lo is not None else ""
                better_txt = f"{better}/5"
            summary["pooled"][f"{tgt}:{name}"] = entry
            lines.append(f"| {tgt.upper()} | {name} | {e.mean():.4f} | {gain_txt} | {ci_txt} | {better_txt} |")
    (OUT / "results.md").write_text("\n".join(lines) + "\n")
    (OUT / "results.json").write_text(json.dumps(summary, indent=2, default=float))
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    sys.exit(main())
