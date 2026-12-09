#!/usr/bin/env python3
"""Print "stale" when the live Pages demo predates the newest official injury report, else "fresh".

The demo's predictions are computed when the site is built (scripts/ops/build_static_site.py, which
records the report it saw in ``api/site.json``). snapshot.yml runs this every 10 minutes during game
hours and dispatches pages.yml on "stale", so the site follows each new report within one build.
A site without a report time counts as stale only when a newer report exists; any failure prints "fresh".

Usage:
    PYTHONPATH=. python3 scripts/ops/pages_stale.py --site-url https://<owner>.github.io/<repo>/
"""
from __future__ import annotations

import argparse
import sys
from datetime import datetime
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))


def is_stale(site_url: str) -> bool:
    from src.core.season_utils import get_default_season
    from src.ingestion.nba_injury_report import ET, latest_report_url

    today = datetime.now(ET).date().isoformat()
    newest = latest_report_url(get_default_season(), today)
    if newest is None:
        return False
    site = requests.get(site_url.rstrip("/") + "/api/site.json", timeout=20).json()
    seen = site.get("injury_report_published")
    return seen is None or datetime.fromisoformat(seen) < newest[0]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--site-url", required=True)
    args = parser.parse_args()
    try:
        print("stale" if is_stale(args.site_url) else "fresh")
    except Exception as exc:  # never fail the snapshot job over the demo
        print(f"fresh (check failed: {exc})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
