#!/usr/bin/env python3
"""Print "stale" when the newest official injury report changes what the live Pages demo predicted from, else "fresh".

The demo's predictions are computed when the site is built (scripts/ops/build_static_site.py, which
records the report it saw in ``api/site.json``: publish time and content fingerprint). snapshot.yml runs
this (around tip-offs and hourly on game days) and dispatches pages.yml on "stale". NBA republishes the report every 15 minutes,
mostly unchanged (one day's 40 overnight reports had one content), so a newer report counts as stale only
when its fingerprint (listed games, teams not yet submitted, player statuses) differs from the site's.
A site without a fingerprint, or a report that cannot be read, falls back to comparing times; a site
without a report time counts as stale only when a newer report exists; any failure prints "fresh".
The site is also stale when the ledger in this checkout has more frozen predictions than the site was
built with (``ledger_games``), so a build that failed after a ledger commit is repeated by the next run.

Usage:
    PYTHONPATH=. python3 scripts/ops/pages_stale.py --site-url https://nbamodel.app/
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


def behind_ledger(site: dict) -> bool:
    """True when this checkout's ledger has frozen predictions the site does not show yet."""
    from src.api.services.paper_trading import read_ledger
    from src.core.season_utils import get_default_season

    built_with = site.get("ledger_games")
    return built_with is not None and len(read_ledger(get_default_season())) > int(built_with)


def is_stale(site_url: str) -> bool:
    from src.core.season_utils import get_default_season
    from src.ingestion.nba_injury_report import ET, fetch_report_from_url, latest_report_url, report_fingerprint

    site = requests.get(site_url.rstrip("/") + "/api/site.json", timeout=20).json()
    if behind_ledger(site):
        return True
    today = datetime.now(ET).date().isoformat()
    newest = latest_report_url(get_default_season(), today)
    if newest is None:
        return False
    seen = site.get("injury_report_published")
    if seen is not None and datetime.fromisoformat(seen) >= newest[0]:
        return False
    seen_fingerprint = site.get("injury_report_fingerprint")
    if seen is None or not seen_fingerprint:
        return True
    try:
        return report_fingerprint(fetch_report_from_url(newest[1])) != seen_fingerprint
    except Exception:
        return True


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
