"""Handicap lines written to Supabase come from the model's own score margin (no market data)."""
import math

from scripts.ops.sync_supabase import spread_line


def test_underdog_gets_whole_part_plus_half():
    # Model 113-111 at home: home -2.5, away +2.5; home covers only by winning by 3+, a bit under 50%.
    out = spread_line(2.0, 13.6)
    assert out["spread_home_line"] == -2.5
    assert 0.45 < out["spread_home_prob"] < 0.5
    # Away ahead by 7: home gets +7.5 and covers a bit over half the time.
    away = spread_line(-7.0, 13.6)
    assert away["spread_home_line"] == 7.5 and away["spread_home_prob"] > 0.5


def test_line_is_never_whole_and_matches_ledger_rounding():
    for m in (0.0, 0.04, 2.96, 10.0, -0.3, -12.94):
        line = spread_line(m, 13.6)["spread_home_line"]
        assert line % 1 == 0.5
        assert abs(line) == math.floor(abs(round(m, 1))) + 0.5


def test_no_margin_no_line():
    assert spread_line(None, 13.6) == {"spread_home_line": None, "spread_home_prob": None}
    assert spread_line(float("nan"), 13.6)["spread_home_line"] is None
