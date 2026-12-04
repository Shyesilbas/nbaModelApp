"""The SQLite player history returns the same rows, values and order as filtering the whole frame."""
import pandas as pd

from src.api.services import player_history_db as phd


def _frame() -> pd.DataFrame:
    rows = []
    for pid, team_by_game in {1: ["AAA"] * 4, 2: ["AAA", "AAA", "BBB", "BBB"], 3: ["BBB"] * 4, 4: ["CCC"] * 4}.items():
        for i, team in enumerate(team_by_game):
            rows.append({
                "PLAYER_ID": pid, "TEAM_ABBREVIATION": team, "GAME_ID": f"00{pid}{i}",
                "GAME_DATE": pd.Timestamp("2026-01-01") + pd.Timedelta(days=i), "PTS": float(pid * 10 + i),
                "NOTE": None if i == 0 else "x", "_LIVE_ROW": True,
            })
    return pd.DataFrame(rows)


def test_scoped_rows_match_the_frame(tmp_path, monkeypatch):
    monkeypatch.setattr(phd, "CACHE_DIR", tmp_path)
    frame = _frame()
    key = (("a.csv", 1),)
    phd.write_history(frame, "2026-27", key)
    history = phd.PlayerHistoryDB(phd.db_path("2026-27"), phd._key_text(key))

    scoped = history.scoped("2026-01-04", {"AAA": None, "BBB": {3}})

    before = frame[frame["GAME_DATE"] < pd.Timestamp("2026-01-04")]
    # player 2 and 3 last played for BBB, player 1 for AAA; 4 is on neither team
    expected = before[before["PLAYER_ID"].isin([1, 2, 3])].reset_index(drop=True)
    pd.testing.assert_frame_equal(scoped.reset_index(drop=True), expected, check_dtype=False)
    assert scoped.attrs["history_token"]
    assert scoped["GAME_DATE"].dtype == frame["GAME_DATE"].dtype
    assert scoped["_LIVE_ROW"].dtype == bool


def test_store_is_rebuilt_only_when_the_key_changes(tmp_path, monkeypatch):
    monkeypatch.setattr(phd, "CACHE_DIR", tmp_path)
    phd.write_history(_frame(), "2026-27", (("a.csv", 1),))
    assert phd._stored_key(phd.db_path("2026-27")) == phd._key_text((("a.csv", 1),))
    assert phd._stored_key(phd.db_path("2026-27")) != phd._key_text((("a.csv", 2),))
