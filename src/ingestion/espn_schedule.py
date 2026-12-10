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

Games the NBA adds after the season starts (the December games for teams out of the NBA Cup
knockouts, the NBA Cup final) have no schedule row. ``add_unscheduled_games`` adds them from ESPN with
a GAME_ID of their own: ``00{type}{yy}9NNNN`` (type 2 = regular season, 6 = NBA Cup final), the 9 in
the sixth place being a block the NBA never uses (its IDs run 00001 to 01230). ESPN results are matched
by date and teams, not by GAME_ID, so these games are ingested like any other. A local ScheduleLeagueV2
refresh keeps them (``keep_espn_added_rows``) instead of swapping in the NBA's ID.
"""
from __future__ import annotations

import logging
from datetime import date, timedelta
from typing import Callable, Dict, List, Optional, Tuple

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
        comp = (event.get("competitions") or [{}])[0]
        notes = comp.get("notes") or []
        headline = " ".join(str(n.get("headline", "")) for n in notes)
        cup = "NBA Cup" in headline
        venue = comp.get("venue") or {}
        address = venue.get("address") or {}
        place = ", ".join(x for x in (address.get("city"), address.get("state")) if x)
        if sides.get("home") and sides.get("away") and "TBD" not in sides.values() and not pd.isna(start):
            events.append({"home": sides["home"], "away": sides["away"], "date": game_date,
                           "start": start.strftime("%Y-%m-%dT%H:%M:%SZ"), "cup": "1" if cup else "",
                           "cup_final": "1" if cup and "Championship" in headline else "",
                           "arena": str(venue.get("fullName") or ""), "location": place})
    return events


def reschedule_from_espn(
    schedule: pd.DataFrame,
    today_et: date,
    *,
    days_back: int = 3,
    days_ahead: int = 7,
    fetch: Callable[[str], List[Event]] = fetch_espn_events,
    events_out: Optional[List[Event]] = None,
) -> Tuple[pd.DataFrame, List[Dict[str, str]]]:
    """Return the schedule with moved games corrected, and one record per corrected game.

    ``events_out``, when given, receives the ESPN events read, for ``unscheduled_events``.
    """
    days = [(today_et + timedelta(days=d)).isoformat() for d in range(-days_back, days_ahead + 1)]
    events: List[Event] = []
    for day in days:
        try:
            events.extend(fetch(day))
        except Exception as exc:  # a missing day leaves its pairs unequal, so they are not touched
            logger.warning("ESPN scoreboard for %s failed: %s", day, exc)
    if events_out is not None:
        events_out.extend(events)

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


ESPN_ADDED_BLOCK = "9"  # sixth character of GAME_IDs this module creates


def is_espn_added(game_id) -> bool:
    gid = str(game_id).split(".")[0].zfill(10)
    return len(gid) == 10 and gid[5] == ESPN_ADDED_BLOCK


def unscheduled_events(schedule: pd.DataFrame, events: List[Event], slack_days: int = 3) -> List[Event]:
    """ESPN events with no schedule row for the same home and away within ``slack_days`` of their date.

    NBA Cup knockouts are skipped while unnamed placeholder rows wait near their date: those are filled
    by ``fill_cup_knockouts`` (or a local refresh), and adding them here would list the game twice.
    """
    dates = pd.to_datetime(schedule["GAME_DATE"], errors="coerce")
    by_pair: Dict[Tuple[str, str], List[pd.Timestamp]] = {}
    for pair, day in zip(zip(schedule["HOME_TEAM_ABBREVIATION"], schedule["AWAY_TEAM_ABBREVIATION"]), dates):
        if not pd.isna(day):
            by_pair.setdefault(pair, []).append(day)
    open_slots = [
        d for d, h, a, st in zip(dates, schedule["HOME_TEAM_ABBREVIATION"], schedule["AWAY_TEAM_ABBREVIATION"],
                                 schedule["GAME_STATUS"])
        if not pd.isna(d) and _blank(h) and _blank(a) and st != "Final"
    ]
    missing = []
    for ev in events:
        day = pd.Timestamp(ev["date"])
        if ev.get("cup") and not ev.get("cup_final") and any(abs((d - day).days) <= 1 for d in open_slots):
            continue
        near = [d for d in by_pair.get((ev["home"], ev["away"]), []) if abs((d - day).days) <= slack_days]
        if not near:
            missing.append(ev)
    return sorted(missing, key=lambda e: e["start"])


def add_unscheduled_games(schedule: pd.DataFrame, events: List[Event], season: str) -> Tuple[pd.DataFrame, List[Dict[str, str]]]:
    """Append ESPN games the schedule lacks, with ESPN-added GAME_IDs; returns the schedule and the additions."""
    missing = unscheduled_events(schedule, events)
    if not missing:
        return schedule, []
    yy = str(season)[2:4]
    gids = schedule["GAME_ID"].astype(str).str.split(".").str[0].str.zfill(10)
    used = {g for g in gids if is_espn_added(g)}
    rows, added = [], []
    for ev in missing:
        kind = "6" if ev.get("cup_final") else "2"
        n = 1
        while f"00{kind}{yy}{ESPN_ADDED_BLOCK}{n:04d}" in used:
            n += 1
        gid = f"00{kind}{yy}{ESPN_ADDED_BLOCK}{n:04d}"
        used.add(gid)
        row = {col: None for col in schedule.columns}
        row.update({
            "GAME_ID": gid, "GAME_DATE": ev["date"], "GAME_START_UTC": ev["start"],
            "HOME_TEAM_ABBREVIATION": ev["home"], "AWAY_TEAM_ABBREVIATION": ev["away"],
            "SEASON_TYPE": "NBA Cup" if ev.get("cup_final") else "Regular Season", "IS_PLAYOFF": False,
            "GAME_STATUS": "Scheduled", "HOME_SERIES_WINS": 0, "AWAY_SERIES_WINS": 0,
            "IS_ELIMINATION_GAME": False, "CAN_CLINCH_SERIES": False,
            "ARENA": ev.get("arena") or None, "LOCATION": ev.get("location") or None,
        })
        rows.append({k: v for k, v in row.items() if k in schedule.columns})
        added.append({"GAME_ID": gid, "matchup": f"{ev['away']}@{ev['home']}", "to": f"{ev['date']} {ev['start']}"})
    out = pd.concat([schedule, pd.DataFrame(rows, columns=schedule.columns)], ignore_index=True)
    return out, added


def keep_espn_added_rows(old: pd.DataFrame, fresh: pd.DataFrame, slack_days: int = 3) -> pd.DataFrame:
    """Carry ESPN-added rows of ``old`` into a fresh ScheduleLeagueV2 frame, dropping the NBA's copy of each.

    Results, predictions and pick'em rows already use the ESPN-added GAME_ID, so it stays.
    """
    if old is None or old.empty or "GAME_ID" not in old.columns:
        return fresh
    mine = old[old["GAME_ID"].map(is_espn_added)]
    if mine.empty:
        return fresh
    known = set(old["GAME_ID"].astype(str).str.zfill(10))
    fresh_dates = pd.to_datetime(fresh["GAME_DATE"], errors="coerce")
    drop = pd.Series(False, index=fresh.index)
    for _, r in mine.iterrows():
        day = pd.Timestamp(str(r["GAME_DATE"])[:10])
        drop |= (
            (fresh["HOME_TEAM_ABBREVIATION"] == r["HOME_TEAM_ABBREVIATION"])
            & (fresh["AWAY_TEAM_ABBREVIATION"] == r["AWAY_TEAM_ABBREVIATION"])
            & ((fresh_dates - day).abs() <= pd.Timedelta(days=slack_days))
            & ~fresh["GAME_ID"].astype(str).str.zfill(10).isin(known)
        )
    kept = mine[[c for c in fresh.columns if c in mine.columns]]
    return pd.concat([fresh[~drop], kept], ignore_index=True)
