import numpy as np
import pandas as pd

from src.api.services.usage_redistribution import redistribute_usage_and_minutes
from src.ingestion import nba_injury_report as inj
from src.inference.team_reconciliation import reconciliation_factors, team_reconciliation


def _roster():
    mins = [34, 33, 32, 30, 28, 26, 24, 22, 20, 18]
    return pd.DataFrame({
        "PLAYER_ID": range(1, 11), "PLAYER_NAME": [f"P{i}" for i in range(1, 11)], "TEAM_ABBREVIATION": "AAA",
        "PLAYER_POSITION_GROUP": "WING", "MIN_EMA_10": mins, "USG_PCT_LAST_10": 20.0,
        "RAW_PROJ_PTS": [m * 0.5 for m in mins], "RAW_PROJ_REB": 4.0, "RAW_PROJ_AST": 2.0,
    })


def _run(entry):
    return redistribute_usage_and_minutes(_roster(), {1: entry}).set_index("PLAYER_ID")


def test_report_statuses_are_not_labelled_restricted():
    assert inj.STATUS_LABEL["Questionable"] == "QUESTIONABLE"
    assert inj.STATUS_LABEL["Doubtful"] == "DOUBTFUL"
    assert "RESTRICTED" not in inj.STATUS_LABEL.values()


def test_questionable_player_keeps_his_own_line_but_teammates_gain_the_expected_loss():
    healthy = _run({"status": "ACTIVE", "factor": 1.0})
    questionable = _run({"status": "QUESTIONABLE", "factor": 0.56})
    restricted = _run({"status": "RESTRICTED", "factor": 0.5})
    out = _run({"status": "OUT", "factor": 0.0})

    # his line is the one for a game in which he plays; a restricted starter plays about half
    assert abs(questionable.loc[1, "RAW_PROJ_PTS"] - healthy.loc[1, "RAW_PROJ_PTS"]) < 1.0
    assert restricted.loc[1, "PROJ_MIN"] < 0.7 * healthy.loc[1, "PROJ_MIN"]

    # teammates sit between "he plays" and "he is out"
    mates = slice(2, 10)
    assert (healthy["RAW_PROJ_PTS"].loc[mates].sum()
            < questionable["RAW_PROJ_PTS"].loc[mates].sum()
            < out["RAW_PROJ_PTS"].loc[mates].sum())


def test_doubtful_hands_over_almost_everything_but_keeps_a_line():
    doubtful = _run({"status": "DOUBTFUL", "factor": 0.05})
    out = _run({"status": "OUT", "factor": 0.0})
    assert doubtful.loc[1, "RAW_PROJ_PTS"] > 0
    gap = out["RAW_PROJ_PTS"].loc[2:10].sum() - doubtful["RAW_PROJ_PTS"].loc[2:10].sum()
    assert 0 <= gap < 1.0


def test_reconciliation_counts_questionable_as_playing_and_uses_the_reported_probability():
    pts = pd.Series([28.0, 20.0, 12.0])
    mins = pd.Series([35.0, 32.0, 30.0])
    base = reconciliation_factors(pts, mins, 55.0)
    uncertain = reconciliation_factors(pts, mins, 55.0, [np.nan, np.nan, 0.3])
    assert uncertain[2] < base[2]
    assert abs((pts * uncertain).sum() - 55.0) < 1e-6

    df = _roster().assign(STATUS="ACTIVE", PLAY_PROB=np.nan)
    df.loc[0, ["STATUS", "PLAY_PROB"]] = ["QUESTIONABLE", 0.56]
    factors, _ = team_reconciliation(df, 90.0)
    assert factors[0] != 1.0 or factors[1:].min() < 1.0  # the questionable player takes part in the cut


def test_out_player_hands_over_only_his_recent_presence_share():
    """Teammates' EMA-10 already carries the games he missed, so only his recent-presence share moves."""
    def run(presence):
        roster = _roster()
        if presence is not None:
            roster["PRESENCE_10"] = 1.0
            roster.loc[roster["PLAYER_ID"] == 1, "PRESENCE_10"] = presence
        return redistribute_usage_and_minutes(roster, {1: {"status": "OUT", "factor": 0.0}}).set_index("PLAYER_ID")

    healthy = redistribute_usage_and_minutes(_roster(), {}).set_index("PLAYER_ID")
    mates = slice(2, 10)
    gain = lambda r: r["RAW_PROJ_PTS"].loc[mates].sum() - healthy["RAW_PROJ_PTS"].loc[mates].sum()
    assert abs(gain(run(None)) - gain(run(1.0))) < 0.05      # no column = full line, as before
    assert abs(gain(run(0.5)) - 0.5 * gain(run(1.0))) < 0.3  # half the recent games -> about half the pool
    assert abs(gain(run(0.0))) < 0.05                        # out for the whole window -> nothing new to hand over


def test_recent_presence_counts_the_last_ten_team_games_of_the_season():
    from src.features.roster_absence import recent_presence

    rows = []
    for g in range(12):
        gid, date = f"00225{g:05d}", pd.Timestamp("2025-11-01") + pd.Timedelta(days=2 * g)
        for pid in (1, 2) if g < 6 else (1,):  # player 2 missed the last 6 games
            rows.append({"Game_ID": gid, "Player_ID": pid, "PLAYER_NAME": f"P{pid}", "MATCHUP": "AAA vs. BBB",
                         "GAME_DATE": date.strftime("%Y-%m-%d"), "MIN": 30, **{c: 1 for c in
                         ("PTS", "FGM", "FGA", "FTA", "FTM", "OREB", "DREB", "STL", "AST", "BLK", "PF", "TOV")}})
    logs = pd.DataFrame(rows)
    pres = recent_presence(logs, "AAA", "2025-11-25")
    assert pres[1] == 1.0 and abs(pres[2] - 0.4) < 1e-9
    assert recent_presence(logs, "AAA", "2026-01-30") is None  # stale: long break -> full line
