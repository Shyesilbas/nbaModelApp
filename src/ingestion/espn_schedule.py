"""Correct moved games in raw/schedule.csv from ESPN's scoreboard, for the cloud (no stats.nba.com).

The schedule comes from ScheduleLeagueV2, which only a machine that reaches stats.nba.com can refetch.
When the NBA moves a game, the cloud would keep the old date: the game is never "due", so its result is
never ingested, and the paper ledger would log a prediction for a game already played.

``reschedule_from_espn`` compares the schedule with ESPN's scoreboard over a window around today. Games
are matched by (home, away) pair: the pair's schedule rows and ESPN events in the window, in tip-off
order, must be equally many, otherwise the pair is left alone (a moved game left the window, or ESPN
lists a game the schedule lacks). Only games not yet Final get a new GAME_DATE (the ET date ESPN lists
the game under) and GAME_START_UTC.

NBA Cup knockout games are in the schedule before their teams are known (empty home/away).
``fill_cup_knockouts`` names them once ESPN lists the matchup, which is how the cloud learns a
quarterfinal or semifinal pairing. GAME_IDs follow the bracket, not tip-off order: in 2024-25, 2025-26
and 2026-27 the lower ID of each round went to the East. So a lone placeholder takes the lone Cup event
near its date, and two placeholders take an East and a West event, East to the lower ID; any other
shape (four quarterfinals, whose order inside a conference has no rule) is left for a local
ScheduleLeagueV2 refresh.
"""
from __future__ import annotations

import logging
from datetime import date, timedelta
from typing import Callable, Dict, List, Tuple

import pandas as pd

from src.ingestion.espn_games_fetcher import SCOREBOARD_URL, _get_json, normalize_espn_abbr

logger = logging.getLogger("EspnSchedule")

Event = Dict[str, str]

EAST = {"ATL", "BOS", "BKN", "CHA", "CHI", "CLE", "DET", "IND", "MIA", "MIL", "NYK", "ORL", "PHI", "TOR", "WAS"}


def fetch_espn_events(game_date: str) -> List[Event]:
    """ESPN scoreboard games listed under one ET date: home, away, date and start (UTC, schedule format)."""
    payload = _get_json(SCOREBOARD_URL, params={"dates": game_date.replace("-", "")})
    events: List[Event] = []
    for event in payload.get("events", []):
        sides = {}
        for comp in ((event.get("competitions") or [{}])[0].get("competitors") or []):
            sides[comp.get("homeAway")] = normalize_espn_abbr((comp.get("team") or {}).get("abbreviation", ""))
        start = pd.to_datetime(event.get("date"), utc=True, errors="coerce")
        notes = ((event.get("competitions") or [{}])[0].get("notes") or [])
        cup = any("NBA Cup" in str(n.get("headline", "")) for n in notes)
        if sides.get("home") and sides.get("away") and "TBD" not in sides.values() and not pd.isna(start):
            events.append({"home": sides["home"], "away": sides["away"], "date": game_date,
                           "start": start.strftime("%Y-%m-%dT%H:%M:%SZ"), "cup": "1" if cup else ""})
    return events


def reschedule_from_espn(
    schedule: pd.DataFrame,
    today_et: date,
    *,
    days_back: int = 3,
    days_ahead: int = 7,
    fetch: Callable[[str], List[Event]] = fetch_espn_events,
) -> Tuple[pd.DataFrame, List[Dict[str, str]]]:
    """Return the schedule with moved games corrected, and one record per corrected game."""
    days = [(today_et + timedelta(days=d)).isoformat() for d in range(-days_back, days_ahead + 1)]
    events: List[Event] = []
    for day in days:
        try:
            events.extend(fetch(day))
        except Exception as exc:  # a missing day leaves its pairs unequal, so they are not touched
            logger.warning("ESPN scoreboard for %s failed: %s", day, exc)

    out = schedule.copy()
    in_window = pd.to_datetime(out["GAME_DATE"], errors="coerce").dt.strftime("%Y-%m-%d").isin(days)
    by_pair: Dict[Tuple[str, str], List[Event]] = {}
    for ev in events:
        by_pair.setdefault((ev["home"], ev["away"]), []).append(ev)

    changes = fill_cup_knockouts(out, events, days)
    rows = out[in_window]
    for pair, group in rows.groupby(["HOME_TEAM_ABBREVIATION", "AWAY_TEAM_ABBREVIATION"]):
        espn = sorted(by_pair.get(pair, []), key=lambda e: e["start"])
        if len(espn) != len(group):
            continue
        for idx, ev in zip(group.sort_values("GAME_START_UTC").index, espn):
            if out.at[idx, "GAME_STATUS"] == "Final":
                continue
            old_date, old_start = str(out.at[idx, "GAME_DATE"])[:10], str(out.at[idx, "GAME_START_UTC"])
            if old_date == ev["date"] and old_start == ev["start"]:
                continue
            out.at[idx, "GAME_DATE"] = ev["date"]
            out.at[idx, "GAME_START_UTC"] = ev["start"]
            changes.append({"GAME_ID": str(out.at[idx, "GAME_ID"]), "matchup": f"{pair[1]}@{pair[0]}",
                            "from": f"{old_date} {old_start}", "to": f"{ev['date']} {ev['start']}"})
    return out, changes


def _blank(value) -> bool:
    return pd.isna(value) or not str(value).strip()


def fill_cup_knockouts(schedule: pd.DataFrame, events: List[Event], days: List[str]) -> List[Dict[str, str]]:
    """Name NBA Cup placeholder rows (no teams yet) in place from ESPN's Cup events; returns the changes."""
    dates = pd.to_datetime(schedule["GAME_DATE"], errors="coerce")
    tbd = schedule[
        dates.dt.strftime("%Y-%m-%d").isin(days)
        & (schedule["GAME_STATUS"] != "Final")
        & schedule["HOME_TEAM_ABBREVIATION"].map(_blank)
        & schedule["AWAY_TEAM_ABBREVIATION"].map(_blank)
    ]
    if tbd.empty:
        return []
    near = {(d + pd.Timedelta(days=k)).strftime("%Y-%m-%d") for d in dates[tbd.index] for k in (-1, 0, 1)}
    # Cup teams usually also meet in the regular season, so only games on the same days count as known.
    around = schedule[dates.dt.strftime("%Y-%m-%d").isin(near)]
    known = set(zip(around["HOME_TEAM_ABBREVIATION"], around["AWAY_TEAM_ABBREVIATION"]))
    cup = [e for e in events if e.get("cup") and e["date"] in near and (e["home"], e["away"]) not in known]
    cup = sorted(cup, key=lambda e: e["start"])
    slots = tbd.assign(_gid=tbd["GAME_ID"].astype(str).str.zfill(10)).sort_values("_gid").index.tolist()

    if len(slots) == 1 and len(cup) == 1:
        pairs = list(zip(slots, cup))
    elif len(slots) == 2 and len(cup) == 2 and sum(e["home"] in EAST for e in cup) == 1:
        pairs = list(zip(slots, sorted(cup, key=lambda e: e["home"] not in EAST)))
    else:
        if cup:
            logger.warning("NBA Cup: %d placeholder(s) and %d ESPN matchup(s) do not pair up; left as they are.",
                           len(slots), len(cup))
        return []

    changes = []
    for idx, ev in pairs:
        old = f"{str(schedule.at[idx, 'GAME_DATE'])[:10]} {schedule.at[idx, 'GAME_START_UTC']}"
        schedule.at[idx, "HOME_TEAM_ABBREVIATION"] = ev["home"]
        schedule.at[idx, "AWAY_TEAM_ABBREVIATION"] = ev["away"]
        schedule.at[idx, "GAME_DATE"] = ev["date"]
        schedule.at[idx, "GAME_START_UTC"] = ev["start"]
        changes.append({"GAME_ID": str(schedule.at[idx, "GAME_ID"]), "matchup": f"{ev['away']}@{ev['home']}",
                        "from": f"{old} TBD", "to": f"{ev['date']} {ev['start']}"})
    return changes
