"""League ranks of team and player season stats for one season store.

Computed from the store's own `team_boxscores` and `player_boxscores` (regular season only), so a
store built by any STORE_VERSION can answer and new games count as soon as they are upserted. The
API caches the result per database file version (see `src/api/services/frontend_data.py`).

Ranks use competition ranking (ties share the best rank). Lower is better for team turnovers and
for everything the opponent does; player turnovers rank highest first, as on NBA leader boards.

Player qualifier: per-game ranks need at least half of the league's most team games so far.
Percentage ranks also need made shots pro-rated from the NBA's full-season leader minimums
(300 FGM, 82 3PM, 125 FTM over 82 games). Games played ranks every player who played.
"""
from __future__ import annotations

import json
import math
import sqlite3

SEASON_TYPE = "Regular Season"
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
_PLAYER_BOX = (*_BOX, "MIN", "PLUS_MINUS")


def _num(value) -> float:
    try:
        out = float(value)
    except (TypeError, ValueError):
        return 0.0
    return 0.0 if math.isnan(out) else out


def _ratio(made: float, att: float) -> float | None:
    return round(made / att, 4) if att > 0 else None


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
    cols = ", ".join(f"json_extract(data_json, '$.{f}')" for f in (*extra, *fields))
    query = f"SELECT game_id, {cols} FROM {table} WHERE json_extract(data_json, '$.SEASON_TYPE') = ?"
    for game_id, *values in conn.execute(query, (SEASON_TYPE,)):
        head, box = values[: len(extra)], values[len(extra):]
        yield game_id, head, {f: _num(v) for f, v in zip(fields, box)}


def compute_team_ranks(conn: sqlite3.Connection) -> dict:
    by_game: dict[str, list[tuple[str, str, dict]]] = {}
    for game_id, (team, name), box in _box_rows(conn, "team_boxscores", _BOX, ("TEAM_ABBREVIATION", "TEAM_NAME")):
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
            "PTS": round(own["PTS"] / g, 2), "FG_PCT": _ratio(own["FGM"], own["FGA"]),
            "FG3_PCT": _ratio(own["FG3M"], own["FG3A"]), "FT_PCT": _ratio(own["FTM"], own["FTA"]),
            "AST": round(own["AST"] / g, 2), "TOV": round(own["TOV"] / g, 2),
            "OPP_PTS": round(opp["PTS"] / g, 2), "OPP_FG_PCT": _ratio(opp["FGM"], opp["FGA"]),
            "OPP_FG3_PCT": _ratio(opp["FG3M"], opp["FG3A"]),
            "BLK": round(own["BLK"] / g, 2), "STL": round(own["STL"] / g, 2), "REB": round(own["REB"] / g, 2),
        }
        rows.append({"team": team, "name": t["name"], "g": g, "values": values, "ranks": {}})
    _rank(rows, TEAM_STATS)
    return {
        "season_type": SEASON_TYPE,
        "lower_is_better": [k for k, higher in TEAM_STATS if not higher],
        "teams": rows,
    }


def compute_player_ranks(conn: sqlite3.Connection) -> dict:
    team_games: dict[str, int] = {}
    for _, (team,), _ in _box_rows(conn, "team_boxscores", (), ("TEAM_ABBREVIATION",)):
        if team:
            team_games[team] = team_games.get(team, 0) + 1
    season_games = max(team_games.values(), default=0)

    players: dict[int, dict] = {}
    extra = ("PLAYER_ID", "PLAYER_NAME", "TEAM_ABBREVIATION", "GAME_DATE")
    for _, (pid, name, team, date), box in _box_rows(conn, "player_boxscores", _PLAYER_BOX, extra):
        if pid is None or box["MIN"] <= 0:
            continue
        p = players.setdefault(int(pid), {"name": name or str(pid), "team": team or "", "last": "", "g": 0,
                                          "sum": dict.fromkeys(_PLAYER_BOX, 0.0)})
        p["g"] += 1
        for f in _PLAYER_BOX:
            p["sum"][f] += box[f]
        if team and (date or "") >= p["last"]:
            p["team"], p["last"] = team, date or ""

    min_games = math.ceil(season_games * MIN_GAMES_SHARE)
    min_made = {key: math.ceil(full * season_games / FULL_SEASON_GAMES) for key, (_, full) in MIN_MADE.items()}
    rows = []
    for pid, p in players.items():
        g, s = p["g"], p["sum"]
        values = {"G": g}
        for key in ("PTS", "REB", "AST", "STL", "BLK", "TOV", "MIN", "FG3A", "FTA", "PLUS_MINUS"):
            values[key] = round(s[key] / g, 2)
        values["FG_PCT"] = _ratio(s["FGM"], s["FGA"])
        values["FG3_PCT"] = _ratio(s["FG3M"], s["FG3A"])
        values["FT_PCT"] = _ratio(s["FTM"], s["FTA"])
        made = {key: int(s[col]) for key, (col, _) in MIN_MADE.items()}
        rows.append({"id": pid, "name": p["name"], "team": p["team"], "values": values, "made": made, "ranks": {}})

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
        "season_type": SEASON_TYPE,
        "season_games": season_games,
        "qualifier": {"min_games": min_games, "min_made": min_made},
        "lower_is_better": [k for k, higher in PLAYER_STATS if not higher],
        "players": rows,
    }


def league_ranks_json(conn: sqlite3.Connection, kind: str) -> str:
    payload = compute_team_ranks(conn) if kind == "teams" else compute_player_ranks(conn)
    return json.dumps(payload, separators=(",", ":"), allow_nan=False)
