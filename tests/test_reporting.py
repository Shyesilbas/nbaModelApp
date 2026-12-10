import numpy as np
import pandas as pd

from src.evaluation.paper_ledger import last10_baseline, margin_tracking, summarize_group
from src.evaluation.bootstrap import paired_block_bootstrap, verdict


def test_bootstrap_separates_clear_gain_from_noise():
    rng = np.random.default_rng(0)
    dates = np.repeat(np.arange(100), 5)
    better = paired_block_bootstrap(rng.normal(-0.5, 1.0, 500), dates)
    assert better["ci_high"] < 0 and verdict(better).startswith("model daha iyi")
    noise = paired_block_bootstrap(rng.normal(0.0, 1.0, 500), dates)
    assert noise["ci_low"] < 0 < noise["ci_high"]
    assert paired_block_bootstrap(np.array([1.0]), np.array([0])) is None
    # One or a few dates: the interval would collapse to a point and look certain.
    assert paired_block_bootstrap(np.array([0.05] * 7), np.zeros(7)) is None


def _games(n_dates=6):
    rows = []
    for d in range(n_dates):
        gid = f"00226{d:05d}"
        date = f"2026-10-{20 + d}"
        # BOS always at home scoring 100 + d, NYK scoring 90.
        rows.append({"GAME_ID": gid, "GAME_DATE": date, "TEAM_ABBREVIATION": "BOS", "MATCHUP": "BOS vs. NYK",
                     "PTS": 100 + d, "PLUS_MINUS": 10 + d})
        rows.append({"GAME_ID": gid, "GAME_DATE": date, "TEAM_ABBREVIATION": "NYK", "MATCHUP": "NYK @ BOS",
                     "PTS": 90, "PLUS_MINUS": -(10 + d)})
    return pd.DataFrame(rows)


def test_last10_baseline_uses_only_earlier_games():
    base = last10_baseline(_games(), edge=2.0)
    # Games 0-2 have fewer than 3 earlier games per team.
    assert sorted(base) == ["0022600003", "0022600004", "0022600005"]
    # Game 3: BOS scored 100, 101, 102 and allowed 90; NYK the mirror image.
    b = base["0022600003"]
    assert b["total"] == (101 + 90 + 90 + 101) / 2
    assert b["margin"] == ((101 - 90) - (90 - 101)) / 2 + 2.0


def test_summarize_group_pairs_model_with_elo():
    rows = [
        {"y": 1.0, "home_win_probability": 0.7, "correct": True, "elo_prob": 0.6, "game_date": "2026-10-20",
         "predicted_total": 220, "actual_total": 210, "predicted_margin": 5, "actual_margin": 8,
         "base_total": 215, "base_margin": 3},
        {"y": 0.0, "home_win_probability": 0.4, "correct": True, "elo_prob": 0.55, "game_date": "2026-10-21",
         "predicted_total": 200, "actual_total": 205, "predicted_margin": -2, "actual_margin": -6,
         "base_total": 212, "base_margin": 1},
    ]
    s = summarize_group(rows)
    assert s["games"] == 2 and s["accuracy"] == 1.0
    assert s["brier"] == round((0.3 ** 2 + 0.4 ** 2) / 2, 4)
    assert s["elo_brier"] == round((0.4 ** 2 + 0.55 ** 2) / 2, 4)
    assert s["base_mae_total"] == 6.0 and s["mae_total"] == 7.5
    # Two dates are too few blocks for an interval.
    assert s["brier_vs_elo"] is None


def test_evaluation_view_splits_releases_and_drops_bands():
    from src.api.services.paper_trading import _evaluation_view

    rep = {
        "production_release": "v15",
        "current_live": {"games": 2, "brier": 0.2, "bands": [{"label": "50-60%"}]},
        "by_version": {"v11/backfill": {"games": 1, "bands": []}, "v15/live": {"games": 2, "bands": []}},
    }
    view = _evaluation_view(rep)
    assert view["current_live"] == {"games": 2, "brier": 0.2}
    assert [(g["version"], g["origin"]) for g in view["by_version"]] == [("v11", "backfill"), ("v15", "live")]
    assert all("bands" not in g for g in view["by_version"])


def test_roster_report_never_overwrites_in_progress_season_csvs(monkeypatch):
    import src.analysis.roster_analysis as ra
    from src.core.season_utils import get_default_season
    from src.orchestration.roster_report import run_roster_analysis_report

    seen = {}

    def fake(player_csv, data_dir, output_dir, season):
        seen[season] = data_dir
        raise RuntimeError("stop")

    monkeypatch.setattr(ra, "run_roster_analysis", fake)

    class Paths:
        player_games_raw = "unused.csv"

    for season in (get_default_season(), "2023-24"):
        try:
            run_roster_analysis_report(season, Paths())
        except RuntimeError:
            pass
    assert seen[get_default_season()] is None
    assert seen["2023-24"].endswith("season=2023-24/analysis")


def test_margin_tracking_line_and_bands():
    # Predicted home +2.4 -> favourite home, line 2.5. Away favourite at -7.
    rows = [
        {"game_date": "2026-10-20", "predicted_margin": 2.4, "actual_margin": 1, "base_margin": 5},    # fav wins by 1: both
        {"game_date": "2026-10-20", "predicted_margin": 2.4, "actual_margin": 3, "base_margin": 3},    # fav beats line
        {"game_date": "2026-10-21", "predicted_margin": 2.0, "actual_margin": -4, "base_margin": None}, # fav loses: line holds
        {"game_date": "2026-10-21", "predicted_margin": -7.0, "actual_margin": -6, "base_margin": -1}, # away fav wins by 6 < 7.5
    ]
    mt = margin_tracking(rows)
    low, mid = mt["bands"]
    assert low["label"] == "0-3" and low["games"] == 3
    assert low["favorite_won"] == round(2 / 3, 4) and low["line_held"] == round(2 / 3, 4) and low["both"] == round(1 / 3, 4)
    assert mid["label"] == "6-10" and mid["both"] == 1.0
    assert mt["all"]["within_3"] == 0.75 and mt["all"]["baseline_games"] == 3
    assert mt["all"]["base_within_3"] == round(1 / 3, 4)
    if mt["sigma"]:
        assert 0 < mt["all"]["expected_both"] < mt["all"]["expected_favorite_won"] < 1
    assert margin_tracking([]) is None
