"""ESPN plays map onto the PlayByPlayV3 layout and build the same payload shape as stats.nba.com."""
import importlib.util
from datetime import datetime
from pathlib import Path

from src.ingestion.espn_play_by_play import espn_action_rows, espn_pbp_payload, espn_summary_cache

ROOT = Path(__file__).resolve().parents[1]


def _summary():
    def athlete(aid, name):
        return {"athlete": {"id": aid, "displayName": name}}

    box = {"players": [
        {"team": {"abbreviation": "CHI"}, "statistics": [{"athletes": [athlete("1", "Coby White"), athlete("2", "Josh Giddey")]}]},
        {"team": {"abbreviation": "CLE"}, "statistics": [{"athletes": [athlete("3", "Evan Mobley"), athlete("4", "Darius Garland")]}]},
    ]}
    header = {"competitions": [{"competitors": [
        {"id": "4", "team": {"abbreviation": "CHI"}}, {"id": "5", "team": {"abbreviation": "CLE"}}]}]}

    def play(kind, team, ids, home, away, period=1, clock="11:30", text="", **extra):
        return {"type": {"text": kind}, "team": {"id": team}, "participants": [{"athlete": {"id": i}} for i in ids],
                "homeScore": home, "awayScore": away, "period": {"number": period}, "clock": {"displayValue": clock},
                "text": text, **extra}

    plays = [
        play("Pullup Jump Shot", "4", ["1", "2"], 3, 0, shootingPlay=True, scoringPlay=True, pointsAttempted=3),
        play("Driving Layup Shot", "5", ["3", "1"], 3, 0, clock="11:00", text="Coby White blocks Evan Mobley",
             shootingPlay=True, scoringPlay=False, pointsAttempted=2),
        play("Bad Pass Turnover", "5", ["4", "2"], 3, 0, clock="10:40", text="Josh Giddey steals"),
        play("Free Throw - 1 of 2", "5", ["3"], 3, 1, period=2, clock="5:00", shootingPlay=True, scoringPlay=True),
        play("Substitution", "4", ["2", "1"], 3, 1, period=2, clock="4:00"),
        play("End Period", "", [], 3, 1, period=2, clock="0:00"),
    ]
    info = {"venue": {"fullName": "United Center", "address": {"city": "Chicago", "state": "IL"}},
            "officials": [{"displayName": "Scott Foster"}]}
    return {"boxscore": box, "header": header, "plays": plays, "gameInfo": info}


def test_action_rows_split_steals_and_blocks():
    rows = espn_action_rows(_summary(), "CHI", "CLE", {})
    descriptions = list(rows["description"])
    assert descriptions[0] == "White 3PT Pullup Jump Shot (Giddey AST)"
    assert rows.loc[0, "assistName"] == "Giddey" and rows.loc[0, "clock"] == "PT11M30.00S"
    assert "White BLOCK" in descriptions and rows.loc[descriptions.index("White BLOCK"), "teamTricode"] == "CHI"
    assert "Giddey STEAL" in descriptions
    assert "SUB: Giddey FOR White" in descriptions
    assert rows.loc[descriptions.index("SUB: Giddey FOR White"), "playerName"] == "White"


def test_payload_has_quarter_scores_and_summary_cache():
    payload = espn_pbp_payload(_summary(), "22600330", "CHI", "CLE", {})
    assert payload["game_id"] == "0022600330"
    quarters = {q["quarter"]: (q["home"], q["away"]) for q in payload["quarter_scores"]}
    assert quarters == {"Q1": (3, 0), "Q2": (0, 1)}
    cache = espn_summary_cache(_summary(), "22600330")
    assert cache["arena"]["name"] == "United Center"
    assert cache["officials"] == [{"name": "Scott Foster", "raw_name": "Scott Foster"}]


def test_pages_stale_compares_report_times(monkeypatch):
    spec = importlib.util.spec_from_file_location("pages_stale", ROOT / "scripts" / "ops" / "pages_stale.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    from src.ingestion import nba_injury_report

    newest = datetime(2026, 12, 3, 13, 30, tzinfo=nba_injury_report.ET)
    monkeypatch.setattr(nba_injury_report, "latest_report_url", lambda season, day: (newest, "url"))

    def site(published):
        class Response:
            def json(self):
                return {"injury_report_published": published}
        monkeypatch.setattr(module.requests, "get", lambda *a, **k: Response())

    site("2026-12-03T13:30:00-05:00")
    assert module.is_stale("https://example.test/demo/") is False
    site("2026-12-03T12:30:00-05:00")
    assert module.is_stale("https://example.test/demo/") is True
    site(None)
    assert module.is_stale("https://example.test/demo/") is True


def test_pages_stale_skips_republished_report_with_same_content(monkeypatch):
    spec = importlib.util.spec_from_file_location("pages_stale", ROOT / "scripts" / "ops" / "pages_stale.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    from src.ingestion import nba_injury_report as nir

    def report(status):
        r = nir.InjuryReport(published_et="")
        r.games.add(("12/03/2026", "BOS@NYK"))
        r.entries.append({"game_date": "12/03/2026", "matchup": "BOS@NYK", "team": "BOS",
                          "player_name": "Jayson Tatum", "status": status, "reason": "Injury/Illness"})
        return r

    newest = datetime(2026, 12, 3, 13, 30, tzinfo=nir.ET)
    monkeypatch.setattr(nir, "latest_report_url", lambda season, day: (newest, "url"))
    current = {"report": report("Out")}
    monkeypatch.setattr(nir, "fetch_report_from_url", lambda url: current["report"])

    def site(fingerprint):
        class Response:
            def json(self):
                return {"injury_report_published": "2026-12-03T12:30:00-05:00", "injury_report_fingerprint": fingerprint}
        monkeypatch.setattr(module.requests, "get", lambda *a, **k: Response())

    site(nir.report_fingerprint(report("Out")))
    assert module.is_stale("https://example.test/demo/") is False
    current["report"] = report("Questionable")
    assert module.is_stale("https://example.test/demo/") is True
    site(None)
    current["report"] = report("Out")
    assert module.is_stale("https://example.test/demo/") is True


def test_pages_stale_when_site_lags_the_ledger(monkeypatch):
    spec = importlib.util.spec_from_file_location("pages_stale", ROOT / "scripts" / "ops" / "pages_stale.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    from src.api.services import paper_trading
    from src.ingestion import nba_injury_report as nir

    monkeypatch.setattr(nir, "latest_report_url", lambda season, day: None)
    monkeypatch.setattr(paper_trading, "read_ledger", lambda season: [{}] * 5)

    def site(games):
        class Response:
            def json(self):
                return {"injury_report_published": None, "ledger_games": games}
        monkeypatch.setattr(module.requests, "get", lambda *a, **k: Response())

    site(4)
    assert module.is_stale("https://example.test/demo/") is True
    site(5)
    assert module.is_stale("https://example.test/demo/") is False
    site(None)
    assert module.is_stale("https://example.test/demo/") is False
