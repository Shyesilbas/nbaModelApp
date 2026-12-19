#!/usr/bin/env python3
"""Write final scores to Supabase within minutes of the final buzzer, so pick'em coins pay out at once,
and keep daily draft fantasy points current while games run.

The scheduled run is the Cloudflare Worker's cron trigger (``cloudflare/live-relay/src/settle.js``,
every 5 minutes), which follows the same rules; change both together. This script stays for manual
runs (no workflow runs it).

Asks Supabase for games that have started in the last three days but have no winner yet; when there
are none it stops without calling ESPN. Otherwise it reads ESPN's scoreboard for those US dates and,
for every game ESPN marks final, writes the score and winner to ``public.games``. Balances are
computed from that table, so this is the whole payout. A game ESPN marks postponed or cancelled has
its picks, draft lineup rows and stat picks deleted, which returns the stakes and frees the slots.
The morning sync (``sync_supabase.py``) later writes the official result over the same row.

Daily draft and stat picks, once per game: for every finished game (winner stored, started in the last
3 days) that has a drafted or stat-picked player and is not yet scored as final, it reads ESPN's final
box score and writes each pool player's ESPN fantasy points, points, rebounds, assists and threes to
``public.draft_scores``, marked final. Live points are not stored; the pages compute them from the
push hub (``docs/live_data_flow.md``). ESPN players are matched to the pool's NBA ids by team and
name. Last, ``settle_draft_prizes()`` pays the coin prizes of every draft day whose games are all over
(percentile tiers, see ``supabase/migrations/0006``) and ``settle_stat_picks()`` the stat pick prizes
(3 of 4 targets 10 coins, 4 of 4 30, see ``supabase/migrations/0007``).

Standard library only (runs in the snapshot workflow before any install). Needs SUPABASE_SECRET_KEY;
without it, or when a service cannot be reached, it prints why and exits 0.

    python3 scripts/ops/settle_supabase.py [--dry-run]
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

DEFAULT_URL = "https://ajxbgonnqdthlfuvaecq.supabase.co"
SCOREBOARD = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/scoreboard"
SUMMARY = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary"
# ESPN abbreviations that differ from the NBA ones (same table as src/ingestion/espn_games_fetcher.py).
ESPN_ABBR = {"NY": "NYK", "SA": "SAS", "GS": "GSW", "NO": "NOP", "UTAH": "UTA", "WSH": "WAS"}


def _request(url: str, key: Optional[str] = None, method: str = "GET", body: Any = None, prefer: str = "return=minimal") -> Any:
    headers = {"User-Agent": "Mozilla/5.0"}
    if key:
        headers.update({"apikey": key, "Content-Type": "application/json", "Prefer": prefer})
    data = json.dumps(body).encode() if body is not None else None
    with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers, method=method), timeout=20) as r:
        raw = r.read()
    return json.loads(raw) if raw else None


def open_games(base: str, key: str) -> List[Dict[str, Any]]:
    now = datetime.now(timezone.utc)
    query = urllib.parse.urlencode({
        "select": "game_id,game_date,home,away",
        "winner": "is.null",
        # Same rule as settle.js: no game is over within 2h15m of tip-off.
        "start_utc": f"lt.{(now - timedelta(minutes=135)).isoformat()}",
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


def _norm(name: str) -> str:
    name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    name = re.sub(r"[^a-z ]", "", name.replace("-", " "))
    return " ".join(w for w in name.split() if w not in {"jr", "sr", "ii", "iii", "iv"})


def _split(value: str) -> tuple:
    made, _, att = str(value).partition("-")
    try:
        return float(made or 0), float(att or 0)
    except ValueError:
        return 0.0, 0.0


def fantasy_points(names: List[str], stats: List[str]) -> Optional[float]:
    """ESPN standard points scoring from one ESPN box score line (None when the player did not play)."""
    if not stats:
        return None
    s = dict(zip(names, stats))
    num = lambda k: float(s.get(k) or 0) if str(s.get(k) or "0").lstrip("+-").replace(".", "").isdigit() else 0.0  # noqa: E731
    fgm, fga = _split(s.get("FG", "0-0"))
    fg3m, _ = _split(s.get("3PT", "0-0"))
    ftm, fta = _split(s.get("FT", "0-0"))
    return (num("PTS") + fg3m + 2 * fgm - fga + ftm - fta + num("REB") + 2 * num("AST")
            + 4 * num("STL") + 4 * num("BLK") - 2 * num("TO"))


def stat_line(names: List[str], stats: List[str]) -> Optional[Dict[str, int]]:
    """Points, rebounds, assists and threes made from one ESPN box score line (None when he did not play)."""
    if not stats:
        return None
    s = dict(zip(names, stats))

    def whole(k: str) -> int:
        try:
            return int(float(s.get(k) or 0))
        except ValueError:
            return 0

    return {"pts": whole("PTS"), "reb": whole("REB"), "ast": whole("AST"), "fg3m": int(_split(s.get("3PT", "0-0"))[0])}


def match_player(pool: List[Dict[str, Any]], team: str, name: str) -> Optional[int]:
    """NBA id of the pool player on `team` called `name`: exact normalized name, else unique last name
    with the same first initial."""
    mine = [p for p in pool if p["team"] == team]
    n = _norm(name)
    for p in mine:
        if _norm(p["name"]) == n:
            return int(p["player_id"])
    parts = n.split()
    if len(parts) >= 2:
        cands = [p for p in mine if _norm(p["name"]).split()[-1:] == parts[-1:] and _norm(p["name"])[:1] == n[:1]]
        if len(cands) == 1:
            return int(cands[0]["player_id"])
    return None


VOID_STATUSES = {"STATUS_POSTPONED", "STATUS_CANCELED", "STATUS_CANCELLED"}


def espn_void(day: str) -> set:
    """(home, away) of games ESPN marks postponed or cancelled on US date `day`."""
    data = _request(f"{SCOREBOARD}?dates={day.replace('-', '')}")
    out = set()
    for event in data.get("events", []):
        comp = (event.get("competitions") or [{}])[0]
        status = (comp.get("status") or event.get("status") or {}).get("type", {})
        if status.get("name") not in VOID_STATUSES:
            continue
        sides = {t.get("homeAway"): ESPN_ABBR.get(t["team"]["abbreviation"], t["team"]["abbreviation"])
                 for t in comp.get("competitors", [])}
        if "home" in sides and "away" in sides:
            out.add((sides["home"], sides["away"]))
    return out


def void_game(base: str, key: str, g: Dict[str, Any], dry_run: bool) -> None:
    """Postponed or cancelled: delete single picks (refund), void slip legs, free draft lineup rows and stat picks."""
    gid = urllib.parse.quote(g["game_id"])
    picks = _request(f"{base}/rest/v1/picks?select=user_id&game_id=eq.{gid}", key) or []
    spread = _request(f"{base}/rest/v1/spread_picks?select=user_id&game_id=eq.{gid}", key) or []
    try:
        slip_legs = _request(f"{base}/rest/v1/slip_legs?select=slip_id&game_id=eq.{gid}&voided=is.false", key) or []
    except Exception:
        slip_legs = []
    entries = _request(f"{base}/rest/v1/draft_entries?select=user_id&game_id=eq.{gid}", key) or []
    stat = _request(f"{base}/rest/v1/stat_picks?select=user_id&game_id=eq.{gid}", key) or []
    print(f"{g['game_id']} {g['away']} @ {g['home']}: postponed, refund {len(picks)} picks and {len(spread)} handicap picks, "
          f"void {len(slip_legs)} slip legs, free {len(entries)} lineup slots and {len(stat)} stat picks")
    if not dry_run:
        if picks:
            _request(f"{base}/rest/v1/picks?game_id=eq.{gid}", key, "DELETE")
        if spread:
            _request(f"{base}/rest/v1/spread_picks?game_id=eq.{gid}", key, "DELETE")
        if slip_legs:
            _request(f"{base}/rest/v1/slip_legs?game_id=eq.{gid}&voided=is.false", key, "PATCH", {"voided": True})
        if entries:
            _request(f"{base}/rest/v1/draft_entries?game_id=eq.{gid}", key, "DELETE")
        if stat:
            _request(f"{base}/rest/v1/stat_picks?game_id=eq.{gid}", key, "DELETE")


def draft_games(base: str, key: str) -> List[Dict[str, Any]]:
    """Finished games (winner stored) of the last 3 days that have a drafted or stat-picked player and are not scored as final."""
    now = datetime.now(timezone.utc)
    q = urllib.parse.urlencode({"select": "game_id,game_date,home,away", "winner": "not.is.null", "start_utc": f"lt.{now.isoformat()}"})
    q += "&" + urllib.parse.urlencode({"start_utc": f"gt.{(now - timedelta(days=3)).isoformat()}"})
    games = _request(f"{base}/rest/v1/games?{q}", key) or []
    if not games:
        return []
    ids = ",".join(g["game_id"] for g in games)
    drafted = {r["game_id"] for r in _request(f"{base}/rest/v1/draft_entries?select=game_id&game_id=in.({ids})", key) or []}
    drafted |= {r["game_id"] for r in _request(f"{base}/rest/v1/stat_picks?select=game_id&game_id=in.({ids})", key) or []}
    final = {r["game_id"] for r in _request(f"{base}/rest/v1/draft_scores?select=game_id&final=is.true&game_id=in.({ids})", key) or []}
    return [g for g in games if g["game_id"] in drafted and g["game_id"] not in final]


def score_draft_game(base: str, key: str, g: Dict[str, Any], dry_run: bool) -> int:
    board = _request(f"{SCOREBOARD}?dates={g['game_date'].replace('-', '')}")
    event, completed = None, False
    for ev in board.get("events", []):
        comp = (ev.get("competitions") or [{}])[0]
        sides = {t.get("homeAway"): ESPN_ABBR.get(t["team"]["abbreviation"], t["team"]["abbreviation"])
                 for t in comp.get("competitors", [])}
        if sides.get("home") == g["home"] and sides.get("away") == g["away"]:
            event = ev["id"]
            status = (comp.get("status") or ev.get("status") or {}).get("type", {})
            completed = bool(status.get("completed")) and status.get("name") == "STATUS_FINAL"
    if not event or not completed:
        return 0
    summary = _request(f"{SUMMARY}?event={event}")
    pool = _request(f"{base}/rest/v1/draft_pool?select=player_id,name,team&game_id=eq.{urllib.parse.quote(g['game_id'])}", key) or []
    rows, now = [], datetime.now(timezone.utc).isoformat()
    for team_box in (summary.get("boxscore") or {}).get("players", []):
        abbr = team_box.get("team", {}).get("abbreviation", "")
        team = ESPN_ABBR.get(abbr, abbr)
        for block in team_box.get("statistics", [])[:1]:
            names = block.get("names") or block.get("labels") or []
            for a in block.get("athletes", []):
                pid = match_player(pool, team, a.get("athlete", {}).get("displayName", ""))
                fp = fantasy_points(names, a.get("stats") or [])
                line = stat_line(names, a.get("stats") or [])
                if pid is not None and fp is not None and line is not None:
                    rows.append({"game_id": g["game_id"], "player_id": pid, "fp": round(fp, 1), **line,
                                 "final": completed, "updated_at": now})
    if rows and not dry_run:
        _request(f"{base}/rest/v1/draft_scores?on_conflict=game_id,player_id", key, "POST", rows,
                 prefer="resolution=merge-duplicates,return=minimal")
    print(f"draft {g['game_id']} {g['away']} @ {g['home']}: {len(rows)} players{' (final)' if completed else ''}")
    return len(rows)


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
        settle_results(base, key, args.dry_run)
    except (urllib.error.URLError, OSError, ValueError) as exc:
        print(f"Could not settle results: {exc}")
    try:
        for g in draft_games(base, key):
            score_draft_game(base, key, g, args.dry_run)
    except (urllib.error.URLError, OSError, ValueError) as exc:
        print(f"Could not update draft points: {exc}")
    pay_draft_prizes(base, key, args.dry_run)


def pay_draft_prizes(base: str, key: str, dry_run: bool) -> None:
    """Prizes of draft and stat pick days whose games are all over (counted and paid by the database)."""
    if dry_run:
        print("Draft and stat pick prizes: skipped in dry run.")
        return
    for fn, label in (("settle_draft_prizes", "Draft prizes"), ("settle_stat_picks", "Stat pick results")):
        try:
            n = _request(f"{base}/rest/v1/rpc/{fn}", key, "POST", {}, prefer="return=representation")
            print(f"{label}: {n or 0} written.")
        except (urllib.error.URLError, OSError, ValueError) as exc:
            print(f"Could not settle {label.lower()}: {exc}")


def settle_results(base: str, key: str, dry_run: bool) -> None:
    """Final scores and winners of started games, and refunds for postponed ones."""
    try:
        games = open_games(base, key)
        if not games:
            print("No started game is waiting for a result.")
            return
        settled = 0
        for day in sorted({g["game_date"] for g in games}):
            finals = espn_finals(day)
            void = espn_void(day)
            for g in (g for g in games if g["game_date"] == day):
                score = finals.get((g["home"], g["away"]))
                if (g["home"], g["away"]) in void:
                    void_game(base, key, g, dry_run)
                    continue
                if not score:
                    continue
                row = {**score, "winner": g["home"] if score["home_score"] > score["away_score"] else g["away"],
                       "status": "Final", "updated_at": datetime.now(timezone.utc).isoformat()}
                print(f"{g['game_id']} {g['away']} @ {g['home']}: {row['away_score']}-{row['home_score']}, {row['winner']}")
                if not dry_run:
                    _request(f"{base}/rest/v1/games?game_id=eq.{urllib.parse.quote(g['game_id'])}", key, "PATCH", row)
                settled += 1
        print(f"{settled} of {len(games)} waiting games settled.")
    except (urllib.error.URLError, OSError, ValueError) as exc:
        print(f"Could not settle results: {exc}")


if __name__ == "__main__":
    sys.exit(main())
