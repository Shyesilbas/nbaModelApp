"""Fetch pre-game market lines (spread, total, moneyline) for NBA games from ESPN's public site API.

One scoreboard call per month lists the season's games; one summary call per game returns the
`pickcenter` block (DraftKings in recent seasons, consensus / TeamRankings in older ones). Results
are written per season to data/experimental/market_lines/lines_<season>.csv and the fetch resumes
from what is already on disk.

Usage: PYTHONPATH=. python3 reports/backtests/2026-12-19_market_line_comparison/code/fetch_lines.py [season ...]
"""
from __future__ import annotations

import csv
import json
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parents[4]
OUT = ROOT / "data/experimental/market_lines"
SEASONS = ["2021-22", "2022-23", "2023-24", "2024-25", "2025-26"]
BASE = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
CORE = "https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba"
# When the summary has no pickcenter (most of 2023-24 and 2024-25), the core odds list is used:
# the first pre-game (not "Live Odds") book in this order, else any pre-game book.
CORE_PRIORITY = ["DraftKings", "ESPN BET", "Caesars Sportsbook (New Jersey)", "MGM", "consensus"]
FIX = {"GS": "GSW", "NY": "NYK", "SA": "SAS", "NO": "NOP", "UTAH": "UTA", "WSH": "WAS"}
# ESPN season types: 2 regular season, 3 playoffs, 5 play-in. Preseason (1) and All-Star are skipped.
KEEP_TYPES = {2, 3, 5}
FIELDS = ["espn_id", "date", "season_type", "home", "away", "home_score", "away_score", "provider", "details",
          "mkt_home_margin", "total", "home_ml", "away_ml", "home_spread_odds", "away_spread_odds", "providers"]


def get(url: str, tries: int = 4) -> dict:
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=20) as r:
                return json.load(r)
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(1.5 * (i + 1))
    return {}


def season_events(season: str) -> list[dict]:
    """Completed games of a season, one scoreboard call per day from 1 October to 30 June."""
    start = int(season[:4])
    days, d = [], date(start, 10, 1)
    while d <= date(start + 1, 6, 30):
        days.append(d.strftime("%Y%m%d"))
        d += timedelta(days=1)
    events = {}
    with ThreadPoolExecutor(max_workers=6) as pool:
        for board in pool.map(lambda day: get(f"{BASE}/scoreboard?dates={day}"), days):
            for e in board.get("events", []):
                if e.get("season", {}).get("type") in KEEP_TYPES and e["status"]["type"].get("completed"):
                    events[e["id"]] = e
    return sorted(events.values(), key=lambda e: e["date"])


def abbr(team: dict) -> str:
    a = team["team"]["abbreviation"]
    return FIX.get(a, a)


def line_row(e: dict) -> dict:
    c = e["competitions"][0]
    t = {x["homeAway"]: x for x in c["competitors"]}
    row = {"espn_id": e["id"], "date": e["date"][:10], "season_type": e["season"]["type"],
           "home": abbr(t["home"]), "away": abbr(t["away"]),
           "home_score": t["home"].get("score"), "away_score": t["away"].get("score")}
    s = get(f"{BASE}/summary?event={e['id']}")
    pcs = s.get("pickcenter") or []
    pc = next((p for p in pcs if p.get("details")), None)
    if pc is None:
        items = get(f"{CORE}/events/{e['id']}/competitions/{e['id']}/odds").get("items", [])
        pcs = [it for it in items if it.get("details") and "live" not in it.get("provider", {}).get("name", "").lower()]
        rank = {n: i for i, n in enumerate(CORE_PRIORITY)}
        pcs.sort(key=lambda it: rank.get(it["provider"].get("name"), len(rank)))
        pc = pcs[0] if pcs else None
    row["providers"] = "|".join(p.get("provider", {}).get("name", "") for p in pcs)
    if pc is None:
        return row
    row["provider"] = pc.get("provider", {}).get("name")
    row["details"] = pc["details"]
    parts = pc["details"].split()
    if len(parts) == 2:
        team, val = parts
        try:
            v = float(val)
            # details names the favorite: "BOS -12.5" means BOS by 12.5. Home margin is +12.5 if BOS is home.
            row["mkt_home_margin"] = -v if FIX.get(team, team) == row["home"] else v
        except ValueError:
            pass
    elif pc["details"].strip().upper() in ("EVEN", "PK"):
        row["mkt_home_margin"] = 0.0
    row["total"] = pc.get("overUnder")
    row["home_ml"] = (pc.get("homeTeamOdds") or {}).get("moneyLine")
    row["away_ml"] = (pc.get("awayTeamOdds") or {}).get("moneyLine")
    row["home_spread_odds"] = (pc.get("homeTeamOdds") or {}).get("spreadOdds")
    row["away_spread_odds"] = (pc.get("awayTeamOdds") or {}).get("spreadOdds")
    return row


def fetch_season(season: str) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / f"lines_{season}.csv"
    done = set()
    if path.exists():
        # Keep rows that have a line; rows without one are fetched again (core odds fallback).
        with path.open() as f:
            kept = [r for r in csv.DictReader(f) if r.get("details")]
        with path.open("w", newline="") as f:
            w = csv.DictWriter(f, fieldnames=FIELDS)
            w.writeheader()
            w.writerows(kept)
        done = {r["espn_id"] for r in kept}
    events = [e for e in season_events(season) if e["id"] not in done]
    print(f"{season}: {len(done)} on disk, {len(events)} to fetch", flush=True)
    new = not path.exists()
    with path.open("a", newline="") as f, ThreadPoolExecutor(max_workers=6) as pool:
        w = csv.DictWriter(f, fieldnames=FIELDS)
        if new:
            w.writeheader()
        for i, row in enumerate(pool.map(line_row, events), 1):
            w.writerow(row)
            if i % 200 == 0:
                f.flush()
                print(f"  {season}: {i}/{len(events)}", flush=True)


if __name__ == "__main__":
    t0 = time.time()
    for s in sys.argv[1:] or SEASONS:
        fetch_season(s)
        print(f"  elapsed {time.time() - t0:.0f}s", flush=True)
