#!/usr/bin/env python3
"""Export every read the frontend makes into static JSON files for the public static site (Cloudflare Pages).

The public demo has no server: each GET the frontend sends to ``/frontend-data-api/*`` is answered
once here, through the real FastAPI app (in-process, no network), and written to a file whose path
``static_file()`` derives from the URL. ``frontend/src/lib/staticData.ts`` maps a URL to the same
path, so the two must stay in step (``tests/test_static_site.py`` pins the mapping).

Predictions cannot be computed in the browser, so ``POST /predict/game_full`` is answered here for
the scheduled games of today and tomorrow (Eastern time), the window the official injury report
covers, and stored as ``api/predict/game_full/<date>_<home>_<away>.json``.

Incremental mode (``--keep-existing``, used by .github/workflows/pages.yml): the output directory
already holds the previous export. Closed seasons, finished games, older injury days and trade impact
values need data only this machine has (stats.nba.com box scores and play-by-play, older raw seasons),
so files already written are kept and only new games and live documents are written. Files that
change only with new results are refreshed only when their inputs changed or the last refresh is older
than ``REFRESH_HOURS`` (``_export_state.json`` records signatures and times): player profiles of
players with a current-season game and the current season's ranks follow the final games of the
current season (``current_signature``); closed-season ranks and the profiles of players without a
current-season game follow the closed-season stores (``closed_signature``).

Live documents (``export_live``): the files that change between builds (the current paper ledger,
today's injury report, the predictions and injury changes of today and tomorrow, the data-sync stamps,
``site.json``). Their paths are listed in ``_live_docs.json``; scripts/ops/live_docs.py stores them in
the Cloudflare Worker, which the site asks first, and refreshes them there between builds.

Usage:
    PYTHONPATH=. python3 scripts/ops/build_static_site.py --out site            # full export, all seasons
    PYTHONPATH=. python3 scripts/ops/build_static_site.py --out site --season 2026-27 --keep-existing
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

# In-process export: no background threads, no rate limit on the thousands of local requests.
os.environ.setdefault("NBA_WARM_SLATE", "0")
os.environ.pop("NBA_AUTO_CATCH_UP", None)
for _name in ("RATE_LIMIT_PREDICT_MAX", "RATE_LIMIT_DATA_API_MAX", "RATE_LIMIT_DEFAULT_MAX"):
    os.environ[_name] = "100000000"

DATA = "/frontend-data-api"
LIVE_FILE = "_live_docs.json"
LIVE_PARTS = ("ledger", "injuries")
# Paths export_live writes (besides site.json); the site asks the Worker first for these.
# Mirrored by LIVE_PREFIXES in frontend/src/lib/staticData.ts (tests/test_static_site.py).
LIVE_PREFIXES = (
    "frontend-data-api/paper-trading/",
    "frontend-data-api/injuries/",
    "frontend-data-api/injury-changes/",
    "frontend-data-api/data-sync/",
    "predict/game_full/",
)
REFRESH_HOURS = 24
STORE_DIR = ROOT / "data" / "frontend_store"
_UNSAFE = re.compile(r"[^A-Za-z0-9._-]")


def static_file(url: str) -> str:
    """Relative file for a GET URL: ``/a/b?y=2&x=1`` -> ``a/b/x_1_y_2.json``, no query -> ``a/b/index.json``.

    Query parameters are sorted and every character outside ``[A-Za-z0-9._-]`` becomes ``_``.
    Mirrored by ``staticPath`` in frontend/src/lib/staticData.ts.
    """
    parts = urlsplit(url)
    path = parts.path.strip("/")
    query = urlencode(sorted(parse_qsl(parts.query, keep_blank_values=True)))
    name = _UNSAFE.sub("_", query.replace("=", "_").replace("&", "_")) if query else "index"
    return f"{path}/{name}.json"


def prediction_file(date: str, home: str, away: str) -> str:
    return f"predict/game_full/{date}_{home.upper()}_{away.upper()}.json"


class Exporter:
    def __init__(self, out: Path, keep_existing: bool = False):
        from fastapi.testclient import TestClient

        from src.api.main import app
        from src.api.services.win_prediction import init_model

        init_model()
        self.client = TestClient(app)  # not entered as a context manager: skips the warmup lifespan
        self.out = out
        self.keep_existing = keep_existing
        self.kept = 0
        self.written = 0
        self.bytes = 0
        self.missing: list[str] = []
        self.live: list[str] | None = None  # paths written by export_live
        self.state_file = out / "_export_state.json"
        self.prev_state: dict[str, dict] = {}
        self.new_state: dict[str, dict] = {}
        if keep_existing and self.state_file.exists():
            try:
                raw = json.loads(self.state_file.read_text(encoding="utf-8"))
                self.prev_state = raw if isinstance(raw, dict) else {}
            except (OSError, ValueError):
                self.prev_state = {}

    def needs_refresh(self, key: str, signature: str) -> bool:
        """True unless the previous export was built from the same inputs less than ``REFRESH_HOURS`` ago."""
        prev = self.prev_state.get(key)
        refresh = True
        if self.keep_existing and isinstance(prev, dict) and prev.get("signature") == signature:
            try:
                exported_at = datetime.fromisoformat(prev["exported_at"])
                refresh = datetime.now(timezone.utc) - exported_at >= timedelta(hours=REFRESH_HOURS)
            except (KeyError, TypeError, ValueError):
                refresh = True
        if refresh:
            self.new_state[key] = {"signature": signature, "exported_at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
        return refresh

    def save_state(self) -> None:
        self.state_file.parent.mkdir(parents=True, exist_ok=True)
        self.state_file.write_text(json.dumps({**self.prev_state, **self.new_state}, sort_keys=True), encoding="utf-8")

    def _write(self, rel: str, payload) -> None:
        path = self.out / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        text = json.dumps(payload, separators=(",", ":"), ensure_ascii=False)
        path.write_text(text, encoding="utf-8")
        if self.live is not None:
            self.live.append(rel)
        self.written += 1
        self.bytes += len(text.encode("utf-8"))

    def exists(self, url: str) -> bool:
        return (self.out / static_file(url)).exists()

    def read(self, url: str):
        path = self.out / static_file(url)
        return json.loads(path.read_text(encoding="utf-8")) if path.exists() else None

    def get_once(self, url: str, keep: bool = True):
        """``get`` unless incremental mode already holds the file (finished games, past days) and ``keep``."""
        if keep and self.keep_existing and self.exists(url):
            self.kept += 1
            return None
        return self.get(url)

    def get(self, url: str):
        response = self.client.get(url)
        if response.status_code != 200:
            self.missing.append(f"{response.status_code} {url}")
            return None
        payload = response.json()
        self._write(static_file(url), payload)
        return payload

    def predict(self, date: str, home: str, away: str) -> None:
        body = {"home_team_id": home, "away_team_id": away, "prediction_date": date}
        response = self.client.post("/predict/game_full", json=body)
        if response.status_code != 200:
            self.missing.append(f"{response.status_code} POST game_full {date} {home}-{away}")
            return
        self._write(prediction_file(date, home, away), response.json())


def export_live(
    ex: Exporter,
    current: str,
    seasons: list[str],
    prediction_days: int,
    parts: tuple[str, ...] = LIVE_PARTS,
    previous: dict | None = None,
) -> dict:
    """Write the live documents of ``parts`` plus the data-sync stamps and ``site.json``; returns site.json.

    "ledger": the current season's paper-trading document. "injuries": today's injury report and the
    predictions and injury changes of the scheduled games of ``prediction_days`` days. ``previous`` is
    the site.json the reader holds: report fields of a part not exported are carried over from it.
    """
    from src.api.services.slate_warmup import slate
    from src.ingestion.nba_injury_report import ET

    ex.live = []
    today = datetime.now(ET).date()
    site = dict(previous or {})
    if "ledger" in parts:
        ex.get(f"{DATA}/paper-trading?season={current}")
    if "injuries" in parts:
        ex.get(f"{DATA}/injuries?season={current}&date={today.isoformat()}")
        # The newest report is noted before predicting, so a report published during the export only
        # makes the site look older.
        published, fingerprint = newest_report(current, today.isoformat())
        site.update(injury_report_published=published, injury_report_fingerprint=fingerprint, live_date=today.isoformat())
        for offset in range(prediction_days):
            day = (today + timedelta(days=offset)).isoformat()
            for home, away in slate(day, current):
                if not isinstance(home, str) or not isinstance(away, str):
                    continue
                ex.predict(day, home, away)
                ex.get(f"{DATA}/injury-changes?home={home}&away={away}&date={day}")

    built_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    status = {"enabled": False, "running": False, "store_built_at": built_at}
    ex._write(static_file(f"{DATA}/data-sync"), status)
    for season in seasons:
        ex._write(static_file(f"{DATA}/data-sync?season={season}"), status)
    # scripts/ops/pages_stale.py and live_docs.py compare these with the newest report and the ledger.
    site.update(built_at=built_at, current_season=current, prediction_days=prediction_days, ledger_games=ledger_games(current))
    ex._write("site.json", site)
    written, ex.live = ex.live, None
    (ex.out / LIVE_FILE).write_text(json.dumps(sorted(set(written))), encoding="utf-8")
    return site


def export_past_injury_days(ex: Exporter, current: str, today: str, days: list[str]) -> None:
    """Injury pages of past days. A day exported while it was today ("live") holds that hour's report, so
    it is exported again once the day is stored with its final report; after that the file is kept."""
    for day in days:
        if day == today:
            continue
        url = f"{DATA}/injuries?season={current}&date={day}"
        kept = ex.read(url)
        ex.get_once(url, keep=not (isinstance(kept, dict) and kept.get("live")))


def newest_report(season: str, day: str) -> tuple[str | None, str | None]:
    """Eastern publish time (ISO) and content fingerprint of the newest official injury report of ``day``;
    None for what could not be read (no report yet, offline)."""
    from src.ingestion.nba_injury_report import fetch_report_from_url, latest_report_url, report_fingerprint

    try:
        hit = latest_report_url(season, day)
    except Exception:
        return None, None
    if not hit:
        return None, None
    try:
        fingerprint = report_fingerprint(fetch_report_from_url(hit[1]))
    except Exception:
        fingerprint = None
    return hit[0].isoformat(), fingerprint


def ledger_games(season: str) -> int:
    """Number of frozen predictions in the paper ledger this build saw."""
    from src.api.services.paper_trading import read_ledger

    return len(read_ledger(season))


def _gid(value) -> str:
    return str(value).split(".")[0].zfill(10)


def _is_final(row: dict) -> bool:
    return row.get("HOME_SCORE") is not None and str(row.get("GAME_STATUS", "Final")).lower() != "scheduled"


def _player_dicts(node):
    """Every dict in a trade entry that carries a player ``id`` and ``impact``."""
    if isinstance(node, dict):
        if "id" in node and "impact" in node:
            yield node
        for value in node.values():
            yield from _player_dicts(value)
    elif isinstance(node, list):
        for value in node:
            yield from _player_dicts(value)


def _fill_trade_impacts(new: list, old: list | None) -> int:
    """Copy player impact values the new trade list lacks from the previous export (same entry id).

    Impact comes from season averages; the cloud lacks the raw data of older seasons, so entries it
    rebuilds can miss values the full local export had.
    """
    if not old:
        return 0
    previous = {entry.get("id"): entry for entry in old}
    filled = 0
    for entry in new:
        match = previous.get(entry.get("id"))
        if not match:
            continue
        impacts = {p["id"]: p["impact"] for p in _player_dicts(match) if p.get("impact") is not None}
        for player in _player_dicts(entry):
            if player.get("impact") is None and player["id"] in impacts:
                player["impact"] = impacts[player["id"]]
                filled += 1
    return filled


def closed_signature(current: str) -> str:
    """Hash of the closed-season stores restored from the release (``stores-closed.tar.gz``)."""
    import hashlib

    digest = hashlib.sha256()
    tag = current.replace("-", "_")
    for path in sorted(STORE_DIR.glob("season_*.db")):
        if tag in path.name:
            continue
        digest.update(path.name.encode("utf-8"))
        with path.open("rb") as fh:
            for chunk in iter(lambda: fh.read(1 << 20), b""):
                digest.update(chunk)
    return digest.hexdigest()[:16]


def current_signature(rows: list) -> str:
    """Final games of the current season: new results are what change profiles and ranks."""
    import hashlib

    final = sorted(_gid(row["GAME_ID"]) for row in rows if _is_final(row))
    return f"{len(final)}|{hashlib.sha256('|'.join(final).encode('utf-8')).hexdigest()[:16]}"


def export(out: Path, seasons: list[str] | None, prediction_days: int, keep_existing: bool = False) -> Exporter:
    from src.core.season_utils import get_default_season
    from src.ingestion.nba_injury_report import ET

    current = get_default_season()
    ex = Exporter(out, keep_existing=keep_existing)
    started = time.time()

    # Cross-season documents.
    all_seasons = ex.get(f"{DATA}/seasons") or []
    profiles = ex.get(f"{DATA}/player-profiles") or []
    averages = ex.get(f"{DATA}/player-season-averages") or {}
    ex.get(f"{DATA}/season-leaders")
    for url in ("team-rosters", "backtest-calibration"):
        ex.get(f"{DATA}/{url}")
    trades_url = f"{DATA}/trades"
    previous_trades = ex.read(trades_url) if keep_existing else None
    trades = ex.get(trades_url)
    if trades is not None and _fill_trade_impacts(trades, previous_trades):
        ex._write(static_file(trades_url), trades)

    # Per season: index, rosters, highs, and every game's detail, play-by-play and quarters.
    for season in seasons or all_seasons:
        games = ex.get(f"{DATA}/games?season={season}") or []
        ex.get(f"{DATA}/team-rosters?season={season}")
        ex.get(f"{DATA}/season-highs?season={season}")
        rows = games if isinstance(games, list) else games.get("games", [])
        for row in rows:
            if not _is_final(row):
                continue
            gid = _gid(row["GAME_ID"])
            urls = [f"{DATA}/{kind}/{gid}?season={season}" for kind in ("games", "play-by-play", "game-quarters")]
            # A finished game is kept once its play-by-play is exported; until then (ESPN not ready)
            # all three are rewritten, so the detail picks up officials when the play-by-play lands.
            if keep_existing and ex.exists(urls[1]):
                ex.kept += len(urls)
                continue
            for url in urls:
                ex.get(url)
        print(f"  {season}: {len(rows)} games, {ex.written} files so far ({time.time() - started:.0f}s)", flush=True)

    # Ranks and player profiles change only with new final games (current season) or a refreshed
    # closed-season store in the demo-data release (closed seasons); otherwise the previous files stay.
    current_games = ex.read(f"{DATA}/games?season={current}") or []
    current_rows = current_games if isinstance(current_games, list) else current_games.get("games", [])
    refresh_current = ex.needs_refresh("current", current_signature(current_rows))
    refresh_closed = ex.needs_refresh("closed", closed_signature(current))
    for season in all_seasons:
        for kind in ("team-ranks", "player-ranks"):
            refresh = refresh_current if season == current else refresh_closed
            ex.get_once(f"{DATA}/{kind}?season={season}", keep=not refresh)

    active = {str(pid) for pid, by_season in averages.items() if isinstance(by_season, dict) and current in by_season}
    for profile in profiles:
        pid = str(profile["PLAYER_ID"])
        refresh = refresh_closed or (refresh_current and pid in active)
        ex.get_once(f"{DATA}/players/{pid}", keep=not refresh)
    print(
        f"  players: {len(profiles)} profiles, {len(active)} with a {current} game; "
        f"current {'refreshed' if refresh_current else 'unchanged'}, closed {'refreshed' if refresh_closed else 'unchanged'} "
        f"({time.time() - started:.0f}s)",
        flush=True,
    )

    # Live documents (ledger, today's injuries, predictions), then every stored injury day the page lets you pick.
    export_live(ex, current, all_seasons, prediction_days)
    today = datetime.now(ET).date().isoformat()
    first = ex.read(f"{DATA}/injuries?season={current}&date={today}") or {}
    export_past_injury_days(ex, current, today, first.get("stored_days", []) or [])
    ex.save_state()
    return ex


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", required=True, type=Path, help="Directory that receives api/... files")
    parser.add_argument("--season", action="append", help="Season whose games to export (repeatable; default all)")
    parser.add_argument("--prediction-days", type=int, default=2, help="Days of scheduled games to predict (default 2)")
    parser.add_argument("--keep-existing", action="store_true",
                        help="Keep files of finished games and past injury days already in --out")
    args = parser.parse_args()

    started = time.time()
    ex = export(args.out / "api", args.season, args.prediction_days, keep_existing=args.keep_existing)
    print(
        f"Static export: {ex.written} files written, {ex.kept} kept, {ex.bytes / 1e6:.1f} MB in "
        f"{time.time() - started:.0f}s; {len(ex.missing)} URLs without data"
    )
    by_kind: dict[str, int] = {}
    for line in ex.missing:
        status, url = line.split(" ", 1)
        kind = f"{status} {urlsplit(url).path.split('/')[2] if url.startswith(DATA) else url.split()[0]}"
        by_kind[kind] = by_kind.get(kind, 0) + 1
    for kind, count in sorted(by_kind.items()):
        print(f"  without data: {count} x {kind}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
