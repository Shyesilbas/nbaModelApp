"""League ranks of team and player season stats for one season store.

Same season scope and percentage rule as the player page (`season_stats.py`): every game except
preseason counts, and percentages are season totals. Player values are read from the stored player
averages (`player_games.averages_json`, built by `player_history.compute_averages`), so a rank card
always shows the numbers of the profile card. Team values come from `team_boxscores`. The API
caches the result per database file version (see `src/api/services/frontend_data.py`).

Ranks use competition ranking (ties share the best rank). Lower is better for team turnovers and
for everything the opponent does; player turnovers rank highest first, as on NBA leader boards.

Player qualifier, scaled to how far the regular season has gone (the most regular-season games any
team has played): per-game ranks need half of those games; percentage ranks also need made shots
pro-rated from the NBA's full-season leader minimums (300 FGM, 82 3PM, 125 FTM over 82 games).
Games played ranks every player who played.
"""
from __future__ import annotations

import json
import math
import sqlite3

from src.frontend_store.season_stats import counts_toward_season, shooting_pct

REGULAR_SEASON = "Regular Season"
FULL_SEASON_GAMES = 82
MIN_GAMES_SHARE = 0.5
MIN_MADE = {"FG_PCT": ("FGM", 300), "FG3_PCT": ("FG3M", 82), "FT_PCT": ("FTM", 125)}

# (key, higher is better)
TEAM_STATS = (
    ("PTS", True), ("FG_PCT", True), ("FG3_PCT", True), ("FT_PCT", True), ("AST", True), ("TOV", False),
    ("OPP_PTS", False), ("OPP_FG_PCT", False), ("OPP_FG3_PCT", False), ("BLK", True), ("STL", True), ("REB", True),
)
PLAYER_STATS = (
    ("G", True), ("PTS", True), ("REB", True), ("AST", True), ("STL", True), ("BLK", True), ("TOV", True),
    ("MIN", True), ("FG_PCT", True), ("FG3_PCT", True), ("FG3A", True), ("FT_PCT", True), ("FTA", True),
    ("PLUS_MINUS", True),
)
_BOX = ("PTS", "FGM", "FGA", "FG3M", "FG3A", "FTM", "FTA", "AST", "TOV", "BLK", "STL", "REB")


def _num(value) -> float:
    try:
        out = float(value)
    except (TypeError, ValueError):
        return 0.0
    return 0.0 if math.isnan(out) else out


def _rank(rows: list[dict], stats, eligible=lambda row, key: True) -> None:
    """Write ``row["ranks"][key]`` (competition ranking) and the ranked count per stat."""
    for key, higher in stats:
        ranked = [r for r in rows if r["values"].get(key) is not None and eligible(r, key)]
        ranked.sort(key=lambda r: r["values"][key], reverse=higher)
        previous, rank = None, 0
        for position, row in enumerate(ranked, 1):
            value = row["values"][key]
            if value != previous:
                rank, previous = position, value
            row["ranks"][key] = rank
        for row in rows:
            row["ranks"].setdefault(key, None)


def _box_rows(conn: sqlite3.Connection, table: str, fields: tuple[str, ...], extra: tuple[str, ...]):
    """``(game_id, season_type, extra values, box)`` for every row that counts toward the season."""
    cols = ", ".join(f"json_extract(data_json, '$.{f}')" for f in ("SEASON_TYPE", *extra, *fields))
    for game_id, season_type, *values in conn.execute(f"SELECT game_id, {cols} FROM {table}"):
        if not counts_toward_season(season_type):
            continue
        head, box = values[: len(extra)], values[len(extra):]
        yield game_id, season_type, head, {f: _num(v) for f, v in zip(fields, box)}


def compute_team_ranks(conn: sqlite3.Connection) -> dict:
    by_game: dict[str, list[tuple[str, str, dict]]] = {}
    for game_id, _, (team, name), box in _box_rows(conn, "team_boxscores", _BOX, ("TEAM_ABBREVIATION", "TEAM_NAME")):
        if team:
            by_game.setdefault(game_id, []).append((team, name or team, box))

    totals: dict[str, dict] = {}
    for sides in by_game.values():
        if len(sides) != 2:
            continue
        for (team, name, box), (_, _, opp) in (sides, sides[::-1]):
            t = totals.setdefault(team, {"name": name, "g": 0, "own": dict.fromkeys(_BOX, 0.0),
                                         "opp": dict.fromkeys(_BOX, 0.0)})
            t["g"] += 1
            for f in _BOX:
                t["own"][f] += box[f]
                t["opp"][f] += opp[f]

    rows = []
    for team, t in sorted(totals.items()):
        g, own, opp = t["g"], t["own"], t["opp"]
        values = {
            "PTS": round(own["PTS"] / g, 2), "FG_PCT": shooting_pct(own["FGM"], own["FGA"]),
            "FG3_PCT": shooting_pct(own["FG3M"], own["FG3A"]), "FT_PCT": shooting_pct(own["FTM"], own["FTA"]),
            "AST": round(own["AST"] / g, 2), "TOV": round(own["TOV"] / g, 2),
            "OPP_PTS": round(opp["PTS"] / g, 2), "OPP_FG_PCT": shooting_pct(opp["FGM"], opp["FGA"]),
            "OPP_FG3_PCT": shooting_pct(opp["FG3M"], opp["FG3A"]),
            "BLK": round(own["BLK"] / g, 2), "STL": round(own["STL"] / g, 2), "REB": round(own["REB"] / g, 2),
        }
        rows.append({"team": team, "name": t["name"], "g": g, "values": values, "ranks": {}})
    _rank(rows, TEAM_STATS)
    return {
        "lower_is_better": [k for k, higher in TEAM_STATS if not higher],
        "teams": rows,
    }


def compute_player_ranks(conn: sqlite3.Connection) -> dict:
    team_games: dict[str, int] = {}
    for _, season_type, (team,), _ in _box_rows(conn, "team_boxscores", (), ("TEAM_ABBREVIATION",)):
        if team and season_type == REGULAR_SEASON:
            team_games[team] = team_games.get(team, 0) + 1
    season_games = max(team_games.values(), default=0)

    index = {}
    row = conn.execute("SELECT data_json FROM docs WHERE name = 'player_index'").fetchone()
    if row:
        index = json.loads(row[0])

    rows = []
    for pid, averages_json in conn.execute("SELECT player_id, averages_json FROM player_games"):
        avg = json.loads(averages_json)
        games = int(avg.get("games_played") or 0)
        if games <= 0:
            continue
        entry = index.get(str(pid), {})
        teams = avg.get("teams") or []
        values = {"G": games, **{key: avg.get(key) for key, _ in PLAYER_STATS if key != "G"}}
        made = {key: round((avg.get(col) or 0) * games) for key, (col, _) in MIN_MADE.items()}
        rows.append({
            "id": int(pid),
            "name": entry.get("boxscore_name") or entry.get("roster_name") or str(pid),
            "team": teams[-1] if teams else entry.get("boxscore_team") or "",
            "values": values,
            "made": made,
            "ranks": {},
        })

    min_games = math.ceil(season_games * MIN_GAMES_SHARE)
    min_made = {key: math.ceil(full * season_games / FULL_SEASON_GAMES) for key, (_, full) in MIN_MADE.items()}

    def eligible(row: dict, key: str) -> bool:
        if key == "G":
            return True
        if row["values"]["G"] < min_games:
            return False
        return key not in min_made or row["made"][key] >= min_made[key]

    _rank(rows, PLAYER_STATS, eligible)
    for row in rows:
        del row["made"]
    rows.sort(key=lambda r: (r["ranks"]["PTS"] is None, r["ranks"]["PTS"] or 0, r["name"]))
    return {
        "season_games": season_games,
        "qualifier": {"min_games": min_games, "min_made": min_made},
        "lower_is_better": [k for k, higher in PLAYER_STATS if not higher],
        "players": rows,
    }


def league_ranks_json(conn: sqlite3.Connection, kind: str) -> str:
    payload = compute_team_ranks(conn) if kind == "teams" else compute_player_ranks(conn)
    return json.dumps(payload, separators=(",", ":"), allow_nan=False)
