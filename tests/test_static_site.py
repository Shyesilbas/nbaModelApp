"""The static demo maps each API URL to a file; frontend/src/lib/staticData.ts must map it the same way."""
import importlib.util
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
_spec = importlib.util.spec_from_file_location("build_static_site", ROOT / "scripts" / "ops" / "build_static_site.py")
site = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(site)

# Same cases as the staticPath comment in staticData.ts; change both together.
CASES = {
    "/frontend-data-api/seasons": "frontend-data-api/seasons/index.json",
    "/frontend-data-api/games?season=2026-27": "frontend-data-api/games/season_2026-27.json",
    "/frontend-data-api/games/0022600330?season=2026-27": "frontend-data-api/games/0022600330/season_2026-27.json",
    "/frontend-data-api/injuries?season=2026-27&date=2026-12-03": "frontend-data-api/injuries/date_2026-12-03_season_2026-27.json",
    "/frontend-data-api/injury-changes?home=CHI&away=CLE&date=2026-12-03":
        "frontend-data-api/injury-changes/away_CLE_date_2026-12-03_home_CHI.json",
}


def test_static_file_mapping():
    for url, expected in CASES.items():
        assert site.static_file(url) == expected


def test_typescript_mapping_matches():
    source = (ROOT / "frontend" / "src" / "lib" / "staticData.ts").read_text(encoding="utf-8")
    assert "params.sort()" in source and 'replace(/[=&]/g, "_")' in source and "[^A-Za-z0-9._-]" in source
    assert "predict/game_full/${date}_${home.toUpperCase()}_${away.toUpperCase()}.json" in source
    assert site.prediction_file("2026-12-03", "chi", "cle") == "predict/game_full/2026-12-03_CHI_CLE.json"


def test_trade_impacts_filled_from_previous_export():
    old = [{"id": "t1", "sides": [{"players": [{"id": 1, "impact": 20.5}, {"id": 2, "impact": None}]}]}]
    new = [{"id": "t1", "sides": [{"players": [{"id": 1, "impact": None}, {"id": 2, "impact": None}]}]},
           {"id": "t2", "player": {"id": 1, "impact": None}}]
    assert site._fill_trade_impacts(new, old) == 1
    assert new[0]["sides"][0]["players"][0]["impact"] == 20.5
    assert new[1]["player"]["impact"] is None
