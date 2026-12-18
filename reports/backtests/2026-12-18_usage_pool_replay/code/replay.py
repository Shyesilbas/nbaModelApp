#!/usr/bin/env python3
"""Replay the live /predict/game_full player path on 2025-26 with known absences and compare usage-pool variants.

Holdout models (models/experimental/holdout_eval, fit without 2025-26). For each sampled game the injury report is
replaced by what actually happened: every player who appeared for the team earlier in the season and did not play
tonight is OUT; a player who played tonight after missing the team's previous game is ACTIVE (a returning player is
on the real report too). Healthy scratches are therefore also OUT, which a real report would not say.

Inside one call, ``redistribute_usage_and_minutes`` is wrapped and run three ways on the same roster:
  served    - production rule: an OUT player's projection feeds teammates (70% PTS, 60% REB/AST)
  no_pool   - OUT players hand over nothing
  presence  - the handed-over line is multiplied by the share of the team's previous 10 games the OUT player played
                (teammates' EMA-10 already carries the part of his absence that happened in that window)
Each variant is then reconciled to the same SCORE team total with ``team_reconciliation``, as game_full does.

    NBA_MODEL_DIR=models/experimental/holdout_eval PYTHONPATH=. python3 \
        reports/backtests/2026-12-18_usage_pool_replay/code/replay.py OUT.parquet N_DATES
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
logs = logs[logs["MIN"] > 0]
team_dates = {t: sorted(g.unique()) for t, g in logs.groupby("TEAM")["GAME_DATE"]}
played_on = {(t, d): set(g) for (t, d), g in logs.groupby(["TEAM", "GAME_DATE"])["Player_ID"]}


def presence(team, date, pid):
    prev = [d for d in team_dates.get(team, []) if d < date][-10:]
    return sum(pid in played_on.get((team, d), set()) for d in prev) / len(prev) if prev else 0.0


def oracle_overrides(team, date):
    before = logs[(logs.TEAM == team) & (logs.GAME_DATE < date)]
    tonight = played_on.get((team, date), set())
    prev = [d for d in team_dates.get(team, []) if d < date]
    last = played_on.get((team, prev[-1]), set()) if prev else set()
    out = [PlayerStatusOverride(player_id=int(p), status="OUT") for p in set(before.Player_ID) - tonight]
    back = [PlayerStatusOverride(player_id=int(p), status="ACTIVE") for p in tonight - last if p in set(before.Player_ID)]
    return out + back


CTX = {}
_orig = ur.redistribute_usage_and_minutes


def wrapped(roster_df, override_lookup, *args, **kwargs):
    outs = {pid for pid, e in override_lookup.items() if isinstance(pid, int) and str(e.get("status", "")).upper() == "OUT"}
    is_out = roster_df["PLAYER_ID"].isin(outs)
    variants = {}
    for name in ("served", "no_pool", "presence"):
        df = roster_df.copy()
        if name != "served":
            w = 0.0 if name == "no_pool" else df.loc[is_out].apply(
                lambda r: presence(r["TEAM_ABBREVIATION"], CTX["date"], r["PLAYER_ID"]), axis=1)
            for s in STATS:
                df.loc[is_out, f"RAW_PROJ_{s}"] = df.loc[is_out, f"RAW_PROJ_{s}"] * w
        variants[name] = _orig(df, override_lookup, *args, **kwargs)
    pres = roster_df.loc[is_out].apply(lambda r: presence(r["TEAM_ABBREVIATION"], CTX["date"], r["PLAYER_ID"]), axis=1)
    CTX["variants"], CTX["raw"] = variants, roster_df[["PLAYER_ID"] + [f"RAW_PROJ_{s}" for s in STATS]].copy()
    CTX["out_presence"] = dict(zip(roster_df.loc[is_out, "PLAYER_ID"], pres)) if len(pres) else {}
    return variants["served"]


ur.redistribute_usage_and_minutes = wrapped

print(len(games), "games", flush=True)
frames = []
for g in games.itertuples():
    ds = g.GAME_DATE.strftime("%Y-%m-%d")
    CTX.clear()
    CTX["date"] = g.GAME_DATE
    try:
        ov = oracle_overrides(g.HOME, g.GAME_DATE) + oracle_overrides(g.AWAY, g.GAME_DATE)
        with contextlib.redirect_stdout(io.StringIO()):
            r = predict_game_full(GameFullRequest(home_team_id=g.HOME, away_team_id=g.AWAY, prediction_date=ds,
                                                  player_status_overrides=ov))
    except Exception as e:  # noqa: BLE001
        print("skip", g.GAME_ID, e, flush=True)
        continue
    ref = cur[cur.GAME_ID == g.GAME_ID].set_index("PLAYER_ID")
    raw = CTX["raw"].set_index("PLAYER_ID")
    team_score = {g.HOME: r.score_prediction.home, g.AWAY: r.score_prediction.away}
    rows = {}
    for name, vdf in CTX["variants"].items():
        for team, is_home in ((g.HOME, 1), (g.AWAY, 0)):
            tdf = vdf[vdf["IS_HOME"] == is_home]
            f, _ = team_reconciliation(tdf, team_score[team])
            for (_, p), fac in zip(tdf.iterrows(), f):
                pid = int(p["PLAYER_ID"])
                row = rows.setdefault(pid, dict(GAME_ID=g.GAME_ID, GAME_DATE=ds, TEAM=team, PLAYER_ID=pid,
                                                STATUS=p["STATUS"], PROJ_MIN=float(p["PROJ_MIN"])))
                for s in STATS:
                    row[f"{name}_{s}"] = float(p[f"RAW_PROJ_{s}"]) * float(fac)
                    row[f"{name}_PRE_{s}"] = float(p[f"RAW_PROJ_{s}"])
    out_pres = CTX["out_presence"]
    for pid, row in rows.items():
        a = ref.loc[pid] if pid in ref.index else None
        row["PLAYED"] = a is not None
        for s in STATS:
            row[f"model_{s}"] = float(raw.loc[pid, f"RAW_PROJ_{s}"]) if pid in raw.index else np.nan
            row[f"ACT_{s}"] = float(a[f"TARGET_{s}"]) if a is not None else 0.0
            row[f"EMA_{s}"] = float(a[f"{s}_EMA_10"]) if a is not None else np.nan
        team_outs = {k: v for k, v in out_pres.items() if rows.get(k, {}).get("TEAM") == row["TEAM"]}
        row["TEAM_OUT_N"] = len(team_outs)
        row["TEAM_OUT_FRESH"] = sum(v >= 0.5 for v in team_outs.values())
    frames.append(pd.DataFrame(rows.values()))
    if len(frames) % 25 == 0:
        print(len(frames), "games", flush=True)
        pd.concat(frames).to_parquet(OUT)
pd.concat(frames).to_parquet(OUT)
print("done", len(frames))
