"""Unit tests for the consolidated NBA arena location table and haversine helpers."""

import pandas as pd
import pytest

from src.core import team_locations
from src.evaluation import generate_report
from src.features import build_matchup_features, schedule_density
from src.training import score_trainer


def test_all_30_teams_present_with_required_fields():
    locs = team_locations.NBA_TEAMS_LOCATIONS
    assert len(locs) == 30
    for abbr, entry in locs.items():
        assert len(abbr) == 3 and abbr.isupper()
        assert {"lat", "lon", "tz_offset"} == set(entry.keys())
        assert 20.0 <= entry["lat"] <= 50.0
        assert -130.0 <= entry["lon"] <= -65.0
        assert entry["tz_offset"] in (-8, -7, -6, -5)


def test_haversine_properties():
    bos = team_locations.NBA_TEAMS_LOCATIONS["BOS"]
    lal = team_locations.NBA_TEAMS_LOCATIONS["LAL"]
    lac = team_locations.NBA_TEAMS_LOCATIONS["LAC"]

    assert team_locations.haversine_km(bos["lat"], bos["lon"], bos["lat"], bos["lon"]) == 0.0
    assert team_locations.haversine_km(lal["lat"], lal["lon"], lac["lat"], lac["lon"]) == 0.0

    d1 = team_locations.haversine_km(bos["lat"], bos["lon"], lal["lat"], lal["lon"])
    d2 = team_locations.haversine(lal["lat"], lal["lon"], bos["lat"], bos["lon"])
    assert d1 == pytest.approx(d2, rel=1e-12)
    assert 4100.0 < d1 < 4250.0


def test_matchup_travel_and_tz():
    dist, tz_diff = team_locations.matchup_travel_and_tz("BOS", "LAL")
    assert 4100.0 < dist < 4250.0
    assert tz_diff == 3.0

    assert team_locations.matchup_travel_and_tz("UNKNOWN", "BOS") == (0.0, 0.0)
    assert team_locations.matchup_travel_and_tz("BOS", "UNKNOWN") == (0.0, 0.0)


def test_consumers_share_single_source_of_truth():
    assert schedule_density.NBA_TEAMS_LOCATIONS is team_locations.NBA_TEAMS_LOCATIONS
    assert build_matchup_features.NBA_TEAMS_LOCATIONS is team_locations.NBA_TEAMS_LOCATIONS
    assert score_trainer.NBA_TEAMS_LOCATIONS is team_locations.NBA_TEAMS_LOCATIONS
    assert generate_report.NBA_TEAMS_LOCATIONS is team_locations.NBA_TEAMS_LOCATIONS

    assert schedule_density.haversine_km is team_locations.haversine_km
    assert build_matchup_features.haversine is team_locations.haversine
    assert score_trainer.haversine is team_locations.haversine
    assert generate_report.haversine is team_locations.haversine


def test_location_feature_helpers_parity():
    df = pd.DataFrame(
        [
            {"TEAM_ABBREVIATION": "BOS", "OPPONENT_ABBREVIATION": "LAL", "IS_HOME": True},
            {"TEAM_ABBREVIATION": "LAL", "OPPONENT_ABBREVIATION": "BOS", "IS_HOME": False},
        ]
    )
    from_report = generate_report.add_location_features(df)
    from_trainer = df.apply(score_trainer.get_location_features, axis=1)

    for col in ("TRAVEL_DISTANCE", "TIMEZONE_DIFF", "OPP_TRAVEL_DISTANCE", "OPP_TIMEZONE_DIFF"):
        assert list(from_report[col]) == pytest.approx(list(from_trainer[col]), rel=1e-12)

    assert from_report.loc[0, "TRAVEL_DISTANCE"] == 0.0
    assert from_report.loc[0, "OPP_TIMEZONE_DIFF"] == 3.0
    assert from_report.loc[1, "OPP_TRAVEL_DISTANCE"] == 0.0
    assert from_report.loc[1, "TIMEZONE_DIFF"] == 3.0
