"""Per-game walk-forward predictions of the production WIN and SCORE configurations.

Same folds and fitting as scripts/walk_forward_benchmark.py: each test season (2021-22..2025-26) is
predicted by models fit only on earlier seasons. WIN is the production logistic regression fit on
box-score availability and served with the live carry-forward default (as live serving does today);
SCORE uses carry-forward roster availability in training and test (v18 contract). No injury report
exists in these rows: the model only knows who played the previous game.

Output: data/experimental/market_lines/model_walk_forward.csv
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import pandas as pd
from sklearn.impute import SimpleImputer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[4]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "scripts"))

import walk_forward_benchmark as wf  # noqa: E402

OUT = ROOT / "data/experimental/market_lines/model_walk_forward.csv"


def main() -> None:
    data = wf.load_dataset()
    data_cf = wf._carry_forward_frame(data)
    win_features = [f for f in json.loads((ROOT / "models/production/win_features.json").read_text())
                    if f in data.columns and f != "SCORE_PRED_MARGIN"]
    meta = json.loads((ROOT / "models/production/score_metadata.json").read_text())
    seasons = sorted(data["_SEASON"].unique())
    frames = []
    for idx, test_season in enumerate(seasons[1:], start=1):
        train = data[data["_SEASON"].isin(seasons[:idx])]
        test = data[data["_SEASON"] == test_season]
        print(f"fold {idx}: {seasons[:idx]} -> {test_season}", flush=True)

        train_win = train.dropna(subset=win_features + ["WIN"])
        test_home = test[test["IS_HOME"] == 1].dropna(subset=win_features + ["WIN"])
        pipe = Pipeline([("imputer", SimpleImputer(strategy="mean")), ("scaler", StandardScaler()),
                         ("clf", LogisticRegression(max_iter=1000, random_state=42))])
        pipe.fit(train_win[win_features], train_win["WIN"].astype(int))
        win = pd.DataFrame({
            "GAME_ID": test_home["GAME_ID"].to_numpy(),
            "P_HOME_MODEL": pipe.predict_proba(data_cf.loc[test_home.index, win_features])[:, 1],
            "ELO_DIFF": test_home["ELO_DIFF"].to_numpy(),
        })

        merged, _, _, _ = wf.score_fold(data_cf.loc[train.index], data_cf.loc[test.index], meta["pace_features"],
                                        meta["home_off_rtg_features"], meta["away_off_rtg_features"], meta["margin_features"])
        score = merged[["GAME_ID", "GAME_DATE", "TEAM_ABBREVIATION", "OPPONENT_ABBREVIATION", "IS_PLAYOFF",
                        "ACTUAL_MARGIN", "ACTUAL_TOTAL", "PRED_MARGIN", "PRED_TOTAL"]].copy()
        score["SEASON"] = test_season
        frames.append(score.merge(win, on="GAME_ID", how="left"))
    out = pd.concat(frames, ignore_index=True).rename(columns={"TEAM_ABBREVIATION": "HOME", "OPPONENT_ABBREVIATION": "AWAY"})
    OUT.parent.mkdir(parents=True, exist_ok=True)
    out.to_csv(OUT, index=False)
    print(f"wrote {len(out)} games to {OUT}")


if __name__ == "__main__":
    main()
