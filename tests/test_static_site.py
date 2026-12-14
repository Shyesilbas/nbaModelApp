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


_bspec = importlib.util.spec_from_file_location("bundle_static_site", ROOT / "scripts" / "ops" / "bundle_static_site.py")
packer = importlib.util.module_from_spec(_bspec)
_bspec.loader.exec_module(packer)


def test_bundle_path_matches_frontend():
    rel = site.static_file("/frontend-data-api/play-by-play/0022400123?season=2024-25")
    assert rel == "frontend-data-api/play-by-play/0022400123/season_2024-25.json"
    assert packer.bundle_file("play-by-play", "2024-25", "0022400123") == "frontend-data-api/bundles/play-by-play/2024-25/00224001.json"
    source = (ROOT / "frontend" / "src" / "lib" / "staticData.ts").read_text(encoding="utf-8")
    assert "frontend-data-api/bundles/${kind}/${season}/${gameId.slice(0, -2)}.json" in source
    assert "(games|play-by-play|game-quarters)" in source and tuple(packer.KINDS) == ("games", "play-by-play", "game-quarters")


def test_bundle_packs_closed_seasons_only(tmp_path):
    import json

    def put(kind, gid, season, value):
        path = tmp_path / "frontend-data-api" / kind / gid / f"season_{season}.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value))

    put("games", "0022400101", "2024-25", {"a": 1})
    put("games", "0022400199", "2024-25", {"a": 2})
    put("play-by-play", "0022400101", "2024-25", [1])
    put("games", "0022600001", "2026-27", {"a": 3})
    result = packer.bundle(tmp_path, "2026-27")
    assert result == {"files": 3, "bundles": 2, "seasons": ["2024-25"]}
    packed = json.loads((tmp_path / "frontend-data-api/bundles/games/2024-25/00224001.json").read_text())
    assert packed == {"0022400101": {"a": 1}, "0022400199": {"a": 2}}
    assert not (tmp_path / "frontend-data-api/games/0022400101").exists()
    assert (tmp_path / "frontend-data-api/games/0022600001/season_2026-27.json").exists()
    assert json.loads((tmp_path / "frontend-data-api/bundles/index.json").read_text())["seasons"] == ["2024-25"]


def test_live_documents_match_frontend_prefixes():
    import re

    source = (ROOT / "frontend" / "src" / "lib" / "staticData.ts").read_text(encoding="utf-8")
    block = source[source.index("export const LIVE_PREFIXES"):]
    block = block[: block.index("];")]
    assert tuple(re.findall(r'"([^"]+)"', block)) == site.LIVE_PREFIXES
    live = [
        site.static_file(f"{site.DATA}/paper-trading?season=2026-27"),
        site.static_file(f"{site.DATA}/injuries?season=2026-27&date=2026-12-13"),
        site.static_file(f"{site.DATA}/injury-changes?home=CHI&away=CLE&date=2026-12-13"),
        site.static_file(f"{site.DATA}/data-sync"),
        site.static_file(f"{site.DATA}/data-sync?season=2025-26"),
        site.prediction_file("2026-12-13", "CHI", "CLE"),
    ]
    assert all(path.startswith(site.LIVE_PREFIXES) for path in live)


_lspec = importlib.util.spec_from_file_location("live_docs", ROOT / "scripts" / "ops" / "live_docs.py")
live_docs = importlib.util.module_from_spec(_lspec)
_lspec.loader.exec_module(live_docs)


def test_live_docs_upload_sends_gzip_and_manifest(tmp_path, monkeypatch):
    import gzip
    import json

    (tmp_path / "a").mkdir()
    (tmp_path / "a" / "x.json").write_text('{"v":1}', encoding="utf-8")
    sent = {}

    class Response:
        status_code = 200

        def json(self):
            return {"written": 1, "skipped": []}

    def put(url, files, headers, timeout):
        sent.update(url=url, files=files, headers=headers)
        return Response()

    monkeypatch.setattr(live_docs.requests, "put", put)
    live_docs.upload(tmp_path, ["a/x.json"], "2026-12-13T15:00:00+00:00", "k", "https://w.test")
    manifest = json.loads(sent["files"]["manifest"][1])
    assert sent["url"] == "https://w.test/docs" and sent["headers"]["Authorization"] == "Bearer k"
    assert manifest["generated_at"] == "2026-12-13T15:00:00+00:00" and manifest["docs"][0]["path"] == "a/x.json"
    assert gzip.decompress(sent["files"]["d0"][1]) == b'{"v":1}'


def test_live_docs_due_parts(monkeypatch):
    from datetime import datetime

    from src.core import season_utils
    from src.ingestion.nba_injury_report import ET

    stale = live_docs._load("pages_stale")
    monkeypatch.setattr(live_docs, "_load", lambda name: stale)
    monkeypatch.setattr(season_utils, "get_default_season", lambda: "2026-27")
    today = datetime.now(ET).date().isoformat()
    lag = {"value": False}
    monkeypatch.setattr(stale, "behind_ledger", lambda s: lag["value"])
    monkeypatch.setattr(stale, "injury_stale", lambda s: False)
    current = {"current_season": "2026-27", "live_date": today}
    assert live_docs.due_parts(None) == ("ledger", "injuries")
    assert live_docs.due_parts(current) == ()
    assert live_docs.due_parts({**current, "live_date": "2000-01-01"}) == ("injuries",)
    lag["value"] = True
    assert live_docs.due_parts(current) == ("ledger",)
    assert live_docs.due_parts({**current, "current_season": "2025-26"}) == ("ledger", "injuries")


def test_past_injury_day_exported_while_live_is_replaced(tmp_path):
    """A past day written while it was today is exported again (final report); a finished one is kept."""
    import json

    class FakeExporter(site.Exporter):
        def __init__(self, out):
            self.out, self.keep_existing, self.kept, self.fetched = out, True, 0, []

        def get(self, url):
            self.fetched.append(url)

    ex = FakeExporter(tmp_path)
    url = lambda d: f"/frontend-data-api/injuries?season=2026-27&date={d}"
    for day, live in (("2026-12-12", False), ("2026-12-13", True)):
        path = tmp_path / site.static_file(url(day))
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({"date": day, "live": live}), encoding="utf-8")
    site.export_past_injury_days(ex, "2026-27", "2026-12-14", ["2026-12-11", "2026-12-12", "2026-12-13", "2026-12-14"])
    assert ex.fetched == [url("2026-12-11"), url("2026-12-13")]
    assert ex.kept == 1


def test_live_docs_pull_takes_what_the_last_export_did_not_write():
    assert live_docs.LIVE_FILE == site.LIVE_FILE
    built = "2026-12-14T05:07:46+00:00"
    listing = [
        {"path": "predict/game_full/2026-12-13_SAS_LAC.json", "generated_at": "2026-12-14T01:31:26+00:00"},
        {"path": "frontend-data-api/paper-trading/season_2026-27.json", "generated_at": "2026-12-14T05:07:11+00:00"},
        {"path": "frontend-data-api/injuries/date_2026-12-14_season_2026-27.json", "generated_at": "2026-12-14T18:31:00+00:00"},
    ]
    exported = {"frontend-data-api/paper-trading/season_2026-27.json",
                "frontend-data-api/injuries/date_2026-12-14_season_2026-27.json"}
    assert live_docs.docs_to_pull(listing, exported, built) == [
        "frontend-data-api/injuries/date_2026-12-14_season_2026-27.json",
        "predict/game_full/2026-12-13_SAS_LAC.json",
    ]
    assert len(live_docs.docs_to_pull(listing, set(), None)) == 3
