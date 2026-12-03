"""Pure play-by-play processing: actions in the PlayByPlayV3 layout to the cached payload.

Kept free of ``nba_api`` so the cloud (no stats.nba.com access) can build the same payload from
another source (``src/ingestion/espn_play_by_play.py``). ``build_play_by_play.py`` fetches from
stats.nba.com and calls ``payload_from_actions``.
"""
import re
from collections import defaultdict
from typing import Any

import numpy as np
import pandas as pd

STAT_KEYS = ("pts", "fgm", "fga", "fg3m", "fg3a", "ftm", "fta", "reb", "ast", "stl", "blk", "pf", "tov")


def clean_clock(clock_str: Any) -> str:
    if not isinstance(clock_str, str):
        return "12:00"
    clock_str = clock_str.replace("PT", "").replace("S", "")
    parts = clock_str.split("M")
    if len(parts) == 2:
        minutes = parts[0]
        seconds = parts[1].split(".")[0]
        return f"{minutes.zfill(2)}:{seconds.zfill(2)}"
    return clock_str


def clean_value(value: Any, default: Any = None) -> Any:
    if pd.isna(value):
        return default
    if isinstance(value, str):
        value = value.strip()
        return value if value else default
    return value


def as_int(value: Any) -> int | None:
    value = clean_value(value)
    if value is None:
        return None
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return None


def empty_stats() -> dict[str, int]:
    return {key: 0 for key in STAT_KEYS}


def snapshot(stats: dict[str, int]) -> dict[str, int]:
    return dict(stats)


def is_three_pointer(description: str, sub_type: str) -> bool:
    text = f"{description} {sub_type}".upper()
    return "3PT" in text or "3-PT" in text


def made_free_throw(description: str) -> bool:
    text = description.upper()
    return "MISS" not in text and "FREE THROW" in text


def event_points(
    action_type: str,
    description: str,
    score_home: int,
    score_away: int,
    prev_home: int,
    prev_away: int,
) -> int:
    if action_type not in {"Made Shot", "Free Throw"}:
        return 0
    delta = max(0, int(score_home) + int(score_away) - int(prev_home) - int(prev_away))
    if delta:
        return delta
    if action_type == "Free Throw":
        return 1 if made_free_throw(description) else 0
    return 3 if "3PT" in description.upper() else 2


def parse_named_total(description: str, label: str) -> tuple[str | None, int | None]:
    match = re.search(rf"\(([^()]+?)\s+(\d+)\s+{label}\)", description, flags=re.IGNORECASE)
    if not match:
        return None, None
    return match.group(1).strip(), int(match.group(2))


def detect_badges(
    event: dict[str, Any],
    player_stats: defaultdict[tuple[str | None, str | None], dict[str, int]],
    quarter_player_points: defaultdict[tuple[int, str | None, str | None], int],
    team_scoring_run: dict[str, dict[str, Any]],
) -> list[str]:
    badges = []
    name = event.get("player_name")
    team = event.get("team")
    pts = event.get("points_scored", 0)
    stats = player_stats.get((team, name), empty_stats()) if team and name else empty_stats()

    if pts > 0 and name:
        q_pts = quarter_player_points[(event["period"], team, name)]
        if q_pts >= 10:
            badges.append(f"{q_pts} points this quarter")

        run = team_scoring_run.get(team)
        if run and run["player"] == name and run["points"] >= 8:
            badges.append(f"{run['points']} straight team points")

    if stats["ast"] >= 5 and event["action_type"] == "Made Shot":
        badges.append(f"{stats['ast']} assists created")
    if stats["reb"] >= 10 and event["action_type"] == "Rebound":
        badges.append(f"{stats['reb']} rebounds secured")
    if stats["blk"] >= 3 and "block" in event["description"].lower():
        badges.append(f"{stats['blk']} blocks")
    if stats["stl"] >= 3 and ("steal" in event["description"].lower() or event["action_type"] == "Steal"):
        badges.append(f"{stats['stl']} steals")

    return badges[:3]


def payload_from_actions(
    df: pd.DataFrame,
    game_id: str,
    home_team: str | None,
    away_team: str | None,
) -> dict[str, Any]:
    """Turn play-by-play actions in the PlayByPlayV3 column layout into the cached payload.

    Columns: period, clock (ISO ``PT11M43.00S``), actionType, subType, teamTricode, playerName
    (family name), personId, description, scoreHome, scoreAway. An optional ``assistName`` column
    names the assister directly; without it the assist is parsed from "(Name N AST)" in the description.
    """
    df["scoreHome_clean"] = pd.to_numeric(df["scoreHome"].replace("", np.nan)).ffill().fillna(0).astype(int)
    df["scoreAway_clean"] = pd.to_numeric(df["scoreAway"].replace("", np.nan)).ffill().fillna(0).astype(int)

    quarter_scores = []
    prev_home, prev_away = 0, 0
    for q in sorted(df["period"].dropna().unique()):
        q_df = df[df["period"] == q]
        if q_df.empty:
            continue
        last_row = q_df.iloc[-1]
        home_total = int(last_row["scoreHome_clean"])
        away_total = int(last_row["scoreAway_clean"])
        quarter_scores.append(
            {
                "quarter": f"Q{int(q)}",
                "home": home_total - prev_home,
                "away": away_total - prev_away,
                "home_total": home_total,
                "away_total": away_total,
            }
        )
        prev_home, prev_away = home_total, away_total

    events = []
    player_stats: defaultdict[tuple[str | None, str | None], dict[str, int]] = defaultdict(empty_stats)
    player_lookup: dict[str, dict[str, Any]] = {}
    quarter_player_points: defaultdict[tuple[int, str | None, str | None], int] = defaultdict(int)
    quarter_team_points: defaultdict[tuple[int, str | None], int] = defaultdict(int)
    team_scoring_run: dict[str, dict[str, Any]] = {}
    prev_home, prev_away = 0, 0

    def _col_vals(df_in: pd.DataFrame, *names: str, default: Any = None) -> list[Any]:
        n = len(df_in)
        cols = [df_in[name].tolist() for name in names if name in df_in.columns]
        if not cols:
            return [default] * n
        out_vals: list[Any] = []
        for idx in range(n):
            chosen = default
            for col in cols:
                val = clean_value(col[idx], None)
                if val is not None:
                    chosen = val
                    break
            out_vals.append(chosen)
        return out_vals

    periods = df["period"].tolist()
    clocks = df["clock"].tolist() if "clock" in df.columns else [None] * len(df)
    action_types = _col_vals(df, "actionType", default="")
    sub_types = _col_vals(df, "subType", default="")
    teams = _col_vals(df, "teamTricode", "teamAbbreviation", default=None)
    player_names = _col_vals(df, "playerName", default=None)
    raw_player_ids = _col_vals(df, "personId", "playerId", "PLAYER_ID", default=None)
    descriptions = _col_vals(df, "description", default="")
    explicit_assists = _col_vals(df, "assistName", default=None)
    scores_home = df["scoreHome_clean"].tolist()
    scores_away = df["scoreAway_clean"].tolist()

    for (
        raw_period,
        raw_clock,
        raw_action_type,
        raw_sub_type,
        team,
        player_name,
        raw_pid,
        raw_desc,
        score_home,
        score_away,
        explicit_assist,
    ) in zip(
        periods,
        clocks,
        action_types,
        sub_types,
        teams,
        player_names,
        raw_player_ids,
        descriptions,
        scores_home,
        scores_away,
        explicit_assists,
    ):
        period = int(raw_period)
        action_type = str(raw_action_type or "")
        sub_type = str(raw_sub_type or "")
        player_id = as_int(raw_pid)
        description = str(raw_desc or "")
        score_home = int(score_home)
        score_away = int(score_away)
        points_scored = event_points(action_type, description, score_home, score_away, prev_home, prev_away)
        assisted_name: str | None = None
        assisted_total: int | None = None

        if team and player_name:
            player_lookup[player_name] = {"player_id": player_id, "team": team}

        key = (team, player_name)
        stats_before = snapshot(player_stats[key]) if team and player_name else None

        if team and player_name:
            stats = player_stats[key]
            desc_upper = description.upper()
            assisted_name, assisted_total = parse_named_total(description, "AST")
            if explicit_assist:
                assisted_name, assisted_total = str(explicit_assist), None

            if action_type == "Made Shot":
                stats["pts"] += points_scored
                stats["fgm"] += 1
                stats["fga"] += 1
                if is_three_pointer(description, sub_type):
                    stats["fg3m"] += 1
                    stats["fg3a"] += 1
                quarter_player_points[(period, team, player_name)] += points_scored
                quarter_team_points[(period, team)] += points_scored
                run = team_scoring_run.get(team)
                if run and run["player"] == player_name:
                    run["points"] += points_scored
                else:
                    team_scoring_run[team] = {"player": player_name, "points": points_scored}
            elif action_type == "Missed Shot":
                stats["fga"] += 1
                if is_three_pointer(description, sub_type):
                    stats["fg3a"] += 1
            elif action_type == "Free Throw":
                stats["fta"] += 1
                if points_scored > 0:
                    stats["ftm"] += 1
                    stats["pts"] += 1
                    quarter_player_points[(period, team, player_name)] += 1
                    quarter_team_points[(period, team)] += 1
                    run = team_scoring_run.get(team)
                    if run and run["player"] == player_name:
                        run["points"] += 1
                    else:
                        team_scoring_run[team] = {"player": player_name, "points": 1}
            elif action_type == "Rebound":
                stats["reb"] += 1
            elif action_type == "Foul":
                stats["pf"] += 1
            elif action_type == "Turnover":
                stats["tov"] += 1

            if "STEAL" in desc_upper:
                stats["stl"] += 1
            if "BLOCK" in desc_upper or "BLK" in desc_upper:
                stats["blk"] += 1

            if assisted_name:
                assist_lookup = player_lookup.get(assisted_name, {"player_id": None, "team": team})
                assist_key = (assist_lookup.get("team") or team, assisted_name)
                player_stats[assist_key]["ast"] = max(player_stats[assist_key]["ast"] + 1, assisted_total or 0)

        stats_after = snapshot(player_stats[key]) if team and player_name else None
        event = {
            "period": period,
            "clock": clean_clock(raw_clock),
            "action_type": action_type,
            "sub_type": sub_type,
            "team": team,
            "player_id": player_id,
            "player_name": player_name,
            "description": description,
            "score_home": score_home,
            "score_away": score_away,
            "points_scored": points_scored,
            "player_stats_before": stats_before,
            "player_stats_after": stats_after,
            "assist_player_name": assisted_name,
            "assist_total": assisted_total,
            "quarter_player_points": quarter_player_points[(period, team, player_name)] if team and player_name else 0,
            "quarter_team_points": quarter_team_points[(period, team)] if team else 0,
        }
        event["badges"] = detect_badges(event, player_stats, quarter_player_points, team_scoring_run)
        events.append(event)
        prev_home, prev_away = score_home, score_away

    return {
        "game_id": game_id,
        "home_team": home_team,
        "away_team": away_team,
        "quarter_scores": quarter_scores,
        "events": events,
    }
