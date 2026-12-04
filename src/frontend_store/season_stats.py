"""The one definition of a season line shown in the app: which games count and how percentages are made.

A season counts every game except preseason (regular season, NBA Cup, play-in, playoffs, Finals).
Per-game values are means over the games played; shooting percentages are season totals
(made / attempted), never a mean of single-game percentages. Player averages
(`player_history.compute_averages`) and league ranks (`league_ranks.py`) both use these helpers.
"""
from __future__ import annotations

PRESEASON = "Pre Season"

# percentage -> (made, attempted)
SHOOTING = {"FG_PCT": ("FGM", "FGA"), "FG3_PCT": ("FG3M", "FG3A"), "FT_PCT": ("FTM", "FTA")}

PER_GAME_DECIMALS = 2
PCT_DECIMALS = 4


def counts_toward_season(season_type: str | None) -> bool:
    return season_type != PRESEASON


def shooting_pct(made: float, attempted: float) -> float | None:
    return round(made / attempted, PCT_DECIMALS) if attempted > 0 else None


def season_line(rows: list[dict], cols) -> dict:
    """Per-game means of ``cols`` over ``rows`` (games played), percentages from season totals.

    A stat missing from every row stays ``None``; a percentage is ``None`` without attempts.
    """
    line: dict = {}
    for col in cols:
        if col in SHOOTING:
            continue
        vals = [r[col] for r in rows if r.get(col) is not None]
        line[col] = round(sum(vals) / len(vals), PER_GAME_DECIMALS) if vals else None
    for pct, (made, att) in SHOOTING.items():
        if pct not in cols:
            continue
        pairs = [(r[made], r[att]) for r in rows if r.get(made) is not None and r.get(att) is not None]
        line[pct] = shooting_pct(sum(m for m, _ in pairs), sum(a for _, a in pairs)) if pairs else None
    return line
