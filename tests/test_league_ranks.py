import importlib
import json

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from src.frontend_store import store
from src.frontend_store.league_ranks import compute_player_ranks, compute_team_ranks

RS = "Regular Season"


def _team(gid, team, pts, fgm, fga, tov, season_type=RS):
    return {"GAME_ID": gid, "TEAM_ABBREVIATION": team, "TEAM_NAME": team, "PTS": pts, "FGM": fgm, "FGA": fga,
            "FG3M": 10, "FG3A": 30, "FTM": 15, "FTA": 20, "AST": 25, "TOV": tov, "BLK": 5, "STL": 7, "REB": 44,
            "SEASON_TYPE": season_type}


def _player(gid, pid, team, pts, fgm, minutes=30.0, date="2025-11-01"):
    return {"GAME_ID": gid, "PLAYER_ID": pid, "PLAYER_NAME": f"P{pid}", "TEAM_ABBREVIATION": team, "GAME_DATE": date,
            "MIN": minutes, "PTS": pts, "FGM": fgm, "FGA": 20, "FG3M": 2, "FG3A": 5, "FTM": 3, "FTA": 4, "REB": 5,
            "AST": 4, "STL": 1, "BLK": 0, "TOV": 2, "PLUS_MINUS": 3, "SEASON_TYPE": RS}


def _build(season, team_bs, player_bs):
    with store.build_db(store.season_db_path(season), store.SEASON_SCHEMA) as conn:
        conn.executemany("INSERT INTO team_boxscores VALUES (?, ?)", [(r["GAME_ID"], json.dumps(r)) for r in team_bs])
        conn.executemany("INSERT INTO player_boxscores VALUES (?, ?, ?)",
                         [(r["GAME_ID"], r["PLAYER_ID"], json.dumps(r)) for r in player_bs])
    return store.connect_ro(store.season_db_path(season))


@pytest.fixture
def season_store(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "STORE_DIR", tmp_path / "store")
    team_bs = [
        _team("1", "AAA", 120, 45, 90, 10), _team("1", "BBB", 100, 38, 90, 15),
        _team("2", "AAA", 110, 40, 88, 12), _team("2", "CCC", 105, 41, 85, 12),
        _team("3", "BBB", 99, 37, 80, 14), _team("3", "CCC", 101, 39, 82, 11),
        _team("9", "AAA", 150, 60, 90, 1, season_type="Playoffs"), _team("9", "BBB", 90, 30, 90, 30, season_type="Playoffs"),
    ]
    player_bs = [
        _player("1", 1, "AAA", 30, 12), _player("2", 1, "AAA", 20, 8),
        _player("1", 2, "BBB", 40, 16), _player("3", 2, "CCC", 10, 4, date="2025-11-05"),
        _player("2", 3, "CCC", 50, 20),
        _player("3", 4, "BBB", 0, 0, minutes=0.0),
    ]
    conn = _build("2025-26", team_bs, player_bs)
    yield conn
    conn.close()


def test_team_ranks_use_regular_season_and_opponent_stats(season_store):
    body = compute_team_ranks(season_store)
    teams = {t["team"]: t for t in body["teams"]}
    assert teams["AAA"]["g"] == 2  # the playoff game is left out
    assert teams["AAA"]["values"]["PTS"] == 115.0
    assert teams["AAA"]["values"]["OPP_PTS"] == 102.5
    assert teams["AAA"]["ranks"]["PTS"] == 1
    # Lower is better for turnovers and opponent points.
    assert teams["AAA"]["ranks"]["TOV"] == 1 and teams["BBB"]["ranks"]["TOV"] == 3
    assert teams["AAA"]["ranks"]["OPP_PTS"] == 1
    # Ties share the best rank.
    assert {t["ranks"]["FT_PCT"] for t in body["teams"]} == {1}
    assert "TOV" in body["lower_is_better"]


def test_player_ranks_apply_games_and_made_shot_qualifiers(season_store):
    body = compute_player_ranks(season_store)
    assert body["season_games"] == 2
    assert body["qualifier"]["min_games"] == 1
    players = {p["id"]: p for p in body["players"]}
    assert 4 not in players  # zero minutes is not a game played
    assert players[2]["team"] == "CCC"  # latest team after a move
    assert players[3]["ranks"]["PTS"] == 1
    assert players[1]["values"]["G"] == 2 and players[1]["ranks"]["G"] == 1
    # FG% needs ceil(300 * 2 / 82) = 8 made shots: player 3 has 20, player 1 has 20, player 2 has 20.
    assert body["qualifier"]["min_made"]["FG_PCT"] == 8
    assert all(p["ranks"]["FG_PCT"] is not None for p in body["players"])
    # FT% needs ceil(125 * 2 / 82) = 4 made: player 3 (one game, 3 made) is unranked.
    assert players[3]["ranks"]["FT_PCT"] is None
    assert players[1]["ranks"]["FT_PCT"] == 1


def test_rank_endpoints_serve_each_season(season_store, monkeypatch):
    monkeypatch.setenv("NBA_DATA_API_TOKEN", "")
    importlib.reload(importlib.import_module("src.api.services.frontend_data"))
    routes = importlib.reload(importlib.import_module("src.api.routes"))
    app = FastAPI()
    app.include_router(routes.router)
    client = TestClient(app)
    teams = client.get("/frontend-data-api/team-ranks?season=2025-26").json()
    assert len(teams["teams"]) == 3
    players = client.get("/frontend-data-api/player-ranks?season=2025-26").json()
    assert players["players"][0]["ranks"]["PTS"] == 1
    assert client.get("/frontend-data-api/team-ranks?season=2019-20").status_code == 404
