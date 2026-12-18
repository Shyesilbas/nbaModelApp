#!/usr/bin/env python3
"""Replay the live /predict/game_full player path on 2025-26 and compare rotation-cut settings on every listed player.

Holdout models (models/experimental/holdout_eval, fit without 2025-26). The injury report is approximated by what a
real one says: a rotation player (15+ minutes over his last 10 games) who did not play is OUT; a player returning
after missing the team's previous game is ACTIVE. Bench players who sat are NOT listed, so the rotation cut has to
decide who of them plays, as it does live.

``redistribute_usage_and_minutes`` is wrapped and run with several (ROTATION_CORE, ROTATION_EXTRA_MIN_FLOOR,
ROTATION_MAX) settings on the same roster; each result is reconciled to the same SCORE team total. Every listed
player is scored, with 0 for a player who sat.

    NBA_MODEL_DIR=models/experimental/holdout_eval PYTHONPATH=. python3 \
        reports/backtests/2026-12-18_rotation_cut_replay/code/replay.py OUT.parquet N_DATES
"""
import contextlib
import io
import logging
import os
import sys
import warnings

warnings.filterwarnings("ignore")
logging.disable(logging.CRITICAL)
assert os.environ.get("NBA_MODEL_DIR", "").endswith("holdout_eval")

import numpy as np
import pandas as pd

import src.api.services.usage_redistribution as ur
from src.api.schemas import GameFullRequest, PlayerStatusOverride
from src.api.services.game_full import predict_game_full
from src.core.data_paths import PLAYER_TRAINING_CSV
from src.core.season_utils import date_to_season
from src.features.roster_absence import load_raw_player_games
from src.inference.team_reconciliation import team_reconciliation

OUT, N_DATES = sys.argv[1], int(sys.argv[2])
STATS = ("PTS", "REB", "AST")
ROTATION_MIN = 15.0
SETTINGS = {  # name: (ROTATION_CORE, ROTATION_EXTRA_MIN_FLOOR, ROTATION_MAX)
    "served": (ur.ROTATION_CORE, ur.ROTATION_EXTRA_MIN_FLOOR, ur.ROTATION_MAX),
    "narrow": (9, 15.0, 11),
    "wide": (11, 8.0, 14),
    "no_cut": (99, 0.0, 99),
}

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

logs = load_raw_player_games(["2025-26"])
logs["GAME_DATE"] = pd.to_datetime(logs["GAME_DATE"])
logs["TEAM"] = logs["MATCHUP"].str.split().str[0]
logs["MIN"] = pd.to_numeric(logs["MIN"], errors="coerce")
logs = logs[logs["MIN"] > 0].sort_values("GAME_DATE")
team_dates = {t: sorted(g.unique()) for t, g in logs.groupby("TEAM")["GAME_DATE"]}
played_on = {(t, d): set(g) for (t, d), g in logs.groupby(["TEAM", "GAME_DATE"])["Player_ID"]}


def report(team, date):
    """What a real injury report would list: rotation players who sit are OUT, returning players ACTIVE."""
    before = logs[(logs.TEAM == team) & (logs.GAME_DATE < date)]
    avg_min = before.groupby("Player_ID")["MIN"].apply(lambda m: m.tail(10).mean())
    tonight = played_on.get((team, date), set())
    prev = [d for d in team_dates.get(team, []) if d < date]
    last = played_on.get((team, prev[-1]), set()) if prev else set()
    out = [PlayerStatusOverride(player_id=int(p), status="OUT") for p, m in avg_min.items() if p not in tonight and m >= ROTATION_MIN]
    back = [PlayerStatusOverride(player_id=int(p), status="ACTIVE") for p in tonight - last if p in avg_min.index]
    return out + back


CTX = {}
_orig = ur.redistribute_usage_and_minutes


def wrapped(roster_df, override_lookup, *args, **kwargs):
    saved = (ur.ROTATION_CORE, ur.ROTATION_EXTRA_MIN_FLOOR, ur.ROTATION_MAX)
    variants = {}
    try:
        for name, (core, floor, cap) in SETTINGS.items():
            ur.ROTATION_CORE, ur.ROTATION_EXTRA_MIN_FLOOR, ur.ROTATION_MAX = core, floor, cap
            variants[name] = _orig(roster_df.copy(), override_lookup, *args, **kwargs)
    finally:
        ur.ROTATION_CORE, ur.ROTATION_EXTRA_MIN_FLOOR, ur.ROTATION_MAX = saved
    CTX["variants"] = variants
    CTX["raw"] = roster_df.set_index("PLAYER_ID")[[f"RAW_PROJ_{s}" for s in STATS] + ["MIN_EMA_10"]].copy()
    return variants["served"]


ur.redistribute_usage_and_minutes = wrapped

print(len(games), "games", flush=True)
frames = []
for g in games.itertuples():
    ds = g.GAME_DATE.strftime("%Y-%m-%d")
    CTX.clear()
    try:
        ov = report(g.HOME, g.GAME_DATE) + report(g.AWAY, g.GAME_DATE)
        with contextlib.redirect_stdout(io.StringIO()):
            r = predict_game_full(GameFullRequest(home_team_id=g.HOME, away_team_id=g.AWAY, prediction_date=ds,
                                                  player_status_overrides=ov))
    except Exception as e:  # noqa: BLE001
        print("skip", g.GAME_ID, e, flush=True)
        continue
    ref = cur[cur.GAME_ID == g.GAME_ID].set_index("PLAYER_ID")
    team_score = {g.HOME: r.score_prediction.home, g.AWAY: r.score_prediction.away}
    rows = {}
    for name, vdf in CTX["variants"].items():
        for team, is_home in ((g.HOME, 1), (g.AWAY, 0)):
            tdf = vdf[vdf["IS_HOME"] == is_home]
            f, _ = team_reconciliation(tdf, team_score[team])
            for (_, p), fac in zip(tdf.iterrows(), f):
                pid = int(p["PLAYER_ID"])
                row = rows.setdefault(pid, dict(GAME_ID=g.GAME_ID, GAME_DATE=ds, TEAM=team, PLAYER_ID=pid))
                row[f"{name}_STATUS"] = p["STATUS"]
                row[f"{name}_MIN"] = float(p["PROJ_MIN"])
                for s in STATS:
                    row[f"{name}_{s}"] = float(p[f"RAW_PROJ_{s}"]) * float(fac)
    raw = CTX["raw"]
    for pid, row in rows.items():
        a = ref.loc[pid] if pid in ref.index else None
        row["PLAYED"] = a is not None
        row["MIN_EMA_10"] = float(raw.loc[pid, "MIN_EMA_10"]) if pid in raw.index else np.nan
        for s in STATS:
            row[f"model_{s}"] = float(raw.loc[pid, f"RAW_PROJ_{s}"]) if pid in raw.index else np.nan
            row[f"ACT_{s}"] = float(a[f"TARGET_{s}"]) if a is not None else 0.0
    frames.append(pd.DataFrame(rows.values()))
    if len(frames) % 25 == 0:
        print(len(frames), "games", flush=True)
        pd.concat(frames).to_parquet(OUT)
pd.concat(frames).to_parquet(OUT)
print("done", len(frames))
