"""Moved games get ESPN's date and tip-off; ambiguous pairs and finished games are left alone."""
from datetime import date

import pandas as pd

from src.ingestion.espn_schedule import add_unscheduled_games, keep_espn_added_rows, reschedule_from_espn, unscheduled_events


def _schedule():
    rows = [
        ("0022600319", "2026-12-01", "2026-12-02T00:00:00Z", "CLE", "IND", "Final"),
        ("0022600336", "2026-12-03", "2026-12-04T00:00:00Z", "ATL", "IND", "Scheduled"),
        ("0022600338", "2026-12-03", "2026-12-04T01:00:00Z", "CHI", "CLE", "Scheduled"),
        ("0022600400", "2026-12-04", "2026-12-05T00:00:00Z", "BOS", "NYK", "Scheduled"),
        ("0022600401", "2026-12-06", "2026-12-07T00:00:00Z", "BOS", "NYK", "Scheduled"),
    ]
    return pd.DataFrame(rows, columns=["GAME_ID", "GAME_DATE", "GAME_START_UTC", "HOME_TEAM_ABBREVIATION",
                                       "AWAY_TEAM_ABBREVIATION", "GAME_STATUS"])


ESPN = {
    "2026-12-01": [{"home": "CLE", "away": "IND", "date": "2026-12-01", "start": "2026-12-02T00:00:00Z"}],
    "2026-12-02": [{"home": "ATL", "away": "IND", "date": "2026-12-02", "start": "2026-12-03T01:00:00Z"}],
    "2026-12-03": [{"home": "CHI", "away": "CLE", "date": "2026-12-03", "start": "2026-12-04T01:00:00Z"}],
    # Only one of the two BOS-NYK games is listed: the pair is ambiguous and must stay as it is.
    "2026-12-05": [{"home": "BOS", "away": "NYK", "date": "2026-12-05", "start": "2026-12-06T00:00:00Z"}],
}


def test_moved_game_gets_espn_date_and_start():
    fixed, changes = reschedule_from_espn(_schedule(), date(2026, 12, 3), fetch=lambda day: ESPN.get(day, []))
    assert [c["GAME_ID"] for c in changes] == ["0022600336"]
    row = fixed.set_index("GAME_ID").loc["0022600336"]
    assert (row["GAME_DATE"], row["GAME_START_UTC"]) == ("2026-12-02", "2026-12-03T01:00:00Z")
    assert fixed.set_index("GAME_ID").loc["0022600400", "GAME_DATE"] == "2026-12-04"


def test_failed_day_changes_nothing_it_cannot_match():
    def fetch(day):
        if day == "2026-12-02":
            raise RuntimeError("timeout")
        return ESPN.get(day, [])

    fixed, changes = reschedule_from_espn(_schedule(), date(2026, 12, 3), fetch=fetch)
    assert changes == []
    assert fixed.equals(_schedule())


def _cup_schedule(n_slots):
    rows = [("0022601229", "2026-12-08", "2026-12-08T05:00:00Z", None, None, "Scheduled"),
            ("0022601230", "2026-12-08", "2026-12-08T05:00:00Z", None, None, "Scheduled"),
            ("0022601231", "2026-12-08", "2026-12-08T05:00:00Z", None, None, "Scheduled")][:n_slots]
    rows.append(("0022600400", "2026-12-08", "2026-12-09T00:00:00Z", "BOS", "NYK", "Scheduled"))
    return pd.DataFrame(rows, columns=["GAME_ID", "GAME_DATE", "GAME_START_UTC", "HOME_TEAM_ABBREVIATION",
                                       "AWAY_TEAM_ABBREVIATION", "GAME_STATUS"])


WEST_SEMI = {"home": "DAL", "away": "MEM", "date": "2026-12-09", "start": "2026-12-09T22:30:00Z", "cup": "1"}
EAST_SEMI = {"home": "ATL", "away": "DET", "date": "2026-12-09", "start": "2026-12-10T02:00:00Z", "cup": "1"}
REGULAR = {"home": "BOS", "away": "NYK", "date": "2026-12-08", "start": "2026-12-09T00:00:00Z", "cup": ""}
NEW_REGULAR = {"home": "CHI", "away": "MIA", "date": "2026-12-08", "start": "2026-12-09T01:00:00Z", "cup": ""}


def _run(schedule, events):
    by_day = {}
    for ev in events:
        by_day.setdefault(ev["date"], []).append(ev)
    return reschedule_from_espn(schedule, date(2026, 12, 6), fetch=lambda day: by_day.get(day, []))


def test_cup_semifinals_go_east_to_the_lower_id_on_espn_date():
    fixed, changes = _run(_cup_schedule(2), [WEST_SEMI, EAST_SEMI, REGULAR, NEW_REGULAR])
    rows = fixed.set_index("GAME_ID")
    assert tuple(rows.loc["0022601229", ["HOME_TEAM_ABBREVIATION", "AWAY_TEAM_ABBREVIATION", "GAME_DATE",
                                         "GAME_START_UTC"]]) == ("ATL", "DET", "2026-12-09", "2026-12-10T02:00:00Z")
    assert tuple(rows.loc["0022601230", ["HOME_TEAM_ABBREVIATION", "AWAY_TEAM_ABBREVIATION"]]) == ("DAL", "MEM")
    assert sorted(c["GAME_ID"] for c in changes) == ["0022601229", "0022601230"]


def test_cup_final_single_placeholder_takes_the_single_event():
    fixed, _ = _run(_cup_schedule(1), [WEST_SEMI])
    assert fixed.set_index("GAME_ID").loc["0022601229", "HOME_TEAM_ABBREVIATION"] == "DAL"


def test_cup_placeholders_stay_when_the_bracket_order_is_unknown():
    same_conf = dict(EAST_SEMI, home="BOS", away="NYK", start="2026-12-09T20:00:00Z")
    for schedule, events in [(_cup_schedule(2), [EAST_SEMI, dict(same_conf, home="MIA", away="ORL")]),
                             (_cup_schedule(3), [EAST_SEMI, WEST_SEMI, dict(same_conf, home="MIA", away="ORL")]),
                             (_cup_schedule(2), [EAST_SEMI])]:
        fixed, changes = _run(schedule, events)
        assert changes == []
        assert fixed["HOME_TEAM_ABBREVIATION"].isna().sum() == schedule["HOME_TEAM_ABBREVIATION"].isna().sum()


def test_unscheduled_events_lists_games_the_schedule_lacks():
    events = [
        {"home": "ATL", "away": "IND", "date": "2026-12-02", "start": "2026-12-03T01:00:00Z"},  # moved a day
        {"home": "PHI", "away": "DET", "date": "2026-12-03", "start": "2026-12-04T00:00:00Z"},  # added by the NBA
        {"home": "SAS", "away": "BOS", "date": "2026-12-04", "start": "2026-12-05T01:00:00Z", "cup": "1",
         "cup_final": "1", "arena": "T-Mobile Arena", "location": "Las Vegas, NV"},
    ]
    missing = unscheduled_events(_schedule(), events)
    assert [(e["home"], e["away"]) for e in missing] == [("PHI", "DET"), ("SAS", "BOS")]


def test_added_games_get_their_own_ids_once():
    events = [
        {"home": "PHI", "away": "DET", "date": "2026-12-03", "start": "2026-12-04T00:00:00Z"},
        {"home": "SAS", "away": "BOS", "date": "2026-12-04", "start": "2026-12-05T01:00:00Z", "cup": "1",
         "cup_final": "1", "arena": "T-Mobile Arena", "location": "Las Vegas, NV"},
    ]
    out, added = add_unscheduled_games(_schedule().assign(SEASON_TYPE="Regular Season"), events, "2026-27")
    assert [a["GAME_ID"] for a in added] == ["0022690001", "0062690001"]
    final = out.set_index("GAME_ID").loc["0062690001"]
    assert final["SEASON_TYPE"] == "NBA Cup" and final["HOME_TEAM_ABBREVIATION"] == "SAS"
    again, more = add_unscheduled_games(out, events, "2026-27")
    assert more == [] and len(again) == len(out)


def test_cup_knockout_waits_for_its_placeholder():
    schedule = pd.concat([_schedule(), pd.DataFrame([{
        "GAME_ID": "0022601229", "GAME_DATE": "2026-12-08", "GAME_START_UTC": "2026-12-09T00:00:00Z",
        "HOME_TEAM_ABBREVIATION": None, "AWAY_TEAM_ABBREVIATION": None, "GAME_STATUS": "Scheduled"}])],
        ignore_index=True)
    events = [{"home": "ATL", "away": "BOS", "date": "2026-12-08", "start": "2026-12-09T00:00:00Z", "cup": "1"}]
    assert unscheduled_events(schedule, events) == []


def test_local_refresh_keeps_espn_added_id():
    old, _ = add_unscheduled_games(
        _schedule(), [{"home": "PHI", "away": "DET", "date": "2026-12-03", "start": "2026-12-04T00:00:00Z"}], "2026-27")
    fresh = pd.concat([_schedule(), pd.DataFrame([{
        "GAME_ID": "0022601227", "GAME_DATE": "2026-12-03", "GAME_START_UTC": "2026-12-04T00:00:00Z",
        "HOME_TEAM_ABBREVIATION": "PHI", "AWAY_TEAM_ABBREVIATION": "DET", "GAME_STATUS": "Scheduled"}])],
        ignore_index=True)
    merged = keep_espn_added_rows(old, fresh)
    phi = merged[merged["HOME_TEAM_ABBREVIATION"] == "PHI"]
    assert phi["GAME_ID"].tolist() == ["0022690001"]
    assert len(merged) == len(fresh)
