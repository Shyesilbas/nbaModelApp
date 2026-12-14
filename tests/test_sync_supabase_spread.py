"""Handicap lines written to Supabase come from the model's own score margin (no market data)."""
import math

from scripts.ops.sync_supabase import spread_line


def test_underdog_gets_whole_part_plus_half():
    # Model 113-111 at home: home -2.5, away +2.5; home covers only by winning by 3+, a bit under 50%.
    out = spread_line(2.0, 13.6)
    assert out["spread_home_line"] == -2.5
    assert 0.45 < out["spread_home_prob"] < 0.5
    # Away ahead by 7: home gets +7.5 and covers a bit over half the time.
    away = spread_line(-7.0, 13.6)
    assert away["spread_home_line"] == 7.5 and away["spread_home_prob"] > 0.5


def test_line_is_never_whole_and_matches_ledger_rounding():
    for m in (0.0, 0.04, 2.96, 10.0, -0.3, -12.94):
        line = spread_line(m, 13.6)["spread_home_line"]
        assert line % 1 == 0.5
        assert abs(line) == math.floor(abs(round(m, 1))) + 0.5


def test_no_margin_no_line():
    assert spread_line(None, 13.6) == {"spread_home_line": None, "spread_home_prob": None}
    assert spread_line(float("nan"), 13.6)["spread_home_line"] is None


def test_odds_only_updates_unfinished_games_with_a_model(monkeypatch):
    import json
    from datetime import date

    import scripts.ops.sync_supabase as sync

    games = [
        {"game_id": "1", "game_date": "2026-12-13", "home": "SAS", "away": "LAC", "winner": None},
        {"game_id": "2", "game_date": "2026-12-13", "home": "BOS", "away": "NYK", "winner": None},
        {"game_id": "3", "game_date": "2026-12-12", "home": "CHI", "away": "CLE", "winner": "CHI"},
        {"game_id": "4", "game_date": "2026-12-14", "home": "DEN", "away": "UTA", "winner": None},
    ]
    patched = {}

    class Response:
        status_code = 200

        def __init__(self, body=None):
            self.body = body

        def json(self):
            return self.body

    def get(url, headers=None, params=None, timeout=None):
        if url.endswith("/rest/v1/games"):
            return Response(games)
        if "2026-12-14_DEN_UTA" in url:
            return Response({"win_probability": {"home_win_prob": 0.7}, "score_prediction": {"margin": 6.0}})
        resp = Response()
        resp.status_code = 404
        return resp

    def patch(url, headers=None, params=None, data=None, timeout=None):
        patched[params["game_id"]] = json.loads(data)
        return Response()

    monkeypatch.setattr(sync.requests, "get", get)
    monkeypatch.setattr(sync.requests, "patch", patch)
    monkeypatch.setattr(sync, "ledger_picks", lambda season: {"1": {"pick": "SAS", "home_prob": 0.6, "margin": 3.0}})
    count = sync.sync_odds("https://db.test", "k", "2026-27", ("https://w.test/docs/",), date(2026, 12, 13))
    # Ledger record for 1, prediction file for 4; 2 has neither and keeps its odds; 3 is final.
    assert count == 2 and set(patched) == {"eq.1", "eq.4"}
    assert patched["eq.4"]["model_pick"] == "DEN" and patched["eq.4"]["spread_home_line"] == -6.5
    assert "winner" not in patched["eq.1"] and patched["eq.1"]["model_home_prob"] == 0.6


def test_full_sync_leaves_settled_games_alone(monkeypatch):
    """A game Supabase already holds as final is not rewritten (its updated_at drives the Worker's morning sync)."""
    import sys

    import scripts.ops.sync_supabase as sync

    rows = [
        {"game_id": "1", "winner": "SAS", "model_pick": None, "spread_home_line": None},
        {"game_id": "2", "winner": "BOS", "model_pick": None, "spread_home_line": None},
        {"game_id": "3", "winner": None, "model_pick": None, "spread_home_line": None},
    ]
    written = []
    monkeypatch.setattr(sync, "season_games", lambda *a, **k: [dict(r) for r in rows])
    monkeypatch.setattr(sync, "draft_pool", lambda *a, **k: [])
    monkeypatch.setattr(sync, "settled_game_ids", lambda *a, **k: {"1"})
    monkeypatch.setattr(sync, "upsert", lambda url, key, batch, *a: written.append([r["game_id"] for r in batch]))
    monkeypatch.setenv("SUPABASE_SECRET_KEY", "k")
    monkeypatch.setattr(sys, "argv", ["sync_supabase.py", "--season", "2026-27"])
    sync.main()
    assert written == [["2"], ["3"]]
