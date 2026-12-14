#!/usr/bin/env python3
"""Copy the games around today and the model's probabilities to Supabase for the pick'em game.

Only games dated from yesterday to a week ahead (US Eastern dates) are written, so the table never
holds the whole season: new games arrive as the window moves, and yesterday's games get their result
the morning after. Older rows stay (picks point to them) but are no longer touched.

Teams, tip-off time, score and winner come from the season store (``data/frontend_store/
season_YYYY_YY.db``, table ``games``). Score, winner and status are sent only for games the store has as
final, so the result the settle job wrote after the buzzer is never reset to empty. The model's pick and home win probability, which set the coin
odds, come from the paper ledger's live pre-tip record when there is one, else from the static site's
prediction file (``--site``, ``predict/game_full/<date>_<HOME>_<AWAY>.json``, written for the next two
days on every Pages run). Picks are never touched. Schema: ``supabase/migrations/``.

The handicap line comes from the same record's score margin (``spread_line``): the side behind gets the
margin's whole part + 0.5. Its probability assumes a normal margin error with the spread the walk-forward
backtest measured (margin MAE x sqrt(pi / 2)). Nothing comes from a betting market.

It also writes the daily draft pool for today and tomorrow (``public.draft_pool``): every player of a
team playing that day with at least 5 games and 10 minutes a game over his last 15, with his ESPN
fantasy average and multiplier (45 / average, from 1.0x to 3.0x, one decimal), plus his points,
rebounds, assists and threes over the same games for the stat picks. The averages use the season
store's box scores (``player_boxscores``), all from games before the pool's date.

``--odds-only`` (snapshot.yml, between Pages builds): only the model columns of today's and
tomorrow's unfinished games, read from Supabase itself (no season store needed), with the pick from the
ledger or else the newest prediction file (the Worker's live copy, then the site's,
``--site-url``). A game without either keeps the odds it has.

Needs SUPABASE_SECRET_KEY (a GitHub Actions secret); SUPABASE_URL defaults to the project's address.
Without the key it prints why and exits 0, so a run without the secret is not a failure.

    PYTHONPATH=. python3 scripts/ops/sync_supabase.py [--site site/api] [--season 2026-27] [--dry-run]
    PYTHONPATH=. python3 scripts/ops/sync_supabase.py --odds-only
"""
from __future__ import annotations

import argparse
import json
import math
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
DRAFT_TARGET = 45.0     # an average this high or higher plays at 1.0x
DRAFT_MAX_MULT = 3.0
DRAFT_LAST_N = 15
DRAFT_MIN_GAMES = 5
DRAFT_MIN_MINUTES = 10.0
DAYS_BACK = 1
DAYS_AHEAD = 7
WALK_FORWARD_JSON = ROOT / "reports" / "evaluation" / "multi_season_walk_forward_backtest.json"
DEFAULT_MARGIN_SIGMA = 13.6
SPREAD_FIELDS = ("spread_home_line", "spread_home_prob")


def margin_sigma() -> float:
    """Spread of the score margin error: walk-forward margin MAE x sqrt(pi / 2), as for normal errors."""
    try:
        mae = json.loads(WALK_FORWARD_JSON.read_text())["aggregate_score"]["model_margin_mae"]
        return float(mae) * math.sqrt(math.pi / 2.0)
    except (OSError, ValueError, KeyError, TypeError):
        return DEFAULT_MARGIN_SIGMA


def spread_line(margin: Optional[float], sigma: float) -> Dict[str, Optional[float]]:
    """Home handicap line and the model's chance that home covers it, from the predicted home margin.

    Model 113-111 (home +2) gives home -2.5 and away +2.5; home covers when it wins by 3 or more.
    Same rule as the paper ledger's margin tracking (src/evaluation/paper_ledger.py)."""
    if margin is None or margin != margin:
        return {"spread_home_line": None, "spread_home_prob": None}
    m = round(float(margin), 1)
    line = math.floor(abs(m)) + 0.5
    home_line = -line if m >= 0 else line
    # Home covers when actual margin > -home_line; actual ~ Normal(m, sigma).
    z = (-home_line - m) / sigma
    prob = 1.0 - 0.5 * (1.0 + math.erf(z / math.sqrt(2.0)))
    return {"spread_home_line": home_line, "spread_home_prob": round(min(max(prob, 0.01), 0.99), 4)}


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
            hs, as_ = rec.get("predicted_home_score"), rec.get("predicted_away_score")
            margin = float(hs) - float(as_) if isinstance(hs, (int, float)) and isinstance(as_, (int, float)) else None
            best[gid] = (rank, {"pick": winner, "home_prob": rec.get("home_win_probability"), "margin": margin})
    return {gid: value for gid, (_, value) in best.items()}


def site_prediction(site: Optional[Path], game_date: str, home: str, away: str) -> Optional[Dict[str, Any]]:
    if site is None:
        return None
    path = site / "predict" / "game_full" / f"{game_date}_{home.upper()}_{away.upper()}.json"
    try:
        data = json.loads(path.read_text())
        prob = data["win_probability"]["home_win_prob"]
    except (OSError, ValueError, KeyError, TypeError):
        return None
    if not isinstance(prob, (int, float)) or not 0 < prob < 1:
        return None
    margin = (data.get("score_prediction") or {}).get("margin")
    return {"pick": home if prob >= 0.5 else away, "home_prob": round(float(prob), 4),
            "margin": float(margin) if isinstance(margin, (int, float)) else None}


PREDICTION_SOURCES = ("https://nba-live.shyesilbas.workers.dev/docs/", "https://nbamodel.app/api/")


def remote_prediction(sources, game_date: str, home: str, away: str) -> Optional[Dict[str, Any]]:
    """``site_prediction`` from the first web source that has the file (Worker live copy, then the site)."""
    rel = f"predict/game_full/{game_date}_{home.upper()}_{away.upper()}.json"
    for base in sources:
        try:
            resp = requests.get(base + rel, timeout=20)
            if resp.status_code != 200:
                continue
            data = resp.json()
            prob = data["win_probability"]["home_win_prob"]
        except (requests.RequestException, ValueError, KeyError, TypeError):
            continue
        if not isinstance(prob, (int, float)) or not 0 < prob < 1:
            continue
        margin = (data.get("score_prediction") or {}).get("margin")
        return {"pick": home if prob >= 0.5 else away, "home_prob": round(float(prob), 4),
                "margin": float(margin) if isinstance(margin, (int, float)) else None}
    return None


def sync_odds(url: str, key: str, season: str, sources, today: date, dry_run: bool = False) -> int:
    """Model columns of today's and tomorrow's unfinished games; returns how many games were updated."""
    headers = {"apikey": key, "Content-Type": "application/json", "Prefer": "return=minimal"}
    resp = requests.get(
        f"{url}/rest/v1/games",
        headers=headers,
        params=[("select", "game_id,game_date,home,away,winner"),
                ("game_date", f"gte.{today.isoformat()}"),
                ("game_date", f"lt.{(today + timedelta(days=2)).isoformat()}")],
        timeout=30,
    )
    if resp.status_code >= 300:
        raise SystemExit(f"Supabase answered {resp.status_code}: {resp.text[:300]}")
    picks = ledger_picks(season)
    sigma = margin_sigma()
    updated = 0
    for g in resp.json():
        if g.get("winner"):
            continue
        model = picks.get(g["game_id"]) or remote_prediction(sources, str(g["game_date"])[:10], g["home"], g["away"])
        if not model:
            continue
        body = {"model_pick": model["pick"], "model_home_prob": model["home_prob"], **spread_line(model.get("margin"), sigma),
                "updated_at": datetime.now(timezone.utc).isoformat()}
        if not dry_run:
            patch = requests.patch(f"{url}/rest/v1/games", headers=headers, params={"game_id": f"eq.{g['game_id']}"},
                                   data=json.dumps(body), timeout=30)
            if patch.status_code >= 300:
                raise SystemExit(f"Supabase answered {patch.status_code}: {patch.text[:300]}")
        updated += 1
    return updated


# Written by the settle job as soon as a game ends; sent from here only for games the store has as final.
RESULT_FIELDS = ("home_score", "away_score", "winner", "status")


def season_games(season: str, site: Optional[Path], first: date, last: date) -> List[Dict[str, Any]]:
    path = season_db_path(season)
    if not path.exists():
        raise SystemExit(f"Season store not found: {path}")
    with sqlite3.connect(path) as con:
        rows = [json.loads(r[0]) for r in con.execute("SELECT data_json FROM games")]
    picks = ledger_picks(season)
    sigma = margin_sigma()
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
            **spread_line(model.get("margin"), sigma),
            "updated_at": datetime.now(timezone.utc).isoformat(),
        })
    return out


def espn_fantasy_points(r: Dict[str, Any]) -> float:
    """ESPN standard points scoring."""
    v = lambda k: float(r.get(k) or 0)  # noqa: E731
    return (v("PTS") + v("FG3M") + 2 * v("FGM") - v("FGA") + v("FTM") - v("FTA") + v("REB")
            + 2 * v("AST") + 4 * v("STL") + 4 * v("BLK") - 2 * v("TOV"))


def draft_multiplier(avg_fp: float) -> float:
    if avg_fp <= 0:
        return DRAFT_MAX_MULT
    return min(DRAFT_MAX_MULT, max(1.0, round(DRAFT_TARGET / avg_fp, 1)))


def draft_pool(season: str, games: List[Dict[str, Any]], days: List[str]) -> List[Dict[str, Any]]:
    """Pool rows for `days` from the season store's box scores (games played before each day)."""
    with sqlite3.connect(season_db_path(season)) as con:
        box = [json.loads(r[0]) for r in con.execute("SELECT data_json FROM player_boxscores")]
    box = [b for b in box if b.get("SEASON_TYPE") != "Pre Season" and float(b.get("MIN") or 0) > 0]
    box.sort(key=lambda b: (str(b.get("GAME_DATE")), str(b.get("GAME_ID"))))
    out = []
    for day in days:
        team_game = {}
        for g in games:
            if g["game_date"] == day and not g["winner"]:
                team_game[g["home"]] = g["game_id"]
                team_game[g["away"]] = g["game_id"]
        if not team_game:
            continue
        history: Dict[int, List[Dict[str, Any]]] = {}
        for b in box:
            if str(b.get("GAME_DATE"))[:10] < day and b.get("PLAYER_ID") is not None:
                history.setdefault(int(b["PLAYER_ID"]), []).append(b)
        for pid, rows in history.items():
            team = rows[-1].get("TEAM_ABBREVIATION")  # latest team, so traded players follow the trade
            last = rows[-DRAFT_LAST_N:]
            if team not in team_game or len(last) < DRAFT_MIN_GAMES:
                continue
            minutes = sum(float(b.get("MIN") or 0) for b in last) / len(last)
            if minutes < DRAFT_MIN_MINUTES:
                continue
            avg = sum(espn_fantasy_points(b) for b in last) / len(last)
            mean = lambda k: round(sum(float(b.get(k) or 0) for b in last) / len(last), 1)  # noqa: E731
            out.append({
                "game_date": day, "player_id": pid, "name": rows[-1].get("PLAYER_NAME") or str(pid),
                "team": team, "game_id": team_game[team], "avg_fp": round(avg, 1), "games": len(last),
                "multiplier": draft_multiplier(avg), "avg_pts": mean("PTS"), "avg_reb": mean("REB"),
                "avg_ast": mean("AST"), "avg_fg3m": mean("FG3M"), "updated_at": datetime.now(timezone.utc).isoformat(),
            })
    return out


def settled_game_ids(url: str, key: str, first: date, last: date) -> set:
    """Ids of the games from ``first`` to ``last`` that already have a winner in Supabase."""
    resp = requests.get(
        f"{url}/rest/v1/games",
        headers={"apikey": key},
        params=[("select", "game_id"), ("winner", "not.is.null"),
                ("game_date", f"gte.{first.isoformat()}"), ("game_date", f"lte.{last.isoformat()}")],
        timeout=30,
    )
    if resp.status_code >= 300:
        raise SystemExit(f"Supabase answered {resp.status_code}: {resp.text[:300]}")
    return {g["game_id"] for g in resp.json()}


def upsert(url: str, key: str, rows: List[Dict[str, Any]], table: str = "games", on_conflict: str = "game_id") -> None:
    headers = {
        "apikey": key,
        "Content-Type": "application/json",
        "Prefer": "resolution=merge-duplicates,return=minimal",
    }
    for i in range(0, len(rows), BATCH):
        resp = requests.post(
            f"{url}/rest/v1/{table}?on_conflict={on_conflict}",
            headers=headers,
            data=json.dumps(rows[i:i + BATCH]),
            timeout=30,
        )
        if resp.status_code >= 300 and table == "games" and "spread_home" in resp.text:
            # Handicap columns not there yet (migration 0010 not applied): keep the winner odds flowing.
            print("Supabase has no handicap columns yet; writing games without them.")
            return upsert(url, key, [{k: v for k, v in r.items() if k not in SPREAD_FIELDS} for r in rows], table, on_conflict)
        if resp.status_code >= 300:
            raise SystemExit(f"Supabase answered {resp.status_code}: {resp.text[:300]}")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--season", default=None)
    parser.add_argument("--site", type=Path, default=None, help="static API export (site/api) with prediction files")
    parser.add_argument("--dry-run", action="store_true", help="print a summary, write nothing")
    parser.add_argument("--odds-only", action="store_true", help="only the model odds of today's and tomorrow's games")
    args = parser.parse_args()
    season = normalize_season(args.season) if args.season else get_default_season()

    today = datetime.now(ZoneInfo("America/New_York")).date()
    if args.odds_only:
        key = os.getenv("SUPABASE_SECRET_KEY", "").strip()
        if not key:
            print("SUPABASE_SECRET_KEY is not set; skipping the Supabase sync.")
            return
        url = os.getenv("SUPABASE_URL", DEFAULT_URL).rstrip("/")
        count = sync_odds(url, key, season, PREDICTION_SOURCES, today, args.dry_run)
        print(f"Supabase model odds: {count} game(s) {'would change' if args.dry_run else 'updated'}.")
        return
    first, last = today - timedelta(days=DAYS_BACK), today + timedelta(days=DAYS_AHEAD)
    rows = season_games(season, args.site, first, last)
    finals = sum(1 for r in rows if r["winner"])
    with_model = sum(1 for r in rows if r["model_pick"])
    with_spread = sum(1 for r in rows if r["spread_home_line"] is not None)
    print(f"{season} {first}..{last}: {len(rows)} games, {finals} final, {with_model} with model odds, {with_spread} with a handicap line")
    pool_days = [today.isoformat(), (today + timedelta(days=1)).isoformat()]
    pool = draft_pool(season, rows, pool_days)
    print(f"Draft pool {pool_days[0]}..{pool_days[1]}: {len(pool)} players")
    if args.dry_run:
        print(json.dumps(rows[:2], indent=2))
        print(json.dumps(sorted(pool, key=lambda p: p["multiplier"])[:3], indent=2))
        return

    key = os.getenv("SUPABASE_SECRET_KEY", "").strip()
    if not key:
        print("SUPABASE_SECRET_KEY is not set; skipping the Supabase sync.")
        return
    url = os.getenv("SUPABASE_URL", DEFAULT_URL).rstrip("/")
    # Result columns only when the store has the result: the settle job writes the score and winner
    # minutes after the buzzer, and a store row without them (before the morning sync) must not wipe
    # that out (it did until 2026-12-13, so the coins of a finished game came and went every Pages run).
    # A game the settle job already finished is left alone: rewriting it moved its updated_at, which the
    # Worker reads as "the night's last result just came in" and started a second morning sync for.
    settled = settled_game_ids(url, key, first, last)
    finished = [r for r in rows if r["winner"] and r["game_id"] not in settled]
    pending = [{k: v for k, v in r.items() if k not in RESULT_FIELDS} for r in rows if not r["winner"]]
    for batch in (finished, pending):
        if batch:
            upsert(url, key, batch)
    print("Supabase games table updated.")
    if pool:
        upsert(url, key, pool, "draft_pool", "game_date,player_id")
        print("Supabase draft pool updated.")


if __name__ == "__main__":
    main()
