#!/usr/bin/env python3
"""Copy the games around today and the model's probabilities to Supabase for the pick'em game.

Only games dated from yesterday to a week ahead (US Eastern dates) are written, so the table never
holds the whole season: new games arrive as the window moves, and yesterday's games get their result
the morning after. Older rows stay (picks point to them) but are no longer touched.

Teams, tip-off time, score and winner come from the season store (``data/frontend_store/
season_YYYY_YY.db``, table ``games``). The model's pick and home win probability, which set the coin
odds, come from the paper ledger's live pre-tip record when there is one, else from the static site's
prediction file (``--site``, ``predict/game_full/<date>_<HOME>_<AWAY>.json``, written for the next two
days on every Pages run). Picks are never touched. Schema: ``supabase/migrations/``.

Needs SUPABASE_SECRET_KEY (a GitHub Actions secret); SUPABASE_URL defaults to the project's address.
Without the key it prints why and exits 0, so a run without the secret is not a failure.

    PYTHONPATH=. python3 scripts/ops/sync_supabase.py [--site site/api] [--season 2026-27] [--dry-run]
"""
from __future__ import annotations

import argparse
import json
import os
import sqlite3
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

import requests

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from src.core.season_utils import get_default_season, normalize_season  # noqa: E402
from src.frontend_store.store import season_db_path, season_token  # noqa: E402

DEFAULT_URL = "https://ajxbgonnqdthlfuvaecq.supabase.co"
BATCH = 500
DAYS_BACK = 1
DAYS_AHEAD = 7


def _int(value: Any) -> Optional[int]:
    try:
        return None if value is None or value != value else int(round(float(value)))
    except (TypeError, ValueError):
        return None


def ledger_picks(season: str) -> Dict[str, Dict[str, Any]]:
    """game_id -> {pick, home_prob}: last live record before tip-off, else the last record of any origin."""
    path = ROOT / "data" / "predictions" / f"paper_ledger_{season_token(season)}.jsonl"
    if not path.exists():
        return {}
    best: Dict[str, tuple] = {}
    for line in path.read_text().splitlines():
        if not line.strip():
            continue
        rec = json.loads(line)
        gid, winner = rec.get("game_id"), rec.get("predicted_winner")
        if not gid or not winner:
            continue
        # Rank: live records first, then the latest one.
        rank = (rec.get("origin") == "live", str(rec.get("created_utc") or ""))
        if gid not in best or rank >= best[gid][0]:
            best[gid] = (rank, {"pick": winner, "home_prob": rec.get("home_win_probability")})
    return {gid: value for gid, (_, value) in best.items()}


def site_prediction(site: Optional[Path], game_date: str, home: str, away: str) -> Optional[Dict[str, Any]]:
    if site is None:
        return None
    path = site / "predict" / "game_full" / f"{game_date}_{home.upper()}_{away.upper()}.json"
    try:
        prob = json.loads(path.read_text())["win_probability"]["home_win_prob"]
    except (OSError, ValueError, KeyError, TypeError):
        return None
    if not isinstance(prob, (int, float)) or not 0 < prob < 1:
        return None
    return {"pick": home if prob >= 0.5 else away, "home_prob": round(float(prob), 4)}


def season_games(season: str, site: Optional[Path], first: date, last: date) -> List[Dict[str, Any]]:
    path = season_db_path(season)
    if not path.exists():
        raise SystemExit(f"Season store not found: {path}")
    with sqlite3.connect(path) as con:
        rows = [json.loads(r[0]) for r in con.execute("SELECT data_json FROM games")]
    picks = ledger_picks(season)
    out = []
    for g in rows:
        gid, start, day = g.get("GAME_ID"), g.get("GAME_START_UTC"), str(g.get("GAME_DATE") or "")[:10]
        home, away = g.get("HOME_TEAM_ABBREVIATION"), g.get("AWAY_TEAM_ABBREVIATION")
        if not gid or not start or not home or not away or not day:
            continue  # unscheduled placeholders (e.g. undecided Cup knockouts) cannot be picked
        if not first.isoformat() <= day <= last.isoformat():
            continue
        model = picks.get(gid) or site_prediction(site, day, home, away) or {}
        out.append({
            "game_id": gid,
            "season": g.get("SEASON") or season,
            "game_date": g.get("GAME_DATE"),
            "start_utc": start,
            "season_type": g.get("SEASON_TYPE"),
            "home": g["HOME_TEAM_ABBREVIATION"],
            "away": g["AWAY_TEAM_ABBREVIATION"],
            "home_score": _int(g.get("HOME_SCORE")),
            "away_score": _int(g.get("AWAY_SCORE")),
            "winner": g.get("WINNER_TEAM_ABBREVIATION") or None,
            "status": g.get("GAME_STATUS"),
            "model_pick": model.get("pick"),
            "model_home_prob": model.get("home_prob"),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        })
    return out


def upsert(url: str, key: str, rows: List[Dict[str, Any]]) -> None:
    headers = {
        "apikey": key,
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }
    for i in range(0, len(rows), BATCH):
        resp = requests.post(
            f"{url}/rest/v1/games?on_conflict=game_id",
            headers=headers,
            data=json.dumps(rows[i:i + BATCH]),
            timeout=30,
        )
        if resp.status_code >= 300:
            raise SystemExit(f"Supabase answered {resp.status_code}: {resp.text[:300]}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--season", default=None)
    parser.add_argument("--site", type=Path, default=None, help="static API export (site/api) with prediction files")
    parser.add_argument("--dry-run", action="store_true", help="print a summary, write nothing")
    args = parser.parse_args()
    season = normalize_season(args.season) if args.season else get_default_season()

    today = datetime.now(ZoneInfo("America/New_York")).date()
    first, last = today - timedelta(days=DAYS_BACK), today + timedelta(days=DAYS_AHEAD)
    rows = season_games(season, args.site, first, last)
    finals = sum(1 for r in rows if r["winner"])
    with_model = sum(1 for r in rows if r["model_pick"])
    print(f"{season} {first}..{last}: {len(rows)} games, {finals} final, {with_model} with model odds")
    if args.dry_run:
        print(json.dumps(rows[:2], indent=2))
        return

    key = os.getenv("SUPABASE_SECRET_KEY", "").strip()
    if not key:
        print("SUPABASE_SECRET_KEY is not set; skipping the Supabase sync.")
        return
    upsert(os.getenv("SUPABASE_URL", DEFAULT_URL).rstrip("/"), key, rows)
    print("Supabase games table updated.")


if __name__ == "__main__":
    main()
