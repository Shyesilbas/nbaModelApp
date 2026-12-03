"""Moved games get ESPN's date and tip-off; ambiguous pairs and finished games are left alone."""
from datetime import date

import pandas as pd

from src.ingestion.espn_schedule import reschedule_from_espn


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
