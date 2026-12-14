"""Season leaders endpoint: the home page card's top-5 lists, ranked on the API side."""
from src.api.services.frontend_data import season_leaders


def test_leaders_rank_qualified_players_and_pick_the_team():
    profiles = [
        {"PLAYER_ID": 1, "PLAYER_NAME": "A", "CURRENT_TEAM": "BOS"},
        {"PLAYER_ID": 2, "PLAYER_NAME": "B", "CURRENT_TEAM": "LAL"},
        {"PLAYER_ID": 3, "PLAYER_NAME": "C", "CURRENT_TEAM": None},
    ]
    averages = {
        # Traded: the current season shows today's team, a closed season the last team he played for.
        "1": {"2026-27": {"games_total": 10, "games_played": 7, "PTS": 20.0, "REB": 5.0, "AST": 1.0, "teams": ["MIA"]},
              "2025-26": {"games_total": 82, "games_played": 80, "PTS": 18.0, "teams": ["MIA", "NYK"]}},
        # 6 of 10 games is below 70%: left out even with the most points.
        "2": {"2026-27": {"games_total": 10, "games_played": 6, "PTS": 40.0, "REB": 1.0, "AST": 9.0, "teams": ["LAL"]}},
        "3": {"2026-27": {"games_total": 10, "games_played": 10, "PTS": 25.0, "REB": 9.0, "AST": None, "teams": ["SAS"]}},
    }
    out = season_leaders(profiles, averages, "2026-27")
    assert [r["PLAYER_ID"] for r in out["2026-27"]["PTS"]] == [3, 1]
    assert out["2026-27"]["PTS"][1]["TEAM"] == "BOS" and out["2026-27"]["PTS"][0]["TEAM"] == "SAS"
    assert [r["PLAYER_ID"] for r in out["2026-27"]["AST"]] == [1]
    assert out["2025-26"]["PTS"][0]["TEAM"] == "NYK"
