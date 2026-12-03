#!/usr/bin/env python3
"""Fetch play-by-play, arena and officials from ESPN for finished games the static demo lacks.

The cloud cannot reach stats.nba.com, so before the Pages run builds the store and exports, this writes
``raw/play_by_play/<id>.json`` and ``raw/game_summaries/<id>.json`` from ESPN
(``src/ingestion/espn_play_by_play.py``) for every finished game of the season that has neither a raw
play-by-play file nor an exported one in ``--site``. Games exported earlier keep their stats.nba.com
data, so only new games are fetched.

Usage:
    PYTHONPATH=. python3 scripts/ops/fetch_espn_extras.py --season 2026-27 --site site/api --limit 60
"""
from __future__ import annotations

import argparse
import importlib.util
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

_spec = importlib.util.spec_from_file_location("build_static_site", Path(__file__).with_name("build_static_site.py"))
_site = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_site)


def missing_games(season: str, site: Path) -> pd.DataFrame:
    from src.core.data_paths import get_data_paths

    results = pd.read_csv(get_data_paths(season).game_results, dtype={"GAME_ID": str})
    results = results[results["HOME_SCORE"].notna()].copy()
    results["GAME_ID"] = results["GAME_ID"].str.split(".").str[0].str.zfill(10)
    pbp_dir = ROOT / "data" / f"season={season}" / "raw" / "play_by_play"

    def lacks(gid: str) -> bool:
        exported = site / _site.static_file(f"{_site.DATA}/play-by-play/{gid}?season={season}")
        return not exported.exists() and not (pbp_dir / f"{gid}.json").exists()

    return results[results["GAME_ID"].map(lacks)]


def main() -> int:
    from src.core.season_utils import get_default_season
    from src.ingestion.espn_play_by_play import fetch_espn_extras

    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--season", default=None, help="Season (default: active season)")
    parser.add_argument("--site", required=True, type=Path, help="Exported api/ directory of the previous run")
    parser.add_argument("--limit", type=int, default=60, help="Most games to fetch in one run (oldest first)")
    args = parser.parse_args()

    season = args.season or get_default_season()
    games = missing_games(season, args.site).sort_values("GAME_DATE").head(args.limit)
    if games.empty:
        print("ESPN extras: no finished game lacks play-by-play")
        return 0
    counts = fetch_espn_extras(games, season, ROOT)
    print(f"ESPN extras for {len(games)} games: {counts}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
