"""Local mock of the live relay (``cloudflare/live-relay``), replaying a finished game as if it were on.

Picks a random finished 2026-27 game (or ``--event``), downloads its ESPN summary once into
``data/experimental/live_mock/`` and serves the same two paths the relay exposes:

    /espn/scoreboard?dates=YYYYMMDD   (answers only for the game's US date)
    /espn/summary?event=<id>

Open that date in the fixture list: the game's row shows the live score and its detail the live view.
Only the plays whose wall clock has "happened" are returned. Time runs ``--speed`` times faster than
the real broadcast (default 20: a 2.5 hour game lasts about 7.5 minutes). Score, period, clock,
quarter lines and the win probability series are cut to the same moment, and box score stats are
blanked so nothing from the final result leaks. Controls: ``GET /mock/restart`` starts the replay
again, ``/mock/new`` switches to another random finished game, ``/mock/speed?x=2`` changes the
speed without a jump, ``/mock/pause`` and ``/mock/resume`` stop and continue the clock; each answers
``{"speed", "paused"}``, as does ``/mock/state``. ``scripts/start_all.sh`` starts it; the
local-only Mock Live page in the app shows it and can switch the fixture list to it.

    PYTHONPATH=. python3 scripts/ops/mock_live_espn.py [--event 401909452] [--speed 20] [--port 8010]
"""
from __future__ import annotations

import argparse
import copy
import json
import random
import time
from datetime import date, datetime, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Dict, List, Optional
from urllib.parse import parse_qs, urlparse
from zoneinfo import ZoneInfo

import requests

ROOT = Path(__file__).resolve().parents[2]
CACHE_DIR = ROOT / "data" / "experimental" / "live_mock"
ESPN = "https://site.api.espn.com/apis/site/v2/sports/basketball/nba"
SEASON_START = date(2026, 10, 20)
PREGAME_SECONDS = 8  # real seconds of "pre" status before tip-off
ORDINAL = {1: "1st", 2: "2nd", 3: "3rd", 4: "4th"}


def _get(url: str, params: Dict[str, str]) -> Dict[str, Any]:
    resp = requests.get(url, params=params, timeout=20)
    resp.raise_for_status()
    return resp.json()


def pick_random_event(rng: random.Random) -> str:
    days = (date.today() - SEASON_START).days
    for _ in range(30):
        day = SEASON_START + timedelta(days=rng.randrange(max(days, 1)))
        events = _get(f"{ESPN}/scoreboard", {"dates": day.strftime("%Y%m%d")}).get("events") or []
        finals = [e for e in events if ((e.get("status") or {}).get("type") or {}).get("completed")]
        if finals:
            event = rng.choice(finals)
            print(f"Picked {event.get('shortName')} on {day} (event {event['id']})", flush=True)
            return str(event["id"])
    raise SystemExit("No finished game found; pass --event")


def load_summary(event_id: str) -> Dict[str, Any]:
    path = CACHE_DIR / f"{event_id}.json"
    if path.exists():
        return json.loads(path.read_text())
    summary = _get(f"{ESPN}/summary", {"event": event_id})
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(summary))
    return summary


def _ts(value: str) -> float:
    return datetime.fromisoformat(value.replace("Z", "+00:00")).timestamp()


def _period_name(n: int) -> str:
    return f"{ORDINAL[n]} Quarter" if n <= 4 else ("OT" if n == 5 else f"{n - 4}OT")


class Replay:
    def __init__(self, summary: Dict[str, Any], speed: float):
        self.summary = summary
        self.speed = speed
        self.plays: List[Dict[str, Any]] = [p for p in summary.get("plays") or [] if p.get("wallclock")]
        self.tip = _ts(self.plays[0]["wallclock"])
        self.restart()

    def restart(self) -> None:
        self.started = time.time()
        self.position = 0.0  # broadcast seconds after tip-off at ``anchor``
        self.anchor: Optional[float] = None  # wall time of ``position``; None until tip-off
        self.paused = False

    def _position(self) -> Optional[float]:
        """Broadcast seconds since tip-off right now; None during the pregame pause."""
        now = time.time()
        if self.anchor is None:
            if now - self.started < PREGAME_SECONDS:
                return None
            self.anchor = self.started + PREGAME_SECONDS
        if self.paused:
            return self.position
        return self.position + (now - self.anchor) * self.speed

    def _freeze(self) -> None:
        position = self._position()
        if position is not None:
            self.position = position
            self.anchor = time.time()

    def set_speed(self, speed: float) -> None:
        self._freeze()
        self.speed = speed

    def pause(self) -> None:
        self._freeze()
        self.paused = True

    def resume(self) -> None:
        self._freeze()
        self.paused = False

    def state(self) -> Dict[str, Any]:
        return {"speed": self.speed, "paused": self.paused}

    def us_date(self) -> str:
        """The game's calendar day in New York, as the schedule and ESPN's ``dates`` use it."""
        start = self.summary["header"]["competitions"][0].get("date") or self.plays[0]["wallclock"]
        return datetime.fromtimestamp(_ts(start), ZoneInfo("America/New_York")).strftime("%Y%m%d")

    def visible(self) -> Optional[List[Dict[str, Any]]]:
        """Plays up to the simulated moment; None before tip-off."""
        position = self._position()
        if position is None:
            return None
        cutoff = self.tip + position
        return [p for p in self.plays if _ts(p["wallclock"]) <= cutoff]

    def status(self, plays: Optional[List[Dict[str, Any]]]) -> Dict[str, Any]:
        if not plays:
            return {"clock": 720.0, "displayClock": "12:00", "period": 0,
                    "type": {"name": "STATUS_SCHEDULED", "state": "pre", "completed": False,
                             "description": "Scheduled", "detail": "Tip-off soon", "shortDetail": "Pregame"}}
        last = plays[-1]
        period = int(last["period"]["number"])
        clock = str(last["clock"]["displayValue"])
        kind = last["type"]["text"]
        if kind == "End Game":
            return {"clock": 0.0, "displayClock": "0.0", "period": period,
                    "type": {"name": "STATUS_FINAL", "state": "post", "completed": True,
                             "description": "Final", "detail": "Final", "shortDetail": "Final"}}
        if kind == "End Period":
            detail = "Halftime" if period == 2 else f"End of {_period_name(period)}"
            name = "STATUS_HALFTIME" if period == 2 else "STATUS_END_PERIOD"
        else:
            detail = f"{clock} - {_period_name(period)}"
            name = "STATUS_IN_PROGRESS"
        return {"clock": 0.0, "displayClock": clock, "period": period,
                "type": {"name": name, "state": "in", "completed": False,
                         "description": "In Progress", "detail": detail, "shortDetail": detail}}

    def snapshot(self) -> Dict[str, Any]:
        plays = self.visible()
        status = self.status(plays)
        shown = plays or []
        last = shown[-1] if shown else {"homeScore": 0, "awayScore": 0}
        # score at the end of each period seen so far, for the quarter lines
        ends: Dict[int, Dict[str, int]] = {}
        for p in shown:
            ends[int(p["period"]["number"])] = {"home": int(p["homeScore"]), "away": int(p["awayScore"])}

        summary = copy.deepcopy(self.summary)
        comp = summary["header"]["competitions"][0]
        comp["status"] = status
        for team in comp["competitors"]:
            side = team["homeAway"]
            prev, lines = 0, []
            for n in sorted(ends):
                lines.append({"displayValue": str(ends[n][side] - prev)})
                prev = ends[n][side]
            team["linescores"] = lines
            team["score"] = str(last["homeScore" if side == "home" else "awayScore"])
            team["winner"] = status["type"]["completed"] and int(team["score"]) == max(
                int(last["homeScore"]), int(last["awayScore"]))
        summary["plays"] = shown
        ids = {p["id"] for p in shown}
        summary["winprobability"] = [w for w in summary.get("winprobability") or [] if w.get("playId") in ids]
        # ESPN marks the five on the floor as "active"; replay that from the starters and the
        # substitutions shown so far ("X enters the game for Y": participants [in, out]).
        on_floor = {str(row["athlete"]["id"])
                    for group in (summary.get("boxscore") or {}).get("players") or []
                    for stats in group.get("statistics") or []
                    for row in stats.get("athletes") or [] if row.get("starter")}
        for p in shown:
            if (p.get("type") or {}).get("text") == "Substitution":
                ids = [str((x.get("athlete") or {}).get("id")) for x in p.get("participants") or []]
                if len(ids) == 2:
                    on_floor.discard(ids[1])
                    on_floor.add(ids[0])
        for group in (summary.get("boxscore") or {}).get("players") or []:
            for stats in group.get("statistics") or []:
                stats["totals"] = []
                for row in stats.get("athletes") or []:
                    row["stats"] = []
                    row["active"] = str(row["athlete"]["id"]) in on_floor
        for group in (summary.get("boxscore") or {}).get("teams") or []:
            group["statistics"] = []
        for key in ("leaders", "article", "news", "videos", "odds", "pickcenter", "againstTheSpread", "standings"):
            summary.pop(key, None)
        return summary

    def scoreboard(self, dates: str = "") -> Dict[str, Any]:
        if dates and dates != self.us_date():
            return {"events": []}
        snap = self.snapshot()
        comp = snap["header"]["competitions"][0]
        names = {t["homeAway"]: t["team"].get("displayName", "") for t in comp["competitors"]}
        event = {
            "id": comp["id"], "date": comp.get("date"),
            "name": f"{names.get('away')} at {names.get('home')}",
            "status": comp["status"],
            "competitions": [{"id": comp["id"], "date": comp.get("date"), "status": comp["status"],
                              "competitors": comp["competitors"]}],
        }
        return {"events": [event]}


def make_handler(state: Dict[str, Any]):
    """``state["replay"]`` is the game being served; ``/mock/new`` replaces it."""

    class Handler(BaseHTTPRequestHandler):
        def _send(self, code: int, body: Dict[str, Any]) -> None:
            data = json.dumps(body).encode()
            self.send_response(code)
            self.send_header("Content-Type", "application/json")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def do_GET(self) -> None:  # noqa: N802 (http.server API)
            url = urlparse(self.path)
            query = parse_qs(url.query)
            replay: Replay = state["replay"]
            if url.path == "/espn/scoreboard":
                self._send(200, replay.scoreboard((query.get("dates") or [""])[0]))
            elif url.path == "/espn/summary":
                event = (query.get("event") or [""])[0]
                own = replay.summary["header"]["competitions"][0]["id"]
                if event != own:
                    self._send(404, {"error": f"unknown event {event}"})
                else:
                    self._send(200, replay.snapshot())
            elif url.path == "/mock/restart":
                replay.restart()
                self._send(200, replay.state())
            elif url.path == "/mock/state":
                self._send(200, replay.state())
            elif url.path == "/mock/pause":
                replay.pause()
                self._send(200, replay.state())
            elif url.path == "/mock/resume":
                replay.resume()
                self._send(200, replay.state())
            elif url.path == "/mock/speed":
                try:
                    speed = float((query.get("x") or [""])[0])
                except ValueError:
                    speed = 0.0
                if not 0 < speed <= 100:
                    self._send(400, {"error": "x must be between 0 and 100"})
                    return
                replay.set_speed(speed)
                self._send(200, replay.state())
            elif url.path == "/mock/new":
                try:
                    event_id = pick_random_event(random.Random())
                    state["replay"] = Replay(load_summary(event_id), replay.speed)
                except (requests.RequestException, SystemExit) as exc:
                    self._send(502, {"error": f"could not load a new game: {exc}"})
                    return
                self._send(200, {"event": event_id, **state["replay"].state()})
            else:
                self._send(404, {"error": "not found"})

        def log_message(self, fmt: str, *args: Any) -> None:
            return

    return Handler


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--event", help="ESPN event id; random finished 2026-27 game if omitted")
    parser.add_argument("--speed", type=float, default=20.0, help="replay speed versus the real broadcast")
    parser.add_argument("--port", type=int, default=8010)
    parser.add_argument("--seed", type=int, help="random seed for the game pick")
    args = parser.parse_args()

    event_id = args.event or pick_random_event(random.Random(args.seed))
    replay = Replay(load_summary(event_id), args.speed)
    span = (_ts(replay.plays[-1]["wallclock"]) - replay.tip) / args.speed / 60
    day = replay.us_date()
    print(f"Serving event {event_id} on http://127.0.0.1:{args.port} ({len(replay.plays)} plays, "
          f"about {span:.1f} minutes at {args.speed:g}x); open {day[:4]}-{day[4:6]}-{day[6:]} "
          f"in the fixture list", flush=True)
    ThreadingHTTPServer(("127.0.0.1", args.port), make_handler({"replay": replay})).serve_forever()


if __name__ == "__main__":
    main()
