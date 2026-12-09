#!/usr/bin/env python3
"""Write final scores to Supabase within minutes of the final buzzer, so pick'em coins pay out at once.

Asks Supabase for games that have started in the last three days but have no winner yet; when there
are none it stops without calling ESPN. Otherwise it reads ESPN's scoreboard for those US dates and,
for every game ESPN marks final, writes the score and winner to ``public.games``. Balances are
computed from that table, so this is the whole payout. Postponed or unfinished games are left alone.
The morning sync (``sync_supabase.py``) later writes the official result over the same row.

Standard library only (runs in the snapshot workflow before any install). Needs SUPABASE_SECRET_KEY;
without it, or when a service cannot be reached, it prints why and exits 0.

    python3 scripts/ops/settle_supabase.py [--dry-run]
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

DEFAULT_URL = "https://ajxbgonnqdthlfuvaecq.supabase.co"
SCOREBOARD = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard"
# ESPN abbreviations that differ from the NBA ones (same table as src/ingestion/espn_games_fetcher.py).
ESPN_ABBR = {"NY": "NYK", "SA": "SAS", "GS": "GSW", "NO": "NOP", "UTAH": "UTA", "WSH": "WAS"}


def _request(url: str, key: Optional[str] = None, method: str = "GET", body: Any = None) -> Any:
    headers = {"User-Agent": "Mozilla/5.0"}
    if key:
        headers.update({"apikey": key, "Content-Type": "application/json", "Prefer": "return=minimal"})
    data = json.dumps(body).encode() if body is not None else None
    with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers, method=method), timeout=20) as r:
        raw = r.read()
    return json.loads(raw) if raw else None


def open_games(base: str, key: str) -> List[Dict[str, Any]]:
    now = datetime.now(timezone.utc)
    query = urllib.parse.urlencode({
        "select": "game_id,game_date,home,away",
        "winner": "is.null",
        "start_utc": f"lt.{now.isoformat()}",
    }) + "&" + urllib.parse.urlencode({"start_utc": f"gt.{(now - timedelta(days=3)).isoformat()}"})
    return _request(f"{base}/rest/v1/games?{query}", key) or []


def espn_finals(day: str) -> Dict[tuple, Dict[str, Any]]:
    """(home, away) -> {home_score, away_score} for games ESPN marks final on US date `day`."""
    data = _request(f"{SCOREBOARD}?dates={day.replace('-', '')}")
    out = {}
    for event in data.get("events", []):
        comp = (event.get("competitions") or [{}])[0]
        status = (comp.get("status") or event.get("status") or {}).get("type", {})
        if not status.get("completed") or status.get("name") != "STATUS_FINAL":
            continue
        sides = {}
        for team in comp.get("competitors", []):
            abbr = team.get("team", {}).get("abbreviation", "")
            sides[team.get("homeAway")] = (ESPN_ABBR.get(abbr, abbr), int(float(team.get("score") or 0)))
        if "home" in sides and "away" in sides:
            (home, hs), (away, as_) = sides["home"], sides["away"]
            if hs != as_:
                out[(home, away)] = {"home_score": hs, "away_score": as_}
    return out


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--dry-run", action="store_true", help="print what would be written")
    args = parser.parse_args()
    key = os.getenv("SUPABASE_SECRET_KEY", "").strip()
    if not key:
        print("SUPABASE_SECRET_KEY is not set; skipping.")
        return
    base = os.getenv("SUPABASE_URL", DEFAULT_URL).rstrip("/")
    try:
        games = open_games(base, key)
        if not games:
            print("No started game is waiting for a result.")
            return
        settled = 0
        for day in sorted({g["game_date"] for g in games}):
            finals = espn_finals(day)
            for g in (g for g in games if g["game_date"] == day):
                score = finals.get((g["home"], g["away"]))
                if not score:
                    continue
                row = {**score, "winner": g["home"] if score["home_score"] > score["away_score"] else g["away"],
                       "status": "Final", "updated_at": datetime.now(timezone.utc).isoformat()}
                print(f"{g['game_id']} {g['away']} @ {g['home']}: {row['away_score']}-{row['home_score']}, {row['winner']}")
                if not args.dry_run:
                    _request(f"{base}/rest/v1/games?game_id=eq.{urllib.parse.quote(g['game_id'])}", key, "PATCH", row)
                settled += 1
        print(f"{settled} of {len(games)} waiting games settled.")
    except (urllib.error.URLError, OSError, ValueError) as exc:
        print(f"Could not settle results: {exc}")


if __name__ == "__main__":
    sys.exit(main())
