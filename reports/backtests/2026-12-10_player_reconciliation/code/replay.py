#!/usr/bin/env python3
"""Replay the live /predict/game_full player path on 2025-26 with the holdout models (fit without 2025-26).

Writes one row per listed player: status, projected minutes, raw and served points/rebounds/assists, the
team score the players were reconciled to, and the box score line (0 and PLAYED=False when he sat).

    NBA_MODEL_DIR=models/experimental/holdout_eval PYTHONPATH=. python3 \
        reports/backtests/2026-12-10_player_reconciliation/code/replay.py OUT.parquet N_DATES
"""
import contextlib, io, logging, os, sys, warnings
warnings.filterwarnings("ignore"); logging.disable(logging.CRITICAL)
assert os.environ.get("NBA_MODEL_DIR", "").endswith("holdout_eval")
import numpy as np, pandas as pd
from src.core.data_paths import PLAYER_TRAINING_CSV
from src.core.season_utils import date_to_season
from src.api.schemas import GameFullRequest
from src.api.services.game_full import predict_game_full

OUT, N_DATES = sys.argv[1], int(sys.argv[2])
train = pd.read_csv(PLAYER_TRAINING_CSV, dtype={"GAME_ID": str})
train["GAME_DATE"] = pd.to_datetime(train.GAME_DATE)
cur = train[(train.GAME_DATE.map(date_to_season) == "2025-26") & (train.SEASON_TYPE == "Regular Season")]
games = cur.groupby("GAME_ID").agg(GAME_DATE=("GAME_DATE", "first")).reset_index()
teams = cur.groupby(["GAME_ID", "IS_HOME"]).TEAM_ABBREVIATION.first().unstack()
teams.columns = [bool(c) for c in teams.columns]
games["HOME"], games["AWAY"] = games.GAME_ID.map(teams[True]), games.GAME_ID.map(teams[False])
dates = sorted(games.GAME_DATE.unique())
pick = [dates[int(i)] for i in np.linspace(15, len(dates) - 1, N_DATES)]
games = games[games.GAME_DATE.isin(pick) & games.HOME.notna() & games.AWAY.notna()]
print(len(games), "games", flush=True)
frames = []
for g in games.itertuples():
    ds = g.GAME_DATE.strftime("%Y-%m-%d")
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            r = predict_game_full(GameFullRequest(home_team_id=g.HOME, away_team_id=g.AWAY, prediction_date=ds))
    except Exception as e:  # noqa: BLE001
        print("skip", g.GAME_ID, e, flush=True); continue
    ref = cur[cur.GAME_ID == g.GAME_ID].set_index("PLAYER_ID")
    rows = []
    for side, plist, score, team in (("H", r.home_players, r.score_prediction.home, g.HOME), ("A", r.away_players, r.score_prediction.away, g.AWAY)):
        for p in plist:
            a = ref.loc[p.player_id] if p.player_id in ref.index else None
            rows.append(dict(GAME_ID=g.GAME_ID, GAME_DATE=ds, TEAM=team, PLAYER_ID=p.player_id, STATUS=p.status, MIN=p.proj_min,
                             RAW_PTS=p.raw_pts, PTS=p.proj_pts, REB=p.proj_reb, AST=p.proj_ast, FACTOR=p.scale_factor,
                             TEAM_SCORE=score, PLAYED=a is not None,
                             ACT_PTS=float(a.TARGET_PTS) if a is not None else 0.0, ACT_REB=float(a.TARGET_REB) if a is not None else 0.0,
                             ACT_AST=float(a.TARGET_AST) if a is not None else 0.0,
                             EMA_PTS=float(a.PTS_EMA_10) if a is not None and "PTS_EMA_10" in ref.columns else np.nan))
        rows_team_act = ref[ref.TEAM_ABBREVIATION == team].TARGET_PTS.sum()
        for row in rows:
            if row["TEAM"] == team: row["TEAM_ACT"] = rows_team_act
    frames.append(pd.DataFrame(rows))
    if len(frames) % 25 == 0:
        print(len(frames), "games", flush=True); pd.concat(frames).to_parquet(OUT)
pd.concat(frames).to_parquet(OUT)
print("done", len(frames))
