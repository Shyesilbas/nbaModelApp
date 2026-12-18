"""Fetch every field goal attempt (stats.nba.com ShotChartDetail, one call per team-season-type).

Writes data/experimental/shots/shots_<season>.csv for 2020-21..2025-26 (regular season + playoffs).
The locked 2026-27 season is not fetched. Usage:
PYTHONPATH=. python3 reports/backtests/2026-12-18_shot_profile_features/code/fetch_shots.py
"""
from __future__ import annotations

import sys
import time
from pathlib import Path

import pandas as pd
from nba_api.stats.endpoints import shotchartdetail
from nba_api.stats.static import teams

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / "data/experimental/shots"
SEASONS = ["2020-21", "2021-22", "2022-23", "2023-24", "2024-25", "2025-26"]
KEEP = ["GAME_ID", "GAME_DATE", "PLAYER_ID", "TEAM_ID", "PERIOD", "MINUTES_REMAINING", "SECONDS_REMAINING",
        "ACTION_TYPE", "SHOT_TYPE", "SHOT_ZONE_BASIC", "SHOT_DISTANCE", "LOC_X", "LOC_Y", "SHOT_MADE_FLAG"]


def fetch(team_id: int, season: str, kind: str) -> pd.DataFrame:
    for attempt in range(4):
        try:
            r = shotchartdetail.ShotChartDetail(team_id=team_id, player_id=0, season_nullable=season,
                                                season_type_all_star=kind, context_measure_simple="FGA", timeout=60)
            return r.get_data_frames()[0]
        except Exception as exc:  # network hiccups: back off and retry
            print(f"  retry {attempt + 1} {team_id} {season} {kind}: {exc}", flush=True)
            time.sleep(5 * (attempt + 1))
    raise RuntimeError(f"failed {team_id} {season} {kind}")


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    for season in SEASONS:
        path = OUT / f"shots_{season}.csv"
        if path.exists():
            print(f"{season}: exists, skip")
            continue
        frames = []
        for t in teams.get_teams():
            for kind in ("Regular Season", "Playoffs"):
                df = fetch(t["id"], season, kind)
                if not df.empty:
                    frames.append(df[KEEP].assign(IS_PLAYOFF=int(kind == "Playoffs")))
                time.sleep(0.6)
        out = pd.concat(frames, ignore_index=True)
        out.to_csv(path, index=False)
        print(f"{season}: {len(out)} shots, {out['GAME_ID'].nunique()} games", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
